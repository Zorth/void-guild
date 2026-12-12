import { query, mutation, internalMutation, QueryCtx } from './_generated/server'
import { v } from 'convex/values'
import { isAdmin } from './roles'
import { Doc, Id } from './_generated/dataModel'

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  enabled: false,
  browserPush: false,
  levelUp: true,
  newSession: true,
  newListing: true,
  newBet: true,
  betExpiring: true,
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

/**
 * Gets the notification preferences for the authenticated user.
 */
export const getNotificationPreferences = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) return null

    const user = await ctx.db
      .query('users')
      .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
      .first()

    if (!user || !user.notificationPreferences) {
      return DEFAULT_NOTIFICATION_PREFERENCES
    }

    return {
      enabled: user.notificationPreferences.enabled ?? false,
      browserPush: user.notificationPreferences.browserPush ?? false,
      levelUp: user.notificationPreferences.levelUp ?? true,
      newSession: user.notificationPreferences.newSession ?? true,
      newListing: user.notificationPreferences.newListing ?? true,
      newBet: user.notificationPreferences.newBet ?? true,
      betExpiring: user.notificationPreferences.betExpiring ?? true,
    }
  },
})

/**
 * Updates the notification preferences for the authenticated user.
 */
export const updateNotificationPreferences = mutation({
  args: {
    enabled: v.boolean(),
    browserPush: v.optional(v.boolean()),
    levelUp: v.optional(v.boolean()),
    newSession: v.optional(v.boolean()),
    newListing: v.optional(v.boolean()),
    newBet: v.optional(v.boolean()),
    betExpiring: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) throw new Error('Not authenticated')

    const user = await ctx.db
      .query('users')
      .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
      .first()

    const preferences = {
      enabled: args.enabled,
      browserPush: args.browserPush ?? false,
      levelUp: args.levelUp ?? true,
      newSession: args.newSession ?? true,
      newListing: args.newListing ?? true,
      newBet: args.newBet ?? true,
      betExpiring: args.betExpiring ?? true,
    }

    if (user) {
      await ctx.db.patch(user._id, {
        notificationPreferences: preferences,
      })
    } else {
      await ctx.db.insert('users', {
        userId: identity.subject,
        isAdmin: false,
        isGM: false,
        name: identity.name,
        notificationPreferences: preferences,
      })
    }

    return preferences
  },
})

const FEED_CACHE_KEY = 'notificationFeed'

/**
 * Rebuilds the user-independent part of the notification feed (latest unlocked sessions, active listings,
 * open and running bets). Run by cron so subscribers do not re-read large session documents on every edit.
 */
export const refreshNotificationFeedCache = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rawSessions = await ctx.db
      .query('sessions')
      .withIndex('by_locked', (q) => q.eq('locked', false))
      .order('desc')
      .take(10)

    const sessions = await Promise.all(
      rawSessions.map(async (s) => {
        const world = await ctx.db.get(s.world)
        const quest = s.questId ? await ctx.db.get(s.questId) : null
        return {
          _id: s._id,
          worldName: world?.name || 'Unknown World',
          date: s.date,
          system: s.system,
          isIntro: s.isIntro ?? false,
          questName: quest?.name || null,
          owner: s.owner,
          isPrivate: s.isPrivate ?? false,
          characterIds: s.characters,
          _creationTime: s._creationTime,
        }
      })
    )

    const rawListings = await ctx.db
      .query('blackVoidListings')
      .withIndex('by_status', (q) => q.eq('status', 'active'))
      .order('desc')
      .take(10)
    const listings = await Promise.all(
      rawListings.map(async (l) => {
        const seller = await ctx.db.get(l.characterId)
        return {
          _id: l._id,
          name: l.name,
          type: l.type,
          startingBid: l.startingBid,
          buyoutPrice: l.buyoutPrice,
          sellerName: seller?.name || 'Unknown',
          characterId: l.characterId,
          _creationTime: l._creationTime,
        }
      })
    )

    const rawPendingBets = await ctx.db
      .query('blackVoidBets')
      .withIndex('by_status', (q) => q.eq('status', 'pending'))
      .order('desc')
      .take(25)
    const pendingBets = await Promise.all(
      rawPendingBets.map(async (b) => {
        const sender = await ctx.db.get(b.senderCharacterId)
        const target = b.targetCharacterId ? await ctx.db.get(b.targetCharacterId) : null
        return {
          _id: b._id,
          senderCharacterId: b.senderCharacterId,
          senderName: sender?.name || 'Unknown',
          targetCharacterId: b.targetCharacterId,
          targetName: target?.name || null,
          wagerAmount: b.wagerAmount,
          deathrollValue: b.deathrollValue,
          _creationTime: b._creationTime,
        }
      })
    )

    const rawAcceptedBets = await ctx.db
      .query('blackVoidBets')
      .withIndex('by_status', (q) => q.eq('status', 'accepted'))
      .take(30)
    const acceptedBets = await Promise.all(
      rawAcceptedBets.map(async (b) => {
        const sender = await ctx.db.get(b.senderCharacterId)
        const acceptedBy = b.acceptedByCharacterId ? await ctx.db.get(b.acceptedByCharacterId) : null
        const currentTurn = b.currentTurnCharacterId ? await ctx.db.get(b.currentTurnCharacterId) : null
        return {
          _id: b._id,
          senderCharacterId: b.senderCharacterId,
          senderName: sender?.name || null,
          acceptedByCharacterId: b.acceptedByCharacterId,
          acceptedByName: acceptedBy?.name || null,
          currentTurnCharacterId: b.currentTurnCharacterId,
          currentTurnName: currentTurn?.name || null,
          wagerAmount: b.wagerAmount,
          currentRollMax: b.currentRollMax,
          turnDeadline: b.turnDeadline,
          updatedAt: b.updatedAt,
          createdAt: b.createdAt,
        }
      })
    )

    // Slim lock-state list backing sessions.listUserJoinedSessions (session-closed toast).
    const unlockedForJoined = await ctx.db
      .query('sessions')
      .withIndex('by_locked', (q) => q.eq('locked', false))
      .take(200)
    const recentLocked = await ctx.db
      .query('sessions')
      .withIndex('by_locked', (q) => q.eq('locked', true))
      .order('desc')
      .take(15)
    const joinedSessions = [...unlockedForJoined, ...recentLocked].map((s) => ({
      _id: s._id,
      locked: s.locked,
      world: s.world,
      date: s.date,
      characterIds: s.characters,
    }))

    const payload = { sessions, listings, pendingBets, acceptedBets, joinedSessions }
    const cache = await ctx.db
      .query('feedCache')
      .withIndex('by_key', (q) => q.eq('key', FEED_CACHE_KEY))
      .first()
    if (!cache) {
      await ctx.db.insert('feedCache', { key: FEED_CACHE_KEY, payload })
      return
    }
    if (JSON.stringify(cache.payload) !== JSON.stringify(payload)) {
      await ctx.db.patch(cache._id, { payload })
    }
  },
})

/**
 * Reactive query for real-time notification listener on client.
 * Returns latest active sessions, active market listings, pending bets, and expiring bets.
 * Reads the cron-built shared feed (refreshNotificationFeedCache) plus the caller's own characters.
 */
export const getNotificationFeed = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    const empty = { sessions: [], listings: [], pendingBets: [], expiringBets: [] }
    if (!identity) return empty

    const cache = await ctx.db
      .query('feedCache')
      .withIndex('by_key', (q) => q.eq('key', FEED_CACHE_KEY))
      .first()
    if (!cache) return empty
    const shared = cache.payload as {
      sessions: Array<{
        _id: Id<'sessions'>; worldName: string; date?: number; system: string; isIntro: boolean
        questName: string | null; owner: string; isPrivate: boolean; characterIds: Id<'characters'>[]; _creationTime: number
      }>
      listings: Array<{
        _id: Id<'blackVoidListings'>; name: string; type: string; startingBid?: number; buyoutPrice?: number
        sellerName: string; characterId: Id<'characters'>; _creationTime: number
      }>
      pendingBets: Array<{
        _id: Id<'blackVoidBets'>; senderCharacterId: Id<'characters'>; senderName: string
        targetCharacterId?: Id<'characters'>; targetName: string | null; wagerAmount: number
        deathrollValue?: number; _creationTime: number
      }>
      acceptedBets: Array<{
        _id: Id<'blackVoidBets'>; senderCharacterId: Id<'characters'>; senderName: string | null
        acceptedByCharacterId?: Id<'characters'>; acceptedByName: string | null
        currentTurnCharacterId?: Id<'characters'>; currentTurnName: string | null
        wagerAmount: number; currentRollMax?: number; turnDeadline?: number; updatedAt?: number; createdAt: number
      }>
    }

    const userChars = await ctx.db
      .query('characters')
      .withIndex('by_userId', (q) => q.eq('userId', identity.subject))
      .take(100)
    const userCharIds = new Set(userChars.map((c) => c._id.toString()))
    const userCharMap = new Map(userChars.map((c) => [c._id.toString(), c]))
    const isAdminUser = await isAdmin(ctx)

    const sessions = shared.sessions
      .filter((s) => {
        if (!s.isPrivate) return true
        if (isAdminUser) return true
        if (s.owner === identity.subject) return true
        return s.characterIds.some((cid) => userCharIds.has(cid.toString()))
      })
      .map(({ isPrivate: _isPrivate, characterIds: _characterIds, ...rest }) => rest)

    const listings = shared.listings.map((l) => ({
      ...l,
      isOwnListing: userCharIds.has(l.characterId.toString()),
    }))

    const pendingBets = shared.pendingBets
      .filter((b) => {
        const isTarget = b.targetCharacterId ? userCharIds.has(b.targetCharacterId.toString()) : false
        const isSender = userCharIds.has(b.senderCharacterId.toString())
        const isOpenChallenge = !b.targetCharacterId && !isSender
        return isTarget || isOpenChallenge
      })
      .map((b) => ({
        _id: b._id,
        senderName: b.senderName,
        targetName: b.targetName,
        targetCharacterId: b.targetCharacterId,
        wagerAmount: b.wagerAmount,
        deathrollValue: b.deathrollValue,
        isDirect: b.targetCharacterId ? userCharIds.has(b.targetCharacterId.toString()) : false,
        _creationTime: b._creationTime,
      }))

    const now = Date.now()
    const expiringBets = shared.acceptedBets
      .filter((b) => {
        const senderIsUser = userCharIds.has(b.senderCharacterId.toString())
        const acceptedIsUser = b.acceptedByCharacterId ? userCharIds.has(b.acceptedByCharacterId.toString()) : false
        if (!senderIsUser && !acceptedIsUser) return false
        const deadline = b.turnDeadline || (b.updatedAt || b.createdAt) + TWENTY_FOUR_HOURS_MS
        const timeLeftMs = deadline - now
        const isUserTurn = b.currentTurnCharacterId ? userCharIds.has(b.currentTurnCharacterId.toString()) : false
        return timeLeftMs > 0 && timeLeftMs <= 60 * 60 * 1000 && isUserTurn
      })
      .map((b) => {
        const deadline = b.turnDeadline || (b.updatedAt || b.createdAt) + TWENTY_FOUR_HOURS_MS
        const myChar = b.currentTurnCharacterId ? userCharMap.get(b.currentTurnCharacterId.toString()) : null
        const opponentName =
          b.senderCharacterId === b.currentTurnCharacterId
            ? b.acceptedByName || 'Opponent'
            : b.senderName || 'Opponent'
        return {
          _id: b._id,
          characterName: myChar?.name || b.currentTurnName || 'Your Character',
          opponentName,
          wagerAmount: b.wagerAmount,
          timeLeftMinutes: Math.max(1, Math.round((deadline - now) / 60000)),
          turnDeadline: deadline,
          currentRollMax: b.currentRollMax,
        }
      })

    return { sessions, listings, pendingBets, expiringBets }
  },
})
