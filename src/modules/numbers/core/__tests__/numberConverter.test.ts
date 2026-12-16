import { describe, expect, it } from 'vitest'
import { checkEnglishNumberWords, numberToEnglish } from '../numberConverter'

describe('numberConverter', () => {
  it('converts numbers from 0 to 999,999 into English words', () => {
    expect(numberToEnglish(0)).toBe('zero')
    expect(numberToEnglish(19)).toBe('nineteen')
    expect(numberToEnglish(42)).toBe('forty-two')
    expect(numberToEnglish(120)).toBe('one hundred twenty')
    expect(numberToEnglish(999_999)).toBe(
      'nine hundred ninety-nine thousand nine hundred ninety-nine'
    )
  })

  it('grades flexible hyphenation and optional "and"', () => {
    expect(checkEnglishNumberWords('forty two', 'forty-two')).toBe(true)
    expect(checkEnglishNumberWords('One Hundred AND Twenty', 'one hundred twenty')).toBe(true)
    expect(checkEnglishNumberWords('two hundred and five', 'two hundred five')).toBe(true)
    expect(checkEnglishNumberWords('forty three', 'forty-two')).toBe(false)
  })
})
