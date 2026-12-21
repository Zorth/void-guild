// Turns the hourly usage snapshots into "where will this month end up" and "did something just jump" answers.
// Pure functions only, so they can be tested without a deployment.

export type MetricDef = {
  key: string; // the name Convex's usage API uses
  label: string
  unit: string
  limit?: number; // monthly cap on the free plan, when Convex documents one
}

// Free plan caps (https://docs.convex.dev/production/state/limits). Only the two that have actually been hit are tracked.
export const METRICS: MetricDef[] = [
  { key: 'functionCalls', label: 'Function calls', unit: 'calls', limit: 1_000_000 },
  { key: 'databaseIoGb', label: 'Database I/O', unit: 'GB', limit: 1 },
]

export type DayRecord = { date: string; metrics: Record<string, { day: number; month: number }> }

export type Level = 'ok' | 'watch' | 'warn' | 'danger'

export type Analysis = {
  key: string
  label: string
  unit: string
  limit?: number
  monthToDate: number
  todaySoFar: number
  /** Where the month ends up if usage carries on at its recent daily rate */
  projected: number
  pct?: number
  projectedPct?: number
  /** Typical full day (median of the last week) and the recent daily rate used for the projection */
  baselineDaily?: number
  recentDaily: number
  spike: { when: 'today' | 'yesterday'; factor: number } | null
  level: Level
}

const DAY_MS = 86_400_000
const SPIKE_FACTOR = 2.5
const WARN_AT = 0.8; // of the monthly cap, as projected for month end

export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

function median(xs: number[]) {
  if (xs.length === 0) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** `days` must be sorted oldest first. */
export function analyze(def: MetricDef, days: DayRecord[], now: number): Analysis {
  const today = isoDay(now)
  const month = today.slice(0, 7)
  const d = new Date(now)
  const dayOfMonth = d.getUTCDate()
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  const startOfDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), dayOfMonth)
  const fractionOfDay = (now - startOfDay) / DAY_MS

  const withMetric = days.filter((r) => r.metrics[def.key])
  const latest = withMetric[withMetric.length - 1]
  const monthToDate = latest && latest.date.slice(0, 7) === month ? latest.metrics[def.key].month : 0
  const todaySoFar = latest?.date === today ? latest.metrics[def.key].day : 0

  // Finished days from the past week (a day's last snapshot is at most an hour short of its true total)
  const weekAgo = isoDay(now - 7 * DAY_MS)
  const completed = withMetric.filter((r) => r.date < today && r.date >= weekAgo).map((r) => ({ date: r.date, value: r.metrics[def.key].day }))
  const baselineDaily = completed.length >= 3 ? median(completed.map((c) => c.value)) : undefined

  // Projection: month to date plus the recent rate for the rest of the month. With no finished days yet, use the month's own pace.
  const recent = completed.slice(-3)
  const recentDaily = recent.length > 0 ? recent.reduce((a, c) => a + c.value, 0) / recent.length : monthToDate / Math.max(0.25, dayOfMonth - 1 + fractionOfDay)
  const remainingDays = daysInMonth - (dayOfMonth - 1) - fractionOfDay
  const projected = monthToDate + recentDaily * remainingDays

  // A spike is a day well above the typical one, and big enough to matter (at least a tenth of an even day's share of the cap)
  const minimum = def.limit ? (def.limit / 30) * 0.1 : 0
  let spike: Analysis['spike'] = null
  if (baselineDaily && baselineDaily > 0) {
    if (fractionOfDay >= 0.25 && todaySoFar >= minimum && todaySoFar > baselineDaily * fractionOfDay * SPIKE_FACTOR) {
      spike = { when: 'today', factor: todaySoFar / (baselineDaily * fractionOfDay) }
    } else {
      const yesterday = completed.find((c) => c.date === isoDay(now - DAY_MS))
      const others = completed.filter((c) => c !== yesterday).map((c) => c.value)
      const normal = others.length >= 3 ? median(others) : undefined
      if (yesterday && normal && normal > 0 && yesterday.value >= minimum && yesterday.value >= normal * SPIKE_FACTOR) {
        spike = { when: 'yesterday', factor: yesterday.value / normal }
      }
    }
  }

  const pct = def.limit ? monthToDate / def.limit : undefined
  const projectedPct = def.limit ? projected / def.limit : undefined
  let level: Level = 'ok'
  if (pct !== undefined && projectedPct !== undefined) {
    if (pct >= 1 || projectedPct >= 1) level = 'danger'
    else if (projectedPct >= WARN_AT || (spike && projectedPct >= 0.5)) level = 'warn'
  }
  if (level === 'ok' && spike) level = 'watch'

  return { key: def.key, label: def.label, unit: def.unit, limit: def.limit, monthToDate, todaySoFar, projected, pct, projectedPct, baselineDaily, recentDaily, spike, level }
}
