import { useEffect, useRef } from 'react'
import { cloneDeep } from 'lodash'
import { AppState } from 'react-native'
import { useDispatch, useStore } from 'react-redux'
import {
  clearFormDraft,
  saveFormDraft,
} from '../../redux/reducers/formSlices/formDraftsSlice'
import { flushPersistedState } from '../persistence'
import { logEvent, reportError } from '../observe'

const AUTOSAVE_DEBOUNCE_MS = 750

export type FormDraftScreenKey =
  | 'visitSetup'
  | 'trapOperations'
  | 'fishProcessing'
  | 'trapPostProcessing'
  | 'incompleteSections'

export const getFormDraftKey = (
  screenKey: FormDraftScreenKey,
  tabId: string | null | undefined
) => (tabId && tabId !== 'placeholderId' ? `${screenKey}:${tabId}` : null)

// Autosaves waiting on their debounce, by draft key. Kept at module level so
// discardFormDraft can cancel one. Otherwise a keystroke just before a real
// save could write a stale draft back after the save cleared it.
const pendingAutosaves: { [draftKey: string]: ReturnType<typeof setTimeout> } =
  {}

const cancelPendingAutosave = (draftKey: string) => {
  if (pendingAutosaves[draftKey]) {
    clearTimeout(pendingAutosaves[draftKey])
    delete pendingAutosaves[draftKey]
  }
}

// Store a copy, never Formik's live values object: Redux Toolkit deep-freezes
// whatever goes into state, which would freeze the form's own values and make
// any later write to them throw ("Cannot add new property ...").
const saveDraft = (dispatch: any, draftKey: string, values: any) => {
  dispatch(saveFormDraft({ draftKey, values: cloneDeep(values) }))
}

/** The saved draft for a screen and tab, or null. */
export const readFormDraft = (
  state: any,
  screenKey: FormDraftScreenKey,
  tabId: string | null | undefined
) => {
  const draftKey = getFormDraftKey(screenKey, tabId)
  const draft = draftKey ? state?.formDrafts?.drafts?.[draftKey]?.values : null
  // A copy: what comes out of Redux is frozen, and it goes back into Formik.
  return draft ? cloneDeep(draft) : null
}

/**
 * Call from a screen's real save (its onSubmit) once the values are in the
 * screen's slice: the draft is no longer needed.
 */
export const discardFormDraft = (
  dispatch: any,
  screenKey: FormDraftScreenKey,
  tabId: string | null | undefined
) => {
  const draftKey = getFormDraftKey(screenKey, tabId)
  if (!draftKey) return
  cancelPendingAutosave(draftKey)
  dispatch(clearFormDraft(draftKey))
}

/**
 * Saves `values` as a draft while the user types (debounced), and right away
 * when the app goes to the background. On mount it puts back a draft left
 * by a crash or restart, by calling `restore` once with the saved values.
 *
 * Use it where the values live (inside a Formik render function), and only
 * after the tab exists: with no tabId nothing is saved.
 */
export const useFormDraftAutosave = ({
  screenKey,
  tabId,
  values,
  restore,
  enabled = true,
}: {
  screenKey: FormDraftScreenKey
  tabId: string | null | undefined
  values: any
  restore?: (draftValues: any) => void
  enabled?: boolean
}) => {
  const dispatch = useDispatch()
  const store = useStore()
  const draftKey = enabled ? getFormDraftKey(screenKey, tabId) : null

  const latestValuesRef = useRef(values)
  latestValuesRef.current = values

  // Skip the first autosave after mount or a restore. Those values are
  // already in the slice or the draft, and saving them again would only make
  // an untouched screen look like it has unsaved edits.
  const skipNextSaveRef = useRef(true)

  // Put back a leftover draft, once per draft key (each tab).
  useEffect(() => {
    skipNextSaveRef.current = true
    if (!draftKey || !restore) return
    const draft = readFormDraft(store.getState(), screenKey, tabId)
    if (draft) {
      try {
        restore(draft)
        logEvent('trap_visit.draft_restored', { screen: screenKey })
      } catch (error) {
        console.log(`restore ${draftKey} draft error: `, error)
        reportError(error)
      }
    }
  }, [draftKey])

  // Debounced save on every change.
  useEffect(() => {
    if (!draftKey) return
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false
      return
    }
    cancelPendingAutosave(draftKey)
    pendingAutosaves[draftKey] = setTimeout(() => {
      delete pendingAutosaves[draftKey]
      saveDraft(dispatch, draftKey, latestValuesRef.current)
    }, AUTOSAVE_DEBOUNCE_MS)
  }, [values, draftKey])

  // Save and flush right away when the app leaves the foreground, since iOS
  // can kill a backgrounded app without warning.
  useEffect(() => {
    if (!draftKey) return
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (pendingAutosaves[draftKey]) {
          cancelPendingAutosave(draftKey)
          saveDraft(dispatch, draftKey, latestValuesRef.current)
        }
        flushPersistedState()
      }
    })
    return () => subscription.remove()
  }, [draftKey])

  // On unmount (screen or tab change), write a still-pending save at once
  // rather than drop the last few keystrokes. If the screen's real save also
  // runs, it calls discardFormDraft and the draft is cleared again.
  useEffect(() => {
    return () => {
      if (draftKey && pendingAutosaves[draftKey]) {
        cancelPendingAutosave(draftKey)
        saveDraft(dispatch, draftKey, latestValuesRef.current)
      }
    }
  }, [draftKey])
}
