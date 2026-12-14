import { Box, Center, HStack, Text } from 'native-base'
import React, { memo, useCallback, useMemo, useState } from 'react'
import {
  StyleSheet,
  Text as RNText,
  TouchableOpacity,
  View,
} from 'react-native'
import { useDispatch } from 'react-redux'
import {
  FishCellData,
  FishDetailModal,
} from '@/src/components/form/batchCount/FishDetailPopover'
import { removeForkLengthByUID } from '@/src/redux/reducers/formSlices/batchCountSlice'

const COLUMNS = 10
const EMPTY_FISH: any[] = []

// Plain RN views (not native-base) on purpose: there's one cell per fish plus
// empty slots, and native-base resolves styles on every render, which made each
// fork length tap slower as the grid filled up.
// Static style objects only: babel compiles JSX through NativeWind, which drops
// function styles like Pressable's style={({ pressed }) => ...}. A cell then
// loses its width and border and stretches across the row.
const FishCell = memo(
  ({
    cellData,
    onPress,
  }: {
    cellData: FishCellData
    onPress: (cellData: FishCellData) => void
  }) => (
    <View style={styles.cell}>
      <TouchableOpacity
        style={styles.filledCell}
        activeOpacity={0.5}
        onPress={() => onPress(cellData)}
      >
        <View style={cellData.dead ? styles.deadCellInner : styles.cellInner}>
          <RNText style={styles.cellText}>{cellData.forkLength || ''}</RNText>
          {cellData.eggs && <RNText style={styles.flagText}>E</RNText>}
          {cellData.milting && <RNText style={styles.flagText}>M</RNText>}
        </View>
      </TouchableOpacity>
    </View>
  )
)

const EmptyCell = memo(() => <View style={styles.cell} />)

type Props = {
  species: string
  fish: any[]
  protocolSlots: number
  measuredCount: number
  plusCount: number
  activeRuns: string[]
}

const MultiSpeciesChartTab = ({
  species,
  fish = EMPTY_FISH,
  protocolSlots,
  measuredCount,
  plusCount,
  activeRuns,
}: Props) => {
  const dispatch = useDispatch()
  const [selectedCell, setSelectedCell] = useState<FishCellData | null>(null)

  const rows = useMemo(() => {
    const isChinook = species.toLowerCase().includes('chinook')
    const individualFish = fish.filter((item: any) => !item.plusCount)
    const filledRows = Math.ceil(individualFish.length / COLUMNS) || 1
    const slotCount = Math.max(protocolSlots, filledRows * COLUMNS)

    const fishCellData = isChinook
      ? individualFish.filter(
          (item: any) =>
            activeRuns.includes(item.runDefinition) ||
            activeRuns.includes(item.run)
        )
      : individualFish

    const result: Array<Array<FishCellData | null>> = []
    for (let i = 0; i < slotCount; i += COLUMNS) {
      const row: Array<FishCellData | null> = []
      for (let j = i; j < i + COLUMNS; j++) {
        const cell = fishCellData[j]
        row.push(cell?.forkLength ? cell : null)
      }
      result.push(row)
    }
    return result
  }, [fish, species, protocolSlots, activeRuns])

  const closeDetail = useCallback(() => setSelectedCell(null), [])

  const removeSelected = useCallback(() => {
    if (selectedCell?.uid) {
      dispatch(removeForkLengthByUID(selectedCell.uid))
    }
    setSelectedCell(null)
  }, [dispatch, selectedCell])

  return (
    // A plain column with no flex growth: it sizes to its rows. (It used to be
    // flex={1} + flexWrap inside a fixed-height TabView; without that height the
    // wrapped footer line stretched to fill extra space.)
    <Box my='4' borderWidth={1} borderRadius={15} overflow='hidden'>
      <View style={styles.row}>
        {Array.from({ length: COLUMNS }).map((_, i) => {
          return (
            <Box
              key={i}
              width={'10%'}
              flex={1}
              h={41}
              borderWidth={1}
              background='gray.200'
              style={{
                borderTopLeftRadius: i === 0 ? 15 : 0,
                borderTopRightRadius: i === COLUMNS - 1 ? 15 : 0,
              }}
            >
              <Center h={'full'} w={'full'}>
                <Text fontSize={18} bold>
                  {i + 1}
                </Text>
              </Center>
            </Box>
          )
        })}
      </View>

      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          {row.map((cell, colIdx) =>
            cell ? (
              <FishCell
                key={cell.uid ?? `${rowIdx}-${colIdx}`}
                cellData={cell}
                onPress={setSelectedCell}
              />
            ) : (
              <EmptyCell key={`empty-${rowIdx}-${colIdx}`} />
            )
          )}
        </View>
      ))}

      {/* minHeight in raw px: NativeBase reads minH={56} as a theme token (14rem,
          about 224px). The old fixed-height TabView used to clip that. */}
      <HStack
        w='full'
        style={{ minHeight: 56 }}
        alignItems='center'
        background='gray.200'
      >
        <Text fontSize={18} p={3} display='flex'>
          <Text bold>Species:</Text>
          <Text> </Text>
          <Text>{species}</Text>
        </Text>
        <Text fontSize={18} p={3} display='flex'>
          <Text bold>Measured Count:</Text>
          <Text> </Text>
          <Text>{String(measuredCount)}</Text>
        </Text>
        <Text fontSize={18} p={3} display='flex'>
          <Text bold>Plus Count:</Text>
          <Text> </Text>
          <Text>{String(plusCount)}</Text>
        </Text>
      </HStack>

      <FishDetailModal
        cellData={selectedCell}
        onClose={closeDetail}
        onRemove={selectedCell?.uid ? removeSelected : undefined}
      />
    </Box>
  )
}

const styles = StyleSheet.create({
  row: {
    width: '100%',
    flexDirection: 'row',
  },
  cell: {
    width: '10%',
    height: 50,
    borderWidth: 1,
    borderColor: '#000',
    backgroundColor: '#fff',
  },
  filledCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '90%',
    height: 40,
  },
  deadCellInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '90%',
    height: 40,
    borderWidth: 2,
    borderRadius: 20,
    borderColor: '#000',
  },
  cellText: {
    fontSize: 18,
    color: '#000',
  },
  flagText: {
    fontSize: 12,
    color: '#000',
    alignSelf: 'flex-start',
    marginLeft: 4,
    marginTop: 4,
  },
})

export default memo(MultiSpeciesChartTab)
