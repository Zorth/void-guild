'use client'

import { useState } from 'react'
import { useAction, useQuery } from 'convex/react'
import { AlertTriangle, CheckCircle2, ExternalLink, RefreshCw, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/convex/_generated/api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** Convex Free/Starter included quota for database storage. */
const DB_STORAGE_LIMIT_BYTES = 0.5 * 1024 ** 3
const DOC_LIMIT_BYTES = 1024 * 1024
/** A single query/mutation may read at most 32,768 documents. */
const TX_READ_LIMIT = 32_768
/** Tables the CLAUDE.md rules flag as dangerous to scan in one reactive query. */
const SCAN_SENSITIVE_TABLES = new Set(['characters', 'sessions', 'users', 'worlds'])
const WARN_RATIO = 0.7
const CRITICAL_RATIO = 0.9
const DASHBOARD_URL = 'https://dashboard.convex.dev/t/team/usage'

type Severity = 'ok' | 'warn' | 'critical'
interface Warning {
  severity: Exclude<Severity, 'ok'>
  title: string
  detail: string
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}

function severityFor(ratio: number): Severity {
  if (ratio >= CRITICAL_RATIO) return 'critical'
  if (ratio >= WARN_RATIO) return 'warn'
  return 'ok'
}

const barColor: Record<Severity, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  critical: 'bg-red-500',
}

function UsageBar({ label, used, limit, format }: { label: string; used: number; limit: number; format: (n: number) => string }) {
  const ratio = used / limit
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-zinc-300">
        <span>{label}</span>
        <span>
          {format(used)} / {format(limit)} ({(ratio * 100).toFixed(1)}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded bg-zinc-800">
        <div className={`h-full ${barColor[severityFor(ratio)]}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
    </div>
  )
}

export function UsageStatsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const snapshot = useQuery(api.usageStats.getSnapshot, open ? {} : 'skip')
  const refresh = useAction(api.usageStats.refreshSnapshot)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      const result = await refresh()
      if (result.skipped) toast.info('Measured less than 10 minutes ago; showing the existing numbers.')
    } catch (e) {
      console.error('Usage refresh failed', e)
      toast.error('Failed to measure usage')
    } finally {
      setIsRefreshing(false)
    }
  }

  const tables = snapshot?.tables ?? []
  const totalBytes = tables.reduce((sum, t) => sum + t.bytes, 0)
  const totalDocs = tables.reduce((sum, t) => sum + t.count, 0)

  const previousBytes = snapshot?.previousTables?.reduce((sum, t) => sum + t.bytes, 0)
  const windowDays =
    snapshot?.previousTakenAt !== undefined ? (snapshot.takenAt - snapshot.previousTakenAt) / 86_400_000 : 0
  const growthPerDay = previousBytes !== undefined && windowDays > 0 ? (totalBytes - previousBytes) / windowDays : null
  const daysToLimit =
    growthPerDay !== null && growthPerDay > 0 ? (DB_STORAGE_LIMIT_BYTES - totalBytes) / growthPerDay : null

  const warnings: Warning[] = []
  if (snapshot) {
    const storageRatio = totalBytes / DB_STORAGE_LIMIT_BYTES
    if (severityFor(storageRatio) !== 'ok') {
      warnings.push({
        severity: severityFor(storageRatio) as 'warn' | 'critical',
        title: 'Database storage nearing the plan limit',
        detail: `Estimated ${formatBytes(totalBytes)} of ${formatBytes(DB_STORAGE_LIMIT_BYTES)} (indexes add to the real figure).`,
      })
    }
    if (daysToLimit !== null && daysToLimit < 90) {
      warnings.push({
        severity: daysToLimit < 30 ? 'critical' : 'warn',
        title: 'Storage growth projects to hit the limit soon',
        detail: `At ${formatBytes(growthPerDay ?? 0)}/day, the limit is reached in about ${Math.max(0, Math.round(daysToLimit))} days.`,
      })
    }
    for (const t of tables) {
      const docRatio = t.maxDocBytes / DOC_LIMIT_BYTES
      if (severityFor(docRatio) !== 'ok') {
        warnings.push({
          severity: severityFor(docRatio) as 'warn' | 'critical',
          title: `Large document in "${t.name}"`,
          detail: `Largest document is ${formatBytes(t.maxDocBytes)} of the 1 MB limit; move unbounded arrays to a child table.`,
        })
      }
      if (SCAN_SENSITIVE_TABLES.has(t.name) && severityFor(t.count / TX_READ_LIMIT) !== 'ok') {
        warnings.push({
          severity: severityFor(t.count / TX_READ_LIMIT) as 'warn' | 'critical',
          title: `"${t.name}" is approaching the per-transaction read cap`,
          detail: `${t.count.toLocaleString()} documents vs the 32,768 read limit; full scans of this table will soon fail.`,
        })
      }
    }
  }
  warnings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Usage stats</DialogTitle>
          <DialogDescription>
            Database size and growth measured from the app, compared with Convex Free/Starter limits. Function calls and
            bandwidth are not available to the app; check the Convex dashboard for those.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={handleRefresh} disabled={isRefreshing}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            {isRefreshing ? 'Measuring…' : 'Measure now'}
          </Button>
          <Button size="sm" variant="outline" asChild>
            <a href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              Convex dashboard usage
            </a>
          </Button>
          <span className="text-xs text-zinc-400">
            {snapshot ? `Last measured ${new Date(snapshot.takenAt).toLocaleString()}` : 'Not measured yet'}
          </span>
        </div>
        <p className="text-xs text-zinc-500">
          Measuring reads every document once, which counts toward the 1 GB database I/O quota. Run it sparingly.
        </p>

        {snapshot === undefined && <p className="text-sm text-zinc-400">Loading…</p>}
        {snapshot === null && (
          <p className="text-sm text-zinc-400">No measurement yet. Press &quot;Measure now&quot; to take the first one.</p>
        )}

        {snapshot && (
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Warnings</h3>
              {warnings.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" /> Database size and document limits look fine.
                </div>
              ) : (
                warnings.map((w, i) => (
                  <div
                    key={`${w.title}-${i}`}
                    className={`flex gap-2 rounded border p-2 text-sm ${
                      w.severity === 'critical'
                        ? 'border-red-500/40 bg-red-500/10 text-red-200'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    {w.severity === 'critical' ? (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div>
                      <div className="font-medium">{w.title}</div>
                      <div className="text-xs opacity-80">{w.detail}</div>
                    </div>
                  </div>
                ))
              )}
              <div className="flex gap-2 rounded border border-zinc-700 bg-zinc-900 p-2 text-xs text-zinc-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>
                  Not checked here: function calls (1M/month) and database I/O (1 GB/month). Only the Convex dashboard
                  can show those, so use the dashboard link above to see whether you are over.
                </span>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Limits</h3>
              <UsageBar label="Database storage (estimate)" used={totalBytes} limit={DB_STORAGE_LIMIT_BYTES} format={formatBytes} />
              <div className="text-xs text-zinc-400">
                {totalDocs.toLocaleString()} documents total
                {growthPerDay !== null && ` · ${growthPerDay >= 0 ? '+' : ''}${formatBytes(Math.abs(growthPerDay))}/day since last baseline`}
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Tables</h3>
              <div className="overflow-hidden rounded border border-zinc-800">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-900 text-left text-zinc-400">
                    <tr>
                      <th className="p-2">Table</th>
                      <th className="p-2 text-right">Docs</th>
                      <th className="p-2 text-right">Size</th>
                      <th className="p-2 text-right">Largest doc</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...tables]
                      .sort((a, b) => b.bytes - a.bytes)
                      .map((t) => (
                        <tr key={t.name} className="border-t border-zinc-800">
                          <td className="p-2">{t.name}</td>
                          <td className="p-2 text-right">{t.count.toLocaleString()}</td>
                          <td className="p-2 text-right">{formatBytes(t.bytes)}</td>
                          <td className="p-2 text-right">{formatBytes(t.maxDocBytes)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
