/** How many downtime activities a character can save up. */
export const MAX_BANKED_DOWNTIME = 3

/**
 * Each session a character earns 1 downtime activity (unless late). They may spend any of what they
 * have; whatever is left is kept, capped at MAX_BANKED_DOWNTIME. Anything over the cap is wasted.
 */
export function resolveDowntime(bankedBefore: number, earned: boolean, spentWanted: number) {
  const available = bankedBefore + (earned ? 1 : 0)
  const spent = Math.min(available, Math.max(0, Math.floor(spentWanted)))
  const remaining = available - spent
  const kept = Math.min(MAX_BANKED_DOWNTIME, remaining)
  return { available, spent, kept, wasted: remaining - kept }
}
