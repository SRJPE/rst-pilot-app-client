import { describe, it, expect } from 'vitest'
import {
  collectKnownSampleIds,
  findFishForDuplicate,
  normalizeSampleId,
} from '../sampleIds'

/**
 * Genetics sample IDs must be unique within a program (the lab's results CSV
 * is matched back by that ID). The form checks a new/edited ID against every
 * ID the device knows is in use; the server rejects anything that slips past.
 */
const fish = (UID: string, ...sampleIds: string[]) => ({
  UID,
  geneticSamples: sampleIds.map(sampleId => ({ sampleId })),
})

const baseState = () => ({
  trapVisitFormPostBundler: {
    previousCatchRawSubmissions: [
      {
        createdCatchRawResponse: { programId: 5 },
        createdGeneticSamplingDataResponse: [
          { sampleId: 'CHN_2027_001', programId: 5 },
        ],
      },
      {
        createdCatchRawResponse: { programId: 6 },
        createdGeneticSamplingDataResponse: [
          { sampleId: 'OTHER_PROGRAM_001', programId: 6 },
        ],
      },
    ],
    qcCatchRawSubmissions: [
      {
        createdCatchRawResponse: { programId: 5 },
        createdGeneticSamplingDataResponse: [{ sampleId: 'CHN_2027_002' }],
      },
    ],
    catchRawSubmissions: [
      { uid: 'queued-tab', programId: 5, geneticSamplingData: [{ sampleId: 'CHN_2027_003' }] },
    ],
  },
  pendingVisitDrafts: {
    _persist: {},
    'draft-tab': {
      tabId: 'draft-tab',
      visitSetupTab: { values: { programId: 5 } },
      fishInputTab: { fishStore: { 0: fish('d1', 'CHN_2027_004') } },
    },
  },
  visitSetup: {
    'open-tab': { values: { programId: 5 } },
    'other-tab': { values: { programId: 5 } },
  },
  fishInput: {
    _persist: {},
    placeholderId: { fishStore: {} },
    'open-tab': {
      fishStore: {
        0: fish('f0', 'CHN_2027_005'),
        1: fish('f1', 'CHN_2027_006'),
      },
    },
    'other-tab': { fishStore: { 0: fish('o0', ' CHN_2027_007 ') } },
  },
})

describe('collectKnownSampleIds', () => {
  it('gathers synced, QC, queued, draft and open-tab IDs for the program only', () => {
    const ids = collectKnownSampleIds(baseState(), 5, { activeTabId: 'open-tab' })
    expect([...ids].sort()).toEqual([
      'CHN_2027_001',
      'CHN_2027_002',
      'CHN_2027_003',
      'CHN_2027_004',
      'CHN_2027_005',
      'CHN_2027_006',
      'CHN_2027_007',
    ])
  })

  it('leaves out the fish being edited so it is not its own duplicate', () => {
    const ids = collectKnownSampleIds(baseState(), 5, {
      activeTabId: 'open-tab',
      excludeFishKey: '1',
    })
    expect(ids.has('CHN_2027_006')).toBe(false)
    expect(ids.has('CHN_2027_005')).toBe(true)
  })

  it('skips the saved draft and queued copy of a visit that is open for editing', () => {
    const state: any = baseState()
    // Re-opened from Pending: same tabId is now an open tab.
    state.visitSetup['draft-tab'] = { values: { programId: 5 } }
    state.fishInput['draft-tab'] = { fishStore: { 0: fish('d1', 'CHN_2027_104') } }
    state.trapVisitFormPostBundler.catchRawSubmissions[0].uid = 'draft-tab'
    const ids = collectKnownSampleIds(state, 5, {
      activeTabId: 'draft-tab',
      excludeFishKey: '0',
    })
    expect(ids.has('CHN_2027_004')).toBe(false) // stale draft copy
    expect(ids.has('CHN_2027_003')).toBe(false) // stale queued copy
    expect(ids.has('CHN_2027_104')).toBe(false) // the fish being edited
  })

  it('returns nothing without a program', () => {
    expect(collectKnownSampleIds(baseState(), null).size).toBe(0)
  })
})

describe('findFishForDuplicate', () => {
  const store = { 0: fish('f0', 'A'), 3: fish('f3', 'B', 'C') }

  it('finds the fish by the clientUid the server named', () => {
    expect(findFishForDuplicate(store, { sampleId: 'C', clientUid: 'f3' })).toBe('3')
  })

  it('falls back to the fish holding that sample ID', () => {
    expect(findFishForDuplicate(store, { sampleId: ' B ', clientUid: null })).toBe('3')
    expect(findFishForDuplicate(store, { sampleId: 'A', clientUid: 'unknown' })).toBe('0')
  })

  it('returns null when no fish has it', () => {
    expect(findFishForDuplicate(store, { sampleId: 'Z' })).toBeNull()
  })
})

describe('normalizeSampleId', () => {
  it('trims but keeps case, like the server and lab import', () => {
    expect(normalizeSampleId('  chn_2027_001 ')).toBe('chn_2027_001')
    expect(normalizeSampleId(undefined)).toBe('')
  })
})
