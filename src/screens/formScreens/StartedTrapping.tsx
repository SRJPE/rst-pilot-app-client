import React from 'react'
import { Heading, Image, View, VStack } from 'native-base'
import NavButtons from '../../components/formContainer/NavButtons'
import { connect, useDispatch } from 'react-redux'
import { AppDispatch, RootState } from '../../redux/store'
import { useRef, useState } from 'react'
import { resetNavigationSlice } from '../../redux/reducers/formSlices/navigationSlice'
import {
  postTrapVisitFormSubmissions,
  saveTrapVisitSubmission,
} from '../../redux/reducers/postSlices/trapVisitFormPostBundler'
import { resetGeneticSamplesSlice } from '../../redux/reducers/formSlices/addGeneticSamplesSlice'
import { resetMarksOrTagsSlice } from '../../redux/reducers/formSlices/addMarksOrTagsSlice'
import { resetFishInputSlice } from '../../redux/reducers/formSlices/fishInputSlice'
import { resetFishProcessingSlice } from '../../redux/reducers/formSlices/fishProcessingSlice'
import { resetTrapPostProcessingSlice } from '../../redux/reducers/formSlices/trapPostProcessingSlice'
import { resetTrapOperationsSlice } from '../../redux/reducers/formSlices/trapOperationsSlice'
import { resetVisitSetupSlice } from '../../redux/reducers/formSlices/visitSetupSlice'
import { resetPaperEntrySlice } from '../../redux/reducers/formSlices/paperEntrySlice'
import { resetTabsSlice } from '../../redux/reducers/formSlices/tabSlice'
import { resetBatchCountSlice } from '../../redux/reducers/formSlices/batchCountSlice'
import { flatten, uniq } from 'lodash'
import { TabStateI } from '../../redux/reducers/formSlices/tabSlice'
import { saveTrapVisitInformation } from '../../redux/reducers/markRecaptureSlices/releaseTrialDataEntrySlice'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import {
  returnDefinitionArray,
  calcAvgValue,
  returnNullableTableId,
  findTrapLocationIds,
  getCrewValue,
} from '../../utils/utils'
import { buildTrapVisitEnvironmentalForProgram } from '../../utils/helpers/trapVisitEnvironmental'
import { saveDraftForTab } from '../../redux/reducers/formSlices/pendingVisitDraftsSlice'
import { resolveSubmissionTrapLocationId } from '../../utils/helpers/deriveTrapLocationId'
import { flushPersistedState } from '../../utils/persistence'
import { reportError } from '../../utils/observe'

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

const StartedTrapping = ({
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
        showSlideAlert(
          dispatch,
          'Trap visit successfully uploaded',
          'success',
          5000
        )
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
        trapOperationsState?.[id].values.waterTurbidity !== '' &&
        trapOperationsState?.[id].values.waterTurbidity !== null

      const {
        rpm1: endRpm1,
        rpm2: endRpm2,
        rpm3: endRpm3,
      } = trapOperationsState?.[id].values // end rpm if restart bc no start

      const trapVisitSubmission = {
        trapVisitUid: id,
        crew: getCrewValue({
          visitSetupValues: visitSetupState[id].values,
          visitSetupDefaultState,
          fieldCheckValue: undefined,
        }),
        programId: visitSetupState?.[id]?.values.programId,
        visitTypeId: null,
        trapLocationId: resolveSubmissionTrapLocationId({
          storedTrapLocationId: visitSetupState?.[id]?.values.trapLocationId,
          trapName: visitSetupState?.[id]?.values.trapName,
          trapSite: visitSetupState?.[id]?.values.trapSite,
          trapLocations: visitSetupDefaultState?.trapLocations,
        }),
        isPaperEntry: visitSetupState?.[id].isPaperEntry,
        trapVisitTimeStart:
          trapOperationsState?.[id]?.values.trapVisitStopTime || new Date(), // time from trap operations will BE START TIME bc they are restarting the trap
        // trapVisitTimeEnd: trapOperationsState?.[id]?.values.trapVisitStopTime,
        fishProcessed: returnNullableTableId(
          fishProcessedValues.indexOf('no catch data, setting trap')
        ),
        whyFishNotProcessed: returnNullableTableId(
          whyFishNotProcessedValues.indexOf('not recorded')
        ),
        sampleGearId: null,
        coneDepth: trapOperationsState?.[id]?.values.coneDepth
          ? parseFloat(trapOperationsState?.[id]?.values.coneDepth)
          : null,
        trapInThalweg:
          typeof trapOperationsState?.[id]?.values?.trapInThalweg === 'boolean'
            ? trapOperationsState?.[id]?.values?.trapInThalweg
            : null,
        trapFunctioning: returnNullableTableId(
          trapFunctioningValues.indexOf('trap not in service')
        ),
        whyTrapNotFunctioning: returnNullableTableId(
          whyTrapNotFunctioningValues.indexOf(
            trapOperationsState?.[id]?.values.reasonNotFunc
          )
        ),
        trapStatusAtEnd: returnNullableTableId(
          trapStatusAtEndValues.indexOf('restart trap')
        ),
        totalRevolutions:
          (trapPostProcessingState?.[id]?.values.totalRevolutions ??
          trapOperationsState?.[id]?.values.totalRevolutions)
            ? parseFloat(
                trapPostProcessingState?.[id]?.values.totalRevolutions ??
                  trapOperationsState?.[id]?.values.totalRevolutions
              )
            : null,
        rpmAtEnd: calcAvgValue([endRpm1, endRpm2, endRpm3]),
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
          xCoord: trapPostProcessingState?.[id]?.values.trapLatitude,
          yCoord: trapPostProcessingState?.[id]?.values.trapLongitude,
          datum: null,
          projection: null,
        },
        inHalfConeConfiguration:
          trapOperationsState[id].values.coneSetting === 'half' ? true : false,
        debrisVolumeGal: trapPostProcessingState?.[id]?.values.debrisVolume
          ? parseFloat(trapPostProcessingState?.[id]?.values.debrisVolume)
          : null,
        qcCompleted: null,
        qcCompletedAt: null,
        comments:
          trapOperationsState?.[id]?.values.comments ||
          trapPostProcessingState?.[id]?.values.comments ||
          null,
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

  return (
    <>
      <View
        flex={1}
        justifyContent='center'
        alignItems='center'
        borderColor='themeGrey'
        borderWidth='15'
      >
        <VStack space={12}>
          <Image
            alignSelf='center'
            source={require('../../../assets/checkmark_outline.png')}
            alt='Warning Icon'
            size='2xl'
            color='themeGrey'
          />
          <Heading textAlign='center'>
            Looks like you just dropped your cone to start trapping.
          </Heading>
          <Heading textAlign='center'>
            Save your restart trap information
          </Heading>
        </VStack>
      </View>
      <NavButtons navigation={navigation} handleSubmit={handleSubmit} />
    </>
  )
}

export default connect(mapStateToProps)(StartedTrapping)
