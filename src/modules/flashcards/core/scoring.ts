export function calculateNewScore(currentScore: number, isCorrect: boolean): number {
  if (isCorrect) {
    return Math.min(100, currentScore + 5)
  }
  return Math.max(0, currentScore - 3)
}
