export function normalizeText(text: string): string {
  if (!text) return ''

  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[¿?¡!"'«»“”()[\]{}.:;,\s]+|[¿?¡!"'«»“”()[\]{}.:;,\s]+$/g, '')
    .trim()
}

export function checkAnswer(userInput: string, expected: string): boolean {
  const normUser = normalizeText(userInput)
  const normExpected = normalizeText(expected)

  if (!normExpected) return false
  return normUser === normExpected
}
