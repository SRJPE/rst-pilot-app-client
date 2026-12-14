import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react'
import { AppState } from 'react-native'
import { flushPersistedState } from '../utils/persistence'

type SaveHandler = (() => void) | null

interface FormSaveContextType {
  registerSaveHandler: (fn: SaveHandler) => void
  saveCurrentForm: () => void
}

const FormSaveContext = createContext<FormSaveContextType>({
  registerSaveHandler: () => {},
  saveCurrentForm: () => {},
})

export const FormSaveProvider = ({
  children,
}: {
  children: React.ReactNode
}) => {
  const handlerRef = useRef<SaveHandler>(null)

  // iOS can kill a backgrounded app without warning, so write any pending
  // redux-persist changes as soon as the app leaves the foreground. Form
  // screens also autosave drafts (useFormDraftAutosave). This doesn't call
  // saveCurrentForm, because a screen's full save marks steps completed.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushPersistedState()
      }
    })
    return () => subscription.remove()
  }, [])

  const registerSaveHandler = useCallback((fn: SaveHandler) => {
    handlerRef.current = fn
  }, [])

  const saveCurrentForm = useCallback(() => {
    handlerRef.current?.()
  }, [])

  return (
    <FormSaveContext.Provider value={{ registerSaveHandler, saveCurrentForm }}>
      {children}
    </FormSaveContext.Provider>
  )
}

export const useFormSave = () => useContext(FormSaveContext)
