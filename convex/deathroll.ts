export const ROLL_REVEAL_MS = 1600

/**
 * Smallest allowed starting value. Rolls run 1..N and rolling 1 loses, so the first roller's chance
 * of losing is exactly 50% + 1 / (N * (N + 1)); from N = 45 that rounds to 50.0%.
 */
export const MIN_DEATHROLL_START = 45

/** A roll of 1 ends the game. 0 is kept for deathrolls played before the rule changed. */
export function isBustRoll(roll: number): boolean {
  return roll <= 1
}

export function bustChance(max: number): string {
  const pct = 100 / Math.max(1, max)
  return pct >= 10 ? pct.toFixed(0) : pct >= 0.1 ? pct.toFixed(1) : pct.toFixed(3)
}

export function heat(currentMax: number, start: number): number {
  if (start <= 1) return 1
  return Math.min(1, Math.max(0, 1 - Math.log(currentMax) / Math.log(start)))
}
