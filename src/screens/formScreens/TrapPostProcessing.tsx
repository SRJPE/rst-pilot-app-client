import { MaterialIcons } from '@expo/vector-icons'
import DateTimePicker from '@react-native-community/datetimepicker'
import { StackActions } from '@react-navigation/native'
import * as Location from 'expo-location'
import { Formik, yupToFormErrors } from 'formik'
import {
  Box,
  Button,
  FormControl,
  HStack,
  Heading,
  Icon,
  IconButton,
  KeyboardAvoidingView,
  Popover,
  Pressable,
  Radio,
  ScrollView,
  Text,
  VStack,
} from 'native-base'
import NavButtons from '../../components/formContainer/NavButtons'
import {
  trapPostProcessingSchema,
  generateDynamicTrapPostProcessingSchema,
} from '../../utils/helpers/yupValidations'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DeviceEventEmitter, Keyboard } from 'react-native'
import { connect, useDispatch, useSelector } from 'react-redux'
import FormInputComponent, {
  TextInputAdornment,
} from '../../components/Shared/FormInputComponent'
import {
  checkIfFormIsComplete,
  markStepCompleted,
  updateActiveStep,
} from '../../redux/reducers/formSlices/navigationSlice'
import {
  markTrapPostProcessingCompleted,
  saveTrapPostProcessing,
} from '../../redux/reducers/formSlices/trapPostProcessingSlice'
import { saveFishProcessing } from '../../redux/reducers/formSlices/fishProcessingSlice'
import {
  shouldRenderField,
  navigateHelper,
  navigateFlowRightButton,
  navigateFlowLeftButton,
  showFishInputButton,
} from '../../utils/utils'
import { isCoreLegacyProgram } from '../../utils/helpers/coreLegacyProgram'
import {
  FieldSlot,
  fieldHasSavedValue,
} from '../../utils/helpers/mergeOrderedFields'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import ConditionalTrapVisitFields from '../../components/form/ConditionalTrapVisitFields'
import { find } from 'lodash'
import { AppDispatch, RootState } from '../../redux/store'
import { useFormSave } from '../../context/FormSaveContext'
import {
  discardFormDraft,
  useFormDraftAutosave,
} from '../../utils/hooks/useFormDraftAutosave'
import {
  useMostRecentTrapVisitForLocation,
  usePrefillFieldFromPreviousVisit,
  useTotalRevolutionsAutoCalc,
} from '../../utils/hooks/useCounterRevolutions'
import { useRepairTrapLocationId } from '../../utils/hooks/useRepairTrapLocationId'

const mapStateToProps = (state: RootState) => {
  let activeTabId = state.tabSlice.activeTabId
  let willBeHoldingFishForMarkRecapture = false

  if (activeTabId) {
    const tabsContainHoldingTrue = Object.keys(state.tabSlice.tabs).some(
      tabId =>
        state.fishProcessing?.[tabId]?.values?.willBeHoldingFishForMarkRecapture
    )
    willBeHoldingFishForMarkRecapture = tabsContainHoldingTrue
  }

  return {
    reduxState: state.trapPostProcessing,
    tabSlice: state.tabSlice,
    activeTabId: state.tabSlice.activeTabId,
    willBeHoldingFishForMarkRecapture,
    previouslyActiveTabId: state.tabSlice.previouslyActiveTabId,
    navigationSlice: state.navigation,
    userCredentialsStore: state.userCredentials,
    visitSetupDefaults: state.visitSetupDefaults,
    selectedProgramId:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.programId,
    trapOperationsStore: state.trapOperations,
    fishProcessingSlice: state.fishProcessing,
    selectedTrapLocationId:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.trapLocationId,
    selectedTrapSite:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.trapSite,
    selectedTrapName:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.trapName,
    previousTrapVisits:
      state.trapVisitFormPostBundler.previousTrapVisitSubmissions,
  }
}

const TrapPostProcessing = ({
  navigation,
  reduxState,
  tabSlice,
  activeTabId,
  willBeHoldingFishForMarkRecapture,
  previouslyActiveTabId,
  navigationSlice,
  userCredentialsStore,
  visitSetupDefaults,
  selectedProgramId,
  trapOperationsStore,
  fishProcessingSlice,
  selectedTrapLocationId,
  selectedTrapSite,
  selectedTrapName,
  previousTrapVisits,
}: {
  navigation: any
  reduxState: any
  tabSlice: any
  activeTabId: string | null
  willBeHoldingFishForMarkRecapture: boolean
  previouslyActiveTabId: string | null
  navigationSlice: any
  fishProcessingSlice: any
  userCredentialsStore: any
  visitSetupDefaults: any
  selectedProgramId: any
  trapOperationsStore: any
  selectedTrapLocationId: any
  selectedTrapSite: any
  selectedTrapName: any
  previousTrapVisits: any
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const { registerSaveHandler } = useFormSave()
  const navigationState = useSelector((state: any) => state.navigation)
  const dropdownValues = useSelector(
    (state: RootState) => state.dropdowns.values
  )
  const activeStep = navigationState.activeStep
  const activePage = navigationState.steps[activeStep]?.name

  useRepairTrapLocationId({
    activeTabId,
    trapLocationId: selectedTrapLocationId,
    trapName: selectedTrapName,
    trapSite: selectedTrapSite,
    trapLocations: visitSetupDefaults?.trapLocations,
    dispatch,
  })

  const recordTurbidityInPostProcessing = useSelector(
    (state: any) =>
      !state.trapOperations?.[tabSlice.activeTabId]?.values
        ?.recordTurbidityInPostProcessing
  )

  const [locationClicked, setLocationClicked] = useState(false as boolean)
  const [selectedProgramObj, setSelectedProgramObj] = useState<any>(null)
  const [validationSchema, setValidationSchema] = useState<any>(
    trapPostProcessingSchema
  )
  const [sectionFields, setSectionFields] = useState<any>(null)
  const [programFormFields, setProgramFormFields] = useState<any>(null)

  const mostRecentTrapVisit = useMostRecentTrapVisitForLocation(
    previousTrapVisits,
    selectedTrapLocationId
  )

  const userPrograms = userCredentialsStore?.userPrograms || []

  // The restart time ("Trapping Start Date and Time") lives in each tab's
  // Formik values as `trapVisitStartTime`, so it is saved and restored per
  // tab like every other field. It used to be one useState shared by all
  // tabs, which carried one tab's time into another and saved the current
  // time on tab switch (the unmount save read a stale `null` startTime).
  // When a tab has no restart time yet, it defaults to that tab's arrival
  // time from Trap Operations.
  const toValidDate = (value: any): Date | null => {
    if (!value || value === 'Invalid Date') return null
    const date = new Date(value)
    return isNaN(date.getTime()) ? null : date
  }
  const getTrapOpsStopTime = (tabId: string | null | undefined) =>
    toValidDate(
      trapOperationsStore?.[tabId ?? 'placeholderId']?.values?.trapVisitStopTime
    )

  const tabIds = Object.keys(tabSlice.tabs)
  const shouldNavigateToFishInput = showFishInputButton({
    fishProcessing: fishProcessingSlice,
    tabIds,
  })

  useEffect(() => {
    const currentProgramInfo = find(
      visitSetupDefaults.programs,
      (program: any) => program.id === selectedProgramId
    )

    setSelectedProgramObj(currentProgramInfo)

    if (currentProgramInfo?.programFormFields?.length) {
      const trapEquimentType =
        find(
          visitSetupDefaults?.trapLocations,
          (trapLocation: any) => trapLocation.id === selectedTrapLocationId
        )?.equipmentId || null

      // get fields for this section and equipment type, if applicable
      // null equipmentId indicates field displayed for all equipment types
      const sectionFormFields = currentProgramInfo?.programFormFields.filter(
        (field: any) =>
          field.formSection === activePage &&
          (field.equipmentId === null || field.equipmentId === trapEquimentType)
      )
      setSectionFields(sectionFormFields)
      setProgramFormFields(currentProgramInfo?.programFormFields)

      const dynamicTrapPostProcessingSchema =
        generateDynamicTrapPostProcessingSchema(sectionFormFields)
      setValidationSchema(dynamicTrapPostProcessingSchema)
    } else {
      setSectionFields(null)
      setProgramFormFields(null)
      setValidationSchema(trapPostProcessingSchema)
    }
  }, [
    visitSetupDefaults.programs,
    visitSetupDefaults.permitInfo,
    // Each redux slice persists/rehydrates independently and asynchronously
    // (see VisitSetup.tsx's resolveTrapLocationId comment for the same race
    // elsewhere), so trapLocations can still be [] on the first run of this
    // effect after a cold rehydrate even once `programs` has arrived. Without
    // it as a dependency, trapEquimentType resolved to null and any field
    // configured with a specific (non-null) equipmentId was filtered out of
    // sectionFields permanently for that mount - exactly what vanished
    // counterStart/counterEnd/totalRevolutions on reload. TrapOperations.tsx
    // already lists this dependency; this screen didn't.
    visitSetupDefaults?.trapLocations,
    selectedTrapLocationId,
    activePage,
    // Pre-existing bug: this effect reads selectedProgramId (via
    // currentProgramInfo) but never re-ran when it changed on its own. On a
    // cold rehydrate, selectedProgramId (from the persisted visitSetup slice)
    // can resolve to its real value AFTER visitSetupDefaults.programs has
    // already settled - the effect fired once against a stale/undefined
    // selectedProgramId, found no matching program, and then never fired
    // again, permanently stuck with programFormFields/sectionFields = null.
    // That's what made counterStart/counterEnd/totalRevolutions vanish after
    // an app reload despite working on first launch.
    selectedProgramId,
  ])

  const getCurrentLocation = (setFieldTouched: any, setFieldValue: any) => {
    ;(async () => {
      let { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        return
      }
      try {
        let currentLocation = await Location.getCurrentPositionAsync({})
        setFieldValue('trapLatitude', currentLocation.coords.latitude)
        setFieldValue('trapLongitude', currentLocation.coords.longitude)
        setFieldTouched('trapLatitude', true)
        setFieldTouched('trapLongitude', true)
        setLocationClicked(false)
      } catch (error) {
        console.error(error)
      }
    })()
  }

  const handleTrapStatusAtEndRadio = useCallback(
    (nextValue: any, setFieldTouched: any, setFieldValue: any) => {
      setFieldTouched('endingTrapStatus', true)
      if (nextValue === 'Restart Trap') {
        setFieldValue('endingTrapStatus', 'Restart Trap')
      } else {
        setFieldValue('endingTrapStatus', 'End Trapping')
      }
    },
    []
  )

  const checkForErrors = (values: any) => {
    try {
      validationSchema.validateSync(values, {
        abortEarly: false,
        context: { values },
      })
      return {}
    } catch (err) {
      return yupToFormErrors(err)
    }
  }

  const onSubmit = (values: any, tabId: string) => {
    let trapVisitStartTime = null
    if (values.endingTrapStatus == 'Restart Trap') {
      trapVisitStartTime =
        toValidDate(values.trapVisitStartTime) ||
        getTrapOpsStopTime(tabId) ||
        new Date()
    }
    const errors = checkForErrors(values)
    dispatch(
      saveTrapPostProcessing({
        tabId,
        values: {
          ...values,
          trapVisitStartTime,
          waterTurbidity:
            values.waterTurbidity !== '' && values.waterTurbidity !== null
              ? Number(values.waterTurbidity)
              : values.waterTurbidity,
        },
        errors,
      })
    )
    // The values are in the slice now, so the crash-safety draft can go.
    discardFormDraft(dispatch, 'trapPostProcessing', tabId)
    dispatch(markTrapPostProcessingCompleted({ tabId, value: true }))
    let stepCompletedCheck = true
    const allTabIds: string[] = Object.keys(tabSlice.tabs)
    allTabIds.forEach(allTabId => {
      if (!Object.keys(reduxState).includes(allTabId)) {
        if (Object.keys(reduxState).length < allTabIds.length) {
          stepCompletedCheck = false
        }
        if (Object.keys(errors).length) {
          stepCompletedCheck = false
        }
      } else {
        if (!reduxState[allTabId].completed) {
          stepCompletedCheck = false
        }
      }
    })

    if (stepCompletedCheck) {
      dispatch(markStepCompleted({ propName: 'trapPostProcessing' }))
      dispatch(checkIfFormIsComplete())
    }

    if (values.conditionCode === '4') {
      const allTabIds: string[] = Object.keys(tabSlice.tabs)
      allTabIds.forEach(allTabId => {
        dispatch(
          saveFishProcessing({
            tabId: allTabId,
            values: {
              fishProcessedResult: 'not recorded',
              reasonForNotProcessing: '',
              willBeHoldingFishForMarkRecapture: false,
            },
            errors: {},
          })
        )
      })
      dispatch(markStepCompleted({ propName: 'fishProcessing' }))
      dispatch(markStepCompleted({ propName: 'fishInput' }))
    }
    console.log('🚀 ~ onSubmit ~ TrapPostProcessing', values)
  }

  const initialValues = useMemo(() => {
    let initialValues

    if (activeTabId && reduxState[activeTabId]) {
      initialValues = { ...reduxState[activeTabId].values }

      if (recordTurbidityInPostProcessing) {
        initialValues = {
          ...initialValues,
          isWaterTurbidityPresent: true,
        }
      }
    } else {
      initialValues = {
        ...reduxState['placeholderId'].values,
        isWaterTurbidityPresent: recordTurbidityInPostProcessing,
      }
    }

    // Default the restart time to this tab's arrival time. Only a stable
    // value goes here (never `new Date()`), since enableReinitialize would
    // reset the form whenever initialValues changes.
    initialValues = {
      ...initialValues,
      trapVisitStartTime:
        toValidDate(initialValues.trapVisitStartTime) ||
        getTrapOpsStopTime(activeTabId),
    }

    return initialValues
  }, [
    reduxState,
    activeTabId,
    trapOperationsStore?.[activeTabId ?? 'placeholderId']?.values
      ?.trapVisitStopTime,
  ])

  const nonFeatherYubaProgram = !userPrograms.some((element: string) =>
    ['Feather RST Monitoring', 'Yuba River RST Monitoring'].includes(element)
  )

  const handleNavButtonClick = (
    direction: 'left' | 'right',
    formValues: any
  ) => {
    if (activeTabId && activeTabId != 'placeholderId') {
      // Copy rather than write into Formik's values object, which may be
      // frozen (e.g. if it was ever stored in Redux).
      const values = {
        ...formValues,
        fishProcessedResult:
          fishProcessingSlice?.[activeTabId]?.values?.fishProcessedResult,
      }

      let destination = navigateFlowRightButton({
        values,
        activePage,
        holdingForMarkRecap: willBeHoldingFishForMarkRecapture,
        navigation,
      })

      if (direction === 'left') {
        if (values.conditionCode === '4') {
          destination = 'Trap Operations'
        } else {
          destination = shouldNavigateToFishInput
            ? navigateFlowLeftButton(
                activePage,
                willBeHoldingFishForMarkRecapture,
                navigation,
                values
              )
            : 'Fish Processing'
        }
      }

      const callback = () => {
        navigateHelper(
          destination,
          navigationSlice,
          navigation,
          dispatch,
          updateActiveStep
        )
      }

      navigation.dispatch(StackActions.replace('Loading...'))

      setTimeout(() => {
        DeviceEventEmitter.emit('event.load', {
          process: () => onSubmit(values, activeTabId),
          callback,
        })
        showSlideAlert(dispatch)
      }, 1000)
    }
  }

  const popoverTrigger = (triggerProps: any) => {
    return (
      <IconButton
        {...triggerProps}
        marginTop={-2}
        icon={
          <Icon
            as={MaterialIcons}
            color='black'
            name='info-outline'
            size='lg'
          />
        }
      ></IconButton>
    )
  }

  /**
   * The fields this screen renders with its own widgets, handed to
   * ConditionalTrapVisitFields as slots so an admin's configured order can
   * position them. Previously these were hardcoded above the dynamic block
   * and their config rows were discarded outright - Butte (program 9)
   * configures all of rpmAfter/totalRevolutions/counterStart/counterEnd and
   * none of it took effect.
   *
   * Visibility gates are copied verbatim from the old inline JSX - note
   * counterStart/counterEnd use renderOnDefault: false (they do NOT show for
   * an unconfigured program), unlike the others.
   */
  const buildPostProcessingSlots = ({
    touched,
    errors,
    values,
    initialValues,
    handleChange,
    handleBlur,
    setFieldTouched,
    setFieldValue,
    validationSchema,
  }: {
    touched: any
    errors: any
    values: any
    // Stable snapshot from the persisted redux slice - only updated on
    // navigation/save, unlike `values` which changes on every keystroke. Used
    // ONLY for fieldHasSavedValue below; see that function's doc for why live
    // `values` must never be used there (it previously made a field vanish
    // the instant its input was backspaced to empty).
    initialValues: any
    handleChange: any
    handleBlur: any
    setFieldTouched: any
    setFieldValue: any
    validationSchema: any
  }): FieldSlot[] => [
    {
      fieldName: 'debrisVolume',
      fieldType: 'input',
      width: '30%',
      visible:
        isCoreLegacyProgram(selectedProgramObj) ||
        shouldRenderField({
          fieldName: 'debrisVolume',
          programFormFields,
          sectionFields,
        }) ||
        fieldHasSavedValue(initialValues, 'debrisVolume'),
      render: () => (
        <FormInputComponent
          label='Debris Volume'
          placeholder='0'
          touched={touched}
          errors={errors}
          camelName='debrisVolume'
          onChangeText={handleChange('debrisVolume')}
          onBlur={() => setFieldTouched('debrisVolume')}
          value={values.debrisVolume}
          RightElement={<TextInputAdornment text='gal' />}
          validationSchema={validationSchema}
          keyboardType='number-pad'
        />
      ),
    },
    {
      fieldName: 'counterStart',
      fieldType: 'input',
      width: '30%',
      visible:
        shouldRenderField({
          fieldName: 'counterStart',
          programFormFields,
          sectionFields,
          renderOnDefault: false,
        }) || fieldHasSavedValue(initialValues, 'counterStart'),
      render: () => (
        <FormInputComponent
          label='Counter Start'
          placeholder='0'
          touched={touched}
          errors={errors}
          camelName='counterStart'
          onChangeText={handleChange('counterStart')}
          onBlur={() => setFieldTouched('counterStart')}
          value={values.counterStart}
          validationSchema={validationSchema}
          keyboardType='number-pad'
        />
      ),
    },
    {
      fieldName: 'counterEnd',
      fieldType: 'input',
      width: '30%',
      visible:
        shouldRenderField({
          fieldName: 'counterEnd',
          programFormFields,
          sectionFields,
          renderOnDefault: false,
        }) || fieldHasSavedValue(initialValues, 'counterEnd'),
      render: () => (
        <FormInputComponent
          label='Counter End'
          placeholder='0'
          touched={touched}
          errors={errors}
          camelName='counterEnd'
          onChangeText={handleChange('counterEnd')}
          onBlur={() => setFieldTouched('counterEnd')}
          value={values.counterEnd}
          validationSchema={validationSchema}
          keyboardType='number-pad'
        />
      ),
    },
    {
      fieldName: 'totalRevolutions',
      fieldType: 'input',
      width: '30%',
      visible:
        isCoreLegacyProgram(selectedProgramObj) ||
        shouldRenderField({
          fieldName: 'totalRevolutions',
          programFormFields,
          sectionFields,
        }) ||
        fieldHasSavedValue(initialValues, 'totalRevolutions'),
      render: () => (
        <FormInputComponent
          label='Total Revolutions'
          placeholder='0'
          touched={touched}
          errors={errors}
          camelName='totalRevolutions'
          onChangeText={handleChange('totalRevolutions')}
          onBlur={() => setFieldTouched('totalRevolutions')}
          value={values.totalRevolutions}
          validationSchema={validationSchema}
          keyboardType='number-pad'
        />
      ),
    },
    {
      // Composite: expands into rpm1/rpm2/rpm3, so it's full width and is
      // skipped as a keyboard "next" target (matching previous behavior).
      fieldName: 'rpmAfter',
      fieldType: 'composite',
      width: '100%',
      visible:
        isCoreLegacyProgram(selectedProgramObj) ||
        shouldRenderField({
          fieldName: 'rpmAfter',
          programFormFields,
          sectionFields,
        }) ||
        fieldHasSavedValue(initialValues, ['rpm1', 'rpm2', 'rpm3']),
      render: () => (
        <FormControl>
          <HStack space={4} alignItems='center'>
            <FormControl.Label>
              <Text color='black' fontSize='xl'>
                RPM After Cleaning
              </Text>
            </FormControl.Label>
            <Popover placement='bottom left' trigger={popoverTrigger}>
              <Popover.Content accessibilityLabel='RPM Info' w='600' mr='10'>
                <Popover.Arrow />
                <Popover.Header>
                  Take up to three measurements of cone rotations. The averages
                  of the entered values will be saved to the database.
                </Popover.Header>
              </Popover.Content>
            </Popover>
          </HStack>
          <HStack space={5} justifyContent='space-between'>
            <Box flex={1}>
              <FormInputComponent
                label={'Measure 1'}
                placeholder='0'
                touched={touched}
                errors={errors}
                value={values.rpm1 ? `${values.rpm1}` : ''}
                camelName={'rpm1'}
                onChangeText={(newValue: any) => {
                  setFieldValue('rpm1', newValue)
                  if (!newValue) {
                    setFieldValue('rpm2', null)
                    setFieldValue('rpm3', null)
                  }
                }}
                onBlur={handleBlur('rpm1')}
                validationSchema={validationSchema}
                keyboardType='number-pad'
              />
            </Box>
            <Box flex={1}>
              <FormInputComponent
                isDisabled={values.rpm1 ? false : true}
                label={'Measure 2'}
                placeholder='0'
                touched={touched}
                errors={errors}
                value={values.rpm2 ? `${values.rpm2}` : ''}
                camelName={'rpm2'}
                onChangeText={(newValue: any) => {
                  setFieldValue('rpm2', newValue)
                  if (!newValue) {
                    setFieldValue('rpm3', null)
                  }
                }}
                onBlur={handleBlur('rpm2')}
                validationSchema={validationSchema}
                keyboardType='number-pad'
              />
            </Box>
            <Box flex={1}>
              <FormInputComponent
                isDisabled={values.rpm1 && values.rpm2 ? false : true}
                label={'Measure 3'}
                placeholder='0'
                touched={touched}
                errors={errors}
                value={values.rpm3 ? `${values.rpm3}` : ''}
                camelName={'rpm3'}
                onChangeText={handleChange('rpm3')}
                onBlur={handleBlur('rpm3')}
                validationSchema={validationSchema}
                keyboardType='number-pad'
              />
            </Box>
          </HStack>
        </FormControl>
      ),
    },
  ]

  const renderTrappingDateAndTime = (
    values: any,
    setFieldValue: any,
    setFieldTouched: any
  ) => {
    // no program form fields have been set
    // assume has not been customized

    if (
      !programFormFields ||
      find(sectionFields, {
        fieldName: 'trapVisitStartTime',
      })
    ) {
      return (
        <>
          <FormControl w='30%'>
            <FormControl.Label>
              <Text color='black' fontSize='xl'>
                Trap Status at End
              </Text>
            </FormControl.Label>
            <Radio.Group
              name='endingTrapStatus'
              accessibilityLabel='Ending Trap Status'
              value={`${values.endingTrapStatus}`}
              onChange={(newValue: any) => {
                handleTrapStatusAtEndRadio(
                  newValue,
                  setFieldTouched,
                  setFieldValue
                )
              }}
            >
              <Radio
                colorScheme='primary'
                value='Restart Trap'
                my={1}
                _icon={{ color: 'primary' }}
              >
                Continue Trapping
              </Radio>
              <Radio
                colorScheme='primary'
                value='End Trapping'
                my={1}
                _icon={{ color: 'primary' }}
              >
                End Trapping
              </Radio>
            </Radio.Group>
          </FormControl>
          {values.endingTrapStatus === 'Restart Trap' && (
            <FormControl>
              <VStack space={2}>
                <HStack space={4}>
                  <FormControl.Label>
                    <Text color='black' fontSize='xl'>
                      Trapping Start Date and Time:
                    </Text>
                    <Popover placement='bottom left' trigger={popoverTrigger}>
                      <Popover.Content
                        accessibilityLabel='Trap Visit Start Info'
                        w='600'
                        mr='10'
                      >
                        <Popover.Arrow />
                        <Popover.CloseButton />
                        <Popover.Header>
                          Please set the Date and Time of when you returned the
                          trap to begin the new trapping period.
                        </Popover.Header>
                        <Popover.Body p={4}>
                          <VStack space={2}>
                            <HStack space={2} alignItems='flex-start'>
                              <Text fontSize='md'>
                                This value is used to record the date and time
                                of returning the trap to the water to start the
                                new trapping period.
                              </Text>
                            </HStack>
                          </VStack>
                        </Popover.Body>
                      </Popover.Content>
                    </Popover>
                  </FormControl.Label>
                </HStack>
                <Box alignSelf='flex-start' ml='-2'>
                  <DateTimePicker
                    value={
                      toValidDate(values.trapVisitStartTime) ||
                      getTrapOpsStopTime(activeTabId) ||
                      new Date()
                    }
                    mode='datetime'
                    onChange={(event: any, selectedDate: any) => {
                      if (selectedDate) {
                        setFieldValue('trapVisitStartTime', selectedDate)
                      }
                    }}
                    accentColor='#007C7C'
                  />
                </Box>
              </VStack>
            </FormControl>
          )}
        </>
      )
    } else if (
      sectionFields?.length &&
      find(sectionFields, {
        fieldName: 'trapVisitTime',
      })
    ) {
      const item = find(programFormFields, {
        fieldName: 'trapVisitTime',
      })
      const { displayName } = item
      if (!values.trapVisitTime) {
        setFieldValue('trapVisitTime', new Date())
      }
      return (
        <FormControl marginBottom={4}>
          <VStack space={2}>
            <HStack space={4}>
              <FormControl.Label>
                <Text color='black' fontSize='xl'>
                  {displayName}{' '}
                </Text>
              </FormControl.Label>
            </HStack>
            <Box alignSelf='flex-start' ml='-2'>
              <DateTimePicker
                value={
                  values?.trapVisitTime
                    ? new Date(values?.trapVisitTime)
                    : new Date()
                }
                mode='datetime'
                onChange={(event: any, selectedDate: any) => {
                  setFieldValue('trapVisitTime', selectedDate || new Date())
                }}
                accentColor='#007C7C'
              />
            </Box>
          </VStack>
        </FormControl>
      )
    } else {
      return null
    }
  }

  const renderEndingTrapStatus = (
    values: any,
    setFieldValue: any,
    setFieldTouched: any
  ) => {
    if (
      find(sectionFields, {
        fieldName: 'endingTrapStatus',
      })
    ) {
      return (
        <FormControl w='30%'>
          <FormControl.Label>
            <Text color='black' fontSize='xl'>
              Trap Status at End
            </Text>
          </FormControl.Label>
          <Radio.Group
            name='endingTrapStatus'
            accessibilityLabel='Ending Trap Status'
            value={`${values.endingTrapStatus}`}
            onChange={(newValue: any) => {
              handleTrapStatusAtEndRadio(
                newValue,
                setFieldTouched,
                setFieldValue
              )
            }}
          >
            <Radio
              colorScheme='primary'
              value='Restart Trap'
              my={1}
              _icon={{ color: 'primary' }}
            >
              Continue Trapping
            </Radio>
            <Radio
              colorScheme='primary'
              value='End Trapping'
              my={1}
              _icon={{ color: 'primary' }}
            >
              End Trapping
            </Radio>
          </Radio.Group>
        </FormControl>
      )
    }
  }

  return (
    <Formik
      // Forces a clean unmount/remount on every tab switch instead of
      // relying on enableReinitialize to catch up after the fact - see the
      // unmount-cleanup effect below for why.
      key={activeTabId}
      validationSchema={validationSchema}
      enableReinitialize={true}
      validateOnMount={false}
      initialValues={initialValues}
      initialTouched={
        activeTabId && reduxState[activeTabId]
          ? reduxState[activeTabId].touched
          : null
      }
      initialErrors={
        activeTabId && reduxState[activeTabId]
          ? reduxState[activeTabId].errors
          : null
      }
      onSubmit={() => {}}
    >
      {({
        handleChange,
        handleBlur,
        handleSubmit,
        setFieldTouched,
        setFieldValue,
        setValues,
        touched,
        errors,
        values,
        initialValues,
        isValid,
      }) => {
        const checkOtherTabForms = () => {
          const tabIds = Object.keys(tabSlice.tabs)
          const fishProcessingOtherTabsValidity = tabIds.map(tabId => {
            if (tabId !== activeTabId) {
              const tabFormValues = reduxState[tabId]?.values
              const formIsValid = validationSchema?.isValidSync(tabFormValues)

              return formIsValid
            }

            return
          })

          const tabIncomplete = fishProcessingOtherTabsValidity.some(
            result => result === false
          )

          if (tabIncomplete) return false

          return true
        }

        const otherTabFormsValid = checkOtherTabForms()

        // See the matching comment in TrapOperations.tsx: Formik is keyed by
        // activeTabId, so this render-prop instance only ever belongs to one
        // tab - saving the outgoing tab's values happens on unmount (via
        // refs, since a cleanup closure is fixed at mount time) rather than
        // a previouslyActiveTabId-watching effect, which could fire while
        // `values` and `activeTabId` transiently disagreed about which tab
        // they belonged to.
        const valuesRef = useRef(values)
        useEffect(() => {
          valuesRef.current = values
        }, [values])

        const activeStepRef = useRef(navigationSlice.activeStep)
        useEffect(() => {
          activeStepRef.current = navigationSlice.activeStep
        }, [navigationSlice.activeStep])

        const tabCountRef = useRef(Object.keys(tabSlice.tabs).length)
        useEffect(() => {
          tabCountRef.current = Object.keys(tabSlice.tabs).length
        }, [tabSlice.tabs])

        useEffect(() => {
          return () => {
            if (tabCountRef.current > 1 && activeStepRef.current === 5) {
              onSubmit(valuesRef.current, activeTabId ?? '')
            }
          }
        }, [])

        useEffect(() => {
          registerSaveHandler(() => onSubmit(values, activeTabId ?? ''))
          return () => registerSaveHandler(null)
        }, [values, activeTabId])

        // Crash safety: autosave what's typed here as a draft and put it
        // back after a restart.
        useFormDraftAutosave({
          screenKey: 'trapPostProcessing',
          tabId: activeTabId,
          values,
          restore: draft =>
            setValues((current: any) => ({ ...current, ...draft })),
        })

        usePrefillFieldFromPreviousVisit({
          fieldName: 'counterStart',
          sourceMeasureName: 'counterEnd',
          sectionFields,
          activePage,
          values,
          setFieldValue,
          mostRecentTrapVisit,
        })

        useTotalRevolutionsAutoCalc({
          sectionFields,
          activePage,
          values,
          setFieldValue,
          otherScreenValues:
            trapOperationsStore?.[activeTabId ?? 'placeholderId']?.values,
        })

        const navButtons = useMemo(
          () => (
            <NavButtons
              navigation={navigation}
              handleSubmit={(buttonDirection: 'left' | 'right') => {
                handleNavButtonClick(buttonDirection, values)
              }}
              errors={errors}
              touched={touched}
              shouldProceedToLoadingScreen={true}
              isValid={isValid && otherTabFormsValid}
            />
          ),
          [
            navigation,
            handleSubmit,
            errors,
            touched,
            activePage,
            values,
            isValid,
            fishProcessingSlice,
          ]
        )
        return (
          <KeyboardAvoidingView flex={1} behavior='padding'>
            <ScrollView>
              <Pressable
                flex={1}
                bg='#fff'
                px='5%'
                py='3%'
                borderColor='themeGrey'
                borderWidth='15'
                minHeight={'100%'}
                onPress={Keyboard.dismiss}
              >
                <VStack space={1}>
                  <Heading>Trap Post-Processing</Heading>
                  <ConditionalTrapVisitFields
                    touched={touched}
                    errors={errors}
                    values={values}
                    handleChange={handleChange}
                    handleBlur={handleBlur}
                    setFieldTouched={setFieldTouched}
                    dropdownValues={dropdownValues}
                    activePage={activePage}
                    formFields={sectionFields}
                    setFieldValue={setFieldValue}
                    activeTabId={activeTabId}
                    trapOperationsStore={trapOperationsStore}
                    validationSchema={validationSchema}
                    slots={buildPostProcessingSlots({
                      touched,
                      errors,
                      values,
                      initialValues,
                      handleChange,
                      handleBlur,
                      setFieldTouched,
                      setFieldValue,
                      validationSchema,
                    })}
                    // endingTrapStatus is rendered by renderEndingTrapStatus
                    // further down, outside this grid, so it has no slot and
                    // would otherwise render twice.
                    suppressedFieldNames={['endingTrapStatus']}
                  />
                  {/* <HStack
                        space={5}
                        justifyContent='space-between'
                        alignItems='center'
                      >
                        <Box flex={1}>
                          <FormInputComponent
                            label={'Latitude'}
                            placeholder='0.00'
                            touched={touched}
                            errors={errors}
                            value={values?.trapLatitude?.toString() || ''}
                            camelName={'trapLatitude'}
                            onChangeText={handleChange('trapLatitude')}
                            onBlur={handleBlur('trapLatitude')}
                            validationSchema={validationSchema}
                            keyboardType='number-pad'
                          />
                        </Box>
                        <Box flex={1}>
                          <FormInputComponent
                            label={'Longitude'}
                            placeholder='0.00'
                            touched={touched}
                            errors={errors}
                            value={values?.trapLongitude?.toString() || ''}
                            camelName={'trapLongitude'}
                            onChangeText={handleChange('trapLongitude')}
                            onBlur={handleBlur('trapLongitude')}
                            validationSchema={validationSchema}
                            keyboardType='number-pad'
                          />
                        </Box>
                        {nonFeatherYubaProgram && (
                          <Box>
                            <Button
                              bg='primary'
                              h={50}
                              px={5}
                              // isLoading={locationClicked}
                              // isLoading
                              isLoadingText='Retrieving Location'
                              spinnerPlacement='end'
                              _loading={{
                                _text: {
                                  fontSize: 'xl',
                                },
                              }}
                              onPress={() => {
                                setLocationClicked(true)
                                getCurrentLocation(setFieldTouched, setFieldValue)
                              }}
                            >
                              <Text fontSize='xl' color='white'>
                                Use Current Location
                              </Text>
                            </Button>
                          </Box>
                        )}
                      </HStack> */}
                  {renderTrappingDateAndTime(
                    values,
                    setFieldValue,
                    setFieldTouched
                  )}
                  {renderEndingTrapStatus(
                    values,
                    setFieldValue,
                    setFieldTouched
                  )}
                  <FormInputComponent
                    multiline={true}
                    label={'Comments'}
                    placeholder='Enter any additional comments'
                    touched={touched}
                    errors={errors}
                    value={values.comments}
                    camelName={'comments'}
                    onChangeText={handleChange('comments')}
                    onBlur={handleBlur('comments')}
                  />
                </VStack>
              </Pressable>
            </ScrollView>
            {navButtons}
          </KeyboardAvoidingView>
        )
      }}
    </Formik>
  )
}

export default connect(mapStateToProps)(TrapPostProcessing)
