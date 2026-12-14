import { CommonActions } from '@react-navigation/native'
import {
  resetNavigationSlice,
  updateActiveStep,
} from '../redux/reducers/formSlices/navigationSlice'

// Where a restarted app should reopen an in-progress visit, keyed by the
// persisted step name. Screens that need route params (Add Fish, Batch Count,
// Multi Species) or that are only stops on the way to another screen go back
// to the main form screen they came from. Anything not listed reopens at
// Visit Setup.
export const hasTrapVisitInProgress = (state: any) =>
  Object.keys(state?.tabSlice?.tabs ?? {}).length > 0

const RESUME_ROUTE_BY_STEP_NAME: { [stepName: string]: string } = {
  'Visit Setup': 'Visit Setup',
  'Trap Operations': 'Trap Operations',
  'Fish Processing': 'Fish Processing',
  'Fish Input': 'Fish Input',
  'Add Fish': 'Fish Input',
  'Batch Count': 'Fish Input',
  'Multi Species': 'Fish Input',
  'Trap Post-Processing': 'Trap Post-Processing',
  'Fish Holding': 'Fish Holding',
  'Incomplete Sections': 'Incomplete Sections',
  'High Flows': 'Trap Operations',
  'High Temperatures': 'Trap Operations',
  'Non Functional Trap': 'Trap Operations',
  'No Fish Caught': 'Fish Processing',
  'End Trapping': 'Trap Post-Processing',
  'Started Trapping': 'Trap Post-Processing',
}

/**
 * The form route (and its step number) for picking up the visit in
 * progress, or Visit Setup when there isn't one. Used when the form stack
 * first mounts after a launch (PersistGate has restored redux by then) and by
 * Home's Trap Visit button, so a restart reopens the visit at the step the
 * user was on instead of Visit Setup, where Back or picking a stream would
 * clear the visit.
 */
export const getTrapVisitResumeRoute = (state: any) => {
  if (!hasTrapVisitInProgress(state))
    return { routeName: 'Visit Setup', step: 1 }

  const steps = state?.navigation?.steps ?? {}
  const activeStepName = steps?.[state?.navigation?.activeStep]?.name
  const routeName = RESUME_ROUTE_BY_STEP_NAME[activeStepName] ?? 'Visit Setup'
  const stepKey = Object.keys(steps).find(key => steps[key].name === routeName)
  return { routeName, step: stepKey ? Number(stepKey) : 1 }
}

/**
 * Opens the Trap Visit Form. With a visit in progress (e.g. after the app
 * restarted mid-visit), it reopens at the step the user was on. Before this,
 * Home's button always reset to Visit Setup, where pressing Back or changing
 * the stream clears the visit.
 */
export const openTrapVisitForm = ({
  navigation,
  dispatch,
  state,
}: {
  navigation: any
  dispatch: any
  state: any
}) => {
  const { routeName, step } = getTrapVisitResumeRoute(state)
  if (step > 1) {
    dispatch(updateActiveStep(step))
  } else {
    dispatch(resetNavigationSlice())
  }
  navigation.dispatch(
    CommonActions.reset({
      index: 0,
      routes: [
        {
          name: 'Trap Visit Form',
          state: { routes: [{ name: routeName }] },
        },
      ],
    })
  )
  navigation.navigate('Trap Visit Form', { screen: routeName })
}
