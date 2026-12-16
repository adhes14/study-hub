export interface NumberExercise {
  value: number
  correctWords: string
}

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const TEENS = [
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen'
]

function convertLessThanOneThousand(num: number): string {
  let n = num
  let result = ''

  if (n >= 100) {
    result += `${ONES[Math.floor(n / 100)]} hundred `
    n %= 100
  }

  if (n >= 10 && n <= 19) {
    result += `${TEENS[n - 10]} `
  } else if (n >= 20) {
    result += TENS[Math.floor(n / 10)]
    if (n % 10 > 0) {
      result += `-${ONES[n % 10]} `
    } else {
      result += ' '
    }
  } else if (n > 0) {
    result += `${ONES[n]} `
  }

  return result.trim().replace(/\s+/g, ' ')
}

export function numberToEnglish(num: number): string {
  if (!Number.isInteger(num) || num < 0 || num > 999_999) {
    throw new RangeError('numberToEnglish supports integers from 0 to 999,999')
  }
  if (num === 0) return 'zero'

  let n = num
  let result = ''

  if (n >= 1000) {
    result += `${convertLessThanOneThousand(Math.floor(n / 1000))} thousand `
    n %= 1000
  }

  result += convertLessThanOneThousand(n)
  return result.trim()
}

/**
 * Normalizes English number phrasing so hyphens ("twenty one" === "twenty-one"),
 * optional "and" ("one hundred and twenty" === "one hundred twenty"), commas, and case
 * are all accepted cleanly.
 */
export function normalizeEnglishNumberText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[-,]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\band\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function checkEnglishNumberWords(userInput: string, expectedWords: string): boolean {
  const normUser = normalizeEnglishNumberText(userInput)
  const normExpected = normalizeEnglishNumberText(expectedWords)
  if (!normExpected) return false
  return normUser === normExpected
}

export function generateEnglishNumberQuiz(count: number, digits: number): NumberExercise[] {
  const safeCount = Math.max(1, Math.min(50, Math.floor(count)))
  const safeDigits = Math.max(1, Math.min(6, Math.floor(digits)))
  const min = safeDigits === 1 ? 0 : Math.pow(10, safeDigits - 1)
  const max = Math.pow(10, safeDigits) - 1

  const items: NumberExercise[] = []
  for (let i = 0; i < safeCount; i++) {
    const value = Math.floor(Math.random() * (max - min + 1)) + min
    items.push({
      value,
      correctWords: numberToEnglish(value)
    })
  }
  return items
}
