import { Formik, yupToFormErrors } from 'formik'
import {
  FormControl,
  Heading,
  Text,
  VStack,
  View,
  Avatar,
  HStack,
  Radio,
} from 'native-base'
import { connect, useDispatch, useSelector } from 'react-redux'
import NavButtons from '../../components/formContainer/NavButtons'
import CustomSelect from '../../components/Shared/CustomSelect'
import {
  markFishProcessingCompleted,
  saveFishProcessing,
} from '../../redux/reducers/formSlices/fishProcessingSlice'
import {
  markStepCompleted,
  updateActiveStep,
} from '../../redux/reducers/formSlices/navigationSlice'
import { AppDispatch, RootState } from '../../redux/store'
import { fishProcessingSchema } from '../../utils/helpers/yupValidations'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { DeviceEventEmitter } from 'react-native'
import {
  navigateHelper,
  navigateFlowRightButton,
  navigateFlowLeftButton,
  checkOtherTabForms,
} from '../../utils/utils'
import { StackActions } from '@react-navigation/native'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import { useFormSave } from '../../context/FormSaveContext'
import {
  discardFormDraft,
  useFormDraftAutosave,
} from '../../utils/hooks/useFormDraftAutosave'

const mapStateToProps = (state: RootState) => {
  const activeTabId = state.tabSlice.activeTabId
  let isPaperEntryStore = activeTabId
    ? state.visitSetup[activeTabId]?.isPaperEntry
    : false

  return {
    reduxState: state.fishProcessing,
    tabSlice: state.tabSlice,
    activeTabId: state.tabSlice.activeTabId,
    isPaperEntryStore,
    previouslyActiveTabId: state.tabSlice.previouslyActiveTabId,
    navigationSlice: state.navigation,
  }
}

const FishProcessing = ({
  navigation,
  reduxState,
  tabSlice,
  activeTabId,
  isPaperEntryStore,
  previouslyActiveTabId,
  navigationSlice,
}: {
  navigation: any
  reduxState: any
  tabSlice: any
  activeTabId: any
  isPaperEntryStore: boolean
  previouslyActiveTabId: string | null
  navigationSlice: any
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const { registerSaveHandler } = useFormSave()
  const navigationState = useSelector((state: any) => state.navigation)
  const activeStep = navigationState.activeStep
  const activePage = navigationState.steps[activeStep]?.name
  const dropdownValues = useSelector((state: any) => state.dropdowns)
  const {
    fishProcessed: fishProcessedDropdowns,
    whyFishNotProcessed: whyFishNotProcessedDropdowns,
  } = dropdownValues.values

  const checkForErrors = (values: any) => {
    try {
      fishProcessingSchema.validateSync(values, {
        abortEarly: false,
        context: { values },
      })
      return {}
    } catch (err) {
      return yupToFormErrors(err)
    }
  }

  const otherTabFormsValid = checkOtherTabForms({
    tabSlice,
    activeTabId,
    reduxState,
    schema: fishProcessingSchema,
  })

  const onSubmit = (values: any, tabId: string | null) => {
    if (tabId) {
      const errors = checkForErrors(values)
      dispatch(saveFishProcessing({ tabId, values, errors }))
      // The values are in the slice now, so the crash-safety draft can go.
      discardFormDraft(dispatch, 'fishProcessing', tabId)
      dispatch(markFishProcessingCompleted({ tabId, value: true }))

      let stepCompletedCheck = true

      // if skipping over fish input, set to completed
      let setFishInputCompleted = true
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
        // if any of tabs is processed fish, set fish input to not completed
        if (
          reduxState[allTabId]?.values?.fishProcessedResult === 'processed fish'
        ) {
          setFishInputCompleted = false
          dispatch(markStepCompleted({ propName: 'fishInput' }))
        }
      })

      // if (stepCompletedCheck) {
      //   dispatch(markStepCompleted({ propName: 'fishProcessing' }))
      // }

      if (setFishInputCompleted) {
        dispatch(markStepCompleted({ propName: 'fishInput' }))
      }
      console.log('🚀 ~ handleSubmit~ FishProcessing', values)
      if (stepCompletedCheck && otherTabFormsValid) {
        dispatch(markStepCompleted({ propName: 'fishProcessing' }))
      }
    }
  }

  const handleNavButtonClick = (direction: 'left' | 'right', values: any) => {
    const tabValues = Object.keys(tabSlice.tabs).map((tabId: any) => {
      if (tabId === activeTabId) {
        return values
      } else {
        return reduxState[tabId]?.values
      }
    })

    if (activeTabId && activeTabId != 'placeholderId') {
      const destination =
        direction === 'left'
          ? navigateFlowLeftButton('Fish Processing', false, navigation)
          : navigateFlowRightButton({
              values,
              activePage: 'Fish Processing',
              holdingForMarkRecap: false,
              navigation,
              tabValues,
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
          process: () => onSubmit(values, activeTabId),
          callback,
        })
        showSlideAlert(dispatch)
      }, 1000)
    }
  }

  return (
    <Formik
      // Forces a clean unmount/remount on every tab switch instead of
      // relying on enableReinitialize to catch up after the fact - see the
      // unmount-cleanup effect below for why.
      key={activeTabId}
      validationSchema={fishProcessingSchema}
      enableReinitialize={true}
      initialValues={
        reduxState[activeTabId]
          ? reduxState[activeTabId].values
          : reduxState['placeholderId'].values
      }
      //hacky workaround to set the screen to touched (select cannot easily be passed handleBlur)
      // initialTouched={{ fishProcessedResult: true }}
      initialErrors={
        activeTabId && reduxState[activeTabId]
          ? reduxState[activeTabId].errors
          : { fishProcessedResult: '' }
      }
      onSubmit={() => {}}
    >
      {({
        handleChange,
        handleSubmit,
        setFieldTouched,
        setFieldValue,
        setFieldError,
        setValues,
        touched,
        errors,
        values,
        isValid,
      }) => {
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
            if (tabCountRef.current > 1 && activeStepRef.current === 3) {
              onSubmit(valuesRef.current, activeTabId)
            }
          }
        }, [])

        useEffect(() => {
          registerSaveHandler(() => onSubmit(values, activeTabId))
          return () => registerSaveHandler(null)
        }, [values, activeTabId])

        // Crash safety: autosave what's typed here as a draft and put it
        // back after a restart.
        useFormDraftAutosave({
          screenKey: 'fishProcessing',
          tabId: activeTabId,
          values,
          restore: draft =>
            setValues((current: any) => ({ ...current, ...draft })),
        })

        const checkOtherTabForms = () => {
          const tabIds = Object.keys(tabSlice.tabs)

          const fishProcessingOtherTabsValidity = tabIds.map(tabId => {
            if (tabId !== activeTabId) {
              const tabFormValues = reduxState[tabId]?.values
              const formIsValid =
                fishProcessingSchema.isValidSync(tabFormValues)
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

        const noCatchData =
          values?.fishProcessedResult.includes('no catch data')

        const navButtons = useMemo(
          () => (
            <NavButtons
              navigation={navigation}
              handleSubmit={(buttonDirection: 'left' | 'right') => {
                handleNavButtonClick(buttonDirection, values)
              }}
              errors={errors}
              touched={touched}
              values={values}
              shouldProceedToLoadingScreen={true}
              isValid={isValid && otherTabFormsValid}
            />
          ),
          [
            navigation,
            handleSubmit,
            errors,
            touched,
            values,
            activePage,
            reduxState,
            tabSlice,
            isValid,
            activeTabId,
          ]
        )
        return (
          <>
            <View
              flex={1}
              bg='#fff'
              px='5%'
              py='3%'
              borderColor='themeGrey'
              borderWidth='15'
            >
              <VStack space={8}>
                <Heading>Will you be processing fish today?</Heading>

                <CustomSelect
                  label='Fish Processed Result'
                  camelName='fishProcessedResult'
                  errors={errors}
                  touched={touched}
                  selectedValue={values.fishProcessedResult}
                  placeholder='Select Result'
                  onValueChange={(newValue: string) => {
                    setFieldValue('fishProcessedResult', newValue).then(() => {
                      setFieldTouched('fishProcessedResult', true)
                    })

                    if (noCatchData) {
                      setFieldValue('reasonForNotProcessing', '').then(() => {
                        setFieldTouched('reasonForNotProcessing', false)
                      })
                      setFieldError('reasonForNotProcessing', undefined)
                    }
                  }}
                  setFieldTouched={() => setFieldTouched('fishProcessedResult')}
                  selectOptions={fishProcessedDropdowns}
                />

                {noCatchData && (
                  <CustomSelect
                    label='Reason For Not Processing'
                    camelName='reasonForNotProcessing'
                    errors={errors}
                    touched={touched}
                    selectedValue={values.reasonForNotProcessing}
                    placeholder='Select Reason'
                    onValueChange={(newValue: string) => {
                      setFieldValue('reasonForNotProcessing', newValue).then(
                        () => {
                          setFieldTouched('reasonForNotProcessing', true)
                        }
                      )
                    }}
                    selectOptions={whyFishNotProcessedDropdowns}
                  />
                )}

                {values.fishProcessedResult === 'processed fish' && (
                  <VStack space={4}>
                    <Heading>Please sort fish by category:</Heading>

                    <VStack space={2} alignItems='flex-start'>
                      <HStack space={2} alignItems='flex-start'>
                        <Avatar size={'2'} mt={'2'} />
                        <Text>Chinook salmon (by run when possible)</Text>
                      </HStack>
                      <HStack space={2} alignItems='flex-start'>
                        <Avatar size={'2'} mt={'2'} />
                        <Text>Steelhead</Text>
                      </HStack>
                      <HStack space={2} alignItems='flex-start'>
                        <Avatar size={'2'} mt={'2'} />
                        <Text>recaptured</Text>
                      </HStack>
                      <HStack space={2} alignItems='flex-start'>
                        <Avatar size={'2'} mt={'2'} />
                        <Text>non-salmonid species</Text>
                      </HStack>
                    </VStack>
                    <FormControl>
                      <FormControl.Label>
                        <Heading mb='4'>
                          Will you be holding fish for mark recapture trial?
                        </Heading>
                      </FormControl.Label>
                      <Radio.Group
                        name='willBeHoldingFishForMarkRecapture'
                        accessibilityLabel='hold fish for mark recapture radio'
                        value={`${values.willBeHoldingFishForMarkRecapture}`}
                        onChange={(value: any) => {
                          setFieldTouched(
                            'willBeHoldingFishForMarkRecapture',
                            true
                          )
                          if (value === 'true') {
                            setFieldValue(
                              'willBeHoldingFishForMarkRecapture',
                              true
                            )
                          } else {
                            setFieldValue(
                              'willBeHoldingFishForMarkRecapture',
                              false
                            )
                          }
                        }}
                      >
                        <Radio
                          colorScheme='primary'
                          value='true'
                          my={1}
                          _icon={{ color: 'primary' }}
                        >
                          Yes
                        </Radio>
                        <Radio
                          colorScheme='primary'
                          value='false'
                          my={1}
                          _icon={{ color: 'primary' }}
                        >
                          No
                        </Radio>
                      </Radio.Group>
                    </FormControl>
                  </VStack>
                )}
              </VStack>
            </View>
            {navButtons}
          </>
        )
      }}
    </Formik>
  )
}

export default connect(mapStateToProps)(FishProcessing)
