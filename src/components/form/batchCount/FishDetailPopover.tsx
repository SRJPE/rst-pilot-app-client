import React from 'react'
import { Box, Button, Divider, HStack, VStack, Text, Modal } from 'native-base'
import { startCase } from 'lodash'

export interface FishCellData {
  forkLength: number | null
  dead: boolean
  existingMark: boolean
  fishConditions: string[]
  lifeStage: string | null
  runDefinition?: string | null
  run?: string | null
  species: string
  eggs?: boolean
  milting?: boolean
  taxonCode: string | null
  uid: string | null
  adiposeClipped?: boolean
  weight?: number | null
  willBeUsedInRecapture?: boolean
}

const LABELS = [
  'Species',
  'Fork Length',
  'Dead',
  'Existing Mark',
  'Fish Conditions',
  'Adipose Clipped',
  'Eggs',
  'Milting',
]

/**
 * Details of one fish cell, shown in a single modal per species grid. One
 * modal per grid (not one Popover per cell) keeps each tap on the fork length
 * buttons cheap: a native-base Popover per filled cell was the main cost of
 * re-rendering the grid as fish were added.
 */
export const FishDetailModal = ({
  cellData,
  onClose,
  onRemove,
}: {
  cellData: FishCellData | null
  onClose: () => void
  onRemove?: () => void
}) => {
  if (!cellData) return null

  const {
    forkLength,
    dead,
    existingMark,
    fishConditions,
    lifeStage,
    runDefinition,
    run,
    species,
    adiposeClipped,
    eggs,
    milting,
  } = cellData

  const runValue = runDefinition || run || ''

  const formattedSpecies =
    species === 'Chinook salmon'
      ? `${species}${lifeStage ? ` - ${startCase(lifeStage)}` : ''} (${runValue ?? ''})`
      : species || 'N/A'

  const values = [
    formattedSpecies,
    forkLength ?? 'N/A',
    dead ? 'Yes' : 'No',
    existingMark ? 'Yes' : 'No',
    fishConditions?.length > 0 ? fishConditions.join(', ') : 'None',
    adiposeClipped ? 'Yes' : 'No',
    eggs ? 'Yes' : 'No',
    milting ? 'Yes' : 'No',
  ]

  return (
    <Modal isOpen onClose={onClose}>
      <Box
        accessibilityLabel='Fish Detail'
        width={600}
        backgroundColor='white'
        borderWidth={1}
        padding={5}
        borderRadius={20}
      >
        <HStack justifyContent='space-between' alignItems='center'>
          <Text fontSize={20} pt={4} bold>
            Fish Input Details
          </Text>
          <Button variant='ghost' onPress={onClose}>
            <Text fontSize={18}>Close</Text>
          </Button>
        </HStack>

        <Divider my={2} />

        <HStack space={5}>
          <VStack flex={1}>
            {LABELS.map(label => (
              <Text key={label} bold fontSize={18} mb={2}>
                {label}:
              </Text>
            ))}
          </VStack>

          <VStack flex={2}>
            {values.map((value, i) => (
              <Text key={LABELS[i]} fontSize={18} mb={2}>
                {value}
              </Text>
            ))}
          </VStack>
        </HStack>

        {onRemove ? (
          <Button mt={5} colorScheme='danger' onPress={onRemove} maxW={200}>
            <Text fontSize={18} color='white'>
              Remove Fish
            </Text>
          </Button>
        ) : (
          <Text bold fontSize={16} mt={5} color='gray.500'>
            Note: Fish was entered in previous batch. Entry can be
            edited/removed from fish input screen
          </Text>
        )}
      </Box>
    </Modal>
  )
}
