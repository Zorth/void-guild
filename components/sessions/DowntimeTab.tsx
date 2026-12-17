'use client'

import { useState } from 'react'
import { useQuery, useMutation } from 'convex/react'
import { Hourglass, Minus, Plus, Shield, Undo2, Check } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/convex/_generated/api'
import { Id } from '@/convex/_generated/dataModel'
import { MAX_BANKED_DOWNTIME, resolveDowntime } from '@/convex/downtimeHelpers'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { HelpHint } from '@/components/ui/help-hint'
import DowntimeHelpers from './DowntimeHelpers'
import { cn } from '@/lib/utils'

interface Draft {
  earned: boolean
  spent: number
}

/**
 * Voidmaster helper for the start of a session: mark who spends how many downtime activities,
 * who keeps theirs for later and who was on time to earn a new one.
 */
export default function DowntimeTab({ sessionId }: { sessionId: Id<'sessions'> }) {
  const rows = useQuery(api.downtime.getSessionDowntime, { sessionId })
  const setDowntime = useMutation(api.downtime.setDowntime)
  const clearDowntime = useMutation(api.downtime.clearDowntime)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  if (rows === undefined) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }
  if (rows === null) return null

  const run = async (characterId: Id<'characters'>, fn: () => Promise<unknown>) => {
    setBusyId(characterId)
    try {
      await fn()
      setDrafts((d) => {
        const { [characterId]: _removed, ...rest } = d
        return rest
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save downtime')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4 max-w-3xl mx-auto w-full">
      <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
        <Hourglass className="h-4 w-4 text-purple-400" /> Downtime
        <HelpHint>
          Arriving on time earns <b>1</b> new downtime activity (the GM character earns one too). You can save up to{' '}
          <b>{MAX_BANKED_DOWNTIME}</b>. Spend any amount you have; what is left is kept, and anything over{' '}
          {MAX_BANKED_DOWNTIME} is wasted. A late character doesn&apos;t earn a new one but can still spend what they
          saved, unless they missed the window in which you handle downtime.
        </HelpHint>
      </div>

      {rows.map((row) => {
        const saved = row.record
        const draft = drafts[row.characterId] ?? {
          earned: saved?.earned ?? true,
          spent: saved?.spent ?? 0,
        }
        const result = resolveDowntime(row.bankedBefore, draft.earned, draft.spent)
        const update = (patch: Partial<Draft>) =>
          setDrafts((d) => ({ ...d, [row.characterId]: { ...draft, ...patch } }))
        const dirty = !saved || saved.earned !== draft.earned || saved.spent !== result.spent
        const outcome = result.spent > 0 ? 'Spends' : !draft.earned ? 'Late' : 'Keeps'

        return (
          <div key={row.characterId} className="p-4 rounded-xl bg-card/60 border border-border/60 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-sm truncate">{row.name}</span>
                {row.isGM && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-purple-300 bg-purple-500/15 border border-purple-500/30 px-1.5 py-0.5 rounded">
                    <Shield className="h-3 w-3" /> GM
                  </span>
                )}
                {saved && !dirty && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                    <Check className="h-3 w-3" /> Recorded
                  </span>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                Saved up: <b className="text-foreground">{row.bankedBefore}</b> / {MAX_BANKED_DOWNTIME}
              </span>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={draft.earned}
                  onChange={(e) => update({ earned: e.target.checked })}
                />
                On time (earns a new activity)
              </label>

              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Spends</span>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-7 w-7"
                  disabled={result.spent <= 0}
                  onClick={() => update({ spent: result.spent - 1 })}
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <span className="w-6 text-center font-mono font-bold">{result.spent}</span>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="h-7 w-7"
                  disabled={result.spent >= result.available}
                  onClick={() => update({ spent: result.spent + 1 })}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
                <span className="text-xs text-muted-foreground">of {result.available}</span>
              </div>
            </div>

            <DowntimeHelpers characterLevel={row.level} />

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-xs">
                <span
                  className={cn(
                    'font-bold',
                    outcome === 'Spends' && 'text-purple-300',
                    outcome === 'Keeps' && 'text-emerald-400',
                    outcome === 'Late' && 'text-muted-foreground'
                  )}
                >
                  {outcome}
                </span>
                <span className="text-muted-foreground">
                  {' · '}keeps {result.kept}
                  {result.wasted > 0 && <span className="text-amber-400"> · {result.wasted} wasted (over the cap)</span>}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {saved && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs gap-1"
                    disabled={busyId === row.characterId}
                    onClick={() => run(row.characterId, () => clearDowntime({ sessionId, characterId: row.characterId }))}
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={!dirty || busyId === row.characterId}
                  onClick={() =>
                    run(row.characterId, () =>
                      setDowntime({ sessionId, characterId: row.characterId, earned: draft.earned, spent: result.spent })
                    )
                  }
                >
                  {saved ? 'Update' : 'Record'}
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
