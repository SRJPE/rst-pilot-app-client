import { createAction, createSlice, PayloadAction } from '@reduxjs/toolkit'

/**
 * Last copy of a trap visit in progress, taken just before something clears
 * it without submitting (changing the stream, Back on Visit Setup). Lets a
 * visit discarded by mistake be restored from the Inspector screen.
 */
export interface RecoveryBackupStateI {
  snapshot: { [sliceKey: string]: any } | null
  savedAt: string | null
  reason: string | null
}

const initialState: RecoveryBackupStateI = {
  snapshot: null,
  savedAt: null,
  reason: null,
}

/**
 * Puts a snapshot back. Each restorable slice's reducer is wrapped with
 * withRecoveryRestore (reducers/index.ts), which swaps in its part of the
 * snapshot. The swap happens inside persistReducer, so the restored state is
 * also written to storage.
 */
export const restoreRecoveryBackup = createAction<{
  [sliceKey: string]: any
}>('recoveryBackup/restore')
/**
 * Wraps a slice reducer so restoreRecoveryBackup swaps in that slice's part of
 * the snapshot. Apply it inside persistReducer so the restored state is
 * persisted.
 */
export const withRecoveryRestore =
  <S>(sliceKey: string, reducer: (state: S | undefined, action: any) => S) =>
  (state: S | undefined, action: any): S => {
    if (
      action?.type === restoreRecoveryBackup.type &&
      action.payload &&
      sliceKey in action.payload &&
      action.payload[sliceKey]
    ) {
      return action.payload[sliceKey] as S
    }
    return reducer(state, action)
  }

export const recoveryBackupSlice = createSlice({
  name: 'recoveryBackup',
  initialState,
  reducers: {
    saveRecoveryBackup: (
      state,
      action: PayloadAction<{ snapshot: any; reason: string }>
    ) => {
      state.snapshot = action.payload.snapshot
      state.reason = action.payload.reason
      state.savedAt = new Date().toISOString()
    },
  },
})

export const { saveRecoveryBackup } = recoveryBackupSlice.actions

export default recoveryBackupSlice.reducer
