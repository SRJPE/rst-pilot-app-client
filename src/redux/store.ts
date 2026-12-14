import { configureStore } from '@reduxjs/toolkit'
import {
  persistStore,
  FLUSH,
  REHYDRATE,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
} from 'redux-persist'

import rootReducer from './reducers'
import { logEvent } from '../utils/observe'

export const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      // serializableCheck: {
      //   ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      // },
      immutableCheck: false,
      serializableCheck: false,
    }),
})

// Time from store creation to every persisted slice being restored. Rehydrate
// has no timeout any more (reducers/index.ts), so this shows how long a
// cold start actually waits.
const rehydrateStartedAt = Date.now()
export const persistor = persistStore(store, null, () => {
  logEvent('app.rehydrated', { durationMs: Date.now() - rehydrateStartedAt })
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
