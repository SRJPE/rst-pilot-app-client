import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import api from '../../../api/axiosConfig'
import { RootState } from '../../store'
import { getSubstring } from '../../../utils/utils'
import { PURGE } from 'redux-persist'
import { showSlideAlert } from '../slideAlertSlice'
import { generateErrorMessage } from '../../../utils/helpers/helperFunctions'
import { AxiosError } from 'axios'
import { getVisitSetupDefaults } from '../visitSetupDefaults'
import { removeDraftForTab } from '../formSlices/pendingVisitDraftsSlice'

interface InitialStateI {
  fetchStatus:
    | 'initial-state'
    | 'fetch-pending'
    | 'fetch-failed'
    | 'fetch-successful'
  submissionStatus:
    | 'not-submitted'
    | 'submitting...'
    | 'submission-failed'
    | 'submission-successful'
  trapVisitSubmissions: TrapVisitSubmissionI[]
  previousTrapVisitSubmissions: any[]
  catchRawSubmissions: CatchRawSubmissionI[]
  previousCatchRawSubmissions: CatchRawSubmissionI[]
  qcTrapVisitSubmissions: any[]
  qcCatchRawSubmissions: any[]
  qcCatchRawDeletions: any[]
  // Why a queued visit last failed to upload, keyed by trapVisitUid. Shown on
  // Pending Trap Visits so the user can open the visit and fix it; cleared
  // when the visit uploads or is withdrawn for editing.
  syncErrors: Record<string, SyncErrorI>
}

export interface SyncErrorI {
  status: number | null
  message: string
  // Set when the server rejected genetics sample IDs (409
  // duplicate_sample_id): which IDs, and the fish (clientUid) holding each.
  duplicates?: { sampleId: string; clientUid?: string | null; reason?: string }[]
  at: string
}

const toSyncError = (error: any, fallback: string): SyncErrorI => {
  const data = error?.response?.data
  return {
    status: error?.response?.status ?? null,
    message: generateErrorMessage(error, fallback),
    duplicates:
      data?.error === 'duplicate_sample_id' && Array.isArray(data?.duplicates)
        ? data.duplicates
        : undefined,
    at: new Date().toISOString(),
  }
}

interface TrapVisitSubmissionI {
  trapVisitUid: string
  crew?: number[]
  id?: number
  programId?: number
  visitTypeId?: number
  trapLocationId?: number
  trapVisitTimeStart?: Date
  trapVisitTimeEnd?: Date
  fishProcessed?: number
  whyFishNotProcessed?: number
  sampleGearId?: number
  coneDepth?: number
  trapInThalweg?: boolean
  trapFunctioning?: number
  whyTrapNotFunctioning?: number
  trapStatusAtEnd?: number
  totalRevolutions?: number
  rpmAtStart?: number
  rpmAtEnd?: number
  inHalfConeConfiguration?: boolean
  debrisVolumeGal?: number
  qcCompleted?: boolean
  qcCompletedAt?: Date
  comments?: string
  createdBy?: number
  qcCompletedBy?: number
}

interface CatchRawSubmissionI {
  uid: string
  // Stable per-fish idempotency key (see buildSubmissionPayloads.ts) - lets
  // the server recognize a retried submission of the same fish instead of
  // inserting it twice. Null for fish entered via batch/multi-species flows,
  // which don't generate one.
  clientUid?: string | null
  id?: number
  programId?: number
  trapVisitId?: number
  taxonCode?: number
  captureRunClass?: number
  captureRunClassMethod?: number
  markType?: number
  markedForRelease?: boolean
  adiposeClipped?: boolean
  lifeStage?: number
  forkLength?: number
  weight?: number
  numFishCaught?: number
  plusCount?: boolean
  plusCountMethodology?: number
  isRandom?: boolean
  comments?: string
  createdBy?: number
  createdAt?: Date
  updatedAt?: Date
  qcCompleted?: Date
  qcCompletedBy?: number
  qcTime?: Date
  qcComments?: string
}

interface APIResponseI {
  data: any
}

const initialState: InitialStateI = {
  fetchStatus: 'initial-state',
  submissionStatus: 'not-submitted',
  trapVisitSubmissions: [],
  previousTrapVisitSubmissions: [],
  catchRawSubmissions: [],
  previousCatchRawSubmissions: [],
  qcTrapVisitSubmissions: [],
  qcCatchRawSubmissions: [],
  qcCatchRawDeletions: [],
  syncErrors: {},
}

// Server-side lookup of an already-saved trap visit (by uid, else program +
// trap + start time) - the same constraints that made the POST return 409.
const lookUpExistingTrapVisitId = async (
  trapSubmission: TrapVisitSubmissionI
): Promise<number | null> => {
  try {
    if (!trapSubmission.programId || !trapSubmission.trapLocationId) return null
    const response: any = await api.get('trap-visit/check-duplicate', {
      params: {
        trapVisitUid: trapSubmission.trapVisitUid,
        programId: trapSubmission.programId,
        trapLocationId: trapSubmission.trapLocationId,
        trapVisitTimeStart: trapSubmission.trapVisitTimeStart,
      },
    })
    return response?.data?.match?.id ?? null
  } catch (error) {
    console.log('lookUpExistingTrapVisitId error:', error)
    return null
  }
}

// Async actions API calls
export const postTrapVisitFormSubmissions = createAsyncThunk(
  'trapVisitPostBundler/postTrapVisitFormSubmissions',
  async (_, thunkAPI) => {
    const state = thunkAPI.getState() as RootState
    let payload: {
      trapVisitResponse: any[]
      catchRawResponse: any[]
      failedTrapVisitSubmissions: any[]
      failedCatchRawSubmissions: any[]
      // Visits fully uploaded this run - the reducer removes just these from
      // the queue, so anything queued while this ran is kept.
      succeededTrapVisitUids: string[]
      syncErrors: Record<string, SyncErrorI>
    } = {
      trapVisitResponse: [],
      catchRawResponse: [],
      failedTrapVisitSubmissions: [],
      failedCatchRawSubmissions: [],
      succeededTrapVisitUids: [],
      syncErrors: {},
    }

    try {
      const trapVisitSubmissions =
        state.trapVisitFormPostBundler.trapVisitSubmissions
      const catchRawSubmissions =
        state.trapVisitFormPostBundler.catchRawSubmissions

      const promiseTracker: {
        [key: string]: {
          trapPromise: Promise<any>
          linkedCatchRawSubmissions: any[]
        }
      } = {}

      // Build promise tracker sequentially and execute each submission with per-item try/catch
      for (const trapSubmission of trapVisitSubmissions) {
        const uuid = trapSubmission.trapVisitUid
        const linkedCatchRawSubmissions = catchRawSubmissions.filter(
          catchSubmission => catchSubmission.uid === uuid
        )

        let trapId: number | null = null

        // Step 1: submit trap visit
        try {
          const response: any = await api.post('trap-visit/', trapSubmission)
          trapId = response?.data?.createdTrapVisitResponse?.id
          payload.trapVisitResponse.push(response.data)
        } catch (error: any) {
          console.log(
            '🚀 ~ file: trapVisitFormPostBundler.ts ~ trap visit submission error:',
            error
          )
          const { response } = error
          // The server returns 409 specifically (and only) when trap-visit
          // POST hits a uniqueness constraint (routes/trapVisit/index.ts) -
          // i.e. this exact trap visit already exists, most likely because an
          // earlier attempt actually succeeded before a timeout/disconnect
          // made the client think it failed. This used to check
          // response?.data?.detail?.includes('already exists'), but the
          // server only ever sends a `.error` field, never `.detail` - that
          // check never matched, so a resubmit-after-timeout was always
          // misclassified as a true failure and retried forever instead of
          // being recognized as already-saved.
          const isDuplicateTrapVisit = response?.status === 409

          if (isDuplicateTrapVisit) {
            // Trap visit already on server from a previous partial submission -
            // look up its server-assigned ID so we can still submit catch raw
            const prevSubmission =
              state.trapVisitFormPostBundler.previousTrapVisitSubmissions.find(
                (t: any) => t.createdTrapVisitResponse?.trapVisitUid === uuid
              )
            trapId = prevSubmission?.createdTrapVisitResponse?.id ?? null
            if (trapId === null) {
              // Not in the local copy (stale or failed fetch) - ask the
              // server, which matches the same constraints that raised 409.
              trapId = await lookUpExistingTrapVisitId(trapSubmission)
            }
          }

          if (trapId === null) {
            // A real failure, or a 409 we couldn't resolve to a visit. Keep
            // the visit and its fish queued - never drop them - and record
            // why, so the user can see it on Pending Trap Visits.
            const syncError = isDuplicateTrapVisit
              ? {
                  status: 409,
                  message:
                    'This trap visit already exists on the server, but the app could not match it. Refresh and try again, or contact support.',
                  at: new Date().toISOString(),
                }
              : toSyncError(error, 'Error during trap visit submission')
            showSlideAlert(thunkAPI.dispatch, syncError.message, 'error', 5000)
            payload.syncErrors[uuid] = syncError
            payload.failedTrapVisitSubmissions.push(trapSubmission)
            linkedCatchRawSubmissions.forEach((sub: any) => {
              payload.failedCatchRawSubmissions.push(sub)
            })
            continue
          }
        }

        if (trapId === null || trapId === undefined) {
          // POST succeeded but returned no id - don't send fish with a null
          // trapVisitId; keep everything queued to retry.
          payload.syncErrors[uuid] = {
            status: null,
            message:
              'The server did not return an id for this trap visit. It will be retried.',
            at: new Date().toISOString(),
          }
          payload.failedTrapVisitSubmissions.push(trapSubmission)
          linkedCatchRawSubmissions.forEach((sub: any) => {
            payload.failedCatchRawSubmissions.push(sub)
          })
          continue
        }

        // Step 2: submit catch raw using resolved trapId
        if (linkedCatchRawSubmissions.length === 0) {
          // No catch data to submit - the trap visit itself is fully synced,
          // so any pending edit draft for it is no longer needed.
          thunkAPI.dispatch(removeDraftForTab(uuid))
          payload.succeededTrapVisitUids.push(uuid)
          continue
        }

        try {
          const bulkSubmissions = linkedCatchRawSubmissions.map(
            ({ uid, ...rest }: { uid: string }) => ({
              ...rest,
              trapVisitId: trapId,
            })
          )
          const catchResponse = await api.post('catch-raw/', bulkSubmissions)
          if (catchResponse?.data) {
            payload.catchRawResponse = [
              ...payload.catchRawResponse,
              ...catchResponse.data,
            ]
          }
          // Both the trap visit and its catch raw are fully synced now.
          thunkAPI.dispatch(removeDraftForTab(uuid))
          payload.succeededTrapVisitUids.push(uuid)
        } catch (catchError: any) {
          console.log(
            '🚀 ~ file: trapVisitFormPostBundler.ts ~ catch raw submission error:',
            catchError
          )
          // The server saves a visit's fish all-or-nothing, so nothing from
          // this visit's catch was saved. Record why (e.g. a duplicate
          // genetics sample ID, naming the fish) for the fix-it flow.
          const syncError = toSyncError(
            catchError,
            'Error during catch raw submission'
          )
          payload.syncErrors[uuid] = syncError
          showSlideAlert(
            thunkAPI.dispatch,
            `${syncError.message} Open Pending Trap Visits to fix it.`,
            'error',
            8000
          )
          // Trap visit succeeded but catch raw failed - preserve both for retry.
          // On retry the trap visit will return "already exists" and we look up the
          // trapId from previousTrapVisitSubmissions (populated by the fulfilled reducer).
          payload.failedTrapVisitSubmissions.push(trapSubmission)
          linkedCatchRawSubmissions.forEach((sub: any) => {
            payload.failedCatchRawSubmissions.push(sub)
          })
        }
      }
    } catch (err) {
      console.log('error in fetchWithPostParams: BUNDLER', err)
    } finally {
      if (payload.catchRawResponse.length || payload.trapVisitResponse.length) {
        showSlideAlert(
          thunkAPI.dispatch,
          `${payload.trapVisitResponse.length} trap visit and ${payload.catchRawResponse.length} catch raw submissions saved`,
          'success',
          5000
        )
        await fetchWithPostParams(thunkAPI.dispatch, payload)
        const state = thunkAPI.getState() as any
        if (state?.userCredentials?.id) {
          thunkAPI.dispatch(getVisitSetupDefaults(state.userCredentials.id))
        }
      }
    }

    return payload
  },
  {
    condition: (_, { getState }) => {
      const state = getState() as RootState
      return (
        state.trapVisitFormPostBundler.submissionStatus !== 'submitting...'
      )
    },
  }
)

export const postQCSubmissions = createAsyncThunk(
  'trapVisitPostBundler/postQCSubmissions',
  async (_, thunkAPI) => {
    try {
      const state = thunkAPI.getState() as RootState
      const qcTrapVisitSubmissions =
        state.trapVisitFormPostBundler.qcTrapVisitSubmissions
      const qcCatchRawSubmissions =
        state.trapVisitFormPostBundler.qcCatchRawSubmissions
      const qcCatchRawDeletions =
        state.trapVisitFormPostBundler.qcCatchRawDeletions

      if (
        qcTrapVisitSubmissions.length ||
        qcCatchRawSubmissions.length ||
        qcCatchRawDeletions.length
      ) {
        const trapPromises = qcTrapVisitSubmissions.map(
          (trapSubmission: any) => {
            const cloned = JSON.parse(JSON.stringify(trapSubmission))
            const id = cloned.createdTrapVisitResponse.id
            delete cloned.createdTrapVisitResponse.id
            delete cloned.stagedForSubmission

            // Optimistic concurrency: only attach expectedUpdatedAt when we
            // actually know the pre-edit baseline. Queue entries staged
            // before this field existed (already-persisted redux-persist
            // state) won't have the key at all - omitting it tells the
            // server to skip the staleness check entirely, i.e. today's
            // behavior, rather than falsely treating "we never recorded a
            // value" as "the server's updatedAt is literally null."
            if ('updatedAt' in cloned.createdTrapVisitResponse) {
              cloned.createdTrapVisitResponse.expectedUpdatedAt =
                cloned.createdTrapVisitResponse.updatedAt ?? null
            }

            return api.put(`trap-visit/${id}`, cloned).catch((error: any) => {
              if (error?.response?.status === 409) {
                // Someone else changed this record since we loaded it -
                // don't keep retrying forever with a payload that will
                // 409 every time.
                return Promise.reject({
                  isConflict: true,
                  id,
                  entity: 'trapVisit' as const,
                })
              }
              const errorMessage = generateErrorMessage(
                error,
                'Error during post qc submission (ln 230)'
              )
              showSlideAlert(thunkAPI.dispatch, errorMessage, 'error', 5000)
              return Promise.reject(error)
            })
          }
        )

        const catchPromises = qcCatchRawSubmissions.map(
          (catchSubmission: any) => {
            const id = catchSubmission.createdCatchRawResponse.id
            return Promise.resolve()
              .then(() => {
                const cloned = JSON.parse(JSON.stringify(catchSubmission))
                delete cloned.createdCatchRawResponse.id
                delete cloned.createdGeneticSamplingDataResponse
                  ?.catchRawCreatedAt
                delete cloned.createdFishConditionResponse?.catchRawCreatedAt
                delete cloned.stagedForSubmission

                if ('updatedAt' in cloned.createdCatchRawResponse) {
                  cloned.createdCatchRawResponse.expectedUpdatedAt =
                    cloned.createdCatchRawResponse.updatedAt ?? null
                }
                return api.put(`catch-raw/${id}`, cloned)
              })
              .catch(error => {
                if (error?.response?.status === 409) {
                  return Promise.reject({
                    isConflict: true,
                    id,
                    entity: 'catchRaw' as const,
                  })
                }
                console.log('error in catchPromises: ', error)
                return Promise.reject(error)
              })
          }
        )

        const deletePromises = qcCatchRawDeletions.map(
          (catchRawId: number) => {
            return api
              .delete(`catch-raw/${catchRawId}`)
              .then(() => catchRawId)
              .catch(error => {
                console.log('error deleting qc catch raw: ', error)
                showSlideAlert(
                  thunkAPI.dispatch,
                  generateErrorMessage(
                    error,
                    'Error during QC catch raw deletion'
                  ),
                  'error',
                  5000
                )
                return Promise.reject(error)
              })
          }
        )

        const trapResults = await Promise.allSettled(trapPromises)
        const catchResults = await Promise.allSettled(catchPromises)
        const deleteResults = await Promise.allSettled(deletePromises)

        const trapVisitResponse = []
        const conflictedTrapVisitIds: number[] = []

        for (const result of trapResults as any) {
          if (result.status === 'fulfilled') {
            trapVisitResponse.push(result?.value?.data)
          } else if (result.reason?.isConflict) {
            conflictedTrapVisitIds.push(result.reason.id)
          } else {
            console.log('trap qc submission fail: ', result)
          }
        }

        const catchRawResponse = []
        const conflictedCatchRawIds: number[] = []

        for (const result of catchResults as any) {
          if (result.status === 'fulfilled') {
            catchRawResponse.push(result?.value?.data)
          } else if (result.reason?.isConflict) {
            conflictedCatchRawIds.push(result.reason.id)
          } else {
            console.log('catch qc submission fail: ', result)
          }
        }

        const deletedCatchRawIds: number[] = []

        for (const result of deleteResults as any) {
          if (result.status === 'fulfilled') {
            deletedCatchRawIds.push(result.value)
          } else {
            console.log('catch qc deletion fail: ', result)
          }
        }

        if (conflictedTrapVisitIds.length || conflictedCatchRawIds.length) {
          thunkAPI.dispatch(
            removeConflictedQCSubmissions({
              conflictedTrapVisitIds,
              conflictedCatchRawIds,
            })
          )
          showSlideAlert(
            thunkAPI.dispatch,
            `${
              conflictedTrapVisitIds.length + conflictedCatchRawIds.length
            } QC edit(s) could not be saved because the record changed elsewhere since you started editing. It has been refreshed - please review and redo your edit.`,
            'warning',
            8000
          )
          await thunkAPI.dispatch(fetchPreviousTrapAndCatch())
        }

        showSlideAlert(
          thunkAPI.dispatch,
          `${trapVisitResponse.length} trap visit QC and ${catchRawResponse.length} catch QC submissions saved`,
          'success',
          5000
        )

        return {
          trapVisitResponse,
          catchRawResponse,
          deletedCatchRawIds,
        }
      }
    } catch (error) {
      console.log('288 error in postQCSubmissions: ', error)
      showSlideAlert(
        thunkAPI.dispatch,
        'Connection issue during QC submission',
        'error',
        5000
      )
    }
  }
)

export const fetchPreviousTrapAndCatch = createAsyncThunk(
  'trapVisitPostBundler/fetchPreviousTrapAndCatch',
  async (_, thunkAPI) => {
    const previousTrapVisits: any[] = []
    const previousCatchRaw: any[] = []
    try {
      const state = thunkAPI.getState() as RootState
      const userPrograms = state.userCredentials.userPrograms

      if (
        state.connectivity.isConnected &&
        state.connectivity.isInternetReachable
      ) {
        // allSettled, not all: one program failing (e.g. a 403 because the
        // stored program list is stale) must not throw away every other
        // program's records.
        const results = await Promise.allSettled(
          userPrograms.map(async program => {
            const trapVisitResponse = await api.get(
              `trap-visit/program/${program.programId}`
            )
            const catchRawResponse = await api.get(
              `catch-raw/program/${program.programId}`
            )
            let trapVisits = trapVisitResponse.data
            let catchRaws = catchRawResponse.data

            const alreadyActiveQCTrapVisitIds: number[] =
              state.trapVisitFormPostBundler.qcTrapVisitSubmissions.map(
                trapVisit => {
                  return trapVisit.createdTrapVisitResponse.id
                }
              )

            const previousTrapVisitsPayload: any[] = trapVisits.filter(
              (trapVisit: any) => {
                return !alreadyActiveQCTrapVisitIds.includes(
                  trapVisit.createdTrapVisitResponse.id
                )
              }
            )

            const alreadyActiveQCCatchRawIds: number[] =
              state.trapVisitFormPostBundler.qcCatchRawSubmissions.map(
                catchRaw => {
                  return catchRaw.createdCatchRawResponse.id
                }
              )

            const previousCatchRawPayload: any[] = catchRaws.filter(
              (catchRaw: any) => {
                return !alreadyActiveQCCatchRawIds.includes(
                  catchRaw?.createdCatchRawResponse?.id
                )
              }
            )

            previousTrapVisits.push(...previousTrapVisitsPayload)
            previousCatchRaw.push(...previousCatchRawPayload)
          })
        )

        const failedProgramIds = userPrograms
          .filter((_, i) => results[i].status === 'rejected')
          .map(program => program.programId)

        if (failedProgramIds.length) {
          results.forEach((result, i) => {
            if (result.status === 'rejected') {
              const reason: any = result.reason
              console.log(
                `fetchPreviousTrapAndCatch: program ${userPrograms[i].programId} failed`,
                reason?.response?.status ?? '',
                reason?.response?.data ?? reason?.message ?? reason
              )
            }
          })
          if (failedProgramIds.length === userPrograms.length) {
            return thunkAPI.rejectWithValue({ fetchFailed: true })
          }
          // Keep what's already stored for the programs that failed rather
          // than dropping them.
          const bundler = state.trapVisitFormPostBundler
          previousTrapVisits.push(
            ...bundler.previousTrapVisitSubmissions.filter((tv: any) =>
              failedProgramIds.includes(tv?.createdTrapVisitResponse?.programId)
            )
          )
          previousCatchRaw.push(
            ...bundler.previousCatchRawSubmissions.filter((cr: any) =>
              failedProgramIds.includes(cr?.createdCatchRawResponse?.programId)
            )
          )
        }

        return {
          previousTrapVisits,
          previousCatchRaw,
        }
      }
      // Offline: reject so the fulfilled reducer doesn't replace the stored
      // records with an empty list (it reads a missing payload as []).
      return thunkAPI.rejectWithValue({ offline: true })
    } catch (error) {
      if (error instanceof AxiosError) {
        console.log(
          '🚀 ~ file: trapVisitFormPostBundler.ts:349 ~ fetchPreviousTrapAndCatch error:',
          Object.entries(error)
        )
        const state = thunkAPI.getState() as RootState
        const connectivityState = state.connectivity
        const errorMessage = generateErrorMessage(
          error,
          'Error fetching previous trap and catch records (ln 367)'
        )
        const connectionError =
          !connectivityState.isConnected &&
          error.message.includes('network connection')
        {
          connectionError &&
            showSlideAlert(
              thunkAPI.dispatch,
              errorMessage,
              connectionError ? 'warning' : 'error',
              5000
            )
        }
      } else {
        console.log('fetchPreviousTrapAndCatch error:', error)
      }
      // Must be returned: without it the thunk "fulfills" with no payload and
      // the reducer wipes previousCatchRawSubmissions — which, among other
      // things, resets genetics sample-ID numbering back to 001.
      return thunkAPI.rejectWithValue({ fetchFailed: true })
    }
  }
)

const fetchWithPostParams = async (dispatch: any, postResults: any) => {
  const { trapVisitResponse, catchRawResponse } = postResults
  let fetchResults = null
  try {
    fetchResults = await dispatch(fetchPreviousTrapAndCatch())
    if (fetchResults.meta.requestStatus === 'fulfilled') {
      const fetchPayload = fetchResults.payload
      if (!fetchPayload) {
        return
      }
      const { previousTrapVisits, previousCatchRaw } = fetchPayload || {}

      const fetchedTrapUids = previousTrapVisits.map(
        (trap: any) => trap.createdTrapVisitResponse.trapVisitUid
      )
      const postedTrapUids = trapVisitResponse.map(
        (trap: any) => trap.createdTrapVisitResponse.trapVisitUid
      )

      const fetchedCatchRawIds = previousCatchRaw.map(
        (catchRaw: any) => catchRaw?.createdCatchRawResponse?.id
      )

      const postedCatchRawIds = catchRawResponse.map(
        (catchRaw: any) => catchRaw?.createdCatchRawResponse?.id
      )

      // check if every fetched values contain posted values
      const doesFetchContainPost = (arr: any, target: any) =>
        target.every((v: any) => arr.includes(v))

      let missedTrapVisitRecords: any[] = []
      let missedCatchRawRecords: any[] = []

      // check trap visit
      // if fetch DOES NOT contain post results
      if (!doesFetchContainPost(fetchedTrapUids, postedTrapUids)) {
        missedTrapVisitRecords = trapVisitResponse.filter((response: any) => {
          return !fetchedTrapUids.includes(
            response.createdTrapVisitResponse.trapVisitUid
          )
        })
      }

      // check catch raw
      // if fetch DOES NOT contain post results
      if (!doesFetchContainPost(fetchedCatchRawIds, postedCatchRawIds)) {
        missedCatchRawRecords = catchRawResponse.filter((response: any) => {
          return !fetchedCatchRawIds.includes(
            response?.createdCatchRawResponse?.id
          )
        })
      }

      if (missedTrapVisitRecords.length || missedCatchRawRecords.length) {
        dispatch(
          addMissingFetchedRecords({
            missedTrapVisitRecords,
            missedCatchRawRecords,
          })
        )
      }
    }
  } catch (error) {
    console.log(
      '🚀 ~ file: trapVisitFormPostBundler.ts:430 ~ fetchWithPostParams ~ error:',
      error
    )
  }
}

const getIndexOfDuplicateTrapVisit = ({
  errorDetail,
  failedTrapVisitSubmissions,
}: {
  errorDetail: string
  failedTrapVisitSubmissions: any[]
}) => {
  const errorDuplicateValues = getSubstring(
    errorDetail.slice(58),
    '(',
    ')'
  ).split(',')
  const programId = Number(errorDuplicateValues[0])
  const trapLocationId = Number(errorDuplicateValues[1])
  const trapVisitTimeStart = new Date(errorDuplicateValues[2])

  let index = -1

  failedTrapVisitSubmissions.forEach((submission, idx) => {
    const submissionTimeStart = new Date(submission.trapVisitTimeStart)
    if (
      submission.programId == programId &&
      submission.trapLocationId == trapLocationId &&
      submissionTimeStart.getTime() == trapVisitTimeStart.getTime()
    ) {
      index = idx
    }
  })

  return index
}

export const trapVisitPostBundler = createSlice({
  name: 'trapVisitPostBundler',
  initialState: initialState,
  reducers: {
    saveTrapVisitSubmission: (state, action) => {
      // Replace (not duplicate) any existing queued entry for this visit -
      // matters when resubmitting an edited pending draft.
      state.trapVisitSubmissions = state.trapVisitSubmissions.filter(
        (submission: any) =>
          submission.trapVisitUid !== action.payload.trapVisitUid
      )
      state.trapVisitSubmissions.push({ ...action.payload })
      state.submissionStatus = 'not-submitted'
    },
    saveCatchRawSubmissions: (state, action) => {
      const incomingUids = new Set(
        action.payload.map((submission: any) => submission.uid)
      )
      state.catchRawSubmissions = state.catchRawSubmissions
        .filter((submission: any) => !incomingUids.has(submission.uid))
        .concat(action.payload)
      state.submissionStatus = 'not-submitted'
    },
    clearSyncError: (state, action) => {
      const trapVisitUid: string = action.payload
      if (state.syncErrors) delete state.syncErrors[trapVisitUid]
    },
    // 'submitting...' is persisted; if the app was killed mid-upload it would
    // stay set and the thunk's condition would block every later upload.
    // Called once on startup, before any upload can start.
    resetStuckSubmissionStatus: state => {
      if (state.submissionStatus === 'submitting...') {
        state.submissionStatus = 'not-submitted'
      }
      if (!state.syncErrors) state.syncErrors = {}
    },
    withdrawTrapVisitSubmission: (state, action) => {
      // Removes a visit's queued-but-unsubmitted entries so a global auto-submit
      // (triggered by a reconnect while the user is mid-edit on the resume screen)
      // can't read/send the stale pre-edit payload. Same uid space as
      // saveTrapVisitSubmission/saveCatchRawSubmissions: trapVisitUid === tabId
      // === catchRawSubmission.uid. Re-added naturally next time the user reaches
      // handleSubmit() in IncompleteSections.tsx for the same tabId.
      const trapVisitUid = action.payload
      state.trapVisitSubmissions = state.trapVisitSubmissions.filter(
        (submission: any) => submission.trapVisitUid !== trapVisitUid
      )
      state.catchRawSubmissions = state.catchRawSubmissions.filter(
        (submission: any) => submission.uid !== trapVisitUid
      )
    },
    stageCatchRawQCDeletion: (state, action) => {
      const { catchRawId } = action.payload

      // Dedupe in case the same record is marked for deletion twice.
      state.qcCatchRawDeletions = state.qcCatchRawDeletions.filter(
        (id: number) => id !== catchRawId
      )
      state.qcCatchRawDeletions.push(catchRawId)

      // An edit queued earlier this session for the same record is moot once
      // it's marked for deletion - drop it so postQCSubmissions doesn't also
      // PUT a record it's about to DELETE.
      state.qcCatchRawSubmissions = state.qcCatchRawSubmissions.filter(
        (catchRaw: any) => catchRaw.createdCatchRawResponse.id !== catchRawId
      )

      // Optimistic removal from the "not yet QC'd" view, same as a submitted
      // edit disappearing from TrapQC/CatchMeasureQC's graphs - regardless of
      // connectivity, so the UI never implies success it hasn't earned while
      // also never looking like nothing happened.
      state.previousCatchRawSubmissions = state.previousCatchRawSubmissions.filter(
        (catchRaw: any) => catchRaw.createdCatchRawResponse.id !== catchRawId
      )
    },
    removeConflictedQCSubmissions: (state, action) => {
      const { conflictedTrapVisitIds, conflictedCatchRawIds } = action.payload
      if (conflictedTrapVisitIds?.length) {
        state.qcTrapVisitSubmissions = state.qcTrapVisitSubmissions.filter(
          (qcTrapVisit: any) =>
            !conflictedTrapVisitIds.includes(
              qcTrapVisit.createdTrapVisitResponse.id
            )
        )
      }
      if (conflictedCatchRawIds?.length) {
        state.qcCatchRawSubmissions = state.qcCatchRawSubmissions.filter(
          (qcCatchRaw: any) =>
            !conflictedCatchRawIds.includes(
              qcCatchRaw.createdCatchRawResponse.id
            )
        )
      }
    },
    trapVisitQCSubmission: (state, action) => {
      let { trapVisitId, userId, submission } = action.payload
      let visitHasStartedQC = false
      let qcTrapVisitIdx = -1

      state.qcTrapVisitSubmissions.forEach((trapVisit: any, idx: number) => {
        if (trapVisit.createdTrapVisitResponse.id === trapVisitId) {
          visitHasStartedQC = true
          qcTrapVisitIdx = idx
        }
      })

      // if trap visit has not started QC

      if (!visitHasStartedQC && qcTrapVisitIdx === -1) {
        let trapVisitIdx = -1

        state.previousTrapVisitSubmissions.forEach((trapVisit: any, idx) => {
          if (trapVisit.createdTrapVisitResponse.id === trapVisitId) {
            trapVisitIdx = idx
          }
        })

        let trapVisitToQC: any =
          state.previousTrapVisitSubmissions[trapVisitIdx]

        if (trapVisitToQC?.createdTrapVisitEnvironmentalResponse) {
          //env data
          trapVisitToQC.createdTrapVisitEnvironmentalResponse.forEach(
            (envMeasure: any) => {
              if (envMeasure.measureName === 'water temperature') {
                envMeasure.measureValueNumeric =
                  submission['Temperature'].y || null
                envMeasure.measureValueText =
                  submission['Temperature'].y || null
              }

              if (envMeasure.measureName === 'water turbidity') {
                envMeasure.measureValueNumeric =
                  submission['Turbidity'].y || null
                envMeasure.measureValueText = submission['Turbidity'].y || null
              }
            }
          )
        }

        if (trapVisitToQC?.createdTrapVisitResponse) {
          //trap visit record data
          console.log(`submission['Counter'].y`, submission['Counter'].y)
          trapVisitToQC.createdTrapVisitResponse.totalRevolutions =
            submission['Counter'].y || null
          trapVisitToQC.createdTrapVisitResponse.debrisVolumeGal =
            submission['Debris'].y || null
          trapVisitToQC.createdTrapVisitResponse.rpmAtStart =
            submission['RPM At Start'].y || null
          trapVisitToQC.createdTrapVisitResponse.rpmAtEnd =
            submission['RPM At End'].y || null
          trapVisitToQC.createdTrapVisitResponse.qcCompleted = true
          trapVisitToQC.createdTrapVisitResponse.qcCompletedAt =
            new Date().toISOString()
          trapVisitToQC.createdTrapVisitResponse.qcCompletedBy = userId
        }

        trapVisitToQC['stagedForSubmission'] = true

        state.previousTrapVisitSubmissions = [
          ...state.previousTrapVisitSubmissions.slice(0, trapVisitIdx),
          ...state.previousTrapVisitSubmissions.slice(trapVisitIdx + 1),
        ]
        state.qcTrapVisitSubmissions.push(trapVisitToQC)
      }
      // if trap visit has started QC
      else {
        let qcTrapVisit: any = state.qcTrapVisitSubmissions[qcTrapVisitIdx]

        qcTrapVisit.createdTrapVisitResponse.qcCompletedBy = userId

        // env data
        qcTrapVisit.createdTrapVisitEnvironmentalResponse.forEach(
          (envMeasure: any) => {
            if (envMeasure.measureName === 'water temperature') {
              envMeasure.measureValueNumeric =
                submission['Temperature'].y || null
              envMeasure.measureValueText = submission['Temperature'].y || null
            }

            if (envMeasure.measureName === 'water turbidity') {
              envMeasure.measureValueNumeric = submission['Turbidity'].y || null
              envMeasure.measureValueText = submission['Turbidity'].y || null
            }
          }
        )

        //trap visit record data
        qcTrapVisit.createdTrapVisitResponse.totalRevolutions =
          submission['Counter'].y || null
        qcTrapVisit.createdTrapVisitResponse.debrisVolumeGal =
          submission['Debris'].y || null
        qcTrapVisit.createdTrapVisitResponse.rpmAtStart =
          submission['RPM At Start'].y || null
        qcTrapVisit.createdTrapVisitResponse.rpmAtEnd =
          submission['RPM At End'].y || null

        state.qcTrapVisitSubmissions = [
          ...state.qcTrapVisitSubmissions.slice(0, qcTrapVisitIdx),
          ...state.qcTrapVisitSubmissions.slice(qcTrapVisitIdx + 1),
        ]

        state.qcTrapVisitSubmissions.push(qcTrapVisit)
      }
    },
    catchRawQCSubmission: (state, action) => {
      let { catchRawId, userId, submissions } = action.payload
      let catchHasStartedQC = false
      let qcCatchRawIdx = -1

      state.qcCatchRawSubmissions.forEach((catchRaw: any, idx: number) => {
        if (catchRaw.createdCatchRawResponse.id === catchRawId) {
          catchHasStartedQC = true
          qcCatchRawIdx = idx
        }
      })

      // if catch has not started QC
      if (!catchHasStartedQC && qcCatchRawIdx === -1) {
        let catchRawIdx = -1
        state.previousCatchRawSubmissions.forEach((catchRaw: any, idx) => {
          if (catchRaw.createdCatchRawResponse.id === catchRawId) {
            catchRawIdx = idx
          }
        })
        let catchRawToQC: any = state.previousCatchRawSubmissions[catchRawIdx]

        for (const submission of submissions) {
          switch (submission?.fieldName) {
            case 'Species':
              catchRawToQC.createdCatchRawResponse.taxonCode = submission.value
              break
            case 'Run':
              catchRawToQC.createdCatchRawResponse.captureRunClass =
                submission.value
              break
            case 'Life Stage':
              catchRawToQC.createdCatchRawResponse.lifeStage = submission.value
              break
            case 'Fork Length':
              catchRawToQC.createdCatchRawResponse.forkLength = Number(
                submission.value
              )
              break
            case 'Mark Type':
              console.log('mark type: ', submission.value)
              // if (catchRawToQC.createdExistingMarksResponse) {
              //   catchRawToQC.createdExistingMarksResponse[0].markTypeId =
              //     submission.value
              // } else {
              //   catchRawToQC.createdExistingMarksResponse = [
              //     {
              //       markTypeId: submission.value,
              //       markColorId: null,
              //       markPositionId: null,
              //     },
              //   ]
              // }
              break
            case 'Mark Color':
              // if (catchRawToQC.createdExistingMarksResponse) {
              //   catchRawToQC.createdExistingMarksResponse[0].markColorId =
              //     submission.value
              // } else {
              //   catchRawToQC.createdExistingMarksResponse = [
              //     {
              //       markColorId: submission.value,
              //       markTypeId: null,
              //       markPositionId: null,
              //     },
              //   ]
              // }
              break
            case 'Mark Position':
              // if (catchRawToQC.createdExistingMarksResponse) {
              //   catchRawToQC.createdExistingMarksResponse[0].markPositionId =
              //     submission.value
              // } else {
              //   catchRawToQC.createdExistingMarksResponse = [
              //     {
              //       markPositionId: submission.value,
              //       markTypeId: null,
              //       markColorId: null,
              //     },
              //   ]
              // }
              break
            case 'Mortality':
              catchRawToQC.createdCatchRawResponse.dead = submission.value
              break
            case 'Weight':
              catchRawToQC.createdCatchRawResponse.weight = Number(
                submission.value
              )
              break
            case 'Adipose Clipped':
              catchRawToQC.createdCatchRawResponse.adiposeClipped =
                submission.value
              break
            case 'Plus Count':
              catchRawToQC.createdCatchRawResponse.numFishCaught = Number(
                submission.value
              )
              break
            case 'Release Site':
              catchRawToQC.releaseResponse.releaseSiteId = submission.value
              break
            case 'Release Date':
              catchRawToQC.createdCatchRawResponse.releaseDate =
                submission.value
              break
            case 'Number Recaptured':
              catchRawToQC.createdCatchRawResponse.numFishCaught = Number(
                submission.value
              )
              break
            case 'Wild Fish Released':
              catchRawToQC.releaseResponse.totalWildFishReleased = Number(
                submission.value
              )
              break
            case 'Hatchery Fish Released':
              catchRawToQC.releaseResponse.totalHatcheryFishReleased = Number(
                submission.value
              )
              break
            case 'Comments':
              catchRawToQC.createdCatchRawResponse.qcComments = submission.value
              break
            default:
              break
          }

          if (submission?.isFullObject) {
            catchRawToQC.createdCatchRawResponse = {
              ...catchRawToQC.createdCatchRawResponse,
              ...submission.value,
            }
          }
        }

        catchRawToQC.createdCatchRawResponse.qcCompleted = true
        catchRawToQC.createdCatchRawResponse.qcTime = new Date().toISOString()
        catchRawToQC.createdCatchRawResponse.qcCompletedBy = userId

        catchRawToQC['stagedForSubmission'] = true

        state.previousCatchRawSubmissions = [
          ...state.previousCatchRawSubmissions.slice(0, catchRawIdx),
          ...state.previousCatchRawSubmissions.slice(catchRawIdx + 1),
        ]
        state.qcCatchRawSubmissions.push(catchRawToQC)
      }
      // if catch has started QC
      else {
        let qcCatchRaw: any = state.qcCatchRawSubmissions[qcCatchRawIdx]

        qcCatchRaw.createdCatchRawResponse.qcCompleted = true
        qcCatchRaw.createdCatchRawResponse.qcTime = new Date().toISOString()
        qcCatchRaw.createdCatchRawResponse.qcCompletedBy = userId

        for (const submission of submissions) {
          switch (submission?.fieldName) {
            case 'Species':
              qcCatchRaw.createdCatchRawResponse.taxonCode = submission.value
              break
            case 'Run':
              qcCatchRaw.createdCatchRawResponse.captureRunClass =
                submission.value
              break
            case 'Life Stage':
              qcCatchRaw.createdCatchRawResponse.lifeStage = submission.value
              break
            case 'Fork Length':
              qcCatchRaw.createdCatchRawResponse.forkLength = submission.value
              break
            case 'Mark Type':
              // if (qcCatchRaw.createdExistingMarksResponse) {
              //   qcCatchRaw.createdExistingMarksResponse[0].markTypeId =
              //     submission.value
              // } else {
              //   qcCatchRaw.createdExistingMarksResponse = [
              //     {
              //       markTypeId: submission.value,
              //       markColorId: null,
              //       markPositionId: null,
              //     },
              //   ]
              // }
              break
            case 'Mark Color':
              // if (qcCatchRaw.createdExistingMarksResponse) {
              //   qcCatchRaw.createdExistingMarksResponse[0].markColorId =
              //     submission.value
              // } else {
              //   qcCatchRaw.createdExistingMarksResponse = [
              //     {
              //       markColorId: submission.value,
              //       markTypeId: null,
              //       markPositionId: null,
              //     },
              //   ]
              // }
              break
            case 'Mark Position':
              // if (qcCatchRaw.createdExistingMarksResponse) {
              //   qcCatchRaw.createdExistingMarksResponse[0].markPositionId =
              //     submission.value
              // } else {
              //   qcCatchRaw.createdExistingMarksResponse = [
              //     {
              //       markPositionId: submission.value,
              //       markTypeId: null,
              //       markColorId: null,
              //     },
              //   ]
              // }
              break
            case 'Mortality':
              qcCatchRaw.createdCatchRawResponse.dead = submission.value
              break
            case 'Weight':
              qcCatchRaw.createdCatchRawResponse.weight = submission.value
              break
            case 'Adipose Clipped':
              qcCatchRaw.createdCatchRawResponse.adiposeClipped =
                submission.value
              break
            case 'Plus Count':
              qcCatchRaw.createdCatchRawResponse.numFishCaught = Number(
                submission.value
              )
              break
            case 'Release Site':
              qcCatchRaw.releaseResponse.releaseSiteId = submission.value
              break
            case 'Release Date':
              qcCatchRaw.createdCatchRawResponse.releaseDate = submission.value
              break
            case 'Number Recaptured':
              qcCatchRaw.createdCatchRawResponse.numFishCaught = Number(
                submission.value
              )
              break
            case 'Wild Fish Released':
              qcCatchRaw.releaseResponse.totalWildFishReleased = Number(
                submission.value
              )
              break
            case 'Hatchery Fish Released':
              qcCatchRaw.releaseResponse.totalHatcheryFishReleased = Number(
                submission.value
              )
              break
            case 'Comments':
              qcCatchRaw.createdCatchRawResponse.qcComments = submission.value
              break
            default:
              break
          }
          if (submission?.isFullObject) {
            qcCatchRaw.createdCatchRawResponse = {
              ...qcCatchRaw.createdCatchRawResponse,
              ...submission.value,
            }
          }
        }

        state.qcCatchRawSubmissions = [
          ...state.qcCatchRawSubmissions.slice(0, qcCatchRawIdx),
          ...state.qcCatchRawSubmissions.slice(qcCatchRawIdx + 1),
        ]
        state.qcCatchRawSubmissions.push(qcCatchRaw)
      }
    },
    resetTrapVisitFormPostBundler: () => {
      return initialState
    },
    clearPendingTrapVisitSubs: state => {
      state.trapVisitSubmissions = []
    },
    clearPendingCatchRawSubs: state => {
      state.catchRawSubmissions = []
    },
    addMissingFetchedRecords: (state, action) => {
      const { missedTrapVisitRecords, missedCatchRawRecords } = action.payload
      let missedTrapFetchUids = missedTrapVisitRecords.map(
        (trapVisit: any) => trapVisit.createdTrapVisitResponse.trapVisitUid
      )

      if (missedTrapVisitRecords.length) {
        state.previousTrapVisitSubmissions.push(...missedTrapVisitRecords)
        state.trapVisitSubmissions = state.trapVisitSubmissions.filter(
          (trapVisit: any) => {
            return !missedTrapFetchUids.includes(trapVisit.trapVisitUid)
          }
        )
      }

      if (missedCatchRawRecords.length) {
        state.previousCatchRawSubmissions.push(...missedCatchRawRecords)
        state.catchRawSubmissions = state.catchRawSubmissions.filter(
          (catchRaw: any) => {
            return !missedTrapFetchUids.includes(catchRaw.uid)
          }
        )
      }
    },
  },
  extraReducers: builder => {
    builder.addCase(PURGE, () => {
      return initialState
    })

    builder.addCase(
      postTrapVisitFormSubmissions.pending.type,
      (state, action) => {
        state.submissionStatus = 'submitting...'
      }
    )

    builder.addCase(
      postTrapVisitFormSubmissions.fulfilled.type,
      (state, action: any) => {
        const {
          failedTrapVisitSubmissions = [],
          succeededTrapVisitUids = [],
          syncErrors = {},
        } = action.payload ?? {}

        // Remove only what uploaded. Replacing the queue with this run's
        // failures (as before) wiped any visit queued while it was running.
        const succeeded = new Set<string>(succeededTrapVisitUids)
        state.trapVisitSubmissions = state.trapVisitSubmissions.filter(
          submission => !succeeded.has(submission.trapVisitUid)
        )
        state.catchRawSubmissions = state.catchRawSubmissions.filter(
          submission => !succeeded.has(submission.uid)
        )

        const nextSyncErrors = { ...(state.syncErrors ?? {}) }
        succeeded.forEach(uid => delete nextSyncErrors[uid])
        Object.assign(nextSyncErrors, syncErrors)
        state.syncErrors = nextSyncErrors

        state.submissionStatus = failedTrapVisitSubmissions.length
          ? 'submission-failed'
          : 'submission-successful'
      }
    )

    builder.addCase(postTrapVisitFormSubmissions.rejected.type, state => {
      state.submissionStatus = 'submission-failed'
    })

    builder.addCase(postQCSubmissions.fulfilled.type, (state, action: any) => {
      const {
        trapVisitResponse = [],
        catchRawResponse = [],
        deletedCatchRawIds = [],
      } = action.payload || {}

      // remove all updated trap visit and catch raw in trapVisitResponse and catchRawResponse from qcTrapVisitSubmissions and qcCatchRawSubmissions
      if (trapVisitResponse.length) {
        state.qcTrapVisitSubmissions = state.qcTrapVisitSubmissions.filter(
          (qcTrapVisit: any) => {
            let trapVisitResponseIds = trapVisitResponse.map(
              (trapVisit: any) => trapVisit.createdTrapVisitResponse.id
            )
            return !trapVisitResponseIds.includes(
              qcTrapVisit.createdTrapVisitResponse.id
            )
          }
        )
      }

      if (catchRawResponse.length) {
        state.qcCatchRawSubmissions = state.qcCatchRawSubmissions.filter(
          (qcCatchRaw: any) => {
            let catchRawResponseIds = catchRawResponse.map(
              (catchRaw: any) => catchRaw.createdCatchRawResponse.id
            )
            return !catchRawResponseIds.includes(
              qcCatchRaw.createdCatchRawResponse.id
            )
          }
        )
      }

      if (trapVisitResponse.length) {
        state.previousTrapVisitSubmissions.push(...trapVisitResponse)
      }

      if (catchRawResponse.length) {
        state.previousCatchRawSubmissions.push(...catchRawResponse)
      }

      if (deletedCatchRawIds.length) {
        state.qcCatchRawDeletions = state.qcCatchRawDeletions.filter(
          (id: number) => !deletedCatchRawIds.includes(id)
        )
      }
    })

    builder.addCase(fetchPreviousTrapAndCatch.pending.type, state => {
      state.fetchStatus = 'fetch-pending'
    })

    builder.addCase(
      fetchPreviousTrapAndCatch.fulfilled.type,
      (state, action: any) => {
        const { previousTrapVisits, previousCatchRaw } = action.payload || {}
        state.previousTrapVisitSubmissions = previousTrapVisits || []
        state.previousCatchRawSubmissions = previousCatchRaw || []
        state.fetchStatus = 'fetch-successful'
      }
    )

    builder.addCase(
      fetchPreviousTrapAndCatch.rejected.type,
      (state, action) => {
        state.fetchStatus = 'fetch-failed'
      }
    )

  },
})

export const {
  clearSyncError,
  resetStuckSubmissionStatus,
  saveTrapVisitSubmission,
  saveCatchRawSubmissions,
  withdrawTrapVisitSubmission,
  stageCatchRawQCDeletion,
  removeConflictedQCSubmissions,
  trapVisitQCSubmission,
  catchRawQCSubmission,
  resetTrapVisitFormPostBundler,
  clearPendingTrapVisitSubs,
  clearPendingCatchRawSubs,
  addMissingFetchedRecords,
  // addMissingFetchedTrapVisitSubs,
  // addMissingFetchedCatchRawSubs,
} = trapVisitPostBundler.actions

export default trapVisitPostBundler.reducer
