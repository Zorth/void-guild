// Admin usage forecast: an hourly snapshot of the deployment's own function-call and database I/O numbers, kept per day,
// so the Usage dialog can project the month end and flag a jump. Needs one Convex environment variable:
//   CONVEX_USAGE_KEY  a deploy key for this deployment (dashboard > Settings > URL & Deploy Key). It is only used to read usage.
// Without it nothing is fetched and the dialog explains how to set it up.
import { ConvexError, v } from 'convex/values'
import { action, internalAction, internalMutation, internalQuery, query } from './_generated/server'
import { internal } from './_generated/api'
import { isAdmin } from './roles'
import { isoDay, METRICS, type DayRecord } from './usageAnalysis'

const KEEP_DAYS = 62
const MIN_REFRESH_GAP = 60_000

type Snapshot = { metrics: Record<string, { day: number; month: number }>; seedStatus?: string }

/** Asks the deployment for its current day and month usage. Throws a message fit to show an admin. */
async function fetchUsage(): Promise<Snapshot> {
  const key = process.env.CONVEX_USAGE_KEY
  const base = process.env.CONVEX_CLOUD_URL
  if (!key || !base) throw new ConvexError("Usage tracking isn't set up: add CONVEX_USAGE_KEY to the Convex environment.")

  let res: Response
  try {
    res = await fetch(`${base}/api/v1/get_current_usage`, { headers: { Authorization: `Convex ${key}` } })
  } catch (e) {
    console.error('usage fetch failed:', e)
    throw new ConvexError("Couldn't reach Convex to read usage.")
  }
  if (res.status === 401 || res.status === 403) throw new ConvexError('Convex refused the usage key. Check CONVEX_USAGE_KEY.')
  if (!res.ok) throw new ConvexError(`Convex answered the usage request with an error (${res.status}).`)

  // The endpoint is in beta, so read it defensively
  const body = (await res.json().catch(() => null)) as { metrics?: Record<string, { usage?: Record<string, unknown> }>; seedStatus?: string } | null
  const metrics: Snapshot['metrics'] = {}
  for (const m of METRICS) {
    const u = body?.metrics?.[m.key]?.usage
    const day = u?.current_day ?? u?.currentDay
    const month = u?.current_month ?? u?.currentMonth
    if (typeof day === 'number' && typeof month === 'number') metrics[m.key] = { day, month }
  }
  if (Object.keys(metrics).length === 0) throw new ConvexError("Convex returned usage in a shape this page doesn't understand.")
  return { metrics, seedStatus: typeof body?.seedStatus === 'string' ? body.seedStatus : undefined }
}

/** Hourly cron. Quietly does nothing until the key is set, and a failed hour is simply skipped. */
export const pull = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!process.env.CONVEX_USAGE_KEY) return { ok: false as const }
    try {
      await ctx.runMutation(internal.usageForecast.record, { ...(await fetchUsage()), now: Date.now() })
      return { ok: true as const }
    } catch (e) {
      console.warn('usage pull failed:', e instanceof ConvexError ? e.data : e)
      return { ok: false as const }
    }
  },
})

export const gate = internalQuery({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdmin(ctx))) return null
    const last = await ctx.db.query('usageDays').withIndex('by_date').order('desc').first()
    return { updatedAt: last?.updatedAt ?? 0 }
  },
})

/** "Refresh now" in the dialog. Throttled so it can't be used to burn function calls. */
export const refresh = action({
  args: {},
  handler: async (ctx) => {
    const gate: { updatedAt: number } | null = await ctx.runQuery(internal.usageForecast.gate, {})
    if (!gate) throw new ConvexError('Admins only')
    if (Date.now() - gate.updatedAt < MIN_REFRESH_GAP) throw new ConvexError('Just refreshed. Try again in a minute.')
    await ctx.runMutation(internal.usageForecast.record, { ...(await fetchUsage()), now: Date.now() })
  },
})

export const record = internalMutation({
  args: {
    metrics: v.record(v.string(), v.object({ day: v.number(), month: v.number() })),
    seedStatus: v.optional(v.string()),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const date = isoDay(args.now)
    const row = await ctx.db.query('usageDays').withIndex('by_date', (q) => q.eq('date', date)).first()
    const doc = { date, updatedAt: args.now, seedStatus: args.seedStatus, metrics: args.metrics }
    if (row) await ctx.db.replace(row._id, doc)
    else await ctx.db.insert('usageDays', doc)

    const old = await ctx.db.query('usageDays').withIndex('by_date', (q) => q.lt('date', isoDay(args.now - KEEP_DAYS * 86_400_000))).take(5)
    for (const r of old) await ctx.db.delete(r._id)
  },
})

/**
 * The stored day records for the usage forecast. Null (not an error) for anyone but admins.
 * Analysis happens on the client (usageAnalysis.ts is pure) because queries must not read the clock.
 */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    if (!(await isAdmin(ctx))) return null
    const days = (await ctx.db.query('usageDays').withIndex('by_date').order('desc').take(31)).reverse()
    const latest = days[days.length - 1]
    return {
      configured: !!process.env.CONVEX_USAGE_KEY,
      updatedAt: latest?.updatedAt ?? null,
      seedStatus: latest?.seedStatus ?? null,
      records: days.map((d): DayRecord => ({ date: d.date, metrics: d.metrics })),
    }
  },
})
