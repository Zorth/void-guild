'use client'

import { useState } from 'react'
import { useAction } from 'convex/react'
import { ConvexError } from 'convex/values'
import { AlertTriangle, RefreshCw, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/convex/_generated/api'
import { Button } from '@/components/ui/button'
import { HelpHint } from '@/components/ui/help-hint'
import { CopyText } from '@/components/CopyText'
import { useUsageForecast } from '@/lib/useUsageForecast'
import type { Analysis, Level } from '@/convex/usageAnalysis'

const STALE_AFTER_MS = 3 * 3_600_000

const LEVEL: Record<Level, { label: string; bar: string; ghost: string; text: string; box: string }> = {
  ok: { label: 'On track', bar: 'bg-emerald-500', ghost: 'bg-emerald-500/25', text: 'text-emerald-400', box: '' },
  watch: { label: 'Jump spotted', bar: 'bg-sky-500', ghost: 'bg-sky-500/25', text: 'text-sky-400', box: 'border-sky-500/40 bg-sky-500/10 text-sky-200' },
  warn: { label: 'Heading for the limit', bar: 'bg-amber-500', ghost: 'bg-amber-500/25', text: 'text-amber-400', box: 'border-amber-500/40 bg-amber-500/10 text-amber-200' },
  danger: { label: 'Over or about to be', bar: 'bg-red-500', ghost: 'bg-red-500/25', text: 'text-red-400', box: 'border-red-500/40 bg-red-500/10 text-red-200' },
}

function value(n: number, unit: string) {
  if (unit === 'calls') return Math.round(n).toLocaleString('en-US')
  return `${n < 10 ? n.toFixed(2) : n.toFixed(1)} ${unit}`
}

const percent = (x: number) => `${x < 0.1 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`

function headline(m: Analysis) {
  const spike = m.spike ? ` ${m.spike.when === 'today' ? 'Today is' : 'Yesterday was'} running at ${m.spike.factor.toFixed(1)}x a normal day.` : ''
  if (m.pct !== undefined && m.pct >= 1) return `${m.label} has reached its monthly limit.${spike}`
  if (m.level === 'danger') return `${m.label} is on course to pass its monthly limit (${value(m.projected, m.unit)} projected by month end).${spike}`
  if (m.level === 'warn') return `${m.label} is heading for ${percent(m.projectedPct ?? 0)} of its monthly limit by month end.${spike}`
  return `${m.label}:${spike}`
}

/** True when any tracked metric needs attention; used to flag the menu entry. */
export function usageNeedsAttention(metrics: Analysis[] | undefined) {
  return !!metrics?.some((m) => m.level === 'warn' || m.level === 'danger')
}

function MetricCard({ m, history }: { m: Analysis; history: { date: string; value: number }[] }) {
  const style = LEVEL[m.level]
  const max = Math.max(...history.map((h) => h.value), 1)
  return (
    <section className="space-y-3 rounded border border-zinc-800 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">{m.label}</h4>
          <p className="text-xs text-zinc-400">
            {m.limit !== undefined ? `Free plan: ${value(m.limit, m.unit)} a month` : 'No documented free plan limit'}
          </p>
        </div>
        <span className={`text-[11px] font-medium ${style.text}`}>{style.label}</span>
      </div>

      <div>
        <p className="text-xl font-semibold tracking-tight">
          {value(m.monthToDate, m.unit)}
          {m.pct !== undefined && <span className="ml-2 text-sm font-normal text-zinc-400">{percent(m.pct)} used</span>}
        </p>
        {m.limit !== undefined && (
          <div
            className="relative mt-2 h-2 overflow-hidden rounded-full bg-zinc-800"
            role="meter"
            aria-label={`${m.label} used this month`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round((m.pct ?? 0) * 100))}
          >
            <div className={`absolute inset-y-0 left-0 ${style.ghost}`} style={{ width: `${Math.min(100, (m.projectedPct ?? 0) * 100)}%` }} />
            <div className={`absolute inset-y-0 left-0 ${style.bar}`} style={{ width: `${Math.min(100, (m.pct ?? 0) * 100)}%` }} />
          </div>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-zinc-400">Today so far</dt>
          <dd className="font-medium">{value(m.todaySoFar, m.unit)}</dd>
        </div>
        <div>
          <dt className="text-zinc-400">Typical day</dt>
          <dd className="font-medium">{m.baselineDaily !== undefined ? value(m.baselineDaily, m.unit) : 'Learning…'}</dd>
        </div>
        <div>
          <dt className="text-zinc-400">Month end</dt>
          <dd className="font-medium">{value(m.projected, m.unit)}</dd>
        </div>
      </dl>

      {history.length > 1 && (
        <div className="flex h-12 items-end gap-px" role="img" aria-label={`${m.label} per day, last ${history.length} days`}>
          {history.map((h, i) => (
            <div
              key={h.date}
              title={`${h.date}: ${value(h.value, m.unit)}`}
              className={`flex-1 rounded-t-sm ${i === history.length - 1 ? style.bar : 'bg-zinc-600'}`}
              style={{ height: `${Math.max(4, (h.value / max) * 100)}%` }}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export function UsageForecast({ enabled }: { enabled: boolean }) {
  const data = useUsageForecast(enabled)
  const refresh = useAction(api.usageForecast.refresh)
  const [busy, setBusy] = useState(false)
  const [now] = useState(() => Date.now())

  const onRefresh = async () => {
    setBusy(true)
    try {
      await refresh({})
      toast.success('Usage updated.')
    } catch (e) {
      console.error('Usage forecast refresh failed', e)
      toast.error(e instanceof ConvexError && typeof e.data === 'string' ? e.data : "Couldn't update usage.")
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <p className="text-sm text-zinc-400">{data === null ? 'Admins only.' : 'Loading…'}</p>

  const alerts = data.metrics.filter((m) => m.level !== 'ok')
  const stale = data.updatedAt !== null && now - data.updatedAt > STALE_AFTER_MS

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Function calls &amp; database I/O</h3>
        <HelpHint>
          Read hourly from this deployment&apos;s own usage numbers. <strong>Month end</strong> is the month so far plus the average of the last
          three finished days for each remaining day. A jump is flagged when a day runs at 2.5x the typical day or more. Convex applies the free
          limits to the whole team, so a dev deployment or another project counts against the same allowance. Tracking costs about 1,500
          function calls a month.
        </HelpHint>
        {data.configured && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={onRefresh} disabled={busy}>
            <RefreshCw className={`mr-2 h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        )}
      </div>

      {!data.configured && (
        <div className="space-y-2 rounded border border-zinc-700 bg-zinc-900 p-3 text-xs text-zinc-300">
          <p>
            Usage tracking needs a production deploy key (Convex dashboard, Settings, URL &amp; Deploy Key). Store it in the Convex environment,
            not in the app&apos;s env files:
          </p>
          <CopyText text={'npx convex env set --prod CONVEX_USAGE_KEY "<deploy key>"'} />
          <p className="text-zinc-400">Numbers appear after the next run (five past the hour), or press Refresh once the key is set.</p>
        </div>
      )}

      {alerts.map((m) => (
        <div key={m.key} role="alert" className={`flex gap-2 rounded border p-2 text-sm ${LEVEL[m.level].box}`}>
          {m.spike ? <TrendingUp className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          <p>
            {headline(m)}
            {m.limit !== undefined && (
              <span className="opacity-80">
                {' '}
                {value(m.monthToDate, m.unit)} of {value(m.limit, m.unit)} used so far this month.
              </span>
            )}
          </p>
        </div>
      ))}

      {data.configured && data.updatedAt === null && (
        <p className="text-xs text-zinc-400">No usage recorded yet. Press Refresh, or wait for the next hourly update.</p>
      )}

      {data.updatedAt !== null && (
        <>
          <p className="text-xs text-zinc-400">
            Updated {new Date(data.updatedAt).toLocaleString()}. Figures are for the current UTC month.
            {stale && <span className="text-amber-400"> That is older than expected, so the hourly pull may be failing.</span>}
            {data.seedStatus && data.seedStatus !== 'complete' && (
              <span className="text-amber-400"> Convex is still loading this deployment&apos;s history, so totals may read low for now.</span>
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.metrics.map((m) => (
              <MetricCard
                key={m.key}
                m={m}
                history={data.history.filter((h) => h.values[m.key] !== undefined).map((h) => ({ date: h.date, value: h.values[m.key] }))}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
