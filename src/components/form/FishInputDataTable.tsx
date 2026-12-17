import React from 'react'
import { DataTable } from 'react-native-paper'
import { connect } from 'react-redux'
import { RootState } from '../../redux/store'
import { assign, pick, cloneDeep } from 'lodash'
import { Row, IconButton, Icon, Box, Text, VStack } from 'native-base'
import { FishStoreI } from '../../redux/reducers/formSlices/fishInputSlice'
import { Entypo } from '@expo/vector-icons'
import { generatePaginationRecordsLabel } from '../../utils/helpers/helperFunctions'

const headers = [
  'Species',
  'Count',
  'FL',
  'Run',
  'Weight',
  'Life Stage',
  'Clipped',
  'Mark Type',
  'Mark Color',
  'Mark Position',
  'Mark Code',
  'Dead',
  // 'Recapture',
  '',
]

const sortedDataByHeaders = [
  'species',
  'numFishCaught',
  'forkLength',
  'run',
  'weight',
  'lifeStage',
  'adiposeClipped',
  'markType',
  'markColor',
  'markPosition',
  'markCode',
  'dead',
  // 'willBeUsedInRecapture',
]

const emptyTableData = {
  species: '---',
  numFishCaught: '---',
  forkLength: '---',
  run: '---',
  weight: '---',
  lifeStage: '---',
  adiposeClipped: '---',
  markType: '---',
  markColor: '---',
  markPosition: '---',
  markCode: '---',
  dead: '---',
  // willBeUsedInRecapture: '---',
}

const joinMarkField = (existingMarks: any, field: string) => {
  if (!Array.isArray(existingMarks) || !existingMarks.length) return null
  const values = existingMarks
    .map((mark: any) => (field === 'markPosition' ? mark.markPosition || mark.bodyPart : mark[field]))
    .filter(Boolean)
  return values.length ? values.join(', ') : null
}

const FishInputDataTable = ({
  navigation,
  fishStore,
}: {
  navigation: any
  fishStore: FishStoreI
}) => {
  const numberOfItemsPerPage = 5
  const [page, setPage] = React.useState(0)
  const [pageRows, setPageRows] = React.useState({})

  React.useEffect(() => {
    const pageRows = generateRowsForPage()
    setPageRows(pageRows)
  }, [fishStore])

  React.useEffect(() => {
    const pageRows = generateRowsForPage()
    setPageRows(pageRows)
  }, [page])

  const generateRowsForPage = () => {
    const pageRowsIndexes = Object.keys(fishStore).slice(
      page * numberOfItemsPerPage,
      page * numberOfItemsPerPage + numberOfItemsPerPage
    )
    const pageRowsSliced: any = {}
    pageRowsIndexes.forEach(idx => {
      pageRowsSliced[Number(idx)] = fishStore[Number(idx)]
    })

    let sortedPageRows = sortPageRows(pageRowsSliced)
    let paddedPageRows = addEmptyRows(sortedPageRows)
    return paddedPageRows
  }

  const renderCell = (obj: any, key: any) => {
    if (`${obj[key]}` === 'null') {
      return '---'
    }
    if (`${obj[key]}` === 'not recorded') {
      return 'NR'
    }
    if (`${obj[key]}`) {
      if (typeof obj[key] === 'string' || typeof obj[key] === 'boolean') {
        return `${`${obj[key]}`.charAt(0).toUpperCase()}${`${obj[key]}`.slice(
          1
        )}`
      }
      return `${obj[key]}`
    } else {
      return '---'
    }
  }

  const sortPageRows = (obj: FishStoreI) => {
    let sortedRows: any = {}

    const keys = Object.keys(obj)
    keys.forEach(key => {
      const rawFish = cloneDeep(obj[Number(key)]) as any
      const fishWithMarkColumns = {
        ...rawFish,
        markType: joinMarkField(rawFish.existingMarks, 'markType'),
        markColor: joinMarkField(rawFish.existingMarks, 'markColor'),
        markPosition: joinMarkField(rawFish.existingMarks, 'markPosition'),
        markCode: joinMarkField(rawFish.existingMarks, 'markCode'),
      }
      const dataObj = pick(fishWithMarkColumns, sortedDataByHeaders) as any
      let dataObjPadded = { ...emptyTableData, ...dataObj }

      const dataObjKeys = Object.keys(dataObjPadded)
      dataObjKeys.forEach(dataObjKey => {
        if (dataObjPadded[dataObjKey] === '') {
          dataObjPadded[dataObjKey] = '---'
        }
      })
      sortedRows[Number(key)] = dataObjPadded
    })
    return sortedRows
  }

  const addEmptyRows = (obj: any) => {
    let objCopy = cloneDeep(obj)
    let keys = Object.keys(objCopy)
    for (let i = keys.length; i < numberOfItemsPerPage; i++) {
      let id = `empty-#${i}`
      objCopy[id] = emptyTableData
    }

    return objCopy
  }

  return (
    <DataTable>
      <DataTable.Header>
        {headers.map((header: string, idx: number) => (
          <DataTable.Title
            key={`${header}-${idx}`}
            style={{
              flex: header === 'Species' ? 2 : 1,
            }}
          >
            {header}
          </DataTable.Title>
        ))}
      </DataTable.Header>

      {Object.keys(pageRows).map((rowKey, idx: number) => {
        return (
          <DataTable.Row key={`${rowKey}-${idx}`} style={{ flex: 1 }}>
            {Object.keys(pageRows[rowKey as keyof typeof pageRows])
              .sort(
                (a, b) =>
                  sortedDataByHeaders.indexOf(a) -
                  sortedDataByHeaders.indexOf(b)
              )
              .map((objKey: string | number, itemIdx: number) => {
                if (objKey !== 'plusCountMethod' && objKey !== 'plusCount') {
                  return (
                    <DataTable.Cell
                      key={`${objKey}-${itemIdx}`}
                      style={{
                        flex: objKey === 'species' ? 2 : 1,
                      }}
                    >
                      {renderCell(
                        pageRows[rowKey as keyof typeof pageRows],
                        objKey
                      )}
                    </DataTable.Cell>
                  )
                }
              })}
            <DataTable.Cell
              key={`edit-row-${idx}`}
              style={{
                flex: 1,
              }}
            >
              <IconButton
                marginY={3}
                variant='solid'
                bg='primary'
                colorScheme='primary'
                size='sm'
                isDisabled={rowKey.includes('empty')}
                onPress={() => {
                  if (!rowKey.includes('empty')) {
                    if (fishStore[Number(rowKey)]) {
                      navigation.replace('Add Fish', {
                        editModeData: {
                          id: rowKey,
                          ...fishStore[Number(rowKey)],
                        },
                      })
                    }
                  }
                }}
              >
                <Icon as={Entypo} size='5' name='edit' color='warmGray.50' />
              </IconButton>
            </DataTable.Cell>
          </DataTable.Row>
        )
      })}
      <DataTable.Pagination
        page={page}
        numberOfPages={Math.ceil(
          Object.keys(fishStore).length / numberOfItemsPerPage
        )}
        label={generatePaginationRecordsLabel(
          page + 1,
          numberOfItemsPerPage,
          Object.keys(fishStore).length
        )}
        onPageChange={(page: number) => setPage(page)}
        numberOfItemsPerPage={numberOfItemsPerPage}
      />
      <VStack px='4' mb={10}>
        <Text>NR: Not Recorded</Text>
        <Text>---: Null</Text>
      </VStack>
    </DataTable>
  )
}

const mapStateToProps = (state: RootState) => {
  let activeTabId = 'placeholderId'
  if (
    state.tabSlice.activeTabId &&
    state.fishInput[state.tabSlice.activeTabId]
  ) {
    activeTabId = state.tabSlice.activeTabId
  }

  return {
    fishStore: state.fishInput[activeTabId].fishStore,
  }
}

export default connect(mapStateToProps)(FishInputDataTable)
