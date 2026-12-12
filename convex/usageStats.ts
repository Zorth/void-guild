import { v } from 'convex/values'
import { action, internalMutation, internalQuery, query } from './_generated/server'
import { internal } from './_generated/api'
import type { TableNames } from './_generated/dataModel'
import { isAdmin } from './roles'

const SNAPSHOT_KEY = 'latest'
/** Minimum gap between full scans: a scan reads the whole database, which counts against the I/O quota. */
const MIN_REFRESH_MS = 10 * 60 * 1000
const SCAN_PAGE_SIZE = 500

const TABLES: TableNames[] = [
  'characters', 'sessions', 'worlds', 'reputations', 'quotes', 'availability', 'activity', 'quests',
  'sessionStates', 'users', 'commendations', 'unlockedAchievements', 'blackVoidListings', 'blackVoidBids',
  'blackVoidInquiries', 'blackVoidOrders', 'blackVoidBets', 'characterDetails', 'voidObjectives',
  'voidObjectiveContributions', 'sessionClaimedLogs', 'worldMaps', 'mapLayers', 'mapPins', 'mapAreas',
  'mapGridNotes', 'leaderboardCache', 'feedCache', 'usageSnapshots',
]

/** Annotation for the scan loop in refreshSnapshot (avoids circular inference on same-file runQuery). */
type ScanPageResult = {
  count: number
  bytes: number
  maxDocBytes: number
  isDone: boolean
  continueCursor: string
}

const tableStatValidator = v.object({
  name: v.string(),
  count: v.number(),
  bytes: v.number(),
  maxDocBytes: v.number(),
})

/** Admin-only gate shared by the public query and action. */
export const assertAdmin = internalQuery({
  args: {},
  handler: async (ctx) => isAdmin(ctx),
})

/** Reads one page of a table and reports document count, estimated bytes and the largest document. */
export const scanPage = internalQuery({
  args: { table: v.string(), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query(args.table as TableNames)
      .paginate({ numItems: SCAN_PAGE_SIZE, cursor: args.cursor })
    let bytes = 0
    let maxDocBytes = 0
    for (const doc of result.page) {
      const size = JSON.stringify(doc).length
      bytes += size
      if (size > maxDocBytes) maxDocBytes = size
    }
    return {
      count: result.page.length,
      bytes,
      maxDocBytes,
      isDone: result.isDone,
      continueCursor: result.continueCursor,
    }
  },
})

export const saveSnapshot = internalMutation({
  args: { tables: v.array(tableStatValidator) },
  handler: async (ctx, args) => {
    const now = Date.now()
    const existing = await ctx.db
      .query('usageSnapshots')
      .withIndex('by_key', (q) => q.eq('key', SNAPSHOT_KEY))
      .first()
    if (!existing) {
      await ctx.db.insert('usageSnapshots', { key: SNAPSHOT_KEY, takenAt: now, tables: args.tables })
      return
    }
    await ctx.db.patch(existing._id, {
      takenAt: now,
      tables: args.tables,
      // Only roll the baseline forward once it is at least a day old so growth covers a meaningful window.
      ...(now - (existing.previousTakenAt ?? 0) >= 24 * 60 * 60 * 1000
        ? { previousTakenAt: existing.takenAt, previousTables: existing.tables }
        : {}),
    })
  },
})

/** Latest stored measurement (cheap single-document read). Admin only. */
export const getSnapshot = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdmin(ctx))) return null
    return await ctx.db
      .query('usageSnapshots')
      .withIndex('by_key', (q) => q.eq('key', SNAPSHOT_KEY))
      .first()
  },
})

/**
 * Re-measures every table. User-triggered only (no polling); throttled because it reads the whole database.
 */
export const refreshSnapshot = action({
  args: {},
  handler: async (ctx): Promise<{ skipped: boolean }> => {
    if (!(await ctx.runQuery(internal.usageStats.assertAdmin, {}))) throw new Error('Unauthorized')

    const current = await ctx.runQuery(internal.usageStats.getLatestInternal, {})
    if (current && Date.now() - current.takenAt < MIN_REFRESH_MS) return { skipped: true }

    const tables = []
    for (const name of TABLES) {
      let count = 0
      let bytes = 0
      let maxDocBytes = 0
      let cursor: string | null = null
      for (;;) {
        const page: ScanPageResult = await ctx.runQuery(internal.usageStats.scanPage, {
          table: name,
          cursor,
        })
        count += page.count
        bytes += page.bytes
        maxDocBytes = Math.max(maxDocBytes, page.maxDocBytes)
        if (page.isDone) break
        cursor = page.continueCursor
      }
      tables.push({ name, count, bytes, maxDocBytes })
    }
    await ctx.runMutation(internal.usageStats.saveSnapshot, { tables })
    return { skipped: false }
  },
})

export const getLatestInternal = internalQuery({
  args: {},
  handler: async (ctx) =>
    await ctx.db
      .query('usageSnapshots')
      .withIndex('by_key', (q) => q.eq('key', SNAPSHOT_KEY))
      .first(),
})
