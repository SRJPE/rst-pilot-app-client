import React, { useState } from 'react'
import {
  Box,
  Button,
  Heading,
  HStack,
  ScrollView,
  Text,
  VStack,
} from 'native-base'
import { connect, useDispatch } from 'react-redux'
import { AppDispatch, RootState } from '../redux/store'
import CustomModal from '../components/Shared/CustomModal'
import ConfirmationModalContent from '../components/Shared/ConfirmationModalContent'
import {
  PendingVisitDraftI,
  removeDraftForTab,
} from '../redux/reducers/formSlices/pendingVisitDraftsSlice'
import { createTab, setActiveTab } from '../redux/reducers/formSlices/tabSlice'
import { restoreTabState as restoreVisitSetupTab } from '../redux/reducers/formSlices/visitSetupSlice'
import { restoreTabState as restoreTrapOperationsTab } from '../redux/reducers/formSlices/trapOperationsSlice'
import { restoreTabState as restoreFishProcessingTab } from '../redux/reducers/formSlices/fishProcessingSlice'
import { restoreTabState as restoreTrapPostProcessingTab } from '../redux/reducers/formSlices/trapPostProcessingSlice'
import { restoreTabState as restoreFishInputTab } from '../redux/reducers/formSlices/fishInputSlice'
import {
  checkIfFormIsComplete,
  markStepCompleted,
  updateActiveStep,
} from '../redux/reducers/formSlices/navigationSlice'
import {
  clearSyncError,
  SyncErrorI,
  withdrawTrapVisitSubmission,
} from '../redux/reducers/postSlices/trapVisitFormPostBundler'
import { findFishForDuplicate, normalizeSampleId } from '../utils/utils'

const mapStateToProps = (state: RootState) => {
  return {
    pendingVisitDraftsState: state.pendingVisitDrafts,
    syncErrors: state.trapVisitFormPostBundler.syncErrors ?? {},
  }
}


const PendingTrapVisits = ({
  navigation,
  pendingVisitDraftsState,
  syncErrors,
}: {
  navigation: any
  pendingVisitDraftsState: { [tabId: string]: PendingVisitDraftI }
  syncErrors: Record<string, SyncErrorI>
}) => {
  const dispatch = useDispatch<AppDispatch>()
  const [discardTarget, setDiscardTarget] = useState<PendingVisitDraftI | null>(
    null
  )
  // redux-persist injects a `_persist` metadata key at the top level of this
  // slice's state (since it's a bare { [tabId]: draft } map with no wrapper) -
  // filter it out so it's never mistaken for a real draft.
  const drafts = Object.entries(pendingVisitDraftsState || {})
    .filter(([tabId]) => tabId !== '_persist')
    .map(([, draft]) => draft as PendingVisitDraftI)
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )

  const handleResume = (draft: PendingVisitDraftI) => {
    // Withdraw this visit from the auto-submit queue before restoring it for
    // editing, so a reconnect mid-edit can't send the stale pre-edit payload.
    dispatch(withdrawTrapVisitSubmission(draft.tabId))

    dispatch(
      createTab({
        tabId: draft.tabId,
        tabName: draft.tabName,
        trapSite: draft.trapSite,
      })
    )
    dispatch(setActiveTab(draft.tabId))

    if (draft.visitSetupTab) {
      dispatch(
        restoreVisitSetupTab({
          tabId: draft.tabId,
          tabState: draft.visitSetupTab,
        })
      )
    }
    if (draft.trapOperationsTab) {
      dispatch(
        restoreTrapOperationsTab({
          tabId: draft.tabId,
          tabState: draft.trapOperationsTab,
        })
      )
    }
    if (draft.fishProcessingTab) {
      dispatch(
        restoreFishProcessingTab({
          tabId: draft.tabId,
          tabState: draft.fishProcessingTab,
        })
      )
    }
    if (draft.trapPostProcessingTab) {
      dispatch(
        restoreTrapPostProcessingTab({
          tabId: draft.tabId,
          tabState: draft.trapPostProcessingTab,
        })
      )
    }
    if (draft.fishInputTab) {
      dispatch(
        restoreFishInputTab({
          tabId: draft.tabId,
          tabState: draft.fishInputTab,
        })
      )
    }

    // The visit was already deemed submit-ready once - mark the wizard's
    // first 5 steps complete and land on Incomplete Sections, matching the
    // review-screen state it was in right before it was originally submitted.
    ;[
      'visitSetup',
      'trapOperations',
      'fishProcessing',
      'fishInput',
      'trapPostProcessing',
    ].forEach(propName => {
      dispatch(markStepCompleted({ propName }))
    })
    dispatch(checkIfFormIsComplete())

    // Rejected because of genetics sample IDs: open the fish holding the
    // first one, with every rejected ID on that fish flagged.
    const syncError = syncErrors[draft.tabId]
    const fishStore = draft.fishInputTab?.fishStore
    const duplicate = syncError?.duplicates?.find(
      d => findFishForDuplicate(fishStore, d) !== null
    )
    if (syncError && duplicate) {
      const fishKey = findFishForDuplicate(fishStore, duplicate)!
      const fish = fishStore[fishKey]
      const fishSampleIds = new Set(
        (fish?.geneticSamples ?? []).map((sample: any) =>
          normalizeSampleId(sample?.sampleId)
        )
      )
      const sampleIdErrors: Record<string, string> = {}
      syncError.duplicates!.forEach(d => {
        const id = normalizeSampleId(d.sampleId)
        if (fishSampleIds.has(id)) {
          sampleIdErrors[id] =
            d.reason === 'batch'
              ? `Sample ID ${id} is used more than once in this visit.`
              : `Sample ID ${id} is already used in this program.`
        }
      })
      dispatch(updateActiveStep(4))
      navigation.navigate('Trap Visit Form', {
        screen: 'Add Fish',
        params: {
          editModeData: { id: fishKey, ...fish },
          sampleIdErrors,
        },
      })
      return
    }

    dispatch(updateActiveStep(6))
    navigation.navigate('Trap Visit Form', { screen: 'Incomplete Sections' })
  }

  const handleDiscard = (tabId: string) => {
    dispatch(removeDraftForTab(tabId))
    dispatch(clearSyncError(tabId))
    setDiscardTarget(null)
  }

  return (
    <ScrollView bg='#fff' px='5%' py='3%'>
      <Heading mb='2'>Pending Trap Visits</Heading>
      <Text mb='4' color='gray.600'>
        Trap visits that haven't been uploaded to the database yet - saved
        locally while offline, or a submission that failed. Edit to review, fix,
        and resave it.
      </Text>
      {drafts.length === 0 && (
        <Text color='gray.500'>No pending trap visits.</Text>
      )}
      <VStack space={4}>
        {drafts.map(draft => (
          <Box
            key={draft.tabId}
            borderWidth={1}
            borderColor={syncErrors[draft.tabId] ? 'error' : 'coolGray.200'}
            borderRadius={8}
            p={4}
          >
            <HStack justifyContent='space-between' alignItems='center'>
              <VStack>
                <Text bold fontSize='lg'>
                  {draft.tabName || draft.trapSite}
                </Text>
                <Text color='gray.600'>{draft.trapSite}</Text>
                <Text color='gray.500' fontSize='sm'>
                  {draft.timestamp
                    ? new Date(draft.timestamp).toLocaleString()
                    : ''}
                </Text>
                {syncErrors[draft.tabId] && (
                  <VStack mt='2' maxW='560px'>
                    <Text color='error' bold>
                      Upload failed
                    </Text>
                    <Text color='error'>{syncErrors[draft.tabId].message}</Text>
                    {syncErrors[draft.tabId].duplicates?.length ? (
                      <Text color='gray.600' fontSize='sm'>
                        Tap Fix to open the fish and change the sample ID.
                      </Text>
                    ) : null}
                  </VStack>
                )}
              </VStack>
              <HStack space={3}>
                <Button bg='primary' onPress={() => handleResume(draft)}>
                  <Text color='white'>
                    {syncErrors[draft.tabId] ? 'Fix' : 'Edit'}
                  </Text>
                </Button>
                <Button bg='error' onPress={() => setDiscardTarget(draft)}>
                  <Text color='white'>Discard</Text>
                </Button>
              </HStack>
            </HStack>
          </Box>
        ))}
      </VStack>
      {discardTarget && (
        <CustomModal
          isOpen={!!discardTarget}
          closeModal={() => setDiscardTarget(null)}
          height={200}
          width={525}
          style={{ borderRadius: 5 }}
        >
          <ConfirmationModalContent
            modalHeader='Discard Pending Trap Visit?'
            modalText={`This will permanently delete the locally saved data for ${
              discardTarget.tabName || discardTarget.trapSite
            }. This cannot be undone.`}
            confirmButtonLabel='Discard'
            handlePressCancel={() => setDiscardTarget(null)}
            handlePressConfirm={() => handleDiscard(discardTarget.tabId)}
          />
        </CustomModal>
      )}
    </ScrollView>
  )
}

export default connect(mapStateToProps)(PendingTrapVisits)
