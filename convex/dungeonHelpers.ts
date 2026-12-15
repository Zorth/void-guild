/**
 * Dungeon vocabulary: a *floor* is a step of the dungeon (one session each); a *level* is the PF / D&D
 * character level of the content. Stored field names (`totalDungeonLevels`, `currentDungeonLevel`,
 * `startLevel`) are legacy and always mean floors.
 */
export type DungeonEntrance = {
  name: string
  startLevel: number // starting floor
  levelPF?: number // PF level of the content at the starting floor
  levelDnD?: number // D&D level of the content at the starting floor
}

/** With 2+ entrances the quest has no single level of its own (shown as "V"); each entrance carries its own. */
export const hasMultipleEntrances = (entrances: DungeonEntrance[] | undefined): boolean =>
  (entrances?.length ?? 0) > 1

/**
 * Validates and cleans entrances for a dungeon with `totalFloors` floors. Fewer than 2 entrances is
 * just a plain dungeon, so it returns undefined. Throws on impossible layouts.
 */
export function normalizeDungeonEntrances(
  entrances: DungeonEntrance[] | undefined,
  totalFloors: number,
): DungeonEntrance[] | undefined {
  if (!entrances || entrances.length < 2) return undefined
  if (entrances.length > totalFloors) {
    throw new Error(`A ${totalFloors}-floor dungeon can have at most ${totalFloors} entrances.`)
  }
  const seen = new Set<number>()
  const cleaned = entrances.map((e) => {
    const name = e.name.trim()
    if (!name) throw new Error('Every entrance needs a name.')
    const startLevel = Math.round(e.startLevel)
    if (startLevel < 1 || startLevel > totalFloors) {
      throw new Error(`Entrance "${name}" must start on a floor between 1 and ${totalFloors}.`)
    }
    if (seen.has(startLevel)) throw new Error(`Two entrances start on floor ${startLevel}.`)
    seen.add(startLevel)
    return {
      name,
      startLevel,
      levelPF: e.levelPF !== undefined ? Math.max(0, Math.round(e.levelPF)) : undefined,
      levelDnD: e.levelDnD !== undefined ? Math.max(0, Math.round(e.levelDnD)) : undefined,
    }
  })
  return cleaned.sort((a, b) => a.startLevel - b.startLevel)
}

/** PF / D&D level of the dungeon at `floor`, derived from the entrance that leads onto it (+1 level per floor). */
export function levelsAtFloor(
  entrances: DungeonEntrance[],
  floor: number,
): { levelPF: number | undefined; levelDnD: number | undefined } {
  const sorted = [...entrances].sort((a, b) => a.startLevel - b.startLevel)
  const entrance = [...sorted].reverse().find((e) => e.startLevel <= floor) ?? sorted[0]
  const offset = floor - entrance.startLevel
  return {
    levelPF: entrance.levelPF !== undefined ? entrance.levelPF + offset : undefined,
    levelDnD: entrance.levelDnD !== undefined ? entrance.levelDnD + offset : undefined,
  }
}

/**
 * Entrances still worth offering: those on the active floor or deeper. Entrances onto floors that are
 * already cleared disappear, and reappear on their own if the active floor is lowered again.
 */
export function availableEntrances<T extends { startLevel: number }>(
  entrances: T[] | undefined,
  currentFloor: number | undefined,
): T[] {
  const floor = currentFloor || 1
  return (entrances ?? []).filter((e) => e.startLevel >= floor)
}
