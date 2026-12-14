import {
  restoreRecoveryBackup,
  saveRecoveryBackup,
} from '../redux/reducers/recoveryBackupSlice'
import { hasTrapVisitInProgress } from './trapVisitResume'
import { flushPersistedState } from './persistence'
import { logEvent, reportError } from './observe'

/**
 * Every slice that makes up a trap visit in progress. Each one's reducer is
 * wrapped with withRecoveryRestore in reducers/index.ts. Add a slice to both
 * places.
 */
export const RECOVERABLE_SLICE_KEYS = [
  'visitSetup',
  'trapOperations',
  'fishProcessing',
  'fishInput',
  'addFishDraft',
  'trapPostProcessing',
  'batchCount',
  'tabSlice',
  'navigation',
  'addMarksOrTags',
  'addGeneticSamples',
  'paperEntry',
  'formDrafts',
] as const

const stripPersistMeta = (sliceState: any) => {
  if (!sliceState || typeof sliceState !== 'object') return sliceState
  const { _persist, ...rest } = sliceState
  return rest
}

/**
 * Saves a copy of the visit in progress before something clears it without
 * submitting. Call it before dispatching the resets. Does nothing if there's
 * no visit in progress. Never throws: a failed backup must not block the user.
 */
export const backupTrapVisitInProgress = (
  dispatch: any,
  state: any,
  reason: string
) => {
  try {
    if (!hasTrapVisitInProgress(state)) return
    const snapshot: { [sliceKey: string]: any } = {}
    RECOVERABLE_SLICE_KEYS.forEach(sliceKey => {
      snapshot[sliceKey] = stripPersistMeta(state?.[sliceKey])
    })
    dispatch(saveRecoveryBackup({ snapshot, reason }))
    logEvent('trap_visit.backup_saved', { reason })
    flushPersistedState()
  } catch (error) {
    console.log('backupTrapVisitInProgress error (non-fatal): ', error)
    reportError(error)
  }
}

/** Puts the last backed-up visit back into the form, replacing what's there. */
export const restoreTrapVisitBackup = async (dispatch: any, state: any) => {
  const snapshot = state?.recoveryBackup?.snapshot
  if (!snapshot) return false
  dispatch(restoreRecoveryBackup(snapshot))
  logEvent('trap_visit.backup_restored')
  await flushPersistedState()
  return true
}
