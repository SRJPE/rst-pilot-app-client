import { combineReducers } from 'redux'
import { persistReducer } from 'redux-persist'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import dropdownsSlice from './dropdownsSlice'
import navigationSlice from './formSlices/navigationSlice'
import visitSetupSlice from './formSlices/visitSetupSlice'
import trapOperationsSlice from './formSlices/trapOperationsSlice'
import fishProcessingSlice from './formSlices/fishProcessingSlice'
import fishInputSlice from './formSlices/fishInputSlice'
import trapPostProcessingSlice from './formSlices/trapPostProcessingSlice'
import markRecaptureNavigationSlice from './markRecaptureSlices/markRecaptureNavigationSlice'
import addMarksOrTagsSlice from './formSlices/addMarksOrTagsSlice'
import addGeneticSamplesSlice from './formSlices/addGeneticSamplesSlice'
import visitSetupDefaultsSlice from './visitSetupDefaults'
import trapVisitFormPostBundler from './postSlices/trapVisitFormPostBundler'
import markRecapturePostBundler from './postSlices/markRecapturePostBundler'
import connectivitySlice from './connectivitySlice'
import slideAlertSlice from './slideAlertSlice'
import paperEntrySlice from './formSlices/paperEntrySlice'
import releaseTrialSlice from './markRecaptureSlices/releaseTrialSlice'
import releaseTrialDataEntrySlice from './markRecaptureSlices/releaseTrialDataEntrySlice'
import addAnotherMarkSlice from './addAnotherMarkSlice'
import tabSlice from './formSlices/tabSlice'
import batchCountSlice from './formSlices/batchCountSlice'
import pendingVisitDraftsSlice from './formSlices/pendingVisitDraftsSlice'
import addFishDraftSlice from './formSlices/addFishDraftSlice'
import fishHoldingSlice from './markRecaptureSlices/fishHoldingSlice'
import userCredentialsSlice from './userCredentialsSlice'
import trappingSitesSlice from './createNewProgramSlices/trappingSitesSlice'
import crewMembersSlice from './createNewProgramSlices/crewMembersSlice'
import createNewProgramHomeSlice from './createNewProgramSlices/createNewProgramHomeSlice'
import trappingProtocolsSlice from './createNewProgramSlices/trappingProtocolsSlice'
import efficiencyTrialProtocolsSlice from './createNewProgramSlices/efficiencyTrialProtocolsSlice'
import permitInformationSlice from './createNewProgramSlices/permitInformationSlice'
import multipleTrapsSlice from './createNewProgramSlices/multipleTrapsSlice'
import monitoringProgramPostBundler from './postSlices/monitoringProgramPostBundler'
import markRecaptureCacheSlice from './markRecaptureSlices/markRecaptureCache'
import userAuthSlice from './userAuthSlice'
import personnelSlice from './personnelSlice'
import formDraftsSlice from './formSlices/formDraftsSlice'
import recoveryBackupSlice, { withRecoveryRestore } from './recoveryBackupSlice'

// Every persisted slice goes through this. `timeout: 0` turns off
// redux-persist's rehydrate timer. With the default 5000 ms, a key that
// took longer than 5 s to read on a slow cold start was rehydrated as
// *initial state*, and the next write overwrote the stored data, so an
// in-progress trap visit could be wiped. Do not change existing key strings:
// that would orphan data already on devices.
const makePersistConfig = (key: string) => ({
  key,
  version: 1,
  storage: AsyncStorage,
  timeout: 0,
})

const dropdownsPersistConfig = makePersistConfig('dropdowns')

const visitSetupDefaultsPersistConfig = makePersistConfig('visitSetupDefaults')
const markRecaptureCachePersistConfig = makePersistConfig(
  'markRecaptureCachePersistConfig'
)

const trapVisitPostPersistConfig = makePersistConfig(
  'trapVisitPostPersistConfig'
)
// SHOULD POSSIBLY USE SECURE STORE INSTEAD OF ASYNC STORAGE
//import SecureStore from 'expo-secure-store'

export interface Options {
  replaceCharacter?: string
  replacer: (key: string, replaceCharacter: string) => string
  authenticationPrompt?: string
  keychainAccessible?: any
  keychainService?: string
  requireAuthentication?: boolean
}

// function createSecureStorage(options = {} as Options) {
//   const replaceCharacter = options.replaceCharacter || '_'
//   const replacer = options.replacer || defaultReplacer

//   console.log('SecureStore', SecureStore)

//   return {
//     getItem: (key: string) => SecureStore.getItemAsync(key, options),
//     setItem: (key: string, value: any) =>
//       SecureStore.setItemAsync(key, value, options),
//     removeItem: (key: string) => SecureStore.deleteItemAsync(key, options),
//   }
//   return {
//     getItem: (key: string) =>
//       SecureStore.getItemAsync(replacer(key, replaceCharacter)),
//     setItem: (key: string, value: any) =>
//       SecureStore.setItemAsync(replacer(key, replaceCharacter), value),
//     removeItem: (key: string) =>
//       SecureStore.deleteItemAsync(replacer(key, replaceCharacter)),
//   }
// }
// function defaultReplacer(key: string, replaceCharacter: string) {
//   return key.replace(/[^a-z0-9.\-_]/gi, replaceCharacter)
// }

// const userCredentialsPersistConfig = {
//   key: 'userCredentialsPersistConfig',
//   version: 1,
//   storage: createSecureStorage(),
// }

const userCredentialsPersistConfig = makePersistConfig(
  'userCredentialsPersistConfig'
)

const markRecaptureFormPostPersistConfig = makePersistConfig(
  'markRecaptureFormPostPersistConfig'
)
const monitoringProgramPostPersistConfig = makePersistConfig(
  'monitoringProgramPostPersistConfig'
)

const trapVisitTabSlicePersistConfig = makePersistConfig(
  'trapVisitTabSlicePersistConfig'
)

const trapVisitSetupPersistConfig = makePersistConfig(
  'trapVisitSetupPersistConfig'
)

const trapVisitTrapOperationsPersistConfig = makePersistConfig(
  'trapVisitTrapOperationsPersistConfig'
)

const trapVisitFishProcessingPersistConfig = makePersistConfig(
  'trapVisitFishProcessingPersistConfig'
)

const trapVisitFishInputPersistConfig = makePersistConfig(
  'trapVisitFishInputPersistConfig'
)

const trapVisitBatchCountPersistConfig = makePersistConfig(
  'trapVisitBatchCountPersistConfig'
)

const trapVisitPostProcessingPersistConfig = makePersistConfig(
  'trapVisitPostProcessingPersistConfig'
)

const pendingVisitDraftsPersistConfig = makePersistConfig(
  'pendingVisitDraftsPersistConfig'
)

const fishHoldingPersistConfig = makePersistConfig('fishHoldingPersistConfig')

const addFishDraftPersistConfig = makePersistConfig('addFishDraftPersistConfig')

const releaseTrialPersistConfig = makePersistConfig('releaseTrialPersistConfig')

const releaseTrialDataEntryPersistConfig = makePersistConfig(
  'releaseTrialDataEntryPersistConfig'
)

// Wizard position and the per-fish marks/genetics/paper-entry state used to
// live only in memory, so a restart sent the user back to Visit Setup
// with those pieces gone. Persisted so a visit resumes where it left off.
const trapVisitNavigationPersistConfig = {
  ...makePersistConfig('trapVisitNavigationPersistConfig'),
  // Restore the user's progress (activeStep, flags, each step's `completed`)
  // but keep the step definitions from code, so a later change to formSteps
  // isn't hidden by a stale copy saved on the device.
  stateReconciler: (
    inboundState: any,
    _originalState: any,
    reducedState: any
  ) => {
    if (!inboundState || typeof inboundState !== 'object') return reducedState
    const steps = { ...reducedState.steps }
    Object.keys(steps).forEach(key => {
      const savedStep = inboundState.steps?.[key]
      if (savedStep && 'completed' in savedStep) {
        steps[key] = { ...steps[key], completed: savedStep.completed }
      }
    })
    return { ...reducedState, ...inboundState, steps }
  },
}
const addMarksOrTagsPersistConfig = makePersistConfig(
  'addMarksOrTagsPersistConfig'
)
const addGeneticSamplesPersistConfig = makePersistConfig(
  'addGeneticSamplesPersistConfig'
)
const paperEntryPersistConfig = makePersistConfig('paperEntryPersistConfig')
const formDraftsPersistConfig = makePersistConfig('formDraftsPersistConfig')
const recoveryBackupPersistConfig = makePersistConfig(
  'recoveryBackupPersistConfig'
)

// The slices wrapped in withRecoveryRestore below make up a trap visit in
// progress. They can be restored from a backup (see utils/recoveryBackup.ts,
// RECOVERABLE_SLICE_KEYS).

export default combineReducers({
  dropdowns: persistReducer(dropdownsPersistConfig, dropdownsSlice),
  visitSetupDefaults: persistReducer(
    visitSetupDefaultsPersistConfig,
    visitSetupDefaultsSlice
  ),
  slideAlert: slideAlertSlice,
  navigation: persistReducer(
    trapVisitNavigationPersistConfig,
    withRecoveryRestore('navigation', navigationSlice)
  ),
  visitSetup: persistReducer(
    trapVisitSetupPersistConfig,
    withRecoveryRestore('visitSetup', visitSetupSlice)
  ),
  trapOperations: persistReducer(
    trapVisitTrapOperationsPersistConfig,
    withRecoveryRestore('trapOperations', trapOperationsSlice)
  ),
  fishProcessing: persistReducer(
    trapVisitFishProcessingPersistConfig,
    withRecoveryRestore('fishProcessing', fishProcessingSlice)
  ),
  fishInput: persistReducer(
    trapVisitFishInputPersistConfig,
    withRecoveryRestore('fishInput', fishInputSlice)
  ),
  addFishDraft: persistReducer(
    addFishDraftPersistConfig,
    withRecoveryRestore('addFishDraft', addFishDraftSlice)
  ),
  addMarksOrTags: persistReducer(
    addMarksOrTagsPersistConfig,
    withRecoveryRestore('addMarksOrTags', addMarksOrTagsSlice)
  ),
  addGeneticSamples: persistReducer(
    addGeneticSamplesPersistConfig,
    withRecoveryRestore('addGeneticSamples', addGeneticSamplesSlice)
  ),
  trapPostProcessing: persistReducer(
    trapVisitPostProcessingPersistConfig,
    withRecoveryRestore('trapPostProcessing', trapPostProcessingSlice)
  ),
  markRecaptureNavigation: markRecaptureNavigationSlice,
  markRecaptureCache: persistReducer(
    markRecaptureCachePersistConfig,
    markRecaptureCacheSlice
  ),
  trapVisitFormPostBundler: persistReducer(
    trapVisitPostPersistConfig,
    trapVisitFormPostBundler
  ),
  markRecaptureFormPostBundler: persistReducer(
    markRecaptureFormPostPersistConfig,
    markRecapturePostBundler
  ),
  monitoringProgramPostBundler: persistReducer(
    monitoringProgramPostPersistConfig,
    monitoringProgramPostBundler
  ),
  connectivity: connectivitySlice,
  paperEntry: persistReducer(
    paperEntryPersistConfig,
    withRecoveryRestore('paperEntry', paperEntrySlice)
  ),
  fishHolding: persistReducer(fishHoldingPersistConfig, fishHoldingSlice),
  releaseTrial: persistReducer(releaseTrialPersistConfig, releaseTrialSlice),
  releaseTrialDataEntry: persistReducer(
    releaseTrialDataEntryPersistConfig,
    releaseTrialDataEntrySlice
  ),
  addAnotherMark: addAnotherMarkSlice,
  userCredentials: persistReducer(
    userCredentialsPersistConfig,
    userCredentialsSlice
  ),
  trappingSites: trappingSitesSlice,
  crewMembers: crewMembersSlice,
  tabSlice: persistReducer(
    trapVisitTabSlicePersistConfig,
    withRecoveryRestore('tabSlice', tabSlice)
  ),
  batchCount: persistReducer(
    trapVisitBatchCountPersistConfig,
    withRecoveryRestore('batchCount', batchCountSlice)
  ),
  pendingVisitDrafts: persistReducer(
    pendingVisitDraftsPersistConfig,
    pendingVisitDraftsSlice
  ),
  createNewProgramHome: createNewProgramHomeSlice,
  trappingProtocols: trappingProtocolsSlice,
  efficiencyTrialProtocols: efficiencyTrialProtocolsSlice,
  permitInformation: permitInformationSlice,
  multipleTraps: multipleTrapsSlice,
  userAuth: userAuthSlice,
  personnel: personnelSlice,
  recoveryBackup: persistReducer(
    recoveryBackupPersistConfig,
    recoveryBackupSlice
  ),
  formDrafts: persistReducer(
    formDraftsPersistConfig,
    withRecoveryRestore('formDrafts', formDraftsSlice)
  ),
})
