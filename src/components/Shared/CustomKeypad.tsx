import { Button, HStack, Text, VStack } from 'native-base'
import React from 'react'

const rows = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'DEL'],
]

const CustomKeypad = ({
  value,
  onChange,
}: {
  value: string
  onChange: (next: string) => void
}) => {
  const handleKeyPress = (key: string) => {
    if (key === 'DEL') {
      onChange(value.slice(0, -1))
    } else {
      onChange(value + key)
    }
  }

  return (
    <VStack space='md' className='py-4'>
      <VStack space='sm'>
        {rows.map((row, rowIndex) => (
          <HStack key={rowIndex} space='sm' className='justify-between '>
            {row.map(key => (
              <Button
                key={key}
                variant='outline'
                size='lg'
                className='flex-1'
                bg='primary'
                borderRadius={5}
                onPress={() => handleKeyPress(key)}
              >
                <Text color='white' fontWeight={800} fontSize={16}>
                  {key}
                </Text>
              </Button>
            ))}
          </HStack>
        ))}
      </VStack>
    </VStack>
  )
}

export default React.memo(CustomKeypad)
