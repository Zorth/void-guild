/** How many downtime activities a character can save up. */
export const MAX_BANKED_DOWNTIME = 3

/**
 * Arriving on time earns 1 downtime activity (earned = true). Anyone, on time or not, may spend any of
 * what they have; whatever is left is kept, capped at MAX_BANKED_DOWNTIME. Anything over the cap is
 * wasted. A late character earns nothing new but can still spend what they had saved.
 */
export function resolveDowntime(bankedBefore: number, earned: boolean, spentWanted: number) {
  const available = bankedBefore + (earned ? 1 : 0)
  const spent = Math.min(available, Math.max(0, Math.floor(spentWanted)))
  const remaining = available - spent
  const kept = Math.min(MAX_BANKED_DOWNTIME, remaining)
  return { available, spent, kept, wasted: remaining - kept }
}

export type Proficiency = 'trained' | 'expert' | 'master' | 'legendary'
export const PROFICIENCIES: Proficiency[] = ['trained', 'expert', 'master', 'legendary']

/** Earn Income table (wiki: _META/_earnincome). Amounts are in copper; 1 gp = 10 sp = 100 cp. */
interface EarnIncomeRow {
  dc: number
  failed: number
  trained: number
  expert: number
  master: number
  legendary: number
}
const EI = (dc: number, failed: number, trained: number, expert: number, master: number, legendary: number): EarnIncomeRow =>
  ({ dc, failed, trained, expert, master, legendary })

export const EARN_INCOME_TABLE: EarnIncomeRow[] = [
  EI(14, 1, 5, 5, 5, 5), // task level 0
  EI(15, 2, 20, 20, 20, 20),
  EI(16, 4, 30, 30, 30, 30),
  EI(18, 8, 50, 50, 50, 50),
  EI(19, 10, 70, 80, 80, 80),
  EI(20, 20, 90, 100, 100, 100),
  EI(22, 30, 150, 200, 200, 200),
  EI(23, 40, 200, 250, 250, 250),
  EI(24, 50, 250, 300, 300, 300),
  EI(26, 60, 300, 400, 400, 400),
  EI(27, 70, 400, 500, 600, 600),
  EI(28, 80, 500, 600, 800, 800),
  EI(30, 90, 600, 800, 1000, 1000),
  EI(31, 100, 700, 1000, 1500, 1500),
  EI(32, 150, 800, 1500, 2000, 2000),
  EI(34, 200, 1000, 2000, 2800, 2800),
  EI(35, 250, 1300, 2500, 3600, 4000),
  EI(36, 300, 1500, 3000, 4500, 5500),
  EI(38, 400, 2000, 4500, 7000, 9000),
  EI(39, 600, 3000, 6000, 10000, 13000),
  EI(40, 800, 4000, 7500, 15000, 20000), // task level 20
]
/** Critical success at task level 20 uses this row instead of level 21. */
const EARN_INCOME_CRIT_20: Record<Proficiency, number> = {
  trained: 5000,
  expert: 9000,
  master: 17500,
  legendary: 30000,
}

export interface EarnIncomeResult {
  taskLevel: number
  dc: number
  criticalSuccess: number
  success: number
  failure: number
}

/** Payouts in copper for a task level and the character's proficiency rank in the skill. */
export function earnIncome(taskLevel: number, proficiency: Proficiency): EarnIncomeResult {
  const level = Math.min(20, Math.max(0, Math.floor(taskLevel)))
  const row = EARN_INCOME_TABLE[level]
  return {
    taskLevel: level,
    dc: row.dc,
    criticalSuccess: level >= 20 ? EARN_INCOME_CRIT_20[proficiency] : EARN_INCOME_TABLE[level + 1][proficiency],
    success: row[proficiency],
    failure: row.failed,
  }
}

/** Learn a Spell table (wiki: _META/_learnspell). Price in gp, typical DC for a common spell. */
export const LEARN_SPELL_TABLE = [
  { level: 1, label: '1st or cantrip', priceGP: 2, dc: 15 },
  { level: 2, label: '2nd', priceGP: 6, dc: 18 },
  { level: 3, label: '3rd', priceGP: 16, dc: 20 },
  { level: 4, label: '4th', priceGP: 36, dc: 23 },
  { level: 5, label: '5th', priceGP: 70, dc: 26 },
  { level: 6, label: '6th', priceGP: 140, dc: 28 },
  { level: 7, label: '7th', priceGP: 300, dc: 31 },
  { level: 8, label: '8th', priceGP: 650, dc: 34 },
  { level: 9, label: '9th', priceGP: 1500, dc: 36 },
  { level: 10, label: '10th', priceGP: 7000, dc: 41 },
]

export type SpellRarity = 'common' | 'uncommon' | 'rare'
/** Uncommon is +2 DC, rare +5 DC (the Voidmaster may still adjust). */
export const RARITY_DC_BONUS: Record<SpellRarity, number> = { common: 0, uncommon: 2, rare: 5 }

/** "1 gp, 5 sp" style label for an amount in copper. */
export function formatCopper(cp: number): string {
  const gp = Math.floor(cp / 100)
  const sp = Math.floor((cp % 100) / 10)
  const c = cp % 10
  const parts = [gp && `${gp.toLocaleString('en-US')} gp`, sp && `${sp} sp`, c && `${c} cp`].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : '0 cp'
}
