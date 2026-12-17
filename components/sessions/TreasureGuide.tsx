'use client'

import { useState } from 'react'
import { Scale } from 'lucide-react'
import { treasureGuide, clampLevel, TARGET_ITEM_SHARE, type TreasureLootItem, type TreasureMode } from '@/convex/treasureGuide'
import type { LootDistribution } from '@/convex/lootDistribution'
import { HelpHint } from '@/components/ui/help-hint'
import { cn } from '@/lib/utils'

interface TreasureGuideProps {
  loot: TreasureLootItem[]
  /** Session or quest level to start from; adjustable here. */
  defaultLevel?: number
  attendingIds: string[]
  distribution?: LootDistribution | null
  maxPlayers?: number
  /** Linked quest paying each hired adventurer: starts the guide in per-person mode. */
  questPaysPerPerson?: boolean
  /** Dungeon quest: lets the Voidmaster prepare loot for a deeper floor (the level rises with each floor). */
  dungeon?: {
    currentFloor: number
    totalFloors: number
    levelAtFloor: (floor: number) => number | undefined
  }
}

const fmt = (n: number) => `${Math.round(n * 100) / 100} gp`

/** Shows how close the entered loot is to the Pathfinder treasure guidelines. Never restricts anything. */
export default function TreasureGuide({ loot, defaultLevel, attendingIds, distribution, maxPlayers, questPaysPerPerson, dungeon }: TreasureGuideProps) {
  const [level, setLevel] = useState(defaultLevel ?? 1)
  const [partySizeOverride, setPartySizeOverride] = useState<number | null>(null)
  const [floor, setFloor] = useState(dungeon?.currentFloor ?? 1)
  const [modeOverride, setModeOverride] = useState<TreasureMode | null>(null)
  const mode: TreasureMode = modeOverride ?? (questPaysPerPerson ? 'perPerson' : 'session')

  const partySize = partySizeOverride ?? (attendingIds.length > 0 ? attendingIds.length : maxPlayers ?? 4)
  const g = treasureGuide(level, partySize, mode, loot, attendingIds, distribution)

  const diff = g.total - g.targetTotal
  const onTarget = Math.abs(diff) <= g.targetTotal * 0.1
  const tone = onTarget ? 'text-emerald-400' : 'text-amber-400'
  const pct = (n: number) => `${Math.round(n * 100)}%`

  const rows: { label: string; value: number; target: number }[] = [
    { label: 'Items', value: g.items, target: g.targetItems },
    { label: 'Coins & goods', value: g.currency, target: g.targetCurrency },
  ]

  return (
    <div className="rounded-lg border border-border/40 bg-muted/20 px-3.5 py-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 text-[11px]">
          <Scale className="h-3.5 w-3.5 text-purple-400" />
          Treasure Guide
          <HelpHint>
            Compares the loot you entered with the Pathfinder 2e treasure guideline (GM Core Table 10-9) for the
            level. Items are counted at full price; coins and trade goods count as currency, and items should be
            about {pct(TARGET_ITEM_SHARE)} of the loot. For a dungeon the level follows the entrance you picked and
            you can prepare for a deeper floor, which raises the level by 1 per floor. By default the target is a flat amount per session, so it
            doesn&apos;t change when players join or leave. Switch to &quot;Per person&quot; when a patron pays each
            hired adventurer, then the target is the per-person amount times the party size. A linked quest that pays
            per person switches this on by itself. It is only a guide and never restricts you.
          </HelpHint>
        </span>
        <div className="flex items-center gap-3">
          {dungeon && dungeon.totalFloors > dungeon.currentFloor && (
            <label className="flex items-center gap-1.5 text-muted-foreground">
              Floor
              <select
                className="h-7 rounded-md border border-border/60 bg-background px-1.5 text-xs text-foreground"
                value={floor}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  setFloor(next)
                  const lvl = dungeon.levelAtFloor(next)
                  if (lvl !== undefined) setLevel(lvl)
                }}
              >
                {Array.from({ length: dungeon.totalFloors - dungeon.currentFloor + 1 }, (_, i) => dungeon.currentFloor + i).map((f) => (
                  <option key={f} value={f}>{f}{f === dungeon.currentFloor ? ' (now)' : ''}</option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center gap-1.5 text-muted-foreground">
            Level
            <select
              className="h-7 rounded-md border border-border/60 bg-background px-1.5 text-xs text-foreground"
              value={clampLevel(level)}
              onChange={(e) => setLevel(Number(e.target.value))}
            >
              {Array.from({ length: 20 }, (_, i) => (
                <option key={i} value={i + 1}>{i + 1}</option>
              ))}
            </select>
          </label>
          <select
            aria-label="Target mode"
            className="h-7 rounded-md border border-border/60 bg-background px-1.5 text-xs text-foreground"
            value={mode}
            onChange={(e) => setModeOverride(e.target.value as TreasureMode)}
          >
            <option value="session">Per session</option>
            <option value="perPerson">Per person</option>
          </select>
          {mode === 'perPerson' && (
            <label className="flex items-center gap-1.5 text-muted-foreground">
              Players
              <select
                className="h-7 rounded-md border border-border/60 bg-background px-1.5 text-xs text-foreground"
                value={partySize}
                onChange={(e) => setPartySizeOverride(Number(e.target.value))}
              >
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i} value={i + 1}>{i + 1}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-muted-foreground">Total</span>
          <span className="font-mono">
            <b className="text-foreground">{fmt(g.total)}</b> / {fmt(g.targetTotal)}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-muted/50 overflow-hidden mt-1">
          <div
            className={cn('h-full rounded-full', onTarget ? 'bg-emerald-500' : 'bg-amber-500')}
            style={{ width: `${Math.min(100, g.targetTotal > 0 ? (g.total / g.targetTotal) * 100 : 0)}%` }}
          />
        </div>
        <p className={cn('mt-1', tone)}>
          {g.total === 0
            ? `Nothing entered yet. The guideline is about ${fmt(g.targetTotal)}.`
            : onTarget
              ? `Right around the guideline (${diff >= 0 ? '+' : '-'}${fmt(Math.abs(diff))}).`
              : diff < 0
                ? `Missing ${fmt(-diff)} compared to the guideline.`
                : `${fmt(diff)} over the guideline.`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {rows.map((r) => (
          <div key={r.label} className="rounded-md bg-card/60 border border-border/50 px-2.5 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{r.label}</div>
            <div className="font-mono">
              <b>{fmt(r.value)}</b>
              <span className="text-muted-foreground"> / {fmt(r.target)}</span>
            </div>
          </div>
        ))}
      </div>

      <p className="text-muted-foreground">
        {g.itemShare === null
          ? `Items should be about ${pct(TARGET_ITEM_SHARE)} of the loot.`
          : `Items are ${pct(g.itemShare)} of the loot (guideline about ${pct(TARGET_ITEM_SHARE)}).`}
      </p>
      {(g.fromQuest > 0 || g.unvalued > 0) && (
        <p className="text-muted-foreground">
          {g.fromQuest > 0 && <>Includes <b className="text-foreground font-mono">{fmt(g.fromQuest)}</b> from the quest reward. </>}
          {g.unvalued > 0 && (
            <span className="text-amber-400">
              {g.unvalued} item{g.unvalued === 1 ? ' has' : 's have'} no price set, so the total is higher in practice.
            </span>
          )}
        </p>
      )}
    </div>
  )
}
