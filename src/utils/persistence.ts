import { persistor } from '../redux/store'
import { reportError } from './observe'

/**
 * Writes every pending redux-persist change to AsyncStorage right away and
 * resolves once those writes finish.
 *
 * redux-persist normally writes on a timer, one slice at a time. Await this
 * after saving data you can't afford to lose and before any change that
 * depends on that save having reached disk (for example, resetting the form
 * slices after moving a visit into the post bundler). Never throws: a failed
 * flush is logged, and the timer-driven write will still try again.
 */
export const flushPersistedState = async (): Promise<void> => {
  try {
    await persistor.flush()
  } catch (error) {
    console.log('persistor flush error: ', error)
    reportError(error)
  }
}
