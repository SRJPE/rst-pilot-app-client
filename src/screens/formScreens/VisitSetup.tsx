import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Formik, FormikErrors } from 'formik'
import { connect, useDispatch, useSelector } from 'react-redux'
import { AppDispatch, RootState } from '../../redux/store'
import {
  markTrapVisitPaperEntry,
  markVisitSetupCompleted,
  saveVisitSetup,
  resetVisitSetupSlice,
} from '../../redux/reducers/formSlices/visitSetupSlice'
import { resetFishProcessingSlice } from '@/src/redux/reducers/formSlices/fishProcessingSlice'
import { resetTrapPostProcessingSlice } from '@/src/redux/reducers/formSlices/trapPostProcessingSlice'
import { resetTrapOperationsSlice } from '@/src/redux/reducers/formSlices/trapOperationsSlice'
import {
  FormControl,
  Heading,
  VStack,
  Text,
  View,
  Switch,
  HStack,
  Divider,
  ScrollView,
} from 'native-base'
import CrewDropDown from '../../components/form/CrewDropDown'
import NavButtons from '../../components/formContainer/NavButtons'
import { trapVisitSchema } from '../../utils/helpers/yupValidations'
import {
  markStepCompleted,
  NavigationStateI,
  updateActiveStep,
} from '../../redux/reducers/formSlices/navigationSlice'
import {
  createTab,
  deleteTab,
  setTabName,
  TabStateI,
  resetTabsSlice,
} from '../../redux/reducers/formSlices/tabSlice'
import { uniqBy, sortBy, find, set } from 'lodash'
import {
  Alert,
  DeviceEventEmitter,
  TouchableWithoutFeedback,
} from 'react-native'
import { hasTrapVisitInProgress } from '../../utils/trapVisitResume'
import { backupTrapVisitInProgress } from '../../utils/recoveryBackup'
import { store } from '../../redux/store'
import CustomSelect from '../../components/Shared/CustomSelect'
import { uid } from 'uid'
import TrapNameDropDown from '../../components/form/TrapNameDropDown'
import {
  navigateHelper,
  capitalizeFirstLetterOfEachWord,
} from '../../utils/utils'
import { StackActions } from '@react-navigation/native'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import ConditionalTrapVisitFields from '../../components/form/ConditionalTrapVisitFields'
import { generateTrapVisitSchema } from '../../utils/helpers/yupValidations'
import { InferType } from 'yup'
import { resetFishInputSlice } from '@/src/redux/reducers/formSlices/fishInputSlice'
import { resetBatchCountSlice } from '@/src/redux/reducers/formSlices/batchCountSlice'
import { useFormSave } from '../../context/FormSaveContext'
import {
  discardFormDraft,
  useFormDraftAutosave,
} from '../../utils/hooks/useFormDraftAutosave'
import { resolveTrapLocationId } from '../../utils/helpers/resolveTrapLocationId'
import { deriveTrapLocationId } from '../../utils/helpers/deriveTrapLocationId'

const mapStateToProps = (state: RootState) => {
  return {
    visitSetupState: state.visitSetup,
    visitSetupDefaultsState: state.visitSetupDefaults,
    tabSlice: state.tabSlice,
    navigationSlice: state.navigation,
  }
}

const VisitSetup = ({
  navigation,
  visitSetupState,
  visitSetupDefaultsState,
  tabSlice,
  navigationSlice,
}: {
  navigation: any
  visitSetupState: any
  visitSetupDefaultsState: any
  tabSlice: TabStateI
  navigationSlice: NavigationStateI
}) => {
  // try {
  const dispatch = useDispatch<AppDispatch>()
  const { registerSaveHandler } = useFormSave()
  const navigationState = useSelector((state: any) => state.navigation)
  const dropdownValues = useSelector(
    (state: RootState) => state.dropdowns.values
  )
  const activeStep = navigationState.activeStep
  const activePage = navigationState.steps[activeStep]?.name
  const [isPaperEntry, setIsPaperEntry] = useState(false as boolean)
  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(
    null
  )
  const [showTrapNameField, setShowTrapNameField] = useState(false as boolean)
  const [trapNameList, setTrapNameList] = useState<
    { label: string; value: string }[]
  >([])
  const [crewList, setCrewList] = useState<{ label: string; value: string }[]>(
    []
  )
  const [trapDropDownOpen, setTrapDropDownOpen] = useState(false as boolean)
  const [crewDropDownOpen, setCrewDropDownOpen] = useState(false as boolean)
  const [validationSchema, setValidationSchema] = useState<any>(trapVisitSchema)
  const [selectedProgramObj, setSelectedProgramObj] = useState<any>(null)
  const [formFields, setFormFields] = useState<any>(null)
  const [selectedProject, setSelectedProject] = useState<string | null>(null)

  const projectsForStream = useMemo(() => {
    if (!selectedProgramId) return []
    const projects: string[] =
      visitSetupDefaultsState?.trapLocations
        ?.filter(
          (loc: any) => loc.programId === selectedProgramId && loc.project
        )
        ?.map((loc: any) => (loc.project as string).trim()) ?? []

    // dedupe and sort A-Z (case-insensitive)
    const uniqueSorted = Array.from(new Set(projects)).filter(
      Boolean
    ) as string[]
    uniqueSorted.sort((a: string, b: string) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    )

    return uniqueSorted as string[]
  }, [visitSetupDefaultsState?.trapLocations, selectedProgramId])

  const showProjectDropdown = projectsForStream.length > 0

  const isSiteAndTrapNameEqual = useCallback(
    (visitSetupValues: InferType<typeof trapVisitSchema>) => {
      const siteAndTrapNameEqual =
        visitSetupValues?.trapSite === visitSetupValues?.trapName?.join('')

      return siteAndTrapNameEqual || false
    },
    []
  )

  const onTrapOpen = useCallback(() => {
    setCrewDropDownOpen(false)
  }, [])
  const onCrewOpen = useCallback(() => {
    setTrapDropDownOpen(false)
  }, [])

  useEffect(() => {
    if (tabSlice.activeTabId != null) {
      if (
        visitSetupState[tabSlice?.activeTabId]?.values?.programId !=
        selectedProgramId
      ) {
        setSelectedProgramId(
          visitSetupState[tabSlice?.activeTabId]?.values?.programId
        )
        generateCrewList(
          visitSetupState[tabSlice?.activeTabId]?.values?.programId
        )
        shouldShowTrapNameField(
          visitSetupState[tabSlice?.activeTabId]?.values?.trapSite
        )
      }

      // set default values
      setIsPaperEntry(visitSetupState[tabSlice?.activeTabId]?.isPaperEntry)
      setSelectedProject(
        visitSetupState[tabSlice?.activeTabId]?.values?.project ?? null
      )
    }
  }, [tabSlice?.activeTabId, selectedProgramId])

  useEffect(() => {
    const currentProgramInfo = find(
      visitSetupDefaultsState.programs,
      (program: any) => program.id === selectedProgramId
    )
    setSelectedProgramObj(currentProgramInfo)

    if (currentProgramInfo?.programFormFields?.length) {
      const trapEquimentType =
        find(
          visitSetupDefaultsState?.trapLocations,
          (trapLocation: any) =>
            trapLocation.id ===
            visitSetupState[tabSlice.activeTabId ?? 'placeholderId']?.values
              ?.trapLocationId
        )?.equipmentId || null
      // get fields for this section and equipment type, if applicable
      // null equipmentId indicates field displayed for all equipment types
      const sectionFields = currentProgramInfo?.programFormFields.filter(
        (field: any) =>
          field.formSection === activePage &&
          (field.equipmentId === null || field.equipmentId === trapEquimentType)
      )
      setFormFields(sectionFields)
      const trapVisitSetupSchema = generateTrapVisitSchema(
        currentProgramInfo?.programFormFields
      )
      setValidationSchema(trapVisitSetupSchema)
    } else {
      setFormFields(null)
      setValidationSchema(trapVisitSchema)
    }
  }, [selectedProgramId, activePage, visitSetupDefaultsState])

  const onSubmit = (values: any, tabId: string | null) => {
    const programId = selectedProgramId
    const payload = {
      ...values,
      trapName:
        typeof values.trapName === 'string'
          ? [values.trapName]
          : values.trapName,
      programId,
      project: selectedProject,
    }
    // if no current tabs, create all new tabs
    if (!tabId) {
      // if trapName, iterate through all trap names and create tabs
      if (values.trapName && Array.isArray(values?.trapName)) {
        values.trapName.forEach((trapName: string) => {
          const newTabId = uid()
          dispatch(
            saveVisitSetup({
              tabId: newTabId,
              values: {
                ...payload,
                trapName,
                trapLocationId: getTrapLocationId({
                  trapName,
                  trapSite: values.trapSite,
                  tabId: newTabId,
                }),
              },
              isPaperEntry,
            })
          )
          dispatch(
            createTab({
              tabId: newTabId,
              tabName: trapName ?? values.trapSite,
              trapSite: values.trapSite,
            })
          )
          dispatch(
            markVisitSetupCompleted({ tabId: newTabId, completed: true })
          )
          dispatch(markTrapVisitPaperEntry({ tabId: newTabId, isPaperEntry }))
        })
      }
      // if not trapName, create single tab from trapSite
      else {
        const newTabId = uid()
        dispatch(
          saveVisitSetup({
            tabId: newTabId,
            isPaperEntry,
            values: {
              ...payload,
              trapLocationId: getTrapLocationId({
                trapSite: values.trapSite,
                tabId: newTabId,
              }),
            },
          })
        )
        dispatch(
          createTab({
            tabId: newTabId,
            tabName: values.trapSite,
            trapSite: values.trapSite,
          })
        )
        dispatch(markVisitSetupCompleted({ tabId: newTabId, completed: true }))
        dispatch(markTrapVisitPaperEntry({ tabId: newTabId, isPaperEntry }))
      }
    }
    // if there are current tabs, create and overwrite tabs
    else {
      let currentTabsTrapNames = Object.keys(tabSlice.tabs).map(id => {
        return tabSlice.tabs[id].name
      })

      // if trapNames, iterate through all trap names and create / overwrite / delete tabs
      if (values.trapName && Array.isArray(values?.trapName)) {
        const missingFromTrapNames = currentTabsTrapNames.filter(
          name => !values.trapName.includes(name)
        )

        if (missingFromTrapNames.length && showTrapNameField) {
          Object.keys(tabSlice.tabs).forEach(tabId => {
            const tabTrapName = tabSlice.tabs[tabId].name

            if (missingFromTrapNames.includes(tabTrapName)) {
              dispatch(deleteTab(tabId))
            }
          })
        }

        // if going trap site with multiple trap names to single trap site
        if (
          missingFromTrapNames.length &&
          currentTabsTrapNames.length > 1 &&
          !showTrapNameField
        ) {
          Object.keys(tabSlice.tabs).forEach(tabId => {
            const tabTrapName = tabSlice.tabs[tabId].name

            if (missingFromTrapNames.includes(tabTrapName)) {
              dispatch(deleteTab(tabId))
            }
          })
          let tabId = uid()
          dispatch(
            saveVisitSetup({
              tabId,
              values: {
                ...payload,
                // This tab now represents the whole site, not a single
                // named trap - values.trapName is still the stale full
                // array of every previously-selected trap name at this
                // point, so it must be cleared (matching the "no trapName
                // field" branch above) rather than stored as-is. Passing
                // that array into getTrapLocationId as `trapName` would
                // also fail to match any real trap location (it expects a
                // single string), so resolve by trapSite alone too.
                trapName: undefined,
                trapLocationId: getTrapLocationId({
                  trapSite: values.trapSite,
                  tabId,
                }),
              },
              isPaperEntry,
            })
          )
          dispatch(
            createTab({
              tabId,
              tabName: values.trapSite,
              trapSite: values.trapSite,
            })
          )
          dispatch(
            markVisitSetupCompleted({
              tabId,
              completed: true,
            })
          )
          dispatch(
            markTrapVisitPaperEntry({
              tabId,
              isPaperEntry,
            })
          )
          return
        }

        values?.trapName?.forEach((trapName: string) => {
          const siteTrapMatch = isSiteAndTrapNameEqual(values)
          if (currentTabsTrapNames.includes(trapName) || siteTrapMatch) {
            const tabIds = Object.keys(tabSlice.tabs)

            const tabIdToUpdate = siteTrapMatch
              ? tabIds[0]
              : tabIds.filter(id => {
                  return tabSlice.tabs[id].name == trapName
                })[0]

            tabIdToUpdate &&
              dispatch(
                saveVisitSetup({
                  tabId: tabIdToUpdate,
                  values: {
                    ...payload,
                    // payload.trapName is the full array of every selected
                    // trap name - must be re-narrowed to this tab's own
                    // trapName (as the brand-new-tabs branch above already
                    // does), or every tab in a multi-trap visit ends up
                    // storing the same full array and reading each other's
                    // trap name.
                    trapName,
                    trapLocationId: getTrapLocationId({
                      trapName,
                      tabId: tabIdToUpdate,
                    }),
                  },
                  isPaperEntry,
                })
              )
            dispatch(
              setTabName({
                tabId: tabIdToUpdate,
                name: trapName ?? values.trapSite,
              })
            )
            currentTabsTrapNames = currentTabsTrapNames.filter(name => {
              return name != trapName
            })
          } else {
            let tabId = uid()
            dispatch(
              saveVisitSetup({
                tabId,
                values: {
                  ...payload,
                  // Same re-narrowing as above - without this, this new
                  // tab's stored trapName is the full multi-trap array.
                  trapName,
                  trapLocationId: getTrapLocationId({ trapName, tabId }),
                },
                isPaperEntry,
              })
            )
            dispatch(
              createTab({
                tabId,
                tabName: trapName ?? values.trapSite,
                trapSite: values.trapSite,
              })
            )
          }

          dispatch(
            markVisitSetupCompleted({
              tabId,
              completed: true,
            })
          )
          dispatch(
            markTrapVisitPaperEntry({
              tabId,
              isPaperEntry,
            })
          )
        })
      }
      // if there are no additional trapNames overwrite current tab
      else {
        dispatch(
          saveVisitSetup({
            tabId,
            values: {
              ...payload,
              trapLocationId: getTrapLocationId(
                values.trapName
                  ? { trapName: values.trapName, tabId }
                  : { trapSite: values.trapSite, tabId }
              ),
            },
            isPaperEntry,
          })
        )
        dispatch(setTabName({ tabId, name: values.trapSite }))
        dispatch(
          markVisitSetupCompleted({
            tabId,
            completed: true,
          })
        )
        dispatch(
          markTrapVisitPaperEntry({
            tabId,
            isPaperEntry,
          })
        )
      }
    }
    dispatch(markStepCompleted({ propName: 'visitSetup' }))
    // The values are in the slice now, so the crash-safety draft can go.
    discardFormDraft(dispatch, 'visitSetup', tabId)
  }

  const updateSelectedProgram = (streamName: string) => {
    dispatch(resetTabsSlice())
    dispatch(resetVisitSetupSlice())
    dispatch(resetFishProcessingSlice())
    dispatch(resetFishInputSlice())
    dispatch(resetBatchCountSlice())
    dispatch(resetTrapPostProcessingSlice())
    dispatch(resetTrapOperationsSlice())
    let programId = null
    visitSetupDefaultsState?.programs.forEach((program: any) => {
      if (program.streamName === streamName) programId = program.id
    })
    setSelectedProgramId(programId)
    setShowTrapNameField(false)
    setSelectedProject(null)
    generateCrewList(programId)
  }

  const getTrapLocationId = ({
    trapSite,
    trapName,
    tabId,
  }: {
    trapSite?: string
    trapName?: string
    // The tab this resolved id will be saved onto, if it already exists.
    // Used ONLY as a safety-net fallback below - see the comment there.
    tabId?: string | null
  }) => {
    const trapLocationId = deriveTrapLocationId({
      trapLocations: visitSetupDefaultsState?.trapLocations,
      trapName,
      trapSite,
    })

    // trap_location_id is NOT NULL on the server, and once a null gets saved
    // here it's picked up verbatim by IncompleteSections.tsx's final
    // submission builder - so a null baked in at this step means every
    // subsequent submit/retry of that trap visit 400s forever with no
    // self-healing. Confirmed in production logs and a captured payload: a
    // fully-filled-out trap visit (real environmental readings, trap
    // operations data, comments) submitted with trapLocationId: null.
    //
    // The lookups above resolve a name/site against
    // visitSetupDefaultsState.trapLocations, which is fetched over the
    // network (Home.tsx / SignIn.tsx dispatch getVisitSetupDefaults) and can
    // still be empty for a moment right after an app reload - the crew's
    // trapName/trapSite selection persisted fine, but the reference table to
    // translate it into an id hadn't loaded yet when they hit Next.
    // resolveTrapLocationId keeps this tab's previously saved id in that
    // case, rather than overwriting a good value with null.
    return resolveTrapLocationId({
      resolvedId: trapLocationId,
      trapLocationsLoaded: Boolean(
        visitSetupDefaultsState?.trapLocations?.length
      ),
      existingId: tabId
        ? visitSetupState?.[tabId]?.values?.trapLocationId
        : null,
    })
  }

  const shouldShowTrapNameField = (trapSite: string) => {
    let trapNameValues = visitSetupDefaultsState?.trapLocations?.filter(
      (obj: any) => obj.siteName === trapSite
    )
    if (trapNameValues.length > 1) {
      setShowTrapNameField(true)
      updateTrapNameValues(trapSite)
      return true
    } else {
      setShowTrapNameField(false)
      return false
    }
  }

  const generateCrewList = (programId: number | null) => {
    let payload = [
      {
        label: 'No crew members found',
        value: 'null',
      },
    ]
    const crewMemberDefaults = visitSetupDefaultsState?.crewMembers
    crewMemberDefaults.forEach((crewList: any[]) => {
      if (crewList.length && crewList[0].programId === programId) {
        payload = sortBy(crewList, ['lastName']).map((crewMember: any) => ({
          label: `${crewMember?.firstName} ${crewMember?.lastName}`,
          value: `${crewMember?.firstName} ${crewMember?.lastName}`,
        }))
      }
    })

    setCrewList(payload)
  }

  const updateTrapNameValues = (trapSite: string) => {
    setTrapNameList(
      sortBy(
        visitSetupDefaultsState?.trapLocations
          ?.filter((obj: any) => obj.siteName === trapSite)
          ?.map((trapLocation: any) => ({
            label: trapLocation?.trapName,
            value: trapLocation?.trapName,
          })),
        'label'
      )
    )
  }

  const displayEquipmentType = (values: any) => {
    let trapLocation = null
    let trapLocationDefinition = null
    if (showTrapNameField) {
      // values.trapName is normally the multi-select's own array value, but
      // on the very first render after loading/restoring a tab it comes
      // straight from redux instead - which stores a single tab's trapName
      // as a plain string, not a 1-element array (the effect below that
      // normalizes it into an array hasn't run yet on this first render).
      // Without this, a string here falls through to `.forEach`/`[0]`
      // below as if it were an array - `.forEach` doesn't exist on a
      // string (crashes), and `[0]` silently returns its first CHARACTER.
      const trapNames: string[] = Array.isArray(values.trapName)
        ? values.trapName
        : values.trapName
          ? [values.trapName]
          : []
      if (trapNames.length > 1) {
        let trapLocations = [] as any
        // for each trapName, find the corresponding trapLocation
        trapNames.forEach((name: string) => {
          const location = selectedProgramObj?.trappingSites?.find(
            (obj: any) => obj.trapName === name
          )
          if (location) {
            trapLocations.push(location)
          }
        })
        const trapLocationEquipment = trapLocations
          .map((loc: any) => loc.definition)
          .filter((tle: any) => tle !== null)
        trapLocationDefinition = trapLocationEquipment.length
          ? trapLocations.map((loc: any) => loc.definition).join(', ')
          : ''
      } else {
        trapLocation = selectedProgramObj?.trappingSites?.find(
          (obj: any) => obj.trapName === trapNames[0]
        )
        trapLocationDefinition = trapLocation?.definition
      }
    } else {
      trapLocation = visitSetupDefaultsState?.trapLocations?.find(
        (obj: any) =>
          obj.trapName === values.trapSite || obj.siteName === values.trapSite
      )
      trapLocationDefinition = trapLocation?.definition
    }

    return trapLocationDefinition ? (
      <Text fontSize='lg' fontWeight='500' mt={0} pt={0}>
        Equipment: {capitalizeFirstLetterOfEachWord(trapLocationDefinition)}
      </Text>
    ) : null
  }

  const closeOpenDropdowns = (
    setFieldTouched: (arg0: string, arg1: boolean) => void
  ) => {
    if (crewDropDownOpen) {
      setFieldTouched('crew', true)
      setCrewDropDownOpen(false)
    }

    if (trapDropDownOpen) {
      setFieldTouched('trapName', true)
      setTrapDropDownOpen(false)
    }
  }

  const handleNavButtonClick = (values: any) => {
    const callback = () => {
      navigateHelper(
        'Trap Operations',
        navigationSlice,
        navigation,
        dispatch,
        updateActiveStep
      )
    }
    navigation.dispatch(StackActions.replace('Loading...'))
    setTimeout(() => {
      DeviceEventEmitter.emit('event.load', {
        process: () => onSubmit(values, tabSlice?.activeTabId),
        callback,
      })
      showSlideAlert(dispatch)
    }, 1000)
  }

  return (
    <Formik
      // Forces a clean unmount/remount on every tab switch instead of
      // relying on enableReinitialize to catch up after the fact. Without
      // this, the effect below (watching [previouslyActiveTabId,
      // activeTabId]) can run on the very first render after switching
      // tabs, while `values` is still the OUTGOING tab's stale data - it
      // then derives selectedProgramId/crew/trapSite for the newly-active
      // tab from the wrong tab's trapLocationId. See the matching fix (and
      // comment) in TrapOperations.tsx/FishProcessing.tsx/
      // TrapPostProcessing.tsx for the full race-condition writeup.
      key={tabSlice?.activeTabId}
      validationSchema={validationSchema}
      enableReinitialize={true}
      initialValues={
        tabSlice?.activeTabId
          ? visitSetupState[tabSlice?.activeTabId]
            ? visitSetupState[tabSlice?.activeTabId].values
            : visitSetupState['placeholderId'].values
          : visitSetupState['placeholderId'].values
      }
      //hacky workaround to set the screen to touched (select cannot easily be passed handleBlur)
      // maybe this is not needed for first step in form?
      // initialTouched={{ trapSite: crew }}
      // initialErrors={visitSetupState.completed ? undefined : { crew: '' }}
      onSubmit={() => {}}
      validateOnMount={true}
    >
      {({
        handleSubmit,
        setFieldValue,
        setFieldTouched,
        setFieldError,
        setValues,
        touched,
        errors,
        values,
        resetForm,
        handleChange,
        handleBlur,
        isValid,
        validateForm,
      }) => {
        useEffect(() => {
          if (typeof values.trapName === 'string') {
            setFieldValue('trapName', [values.trapName]).then(() => {
              validateForm()
            })
          }
        }, [values.trapName])

        useEffect(() => {
          registerSaveHandler(() => onSubmit(values, tabSlice.activeTabId))
          return () => registerSaveHandler(null)
        }, [values, tabSlice.activeTabId])

        // Crash safety: autosave edits as a draft and put them back after a
        // restart. Only once the visit's tabs exist: before that, saving would
        // mean running onSubmit, which creates the tabs.
        useFormDraftAutosave({
          screenKey: 'visitSetup',
          tabId: tabSlice.activeTabId,
          values,
          restore: draft =>
            setValues((current: any) => ({ ...current, ...draft })),
        })

        const navButtons = useMemo(() => {
          return (
            <NavButtons
              navigation={navigation}
              handleSubmit={(buttonDirection: 'left' | 'right') => {
                handleNavButtonClick(values)
              }}
              errors={errors}
              touched={touched}
              values={values}
              shouldProceedToLoadingScreen={true}
              isValid={isValid}
            />
          )
        }, [navigation, handleSubmit, errors, touched, values, isValid])
        useEffect(() => {
          // if (
          //   tabSlice.previouslyActiveTabId &&
          //   navigationSlice.activeStep === 1
          // ) {
          //   onSubmit(values, tabSlice.previouslyActiveTabId)
          // }

          if (
            tabSlice?.activeTabId &&
            !visitSetupState[tabSlice?.activeTabId]?.values?.programId
          ) {
            const programId = find(
              visitSetupDefaultsState?.trapLocations,
              (trapLocation: any) => trapLocation.id === values.trapLocationId
            )
            setSelectedProgramId(programId.id)
            generateCrewList(programId)
            shouldShowTrapNameField(
              visitSetupState[tabSlice?.activeTabId]?.values?.trapSite
            )
            setFieldValue(
              'trapSite',
              visitSetupState[tabSlice?.activeTabId]?.values?.trapSite
            )
          }
        }, [tabSlice.previouslyActiveTabId, tabSlice.activeTabId])

        useEffect(() => {
          if (selectedProgramId && !values.stream) {
            const program = find(
              visitSetupDefaultsState?.programs,
              (program: any) => program.id === selectedProgramId
            )
            if (program) {
              setFieldValue('stream', program.streamName).then(() => {
                setFieldTouched('stream', true)
              })

              setFieldError('stream', undefined)
              setFieldValue('trapSite', []).then(() => {
                setFieldTouched('trapSite', false)
              })
              setFieldValue('trapName', []).then(() => {
                setFieldTouched('trapName', false)
              })

              setFieldValue('crew', []).then(() => {
                setFieldTouched('crew', false)
              })
              setFieldValue('dataRecorder', undefined).then(() => {
                setFieldTouched('dataRecorder', false)
              })
            }
          }
        }, [values, selectedProgramId])

        return (
          <ScrollView
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <TouchableWithoutFeedback
              onPress={() => {
                closeOpenDropdowns(setFieldTouched)
              }}
            >
              <View flex={1} bg='#fff'>
                <View
                  flex={1}
                  bg='#fff'
                  px='5%'
                  py='3%'
                  borderColor='themeGrey'
                  borderWidth='15'
                >
                  <VStack space={3}>
                    <FormControl>
                      <HStack space={3} alignItems='center'>
                        <FormControl.Label>
                          <Heading size='md' fontSize={25}>
                            Is this a paper entry from a previous trap visit?
                          </Heading>
                        </FormControl.Label>
                        <Switch
                          shadow='3'
                          offTrackColor='secondary'
                          onTrackColor='primary'
                          size='md'
                          value={isPaperEntry}
                          accessibilityLabel='Is the entry a paper entry?'
                          onToggle={() => setIsPaperEntry(!isPaperEntry)}
                        />
                      </HStack>
                    </FormControl>
                    <Divider />
                    <Heading size='md' fontSize={25}>
                      Which stream are you trapping on?
                    </Heading>
                    <CustomSelect
                      label='Stream'
                      camelName='stream'
                      errors={errors}
                      touched={touched}
                      selectedValue={values.stream || ''}
                      placeholder='Select Stream'
                      onValueChange={(itemValue: string) => {
                        const applyStreamChange = () => {
                          setFieldValue('stream', itemValue).then(() => {
                            setFieldTouched('stream', true)
                          })
                          // setFieldValue('stream', itemValue)
                          // setFieldTouched('stream', true)
                          setFieldError('stream', undefined)

                          if (itemValue !== values.stream) {
                            setFieldValue('trapSite', []).then(() => {
                              setFieldTouched('trapSite', false)
                            })
                            setFieldValue('trapName', []).then(() => {
                              setFieldTouched('trapName', false)
                            })
                          }

                          updateSelectedProgram(itemValue)
                          setFieldValue('crew', []).then(() => {
                            setFieldTouched('crew', false)
                          })
                          setFieldValue('dataRecorder', undefined).then(() => {
                            setFieldTouched('dataRecorder', false)
                          })
                        }

                        // Choosing a stream clears every form slice
                        // (updateSelectedProgram). With a visit in progress,
                        // re-picking the same stream does nothing, and a
                        // different stream needs confirmation and is backed
                        // up first, so a stray tap (e.g. after the app
                        // restarted onto this screen) can't wipe the visit.
                        if (hasTrapVisitInProgress(store.getState())) {
                          if (itemValue === values.stream) return
                          Alert.alert(
                            'Discard trap visit in progress?',
                            'Changing the stream clears everything entered for this trap visit.',
                            [
                              { text: 'Keep visit', style: 'cancel' },
                              {
                                text: 'Change stream',
                                style: 'destructive',
                                onPress: () => {
                                  backupTrapVisitInProgress(
                                    dispatch,
                                    store.getState(),
                                    'Stream changed on Visit Setup'
                                  )
                                  applyStreamChange()
                                },
                              },
                            ]
                          )
                          return
                        }
                        applyStreamChange()
                      }}
                      selectOptions={visitSetupDefaultsState?.programs?.map(
                        (program: any) => ({
                          label: program?.streamName,
                          value: program?.streamName,
                        })
                      )}
                    />
                    {values.stream && (
                      <>
                        <Text fontSize='lg' fontWeight='500' mt={5}>
                          Confirm the following values:
                        </Text>
                        {showProjectDropdown && (
                          <CustomSelect
                            label='Project'
                            camelName='project'
                            errors={{}}
                            touched={{}}
                            selectedValue={selectedProject || ''}
                            placeholder='Select Project'
                            onValueChange={(itemValue: string) => {
                              setSelectedProject(itemValue)
                              setFieldValue('trapSite', []).then(() =>
                                setFieldTouched('trapSite', false)
                              )
                              setFieldValue('trapName', []).then(() =>
                                setFieldTouched('trapName', false)
                              )
                              setShowTrapNameField(false)
                            }}
                            selectOptions={projectsForStream.map(p => ({
                              label: p,
                              value: p,
                            }))}
                          />
                        )}
                        <CustomSelect
                          label='Trap Site'
                          camelName='trapSite'
                          errors={errors}
                          touched={touched}
                          selectedValue={values.trapSite}
                          placeholder='Select Trap Site'
                          onValueChange={(itemValue: string) => {
                            const showTrapName =
                              shouldShowTrapNameField(itemValue)
                            setFieldValue('trapSite', itemValue).then(() => {
                              setFieldTouched('trapSite', true)
                            })

                            if (showTrapName) {
                              setFieldValue('trapName', []).then(() => {
                                setFieldTouched('trapName', true)
                              })
                            } else {
                              setFieldValue('trapName', [itemValue]).then(
                                () => {
                                  setFieldTouched('trapName', true)
                                }
                              )
                            }
                          }}
                          selectOptions={uniqBy(
                            sortBy(
                              visitSetupDefaultsState?.trapLocations
                                ?.filter((obj: any) => {
                                  if (obj.programId !== selectedProgramId)
                                    return false
                                  if (showProjectDropdown && selectedProject) {
                                    return obj.project === selectedProject
                                  }
                                  return true
                                })
                                ?.map((trapLocation: any) => ({
                                  label: trapLocation?.siteName,
                                  value: trapLocation?.siteName,
                                })),
                              'label'
                            ),
                            'label'
                          )}
                        />
                        {showTrapNameField && (
                          <TrapNameDropDown
                            open={trapDropDownOpen}
                            onOpen={onTrapOpen}
                            setOpen={setTrapDropDownOpen}
                            list={trapNameList}
                            setList={setTrapNameList}
                            setFieldValue={setFieldValue}
                            setFieldTouched={setFieldTouched}
                            visitSetupState={visitSetupState}
                            tabSlice={tabSlice}
                          />
                        )}
                        {displayEquipmentType(values)}
                        <CrewDropDown
                          open={crewDropDownOpen}
                          onOpen={onCrewOpen}
                          setOpen={setCrewDropDownOpen}
                          list={crewList}
                          setList={setCrewList}
                          setFieldValue={setFieldValue}
                          setFieldTouched={setFieldTouched}
                          visitSetupState={visitSetupState}
                          stream={values.stream}
                          tabId={tabSlice?.activeTabId}
                          fieldName='crew'
                          label='Crew'
                        />
                        <ConditionalTrapVisitFields
                          touched={touched}
                          errors={errors}
                          values={values}
                          handleChange={handleChange}
                          handleBlur={handleBlur}
                          setFieldTouched={setFieldTouched}
                          dropdownValues={dropdownValues}
                          activePage={activePage}
                          formFields={formFields}
                          setFieldValue={setFieldValue}
                          activeTabId={tabSlice.activeTabId}
                          validationSchema={validationSchema}
                          onOpenCallback={() => {
                            closeOpenDropdowns(setFieldTouched)
                          }}
                        />
                      </>
                    )}
                  </VStack>
                </View>
                {navButtons}
              </View>
            </TouchableWithoutFeedback>
          </ScrollView>
        )
      }}
    </Formik>
  )
}

export default connect(mapStateToProps)(VisitSetup)
