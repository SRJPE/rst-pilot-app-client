import { useEffect } from 'react'
import { Badge, IconButton, ScrollView, Text, VStack } from 'native-base'
import { Ionicons } from '@expo/vector-icons'
import { useDispatch } from 'react-redux'
import { AppDispatch } from '../../redux/store'
import { removeMarkFromAppliedMarks } from '../../redux/reducers/markRecaptureSlices/releaseTrialDataEntrySlice'
import { removeMarkFromBatchCountExistingMarks } from '../../redux/reducers/formSlices/batchCountSlice'

interface markBadgeI {
  markType: string
  markColor: string
  markPosition?: string
  bodyPart?: string
  markCode?: string | null
  fishCount?: number | null
  releaseSiteName?: string | null
}

const MarkBadgeList = ({
  badgeListContent,
  setFieldValue,
  setFieldTouched,
  field,
  setExistingMarks,
  existingMarks,
}: {
  badgeListContent: any
  setFieldValue?: any
  setFieldTouched?: any
  field: string
  setExistingMarks?: any
  existingMarks?: any
}) => {
  const dispatch = useDispatch<AppDispatch>()

  //sets the field value to be the current badgeListContent and updates on change
  useEffect(() => {
    if (setFieldValue && setFieldTouched) {
      setFieldValue(field, badgeListContent, true)
      setFieldTouched(field)
    }
  }, [badgeListContent])

  const handleRemoveBadge = (index: number) => {
    //make copy of badge list
    const badgeListCopy = [...badgeListContent]
    //find selected badge in the list and remove it.
    badgeListCopy.splice(index, 1)

    //add removal function for other version of component
    if (setExistingMarks) {
      setExistingMarks({
        ...existingMarks,
        value: badgeListCopy.splice(index, 1),
      })
    } else if (field === 'batchCountExistingMarks') {
      dispatch(removeMarkFromBatchCountExistingMarks(badgeListCopy))
    } else {
      //update store with the spliced copy
      dispatch(removeMarkFromAppliedMarks(badgeListCopy))
    }
  }

  return (
    <>
      <ScrollView maxHeight='220'>
        <VStack space={5}>
          {badgeListContent.length > 0 &&
            badgeListContent.map((badge: markBadgeI, index: number) => {
              const { markType, markColor, markPosition, bodyPart, markCode, fishCount, releaseSiteName } = badge
              // Only the parts that apply: an existing CWT has no color, an
              // existing bismark brown mark no position; a CWT shows its code.
              const markLabel = [markType, markColor, markPosition || bodyPart, markCode]
                .filter(part => part != null && String(part).trim() !== '')
                .join(' - ')
              const parts = [
                markLabel,
                fishCount != null ? `${fishCount} fish` : null,
                releaseSiteName || null,
              ].filter(Boolean)
              return (
                <Badge
                  key={index}
                  bg='primary'
                  shadow='3'
                  borderRadius='5'
                  w='100%'
                  endIcon={
                    <IconButton
                      onPress={() => {
                        handleRemoveBadge(index)
                      }}
                      size='md'
                      _icon={{
                        color: 'white',
                        as: Ionicons,
                        name: 'close',
                      }}
                    />
                  }
                >
                  <Text color='white' fontWeight='500' fontSize='md'>
                    {parts.join(' | ')}
                  </Text>
                </Badge>
              )
            })}
        </VStack>
      </ScrollView>
    </>
  )
}

export default MarkBadgeList
