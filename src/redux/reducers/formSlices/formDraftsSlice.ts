import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { resetTabsSlice } from './tabSlice'

/**
 * Crash-safety copies of what is typed on a form screen, saved as the user
 * types (see useFormDraftAutosave). A screen's real slice (visitSetup,
 * trapOperations, ...) is only written when the user leaves the screen, so
 * without these a crash or restart lost everything entered on the current
 * screen.
 *
 * Keyed by `${screenKey}:${tabId}`. A draft is removed when that screen's
 * real save runs for that tab (discardFormDraft), and all drafts go when the
 * visit's tabs are reset (submit or discard).
 */
export interface FormDraftI {
  values: any
  savedAt: string
}

export interface FormDraftsStateI {
  drafts: { [draftKey: string]: FormDraftI }
}

const initialState: FormDraftsStateI = {
  drafts: {},
}

export const formDraftsSlice = createSlice({
  name: 'formDrafts',
  initialState,
  reducers: {
    resetFormDraftsSlice: () => initialState,
    saveFormDraft: (
      state,
      action: PayloadAction<{ draftKey: string; values: any }>
    ) => {
      state.drafts[action.payload.draftKey] = {
        values: action.payload.values,
        savedAt: new Date().toISOString(),
      }
    },
    clearFormDraft: (state, action: PayloadAction<string>) => {
      delete state.drafts[action.payload]
    },
  },
  extraReducers: builder => {
    // Tabs are reset when a visit is submitted or discarded. Drafts belong to
    // that visit, so they go with it. Anything discarded by mistake can be
    // brought back from the recovery backup.
    builder.addCase(resetTabsSlice, () => initialState)
  },
})

export const { resetFormDraftsSlice, saveFormDraft, clearFormDraft } =
  formDraftsSlice.actions

export default formDraftsSlice.reducer
