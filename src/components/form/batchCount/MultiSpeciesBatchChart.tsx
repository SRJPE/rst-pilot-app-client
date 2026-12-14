import { RootState } from '@/src/redux/store'

import {
  Box,
  Center,
  HStack,
  Icon,
  ScrollView,
  Text,
  useColorModeValue,
  Checkbox,
} from 'native-base'
import { MaterialIcons } from '@expo/vector-icons'
import React, {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from 'react'
import { Animated, Dimensions, Pressable, StatusBar } from 'react-native'
import type { NavigationState, SceneRendererProps } from 'react-native-tab-view'
import { TabView } from 'react-native-tab-view'
import { connect, useSelector, shallowEqual } from 'react-redux'
import MultiSpeciesChartTab from './MultiSpeciesChartTab'

type TabNavigationRoute = { key: string; title: string }

const EMPTY_OBJ: Record<string, any> = {}
const EMPTY_ARR: string[] = []

const shallowArrayEqual = (a: any[], b: any[]) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

const initialLayout = {
  width: Dimensions.get('window').width,
}

function groupForkLengthsBySpecies(
  data: Record<string, any>
): Record<string, any[]> {
  const result: Record<string, any[]> = {}
  for (const item of Object.values(data)) {
    if (!item?.species || typeof Number(item.forkLength) !== 'number') continue
    if (!result[item.species]) result[item.species] = []
    if (
      typeof Number(item.numFishCaught) === 'number' &&
      Number(item.numFishCaught) > 1
    ) {
      for (let i = 0; i < item.numFishCaught; i++) {
        result[item.species].push({ ...item })
      }
    } else {
      result[item.species].push(item)
    }
  }
  return result
}

const MultiSpeciesBatchChart = ({
  forkLengths = EMPTY_OBJ,
  selectedSpecies = EMPTY_ARR,
  activeTabId,
  activeTabName,
  setSpeciesRadioValue,
  tabIndex,
  setTabIndex,
  fishMeasureCounts = EMPTY_OBJ,
  fishMeasureProtocol = EMPTY_OBJ,
  onAddSpeciesPress,
}: {
  tabIndex: number
  setTabIndex: (index: number) => void
  speciesRadioValue: string
  setSpeciesRadioValue: (value: string) => void
  forkLengths?: Record<string, any>
  selectedSpecies?: string[]
  activeTabId: string
  activeTabName: string
  fishMeasureCounts?: Record<string, any>
  fishMeasureProtocol?: Record<any, any>
  onAddSpeciesPress?: () => void
}) => {

  const getRows = (activeSpeciesTab: string) => {
    const individualFish = combinedFishObj?.[activeSpeciesTab]?.filter(
      item => !item.plusCount
    )
    const rows = individualFish ? Math.ceil(individualFish.length / 10) : 1
    return rows
  }

  const previouslyEnteredFishStore = useSelector((state: RootState) => {
    if (!activeTabId) return {}
    return state.fishInput[activeTabId]?.fishStore || {}
  }, shallowEqual)

  const [routes, setRoutes] = useState<Array<TabNavigationRoute>>([])
  const [fallToggle, setFallToggle] = useState(true)
  const [lateFallToggle, setLateFallToggle] = useState(true)
  const [springToggle, setSpringToggle] = useState(true)
  const [winterToggle, setWinterToggle] = useState(true)
  const [hybridToggle, setHybridToggle] = useState(true)

  // Derive active run names from toggle booleans so renderScene only sees
  // one stable dep instead of five separate booleans.
  const activeRuns = useMemo(() => {
    const runs: string[] = []
    if (fallToggle) runs.push('fall')
    if (lateFallToggle) runs.push('late fall')
    if (springToggle) runs.push('spring')
    if (winterToggle) runs.push('winter')
    if (hybridToggle) runs.push('hybrid')
    return runs
  }, [fallToggle, lateFallToggle, springToggle, winterToggle, hybridToggle])

  const groupedPreviouslyEnteredFish = useMemo(
    () => groupForkLengthsBySpecies(previouslyEnteredFishStore),
    [previouslyEnteredFishStore]
  )

  const groupedForkLengths = useMemo(
    () => groupForkLengthsBySpecies(forkLengths),
    [forkLengths]
  )

  // Reuse a species' previous array when its fish haven't changed, so a tap
  // only re-renders the grid of the species it added to: the other species'
  // tabs stay mounted in the TabView and are memoized on this array.
  const stableFishCacheRef = useRef<Record<string, any[]>>({})
  const combinedFishObj = useMemo(() => {
    const combined: Record<string, any[]> = {}
    for (const key in groupedPreviouslyEnteredFish) {
      combined[key] = (combined[key] || []).concat(
        groupedPreviouslyEnteredFish[key]
      )
    }
    for (const key in groupedForkLengths) {
      combined[key] = (combined[key] || []).concat(groupedForkLengths[key])
    }
    const prev = stableFishCacheRef.current
    for (const key in combined) {
      if (prev[key] && shallowArrayEqual(prev[key], combined[key])) {
        combined[key] = prev[key]
      }
    }
    stableFishCacheRef.current = combined
    return combined
  }, [groupedForkLengths, groupedPreviouslyEnteredFish])

  // Measured / plus counts per species in one pass, passed down as numbers.
  const countsBySpecies = useMemo(() => {
    const counts: Record<string, { measured: number; plus: number }> = {}
    for (const species of selectedSpecies) {
      counts[species] = { measured: 0, plus: 0 }
    }
    for (const [key, val] of Object.entries(fishMeasureCounts)) {
      for (const species of selectedSpecies) {
        if (key === species || key.startsWith(species + ' - ')) {
          counts[species].measured += Number(val?.individualCount) || 0
          counts[species].plus += Number(val?.plusCount) || 0
        }
      }
    }
    return counts
  }, [fishMeasureCounts, selectedSpecies])

  const activeSpeciesTab = routes[tabIndex]?.title

  const activeTabColor = useColorModeValue('#000', '#e5e5e5')
  const inactiveTabColor = useColorModeValue('#1f2937', '#a1a1aa')
  const inactiveBorderColor = useColorModeValue('coolGray.200', 'gray.400')

  // ✅ Memoized renderScene - does NOT depend on speciesRadioValue or active tab,
  // so switching tabs no longer invalidates all scenes.
  const renderScene = useCallback(
    ({ route }: { route: TabNavigationRoute }) => (
      <MultiSpeciesChartTab
        species={route.title}
        fish={combinedFishObj[route.title]}
        protocolSlots={fishMeasureProtocol[route.title] || 50}
        measuredCount={countsBySpecies[route.title]?.measured ?? 0}
        plusCount={countsBySpecies[route.title]?.plus ?? 0}
        activeRuns={activeRuns}
      />
    ),
    [combinedFishObj, countsBySpecies, fishMeasureProtocol, activeRuns]
  )

  // ✅ Memoized renderTabBar
  const renderTabBar = useCallback(
    (
      props: SceneRendererProps & {
        navigationState: NavigationState<TabNavigationRoute>
      }
    ) => (
      <Box flexDirection='row'>
        <ScrollView horizontal>
          {props.navigationState.routes.map(
            (route: TabNavigationRoute, i: number) => {
              const color = tabIndex === i ? activeTabColor : inactiveTabColor
              const borderColor =
                tabIndex === i ? 'cyan.500' : inactiveBorderColor
              return (
                <Pressable
                  key={route.key}
                  onPress={() => {
                    setTabIndex(i)
                    setSpeciesRadioValue(route.title)
                  }}
                >
                  <Box
                    borderBottomWidth='3'
                    borderColor={borderColor}
                    minWidth={200}
                    h={44}
                    alignItems='center'
                    justifyContent='center'
                    px='3'
                  >
                    <Animated.Text style={{ color }}>
                      {route.title}
                    </Animated.Text>
                  </Box>
                </Pressable>
              )
            }
          )}
          {onAddSpeciesPress && (
            <Pressable onPress={onAddSpeciesPress}>
              <Box
                borderBottomWidth='3'
                borderColor={inactiveBorderColor}
                minWidth={60}
                h={44}
                alignItems='center'
                justifyContent='center'
                px='3'
              >
                <Icon
                  as={MaterialIcons}
                  name='add'
                  size='md'
                  color={inactiveTabColor}
                />
              </Box>
            </Pressable>
          )}
        </ScrollView>
      </Box>
    ),
    [
      tabIndex,
      setTabIndex,
      setSpeciesRadioValue,
      onAddSpeciesPress,
      activeTabColor,
      inactiveTabColor,
      inactiveBorderColor,
    ]
  )

  // Build routes once per species change
  useEffect(() => {
    const newRoutes = selectedSpecies.map((species: string, i: number) => ({
      key: `tab-${i}`,
      title: species,
    }))
    setRoutes(newRoutes)
  }, [selectedSpecies])

  // style={{height}} below sizes the whole TabView (tab bar + scene), so
  // every one of these must match the actual rendered dimensions exactly:
  // renderTabBar chip h={44}, MultiSpeciesChartTab's header cell h={41},
  // data row cell h={50}, footer HStack h={56}, outer Box borderWidth={1}
  // (2px total), outer Box my='4' (32px total).
  const CHART_TAB_BAR_HEIGHT = 44
  const CHART_HEADER_HEIGHT = 41
  const CHART_ROW_HEIGHT = 50
  const CHART_FOOTER_HEIGHT = 56
  const CHART_BORDER_HEIGHT = 2
  const CHART_MARGIN_HEIGHT = 32

  const getChartHeight = (activeSpeciesTab: string) => {
    const actualRows = getRows(activeSpeciesTab)
    const protocolRows = Math.ceil(
      (fishMeasureProtocol[activeSpeciesTab] || 50) / 10
    )
    const rows = Math.max(actualRows, protocolRows)
    return (
      CHART_TAB_BAR_HEIGHT +
      CHART_HEADER_HEIGHT +
      CHART_FOOTER_HEIGHT +
      CHART_BORDER_HEIGHT +
      CHART_MARGIN_HEIGHT +
      rows * CHART_ROW_HEIGHT
    )
  }

  const handleToggles = (toggleName: string) => {
    switch (toggleName) {
      case 'fall':
        setFallToggle(!fallToggle)
        break
      case 'late fall':
        setLateFallToggle(!lateFallToggle)
        break
      case 'spring':
        setSpringToggle(!springToggle)
        break
      case 'winter':
        setWinterToggle(!winterToggle)
        break
      case 'hybrid':
        setHybridToggle(!hybridToggle)
        break

      default:
        break
    }
  }

  return (
    <Center flex={1} px='3'>
      <TabView
        navigationState={{ index: tabIndex, routes }}
        renderScene={renderScene}
        renderTabBar={renderTabBar}
        onIndexChange={index => {
          setTabIndex(index)
          if (routes[index]) {
            setSpeciesRadioValue(routes[index].title)
          }
        }}
        initialLayout={initialLayout}
        style={{
          marginTop: StatusBar.currentHeight,
          height: getChartHeight(activeSpeciesTab),
          width: '100%',
        }}
        lazy
        renderLazyPlaceholder={() => (
          <Center flex={1}>
            <Text>Loading...</Text>
          </Center>
        )}
      />
      <HStack space={5} justifyContent='center' mb={3}>
        <HStack space={2}>
          <Box
            h={5}
            w={8}
            borderWidth={2}
            borderRadius='50%'
            borderColor='black'
          />
          <Text>Dead</Text>
        </HStack>
      </HStack>
      {activeSpeciesTab?.toLocaleLowerCase()?.includes('chinook') &&
        !activeTabName
          .toLowerCase()
          .includes('butte') && (
          <Box px='2%' mb={3} w='100%'>
            <Text bold mb={2}>
              Filter Table by Run:
            </Text>
            <HStack space={3} alignItems='center'>
              <HStack alignItems='center' space={4}>
                <HStack space={2}>
                  <Checkbox
                    value='fall'
                    isChecked={fallToggle}
                    shadow='3'
                    _checked={{
                      bg: 'primary',
                      borderColor: 'primary',
                    }}
                    size='md'
                    onChange={() => handleToggles('fall')}
                  />
                  <Text fontSize='16'>Fall</Text>
                </HStack>
                <HStack space={2}>
                  <Checkbox
                    value='late fall'
                    isChecked={lateFallToggle}
                    shadow='3'
                    _checked={{
                      bg: 'primary',
                      borderColor: 'primary',
                    }}
                    size='md'
                    onChange={() => handleToggles('late fall')}
                  />
                  <Text fontSize='16'>Late Fall</Text>
                </HStack>
                <HStack space={2}>
                  <Checkbox
                    value='spring'
                    isChecked={springToggle}
                    shadow='3'
                    _checked={{
                      bg: 'primary',
                      borderColor: 'primary',
                    }}
                    size='md'
                    onChange={() => handleToggles('spring')}
                  />
                  <Text fontSize='16'>Spring</Text>
                </HStack>
                <HStack space={2}>
                  <Checkbox
                    value='winter'
                    isChecked={winterToggle}
                    shadow='3'
                    _checked={{
                      bg: 'primary',
                      borderColor: 'primary',
                    }}
                    size='md'
                    onChange={() => handleToggles('winter')}
                  />
                  <Text fontSize='16'>Winter</Text>
                </HStack>
                <HStack space={2}>
                  <Checkbox
                    value='hybrid'
                    isChecked={hybridToggle}
                    shadow='3'
                    _checked={{
                      bg: 'primary',
                      borderColor: 'primary',
                    }}
                    size='md'
                    onChange={() => handleToggles('hybrid')}
                  />
                  <Text fontSize='16'>Hybrid</Text>
                </HStack>
              </HStack>
            </HStack>
          </Box>
        )}
    </Center>
  )
}

const mapStateToProps = (state: RootState) => {
  const activeTabId = state.tabSlice?.activeTabId || 'placeholderId'
  return {
    activeTabId,
    activeTabName: state.tabSlice?.tabs?.[activeTabId]?.name ?? '',
    forkLengths: state.batchCount?.forkLengths,
    selectedSpecies: state.batchCount?.batchCharacteristics?.multiSpecies,
  }
}

export default connect(mapStateToProps)(memo(MultiSpeciesBatchChart))
