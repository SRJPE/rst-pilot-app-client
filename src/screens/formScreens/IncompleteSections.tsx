import React, { useEffect, useRef, useState } from 'react'
import {
  Box,
  Button,
  Divider,
  HStack,
  Heading,
  ScrollView,
  Text,
  View,
  VStack,
} from 'native-base'
import { connect, useDispatch } from 'react-redux'
import { AppDispatch, RootState } from '../../redux/store'
import navigationSlice, {
  checkIfFormIsComplete,
  markStepCompleted,
  numOfFormSteps,
  resetNavigationSlice,
  updateActiveStep,
} from '../../redux/reducers/formSlices/navigationSlice'
import NavButtons from '../../components/formContainer/NavButtons'
import IncompleteSectionButton from '../../components/form/IncompleteSectionButton'
import {
  postTrapVisitFormSubmissions,
  saveCatchRawSubmissions,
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
import { cloneDeep, find, keyBy } from 'lodash'
import {
  setIncompleteSectionTouched,
  TabStateI,
} from '../../redux/reducers/formSlices/tabSlice'
import { saveTrapVisitInformation } from '../../redux/reducers/markRecaptureSlices/releaseTrialDataEntrySlice'
import { DeviceEventEmitter } from 'react-native'
import {
  navigateHelper,
  showFishInputButton,
  findTrapLocationIds,
} from '../../utils/utils'
import { StackActions } from '@react-navigation/native'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import ReviewValuesModal, {
  printTrapVisitToFile,
  exportTrapVisitDataZip,
} from '../../components/form/ReviewValuesModal'
import ReviewValuesButton from '../../components/form/ReviewValuesButton'
import CustomModal from '../../components/Shared/CustomModal'
import ConfirmationModalContent from '../../components/Shared/ConfirmationModalContent'
import CustomSelect from '@/src/components/Shared/CustomSelect'
import { saveDraftForTab } from '../../redux/reducers/formSlices/pendingVisitDraftsSlice'
import {
  buildTrapVisitSubmission,
  buildAllCatchRawSubmissions,
  findTrapVisitDateMismatches,
  findMultiTabDateMismatches,
} from '../../utils/helpers/buildSubmissionPayloads'
import { flushPersistedState } from '../../utils/persistence'
import {
  readFormDraft,
  useFormDraftAutosave,
} from '../../utils/hooks/useFormDraftAutosave'
import { store } from '../../redux/store'
import { reportError } from '../../utils/observe'

const mapStateToProps = (state: RootState) => {
  return {
    navigationState: state.navigation,
    visitSetupState: state.visitSetup,
    visitSetupDefaultState: state.visitSetupDefaults,
    fishProcessingState: state.fishProcessing,
    trapPostProcessingState: state.trapPostProcessing,
    trapOperationsState: state.trapOperations,
    dropdownsState: state.dropdowns,
    connectivityState: state.connectivity,
    fishInputState: state.fishInput,
    tabState: state.tabSlice,
    addGeneticSamplesState: state.addGeneticSamples,
    appliedMarksState: state.addMarksOrTags,
    userCredentialsStore: state.userCredentials,
    fishHoldingState: state.fishHolding,
  }
}

const IncompleteSections = ({
  navigation,
  navigationState,
  visitSetupState,
  visitSetupDefaultState,
  fishProcessingState,
  trapPostProcessingState,
  trapOperationsState,
  dropdownsState,
  connectivityState,
  fishInputState,
  tabState,
  addGeneticSamplesState,
  appliedMarksState,
  userCredentialsStore,
  fishHoldingState,
}: {
  navigation: any
  navigationState: any
  visitSetupState: any
  visitSetupDefaultState: any
  fishProcessingState: any
  trapPostProcessingState: any
  trapOperationsState: any
  dropdownsState: any
  connectivityState: any
  fishInputState: any
  tabState: TabStateI
  addGeneticSamplesState: any
  appliedMarksState: any
  userCredentialsStore: any
  fishHoldingState: any
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const stepsArray = Object.values(navigationState.steps).slice(
    0,
    numOfFormSteps - 1
  ) as Array<any>
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [reviewValuesModalIsOpen, setReviewValuesModalIsOpen] = useState(
    false as boolean
  )
  const [dateMismatchMessage, setDateMismatchMessage] = useState<string | null>(
    null
  )
  const hasSubmittedRef = useRef(false)
  const [
    conditionalIncompleteSectionFields,
    setConditionalIncompleteSectionFields,
  ] = useState({} as any)
  const [
    conditionalIncompleteSectionValues,
    setConditionalIncompleteSectionValues,
  ] = useState({} as any)
  const [isValid, setIsValid] = useState(false)
  const tabIds = Object.keys(tabState?.tabs)

  // These answers cover the whole visit, not one tab, so one draft for the
  // visit (cleared when the tabs reset on submit). Restored in the
  // field-setup effect below, which would otherwise clear them whenever
  // program defaults load.
  const incompleteSectionsDraftId = tabIds.length ? 'visit' : null
  useFormDraftAutosave({
    screenKey: 'incompleteSections',
    tabId: incompleteSectionsDraftId,
    values: conditionalIncompleteSectionValues,
  })

  useEffect(() => {
    dispatch(setIncompleteSectionTouched(true))

    // Sync navigation step completion from per-tab slice completed flags.
    // This handles the case where a user jumps directly to this screen without
    // visiting each section individually (nav slice never got markStepCompleted).
    const allTabIds = Object.keys(tabState.tabs)
    if (allTabIds.length > 0) {
      const allComplete = (sliceState: any) =>
        allTabIds.every(id => sliceState[id]?.completed)

      if (allComplete(visitSetupState))
        dispatch(markStepCompleted({ propName: 'visitSetup' }))
      if (allComplete(trapOperationsState))
        dispatch(markStepCompleted({ propName: 'trapOperations' }))
      if (allComplete(fishProcessingState))
        dispatch(markStepCompleted({ propName: 'fishProcessing' }))
      if (allComplete(fishInputState))
        dispatch(markStepCompleted({ propName: 'fishInput' }))
      if (allComplete(trapPostProcessingState))
        dispatch(markStepCompleted({ propName: 'trapPostProcessing' }))
    }

    dispatch(checkIfFormIsComplete())
  }, [])

  useEffect(() => {
    // if no conditional fields, then section is valid
    if (!Object.keys(conditionalIncompleteSectionValues).length) {
      setIsValid(true)
    } else if (Object.keys(conditionalIncompleteSectionValues).length > 0) {
      const isValid = Object.values(conditionalIncompleteSectionValues).every(
        value => value !== undefined && value !== null && value !== ''
      )
      setIsValid(isValid)
    }
  }, [conditionalIncompleteSectionFields, conditionalIncompleteSectionValues])

  // Before submitting, ask the crew to confirm if (a) any trap's restart date
  // isn't the same as its arrival date, or (b) traps in a multi-trap visit
  // have different start or end dates. Either can be legitimate, but a
  // mis-set date picker is the usual reason.
  const emitSubmission = () => {
    if (isSubmitting) return

    const checkArgs = {
      tabIds: Object.keys(tabState.tabs),
      tabState,
      visitSetupState,
      visitSetupDefaultState,
      trapOperationsState,
      trapPostProcessingState,
      fishProcessingState,
      dropdownsState,
      userCredentialsStore,
      fieldCheckValue: conditionalIncompleteSectionValues['fieldCheck'],
    }

    // The checks must never stop a submission, so each one fails open.
    let perTrapMismatches: ReturnType<typeof findTrapVisitDateMismatches> = []
    let multiTabMismatches: ReturnType<typeof findMultiTabDateMismatches> = []
    try {
      perTrapMismatches = findTrapVisitDateMismatches(checkArgs)
    } catch (error) {
      console.log('date mismatch check error (non-fatal): ', error)
    }
    try {
      multiTabMismatches = findMultiTabDateMismatches(checkArgs)
    } catch (error) {
      console.log('multi-trap date check error (non-fatal): ', error)
    }

    if (!perTrapMismatches.length && !multiTabMismatches.length) {
      proceedWithSubmission()
      return
    }

    const sections: string[] = []
    if (perTrapMismatches.length) {
      const lines = perTrapMismatches
        .map(
          ({ trapName, start, end }) =>
            `${trapName}: arrived ${end.toLocaleString()}, restarted ${start.toLocaleString()}`
        )
        .join('\n')
      sections.push(
        `Restart date differs from arrival date:\n${lines}\n\nIf the trap wasn't restarted on a different day, fix the restart time in Trap Post-Processing.`
      )
    }
    multiTabMismatches.forEach(({ field, traps }) => {
      const label = field === 'trapVisitTimeStart' ? 'start' : 'end'
      const lines = traps
        .map(({ trapName, date }) => `${trapName}: ${date.toLocaleString()}`)
        .join('\n')
      sections.push(
        `Traps in this visit have different ${label} dates:\n${lines}`
      )
    })

    setDateMismatchMessage(
      `${sections.join('\n\n')}\n\nTap Go Back to fix the dates, or Submit Anyway if they're correct.`
    )
  }

  const proceedWithSubmission = () => {
    if (isSubmitting) return // If already submitting, return early

    setIsSubmitting(true) // Set submitting state to true
    const callback = () => {
      navigateHelper(
        'Start Mark Recapture',
        navigationState,
        navigation,
        dispatch,
        updateActiveStep
      )
      setIsSubmitting(false) // Reset submitting state after navigation
    }

    navigation.dispatch(StackActions.replace('Loading...'))

    setTimeout(() => {
      DeviceEventEmitter.emit('event.load', {
        process: () => handleSubmit(),
        callback,
      })
    }, 1000)
  }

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
      saveCatchRawSubmission()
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
          'Connection issue during trap visit submission. Application will save data locally and attempt to submit later when connected.',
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

  useEffect(() => {
    const selectedProgramId = tabState?.activeTabId
      ? visitSetupState?.[tabState.activeTabId]?.values?.programId
      : null

    if (selectedProgramId) {
      const currentProgramInfo = find(
        visitSetupDefaultState.programs,
        (program: any) => program.id === selectedProgramId
      )

      if (currentProgramInfo?.programFormFields?.length) {
        const incompleteSectionFields =
          currentProgramInfo?.programFormFields.filter((formField: any) => {
            return formField?.formSection === 'Incomplete Sections'
          })

        const sectionFieldsObj = keyBy(incompleteSectionFields, 'fieldName')

        setConditionalIncompleteSectionFields(sectionFieldsObj)

        const savedDraft =
          readFormDraft(
            store.getState(),
            'incompleteSections',
            incompleteSectionsDraftId
          ) ?? {}
        setConditionalIncompleteSectionValues(
          Object.keys(sectionFieldsObj).reduce<{ [key: string]: any }>(
            (obj, key) => {
              obj[key] = savedDraft[key]
              return obj
            },
            {}
          )
        )
      } else {
        setConditionalIncompleteSectionFields({})
        setConditionalIncompleteSectionValues({})
      }
    }
  }, [visitSetupDefaultState.programs, tabState.activeTabId])

  // const getDBValue = (value: any, dropdownName: string) => {
  //   const dropdownValues = dropdownsState.values[dropdownName]

  //   const id = find(dropdownValues, { code: value })?.id || null
  //   return id
  // }

  const saveTrapVisits = () => {
    const tabIds = Object.keys(tabState.tabs)
    tabIds.forEach(id => {
      const trapVisitSubmission = buildTrapVisitSubmission({
        tabId: id,
        visitSetupState,
        visitSetupDefaultState,
        trapOperationsState,
        trapPostProcessingState,
        fishProcessingState,
        dropdownsState,
        userCredentialsStore,
        fieldCheckValue: conditionalIncompleteSectionValues['fieldCheck'],
      })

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

  const saveCatchRawSubmission = () => {
    const catchRawSubmissions = buildAllCatchRawSubmissions({
      fishInputState,
      visitSetupState,
      visitSetupDefaultState,
      dropdownsState,
      userCredentialsStore,
    })

    if (catchRawSubmissions.length) {
      dispatch(saveCatchRawSubmissions(catchRawSubmissions))
    }
  }

  const handleOpenReviewValuesModal = () => {
    setReviewValuesModalIsOpen(true)
  }

  const handleCloseReviewValuesModal = () => {
    setReviewValuesModalIsOpen(false)
  }

  // Same "Export as PDF"/"Export as CSV ZIP" actions as the Review Values
  // modal, surfaced here too so a crew can export without opening it first.
  // Both call the shared functions exported from ReviewValuesModal.tsx
  // rather than duplicating the export logic.
  const handlePrintToFile = () =>
    printTrapVisitToFile({
      formValues: {
        visitSetupState,
        trapOperationsState,
        fishProcessingState,
        fishInputState,
        trapPostProcessingState,
      },
      tabState,
      visitSetupDefaultState,
      fieldCheck: conditionalIncompleteSectionValues['fieldCheck'],
      dropdownsState,
    })

  const handleExportDataZip = () =>
    exportTrapVisitDataZip({
      formValues: {
        visitSetupState,
        trapOperationsState,
        fishProcessingState,
        fishInputState,
        trapPostProcessingState,
      },
      tabState,
      visitSetupDefaultState,
      fieldCheck: conditionalIncompleteSectionValues['fieldCheck'],
      dropdownsState,
      userCredentialsStore,
      fishHoldingState,
    })

  // console.log('visitSetupState', visitSetupState)
  // console.log('tabState', tabState)
  const renderFishInputButton = showFishInputButton({
    fishProcessing: fishProcessingState,
    tabIds,
  })

  return (
    <>
      <ScrollView
        height={'800px'}
        flex={1}
        bg='#fff'
        // justifyContent='center'
        // alignItems='center'
        borderColor='themeGrey'
        borderWidth='15'
      >
        <VStack space={8} px='15%' pb='15%' pt='3%' height={'100%'} flex={1}>
          <Heading textAlign='center' padding={0}>
            {'Please fill out any incomplete sections  \n before moving on:'}
          </Heading>
          {stepsArray.map((step: any, idx: number) => {
            if (
              (step.name === 'Fish Input' && renderFishInputButton) ||
              step.name !== 'Fish Input'
            )
              return (
                <IncompleteSectionButton
                  name={step.name}
                  completed={step.completed}
                  navigation={navigation}
                  key={idx}
                  step={idx + 1}
                  tabState={tabState}
                />
              )
          })}
          <Divider />
          <ReviewValuesButton
            handleOpenReviewValuesModal={handleOpenReviewValuesModal}
          />
          <HStack space={4} justifyContent='center'>
            <Button
              flex={1}
              rounded='xs'
              borderRadius='5'
              variant='outline'
              bgColor='primary'
              onPress={handlePrintToFile}
            >
              <Text fontSize='lg' fontWeight='bold' color='white'>
                Export as PDF
              </Text>
            </Button>
            <Button
              flex={1}
              rounded='xs'
              borderRadius='5'
              variant='outline'
              bgColor='primary'
              onPress={handleExportDataZip}
            >
              <Text fontSize='lg' fontWeight='bold' color='white'>
                Export as CSV ZIP
              </Text>
            </Button>
          </HStack>
        </VStack>
        <VStack space={8} px='15%' pb='15%' pt='3%' height={'100%'} flex={1}>
          {conditionalIncompleteSectionFields['fieldCheck'] && (
            <Box
              key={'index'} // Always add a key when mapping
              // flexBasis='100%' // Ensures 3 items per row (adjust for spacing)
              // minWidth='100%' // Prevents shrinking too much
              // maxWidth='100%' // Prevents growing beyond this size>
              // flexGrow={1}
              // mr={8} // Removes right margin from every 3rd item
              // mb={100} // Adds bottom margin to each item
            >
              <CustomSelect
                camelName={'fieldCheck'}
                label={
                  conditionalIncompleteSectionFields['fieldCheck'].displayName
                }
                selectedValue={conditionalIncompleteSectionValues['fieldCheck']}
                placeholder='Select Field Check'
                onValueChange={(itemValue: string) => {
                  setConditionalIncompleteSectionValues((prevFields: any) => {
                    const updatedFields = cloneDeep(prevFields)
                    updatedFields['fieldCheck'] = itemValue
                    return updatedFields
                  }) // Update the state with the selected value
                }}
                selectOptions={
                  tabState?.activeTabId
                    ? visitSetupState?.[
                        tabState.activeTabId
                      ]?.values?.crew?.map((crewMember: any) => ({
                        label: crewMember,
                        value: crewMember,
                      }))
                    : []
                }
                // validationSchema={validationSchema}
                // onOpenCallback={onOpenCallback}
              />
            </Box>
          )}
        </VStack>
      </ScrollView>
      {dateMismatchMessage && (
        <CustomModal
          isOpen={!!dateMismatchMessage}
          closeModal={() => setDateMismatchMessage(null)}
          height='auto'
          width={600}
          style={{ borderRadius: 5 }}
        >
          <ConfirmationModalContent
            height='auto'
            modalHeader='Trap visit dates differ'
            modalText={dateMismatchMessage}
            cancelButtonLabel='Go Back'
            confirmButtonLabel='Submit Anyway'
            handlePressCancel={() => setDateMismatchMessage(null)}
            handlePressConfirm={() => {
              setDateMismatchMessage(null)
              proceedWithSubmission()
            }}
          />
        </CustomModal>
      )}
      {reviewValuesModalIsOpen && (
        <ReviewValuesModal
          handleCloseReviewValuesModal={handleCloseReviewValuesModal}
          isOpen={reviewValuesModalIsOpen}
          formValues={{
            visitSetupState,
            trapOperationsState,
            fishProcessingState,
            fishInputState,
            trapPostProcessingState,
          }}
          tabState={tabState}
          visitSetupDefaultState={visitSetupDefaultState}
          fieldCheck={conditionalIncompleteSectionValues['fieldCheck']}
          dropdownsState={dropdownsState}
          userCredentialsStore={userCredentialsStore}
        />
      )}
      <NavButtons
        navigation={navigation}
        handleSubmit={emitSubmission}
        shouldProceedToLoadingScreen={true}
        isValid={isValid}
      />
    </>
  )
}

export default connect(mapStateToProps)(IncompleteSections)
