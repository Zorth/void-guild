import { getItemRecipients, type LootDistribution } from './lootDistribution'

/** Pathfinder 2e treasure per session by level (wiki: _META/_treasure, GM Core Table 10-9). */
export const TREASURE_BY_LEVEL: { total: number; perPerson: number }[] = [
  { total: 43.75, perPerson: 10 }, // level 1
  { total: 75, perPerson: 18 },
  { total: 125, perPerson: 30 },
  { total: 212.5, perPerson: 50 },
  { total: 337.5, perPerson: 80 },
  { total: 500, perPerson: 125 },
  { total: 725, perPerson: 180 },
  { total: 1000, perPerson: 250 },
  { total: 1425, perPerson: 350 },
  { total: 2000, perPerson: 500 },
  { total: 2875, perPerson: 700 },
  { total: 4125, perPerson: 1000 },
  { total: 6250, perPerson: 1500 },
  { total: 9125, perPerson: 2250 },
  { total: 13625, perPerson: 3250 },
  { total: 20625, perPerson: 5000 },
  { total: 32000, perPerson: 7500 },
  { total: 52000, perPerson: 12000 },
  { total: 83750, perPerson: 20000 },
  { total: 122500, perPerson: 35000 }, // level 20
]

/** Items should typically make up about this share of the session's reward value. */
export const TARGET_ITEM_SHARE = 0.75

/** How the target is set: a flat amount for the whole session, or paid out to each player. */
export type TreasureMode = 'session' | 'perPerson'

export interface TreasureLootItem {
  id: string
  valueGP: number
  isGood: boolean
  isCurrency?: boolean
  isPerCharacter?: boolean
  quantity?: number
  /** Imported from the linked quest's reward. */
  fromQuest?: boolean
}

export interface TreasureGuideResult {
  targetTotal: number
  targetItems: number
  targetCurrency: number
  /** Full price of equipment (magic items, gear). */
  items: number
  /** Coins and trade goods. */
  currency: number
  total: number
  /** Part of the total that comes from the linked quest's reward. */
  fromQuest: number
  /** Equipment entries with no price set, so the totals undercount them. */
  unvalued: number
  /** Items as a share of the total, or null when nothing has been entered. */
  itemShare: number | null
}

export function clampLevel(level: number): number {
  return Math.min(20, Math.max(1, Math.round(level)))
}

/**
 * Compares the entered loot with the guideline for a level. The default target is the flat session
 * total for that level, whatever the party size (loot is often prepared before the party is known).
 * In 'perPerson' mode (e.g. a patron paying each hired adventurer) it is the per-person amount times
 * the party size. It is only a guide:
 * values are full prices, coins and trade goods count as currency, everything else as items.
 */
export function treasureGuide(
  level: number,
  partySize: number,
  mode: TreasureMode,
  loot: TreasureLootItem[],
  attendingIds: string[] = [],
  distribution?: LootDistribution | null
): TreasureGuideResult {
  const row = TREASURE_BY_LEVEL[clampLevel(level) - 1]
  const targetTotal = mode === 'perPerson' ? row.perPerson * Math.max(1, partySize) : row.total

  let items = 0
  let currency = 0
  let fromQuest = 0
  let unvalued = 0
  for (const item of loot) {
    const recipients =
      attendingIds.length > 0 ? getItemRecipients(item.id, attendingIds, distribution).length : partySize
    const qty = Math.max(1, item.quantity ?? 1) * (item.isPerCharacter ? Math.max(1, recipients) : 1)
    const value = item.valueGP * qty
    if (item.isCurrency || item.isGood) currency += value
    else {
      items += value
      if (item.valueGP <= 0) unvalued++
    }
    if (item.fromQuest) fromQuest += value
  }
  const total = items + currency
  return {
    targetTotal,
    targetItems: targetTotal * TARGET_ITEM_SHARE,
    targetCurrency: targetTotal * (1 - TARGET_ITEM_SHARE),
    items,
    currency,
    total,
    fromQuest,
    unvalued,
    itemShare: total > 0 ? items / total : null,
  }
}

export interface QuestRewardComparison {
  level: number
  /** Flat loot for a regular session of this level, and the per-person equivalent. */
  sessionTotal: number
  perPerson: number
  /** The amount the offered gold is compared against, depending on how the quest pays. */
  benchmark: number
  /** Offered gold divided by the benchmark (1 = exactly a regular mission). */
  ratio: number
}

/** How a quest's gold reward compares with what a regular session of its level yields in loot. */
export function questRewardComparison(
  level: number,
  rewardType: 'party' | 'per_person',
  moneyGP: number
): QuestRewardComparison {
  const lvl = clampLevel(level)
  const row = TREASURE_BY_LEVEL[lvl - 1]
  const benchmark = rewardType === 'per_person' ? row.perPerson : row.total
  return { level: lvl, sessionTotal: row.total, perPerson: row.perPerson, benchmark, ratio: moneyGP / benchmark }
}
