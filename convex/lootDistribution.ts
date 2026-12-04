export interface LootDistributionItem {
  id: string
  valueGP: number
  isGood: boolean
  isCurrency?: boolean
  isPerCharacter?: boolean
  quantity?: number
}

export interface LootDistribution {
  /** Characters that receive nothing from the session loot. */
  excludedCharacters?: string[]
  /** Share weight in percent (default 100). 50 means half of a regular share. */
  characterWeights?: { characterId: string; percent: number }[]
  /** Characters that do not take part in one specific loot entry. */
  itemExclusions?: { lootId: string; characterIds: string[] }[]
}

export interface LootShareResult {
  totalValue: number
  totalCash: number
  totalItemsResale: number
  /** Gross share per attending character, before deducting claimed items. */
  shares: Record<string, number>
}

export function isDistributionActive(distribution?: LootDistribution | null): boolean {
  if (!distribution) return false
  return (
    (distribution.excludedCharacters?.length ?? 0) > 0 ||
    (distribution.characterWeights ?? []).some((w) => w.percent !== 100) ||
    (distribution.itemExclusions ?? []).some((e) => e.characterIds.length > 0)
  )
}

/** Characters who may take part in a given loot entry. */
export function getItemRecipients(
  lootId: string,
  characterIds: string[],
  distribution?: LootDistribution | null,
): string[] {
  const globallyExcluded = new Set(distribution?.excludedCharacters ?? [])
  const itemExcluded = new Set(
    distribution?.itemExclusions?.find((e) => e.lootId === lootId)?.characterIds ?? [],
  )
  return characterIds.filter((id) => !globallyExcluded.has(id) && !itemExcluded.has(id))
}

/**
 * Splits a session's loot between its attending characters. Without a distribution this is
 * an equal split. Per-character items give each recipient their own copy; other items are
 * split by weight between the recipients.
 */
export function computeLootShares(
  loot: LootDistributionItem[],
  characterIds: string[],
  distribution?: LootDistribution | null,
): LootShareResult {
  const weightOf = (id: string) => {
    const w = distribution?.characterWeights?.find((cw) => cw.characterId === id)
    return Math.max(0, w ? w.percent : 100)
  }
  const shares: Record<string, number> = {}
  for (const id of characterIds) shares[id] = 0
  let totalCash = 0
  let totalItemsResale = 0

  for (const item of loot) {
    const unit = item.isGood || item.isCurrency ? item.valueGP : item.valueGP / 2
    const quantity = item.quantity ?? 1
    const recipients = getItemRecipients(item.id, characterIds, distribution)
    if (recipients.length === 0) continue

    if (item.isPerCharacter) {
      const total = unit * quantity * recipients.length
      for (const id of recipients) shares[id] += unit * quantity
      if (item.isCurrency) totalCash += total
      else totalItemsResale += total
      continue
    }

    const total = unit * quantity
    const weightSum = recipients.reduce((sum, id) => sum + weightOf(id), 0)
    if (item.isCurrency) totalCash += total
    else totalItemsResale += total
    for (const id of recipients) {
      shares[id] += weightSum > 0 ? (total * weightOf(id)) / weightSum : total / recipients.length
    }
  }

  return { totalValue: totalCash + totalItemsResale, totalCash, totalItemsResale, shares }
}
