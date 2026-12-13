import { query, mutation } from './_generated/server'
import { v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'

/** The report is only available during December, and always covers that calendar year (UTC). */
function reportYear(now = Date.now()): number | null {
  const d = new Date(now)
  return d.getUTCMonth() === 11 ? d.getUTCFullYear() : null
}

const ARCHETYPE_PRIORITY = ['roleplay', 'tactics', 'clutch', 'gm', 'heroic'] as const
const MAX_TIES = 5

/** Keys with the highest count; every tied key is returned so ties are never hidden. */
function topEntries<K>(counts: Map<K, number>): { keys: K[]; count: number } {
  let count = 0
  let keys: K[] = []
  for (const [key, n] of counts) {
    if (n > count) {
      count = n
      keys = [key]
    } else if (n === count && n > 0) {
      keys.push(key)
    }
  }
  return { keys, count }
}

/** Most common value (case-insensitive), displayed with the casing it was most often written in. */
function mostCommon(values: (string | undefined)[]) {
  const groups = new Map<string, { count: number; spellings: Map<string, number> }>()
  for (const raw of values) {
    const text = raw?.trim()
    if (!text) continue
    const key = text.toLowerCase()
    const group = groups.get(key) ?? { count: 0, spellings: new Map() }
    group.count += 1
    group.spellings.set(text, (group.spellings.get(text) ?? 0) + 1)
    groups.set(key, group)
  }
  let best: { key: string; count: number; spellings: Map<string, number> } | null = null
  for (const [key, group] of groups) {
    if (!best || group.count > best.count || (group.count === best.count && key < best.key)) {
      best = { key, ...group }
    }
  }
  if (!best) return null
  const [name] = [...best.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  return { name, count: best.count }
}

/** Cheap query (one user document) used by the home page prompt and banner. */
export const getPromptState = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    const year = reportYear()
    if (!identity || year === null) return { available: false as const }
    const user = await ctx.db
      .query('users')
      .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
      .first()
    const response = user?.guildReportResponse
    return {
      available: true as const,
      year,
      answered: response?.year === year,
    }
  },
})

export const respondToPrompt = mutation({
  args: { choice: v.union(v.literal('viewed'), v.literal('declined')) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    const year = reportYear()
    if (!identity || year === null) return
    const user = await ctx.db
      .query('users')
      .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
      .first()
    if (!user) return
    const current = user.guildReportResponse
    // Viewing the report overrides an earlier "no", but a later "no" never erases a view.
    if (current?.year === year && (current.choice === args.choice || current.choice === 'viewed')) return
    await ctx.db.patch(user._id, { guildReportResponse: { year, choice: args.choice } })
  },
})

export const getGuildReport = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    const year = reportYear()
    if (!identity || year === null) return null
    const me = identity.subject
    const start = Date.UTC(year, 0, 1)
    const end = Date.UTC(year + 1, 0, 1)

    // Finished sessions of the year. Sessions without a date fall back to their creation time.
    const dated = await ctx.db
      .query('sessions')
      .withIndex('by_date', (q) => q.gte('date', start).lt('date', end))
      .take(5000)
    const undated = await ctx.db
      .query('sessions')
      .withIndex('by_date', (q) => q.eq('date', undefined))
      .take(500)
    const sessions = [
      ...dated,
      ...undated.filter((s) => s._creationTime >= start && s._creationTime < end),
    ].filter((s) => s.locked)

    // Player characters per session (the GM character is never a player), resolved to owners once each.
    const characterCache = new Map<Id<'characters'>, Doc<'characters'> | null>()
    const getCharacter = async (id: Id<'characters'>) => {
      if (!characterCache.has(id)) characterCache.set(id, await ctx.db.get(id))
      return characterCache.get(id) ?? null
    }
    const playerChars = new Map<Id<'sessions'>, Doc<'characters'>[]>()
    const sessionsByUser = new Map<string, number>()
    for (const s of sessions) {
      const chars: Doc<'characters'>[] = []
      for (const id of s.characters) {
        if (id === s.gmCharacter) continue
        const c = await getCharacter(id)
        if (c) chars.push(c)
      }
      playerChars.set(s._id, chars)
      for (const owner of new Set(chars.map((c) => c.userId))) {
        sessionsByUser.set(owner, (sessionsByUser.get(owner) ?? 0) + 1)
      }
    }

    // --- Personal: sessions played and percentile among everyone who played this year.
    const mySessions = sessions.filter((s) => playerChars.get(s._id)?.some((c) => c.userId === me))
    const sessionsPlayed = mySessions.length
    const playersTotal = sessionsByUser.size
    let topPercent: number | null = null
    if (sessionsPlayed > 0) {
      const ahead = [...sessionsByUser.values()].filter((n) => n > sessionsPlayed).length
      topPercent = Math.max(1, Math.ceil(((ahead + 1) / playersTotal) * 100))
    }

    // --- Personal: characters made, XP gained, favourite character.
    const myCharacters = await ctx.db
      .query('characters')
      .withIndex('by_userId', (q) => q.eq('userId', me))
      .take(200)
    const myIds = new Set<Id<'characters'>>(myCharacters.map((c) => c._id))
    const charactersMade = myCharacters.filter((c) => c._creationTime >= start && c._creationTime < end).length

    const xpByChar = new Map<Id<'characters'>, number>()
    for (const s of sessions) {
      for (const gain of s.xpGains ?? []) {
        if (myIds.has(gain.characterId)) {
          xpByChar.set(gain.characterId, (xpByChar.get(gain.characterId) ?? 0) + gain.xpGained)
        }
      }
    }
    const totalXp = [...xpByChar.values()].reduce((a, b) => a + b, 0)

    const sessionsByChar = new Map<Id<'characters'>, number>()
    for (const s of mySessions) {
      for (const c of playerChars.get(s._id) ?? []) {
        if (c.userId === me) sessionsByChar.set(c._id, (sessionsByChar.get(c._id) ?? 0) + 1)
      }
    }
    const favourite = myCharacters
      .filter((c) => sessionsByChar.has(c._id))
      .sort(
        (a, b) =>
          (sessionsByChar.get(b._id) ?? 0) - (sessionsByChar.get(a._id) ?? 0) ||
          (xpByChar.get(b._id) ?? 0) - (xpByChar.get(a._id) ?? 0) ||
          a.name.localeCompare(b.name),
      )[0]
    const favouriteCharacter = favourite
      ? {
          name: favourite.name,
          ancestry: favourite.ancestry ?? null,
          class: favourite.class ?? null,
          avatarUrl: favourite.cosmetics?.avatarUrl ?? null,
          sessions: sessionsByChar.get(favourite._id) ?? 0,
          xp: xpByChar.get(favourite._id) ?? 0,
        }
      : null

    // --- Personal: best companion(s), the other players shared the most sessions with.
    const companionCounts = new Map<string, number>()
    for (const s of mySessions) {
      const others = new Set((playerChars.get(s._id) ?? []).map((c) => c.userId))
      others.delete(me)
      for (const other of others) companionCounts.set(other, (companionCounts.get(other) ?? 0) + 1)
    }
    const topCompanions = topEntries(companionCounts)
    const companions = []
    for (const userId of topCompanions.keys.slice(0, MAX_TIES)) {
      const user = await ctx.db
        .query('users')
        .withIndex('by_userId', (q) => q.eq('userId', userId))
        .first()
      companions.push({
        name: user?.name ?? user?.username ?? 'A fellow adventurer',
        imageUrl: user?.imageUrl ?? null,
      })
    }

    // --- Personal: most visited world(s).
    const worldCounts = new Map<Id<'worlds'>, number>()
    for (const s of mySessions) worldCounts.set(s.world, (worldCounts.get(s.world) ?? 0) + 1)
    const topWorlds = topEntries(worldCounts)
    const worlds = []
    for (const id of topWorlds.keys.slice(0, MAX_TIES)) {
      const world = await ctx.db.get(id)
      if (world) worlds.push({ name: world.name, emblemUrl: world.emblemUrl ?? null })
    }

    // --- Personal: archetype from commendations received this year.
    const commendCounts = new Map<string, number>()
    for (const charId of myIds) {
      const received = await ctx.db
        .query('commendations')
        .withIndex('by_toCharacter', (q) => q.eq('toCharacterId', charId))
        .take(1000)
      for (const c of received) {
        if (c._creationTime >= start && c._creationTime < end) {
          commendCounts.set(c.category, (commendCounts.get(c.category) ?? 0) + 1)
        }
      }
    }
    const totalCommends = [...commendCounts.values()].reduce((a, b) => a + b, 0)
    const topCommend = topEntries(commendCounts)
    const archetypes = ARCHETYPE_PRIORITY.filter((k) => topCommend.keys.includes(k))

    // --- Guild-wide stats.
    const guildCharacters = await ctx.db
      .query('characters')
      .withIndex('by_creation_time', (q) => q.gte('_creationTime', start).lt('_creationTime', end))
      .take(5000)
    const count = <T,>(items: T[], pick: (item: T) => boolean) => items.filter(pick).length
    const topAncestry = mostCommon(guildCharacters.map((c) => c.ancestry))
    const topClass = mostCommon(guildCharacters.map((c) => c.class))

    const dbUser = await ctx.db
      .query('users')
      .withIndex('by_userId', (q) => q.eq('userId', me))
      .first()

    return {
      year,
      playerName: dbUser?.name ?? dbUser?.username ?? identity.name ?? 'Adventurer',
      sessionsPlayed,
      playersTotal,
      topPercent,
      charactersMade,
      totalXp,
      favouriteCharacter,
      companions,
      companionSessions: topCompanions.count,
      worlds,
      worldSessions: topWorlds.count,
      archetypes,
      totalCommends,
      guild: {
        characters: guildCharacters.length,
        sessions: sessions.length,
        systems: {
          sessions: { PF: count(sessions, (s) => s.system === 'PF'), DnD: count(sessions, (s) => s.system === 'DnD') },
          characters: {
            PF: count(guildCharacters, (c) => c.system === 'PF'),
            DnD: count(guildCharacters, (c) => c.system === 'DnD'),
          },
        },
        popular: topAncestry || topClass ? { ancestry: topAncestry, class: topClass } : null,
      },
    }
  },
})
