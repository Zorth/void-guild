import { query, mutation, action, internalMutation, QueryCtx } from './_generated/server'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { Doc, Id } from './_generated/dataModel'
import { isAdmin } from './roles'
import { computeLootShares } from './lootDistribution'
import { adjustCharacterMoney, parseGpAmount } from './moneyHelpers'
import { calculateVoidReward } from './voidObjectives'

// Helper function to decorate a listing with character info
async function decorateListing(ctx: QueryCtx, listing: Doc<'blackVoidListings'>) {
    const seller = await ctx.db.get(listing.characterId)
    let winningBidder: Doc<'characters'> | null = null
    if (listing.winningBidderCharacterId) {
        winningBidder = await ctx.db.get(listing.winningBidderCharacterId)
    }

    // Count total bids
    const bids = await ctx.db
        .query('blackVoidBids')
        .withIndex('by_listingId', (q) => q.eq('listingId', listing._id))
        .collect()

    return {
        ...listing,
        sellerName: seller?.name || 'Unknown Character',
        sellerLevel: seller?.lvl || 1,
        sellerClass: seller?.class,
        sellerAncestry: seller?.ancestry,
        sellerUserId: seller?.userId || null,
        winningBidderName: winningBidder?.name || null,
        totalBids: bids.length,
    }
}

export const getUserCharacters = query({
    args: {
        system: v.optional(v.union(v.literal('PF'), v.literal('DnD'))),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) return []

        let charactersQuery = ctx.db
            .query('characters')
            .withIndex('by_userId', (q) => q.eq('userId', user.subject))

        if (args.system) {
            charactersQuery = charactersQuery.filter(
                (q) => q.eq(q.field('system'), args.system)
            )
        }

        let characters = await charactersQuery.collect()

        return await Promise.all(
            characters.map(async (char) => {
                const details = await ctx.db
                    .query('characterDetails')
                    .withIndex('by_characterId', (q) => q.eq('characterId', char._id))
                    .first()

                let money: {
                    cp: number
                    sp: number
                    gp: number
                    pp: number
                    totalInGold: number
                } | null = null

                if (details?.money) {
                    const cp = details.money.cp || 0
                    const sp = details.money.sp || 0
                    const gp = details.money.gp || 0
                    const pp = details.money.pp || 0
                    const totalInGold =
                        details.money.totalInGold !== undefined
                            ? details.money.totalInGold
                            : Math.round((gp + pp * 10 + sp / 10 + cp / 100) * 100) / 100

                    money = {
                        cp,
                        sp,
                        gp,
                        pp,
                        totalInGold,
                    }
                }

                return {
                    ...char,
                    money,
                }
            })
        )
    },
})

const PENDING_LOOT_CACHE_KEY = 'pendingLootCharacters'

/**
 * Recomputes which characters have an unclaimed money cut/adjustment from locked sessions and stores the
 * ids in leaderboardCache (orderedCharacterIds is used as a plain id set here). Only writes on change.
 * Runs from a cron and is scheduled right after claims and session lock changes.
 */
export const refreshPendingLootCache = internalMutation({
    args: {},
    handler: async (ctx) => {
        const pending = new Set<Id<'characters'>>()
        const sessions = ctx.db.query('sessions').withIndex('by_locked', (q) => q.eq('locked', true))

        for await (const sess of sessions) {
            const attendees = Array.isArray(sess.characters) ? sess.characters : []
            if (attendees.length === 0) continue
            const lootList = sess.loot || []
            const lootShares = computeLootShares(lootList, attendees as string[], sess.lootDistribution)

            for (const charId of attendees) {
                if (pending.has(charId)) continue
                const sharePerPlayer = lootShares.shares[charId] ?? 0
                const userClaimedValue = lootList.reduce((sum, item) => {
                    if (item.isCurrency) return sum
                    const val = item.isGood ? item.valueGP : item.valueGP / 2
                    const claimedList = item.claimedByCharacters && item.claimedByCharacters.length > 0
                        ? item.claimedByCharacters
                        : (item.claimedBy ? [item.claimedBy] : [])
                    return sum + val * claimedList.filter((id) => id === charId).length
                }, 0)
                const currentNetMoneyGP = Math.round((sharePerPlayer - userClaimedValue) * 100) / 100

                const claimedLog = await ctx.db
                    .query('sessionClaimedLogs')
                    .withIndex('by_session_character', (q) => q.eq('sessionId', sess._id).eq('characterId', charId))
                    .first()
                const pendingAdjustment = claimedLog
                    ? Math.round((currentNetMoneyGP - claimedLog.claimedMoneyAmount) * 100) / 100
                    : currentNetMoneyGP
                if (Math.abs(pendingAdjustment) > 0.001) pending.add(charId)
            }
        }

        const orderedCharacterIds = [...pending].sort()
        const cache = await ctx.db
            .query('leaderboardCache')
            .withIndex('by_key', (q) => q.eq('key', PENDING_LOOT_CACHE_KEY))
            .first()
        if (!cache) {
            await ctx.db.insert('leaderboardCache', { key: PENDING_LOOT_CACHE_KEY, orderedCharacterIds })
            return
        }
        const unchanged =
            cache.orderedCharacterIds.length === orderedCharacterIds.length &&
            [...cache.orderedCharacterIds].sort().every((id, idx) => id === orderedCharacterIds[idx])
        if (!unchanged) await ctx.db.patch(cache._id, { orderedCharacterIds })
    },
})

export const getUserBlackVoidNotifications = query({
    args: {},
    handler: async (ctx) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) {
            return {
                hasAnyPendingAction: false,
                characters: {} as Record<string, { hasPendingLog: boolean; hasPendingBet: boolean; hasAnyPending: boolean }>,
            }
        }

        const characters = await ctx.db
            .query('characters')
            .withIndex('by_userId', (q) => q.eq('userId', user.subject))
            .collect()

        if (characters.length === 0) {
            return {
                hasAnyPendingAction: false,
                characters: {},
            }
        }

        // Pre-fetch global active bets to check whose turn it is
        const activeBets = await ctx.db
            .query('blackVoidBets')
            .withIndex('by_status', (q) => q.eq('status', 'accepted'))
            .collect()

        // Precomputed set of characters with unclaimed session loot/money (see refreshPendingLootCache);
        // avoids loading every locked session for every subscriber.
        const pendingLootCache = await ctx.db
            .query('leaderboardCache')
            .withIndex('by_key', (q) => q.eq('key', PENDING_LOOT_CACHE_KEY))
            .first()
        const pendingLootCharacterIds = new Set<string>(pendingLootCache?.orderedCharacterIds ?? [])

        const charStatusMap: Record<string, { hasPendingLog: boolean; hasPendingBet: boolean; hasAnyPending: boolean }> = {}
        let userHasAnyPending = false

        for (const char of characters) {
            let hasPendingLog = false
            let hasPendingBet = false

            // --- 1. BETTING CHECKS ---
            // A. Incoming pending direct challenge invitations
            const receivedPendingBet = await ctx.db
                .query('blackVoidBets')
                .withIndex('by_targetCharacterId_and_status', (q) =>
                    q.eq('targetCharacterId', char._id).eq('status', 'pending')
                )
                .first()

            if (receivedPendingBet) {
                hasPendingBet = true
            }

            // B. Active matches where it is this character's turn
            if (!hasPendingBet) {
                const isMyTurn = activeBets.some(
                    (b) =>
                        (b.senderCharacterId === char._id || b.acceptedByCharacterId === char._id) &&
                        b.currentTurnCharacterId === char._id
                )
                if (isMyTurn) {
                    hasPendingBet = true
                }
            }

            // --- 2. LOG CHECKS ---
            // A. Sold items created by this character awaiting seller claim
            const createdListings = await ctx.db
                .query('blackVoidListings')
                .withIndex('by_characterId', (q) => q.eq('characterId', char._id))
                .collect()

            for (const item of createdListings) {
                if (item.type === 'item' && item.status === 'completed' && item.winningAmount && !item.sellerClaimed) {
                    hasPendingLog = true
                    break
                }
            }

            // B. Won items awaiting buyer claim
            if (!hasPendingLog) {
                const wonListings = await ctx.db
                    .query('blackVoidListings')
                    .withIndex('by_winningBidderCharacterId', (q) => q.eq('winningBidderCharacterId', char._id))
                    .collect()

                for (const item of wonListings) {
                    if (item.status === 'completed' && !item.buyerClaimed) {
                        hasPendingLog = true
                        break
                    }
                }
            }

            // C. Sponsored quest reimbursements or payments to adventurers
            if (!hasPendingLog) {
                const characterQuests = await ctx.db
                    .query('quests')
                    .withIndex('by_characterId', (q) => q.eq('characterId', char._id))
                    .collect()

                for (const quest of characterQuests) {
                    if (quest.isCompleted) {
                        if (quest.isSponsored && !quest.reimbursementClaimed) {
                            hasPendingLog = true
                            break
                        }
                        if (!quest.paymentClaimed) {
                            hasPendingLog = true
                            break
                        }
                    }
                }
            }

            // D. Guildmaster cut
            if (!hasPendingLog && char.rank === 'guildmaster') {
                const gmSessions = await ctx.db
                    .query('sessions')
                    .withIndex('by_guildmaster_cut', (q) => q.eq('guildmasterCut.characterId', char._id))
                    .collect()

                for (const sess of gmSessions) {
                    if (sess.guildmasterCut && !sess.guildmasterCut.claimed) {
                        hasPendingLog = true
                        break
                    }
                }
            }

            // E. Won bets ledger claim
            if (!hasPendingLog) {
                const wonBets = await ctx.db
                    .query('blackVoidBets')
                    .withIndex('by_winnerCharacterId', (q) => q.eq('winnerCharacterId', char._id))
                    .collect()

                for (const b of wonBets) {
                    if (b.status === 'completed' && !b.winnerClaimed) {
                        hasPendingLog = true
                        break
                    }
                }
            }

            // F. Lost bets ledger claim
            if (!hasPendingLog) {
                const lostBets = await ctx.db
                    .query('blackVoidBets')
                    .withIndex('by_loserCharacterId', (q) => q.eq('loserCharacterId', char._id))
                    .collect()

                for (const b of lostBets) {
                    if (b.status === 'completed' && !b.loserClaimed) {
                        hasPendingLog = true
                        break
                    }
                }
            }

            // G. Attended sessions money cuts / adjustments (precomputed)
            if (!hasPendingLog && pendingLootCharacterIds.has(char._id)) {
                hasPendingLog = true
            }

            // H. Void Objective (Community Objective) rewards awaiting claim
            if (!hasPendingLog) {
                const voidContribs = await ctx.db
                    .query('voidObjectiveContributions')
                    .withIndex('by_character', (q) => q.eq('characterId', char._id))
                    .take(50)

                for (const contrib of voidContribs) {
                    if (contrib.amount <= 0 && !contrib.rewardClaimed) continue
                    const objective = await ctx.db
                        .query('voidObjectives')
                        .withIndex('by_monthKey', (q) => q.eq('monthKey', contrib.monthKey))
                        .unique()
                    if (!objective) continue
                    // Rewards only become available once the objective's month has ended
                    if (objective.deadline > Date.now()) continue

                    let achievedTier = 0
                    if (objective.currentProgress >= objective.tier3Goal) achievedTier = 3
                    else if (objective.currentProgress >= objective.tier2Goal) achievedTier = 2
                    else if (objective.currentProgress >= objective.tier1Goal) achievedTier = 1

                    if (achievedTier > 0) {
                        if (!contrib.rewardClaimed || achievedTier > (contrib.claimedTier || 0)) {
                            hasPendingLog = true
                            break
                        }
                    }
                }
            }

            const hasAnyPending = hasPendingLog || hasPendingBet
            if (hasAnyPending) {
                userHasAnyPending = true
            }

            charStatusMap[char._id] = {
                hasPendingLog,
                hasPendingBet,
                hasAnyPending,
            }
        }

        return {
            hasAnyPendingAction: userHasAnyPending,
            characters: charStatusMap,
        }
    },
})

export const createItemListing = mutation({
    args: {
        characterId: v.id('characters'),
        name: v.string(),
        description: v.optional(v.string()),
        nethysUrl: v.optional(v.string()),
        startingBid: v.optional(v.number()),
        buyoutPrice: v.optional(v.number()),
        durationDays: v.optional(v.number()), // 1 to 30; optional for buyout-only listings (no expiry if omitted)
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) {
            throw new Error('Not authenticated')
        }

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject) {
            throw new Error('You do not own this character.')
        }

        if (!args.name.trim()) {
            throw new Error('Item name is required.')
        }

        const startingBid = args.startingBid !== undefined && args.startingBid > 0 ? args.startingBid : undefined
        const buyoutPrice = args.buyoutPrice !== undefined && args.buyoutPrice > 0 ? args.buyoutPrice : undefined

        if (startingBid === undefined && buyoutPrice === undefined) {
            throw new Error('Listing must have a starting bid, buyout price, or both.')
        }

        if (startingBid !== undefined && buyoutPrice !== undefined && buyoutPrice < startingBid) {
            throw new Error('Buyout price cannot be less than starting bid.')
        }

        // Buyout-only listings may omit a duration (stay listed until bought or cancelled); listings that accept bids must set one.
        if (startingBid !== undefined && args.durationDays === undefined) {
            throw new Error('Auction duration is required for listings that accept bids.')
        }
        const durationDays = args.durationDays !== undefined ? Math.max(1, Math.min(30, Math.floor(args.durationDays))) : undefined
        const expiresAt = durationDays !== undefined ? Date.now() + durationDays * 86400000 : undefined

        const listingId = await ctx.db.insert('blackVoidListings', {
            characterId: args.characterId,
            type: 'item',
            name: args.name.trim(),
            description: args.description?.trim(),
            nethysUrl: args.nethysUrl?.trim(),
            startingBid,
            buyoutPrice,
            durationDays,
            expiresAt,
            status: 'active',
            sellerClaimed: false,
            buyerClaimed: false,
        })

        await ctx.scheduler.runAfter(0, internal.blackVoidDiscord.notifyNewListing, { listingId })

        return listingId
    },
})

export const createServiceListing = mutation({
    args: {
        characterId: v.id('characters'),
        name: v.string(),
        description: v.optional(v.string()),
        nethysUrl: v.optional(v.string()),
        priceType: v.union(v.literal('percentage'), v.literal('flat'), v.literal('custom')),
        percentage: v.optional(v.number()),
        markupGp: v.optional(v.number()),
        priceDetails: v.optional(v.string()),
        minLevel: v.optional(v.number()),
        maxLevel: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) {
            throw new Error('Not authenticated')
        }

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject) {
            throw new Error('You do not own this character.')
        }

        if (!args.name.trim()) {
            throw new Error('Service name is required.')
        }

        const minLvl = args.minLevel !== undefined && args.minLevel >= 1
            ? Math.min(20, Math.max(1, Math.floor(args.minLevel)))
            : undefined

        let maxLvl = args.maxLevel !== undefined && args.maxLevel >= 1
            ? Math.min(20, Math.max(1, Math.floor(args.maxLevel)))
            : character.lvl

        if (maxLvl > character.lvl) {
            maxLvl = character.lvl
        }

        if (minLvl !== undefined && maxLvl !== undefined && minLvl > maxLvl) {
            throw new Error('Minimum level cannot exceed maximum level.')
        }

        const listingId = await ctx.db.insert('blackVoidListings', {
            characterId: args.characterId,
            type: 'service',
            name: args.name.trim(),
            description: args.description?.trim(),
            nethysUrl: args.nethysUrl?.trim(),
            priceType: args.priceType,
            percentage: args.percentage,
            markupGp: args.markupGp,
            priceDetails: args.priceDetails?.trim(),
            minLevel: minLvl,
            maxLevel: maxLvl,
            status: 'active',
            sellerClaimed: false,
            buyerClaimed: false,
        })

        await ctx.scheduler.runAfter(0, internal.blackVoidDiscord.notifyNewListing, { listingId })

        return listingId
    },
})

export const updateServiceListing = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
        name: v.string(),
        description: v.optional(v.string()),
        nethysUrl: v.optional(v.string()),
        priceType: v.union(v.literal('percentage'), v.literal('flat'), v.literal('custom')),
        percentage: v.optional(v.number()),
        markupGp: v.optional(v.number()),
        priceDetails: v.optional(v.string()),
        minLevel: v.optional(v.number()),
        maxLevel: v.optional(v.number()),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) {
            throw new Error('Not authenticated')
        }

        const listing = await ctx.db.get(args.listingId)
        if (!listing || listing.type !== 'service') {
            throw new Error('Service listing not found.')
        }

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject || listing.characterId !== args.characterId) {
            throw new Error('You do not own this service listing.')
        }

        if (!args.name.trim()) {
            throw new Error('Service name is required.')
        }

        const minLvl = args.minLevel !== undefined && args.minLevel >= 1
            ? Math.min(20, Math.max(1, Math.floor(args.minLevel)))
            : undefined

        let maxLvl = args.maxLevel !== undefined && args.maxLevel >= 1
            ? Math.min(20, Math.max(1, Math.floor(args.maxLevel)))
            : character.lvl

        if (maxLvl > character.lvl) {
            maxLvl = character.lvl
        }

        if (minLvl !== undefined && maxLvl !== undefined && minLvl > maxLvl) {
            throw new Error('Minimum level cannot exceed maximum level.')
        }

        await ctx.db.patch(args.listingId, {
            name: args.name.trim(),
            description: args.description?.trim(),
            nethysUrl: args.nethysUrl?.trim(),
            priceType: args.priceType,
            percentage: args.percentage,
            markupGp: args.markupGp,
            priceDetails: args.priceDetails?.trim(),
            minLevel: minLvl,
            maxLevel: maxLvl,
        })
    },
})

export function roundToTwoSigFigs(n: number): number {
    if (n <= 0) return 0
    const intVal = Math.round(n)
    if (intVal < 100) return intVal
    const digits = Math.floor(Math.log10(intVal)) + 1
    const scale = Math.pow(10, digits - 2)
    return Math.round(intVal / scale) * scale
}

export function getNextValidBid(currentBid: number): number {
    if (currentBid <= 0) return 1
    if (currentBid < 99) return currentBid + 1
    if (currentBid < 100) return 100
    const digits = Math.floor(Math.log10(currentBid)) + 1
    const step = Math.pow(10, digits - 2)
    const target = currentBid + step
    return roundToTwoSigFigs(target)
}

export const placeBid = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
        amount: v.number(),
        maxAutoBid: v.optional(v.number()),
        isBuyout: v.boolean(),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) {
            throw new Error('Not authenticated')
        }

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject) {
            throw new Error('You do not own this character.')
        }

        const listing = await ctx.db.get(args.listingId)
        if (!listing || listing.status !== 'active' || listing.type !== 'item') {
            throw new Error('Listing is no longer active.')
        }

        if (listing.characterId === args.characterId) {
            throw new Error('You cannot bid on your own character listing.')
        }

        // Block any character owned by the same user from bidding on their own listings
        const listingChar = await ctx.db.get(listing.characterId)
        if (listingChar && listingChar.userId === user.subject) {
            throw new Error('You cannot bid on a listing from another character you own.')
        }

        const now = Date.now()
        if (listing.expiresAt && now > listing.expiresAt) {
            await ctx.db.patch(args.listingId, { status: 'completed' })
            throw new Error('This listing has expired.')
        }

        // Check if listing is buyout only
        if (!args.isBuyout && listing.startingBid === undefined) {
            throw new Error('This listing is Buyout Only and does not accept bids.')
        }

        // 1. Enforce positive integers and 2-sig-fig rounding for bids
        const rawAmount = Math.max(1, Math.round(args.amount))
        const amount = roundToTwoSigFigs(rawAmount)

        const rawMax = args.maxAutoBid ? Math.max(amount, Math.round(args.maxAutoBid)) : amount
        const maxAutoBid = roundToTwoSigFigs(rawMax)

        // 2. Buyout trigger check
        const isBuyoutTriggered =
            args.isBuyout ||
            (listing.buyoutPrice !== undefined &&
                (amount >= listing.buyoutPrice || maxAutoBid >= listing.buyoutPrice))

        if (isBuyoutTriggered) {
            if (listing.buyoutPrice === undefined) {
                throw new Error('This listing does not have a buyout option.')
            }
            const finalAmount = listing.buyoutPrice

            await ctx.db.insert('blackVoidBids', {
                listingId: args.listingId,
                characterId: args.characterId,
                amount: finalAmount,
                maxAutoBid: maxAutoBid,
                isBuyout: true,
                createdAt: now,
                buyerClaimed: false,
            })

            await ctx.db.patch(args.listingId, {
                status: 'completed',
                winningBidderCharacterId: args.characterId,
                winningAmount: finalAmount,
                winningType: 'buyout',
            })

            return { success: true, isBuyout: true, amount: finalAmount }
        }

        // 3. Multi-person Auto-Bidding Logic
        const startingBid = listing.startingBid ? roundToTwoSigFigs(listing.startingBid) : 1
        const currentWinnerId = listing.winningBidderCharacterId
        const currentWinningAmount = listing.winningAmount || 0
        const oldMaxAuto = listing.maxAutoBid || currentWinningAmount

        // Case A: First bid on listing
        if (!currentWinnerId) {
            if (maxAutoBid < startingBid) {
                throw new Error(`Bid must be at least ${startingBid} GP.`)
            }

            const initialBid = roundToTwoSigFigs(Math.max(startingBid, amount))

            await ctx.db.insert('blackVoidBids', {
                listingId: args.listingId,
                characterId: args.characterId,
                amount: initialBid,
                maxAutoBid: maxAutoBid,
                isBuyout: false,
                createdAt: now,
                buyerClaimed: false,
            })

            await ctx.db.patch(args.listingId, {
                winningBidderCharacterId: args.characterId,
                winningAmount: initialBid,
                maxAutoBid: maxAutoBid,
                winningType: 'bid',
            })

            return { success: true, isBuyout: false, amount: initialBid, isTopBidder: true }
        }

        // Case B: Current top bidder updating their auto-bid cap
        if (currentWinnerId === args.characterId) {
            if (maxAutoBid < currentWinningAmount) {
                throw new Error(
                    `Your auto-bid cap cannot be lower than your current winning bid of ${currentWinningAmount} GP.`
                )
            }

            await ctx.db.insert('blackVoidBids', {
                listingId: args.listingId,
                characterId: args.characterId,
                amount: currentWinningAmount,
                maxAutoBid: maxAutoBid,
                isBuyout: false,
                createdAt: now,
                buyerClaimed: false,
            })

            await ctx.db.patch(args.listingId, {
                maxAutoBid: maxAutoBid,
            })

            return {
                success: true,
                isBuyout: false,
                amount: currentWinningAmount,
                isTopBidder: true,
                message: `Updated maximum auto-bid cap to ${maxAutoBid} GP!`,
            }
        }

        // Case C: New bidder competing against current top bidder
        const minRequired = getNextValidBid(currentWinningAmount)

        if (maxAutoBid < minRequired) {
            throw new Error(`Your bid/auto-bid cap must be at least ${minRequired} GP.`)
        }

        const newMaxAuto = maxAutoBid

        if (newMaxAuto > oldMaxAuto) {
            // New bidder outbids old top bidder
            let newWinningAmount = getNextValidBid(oldMaxAuto)

            if (newWinningAmount > newMaxAuto) {
                newWinningAmount = newMaxAuto
            }

            if (listing.buyoutPrice !== undefined && newWinningAmount >= listing.buyoutPrice) {
                const buyoutAmt = listing.buyoutPrice
                await ctx.db.insert('blackVoidBids', {
                    listingId: args.listingId,
                    characterId: args.characterId,
                    amount: buyoutAmt,
                    maxAutoBid: newMaxAuto,
                    isBuyout: true,
                    createdAt: now,
                    buyerClaimed: false,
                })
                await ctx.db.patch(args.listingId, {
                    status: 'completed',
                    winningBidderCharacterId: args.characterId,
                    winningAmount: buyoutAmt,
                    winningType: 'buyout',
                })
                return { success: true, isBuyout: true, amount: buyoutAmt }
            }

            if (oldMaxAuto > currentWinningAmount) {
                await ctx.db.insert('blackVoidBids', {
                    listingId: args.listingId,
                    characterId: currentWinnerId,
                    amount: oldMaxAuto,
                    isBuyout: false,
                    createdAt: now,
                    buyerClaimed: false,
                })
            }

            await ctx.db.insert('blackVoidBids', {
                listingId: args.listingId,
                characterId: args.characterId,
                amount: newWinningAmount,
                maxAutoBid: newMaxAuto,
                isBuyout: false,
                createdAt: now,
                buyerClaimed: false,
            })

            await ctx.db.patch(args.listingId, {
                winningBidderCharacterId: args.characterId,
                winningAmount: newWinningAmount,
                maxAutoBid: newMaxAuto,
                winningType: 'bid',
            })

            return {
                success: true,
                isBuyout: false,
                amount: newWinningAmount,
                isTopBidder: true,
                message: `You are now the top bidder at ${newWinningAmount} GP!`,
            }
        } else {
            // Old bidder stays top bidder, automatically outbidding new bidder
            let newWinningAmount = getNextValidBid(newMaxAuto)

            if (newWinningAmount > oldMaxAuto) {
                newWinningAmount = oldMaxAuto
            }

            if (listing.buyoutPrice !== undefined && newWinningAmount >= listing.buyoutPrice) {
                const buyoutAmt = listing.buyoutPrice
                await ctx.db.insert('blackVoidBids', {
                    listingId: args.listingId,
                    characterId: currentWinnerId,
                    amount: buyoutAmt,
                    maxAutoBid: oldMaxAuto,
                    isBuyout: true,
                    createdAt: now,
                    buyerClaimed: false,
                })
                await ctx.db.patch(args.listingId, {
                    status: 'completed',
                    winningBidderCharacterId: currentWinnerId,
                    winningAmount: buyoutAmt,
                    winningType: 'buyout',
                })
                return {
                    success: false,
                    isBuyout: false,
                    amount: newWinningAmount,
                    isTopBidder: false,
                    message: `The item has been bought out by the previous top bidder!`,
                }
            }

            await ctx.db.insert('blackVoidBids', {
                listingId: args.listingId,
                characterId: args.characterId,
                amount: newMaxAuto,
                maxAutoBid: newMaxAuto,
                isBuyout: false,
                createdAt: now,
                buyerClaimed: false,
            })

            await ctx.db.insert('blackVoidBids', {
                listingId: args.listingId,
                characterId: currentWinnerId,
                amount: newWinningAmount,
                maxAutoBid: oldMaxAuto,
                isBuyout: false,
                createdAt: now,
                buyerClaimed: false,
            })

            await ctx.db.patch(args.listingId, {
                winningAmount: newWinningAmount,
                winningType: 'bid',
            })

            return {
                success: false,
                isBuyout: false,
                amount: newWinningAmount,
                isTopBidder: false,
                message: `You were immediately outbid by an existing auto-bid! Current bid is now ${newWinningAmount} GP.`,
            }
        }
    },
})

export const cancelListing = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) throw new Error('Not authenticated')

        const listing = await ctx.db.get(args.listingId)
        if (!listing) throw new Error('Listing not found')

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject || listing.characterId !== args.characterId) {
            throw new Error('You do not own this listing.')
        }

        if (listing.winningBidderCharacterId) {
            throw new Error('Cannot cancel listing after bids have been placed.')
        }

        await ctx.db.patch(args.listingId, { status: 'cancelled' })
    },
})

export const deleteServiceListing = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) throw new Error('Not authenticated')

        const listing = await ctx.db.get(args.listingId)
        if (!listing || listing.type !== 'service') {
            throw new Error('Service listing not found')
        }

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject || listing.characterId !== args.characterId) {
            throw new Error('You do not own this service listing.')
        }

        await ctx.db.delete(args.listingId)
    },
})

export const toggleSellerClaimed = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) throw new Error('Not authenticated')

        const listing = await ctx.db.get(args.listingId)
        if (!listing) throw new Error('Listing not found')

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject || listing.characterId !== args.characterId) {
            throw new Error('You do not own this listing.')
        }

        const nextClaimed = !listing.sellerClaimed
        await ctx.db.patch(args.listingId, {
            sellerClaimed: nextClaimed,
        })

        const amount = listing.winningAmount || 0
        if (amount > 0) {
            await adjustCharacterMoney(ctx, args.characterId, nextClaimed ? amount : -amount)
        }
    },
})

export const toggleBuyerClaimed = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) throw new Error('Not authenticated')

        const listing = await ctx.db.get(args.listingId)
        if (!listing) throw new Error('Listing not found')

        const character = await ctx.db.get(args.characterId)
        if (!character || character.userId !== user.subject || listing.winningBidderCharacterId !== args.characterId) {
            throw new Error('You are not the winning buyer of this listing.')
        }
        if (listing.status !== 'completed') {
            throw new Error('This auction has not ended yet.')
        }

        const nextClaimed = !listing.buyerClaimed
        await ctx.db.patch(args.listingId, {
            buyerClaimed: nextClaimed,
        })

        const amount = listing.winningAmount || 0
        if (amount > 0) {
            // Buyer spent this money when claimed, gets it back if unclaiming
            await adjustCharacterMoney(ctx, args.characterId, nextClaimed ? -amount : amount)
        }
    },
})

export const markAllCharacterTransactionsClaimed = mutation({
    args: {
        characterId: v.id('characters'),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) throw new Error('Not authenticated')

        const character = await ctx.db.get(args.characterId)
        const isAdminUser = await isAdmin(ctx)
        if (!character || (character.userId !== user.subject && !isAdminUser)) {
            throw new Error('You do not own this character.')
        }

        let count = 0
        let totalDeltaGp = 0

        // 1. Sold items created by this character
        const createdListings = await ctx.db
            .query('blackVoidListings')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
            .collect()

        for (const item of createdListings) {
            if (item.type === 'item' && item.status === 'completed' && item.winningAmount && !item.sellerClaimed) {
                await ctx.db.patch(item._id, { sellerClaimed: true })
                totalDeltaGp += item.winningAmount
                count++
            }
        }

        // 2. Won listings by this character
        const wonListings = await ctx.db
            .query('blackVoidListings')
            .withIndex('by_winningBidderCharacterId', (q) => q.eq('winningBidderCharacterId', args.characterId))
            .collect()

        for (const item of wonListings) {
            if (item.status === 'completed' && !item.buyerClaimed) {
                await ctx.db.patch(item._id, { buyerClaimed: true })
                const amt = item.winningAmount || 0
                totalDeltaGp -= amt
                count++
            }
        }

        // 3. Quests issued by this character (reimbursements & payments)
        const characterQuests = await ctx.db
            .query('quests')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
            .collect()

        for (const quest of characterQuests) {
            if (quest.isCompleted) {
                const patch: { reimbursementClaimed?: boolean; paymentClaimed?: boolean } = {}
                let attendeeCount = 1
                if (quest.completedSessionId) {
                    const sess = await ctx.db.get(quest.completedSessionId)
                    attendeeCount = (sess?.characters || []).length || 1
                }
                const isPerPerson = quest.rewardType === 'per_person'

                if (quest.isSponsored && !quest.reimbursementClaimed) {
                    patch.reimbursementClaimed = true
                    const baseSponsor = parseGpAmount(quest.sponsoredAmount)
                    totalDeltaGp += isPerPerson ? Math.round(baseSponsor * attendeeCount * 100) / 100 : baseSponsor
                }
                if (!quest.paymentClaimed) {
                    patch.paymentClaimed = true
                    const baseNet = parseGpAmount(quest.netCost || quest.reward || quest.rewardMoneyGP)
                    totalDeltaGp -= isPerPerson ? Math.round(baseNet * attendeeCount * 100) / 100 : baseNet
                }
                if (Object.keys(patch).length > 0) {
                    await ctx.db.patch(quest._id, patch)
                    count++
                }
            }
        }

        // 4. If Guildmaster, claim session cuts
        if (character.rank === 'guildmaster') {
            const gmSessions = await ctx.db
                .query('sessions')
                .withIndex('by_guildmaster_cut', (q) => q.eq('guildmasterCut.characterId', args.characterId))
                .collect()

            for (const sess of gmSessions) {
                if (sess.guildmasterCut && !sess.guildmasterCut.claimed) {
                    await ctx.db.patch(sess._id, {
                        guildmasterCut: {
                            ...sess.guildmasterCut,
                            claimed: true,
                        },
                    })

                    const lootList = sess.loot || []
                    const attendingCount = (sess.characters || []).length || 1
                    const lootShares = computeLootShares(lootList, (sess.characters || []) as string[], sess.lootDistribution)
                    const totalLootValue = lootShares.totalValue
                    const cutVal = Math.round(totalLootValue * 0.2 * 100) / 100
                    totalDeltaGp += cutVal
                    count++
                }
            }
        }

        // 5. Claim won bets (Deathroll)
        const wonBets = await ctx.db
            .query('blackVoidBets')
            .withIndex('by_winnerCharacterId', (q) => q.eq('winnerCharacterId', args.characterId))
            .collect()

        for (const bet of wonBets) {
            if (bet.status === 'completed' && !bet.winnerClaimed) {
                await ctx.db.patch(bet._id, { winnerClaimed: true })
                totalDeltaGp += bet.wagerAmount
                count++
            }
        }

        // 6. Claim lost bets (Deathroll)
        const lostBets = await ctx.db
            .query('blackVoidBets')
            .withIndex('by_loserCharacterId', (q) => q.eq('loserCharacterId', args.characterId))
            .collect()

        for (const bet of lostBets) {
            if (bet.status === 'completed' && !bet.loserClaimed) {
                await ctx.db.patch(bet._id, { loserClaimed: true })
                totalDeltaGp -= bet.wagerAmount
                count++
            }
        }

        // 7. Claim session money cuts
        const attendedSessions = await ctx.db
            .query('sessions')
            .withIndex('by_locked', (q) => q.eq('locked', true))
            .collect()

        for (const sess of attendedSessions) {
            const characters = sess.characters || []
            if (!characters.includes(args.characterId)) continue

            const existingLog = await ctx.db
                .query('sessionClaimedLogs')
                .withIndex('by_session_character', (q) =>
                    q.eq('sessionId', sess._id).eq('characterId', args.characterId)
                )
                .first()

            const lootList = sess.loot || []
            const attendingCount = characters.length
            const lootShares = computeLootShares(lootList, (sess.characters || []) as string[], sess.lootDistribution)
            const totalLootValue = lootShares.totalValue

            const sharePerPlayer = lootShares.shares[args.characterId] ?? 0
            const userClaimedValue = lootList.reduce((sum, item) => {
                if (item.isCurrency) return sum
                const val = item.isGood ? item.valueGP : item.valueGP / 2
                const claimedList = item.claimedByCharacters && item.claimedByCharacters.length > 0
                    ? item.claimedByCharacters
                    : (item.claimedBy ? [item.claimedBy] : [])
                const count = claimedList.filter((id) => id === args.characterId).length
                return sum + val * count
            }, 0)
            const currentNetMoneyGP = Math.round((sharePerPlayer - userClaimedValue) * 100) / 100

            if (existingLog) {
                if (existingLog.claimedMoneyAmount !== currentNetMoneyGP) {
                    const diff = Math.round((currentNetMoneyGP - existingLog.claimedMoneyAmount) * 100) / 100
                    await ctx.db.patch(existingLog._id, {
                        claimedMoneyAmount: currentNetMoneyGP,
                        claimedAt: Date.now(),
                    })
                    totalDeltaGp += diff
                    count++
                }
            } else {
                await ctx.db.insert('sessionClaimedLogs', {
                    sessionId: sess._id,
                    characterId: args.characterId,
                    claimedMoneyAmount: currentNetMoneyGP,
                    claimedAt: Date.now(),
                })
                totalDeltaGp += currentNetMoneyGP
                count++
            }
        }

        await ctx.scheduler.runAfter(0, internal.blackVoid.refreshPendingLootCache, {})

        // 8. Claim Void Objective (Community Objective) rewards
        const voidContribs = await ctx.db
            .query('voidObjectiveContributions')
            .withIndex('by_character', (q) => q.eq('characterId', args.characterId))
            .take(50)

        for (const contrib of voidContribs) {
            if (contrib.amount <= 0 && !contrib.rewardClaimed) continue
            const objective = await ctx.db
                .query('voidObjectives')
                .withIndex('by_monthKey', (q) => q.eq('monthKey', contrib.monthKey))
                .unique()
            if (!objective) continue
            // Rewards only become available once the objective's month has ended
            if (objective.deadline > Date.now()) continue

            let achievedTier = 0
            if (objective.currentProgress >= objective.tier3Goal) achievedTier = 3
            else if (objective.currentProgress >= objective.tier2Goal) achievedTier = 2
            else if (objective.currentProgress >= objective.tier1Goal) achievedTier = 1

            if (achievedTier > 0) {
                const currentRewardGP = calculateVoidReward(achievedTier, character.lvl)
                if (!contrib.rewardClaimed) {
                    await ctx.db.patch(contrib._id, {
                        rewardClaimed: true,
                        claimedTier: achievedTier,
                        claimedRewardGP: currentRewardGP,
                        claimedAt: Date.now(),
                    })
                    totalDeltaGp += currentRewardGP
                    count++
                } else if (achievedTier > (contrib.claimedTier || 0)) {
                    const prevGP = contrib.claimedRewardGP || 0
                    const diff = Math.round((currentRewardGP - prevGP) * 100) / 100
                    await ctx.db.patch(contrib._id, {
                        claimedTier: achievedTier,
                        claimedRewardGP: currentRewardGP,
                        claimedAt: Date.now(),
                    })
                    if (diff > 0) {
                        totalDeltaGp += diff
                        count++
                    }
                }
            }
        }

        // 9. Claim delivered service orders (provider is paid, buyer pays and receives the item)
        const providedOrders = await ctx.db
            .query('blackVoidOrders')
            .withIndex('by_providerCharacterId', (q) => q.eq('providerCharacterId', args.characterId))
            .order('desc')
            .take(100)

        for (const order of providedOrders) {
            if (order.status === 'delivered' && !order.providerClaimed && order.priceGp > 0) {
                await ctx.db.patch(order._id, { providerClaimed: true })
                totalDeltaGp += order.priceGp
                count++
            }
        }

        const boughtOrders = await ctx.db
            .query('blackVoidOrders')
            .withIndex('by_buyerCharacterId', (q) => q.eq('buyerCharacterId', args.characterId))
            .order('desc')
            .take(100)

        for (const order of boughtOrders) {
            if (order.status === 'delivered' && !order.buyerClaimed) {
                await ctx.db.patch(order._id, { buyerClaimed: true })
                totalDeltaGp -= order.priceGp
                count++
            }
        }

        if (totalDeltaGp !== 0) {
            await adjustCharacterMoney(ctx, args.characterId, totalDeltaGp)
        }

        return { success: true, count, totalDeltaGp }
    },
})

/**
 * Closes active item listings whose expiry has passed. A listing with a top bidder
 * keeps its winner fields and becomes a completed sale; one without bids simply completes.
 */
export const closeExpiredListings = internalMutation({
    args: {},
    handler: async (ctx) => {
        const now = Date.now()
        const expired = await ctx.db
            .query('blackVoidListings')
            .withIndex('by_status_expiresAt', (q) => q.eq('status', 'active').lt('expiresAt', now))
            .take(100)

        for (const listing of expired) {
            if (listing.type !== 'item') continue
            await ctx.db.patch(listing._id, { status: 'completed' })
        }

        return { closed: expired.length }
    },
})

export const getListings = query({
    args: {
        type: v.optional(v.union(v.literal('item'), v.literal('service'))),
        status: v.optional(v.union(v.literal('active'), v.literal('completed'), v.literal('cancelled'))),
    },
    handler: async (ctx, args) => {
        const status = args.status || 'active'
        let rawListings = []

        if (args.type) {
            rawListings = await ctx.db
                .query('blackVoidListings')
                .withIndex('by_type_status', (q) => q.eq('type', args.type!).eq('status', status))
                .collect()
        } else {
            rawListings = await ctx.db
                .query('blackVoidListings')
                .withIndex('by_status', (q) => q.eq('status', status))
                .collect()
        }

        const now = Date.now()

        // Process expired items
        const validListings = []
        for (const listing of rawListings) {
            if (listing.type === 'item' && listing.status === 'active' && listing.expiresAt && now > listing.expiresAt) {
                // Will be filtered as completed when viewed
                continue
            }
            validListings.push(listing)
        }

        const decorated = await Promise.all(validListings.map((l) => decorateListing(ctx, l)))

        return decorated.sort((a, b) => b._creationTime - a._creationTime)
    },
})

export const getCharacterTransactions = query({
    args: {
        characterId: v.id('characters'),
    },
    handler: async (ctx, args) => {
        if (!args.characterId) return { createdListings: [], wonListings: [], services: [] }

        // 1. Listings created by this character
        const createdListingsRaw = await ctx.db
            .query('blackVoidListings')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId!))
            .collect()

        const createdListings = await Promise.all(createdListingsRaw.map((l) => decorateListing(ctx, l)))

        // 2. Listings won by this character
        const wonListingsRaw = await ctx.db
            .query('blackVoidListings')
            .withIndex('by_winningBidderCharacterId', (q) => q.eq('winningBidderCharacterId', args.characterId!))
            .collect()

        // Only finished auctions count as won; the current top bidder of an active auction hasn't won yet
        const wonListings = await Promise.all(
            wonListingsRaw.filter((l) => l.status === 'completed').map((l) => decorateListing(ctx, l))
        )

        const itemsSoldOrActive = createdListings.filter((l) => l.type === 'item')
        const servicesOffered = createdListings.filter((l) => l.type === 'service')

        // 3. Sponsored Character Quests issued by this character that have completed
        const characterQuests = await ctx.db
            .query('quests')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId!))
            .collect()

        const completedSponsoredQuests = await Promise.all(
            characterQuests
                .filter((q) => q.isCompleted && q.isSponsored)
                .map(async (q) => {
                    let worldName = 'The Void'
                    if (q.worldId) {
                        const w = await ctx.db.get(q.worldId)
                        if (w) worldName = w.name
                    }
                    let attendeeCount = 1
                    if (q.completedSessionId) {
                        const sess = await ctx.db.get(q.completedSessionId)
                        attendeeCount = (sess?.characters || []).length || 1
                    }
                    const isPerPerson = q.rewardType === 'per_person'
                    const unitSponsor = parseGpAmount(q.sponsoredAmount)
                    const totalSponsor = isPerPerson ? Math.round(unitSponsor * attendeeCount * 100) / 100 : unitSponsor
                    const unitNet = parseGpAmount(q.netCost)
                    const totalNet = isPerPerson ? Math.round(unitNet * attendeeCount * 100) / 100 : unitNet

                    return {
                        _id: q._id,
                        name: q.name,
                        reward: q.reward,
                        rewardType: q.rewardType,
                        attendeeCount: isPerPerson ? attendeeCount : undefined,
                        sponsoredAmount: q.sponsoredAmount || '20% of reward',
                        totalSponsoredAmountGP: totalSponsor,
                        netCost: q.netCost,
                        totalNetCostGP: totalNet,
                        worldName,
                        completedAt: q.completedAt || q._creationTime,
                        reimbursementClaimed: !!q.reimbursementClaimed,
                    }
                })
        )

        // 4. Guildmaster Area Perks
        const character = await ctx.db.get(args.characterId)
        const isGuildmaster = character?.rank === 'guildmaster'

        let guildmasterAreaGains: Array<{
            _id: Id<'sessions'>
            sessionId: Id<'sessions'>
            name: string
            worldName: string
            level: number
            reward: string
            guildmasterCut: string
            completedAt: number
            reimbursementClaimed: boolean
            isSessionLootCut?: boolean
        }> = []

        if (isGuildmaster) {
            // Find sessions where this Guildmaster was awarded the 20% regional loot cut
            const gmSessions = await ctx.db
                .query('sessions')
                .withIndex('by_guildmaster_cut', (q) => q.eq('guildmasterCut.characterId', args.characterId!))
                .collect()

            for (const sess of gmSessions) {
                let worldName = 'The Void'
                if (sess.world) {
                    const w = await ctx.db.get(sess.world)
                    if (w) worldName = w.name
                }

                const lootList = sess.loot || []
                const attendingCount = (sess.characters || []).length
                const lootShares = computeLootShares(lootList, (sess.characters || []) as string[], sess.lootDistribution)
                const totalLootValue = lootShares.totalValue

                // 20% extra compensated loot worth
                const cutVal = Math.round(totalLootValue * 0.2 * 100) / 100
                const total_cp = Math.round(cutVal * 100)
                const gp = Math.floor(total_cp / 100)
                const sp = Math.floor((total_cp % 100) / 10)
                const cp = total_cp % 10
                const parts = []
                if (gp > 0) parts.push(`${gp} GP`)
                if (sp > 0) parts.push(`${sp} SP`)
                if (cp > 0) parts.push(`${cp} CP`)
                const formattedCut = parts.length > 0 ? parts.join(' ') : '0 GP'

                guildmasterAreaGains.push({
                    _id: sess._id,
                    sessionId: sess._id,
                    name: `Session Loot Compensation (${worldName})`,
                    worldName,
                    level: sess.level || 0,
                    reward: `${totalLootValue.toLocaleString()} GP Total Loot`,
                    guildmasterCut: `${formattedCut} (20% Extra)`,
                    completedAt: sess.date || sess._creationTime,
                    reimbursementClaimed: !!sess.guildmasterCut?.claimed,
                    isSessionLootCut: true,
                })
            }
        }

        // 5. Quests issued by this character completed in sessions: 'To be Paid' to adventurers
        // The character pays the agreed reward (or net cost after sponsorship reimbursement)
        const completedQuestsToPay = await Promise.all(
            characterQuests
                .filter((q) => q.isCompleted)
                .map(async (q) => {
                    let worldName = 'The Void'
                    if (q.worldId) {
                        const w = await ctx.db.get(q.worldId)
                        if (w) worldName = w.name
                    }
                    let attendeeCount = 1
                    if (q.completedSessionId) {
                        const sess = await ctx.db.get(q.completedSessionId)
                        attendeeCount = (sess?.characters || []).length || 1
                    }
                    const isPerPerson = q.rewardType === 'per_person'
                    const actualToPay = q.netCost || q.reward || 'Custom reward'
                    const unitToPay = parseGpAmount(actualToPay)
                    const totalToPay = isPerPerson ? Math.round(unitToPay * attendeeCount * 100) / 100 : unitToPay

                    return {
                        _id: q._id,
                        name: q.name,
                        worldName,
                        reward: q.reward || 'Custom',
                        rewardType: q.rewardType,
                        attendeeCount: isPerPerson ? attendeeCount : undefined,
                        actualToPay,
                        totalToPayGP: totalToPay,
                        isSponsored: !!q.isSponsored,
                        sponsoredAmount: q.sponsoredAmount,
                        netCost: q.netCost,
                        completedAt: q.completedAt || q._creationTime,
                        paymentClaimed: !!q.paymentClaimed,
                    }
                })
        )

        // 5.5 Session Rewards (Claimed Loot Items & Net GP Cuts)
        const lockedSessions = await ctx.db
            .query('sessions')
            .withIndex('by_locked', (q) => q.eq('locked', true))
            .collect()
        const attendedSessions = lockedSessions.filter(
            (s) => Array.isArray(s.characters) && s.characters.includes(args.characterId!)
        )

        const sessionRewards = await Promise.all(
            attendedSessions.map(async (sess) => {
                let worldName = 'The Void'
                if (sess.world) {
                    const w = await ctx.db.get(sess.world)
                    if (w) worldName = w.name
                }

                const lootList = sess.loot || []
                const attendingCount = (sess.characters || []).length || 1

                // Total session loot value
                const lootShares = computeLootShares(lootList, (sess.characters || []) as string[], sess.lootDistribution)
                const totalLootValue = lootShares.totalValue

                const sharePerPlayer = lootShares.shares[args.characterId] ?? 0

                // Items claimed by THIS character (Currency is auto-distributed and never treated as a claimed physical item)
                const characterClaimedItems = lootList.filter((item) =>
                    !item.isCurrency && (
                        item.claimedBy === args.characterId ||
                        (item.claimedByCharacters && item.claimedByCharacters.includes(args.characterId))
                    )
                )

                // Total GP value of items claimed by THIS character
                const userClaimedValue = characterClaimedItems.reduce((sum, item) => {
                    const val = item.isGood ? item.valueGP : item.valueGP / 2
                    const claimedList = item.claimedByCharacters && item.claimedByCharacters.length > 0
                        ? item.claimedByCharacters
                        : (item.claimedBy ? [item.claimedBy] : [])
                    const count = claimedList.filter((id) => id === args.characterId).length
                    return sum + val * count
                }, 0)

                // Net GP cut (Share minus value of claimed items)
                const currentNetMoneyGP = Math.round((sharePerPlayer - userClaimedValue) * 100) / 100

                // Check claimed log record
                const claimedLog = await ctx.db
                    .query('sessionClaimedLogs')
                    .withIndex('by_session_character', (q) =>
                        q.eq('sessionId', sess._id).eq('characterId', args.characterId!)
                    )
                    .first()

                const isMoneyClaimed = Boolean(claimedLog)
                const previousClaimedAmount = claimedLog ? claimedLog.claimedMoneyAmount : 0
                // Outstanding diff: if money was already marked added, any reduction in cut shows as pending adjustment
                const pendingMoneyAdjustmentGP = isMoneyClaimed
                    ? Math.round((currentNetMoneyGP - previousClaimedAmount) * 100) / 100
                    : currentNetMoneyGP

                return {
                    _id: sess._id,
                    sessionId: sess._id,
                    sessionName: `Session: ${worldName}`,
                    worldName,
                    completedAt: sess.date || sess._creationTime,
                    claimedItems: characterClaimedItems.map((item) => {
                        const claimedList = item.claimedByCharacters && item.claimedByCharacters.length > 0
                            ? item.claimedByCharacters
                            : (item.claimedBy ? [item.claimedBy] : [])
                        return {
                            id: item.id,
                            name: item.name,
                            valueGP: item.valueGP,
                            isGood: item.isGood,
                            link: item.link,
                            // A character can claim several copies of one loot entry
                            quantity: Math.max(1, claimedList.filter((id) => id === args.characterId).length),
                        }
                    }),
                    sharePerPlayer: Math.round(sharePerPlayer * 100) / 100,
                    userClaimedValue: Math.round(userClaimedValue * 100) / 100,
                    currentNetMoneyGP,
                    isMoneyClaimed,
                    previousClaimedAmount,
                    pendingMoneyAdjustmentGP,
                }
            })
        )

        // 6. Completed Bets (Deathroll)
        const wonBetsRaw = await ctx.db
            .query('blackVoidBets')
            .withIndex('by_winnerCharacterId', (q) => q.eq('winnerCharacterId', args.characterId!))
            .collect()

        const betsWon = await Promise.all(
            wonBetsRaw
                .filter((b) => b.status === 'completed')
                .map(async (b) => {
                    const opponentId = b.senderCharacterId === args.characterId ? b.acceptedByCharacterId : b.senderCharacterId
                    const opponent = opponentId ? await ctx.db.get(opponentId) : null
                    return {
                        _id: b._id,
                        wagerAmount: b.wagerAmount,
                        deathrollValue: b.deathrollValue,
                        opponentName: opponent?.name || 'Opponent',
                        lossReason: b.lossReason || 'rolled_zero',
                        rollsCount: b.rolls?.length || 0,
                        completedAt: b.updatedAt || b.createdAt,
                        winnerClaimed: !!b.winnerClaimed,
                    }
                })
        )

        const lostBetsRaw = await ctx.db
            .query('blackVoidBets')
            .withIndex('by_loserCharacterId', (q) => q.eq('loserCharacterId', args.characterId!))
            .collect()

        const betsLost = await Promise.all(
            lostBetsRaw
                .filter((b) => b.status === 'completed')
                .map(async (b) => {
                    const opponentId = b.winnerCharacterId
                    const opponent = opponentId ? await ctx.db.get(opponentId) : null
                    return {
                        _id: b._id,
                        wagerAmount: b.wagerAmount,
                        deathrollValue: b.deathrollValue,
                        opponentName: opponent?.name || 'Opponent',
                        lossReason: b.lossReason || 'rolled_zero',
                        rollsCount: b.rolls?.length || 0,
                        completedAt: b.updatedAt || b.createdAt,
                        loserClaimed: !!b.loserClaimed,
                    }
                })
        )

        // 7. Void Objective (Community Objective) Rewards
        const voidContribsRaw = await ctx.db
            .query('voidObjectiveContributions')
            .withIndex('by_character', (q) => q.eq('characterId', args.characterId!))
            .take(50)

        const voidObjectiveRewardsRaw = await Promise.all(
            voidContribsRaw
                .filter((c) => c.amount > 0 || c.rewardClaimed)
                .map(async (c) => {
                    const objective = await ctx.db
                        .query('voidObjectives')
                        .withIndex('by_monthKey', (q) => q.eq('monthKey', c.monthKey))
                        .unique()

                    // Rewards only become available once the objective's month has ended
                    const isOngoing = !!objective && objective.deadline > Date.now()
                    if (isOngoing && !c.rewardClaimed) return null

                    let achievedTier = 0
                    if (objective) {
                        if (objective.currentProgress >= objective.tier3Goal) achievedTier = 3
                        else if (objective.currentProgress >= objective.tier2Goal) achievedTier = 2
                        else if (objective.currentProgress >= objective.tier1Goal) achievedTier = 1
                    } else if (c.claimedTier) {
                        achievedTier = c.claimedTier
                    }
                    if (isOngoing) achievedTier = Math.min(achievedTier, c.claimedTier || 0)

                    const charLvl = character?.lvl || 1
                    const isRewardClaimed = Boolean(c.rewardClaimed)
                    const claimedTier = c.claimedTier || 0
                    const previousClaimedAmount = isRewardClaimed
                        ? (c.claimedRewardGP ??
                          (claimedTier > 0 ? calculateVoidReward(claimedTier, charLvl) : 0))
                        : 0

                    const currentRewardGP =
                        isRewardClaimed && achievedTier <= claimedTier
                            ? previousClaimedAmount
                            : achievedTier > 0
                            ? calculateVoidReward(achievedTier, charLvl)
                            : 0

                    const pendingRewardAdjustmentGP = !isRewardClaimed
                        ? currentRewardGP
                        : achievedTier > claimedTier
                        ? Math.max(0, Math.round((currentRewardGP - previousClaimedAmount) * 100) / 100)
                        : 0

                    const tier1RewardGP = calculateVoidReward(1, charLvl)

                    return {
                        _id: c._id,
                        contributionId: c._id,
                        monthKey: c.monthKey,
                        objectiveTitle: objective?.title || `Void Objective (${c.monthKey})`,
                        objectiveDescription: objective?.description,
                        unit: objective?.unit || 'progress',
                        contributedAmount: c.amount,
                        currentProgress: objective?.currentProgress ?? c.amount,
                        tier1Goal: objective?.tier1Goal ?? 10,
                        tier2Goal: objective?.tier2Goal ?? 25,
                        tier3Goal: objective?.tier3Goal ?? 50,
                        achievedTier,
                        claimedTier,
                        currentRewardGP,
                        tier1RewardGP,
                        isRewardClaimed,
                        previousClaimedAmount,
                        pendingRewardAdjustmentGP,
                        completedAt: c.claimedAt || objective?.deadline || c._creationTime,
                    }
                })
        )

        const voidObjectiveRewards = voidObjectiveRewardsRaw
            .filter((r): r is NonNullable<typeof r> => r !== null)
            .sort((a, b) =>
            b.monthKey.localeCompare(a.monthKey)
        )

        const characterDetails = await ctx.db
            .query('characterDetails')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
            .first()

        const currentMoney = {
            pp: characterDetails?.money?.pp || 0,
            gp: characterDetails?.money?.gp || 0,
            sp: characterDetails?.money?.sp || 0,
            cp: characterDetails?.money?.cp || 0,
            totalInGold:
                characterDetails?.money?.totalInGold !== undefined
                    ? characterDetails.money.totalInGold
                    : Math.round(
                        ((characterDetails?.money?.gp || 0) +
                            (characterDetails?.money?.pp || 0) * 10 +
                            (characterDetails?.money?.sp || 0) / 10 +
                            (characterDetails?.money?.cp || 0) / 100) *
                        100
                    ) / 100,
        }

        return {
            createdItems: itemsSoldOrActive,
            wonItems: wonListings,
            servicesOffered,
            sponsoredQuestReimbursements: completedSponsoredQuests,
            completedQuestsToPay,
            guildmasterAreaGains,
            sessionRewards,
            voidObjectiveRewards,
            betsWon,
            betsLost,
            currentMoney,
            isGuildmaster,
        }
    },
})

export const updateCharacterCurrency = mutation({
    args: {
        characterId: v.id('characters'),
        pp: v.number(),
        gp: v.number(),
        sp: v.number(),
        cp: v.number(),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) throw new Error('Not authenticated')

        const character = await ctx.db.get(args.characterId)
        const isAdminUser = await isAdmin(ctx)
        if (!character || (character.userId !== user.subject && !isAdminUser)) {
            throw new Error('You do not own this character.')
        }

        const pp = Math.max(0, Math.floor(args.pp))
        const gp = Math.max(0, Math.floor(args.gp))
        const sp = Math.max(0, Math.floor(args.sp))
        const cp = Math.max(0, Math.floor(args.cp))
        const totalInGold = Math.round((gp + pp * 10 + sp / 10 + cp / 100) * 100) / 100

        const existingDetails = await ctx.db
            .query('characterDetails')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
            .first()

        if (existingDetails) {
            await ctx.db.patch(existingDetails._id, {
                money: {
                    pp,
                    gp,
                    sp,
                    cp,
                    totalInGold,
                },
                lastSyncedAt: Date.now(),
            })
        } else {
            await ctx.db.insert('characterDetails', {
                characterId: args.characterId,
                name: character.name,
                level: character.lvl,
                xp: character.xp,
                class: character.class,
                ancestry: character.ancestry,
                money: {
                    pp,
                    gp,
                    sp,
                    cp,
                    totalInGold,
                },
                lastSyncedAt: Date.now(),
                system: character.system,
            })
        }

        return { success: true, pp, gp, sp, cp, totalInGold }
    },
})

/**
 * Helper to extract gear/inventory items from a characterDetails document.
 */
export function extractInventoryItems(details: Doc<'characterDetails'> | null) {
    if (!details) return []
    const items: Array<{ name: string; qty: number; category: string }> = []

    const gear: any = details.gear
    if (Array.isArray(gear)) {
        for (const item of gear) {
            if (item?.name) {
                items.push({
                    name: String(item.name).trim(),
                    qty: typeof item.qty === 'number' ? item.qty : 1,
                    category: 'Equipment',
                })
            }
        }
    } else if (gear && typeof gear === 'object') {
        if (Array.isArray(gear.weapons)) {
            for (const w of gear.weapons) {
                if (w?.name) {
                    let fullName = String(w.name).trim()
                    const runes: string[] = []
                    if (w.potency) runes.push(`+${w.potency}`)
                    if (w.striking) runes.push(String(w.striking))
                    if (Array.isArray(w.runes)) runes.push(...w.runes.map(String))
                    if (runes.length > 0 && !fullName.startsWith('+')) {
                        fullName = `${runes.join(' ')} ${fullName}`
                    }
                    items.push({
                        name: fullName,
                        qty: typeof w.qty === 'number' ? w.qty : 1,
                        category: 'Weapon',
                    })
                }
            }
        }
        if (Array.isArray(gear.armor)) {
            for (const a of gear.armor) {
                if (a?.name) {
                    let fullName = String(a.name).trim()
                    const runes: string[] = []
                    if (a.potency) runes.push(`+${a.potency}`)
                    if (a.resilient) runes.push(String(a.resilient))
                    if (Array.isArray(a.runes)) runes.push(...a.runes.map(String))
                    if (runes.length > 0 && !fullName.startsWith('+')) {
                        fullName = `${runes.join(' ')} ${fullName}`
                    }
                    items.push({
                        name: fullName,
                        qty: typeof a.qty === 'number' ? a.qty : 1,
                        category: 'Armor',
                    })
                }
            }
        }
        if (Array.isArray(gear.equipment)) {
            for (const e of gear.equipment) {
                if (e?.name) {
                    items.push({
                        name: String(e.name).trim(),
                        qty: typeof e.qty === 'number' ? e.qty : 1,
                        category: 'Equipment',
                    })
                }
            }
        }
    }

    if (items.length === 0 && details.rawExport) {
        const rawEq = (details.rawExport as any).equipment || (details.rawExport as any).gear
        if (Array.isArray(rawEq)) {
            for (const item of rawEq) {
                if (item?.name) {
                    const itemName = typeof item.name === 'string' ? item.name : item.name.name
                    if (itemName) {
                        items.push({
                            name: String(itemName).trim(),
                            qty: typeof item.qty === 'number' ? item.qty : 1,
                            category: 'Equipment',
                        })
                    }
                }
            }
        }
    }

    return items
}

/**
 * Get inventory items for a specific character.
 */
export const getCharacterInventory = query({
    args: { characterId: v.optional(v.id('characters')) },
    handler: async (ctx, args) => {
        if (!args.characterId) return []
        const user = await ctx.auth.getUserIdentity()
        if (!user) return []

        const details = await ctx.db
            .query('characterDetails')
            .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId!))
            .first()

        return extractInventoryItems(details)
    },
})

/**
 * Search Archives of Nethys (AoN) for an item by name to retrieve link and price.
 */
export const lookupNethysItem = action({
    args: { itemName: v.string() },
    handler: async (ctx, args) => {
        const queryTerm = args.itemName.trim()
        if (!queryTerm) return null

        try {
            // Strip leading potency/runes for secondary lookup if exact search returns nothing
            const baseName = queryTerm
                .replace(/^\+\d+\s+/, '')
                .replace(/^(striking|resilient|greater|major|lesser|minor)\s+/i, '')
                .trim()

            const res = await fetch('https://elasticsearch.aonprd.com/aon/_search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: {
                        match: { name: queryTerm },
                    },
                    size: 5,
                }),
            })

            if (!res.ok) return null
            const data = await res.json()
            const hits: any[] = data?.hits?.hits || []

            if (hits.length === 0 && baseName !== queryTerm) {
                const res2 = await fetch('https://elasticsearch.aonprd.com/aon/_search', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        query: {
                            match: { name: baseName },
                        },
                        size: 5,
                    }),
                })
                if (res2.ok) {
                    const data2 = await res2.json()
                    const hits2 = data2?.hits?.hits || []
                    if (hits2.length > 0) {
                        hits.push(...hits2)
                    }
                }
            }

            if (hits.length === 0) return null

            const targetLower = queryTerm.toLowerCase()
            const baseLower = baseName.toLowerCase()

            let bestHit = hits.find((h: any) => h._source?.name?.toLowerCase().trim() === targetLower)
            if (!bestHit) {
                bestHit = hits.find((h: any) => h._source?.name?.toLowerCase().trim() === baseLower)
            }
            if (!bestHit) {
                bestHit = hits[0]
            }

            const source = bestHit._source
            if (!source) return null

            const fullUrl = source.url ? `https://2e.aonprd.com${source.url}` : undefined
            let priceInGP: number | undefined = undefined

            if (typeof source.price === 'number') {
                priceInGP = Math.round((source.price / 100) * 100) / 100
            }

            return {
                name: source.name || queryTerm,
                nethysUrl: fullUrl,
                priceInGP: priceInGP && priceInGP > 0 ? priceInGP : undefined,
                priceRaw: source.price_raw as string | undefined,
            }
        } catch (e) {
            console.error('Archives of Nethys lookup error:', e)
            return null
        }
    },
})

export const contactServiceListing = mutation({
    args: {
        listingId: v.id('blackVoidListings'),
        buyerCharacterId: v.id('characters'),
        message: v.optional(v.string()),
    },
    handler: async (ctx, args) => {
        const user = await ctx.auth.getUserIdentity()
        if (!user) {
            throw new Error('Not authenticated')
        }

        const buyerChar = await ctx.db.get(args.buyerCharacterId)
        if (!buyerChar || buyerChar.userId !== user.subject) {
            throw new Error('You do not own the selected character.')
        }

        const listing = await ctx.db.get(args.listingId)
        if (!listing || listing.type !== 'service' || listing.status !== 'active') {
            throw new Error('Service listing is not active or does not exist.')
        }

        if (listing.characterId === args.buyerCharacterId) {
            throw new Error('You cannot contact yourself for your own service listing.')
        }

        const inquiryId = await ctx.db.insert('blackVoidInquiries', {
            listingId: args.listingId,
            serviceName: listing.name,
            providerCharacterId: listing.characterId,
            buyerCharacterId: args.buyerCharacterId,
            createdAt: Date.now(),
        })

        await ctx.scheduler.runAfter(0, internal.blackVoidDiscord.contactServiceListing, {
            inquiryId,
            listingId: args.listingId,
            buyerCharacterId: args.buyerCharacterId,
            message: args.message?.trim() || undefined,
        })

        return { success: true, inquiryId }
    },
})



