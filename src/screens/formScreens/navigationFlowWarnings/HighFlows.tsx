import { Button, Heading, Icon, Image, Text, View, VStack } from 'native-base'
import Ionicons from '@expo/vector-icons/Ionicons'
import NavButtons from '../../../components/formContainer/NavButtons'
import { connect, useDispatch } from 'react-redux'
import { AppDispatch, RootState } from '../../../redux/store'
import { useRef, useState } from 'react'
import {
  numOfFormSteps,
  resetNavigationSlice,
} from '../../../redux/reducers/formSlices/navigationSlice'
import {
  postTrapVisitFormSubmissions,
  saveTrapVisitSubmission,
} from '../../../redux/reducers/postSlices/trapVisitFormPostBundler'
import { resetGeneticSamplesSlice } from '../../../redux/reducers/formSlices/addGeneticSamplesSlice'
import { resetMarksOrTagsSlice } from '../../../redux/reducers/formSlices/addMarksOrTagsSlice'
import { resetFishInputSlice } from '../../../redux/reducers/formSlices/fishInputSlice'
import { resetFishProcessingSlice } from '../../../redux/reducers/formSlices/fishProcessingSlice'
import { resetTrapPostProcessingSlice } from '../../../redux/reducers/formSlices/trapPostProcessingSlice'
import { resetTrapOperationsSlice } from '../../../redux/reducers/formSlices/trapOperationsSlice'
import { resetVisitSetupSlice } from '../../../redux/reducers/formSlices/visitSetupSlice'
import { resetPaperEntrySlice } from '../../../redux/reducers/formSlices/paperEntrySlice'
import { resetTabsSlice } from '../../../redux/reducers/formSlices/tabSlice'
import { resetBatchCountSlice } from '../../../redux/reducers/formSlices/batchCountSlice'
import { flatten, uniq } from 'lodash'
import { TabStateI } from '../../../redux/reducers/formSlices/tabSlice'
import { saveTrapVisitInformation } from '../../../redux/reducers/markRecaptureSlices/releaseTrialDataEntrySlice'
import { showSlideAlert } from '../../../redux/reducers/slideAlertSlice'
import {
  returnDefinitionArray,
  calcAvgValue,
  returnNullableTableId,
  findTrapLocationIds,
} from '../../../utils/utils'
import { buildTrapVisitEnvironmentalForProgram } from '../../../utils/helpers/trapVisitEnvironmental'
import { saveDraftForTab } from '../../../redux/reducers/formSlices/pendingVisitDraftsSlice'
import { resolveSubmissionTrapLocationId } from '../../../utils/helpers/deriveTrapLocationId'
import { flushPersistedState } from '../../../utils/persistence'
import { reportError } from '../../../utils/observe'

const mapStateToProps = (state: RootState) => {
  return {
    visitSetupState: state.visitSetup,
    visitSetupDefaultState: state.visitSetupDefaults,
    fishProcessingState: state.fishProcessing,
    trapPostProcessingState: state.trapPostProcessing,
    trapOperationsState: state.trapOperations,
    dropdownsState: state.dropdowns,
    connectivityState: state.connectivity,
    fishInputState: state.fishInput,
    paperEntryState: state.paperEntry,
    tabState: state.tabSlice,
    addGeneticSamplesState: state.addGeneticSamples,
    appliedMarksState: state.addMarksOrTags,
    userCredentialsStore: state.userCredentials,
  }
}

const HighFlows = ({
  navigation,
  visitSetupState,
  visitSetupDefaultState,
  fishProcessingState,
  trapPostProcessingState,
  trapOperationsState,
  dropdownsState,
  connectivityState,
  fishInputState,
  paperEntryState,
  tabState,
  userCredentialsStore,
}: {
  navigation: any
  visitSetupState: any
  visitSetupDefaultState: any
  fishProcessingState: any
  trapPostProcessingState: any
  trapOperationsState: any
  dropdownsState: any
  connectivityState: any
  fishInputState: any
  paperEntryState: any
  tabState: TabStateI
  userCredentialsStore: any
}) => {
  const dispatch = useDispatch<AppDispatch>()

  const [isSubmitting, setIsSubmitting] = useState(false)
  const hasSubmittedRef = useRef(false)

  // Snapshot the untouched, per-screen wizard state for every open tab so it
  // can be reopened/edited later if this submission doesn't sync (offline or
  // a failed POST). Wrapped by the caller in try/catch so any failure here
  // can never block the real submission below.
  const snapshotPendingDrafts = () => {
    const allTabIds = Object.keys(tabState?.tabs || {})
    allTabIds.forEach(tabId => {
      const tabInfo = tabState.tabs[tabId]
      dispatch(
        saveDraftForTab({
          tabId,
          tabName: tabInfo?.name,
          trapSite: tabInfo?.trapSite,
          groupId: tabInfo?.groupId,
          timestamp: new Date().toISOString(),
          visitSetupTab: visitSetupState[tabId],
          trapOperationsTab: trapOperationsState[tabId],
          fishProcessingTab: fishProcessingState[tabId],
          trapPostProcessingTab: trapPostProcessingState[tabId],
          fishInputTab: fishInputState[tabId],
        })
      )
    })
  }

  const handleSubmit = async () => {
    console.log('handleSubmit')
    if (hasSubmittedRef.current) return // If already submitted, return early
    try {
      saveTrapVisits()
      try {
        snapshotPendingDrafts()
      } catch (draftError) {
        console.log('snapshotPendingDrafts error (non-fatal): ', draftError)
        reportError(draftError)
      }
      // Make sure the visit has reached disk in the post bundler (and the
      // drafts snapshot) before the form slices are cleared. Otherwise a crash
      // between the two writes could save the cleared form without the
      // submission. If saving above throws, we never get here and nothing is
      // reset.
      await flushPersistedState()
      resetAllFormSlices()

      hasSubmittedRef.current = true // Set submitted state to true

      if (
        connectivityState.isConnected &&
        connectivityState.isInternetReachable
      ) {
        dispatch(postTrapVisitFormSubmissions())
      } else {
        console.log('Connection issue during submission')
        showSlideAlert(
          dispatch,
          'Connection issue during trap visit submission',
          'error',
          5000
        )
      }
    } catch (error) {
      console.log('submit error: ', error)
      reportError(error)
    } finally {
      setIsSubmitting(false) // Reset submitting state after handling submission
    }
  }

  const resetAllFormSlices = () => {
    dispatch(resetNavigationSlice())
    dispatch(resetGeneticSamplesSlice())
    dispatch(resetMarksOrTagsSlice())
    dispatch(resetFishInputSlice())
    dispatch(resetBatchCountSlice())
    dispatch(resetFishProcessingSlice())
    dispatch(resetTrapPostProcessingSlice())
    dispatch(resetTrapOperationsSlice())
    dispatch(resetVisitSetupSlice())
    dispatch(resetPaperEntrySlice())
    dispatch(resetTabsSlice())
  }

  const findCrewIdsFromSelectedCrewNames = (
    selectedCrewNames: Array<string>
  ) => {
    // ['james', 'steve']
    const allCrewObjects = flatten(visitSetupDefaultState.crewMembers) // [{..., name: 'james', programId: 1},]

    const selectedCrewNamesMap: any = selectedCrewNames.reduce(
      (acc, name: string) => ({
        ...acc,
        [name]: true,
      }),
      {}
    )

    const filteredNames = uniq(
      allCrewObjects
        .filter(
          (obj: any) => selectedCrewNamesMap[`${obj.firstName} ${obj.lastName}`]
        )
        .map((obj: any) => obj.personnelId)
    )
    //if the array contains a single string, return the string in an array
    return filteredNames
  }

  const saveTrapVisits = () => {
    const trapFunctioningValues = returnDefinitionArray(
      dropdownsState.values.trapFunctionality
    )
    const whyTrapNotFunctioningValues = returnDefinitionArray(
      dropdownsState.values.whyTrapNotFunctioning
    )
    const fishProcessedValues = returnDefinitionArray(
      dropdownsState.values.fishProcessed
    )
    const whyFishNotProcessedValues = returnDefinitionArray(
      dropdownsState.values.whyFishNotProcessed
    )
    const trapStatusAtEndValues = returnDefinitionArray(
      dropdownsState.values.trapStatusAtEnd
    )

    const tabIds = Object.keys(tabState.tabs)

    tabIds.forEach(id => {
      const waterTurbidityIsPresent =
        trapOperationsState[id].values.waterTurbidity !== '' &&
        trapOperationsState[id].values.waterTurbidity !== null

      const {
        rpm1: startRpm1,
        rpm2: startRpm2,
        rpm3: startRpm3,
      } = trapOperationsState?.[id]?.values || {}

      const selectedCrewNames: string[] = [...visitSetupState[id].values.crew] // ['james', 'steve']

      const selectedCrewIds =
        findCrewIdsFromSelectedCrewNames(selectedCrewNames)
      const trapVisitSubmission = {
        trapVisitUid: id,
        crew: selectedCrewIds,
        programId: visitSetupState[id].values.programId,
        visitTypeId: null,
        trapLocationId: resolveSubmissionTrapLocationId({
          storedTrapLocationId: visitSetupState[id].values.trapLocationId,
          trapName: visitSetupState[id].values.trapName,
          trapSite: visitSetupState[id].values.trapSite,
          trapLocations: visitSetupDefaultState?.trapLocations,
        }),
        isPaperEntry: visitSetupState[id].isPaperEntry,
        trapVisitTimeStart: null,
        trapVisitTimeEnd: trapOperationsState?.[id]?.values?.trapVisitStopTime,
        fishProcessed: returnNullableTableId(
          fishProcessedValues.indexOf('not recorded')
        ),
        whyFishNotProcessed: returnNullableTableId(
          whyFishNotProcessedValues.indexOf('not recorded')
        ),
        sampleGearId: null,
        coneDepth: trapOperationsState?.[id]?.values?.coneDepth
          ? parseFloat(trapOperationsState?.[id]?.values?.coneDepth)
          : null,
        trapInThalweg:
          typeof trapOperationsState?.[id]?.values?.trapInThalweg === 'boolean'
            ? trapOperationsState?.[id]?.values?.trapInThalweg
            : null,
        trapFunctioning: returnNullableTableId(
          trapFunctioningValues.indexOf(
            trapOperationsState?.[id]?.values?.trapStatus
          )
        ),
        whyTrapNotFunctioning: returnNullableTableId(
          whyTrapNotFunctioningValues.indexOf(
            trapOperationsState?.[id]?.values?.reasonNotFunc
          )
        ),
        trapStatusAtEnd: returnNullableTableId(
          trapStatusAtEndValues.indexOf(`Restart Trap`.toLowerCase())
        ),
        totalRevolutions: null,
        rpmAtStart: calcAvgValue([startRpm1, startRpm2, startRpm3]),
        // rpmAtEnd: calcAvgValue([endRpm1, endRpm2, endRpm3]),
        trapVisitEnvironmental: buildTrapVisitEnvironmentalForProgram({
          // Merged, so environmental fields configured in either section resolve.
          values: {
            ...(trapOperationsState?.[id]?.values ?? {}),
            ...(trapPostProcessingState?.[id]?.values ?? {}),
            waterTurbidityIsPresent,
          },
          // The three legacy rows read from Trap Operations only, as they
          // always have - a blank post-processing field must not overwrite a
          // real operations reading.
          baseValues: {
            ...(trapOperationsState?.[id]?.values ?? {}),
            waterTurbidityIsPresent,
          },
          programId: visitSetupState?.[id]?.values.programId,
          programs: visitSetupDefaultState.programs,
        }),
        trapCoordinates: {
          xCoord: trapPostProcessingState?.[id]?.values?.trapLatitude || null,
          yCoord: trapPostProcessingState?.[id]?.values?.trapLongitude || null,
          datum: null,
          projection: null,
        },
        inHalfConeConfiguration:
          trapOperationsState?.[id]?.values?.coneSetting === 'half'
            ? true
            : false,
        debrisVolumeGal: trapPostProcessingState?.[id]?.values?.debrisVolume
          ? parseFloat(trapPostProcessingState?.[id]?.values?.debrisVolume)
          : null,
        qcCompleted: null,
        qcCompletedAt: null,
        comments: paperEntryState[id]
          ? paperEntryState[id].values.comments
          : null,
        createdBy: userCredentialsStore.id,
      }

      dispatch(saveTrapVisitSubmission(trapVisitSubmission))

      dispatch(
        saveTrapVisitInformation({
          crew: visitSetupState[tabIds[0]].values.crew,
          programId: visitSetupState[tabIds[0]].values.programId,
          trapLocationIds: findTrapLocationIds(visitSetupState),
        })
      )
    })
  }
  const handlePressCallTeamLead = () => {
    console.log('🚀 ~ pressed')
  }
  const handlePressTakePhoto = () => {
    console.log('🚀  ~ pressed')
  }

  return (
    <>
      <View
        flex={1}
        justifyContent='center'
        alignItems='center'
        borderColor='themeGrey'
        borderWidth='15'
      >
        <VStack space={12} p='10'>
          <Heading textAlign='center'>
            {
              'Flow is high and unsafe. Please remove your \n trap from the water.'
            }
          </Heading>
          <Image
            alignSelf='center'
            source={require('../../../../assets/warning.png')}
            alt='Warning Icon'
            size='2xl'
          />
          <Button
            rounded='xs'
            bg='primary'
            alignSelf='center'
            py='5'
            px='16'
            borderRadius='5'
            isDisabled={true}
            onPress={handlePressCallTeamLead}
            leftIcon={<Icon as={Ionicons} name='call' size='sm' />}
          >
            <Text
              textTransform='uppercase'
              fontSize='sm'
              fontWeight='bold'
              color='#FFFFFF'
            >
              Call Team Lead
            </Text>
          </Button>
          <Button
            rounded='xs'
            bg='primary'
            alignSelf='center'
            py='5'
            px='20'
            borderRadius='5'
            isDisabled={true}
            onPress={handlePressTakePhoto}
            leftIcon={<Icon as={Ionicons} name='camera' size='sm' />}
          >
            <Text
              textTransform='uppercase'
              fontSize='sm'
              fontWeight='bold'
              color='#FFFFFF'
            >
              Take Photo
            </Text>
          </Button>
        </VStack>
      </View>
      <NavButtons navigation={navigation} handleSubmit={handleSubmit} />
    </>
  )
}

export default connect(mapStateToProps)(HighFlows)
