import React, { useEffect, useMemo, useState, useRef, useCallback } from 'react'
import { Formik, yupToFormErrors } from 'formik'
import { useSelector, useDispatch, connect } from 'react-redux'
import { AppDispatch, RootState } from '../../redux/store'
import {
  FormControl,
  Heading,
  Input,
  VStack,
  HStack,
  Text,
  IconButton,
  Icon,
  Popover,
  Avatar,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Switch,
  Box,
  Button,
} from 'native-base'
import CopyFormValuesDialog from '../../components/form/CopyFormValuesDialog'
import NavButtons from '../../components/formContainer/NavButtons'
import {
  trapOperationsSchema,
  generateDynamicTrapOpsSchema,
} from '../../utils/helpers/yupValidations'
import {
  markStepCompleted,
  updateActiveStep,
} from '../../redux/reducers/formSlices/navigationSlice'
import CustomSelect from '../../components/Shared/CustomSelect'
import {
  markTrapOperationsCompleted,
  saveTrapOperations,
} from '../../redux/reducers/formSlices/trapOperationsSlice'
import { MaterialIcons } from '@expo/vector-icons'
import { DeviceEventEmitter, Keyboard } from 'react-native'
import {
  QARanges,
  navigateHelper,
  navigateFlowRightButton,
  navigateFlowLeftButton,
  checkOtherTabForms,
  shouldRenderField,
} from '../../utils/utils'
import { isCoreLegacyProgram } from '../../utils/helpers/coreLegacyProgram'
import {
  FieldSlot,
  fieldHasSavedValue,
} from '../../utils/helpers/mergeOrderedFields'
import {
  TabStateI,
  setActiveTab,
} from '../../redux/reducers/formSlices/tabSlice'
import { StackActions } from '@react-navigation/native'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import { find } from 'lodash'
import FormInputComponent, {
  TextInputAdornment,
} from '../../components/Shared/FormInputComponent'
import ConditionalTrapVisitFields from '../../components/form/ConditionalTrapVisitFields'
import TrapEndDateAndTime from '../../components/form/TrapEndDateAndTime'
import RPMBefore from '../../components/form/RPMBefore'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useFormSave } from '../../context/FormSaveContext'
import {
  usePrefillFieldFromPreviousVisit,
  useTotalRevolutionsAutoCalc,
} from '../../utils/hooks/useCounterRevolutions'
import { useRepairTrapLocationId } from '../../utils/hooks/useRepairTrapLocationId'
import {
  discardFormDraft,
  readFormDraft,
  useFormDraftAutosave,
} from '../../utils/hooks/useFormDraftAutosave'
import { store } from '../../redux/store'

/**
 * Everything this screen derives from a tab's program + trap location: the
 * fields to render and the schema to validate them with.
 *
 * Pure, and computed during render (useMemo) rather than in an effect. It
 * used to live in useState set by an effect, so the first render of a newly
 * selected tab ran with the PREVIOUS tab's schema - and resetNonExistentFields
 * then nulled every value of the new tab that the old schema didn't know
 * about (e.g. equipment-specific fields when traps differ). Also used to
 * validate the other tabs against their own config, not the active tab's.
 */
const buildTrapOpsFormConfig = ({
  visitSetupDefaults,
  programId,
  trapLocationId,
  activePage,
  conditionCode,
}: {
  visitSetupDefaults: any
  programId: number | null | undefined
  trapLocationId: number | null | undefined
  activePage: string | undefined
  conditionCode: string | null | undefined
}) => {
  const trapPermitInfo = find(
    visitSetupDefaults?.permitInfo,
    (permit: any) => permit.programId === programId
  )
  const trapLocationInfo = find(
    visitSetupDefaults?.trapLocations,
    (trapLocation: any) => trapLocation.id === trapLocationId
  )
  const selectedProgramObj = find(
    visitSetupDefaults?.programs,
    (program: any) => program.id === programId
  )

  if (!selectedProgramObj?.programFormFields?.length) {
    return {
      trapPermitInfo,
      trapLocationInfo,
      selectedProgramObj,
      sectionFields: null as any,
      programFormFields: null as any,
      validationSchema: trapOperationsSchema as any,
    }
  }

  // null equipmentId indicates field displayed for all equipment types
  const trapEquipmentType = trapLocationInfo?.equipmentId || null
  let sectionFields = selectedProgramObj.programFormFields.filter(
    (field: any) =>
      field.formSection === activePage &&
      (field.equipmentId === null || field.equipmentId === trapEquipmentType)
  )

  if (conditionCode === '4') {
    sectionFields = sectionFields.map((field: any) =>
      ['length', 'width', 'depth', 'substrate'].includes(field.fieldName)
        ? { ...field, required: false }
        : field
    )
  }

  return {
    trapPermitInfo,
    trapLocationInfo,
    selectedProgramObj,
    sectionFields,
    programFormFields: selectedProgramObj.programFormFields,
    validationSchema: generateDynamicTrapOpsSchema(
      sectionFields,
      conditionCode,
      isCoreLegacyProgram(selectedProgramObj)
    ) as any,
  }
}

const mapStateToProps = (state: RootState) => {
  return {
    reduxState: state.trapOperations,
    selectedStream:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.stream,
    selectedTrapSite:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.trapSite,
    selectedTrapName:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.trapName,
    selectedTrapLocationId:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.trapLocationId,
    selectedProgramId:
      state.visitSetup[state.tabSlice.activeTabId ?? 'placeholderId']?.values
        ?.programId,
    activeTabId: state.tabSlice.activeTabId,
    previouslyActiveTabId: state.tabSlice.previouslyActiveTabId,
    navigationSlice: state.navigation,
    tabSlice: state.tabSlice,
    visitSetupDefaults: state.visitSetupDefaults,
    previousTrapVisits:
      state.trapVisitFormPostBundler.previousTrapVisitSubmissions,
    trapPostProcessingStore: state.trapPostProcessing,
    visitSetupStore: state.visitSetup,
    conditionCode:
      (
        state.trapPostProcessing[state.tabSlice.activeTabId ?? 'placeholderId']
          ?.values as any
      )?.conditionCode ??
      (
        state.trapOperations[state.tabSlice.activeTabId ?? 'placeholderId']
          ?.values as any
      )?.conditionCode ??
      null,
  }
}

const TrapOperations = ({
  navigation,
  reduxState,
  selectedStream,
  selectedTrapSite,
  selectedTrapName,
  selectedTrapLocationId,
  selectedProgramId,
  activeTabId,
  previouslyActiveTabId,
  navigationSlice,
  tabSlice,
  visitSetupDefaults,
  previousTrapVisits,
  trapPostProcessingStore,
  visitSetupStore,
  conditionCode,
}: {
  navigation: any
  reduxState: any
  selectedStream: string
  selectedTrapSite: string
  selectedTrapName?: string
  selectedTrapLocationId: number | null
  selectedProgramId: number | null
  activeTabId: string | null
  previouslyActiveTabId: string | null
  navigationSlice: any
  tabSlice: TabStateI
  visitSetupDefaults: any
  previousTrapVisits: any
  trapPostProcessingStore: any
  visitSetupStore: any
  conditionCode: string | null
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const { registerSaveHandler } = useFormSave()
  const navigationState = useSelector((state: any) => state.navigation)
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
  const dropdownValues = useSelector(
    (state: RootState) => state.dropdowns.values
  )
  const { whyTrapNotFunctioning } = dropdownValues
  const trapNotInServiceLabel = '- restart trapping'
  const trapNotInServiceIdentifier = 'trap not in service - restart trapping'
  const [turbidityToggle, setTurbidityToggle] = useState(false as boolean)
  const [endTime, setEndTime] = useState(null as any)
  // onSubmit reads the arrival time through this ref. The save that runs when
  // a tab's form unmounts (tab switch) calls the onSubmit captured when that
  // tab mounted, so reading `endTime` directly saved a stale value: the
  // previous tab's arrival time, or null.
  const endTimeRef = useRef(endTime)
  endTimeRef.current = endTime
  const inputRefs = useRef({}) // key: field name, value: ref
  const [mostRecentTrapVisit, setMostRecentTrapVisit] = useState<any>(null)

  const allTabIds: string[] = Object.keys(tabSlice.tabs)

  const {
    trapPermitInfo,
    trapLocationInfo,
    selectedProgramObj,
    sectionFields,
    programFormFields,
    validationSchema,
  } = useMemo(
    () =>
      buildTrapOpsFormConfig({
        visitSetupDefaults,
        programId: selectedProgramId,
        trapLocationId: selectedTrapLocationId,
        activePage,
        conditionCode,
      }),
    [
      visitSetupDefaults.permitInfo,
      visitSetupDefaults.programs,
      visitSetupDefaults.trapLocations,
      selectedProgramId,
      selectedTrapLocationId,
      activePage,
      conditionCode,
    ]
  )

  // Each tab validated against ITS OWN program/trap/condition code, so a tab
  // whose trap has different fields isn't judged by the active tab's schema.
  const getSchemaForTab = (tabId: string) => {
    if (tabId === activeTabId) return validationSchema
    const tabVisitSetup = visitSetupStore?.[tabId]?.values
    const tabConditionCode =
      trapPostProcessingStore?.[tabId]?.values?.conditionCode ??
      reduxState?.[tabId]?.values?.conditionCode ??
      null
    return buildTrapOpsFormConfig({
      visitSetupDefaults,
      programId: tabVisitSetup?.programId,
      trapLocationId: tabVisitSetup?.trapLocationId,
      activePage,
      conditionCode: tabConditionCode,
    }).validationSchema
  }

  useEffect(() => {
    const previousTrapVisitsForLocation = previousTrapVisits
      .filter((visit: any) => {
        return (
          visit.createdTrapVisitResponse.trapLocationId ===
          selectedTrapLocationId
        )
      })
      // .map((visit: any) => visit.createdTrapVisitResponse)
      .sort(
        (a: any, b: any) =>
          new Date(b.createdTrapVisitResponse.trapVisitTimeStart).getTime() -
          new Date(a.createdTrapVisitResponse.trapVisitTimeStart).getTime()
      )

    setMostRecentTrapVisit(previousTrapVisitsForLocation[0])
  }, [previousTrapVisits, selectedTrapLocationId])

  const useFlowMeasureCalculationBool = (flowMeasureEntered: number | null) => {
    return useMemo(() => {
      if (!flowMeasureEntered || !QARanges) {
        return false
      }
      let warningResult = false
      let activeTabName = selectedTrapName

      if (activeTabId) {
        activeTabName = tabSlice.tabs[activeTabId].name
      }
      let range

      if (trapPermitInfo && trapPermitInfo?.flowThreshold) {
        range = { max: Number(trapPermitInfo.flowThreshold), min: 50 }
      } else if (
        !QARanges.flowMeasure?.[selectedStream.trim()]?.[
          selectedTrapSite.trim()
        ]
      ) {
        range = { max: 15000, min: 50 }
      } else {
        range = activeTabName
          ? QARanges.flowMeasure?.[selectedStream.trim()]?.[
              selectedTrapSite.trim()
            ][activeTabName.trim()]
          : QARanges.flowMeasure?.[selectedStream.trim()]?.[
              selectedTrapSite.trim()
            ]
      }

      if (!range) {
        range = { max: 15000, min: 50 }
      }
      if (flowMeasureEntered > range.max || flowMeasureEntered < range.min) {
        warningResult = true
      }

      return warningResult
    }, [flowMeasureEntered, selectedTrapName, selectedStream, selectedTrapSite])
  }

  const useWaterTempCalculationBool = (
    waterTemperatureValue: number,
    unit: string
  ) => {
    return useMemo(() => {
      if (!waterTemperatureValue) {
        return false
      }
      let warningResult = false
      let maxTemp

      if (trapPermitInfo) {
        maxTemp =
          unit === '°F'
            ? Number(trapPermitInfo.temperatureThreshold) * 1.8 + 32
            : Number(trapPermitInfo.temperatureThreshold)
      } else {
        1
        maxTemp =
          unit === '°F'
            ? QARanges.waterTemperature.maxF
            : QARanges.waterTemperature.maxC
      }

      if (waterTemperatureValue > maxTemp) {
        warningResult = true
      }

      return warningResult
    }, [waterTemperatureValue, unit])
  }

  const checkForErrors = (values: any, schema: any = validationSchema) => {
    if (!schema) return {}
    try {
      schema.validateSync(values, {
        abortEarly: false,
        context: { values },
      })
      return {}
    } catch (err) {
      return yupToFormErrors(err)
    }
  }

  const onSubmit = (values: any, tabId: string | null, touched?: any) => {
    if (tabId) {
      const errors = checkForErrors(values)

      dispatch(
        saveTrapOperations({
          tabId,
          // The fields the user actually interacted with. Previously the
          // saved `errors` were reused as initialTouched, so every empty
          // required field of a half-filled save came back "touched" and
          // turned red the moment Trap Status revealed them.
          // Copy: Redux freezes what it stores, and this is Formik's object.
          touched: touched ? { ...touched } : undefined,
          values: {
            ...values,
            waterTurbidity: values.recordTurbidityInPostProcessing
              ? null
              : values.waterTurbidity !== '' && values.waterTurbidity !== null
                ? Number(values.waterTurbidity)
                : values.waterTurbidity,
            trapVisitStopTime: endTimeRef.current, //refactor needed
            trapVisitStartTime: new Date(),
          },
          errors,
        })
      )
      // The values are in the slice now, so the crash-safety draft can go.
      discardFormDraft(dispatch, 'trapOperations', tabId)
      dispatch(markTrapOperationsCompleted({ tabId, value: true }))
      let stepCompletedCheck = true
      allTabIds.forEach(allTabId => {
        if (!Object.keys(reduxState).includes(allTabId)) {
          if (Object.keys(reduxState).length < allTabIds.length) {
            stepCompletedCheck = false
          }
          if (Object.keys(errors).length) {
            stepCompletedCheck = false
          }
        } else {
          if (
            !reduxState[allTabId].completed ||
            Object.keys(reduxState[allTabId].errors).length
          ) {
            stepCompletedCheck = false
          }
        }
      })

      if (stepCompletedCheck) {
        showSlideAlert(dispatch)
      }

      if (otherTabFormsValid) {
        dispatch(markStepCompleted({ propName: 'trapOperations' }))
      }

      if (
        values.gearStatus === 'S' ||
        values.conditionCode === '4' ||
        conditionCode === '4'
      ) {
        dispatch(markStepCompleted({ propName: 'fishProcessing' }))
        dispatch(markStepCompleted({ propName: 'fishInput' }))
      }
      showSlideAlert(dispatch)
      console.log('🚀 ~ handleSubmit ~ Status', values)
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

  const onEndTimeChange = (event: any, selectedDate: any) => {
    const currentDate = selectedDate
    setEndTime(currentDate)
    if (allTabIds.length > 1 && endTime) {
      const prev = new Date(endTime)
      const next = new Date(currentDate)
      const dateChanged =
        prev.getFullYear() !== next.getFullYear() ||
        prev.getMonth() !== next.getMonth() ||
        prev.getDate() !== next.getDate()

      if (dateChanged) {
        allTabIds.forEach(tabId => {
          if (tabId === activeTabId) return
          const tabIdValues = reduxState[tabId]?.values
          if (tabIdValues) {
            const existingTime = tabIdValues.trapVisitStopTime
              ? new Date(tabIdValues.trapVisitStopTime)
              : currentDate
            const mergedDate = new Date(currentDate)
            mergedDate.setHours(
              existingTime.getHours(),
              existingTime.getMinutes(),
              existingTime.getSeconds(),
              existingTime.getMilliseconds()
            )
            dispatch(
              saveTrapOperations({
                tabId,
                values: { ...tabIdValues, trapVisitStopTime: mergedDate },
                errors: reduxState[tabId]?.errors || {},
              })
            )
          }
        })
      }
    }
  }

  const otherTabFormsValid = checkOtherTabForms({
    tabSlice,
    activeTabId,
    reduxState,
    schema: validationSchema,
    getSchemaForTab,
    // A trap tab that was never opened has no values yet; it must not count
    // as valid (it used to, letting the visit proceed with that trap empty).
    requireAllTabs: true,
  })

  // The unmount save and the registered drawer save run long after the
  // render that created them; read the latest onSubmit (current schema,
  // reduxState, tab list, otherTabFormsValid) instead of a stale closure.
  const onSubmitRef = useRef(onSubmit)
  onSubmitRef.current = onSubmit

  useEffect(() => {
    if (activeTabId) {
      // An arrival time typed before a crash or restart (autosaved draft)
      // wins over the last value saved to the slice.
      const draftEndTime = readFormDraft(
        store.getState(),
        'trapOperations',
        activeTabId
      )?.endTime
      if (draftEndTime && !isNaN(new Date(draftEndTime).getTime())) {
        setEndTime(new Date(draftEndTime))
        return
      }
      if (
        reduxState[activeTabId]?.values?.trapVisitStopTime &&
        reduxState[activeTabId]?.values?.trapVisitStopTime !== 'Invalid Date'
      ) {
        setEndTime(
          reduxState[activeTabId]?.values?.trapVisitStopTime
            ? new Date(reduxState[activeTabId]?.values?.trapVisitStopTime)
            : new Date()
        )
      } else {
        setEndTime(new Date())
      }
    }
  }, [activeTabId])

  const handleNavButtonClick = (
    direction: 'left' | 'right',
    values: any,
    warningResultFlow: boolean,
    warningResultTemp: boolean,
    touched?: any
  ) => {
    if (activeTabId && activeTabId != 'placeholderId') {
      const destination =
        direction === 'left'
          ? navigateFlowLeftButton('Trap Operations', false, navigation)
          : navigateFlowRightButton({
              values: { ...values, conditionCode },
              activePage: 'Trap Operations',
              holdingForMarkRecap: false,
              navigation,
              warnings: {
                warningResultFlow,
                warningResultTemp,
              },
            })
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
          process: () => onSubmit(values, activeTabId, touched),
          callback,
        })
      }, 1000)
    }
  }

  const resetNonExistentFields = useCallback(
    (values: any, setField: any) => {
      if (!values || !sectionFields || !validationSchema) {
        return
      }
      const sectionFieldsToKeep = [
        'flowMeasureUnit',
        'waterTemperatureUnit',
        'waterTurbidityUnit',
        'recordTurbidityInPostProcessing',
        'coneSetting',
        'trapVisitStopTime',
        'rpm1',
        'rpm2',
        'rpm3',
        'trapVisitStartTime',
        'comments',
      ]
      const extraFields = Object.keys(values).filter(
        key =>
          values[key] !== null &&
          values[key] !== undefined &&
          !sectionFieldsToKeep.includes(key) &&
          !(
            validationSchema?.fields &&
            Object.prototype.hasOwnProperty.call(validationSchema.fields, key)
          )
      )
      if (extraFields.length) {
        extraFields.forEach((field: string) => {
          setField(field, null)
        })
      }
    },
    [sectionFields, validationSchema]
  )

  const renderTrappingDateAndTime = useCallback(
    (values: any, setFieldValue: any) => {
      // no program form fields have been set
      // assume has not been customized
      if (!endTime) return
      if (
        !programFormFields?.length ||
        !sectionFields.length ||
        find(sectionFields, {
          fieldName: 'trapVisitStopTime',
        })
      ) {
        return (
          <TrapEndDateAndTime
            endTime={endTime}
            onEndTimeChange={onEndTimeChange}
            popoverTrigger={popoverTrigger}
            trapRestart={values.trapStatus === trapNotInServiceIdentifier}
          />
        )
      } else if (
        sectionFields?.length &&
        find(sectionFields, {
          fieldType: 'datetime',
          formSection: 'Trap Operations',
        })
      ) {
        const dateFields = sectionFields
          ?.filter((field: any) => {
            return (
              field.fieldType === 'datetime' &&
              field.formSection === 'Trap Operations'
            )
          })
          .sort((a: any, b: any) => a.orderIndex - b.orderIndex)
        if (!dateFields?.length) {
          return null
        }

        return dateFields.map((item: any) => {
          const { displayName, fieldName } = item
          if (!values[fieldName]) {
            if (fieldName === 'startTime' && mostRecentTrapVisit) {
              setFieldValue(
                fieldName,
                new Date(
                  mostRecentTrapVisit.createdTrapVisitResponse
                    .trapVisitTimeStart
                )
              )
            } else {
              console.log('fieldName:', fieldName)
              setFieldValue(fieldName, new Date())
            }
          }
          return (
            <FormControl marginBottom={4} key={fieldName}>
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
                      values?.[fieldName]
                        ? new Date(values?.[fieldName])
                        : new Date()
                    }
                    mode='datetime'
                    onChange={(event: any, selectedDate: any) => {
                      const newDate = selectedDate || new Date()
                      const prevDate = values?.[fieldName]
                        ? new Date(values[fieldName])
                        : null
                      setFieldValue(fieldName, newDate)
                      if (allTabIds.length > 1 && prevDate) {
                        const dateChanged =
                          prevDate.getFullYear() !== newDate.getFullYear() ||
                          prevDate.getMonth() !== newDate.getMonth() ||
                          prevDate.getDate() !== newDate.getDate()
                        if (dateChanged) {
                          allTabIds.forEach(tabId => {
                            if (tabId === activeTabId) return
                            const tabIdValues = reduxState[tabId]?.values
                            if (tabIdValues) {
                              const existingTime = tabIdValues[fieldName]
                                ? new Date(tabIdValues[fieldName])
                                : newDate
                              const mergedDate = new Date(newDate)
                              mergedDate.setHours(
                                existingTime.getHours(),
                                existingTime.getMinutes(),
                                existingTime.getSeconds(),
                                existingTime.getMilliseconds()
                              )
                              dispatch(
                                saveTrapOperations({
                                  tabId,
                                  values: {
                                    ...tabIdValues,
                                    [fieldName]: mergedDate,
                                  },
                                  errors: reduxState[tabId]?.errors || {},
                                })
                              )
                            }
                          })
                        }
                      }
                    }}
                    accentColor='#007C7C'
                  />
                </Box>
              </VStack>
            </FormControl>
          )
        })
      } else {
        setEndTime(null)
      }
    },
    [
      endTime,
      sectionFields,
      onEndTimeChange,
      popoverTrigger,
      selectedProgramObj,
      trapNotInServiceIdentifier,
      allTabIds,
      activeTabId,
      reduxState,
    ]
  )

  /**
   * The three environmental measurements this screen renders with bespoke
   * widgets (unit toggle on temperature, warning thresholds on flow/temp).
   *
   * Handing them to ConditionalTrapVisitFields as slots - instead of
   * rendering them above it - is what lets an admin's configured order
   * actually position them. Previously the dynamic renderer discarded their
   * config rows outright, so e.g. waterTemperature at order_index 0 (set for
   * four programs) still rendered wherever this file happened to put it.
   *
   * Visibility gates are copied verbatim from the old inline JSX, including
   * waterTurbidity's irregular recordTurbidityInPostProcessing condition.
   * A program with no config keeps every slot visible via isCoreLegacyProgram
   * / shouldRenderField's renderOnDefault, so its layout is unchanged.
   */
  const buildEnvironmentalSlots = ({
    touched,
    errors,
    values,
    initialValues,
    handleChange,
    handleBlur,
    setFieldValue,
    validationSchema,
    warningResultFlow,
    warningResultTemp,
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
    setFieldValue: any
    validationSchema: any
    warningResultFlow: boolean
    warningResultTemp: boolean
  }): FieldSlot[] => [
    {
      fieldName: 'flowMeasure',
      fieldType: 'input',
      width: '28%',
      visible:
        isCoreLegacyProgram(selectedProgramObj) ||
        shouldRenderField({
          fieldName: 'flowMeasure',
          programFormFields,
          sectionFields,
        }) ||
        fieldHasSavedValue(initialValues, 'flowMeasure'),
      render: () => (
        <FormInputComponent
          showWarning={warningResultFlow}
          label={'Flow Measure'}
          placeholder='0'
          touched={touched}
          errors={errors}
          value={values.flowMeasure || null}
          camelName={'flowMeasure'}
          onChangeText={handleChange('flowMeasure')}
          onBlur={handleBlur('flowMeasure')}
          RightElement={<TextInputAdornment text='cfs' />}
          validationSchema={validationSchema}
          keyboardType={'number-pad'}
          inputRefs={inputRefs}
          values={values}
        />
      ),
    },
    {
      fieldName: 'waterTemperature',
      fieldType: 'input',
      width: '28%',
      visible:
        isCoreLegacyProgram(selectedProgramObj) ||
        shouldRenderField({
          fieldName: 'waterTemperature',
          programFormFields,
          sectionFields,
        }) ||
        fieldHasSavedValue(initialValues, 'waterTemperature'),
      render: () => (
        <FormInputComponent
          key={`waterTemperature-${values.waterTemperatureUnit}`}
          showWarning={warningResultTemp}
          label={'Water Temperature'}
          placeholder='0'
          touched={touched}
          errors={errors}
          value={values.waterTemperature || null}
          camelName={'waterTemperature'}
          onChangeText={handleChange('waterTemperature')}
          onBlur={handleBlur('waterTemperature')}
          validationSchema={validationSchema}
          keyboardType={'number-pad'}
          inputRefs={inputRefs}
          values={values}
          RightElement={
            <Button
              bg='warmGray.200'
              h={'full'}
              w={50}
              onPress={() => {
                if (values.waterTemperatureUnit === '°C') {
                  setFieldValue('waterTemperatureUnit', '°F')
                } else {
                  setFieldValue('waterTemperatureUnit', '°C')
                }
              }}
            >
              <Text>{values.waterTemperatureUnit}</Text>
            </Button>
          }
        />
      ),
    },
    {
      fieldName: 'waterTurbidity',
      fieldType: 'input',
      width: '28%',
      // The recordTurbidityInPostProcessing check is a deliberate UI mode
      // switch (crew chose to record turbidity here vs. later), not a
      // data-loading concern - fieldHasSavedValue only backstops the config
      // lookup that follows it, never bypasses the toggle itself.
      visible:
        values.recordTurbidityInPostProcessing === false &&
        Boolean(
          isCoreLegacyProgram(selectedProgramObj) ||
          !programFormFields?.length ||
          find(programFormFields, { fieldName: 'waterTurbidity' }) ||
          fieldHasSavedValue(initialValues, 'waterTurbidity')
        ),
      render: () => (
        <FormInputComponent
          label={'Turbidity'}
          placeholder='0'
          touched={touched}
          errors={errors}
          value={values.waterTurbidity}
          camelName={'waterTurbidity'}
          onChangeText={handleChange('waterTurbidity')}
          onBlur={handleBlur('waterTurbidity')}
          RightElement={<TextInputAdornment text='ntu' />}
          validationSchema={validationSchema}
          keyboardType={'number-pad'}
        />
      ),
    },
  ]

  const renderRPMBefore = ({
    touched,
    errors,
    values,
    setFieldValue,
    handleBlur,
    handleChange,
  }: {
    touched: any
    errors: any
    values: any
    setFieldValue: any
    handleBlur: any
    handleChange: any
  }) => {
    // no program form fields have been set
    // assume has not been customized
    if (
      !programFormFields?.length ||
      !sectionFields.length ||
      find(sectionFields, {
        fieldName: 'rpmBefore',
        formSection: 'Trap Operations',
      })
    ) {
      return (
        <RPMBefore
          touched={touched}
          errors={errors}
          values={values}
          setFieldValue={setFieldValue}
          handleBlur={handleBlur}
          handleChange={handleChange}
          validationSchema={validationSchema}
          trapRestart={values.trapStatus === trapNotInServiceIdentifier}
        />
      )
    }
  }

  // Beach seines are inherently always "in service" while being fished, so
  // the Trap Status question doesn't apply - hide it and silently treat the
  // trap as functioning normally. Equipment-type rows vary by database (e.g.
  // 'beach seine (50 foot)', 'beach seine (100 foot)'), so match on the
  // substring rather than an exact id/name - and specifically not on
  // 'seine' alone, which would also catch the unrelated 'purse seine'.
  const isBeachSeine = Boolean(
    trapLocationInfo?.definition?.toLowerCase().includes('beach seine')
  )

  return (
    <Formik
      // Forces a clean unmount/remount on every tab switch instead of
      // relying on enableReinitialize to catch up after the fact - see the
      // unmount-cleanup effect below for why.
      key={activeTabId}
      validationSchema={validationSchema}
      enableReinitialize={true}
      validateOnMount={false}
      // validateOnChange={false}
      initialValues={
        activeTabId
          ? reduxState[activeTabId]
            ? reduxState[activeTabId].values
            : reduxState['placeholderId'].values
          : reduxState['placeholderId'].values
      }
      initialErrors={
        activeTabId && reduxState[activeTabId]
          ? reduxState[activeTabId].errors
          : null
      }
      // The tab's real saved touched state - NOT its saved errors. Using
      // errors here marked every empty required field of a half-filled save
      // as touched, so they all turned red at once on return.
      initialTouched={(activeTabId && reduxState[activeTabId]?.touched) || {}}
      // only create initial error when form is not completed
      onSubmit={() => {}}
    >
      {({
        handleChange,
        handleBlur,
        handleSubmit,
        setFieldValue,
        setFieldTouched,
        setValues,
        touched,
        errors,
        values,
        initialValues,
      }) => {
        // Side effects belong in an effect, not in render. Keyed on the
        // config so it runs once the (now render-time, per-tab) schema is
        // known, and again if the program/trap config changes.
        useEffect(() => {
          resetNonExistentFields(values, setFieldValue)
          if (isBeachSeine && !values.trapStatus) {
            setFieldValue('trapStatus', 'trap functioning normally')
          }
        }, [validationSchema, sectionFields, isBeachSeine])

        const isValid = validationSchema?.isValidSync(values)

        const warningResultFlow = useFlowMeasureCalculationBool(
          values.flowMeasure
        )
        const warningResultTemp = useWaterTempCalculationBool(
          Number(values.waterTemperature),
          values.waterTemperatureUnit
        )

        // const checkOtherTabForms = () => {
        //   const tabIds = Object.keys(tabSlice.tabs)

        //   const trapOperationsOtherTabsValidity = tabIds.map(tabId => {
        //     if (tabId !== activeTabId) {
        //       const tabFormValues = reduxState[tabId]?.values
        //       const formIsValid = validationSchema.isValidSync(tabFormValues)
        //       return formIsValid
        //     }

        //     return
        //   })

        //   const tabIncomplete = trapOperationsOtherTabsValidity.some(
        //     result => result === false
        //   )

        //   if (tabIncomplete) return false

        //   return true
        // }

        const handleValuesCopy = () => {
          const tabIds = Object.keys(tabSlice.tabs)

          tabIds.map(tabId => {
            const tabIdValues = reduxState[tabId]?.values

            if (tabId === activeTabId) {
              dispatch(
                saveTrapOperations({
                  tabId,
                  values: {
                    ...values,
                    trapVisitStopTime: endTime, //refactor needed
                    trapVisitStartTime: new Date(),
                  },
                  errors,
                  touched: { ...touched },
                })
              )
            } else {
              const mergedValues = {
                ...tabIdValues,
                coneSetting: tabIdValues?.coneSetting,
                reasonNotFunc: tabIdValues?.reasonNotFunc,
                recordTurbidityInPostProcessing:
                  values.recordTurbidityInPostProcessing,
                rpm1: tabIdValues?.rpm1,
                rpm2: tabIdValues?.rpm2,
                rpm3: tabIdValues?.rpm3,
                trapStatus: tabIdValues?.trapStatus,
                trapVisitStartTime: tabIdValues?.trapVisitStartTime,
                flowMeasure: values.flowMeasure,
                flowMeasureUnit: values.flowMeasureUnit,
                waterTurbidity:
                  values.waterTurbidity !== '' && values.waterTurbidity !== null
                    ? Number(values.waterTurbidity)
                    : values.waterTurbidity,
                waterTurbidityUnit: values.waterTurbidityUnit,
                waterTemperature: values.waterTemperature,
                waterTemperatureUnit: values.waterTemperatureUnit,
                trapVisitStopTime:
                  tabId === activeTabId
                    ? endTime
                    : tabIdValues?.trapVisitStopTime,
              }
              dispatch(
                saveTrapOperations({
                  tabId,
                  values: mergedValues,
                  // This tab's own errors against its own schema - not the
                  // active tab's Formik errors, which made an untouched tab
                  // look complete and error-free. A tab never opened still
                  // has no trapStatus, so it stays invalid.
                  errors: checkForErrors(mergedValues, getSchemaForTab(tabId)),
                })
              )
            }
          })
        }

        const navButtons = useMemo(() => {
          return (
            <NavButtons
              navigation={navigation}
              handleSubmit={(buttonDirection: 'left' | 'right') => {
                handleNavButtonClick(
                  buttonDirection,
                  values,
                  warningResultFlow,
                  warningResultTemp,
                  touched
                )
                dispatch(setActiveTab(activeTabId))
              }}
              errors={errors}
              touched={touched}
              values={values}
              shouldProceedToLoadingScreen={true}
              isValid={isValid && otherTabFormsValid}
            />
          )
        }, [
          navigation,
          handleSubmit,
          errors,
          touched,
          values,
          isValid,
          endTime,
          otherTabFormsValid,
        ])

        // Formik is keyed by activeTabId (see below), so this render-prop
        // instance only ever belongs to ONE tab for its whole lifetime -
        // "switching tabs" means THIS instance unmounts and a fresh one
        // mounts for the new tab, already initialized with that tab's own
        // redux state (no reinit race to win). Saving the outgoing tab's
        // values now happens from this unmount cleanup instead of a
        // previouslyActiveTabId-watching effect: the old effect ran as a
        // normal passive effect on every activeTabId change, in the same
        // render pass as Formik's own enableReinitialize effect, so `values`
        // and `activeTabId` could transiently disagree about which tab they
        // belonged to - any save (this effect, or registerSaveHandler below)
        // firing in that window could write one tab's values into another
        // tab's redux slot. Refs (not the raw values/activeStep) are used
        // here because a cleanup function's closure is fixed at mount time;
        // reading `values`/`activeStep` directly would see this instance's
        // FIRST values forever, not its latest.
        const valuesRef = useRef(values)
        useEffect(() => {
          valuesRef.current = values
        }, [values])

        const touchedRef = useRef(touched)
        useEffect(() => {
          touchedRef.current = touched
        }, [touched])

        const activeStepRef = useRef(navigationSlice.activeStep)
        useEffect(() => {
          activeStepRef.current = navigationSlice.activeStep
        }, [navigationSlice.activeStep])

        useEffect(() => {
          return () => {
            if (activeStepRef.current === 2) {
              onSubmitRef.current(
                valuesRef.current,
                activeTabId,
                touchedRef.current
              )
            }
          }
        }, [])

        useEffect(() => {
          registerSaveHandler(() =>
            onSubmitRef.current(
              valuesRef.current,
              activeTabId,
              touchedRef.current
            )
          )
          return () => registerSaveHandler(null)
        }, [activeTabId])

        // Crash safety: autosave what's typed here (and the arrival time,
        // which lives outside Formik) as a draft, and put it back after a
        // restart. The arrival time is restored in the endTime effect above.
        const draftValues = useMemo(
          () => ({ formValues: values, endTime }),
          [values, endTime]
        )
        useFormDraftAutosave({
          screenKey: 'trapOperations',
          tabId: activeTabId,
          values: draftValues,
          restore: draft => {
            if (draft?.formValues) {
              setValues((current: any) => ({
                ...current,
                ...draft.formValues,
              }))
            }
          },
        })

        useEffect(() => {
          if (
            selectedProgramObj &&
            (selectedProgramObj.streamName.toLowerCase().includes('clear') ||
              selectedProgramObj.streamName.toLowerCase().includes('battle'))
          ) {
            setFieldValue(
              'waterTemperatureUnit',
              reduxState[activeTabId ? activeTabId : 'placeholderId']?.values
                ?.waterTemperatureUnit || '°F'
            )
          }
          if (
            selectedProgramObj &&
            (selectedProgramObj.streamName.toLowerCase().includes('mill') ||
              selectedProgramObj.streamName.toLowerCase().includes('deer'))
          ) {
            setFieldValue(
              'recordTurbidityInPostProcessing',
              reduxState[activeTabId ? activeTabId : 'placeholderId']?.values
                ?.recordTurbidityInPostProcessing || false
            )
            setFieldValue(
              'waterTurbidity',
              reduxState[activeTabId ? activeTabId : 'placeholderId']?.values
                ?.waterTurbidity || ''
            )
          }
        }, [selectedProgramObj])

        // setting flow meter serial number from previosu trap visit
        useEffect(() => {
          if (
            find(sectionFields, {
              fieldName: 'flowMeterSerialNumber',
              formSection: 'Trap Operations',
            }) &&
            !values.flowMeterSerialNumber &&
            mostRecentTrapVisit?.createdTrapVisitEnvironmentalResponse?.length >
              0
          ) {
            const environmentalValuesObj =
              mostRecentTrapVisit.createdTrapVisitEnvironmentalResponse.reduce(
                (
                  acc: { [x: string]: any },
                  { measureName, measureValueText }: any
                ) => {
                  acc[measureName] = measureValueText
                  return acc
                },
                {}
              )

            console.log('mostRecentTrapVisit', mostRecentTrapVisit)

            setFieldValue(
              'flowMeterSerialNumber',
              environmentalValuesObj?.flowMeterSerialNumber || ''
            )
          }
        }, [mostRecentTrapVisit, mostRecentTrapVisit])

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
            trapPostProcessingStore?.[activeTabId ?? 'placeholderId']?.values,
        })

        const handleTurbidityToggle = (newValue: boolean) => {
          if (newValue === true) {
            setFieldValue('waterTurbidity', null)
            setFieldValue('recordTurbidityInPostProcessing', true)
          }

          if (newValue === false) {
            setFieldValue('recordTurbidityInPostProcessing', false)
            setFieldValue('waterTurbidity', '')
          }

          setTurbidityToggle(newValue)
        }

        useEffect(() => {
          if (isNaN(values.flowMeasure)) {
            setFieldValue('flowMeasure', null)
          }
        }, [values.flowMeasure])

        useEffect(() => {
          if (programFormFields && activeTabId) {
            const waterTurbidity = find(programFormFields, {
              fieldName: 'waterTurbidity',
              formSection: 'Trap Operations',
            })
            if (
              waterTurbidity?.required &&
              !reduxState[activeTabId]?.values?.waterTurbidity
            ) {
              setFieldValue('waterTurbidity', '')
              setFieldValue('recordTurbidityInPostProcessing', false)
            }
          }
        }, [programFormFields, activeTabId])
        return (
          <KeyboardAvoidingView flex='1' behavior='padding'>
            <ScrollView
              bg='#fff'
              px='5%'
              py='3%'
              borderColor='themeGrey'
              borderWidth='15'
              borderBottomWidth='0'
              borderTopWidth='0'
              my='15'
              nestedScrollEnabled={true}
              keyboardShouldPersistTaps='handled'
            >
              <Pressable onPress={Keyboard.dismiss}>
                <VStack space={1}>
                  <Heading>Trap Operations</Heading>
                  {!isBeachSeine && (
                    <FormControl>
                      <HStack space={2} alignItems='center'>
                        <FormControl.Label>
                          <Text color='black' fontSize='xl'>
                            Is the Trap functioning normally?
                          </Text>
                        </FormControl.Label>
                        <Popover placement='bottom left' trigger={popoverTrigger}>
                          <Popover.Content
                            accessibilityLabel='Trap Stats Info'
                            w='600'
                            mr='10'
                          >
                            <Popover.Arrow />
                            <Popover.CloseButton />
                            <Popover.Header>
                              Please select one of the trap functioning dropdowns
                              based on a visual inspection of the trap.
                            </Popover.Header>
                            <Popover.Body p={4}>
                              <VStack space={2}>
                                <HStack space={2} alignItems='flex-start'>
                                  <Avatar size={'2'} mt={'2'} />
                                  <Text fontSize='md'>
                                    Trap Functioning Normally: Trap rotating
                                    normally in the expected location in river.
                                  </Text>
                                </HStack>
                                <HStack space={2} alignItems='flex-start'>
                                  <Avatar size={'2'} mt={'2'} />
                                  <Text fontSize='md'>
                                    Trap Not Functioning: Trap not rotating or
                                    displaced in the river.
                                  </Text>
                                </HStack>
                                <HStack space={2} alignItems='flex-start'>
                                  <Avatar size={'2'} mt={'2'} />
                                  <Text fontSize='md'>
                                    Trap Functioning but not normally: The trap
                                    appears to be rotating but not consistently.
                                    There may be high flows or high debris levels
                                    that are affecting the trap.
                                  </Text>
                                </HStack>
                                <HStack space={2} alignItems='flex-start'>
                                  <Avatar size={'2'} mt={'2'} />
                                  <Text fontSize='md'>
                                    Trap Not in Service: Trap not set up for
                                    fishing upon arrival.
                                  </Text>
                                </HStack>
                              </VStack>
                            </Popover.Body>
                          </Popover.Content>
                        </Popover>
                      </HStack>
                      <CustomSelect
                        selectedValue={values.trapStatus}
                        label='Trap Status'
                        placeholder='Select Trap Status'
                        camelName='trapStatus'
                        onValueChange={(itemValue: string) => {
                          setFieldValue('trapStatus', itemValue).then(() => {
                            setFieldTouched('trapStatus', true)
                          })
                        }}
                        touched={touched}
                        errors={errors}
                        // setFieldTouched={() => setFieldTouched('trapStatus')}
                        selectOptions={dropdownValues.trapFunctionality.map(
                          (item: any) => {
                            if (item.definition == 'trap not in service') {
                              return {
                                label: `${item.definition} ${trapNotInServiceLabel}`,
                                value: `${item.definition} ${trapNotInServiceLabel}`,
                              }
                            } else {
                              return {
                                label: item.definition,
                                value: item.definition,
                              }
                            }
                          }
                        )}
                      />
                    </FormControl>
                  )}
                  {values?.trapStatus?.length > 0 ? (
                    <>{renderTrappingDateAndTime(values, setFieldValue)}</>
                  ) : null}
                  {(values.trapStatus === 'trap functioning but not normally' ||
                    values.trapStatus === 'trap not functioning') && (
                    <CustomSelect
                      selectedValue={values.reasonNotFunc}
                      placeholder='Select Reason for Trap Malfunction'
                      camelName='reasonNotFunc'
                      label='Select Reason for Trap Malfunction'
                      errors={errors}
                      touched={touched}
                      onValueChange={handleChange('reasonNotFunc')}
                      setFieldTouched={() => setFieldTouched('reasonNotFunc')}
                      selectOptions={whyTrapNotFunctioning}
                    />
                  )}
                  {values.trapStatus?.length > 0 && (
                    <>
                      {renderRPMBefore({
                        touched: touched,
                        errors: errors,
                        values: values,
                        setFieldValue: setFieldValue,
                        handleBlur: handleBlur,
                        handleChange: handleChange,
                      })}
                      {/* <FormControl w='30%'>
                        <HStack space={4} alignItems='center'>
                          <FormControl.Label>
                            <Text color='black' fontSize='xl'>
                              Cone Setting
                            </Text>
                          </FormControl.Label>
                          <Radio.Group
                            name='coneSetting'
                            accessibilityLabel='cone setting'
                            value={`${values.coneSetting}`}
                            onChange={(value: any) => {
                              setFieldTouched('coneSetting', true)
                              if (value === 'full') {
                                setFieldValue('coneSetting', 'full')
                              } else {
                                setFieldValue('coneSetting', 'half')
                              }
                            }}
                          >
                            <HStack space={4}>
                              <Radio
                                colorScheme='primary'
                                value='full'
                                my={1}
                                _icon={{ color: 'primary' }}
                              >
                                Full
                              </Radio>
                              <Radio
                                colorScheme='primary'
                                value='half'
                                my={1}
                                _icon={{ color: 'primary' }}
                              >
                                Half
                              </Radio>
                            </HStack>
                          </Radio.Group>
                        </HStack>
                      </FormControl> */}

                      <HStack
                        space={4}
                        width='100%'
                        justifyContent='space-between'
                      >
                        <Heading>Environmental Conditions</Heading>
                      </HStack>

                      {(isCoreLegacyProgram(selectedProgramObj) ||
                        !selectedProgramObj?.programFormFields?.length ||
                        find(selectedProgramObj?.programFormFields, {
                          fieldName: 'waterTurbidity',
                        })) &&
                        !find(selectedProgramObj?.programFormFields, {
                          fieldName: 'waterTurbidity',
                        })?.required && (
                          <Box flex={1} h={'full'}>
                            <FormControl width={'100%'}>
                              <FormControl.Label>
                                <Text color='black' fontSize='xl' mb={2}>
                                  Record Turbidity After Trap Visit Save
                                </Text>
                              </FormControl.Label>

                              <HStack space={2} mb={4}>
                                <Text fontSize='16'>No</Text>
                                <Switch
                                  name='recordTurbidityInPostProcessing'
                                  shadow='3'
                                  offTrackColor='secondary'
                                  onTrackColor='primary'
                                  size='md'
                                  isChecked={turbidityToggle}
                                  value={values.recordTurbidityInPostProcessing}
                                  onToggle={handleTurbidityToggle}
                                />
                                <Text fontSize='16'>Yes</Text>
                              </HStack>
                            </FormControl>
                          </Box>
                        )}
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
                        validationSchema={validationSchema}
                        inputRefs={inputRefs}
                        slots={buildEnvironmentalSlots({
                          touched,
                          errors,
                          values,
                          initialValues,
                          handleChange,
                          handleBlur,
                          setFieldValue,
                          validationSchema,
                          warningResultFlow,
                          warningResultTemp,
                        })}
                        // rpmBefore renders above the "Environmental
                        // Conditions" heading, outside this grid, so it has no
                        // slot and would otherwise render twice for programs
                        // that configure it.
                        suppressedFieldNames={['rpmBefore']}
                      />
                      {allTabIds.length > 1 && (
                        <CopyFormValuesDialog
                          valueType='environmental'
                          onSubmit={handleValuesCopy}
                        />
                      )}
                      {values.trapStatus === trapNotInServiceIdentifier && (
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
                      )}
                      <Text
                        color='black'
                        fontSize='xl'
                        alignSelf='center'
                        pb='15%'
                      >
                        - Remove debris and begin fish processing -
                      </Text>
                    </>
                  )}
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

export default connect(mapStateToProps)(TrapOperations)
