'use client'

import { DoorOpen, Castle, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { levelsAtFloor, type DungeonEntrance } from '@/convex/dungeonHelpers'

/** One colour per entrance; static class strings so Tailwind keeps them. */
const ENTRANCE_COLORS = [
  { bar: 'bg-orange-500/25 border-orange-500/50', text: 'text-orange-300', dot: 'bg-orange-400' },
  { bar: 'bg-sky-500/25 border-sky-500/50', text: 'text-sky-300', dot: 'bg-sky-400' },
  { bar: 'bg-emerald-500/25 border-emerald-500/50', text: 'text-emerald-300', dot: 'bg-emerald-400' },
  { bar: 'bg-fuchsia-500/25 border-fuchsia-500/50', text: 'text-fuchsia-300', dot: 'bg-fuchsia-400' },
  { bar: 'bg-yellow-500/25 border-yellow-500/50', text: 'text-yellow-300', dot: 'bg-yellow-400' },
  { bar: 'bg-rose-500/25 border-rose-500/50', text: 'text-rose-300', dot: 'bg-rose-400' },
  { bar: 'bg-violet-500/25 border-violet-500/50', text: 'text-violet-300', dot: 'bg-violet-400' },
  { bar: 'bg-teal-500/25 border-teal-500/50', text: 'text-teal-300', dot: 'bg-teal-400' },
]

interface DungeonFloorDiagramProps {
  totalFloors: number
  /** Active floor (the next session is played here). */
  currentFloor: number
  /** Entrances as being edited; only 2+ count as "multiple entrances". */
  entrances: DungeonEntrance[]
  /** The quest's own PF / D&D level at the active floor, used when there are no multiple entrances. */
  levelPF?: number | null
  levelDnD?: number | null
  className?: string
}

/** Vertical map of a dungeon: floor 1 on top, each floor coloured by the entrance(s) that lead onto it. */
export default function DungeonFloorDiagram({
  totalFloors,
  currentFloor,
  entrances,
  levelPF,
  levelDnD,
  className,
}: DungeonFloorDiagramProps) {
  const multiple = entrances.length > 1
  const sorted = [...entrances].sort((a, b) => a.startLevel - b.startLevel)
  const floors = Array.from({ length: totalFloors }, (_, i) => i + 1)

  const startFloorCounts = new Map<number, number>()
  sorted.forEach((e) => startFloorCounts.set(e.startLevel, (startFloorCounts.get(e.startLevel) ?? 0) + 1))
  const hasDuplicate = [...startFloorCounts.values()].some((n) => n > 1)
  const tooMany = multiple && entrances.length > totalFloors
  const outOfRange = sorted.some((e) => e.startLevel < 1 || e.startLevel > totalFloors)

  /** Index into `sorted` of the entrance whose stretch contains this floor; -1 before the first entrance. */
  const entranceIndexAt = (floor: number) => {
    let idx = -1
    sorted.forEach((e, i) => {
      if (e.startLevel <= floor) idx = i
    })
    return idx
  }

  const levelsFor = (floor: number) => {
    if (multiple && !hasDuplicate && !outOfRange) return levelsAtFloor(sorted, floor)
    if (!multiple) {
      const offset = floor - currentFloor
      return {
        levelPF: levelPF != null ? levelPF + offset : undefined,
        levelDnD: levelDnD != null ? levelDnD + offset : undefined,
      }
    }
    return { levelPF: undefined, levelDnD: undefined }
  }

  return (
    <div className={cn('rounded-lg border border-orange-500/30 bg-card/95 backdrop-blur-md p-3 shadow-lg text-xs', className)}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="font-bold text-orange-200 flex items-center gap-1.5">
          <Castle className="h-3.5 w-3.5 text-orange-400" />
          Dungeon layout
        </span>
        <span className="text-[10px] text-muted-foreground">
          {totalFloors} floor{totalFloors === 1 ? '' : 's'}
        </span>
      </div>

      <div className="mb-2 flex items-center gap-1.5 text-[10px]">
        <span className="text-muted-foreground">Quest level:</span>
        {multiple ? (
          <span className="px-1.5 rounded bg-orange-500/20 text-orange-300 font-bold" title="Varies by entrance">V</span>
        ) : (
          <span className="text-foreground font-semibold">
            {levelPF != null || levelDnD != null
              ? [levelPF != null ? `PF ${levelPF}` : null, levelDnD != null ? `D&D ${levelDnD}` : null].filter(Boolean).join(' / ')
              : 'TBD'}
          </span>
        )}
      </div>

      <div className="space-y-1">
        {floors.map((floor) => {
          const idx = multiple ? entranceIndexAt(floor) : 0
          const color = idx >= 0 ? ENTRANCE_COLORS[idx % ENTRANCE_COLORS.length] : null
          const entrancesHere = sorted.filter((e) => e.startLevel === floor)
          const isCurrent = floor === currentFloor
          const isDone = floor < currentFloor
          const lv = levelsFor(floor)
          return (
            <div
              key={floor}
              className={cn(
                'flex items-center gap-1.5 rounded border px-1.5 py-1 min-h-6',
                color ? color.bar : 'border-dashed border-border/60 bg-muted/20',
                isDone && 'opacity-50',
                isCurrent && 'ring-2 ring-orange-400',
              )}
            >
              <span className="w-10 shrink-0 font-bold tabular-nums">F{floor}</span>
              <span className="flex-1 min-w-0 truncate">
                {entrancesHere.map((e, i) => {
                  const ci = sorted.indexOf(e)
                  return (
                    <span key={i} className={cn('inline-flex items-center gap-0.5 font-semibold', ENTRANCE_COLORS[ci % ENTRANCE_COLORS.length].text)}>
                      <DoorOpen className="h-3 w-3" />
                      {e.name.trim() || `Entrance ${ci + 1}`}
                    </span>
                  )
                })}
                {!color && multiple && entrancesHere.length === 0 && (
                  <span className="text-muted-foreground italic">no entrance</span>
                )}
              </span>
              <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                {lv.levelPF !== undefined && <span>PF {lv.levelPF}</span>}
                {lv.levelPF !== undefined && lv.levelDnD !== undefined && ' · '}
                {lv.levelDnD !== undefined && <span>D&D {lv.levelDnD}</span>}
              </span>
              {isCurrent && <span className="shrink-0 text-[9px] font-bold text-orange-300">NOW</span>}
            </div>
          )
        })}
      </div>

      {multiple && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
          {sorted.map((e, i) => (
            <span key={i} className="inline-flex items-center gap-1 text-muted-foreground">
              <span className={cn('h-2 w-2 rounded-full', ENTRANCE_COLORS[i % ENTRANCE_COLORS.length].dot)} />
              {e.name.trim() || `Entrance ${i + 1}`} (F{e.startLevel})
            </span>
          ))}
        </div>
      )}

      {(tooMany || hasDuplicate || outOfRange) && (
        <p className="mt-2 flex items-start gap-1 text-[10px] text-destructive">
          <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
          <span>
            {tooMany && `Only ${totalFloors} entrance${totalFloors === 1 ? '' : 's'} fit in ${totalFloors} floors. `}
            {hasDuplicate && 'Two entrances share a floor. '}
            {outOfRange && 'An entrance is outside the dungeon.'}
          </span>
        </p>
      )}
      {multiple && sorted[0] && sorted[0].startLevel > 1 && !outOfRange && (
        <p className="mt-2 text-[10px] text-muted-foreground">Floors before the first entrance can't be reached.</p>
      )}
    </div>
  )
}
