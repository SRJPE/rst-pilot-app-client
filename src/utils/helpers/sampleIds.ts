/**
 * Genetics sample-ID helpers (pure - no React Native imports, so they're
 * unit-testable in node). Sample IDs must be unique within a program; the
 * server enforces it (jpe-app-server sampleIdUniqueness.ts) and the form
 * checks it first using everything this device knows about.
 */

// Genetics sample IDs are compared trimmed and case-sensitive, matching the
// server (jpe-app-server sampleIdUniqueness.ts) and the lab-results import.
export const normalizeSampleId = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()

const sampleIdsOf = (samples: unknown): string[] =>
  Array.isArray(samples)
    ? samples.map((s: any) => normalizeSampleId(s?.sampleId)).filter(Boolean)
    : []

const fishStoreSampleIds = (fishStore: any, excludeFishKey?: string | number) =>
  Object.entries(fishStore ?? {}).flatMap(([key, fish]: [string, any]) =>
    excludeFishKey !== undefined && String(key) === String(excludeFishKey)
      ? []
      : sampleIdsOf(fish?.geneticSamples)
  )

/**
 * Every genetics sample ID this device knows is already used in `programId`:
 * synced records (previous + QC), visits waiting to upload, saved pending
 * drafts, and fish in every open tab. Sample IDs must be unique within a
 * program, and the server rejects a repeat — this lets the form catch it
 * before the user saves.
 *
 * `excludeFishKey` leaves out the active tab's fish being edited (its samples
 * are checked separately by the caller). Drafts and queued uploads for tabs
 * that are open are skipped, since the open tab holds their current state.
 */
export const collectKnownSampleIds = (
  state: any,
  programId: number | null | undefined,
  {
    activeTabId,
    excludeFishKey,
  }: { activeTabId?: string | null; excludeFishKey?: string | number } = {}
): Set<string> => {
  const ids = new Set<string>()
  if (programId === null || programId === undefined) return ids
  const add = (list: string[]) => list.forEach(id => ids.add(id))
  const sameProgram = (value: any) => value != null && Number(value) === Number(programId)

  const bundler = state?.trapVisitFormPostBundler ?? {}
  ;[
    ...(bundler.previousCatchRawSubmissions ?? []),
    ...(bundler.qcCatchRawSubmissions ?? []),
  ].forEach((catchRaw: any) => {
    const samples = catchRaw?.createdGeneticSamplingDataResponse ?? []
    samples.forEach((sample: any) => {
      const sampleProgram =
        sample?.programId ?? catchRaw?.createdCatchRawResponse?.programId
      if (sameProgram(sampleProgram)) add(sampleIdsOf([sample]))
    })
  })

  const fishInput = state?.fishInput ?? {}
  const visitSetup = state?.visitSetup ?? {}
  const openTabIds = new Set(
    Object.keys(fishInput).filter(
      tabId => tabId !== '_persist' && tabId !== 'placeholderId'
    )
  )

  ;(bundler.catchRawSubmissions ?? []).forEach((submission: any) => {
    if (openTabIds.has(submission?.uid)) return
    if (sameProgram(submission?.programId)) {
      add(sampleIdsOf(submission?.geneticSamplingData))
    }
  })

  Object.values(state?.pendingVisitDrafts ?? {}).forEach((draft: any) => {
    if (!draft?.tabId || openTabIds.has(draft.tabId)) return
    if (sameProgram(draft?.visitSetupTab?.values?.programId)) {
      add(fishStoreSampleIds(draft?.fishInputTab?.fishStore))
    }
  })

  openTabIds.forEach(tabId => {
    if (!sameProgram(visitSetup?.[tabId]?.values?.programId)) return
    add(
      fishStoreSampleIds(
        fishInput[tabId]?.fishStore,
        tabId === activeTabId ? excludeFishKey : undefined
      )
    )
  })

  return ids
}

// The fish in a restored visit that holds a rejected sample: matched by the
// fish's clientUid (its UID), else by which fish has that sample ID.
export const findFishForDuplicate = (
  fishStore: Record<string, any> | undefined,
  duplicate: { sampleId: string; clientUid?: string | null }
): string | null => {
  const entries = Object.entries(fishStore ?? {})
  const byUid = duplicate.clientUid
    ? entries.find(([, fish]) => fish?.UID === duplicate.clientUid)
    : undefined
  if (byUid) return byUid[0]
  const target = normalizeSampleId(duplicate.sampleId)
  const bySample = entries.find(([, fish]) =>
    (fish?.geneticSamples ?? []).some(
      (sample: any) => normalizeSampleId(sample?.sampleId) === target
    )
  )
  return bySample ? bySample[0] : null
}
