import React from 'react'
import {
  Badge,
  HStack,
  IconButton,
  Pressable,
  ScrollView,
  Text,
  VStack,
} from 'native-base'
import { Ionicons } from '@expo/vector-icons'
import { normalizeSampleId } from '../../utils/utils'

const GeneticSampleBadgeList = ({
  badgeListContent,
  setGeneticSamples,
  geneticSamples,
  onEditSample,
  sampleIdErrors = {},
}: {
  badgeListContent: any
  setGeneticSamples: any
  geneticSamples: any
  // Tap a badge to edit that sample.
  onEditSample?: (index: number) => void
  // sampleId -> message for samples the server rejected (e.g. a duplicate ID).
  sampleIdErrors?: Record<string, string>
}) => {
  const handleRemoveBadge = (index: number) => {
    const badgeListCopy = [...badgeListContent]
    badgeListCopy.splice(index, 1)
    setGeneticSamples({
      ...geneticSamples,
      value: badgeListCopy,
    })
  }

  const flagged = badgeListContent
    .map((badge: any) => sampleIdErrors[normalizeSampleId(badge?.sampleId)])
    .filter(Boolean)

  return (
    <>
      {flagged.length > 0 && (
        <VStack bg='red.50' borderColor='error' borderWidth='1' borderRadius='5' p='3' mb='3'>
          {[...new Set(flagged)].map((message: any) => (
            <Text key={message} color='error' fontSize='md'>
              {message}
            </Text>
          ))}
          <Text color='error' fontSize='sm' mt='1'>
            Tap the red sample to change its ID, then resubmit the visit.
          </Text>
        </VStack>
      )}
      <ScrollView maxHeight='220'>
        <HStack space={5} flexWrap={'wrap'}>
          {badgeListContent.length > 0 &&
            badgeListContent.map((badge: any, index: number) => {
              const { sampleId } = badge
              const hasError = Boolean(
                sampleIdErrors[normalizeSampleId(sampleId)]
              )
              //TO-DO: incorporate the abbreviation lookup table
              return (
                <Pressable
                  key={index}
                  w='40%'
                  marginBottom={5}
                  onPress={onEditSample ? () => onEditSample(index) : undefined}
                >
                  <Badge
                    bg={hasError ? 'error' : 'primary'}
                    shadow='3'
                    borderRadius='5'
                    w='100%'
                    startIcon={
                      hasError ? (
                        <Ionicons name='alert-circle' size={18} color='white' />
                      ) : undefined
                    }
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
                      {sampleId}
                    </Text>
                  </Badge>
                </Pressable>
              )
            })}
        </HStack>
      </ScrollView>
    </>
  )
}

export default GeneticSampleBadgeList
