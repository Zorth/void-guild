import { query, mutation, MutationCtx, QueryCtx } from './_generated/server'
import { v } from 'convex/values'
import { Doc, Id } from './_generated/dataModel'
import { isAdmin } from './roles'
import { MAX_BANKED_DOWNTIME, resolveDowntime } from './downtimeHelpers'

async function requireSessionManager(ctx: QueryCtx | MutationCtx, session: Doc<'sessions'>) {
  const identity = await ctx.auth.getUserIdentity()
  if (!identity) throw new Error('Not authenticated')
  if (identity.subject !== session.owner && !(await isAdmin(ctx))) {
    throw new Error('Only the Voidmaster can manage downtime')
  }
}

/** Voidmaster view: every participant of the session with their downtime state. */
export const getSessionDowntime = query({
  args: { sessionId: v.id('sessions') },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId)
    if (!session) return null
    await requireSessionManager(ctx, session)

    const ids: { id: Id<'characters'>; isGM: boolean }[] = (session.characters || [])
      .filter((id) => id !== session.gmCharacter)
      .map((id) => ({ id, isGM: false }))
    if (session.gmCharacter) ids.push({ id: session.gmCharacter, isGM: true })

    const rows = await Promise.all(
      ids.map(async ({ id, isGM }) => {
        const [character, record] = await Promise.all([
          ctx.db.get(id),
          ctx.db
            .query('downtimeRecords')
            .withIndex('by_session_and_character', (q) => q.eq('sessionId', args.sessionId).eq('characterId', id))
            .unique(),
        ])
        if (!character) return null
        return {
          characterId: id,
          name: character.name,
          level: character.lvl,
          isGM,
          bankedBefore: record ? record.bankedBefore : character.downtimeBanked ?? 0,
          record: record
            ? { earned: record.earned, spent: record.spent, kept: record.kept, wasted: record.wasted }
            : null,
        }
      })
    )
    return rows.filter((r): r is NonNullable<typeof r> => r !== null)
  },
})

/** Records (or re-records) what a character did with their downtime this session. */
export const setDowntime = mutation({
  args: {
    sessionId: v.id('sessions'),
    characterId: v.id('characters'),
    earned: v.boolean(),
    spent: v.number(),
  },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId)
    if (!session) throw new Error('Session not found')
    await requireSessionManager(ctx, session)
    const isParticipant =
      session.characters.includes(args.characterId) || session.gmCharacter === args.characterId
    if (!isParticipant) throw new Error('Character is not part of this session')

    const character = await ctx.db.get(args.characterId)
    if (!character) throw new Error('Character not found')
    const existing = await ctx.db
      .query('downtimeRecords')
      .withIndex('by_session_and_character', (q) =>
        q.eq('sessionId', args.sessionId).eq('characterId', args.characterId)
      )
      .unique()

    const bankedBefore = existing ? existing.bankedBefore : character.downtimeBanked ?? 0
    const { spent, kept, wasted } = resolveDowntime(bankedBefore, args.earned, args.spent)
    const fields = { earned: args.earned, spent, kept, wasted, bankedBefore }

    if (existing) {
      const isDiff =
        existing.earned !== fields.earned ||
        existing.spent !== fields.spent ||
        existing.kept !== fields.kept ||
        existing.wasted !== fields.wasted
      if (isDiff) await ctx.db.patch(existing._id, fields)
    } else await ctx.db.insert('downtimeRecords', { sessionId: args.sessionId, characterId: args.characterId, ...fields })

    if ((character.downtimeBanked ?? 0) !== kept) {
      await ctx.db.patch(args.characterId, { downtimeBanked: kept })
    }
  },
})

/** Undoes a recorded entry and restores the character's previous bank. */
export const clearDowntime = mutation({
  args: { sessionId: v.id('sessions'), characterId: v.id('characters') },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId)
    if (!session) throw new Error('Session not found')
    await requireSessionManager(ctx, session)
    const existing = await ctx.db
      .query('downtimeRecords')
      .withIndex('by_session_and_character', (q) =>
        q.eq('sessionId', args.sessionId).eq('characterId', args.characterId)
      )
      .unique()
    if (!existing) return
    await ctx.db.delete(existing._id)
    const character = await ctx.db.get(args.characterId)
    if (character && (character.downtimeBanked ?? 0) !== existing.bankedBefore) {
      await ctx.db.patch(args.characterId, { downtimeBanked: existing.bankedBefore })
    }
  },
})

/** Owner-only totals shown in the character detail view. */
export const getCharacterDowntime = query({
  args: { characterId: v.id('characters') },
  handler: async (ctx, args) => {
    const character = await ctx.db.get(args.characterId)
    if (!character) return null
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) return null
    if (identity.subject !== character.userId && !(await isAdmin(ctx))) return null

    const records = await ctx.db
      .query('downtimeRecords')
      .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
      .take(1000)

    let spentActions = 0
    let sessionsSpent = 0
    let sessionsKept = 0
    let sessionsLate = 0
    let wasted = 0
    for (const r of records) {
      spentActions += r.spent
      wasted += r.wasted
      if (!r.earned) sessionsLate++
      if (r.spent > 0) sessionsSpent++
      else if (r.earned) sessionsKept++
    }
    return {
      banked: character.downtimeBanked ?? 0,
      max: MAX_BANKED_DOWNTIME,
      spentActions,
      sessionsSpent,
      sessionsKept,
      sessionsLate,
      wasted,
      sessionsTracked: records.length,
    }
  },
})
