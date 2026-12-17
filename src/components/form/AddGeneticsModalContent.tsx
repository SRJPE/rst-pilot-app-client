import { Formik } from 'formik'
import {
  Button,
  FormControl,
  HStack,
  Radio,
  ScrollView,
  Text,
  VStack,
} from 'native-base'
import { Alert, Linking } from 'react-native'
import { connect, useDispatch, useSelector } from 'react-redux'
import { showSlideAlert } from '../../redux/reducers/slideAlertSlice'
import { AppDispatch, RootState } from '../../redux/store'
import {
  addGeneticsSampleSchema,
  generateDynamicGeneticsSchema,
} from '../../utils/helpers/yupValidations'
import CustomModalHeader from '../Shared/CustomModalHeader'
import CustomSelect from '../Shared/CustomSelect'
import FormInputComponent from '../Shared/FormInputComponent'
import {
  formatGeneticsSampleId,
  collectKnownSampleIds,
  getDBCode,
  normalizeSampleId,
} from '../../utils/utils'
import { useEffect, useMemo, useState } from 'react'
import ConditionalGeneticsFields from './ConditionalGeneticsFields'

const AddGeneticsModalContent = ({
  handleGeneticSampleFormSubmit,
  closeModal,
  crewMembers,
  knownSampleIds,
  species,
  reorderedTaxon,
  trapOperationsState,
  selectedProgramObj,
  dropdownValues,
  activeTabId,
  currentFishGeneticSamples = [],
  sampleToEdit,
  serverSampleIdError,
}: {
  handleGeneticSampleFormSubmit: any
  closeModal: any
  crewMembers: Array<any>
  // IDs already used in this program elsewhere (see collectKnownSampleIds).
  knownSampleIds: string[]
  species: any
  reorderedTaxon: any
  trapOperationsState: any
  selectedProgramObj: any
  dropdownValues: any
  activeTabId: string
  // The other samples on the fish being entered (not the one being edited).
  // They live in AddFish's local state until the fish is saved.
  currentFishGeneticSamples?: any[]
  // Set when editing an existing sample instead of adding one.
  sampleToEdit?: any
  // The server's rejection for this sample's ID, shown until it's changed.
  serverSampleIdError?: string
  // Read by mapStateToProps: the fishStore key of the fish being edited.
  excludeFishKey?: string | number
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const connectivityState = useSelector((state: any) => state.connectivity)
  const dropdownsState = useSelector((state: RootState) => state.dropdowns)
  const isEditing = Boolean(sampleToEdit)
  const [initialFormValues, setInitialFormValues] = useState<any>(() =>
    sampleToEdit
      ? {
          ...sampleToEdit,
          sampleId: sampleToEdit.sampleId ?? '',
          mucusSwab: Boolean(sampleToEdit.mucusSwab),
          finClip: Boolean(sampleToEdit.finClip),
          crewMember: sampleToEdit.crewMember ?? '',
          comments: sampleToEdit.comments ?? '',
          // Stored as dropdown ids; the form works with codes.
          condition: getDBCode(sampleToEdit.condition, 'condition', dropdownsState),
          take: getDBCode(sampleToEdit.take, 'take', dropdownsState),
        }
      : {
          sampleId: '',
          mucusSwab: false,
          finClip: false,
          crewMember: '',
          comments: '',
        }
  )

  const [sectionFormFields, setSectionFormFields] = useState<any[]>([])
  const [validationSchema, setValidationSchema] = useState<any>(null)

  useEffect(() => {
    if (selectedProgramObj) {
      if (selectedProgramObj?.programFormFields?.length) {
        const geneticsFields = selectedProgramObj?.programFormFields.filter(
          (formField: any) => {
            return formField?.formSection === 'Genetics'
          }
        )
        setSectionFormFields(geneticsFields)
        const dynamicGeneticsSchema =
          generateDynamicGeneticsSchema(geneticsFields)
        setValidationSchema(dynamicGeneticsSchema)
      } else {
        setSectionFormFields([])
        setValidationSchema(addGeneticsSampleSchema)
      }
    }
  }, [selectedProgramObj?.programFormFields])

  // Everything this sample's ID must not repeat: the program's other samples
  // plus the other samples on this fish.
  const usedSampleIds = useMemo(() => {
    const ids = new Set(knownSampleIds)
    currentFishGeneticSamples.forEach((sample: any) => {
      const id = normalizeSampleId(sample?.sampleId)
      if (id) ids.add(id)
    })
    return ids
  }, [knownSampleIds, currentFishGeneticSamples])

  useEffect(() => {
    // Editing keeps the sample's own ID; only new samples get a suggestion.
    if (isEditing || !species.value) return
    const defaultSampleIDNumber = formatGeneticsSampleId({
      programName: selectedProgramObj?.programName ?? '',
      geneticSamplesArray: [...usedSampleIds].map(sampleId => ({ sampleId })),
      species: species.value,
      taxonArray: reorderedTaxon,
      trapOperationsState,
      activeTabId,
    })
    if (defaultSampleIDNumber) {
      // Functional update + equality guard: with enableReinitialize on the
      // Formik below, a new object on every store update would reset the
      // form (and remount any open dropdown).
      setInitialFormValues((prev: any) =>
        prev.sampleId === defaultSampleIDNumber
          ? prev
          : { ...prev, sampleId: defaultSampleIDNumber }
      )
    }
    // usedSampleIds is rebuilt on store updates; key on its contents.
  }, [[...usedSampleIds].sort().join('|'), species.value])

  const validateSampleId = (values: any) => {
    const sampleId = normalizeSampleId(values.sampleId)
    if (sampleId && usedSampleIds.has(sampleId)) {
      return {
        sampleId: `Sample ID ${sampleId} is already used in this program. Each genetics sample needs its own ID.`,
      }
    }
    if (
      serverSampleIdError &&
      sampleId === normalizeSampleId(sampleToEdit?.sampleId)
    ) {
      return { sampleId: serverSampleIdError }
    }
    return {}
  }

  const handleFormSubmit = (values: any) => {
    handleGeneticSampleFormSubmit({
      ...values,
      sampleId: normalizeSampleId(values.sampleId),
    })
    showSlideAlert(dispatch, 'Genetic sample')
  }

  const OpenURLButton = () => {
    if (connectivityState.isConnected === true) {
      Linking.openURL('https://gvl.ucdavis.edu/protocols')
    } else {
      Alert.alert(`No Network Connection`)
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps='handled'>
      <Formik
        validationSchema={validationSchema}
        validate={validateSampleId}
        initialValues={initialFormValues}
        // When fixing a rejected sample, show its error straight away.
        initialTouched={serverSampleIdError ? { sampleId: true } : undefined}
        validateOnMount={Boolean(serverSampleIdError)}
        enableReinitialize={true}
        onSubmit={values => {
          handleFormSubmit(values)
          closeModal()
        }}
      >
        {({
          handleChange,
          handleBlur,
          handleSubmit,
          setFieldValue,
          setFieldTouched,
          touched,
          errors,
          values,
        }) => (
          <>
            <CustomModalHeader
              headerText={
                isEditing ? 'Edit genetic sample' : 'Collect a genetic sample'
              }
              showHeaderButton={false}
              closeModal={closeModal}
            />
            <>
              <VStack paddingX='10' paddingTop='3' paddingBottom='10'>
                <HStack justifyContent='space-between' marginBottom='5'>
                  <Button
                    bg='primary'
                    flex={1}
                    marginRight={5}
                    height='50px'
                    fontSize='16'
                    shadow='3'
                    isDisabled={true}
                  >
                    <Text fontSize='xl' color='white'>
                      View Genetic Sampling Protocols
                    </Text>
                  </Button>
                  <Button
                    bg='secondary'
                    flex={1}
                    marginLeft={5}
                    height='50px'
                    fontSize='16'
                    shadow='3'
                    isDisabled={connectivityState.isConnected !== true}
                    onPress={() => {
                      OpenURLButton()
                    }}
                  >
                    <Text fontSize='xl' color='primary'>
                      Watch Video
                    </Text>
                  </Button>
                </HStack>

                <HStack>
                  <VStack space={4} w='100%' paddingRight='5'>
                    <FormInputComponent
                      camelName='sampleId'
                      value={values.sampleId}
                      touched={touched}
                      errors={errors}
                      placeholder='00000000'
                      label='Sample ID Number'
                      onChangeText={handleChange('sampleId')}
                      onBlur={handleBlur('sampleId')}
                    />

                    <ConditionalGeneticsFields
                      touched={touched}
                      errors={errors}
                      values={values}
                      handleChange={handleChange}
                      handleBlur={handleBlur}
                      setFieldTouched={setFieldTouched}
                      dropdownValues={dropdownValues}
                      activePage={'Genetics'}
                      formFields={sectionFormFields}
                      setFieldValue={setFieldValue}
                      activeTabId={activeTabId}
                      validationSchema={validationSchema ?? addGeneticsSampleSchema}
                    />

                    <FormControl>
                      <FormControl.Label>
                        <Text color='black' fontSize='md'>
                          Confirm Mucus Swab Collected
                        </Text>
                      </FormControl.Label>
                      <Radio.Group
                        name='mucusSwab'
                        accessibilityLabel='Mucus Swab Collected'
                        value={`${values.mucusSwab}`}
                        onChange={(value: any) => {
                          if (value === 'true') {
                            setFieldValue('mucusSwab', true)
                          } else {
                            setFieldValue('mucusSwab', false)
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

                    <FormControl>
                      <FormControl.Label>
                        <Text color='black' fontSize='md'>
                          Fin Clip Collected
                        </Text>
                      </FormControl.Label>
                      <Radio.Group
                        name='finClip'
                        accessibilityLabel='Fin Clip Collected'
                        value={`${values.finClip}`}
                        onChange={(value: any) => {
                          if (value === 'true') {
                            setFieldValue('finClip', true)
                          } else {
                            setFieldValue('finClip', false)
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

                    <CustomSelect
                      label='Crew Member'
                      camelName='crewMember'
                      touched={touched}
                      errors={errors}
                      selectedValue={values.crewMember}
                      placeholder={'Select Crew Member'}
                      // onValueChange={handleChange('crewMember')}
                      onValueChange={(itemValue: string) => {
                        setFieldValue('crewMember', itemValue)
                        // No validation here: setFieldValue validates with the new value; validating
                        // on touch too would use the old (empty) one and flash a 'required' error.
                        setFieldTouched('crewMember', true, false)
                      }}
                      // setFieldTouched={() => setFieldTouched('crewMember')}
                      selectOptions={
                        crewMembers.length
                          ? crewMembers.map((item: any) => ({
                              label: item,
                              value: item,
                            }))
                          : [
                              {
                                label: 'No crew members found',
                                value: 'null',
                              },
                            ]
                      }
                    />
                  </VStack>

                  {/* <View w='1/2' h='full' paddingLeft='5'>
                    <Box w='full' borderWidth='2' borderColor='grey'>
                      <VStack alignItems='center'>
                        <Text fontSize='xl' marginBottom='2'>
                          Sampling Bin Progress:
                        </Text>
                        <Divider marginBottom='10' />
                      </VStack>
                    </Box>
                  </View> */}
                </HStack>
                <FormInputComponent
                  camelName='comments'
                  value={values.comments}
                  touched={touched}
                  errors={errors}
                  placeholder='Write a comment'
                  label='Comments (optional)'
                  multiline={true}
                  onChangeText={handleChange('comments')}
                  onBlur={handleBlur('comments')}
                />
                <Button
                  bg='primary'
                  mx='2'
                  px='10'
                  shadow='3'
                  isDisabled={
                    (!isEditing &&
                      touched &&
                      Object.keys(touched).length === 0) ||
                    (errors && Object.keys(errors).length > 0)
                  }
                  // Closes from onSubmit, so a failed validation keeps the
                  // modal open with the error showing.
                  onPress={() => handleSubmit()}
                >
                  <Text fontSize='xl' color='white'>
                    Save
                  </Text>
                </Button>
              </VStack>
            </>
          </>
        )}
      </Formik>
    </ScrollView>
  )
}
const mapStateToProps = (
  state: RootState,
  ownProps: { excludeFishKey?: string | number }
) => {
  const activeTabId = state.tabSlice.activeTabId || 'placeholderId'
  const programId = state.visitSetup?.[activeTabId]?.values?.programId

  return {
    crewMembers: state.visitSetup?.[activeTabId]?.values.crew,
    knownSampleIds: [
      ...collectKnownSampleIds(state, programId, {
        activeTabId,
        excludeFishKey: ownProps.excludeFishKey,
      }),
    ],
    visitSetupState: state.visitSetup?.[activeTabId]?.values,
    trapOperationsState: state.trapOperations,
  }
}

export default connect(mapStateToProps)(AddGeneticsModalContent)
