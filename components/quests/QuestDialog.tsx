'use client'

import QuestRewardGuide from './QuestRewardGuide'
import { useAdminMode } from '@/components/AdminModeProvider'
import { useState, useEffect } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { Id } from '@/convex/_generated/dataModel'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { Scroll, Sword, Trophy, User, Hash, Coins, Sparkles, Globe, EyeOff, Castle, Plus, Trash2, DoorOpen, Compass } from 'lucide-react'
import { cn } from '@/lib/utils'
import { createPortal } from 'react-dom'
import DungeonFloorDiagram from '@/components/quests/DungeonFloorDiagram'
import { HelpHint } from '@/components/ui/help-hint'

interface QuestDialogProps {
  isOpen: boolean
  onClose: () => void
  worldId?: Id<'worlds'>
  isWorldOwner?: boolean
  quest?: {
    _id: Id<'quests'>
    name: string
    level?: number
    levelPF?: number
    levelDnD?: number
    description?: string
    questgiver?: string
    reward?: string
    rewardType?: 'party' | 'per_person'
    rewardMoneyGP?: number
    rewardOther?: string
    tags?: string[]
    worldId?: Id<'worlds'>
    isHidden?: boolean
    characterId?: Id<'characters'>
    characterName?: string
    characterRank?: string
    isSponsored?: boolean
    sponsoredAmount?: string
    netCost?: string
    isDungeon?: boolean
    isExpedition?: boolean
    totalDungeonLevels?: number
    showTotalDungeonLevels?: boolean
    currentDungeonLevel?: number
    dungeonEntrances?: Array<{
      name: string
      startLevel: number
      levelPF?: number
      levelDnD?: number
    }>
  }
}

export default function QuestDialog({ isOpen, onClose, worldId, isWorldOwner = false, quest }: QuestDialogProps) {
  const [name, setName] = useState('')
  const [levelPF, setLevelPF] = useState<number | null>(null)
  const [levelDnD, setLevelDnD] = useState<number | null>(null)
  const [description, setDescription] = useState('')
  const [questgiver, setQuestgiver] = useState('')
  const [rewardType, setRewardType] = useState<'party' | 'per_person'>('party')
  const [rewardMoneyGP, setRewardMoneyGP] = useState<string>('')
  const [rewardOther, setRewardOther] = useState<string>('')
  const [tagsString, setTagsString] = useState('')
  const [isGlobal, setIsGlobal] = useState(false)
  const [isHidden, setIsHidden] = useState(false)
  const [isDungeon, setIsDungeon] = useState(false)
  const [isExpedition, setIsExpedition] = useState(false)
  const [totalDungeonLevels, setTotalDungeonLevels] = useState<number>(3)
  const [showTotalDungeonLevels, setShowTotalDungeonLevels] = useState<boolean>(false)
  const [currentDungeonLevel, setCurrentDungeonLevel] = useState<number>(1)
  const [dungeonEntrances, setDungeonEntrances] = useState<Array<{ name: string; startLevel: number; levelPF?: number; levelDnD?: number }>>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { isAdmin } = useAdminMode()
  // Multiple entrances make the quest level "V": each entrance carries its own PF / D&D level instead.
  const hasMultipleEntrances = isDungeon && dungeonEntrances.length > 1
  const floorsRemaining = Math.max(0, totalDungeonLevels - currentDungeonLevel + 1)
  const entranceFloorCounts = dungeonEntrances.reduce<Record<number, number>>((acc, e) => {
    acc[e.startLevel] = (acc[e.startLevel] ?? 0) + 1
    return acc
  }, {})
  const entranceError = !isDungeon || dungeonEntrances.length < 2
    ? null
    : dungeonEntrances.length > totalDungeonLevels
      ? `A ${totalDungeonLevels}-floor dungeon can have at most ${totalDungeonLevels} entrances.`
      : Object.values(entranceFloorCounts).some((n) => n > 1)
        ? 'Two entrances start on the same floor.'
        : dungeonEntrances.some((e) => e.startLevel < 1 || e.startLevel > totalDungeonLevels)
          ? 'An entrance starts outside the dungeon floors.'
          : dungeonEntrances.some((e) => !e.name.trim())
            ? 'Every entrance needs a name.'
            : null
  const createQuest = useMutation(api.quests.createQuest)
  const updateQuest = useMutation(api.quests.updateQuest)

  useEffect(() => {
    if (quest) {
      setName(quest.name)
      // Migration logic: if level exists but levelPF doesn't, use level as levelPF
      setLevelPF(quest.levelPF ?? quest.level ?? null)
      setLevelDnD(quest.levelDnD ?? null)
      setDescription(quest.description || '')
      setQuestgiver(quest.questgiver || '')
      setRewardType(quest.rewardType || 'party')
      setRewardMoneyGP(quest.rewardMoneyGP !== undefined ? String(quest.rewardMoneyGP) : '')
      setRewardOther(quest.rewardOther || (!quest.rewardMoneyGP && quest.reward ? quest.reward : ''))
      setTagsString(quest.tags?.join(', ') || '')
      setIsGlobal(!quest.worldId)
      setIsHidden(Boolean(quest.isHidden))
      setIsDungeon(Boolean(quest.isDungeon))
      setIsExpedition(Boolean(quest.isExpedition))
      setTotalDungeonLevels(quest.totalDungeonLevels || 3)
      setShowTotalDungeonLevels(Boolean(quest.showTotalDungeonLevels))
      setCurrentDungeonLevel(quest.currentDungeonLevel || 1)
      setDungeonEntrances(quest.dungeonEntrances || [])
    } else {
      setName('')
      setLevelPF(null)
      setLevelDnD(null)
      setDescription('')
      setQuestgiver('')
      setRewardType('party')
      setRewardMoneyGP('')
      setRewardOther('')
      setTagsString('')
      setIsGlobal(!worldId)
      setIsHidden(false)
      setIsDungeon(false)
      setIsExpedition(false)
      setTotalDungeonLevels(3)
      setShowTotalDungeonLevels(false)
      setCurrentDungeonLevel(1)
      setDungeonEntrances([])
    }
  }, [quest, isOpen, worldId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (entranceError) {
      toast.error(entranceError)
      return
    }

    setIsSubmitting(true)

    const tags = tagsString
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '')

    const moneyVal = parseFloat(rewardMoneyGP)
    const hasMoney = !isNaN(moneyVal) && moneyVal > 0
    const targetWorldId = isGlobal ? undefined : (quest ? (quest.worldId || worldId) : worldId)

    try {
      if (quest) {
        await updateQuest({
          questId: quest._id,
          name,
          levelPF,
          levelDnD,
          description,
          questgiver,
          rewardType,
          rewardMoneyGP: hasMoney ? Math.round(moneyVal * 100) / 100 : undefined,
          rewardOther: rewardOther.trim() || undefined,
          tags,
          worldId: targetWorldId,
          isHidden,
          characterId: quest.characterId,
          isDungeon,
          isExpedition,
          totalDungeonLevels: isDungeon ? Math.max(1, totalDungeonLevels) : undefined,
          showTotalDungeonLevels: isDungeon ? showTotalDungeonLevels : undefined,
          currentDungeonLevel: isDungeon ? Math.max(1, currentDungeonLevel) : undefined,
          dungeonEntrances: isDungeon ? (dungeonEntrances.length > 1 ? dungeonEntrances : []) : undefined,
        })
        toast.success('Quest updated successfully!')
      } else {
        await createQuest({
          name,
          levelPF,
          levelDnD,
          description,
          questgiver,
          rewardType,
          rewardMoneyGP: hasMoney ? Math.round(moneyVal * 100) / 100 : undefined,
          rewardOther: rewardOther.trim() || undefined,
          tags,
          worldId: targetWorldId,
          isHidden,
          isDungeon,
          isExpedition,
          totalDungeonLevels: isDungeon ? Math.max(1, totalDungeonLevels) : undefined,
          showTotalDungeonLevels: isDungeon ? showTotalDungeonLevels : undefined,
          currentDungeonLevel: isDungeon ? Math.max(1, currentDungeonLevel) : undefined,
          dungeonEntrances: isDungeon ? (dungeonEntrances.length > 1 ? dungeonEntrances : []) : undefined,
        })
        toast.success('Quest created successfully!')
      }
      onClose()
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Failed to save quest')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[500px] border-border/40 bg-card/95 backdrop-blur-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Scroll className="h-5 w-5 text-primary" />
            {quest ? 'Edit Quest' : 'Post a New Quest'}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          {quest?.characterId && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-purple-500/10 border border-purple-500/25 text-xs text-purple-200">
              <User className="h-4 w-4 text-purple-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap font-semibold">
                  <span>Player Character Quest</span>
                  {(quest.characterName || quest.questgiver) && (
                    <span className="text-purple-300 font-normal">
                      posted by <strong>{quest.characterName || quest.questgiver?.replace(/^Character:\s*/, '')}</strong>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-purple-300/80 mt-0.5">
                  World Owners and GMs can set or update the level (Pathfinder / D&D) for this quest.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-semibold flex items-center gap-2">
              <Sword className="h-4 w-4 text-muted-foreground" />
              Quest Name
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Clear the Goblin Cave"
              required
              className="bg-muted/30"
            />
          </div>

          {/* Admin Only: Global Quest Checkbox */}
          {isAdmin && (
            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20">
              <input
                type="checkbox"
                id="isGlobalQuest"
                checked={isGlobal}
                onChange={(e) => setIsGlobal(e.target.checked)}
                className="h-4 w-4 rounded border-border text-blue-600 focus:ring-blue-500 cursor-pointer accent-blue-600 shrink-0"
              />
              <label htmlFor="isGlobalQuest" className="text-xs font-semibold text-foreground cursor-pointer flex items-center gap-1.5 select-none">
                <Globe className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                <span>Global Quest (Shared across all campaign worlds)</span>
              </label>
            </div>
          )}

          {/* World Owner or Admin: Hidden Quest Checkbox */}
          {(isWorldOwner || isAdmin) && (
            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <input
                type="checkbox"
                id="isHiddenQuest"
                checked={isHidden}
                onChange={(e) => setIsHidden(e.target.checked)}
                className="h-4 w-4 rounded border-border text-amber-500 focus:ring-amber-500 cursor-pointer accent-amber-500 shrink-0"
              />
              <label htmlFor="isHiddenQuest" className="text-xs font-semibold text-foreground cursor-pointer flex items-center gap-1.5 select-none">
                <EyeOff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>Hidden Quest (Hidden from regular players on world, session, and Discord)</span>
              </label>
            </div>
          )}

          {/* Expedition Toggle */}
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-sky-500/10 border border-sky-500/25">
            <input
              type="checkbox"
              id="isExpeditionQuest"
              checked={isExpedition}
              onChange={(e) => setIsExpedition(e.target.checked)}
              className="h-4 w-4 rounded border-border text-sky-500 focus:ring-sky-500 cursor-pointer accent-sky-500 shrink-0"
            />
            <label htmlFor="isExpeditionQuest" className="text-xs font-semibold text-foreground cursor-pointer flex items-center gap-1.5 select-none">
              <Compass className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span>Expedition (RP / exploration mission: any level can join, flat 250 XP for everyone)</span>
            </label>
          </div>

          {/* Dungeon Quest Toggle */}
          <div className="space-y-3 p-3 rounded-lg bg-orange-500/10 border border-orange-500/25">
            <div className="flex items-center gap-2.5">
              <input
                type="checkbox"
                id="isDungeonQuest"
                checked={isDungeon}
                onChange={(e) => setIsDungeon(e.target.checked)}
                className="h-4 w-4 rounded border-border text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0"
              />
              <label htmlFor="isDungeonQuest" className="text-xs font-semibold text-foreground cursor-pointer flex items-center gap-1.5 select-none">
                <Castle className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                <span>Dungeon Quest (multi-floor quest: one session per floor)</span>
              </label>
            </div>

            {isDungeon && (
              <>
                <div className="pt-2 border-t border-orange-500/20 grid grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-orange-200 flex items-center gap-1">
                      Total Floors
                      <HelpHint>The number of floors (one session each) needed to finish the dungeon.</HelpHint>
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={totalDungeonLevels}
                      onChange={(e) => {
                        const total = Math.min(20, Math.max(1, parseInt(e.target.value) || 1))
                        setTotalDungeonLevels(total)
                        setCurrentDungeonLevel((cur) => Math.min(cur, total))
                      }}
                      className="bg-muted/40 border-orange-500/30 text-xs h-8"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-orange-200 flex items-center gap-1">
                      Active Floor
                      <HelpHint>The floor the next session is played on. It moves up one floor each time a session finishes.</HelpHint>
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={totalDungeonLevels}
                      value={currentDungeonLevel}
                      onChange={(e) => setCurrentDungeonLevel(Math.min(totalDungeonLevels, Math.max(1, parseInt(e.target.value) || 1)))}
                      className="bg-muted/40 border-orange-500/30 text-xs h-8"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      {floorsRemaining} floor{floorsRemaining === 1 ? '' : 's'} remaining
                    </p>
                  </div>
                </div>

                {/* Show Total Floors to Players Toggle (World Owner or Admin) */}
                <div className="pt-2 border-t border-orange-500/20 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="showTotalDungeonLevels" className="text-[11px] font-bold text-orange-200 cursor-pointer select-none">
                      Show Total Floors & Remaining to Players
                    </label>
                    <HelpHint>
                      {showTotalDungeonLevels
                        ? "Visible to all players (e.g. 'Floor 1/3 (3 left)')."
                        : "Hidden from players by default: they only see 'Floor 1' and the 'Dungeon' badge."}
                    </HelpHint>
                  </div>
                  <input
                    type="checkbox"
                    id="showTotalDungeonLevels"
                    checked={showTotalDungeonLevels}
                    onChange={(e) => setShowTotalDungeonLevels(e.target.checked)}
                    disabled={!isWorldOwner && !isAdmin}
                    className="h-4 w-4 rounded border-border text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>

                {/* Dungeon Entrances */}
                <div className="pt-2 border-t border-orange-500/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-orange-200 flex items-center gap-1.5">
                      <DoorOpen className="h-3.5 w-3.5 text-orange-400" />
                      Multiple Entrances / Starting Floors
                      <HelpHint>
                        Each entrance is a different starting floor, effectively its own quest. You need 2 or more, never more than the {totalDungeonLevels} floor{totalDungeonLevels === 1 ? '' : 's'}.
                        With several entrances the quest level is <strong className="text-orange-300">V</strong> (varies): set the PF / D&D level per entrance instead.
                      </HelpHint>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px] px-2 border-orange-500/40 text-orange-300 hover:bg-orange-500/20"
                      disabled={dungeonEntrances.length >= totalDungeonLevels || (dungeonEntrances.length === 0 && totalDungeonLevels < 2)}
                      onClick={() => {
                        const used = new Set(dungeonEntrances.map((e) => e.startLevel))
                        const freeFloor = () => {
                          for (let f = 1; f <= totalDungeonLevels; f++) if (!used.has(f)) { used.add(f); return f }
                          return totalDungeonLevels
                        }
                        // A single entrance is just a plain dungeon, so the first click creates two.
                        const toAdd = dungeonEntrances.length === 0 ? 2 : 1
                        const added = Array.from({ length: toAdd }, (_, i) => ({
                          name: `Entrance ${dungeonEntrances.length + i + 1}`,
                          startLevel: freeFloor(),
                          levelPF: levelPF ?? undefined,
                          levelDnD: levelDnD ?? undefined,
                        }))
                        setDungeonEntrances([...dungeonEntrances, ...added])
                      }}
                    >
                      <Plus className="h-3 w-3 mr-1" /> Add Entrance
                    </Button>
                  </div>

                  {dungeonEntrances.length > 0 && (
                    <div className="space-y-1.5">
                      {dungeonEntrances.map((entrance, index) => {
                        const update = (patch: Partial<typeof entrance>) =>
                          setDungeonEntrances(dungeonEntrances.map((e, i) => (i === index ? { ...e, ...patch } : e)))
                        const numOrUndef = (raw: string) => (raw === '' ? undefined : Math.max(0, parseInt(raw) || 0))
                        return (
                          <div key={index} className="space-y-1.5 p-1.5 rounded bg-muted/40 border border-orange-500/20 text-xs">
                            <div className="flex items-center gap-2">
                              <Input
                                placeholder="Entrance name (e.g. Lower Mines)"
                                value={entrance.name}
                                onChange={(e) => update({ name: e.target.value })}
                                className="h-7 text-xs flex-1 bg-transparent"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-destructive hover:bg-destructive/10 shrink-0"
                                onClick={() => setDungeonEntrances(dungeonEntrances.filter((_, i) => i !== index))}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <label className="space-y-0.5">
                                <span className="text-[10px] text-muted-foreground font-semibold">Start floor</span>
                                <Input
                                  type="number"
                                  min={1}
                                  max={totalDungeonLevels}
                                  value={entrance.startLevel}
                                  onChange={(e) => update({ startLevel: Math.max(1, parseInt(e.target.value) || 1) })}
                                  className="h-7 text-xs bg-transparent text-center font-bold"
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[10px] text-muted-foreground font-semibold flex items-center gap-1">
                                  <img src="/PFVoid.svg" alt="PF" className="h-3 w-3" /> PF level
                                </span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={20}
                                  value={entrance.levelPF ?? ''}
                                  onChange={(e) => update({ levelPF: numOrUndef(e.target.value) })}
                                  placeholder="TBD"
                                  className="h-7 text-xs bg-transparent text-center"
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[10px] text-muted-foreground font-semibold flex items-center gap-1">
                                  <img src="/DnDVoid.svg" alt="DnD" className="h-3 w-3" /> D&D level
                                </span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={20}
                                  value={entrance.levelDnD ?? ''}
                                  onChange={(e) => update({ levelDnD: numOrUndef(e.target.value) })}
                                  placeholder="TBD"
                                  className="h-7 text-xs bg-transparent text-center"
                                />
                              </label>
                            </div>
                          </div>
                        )
                      })}
                      {dungeonEntrances.length === 1 && (
                        <p className="text-[10px] text-amber-300">A single entrance is just a normal dungeon: add a second one or remove it.</p>
                      )}
                      {entranceError && <p className="text-[10px] text-destructive">{entranceError}</p>}
                    </div>
                  )}
                </div>

                {/* Narrow screens: the diagram sits inline instead of floating beside the dialog */}
                <DungeonFloorDiagram
                  className="xl:hidden"
                  totalFloors={totalDungeonLevels}
                  currentFloor={currentDungeonLevel}
                  entrances={dungeonEntrances}
                  levelPF={levelPF}
                  levelDnD={levelDnD}
                />
              </>
            )}
          </div>

          {hasMultipleEntrances ? (
            <div className="flex items-center gap-3 p-3 rounded-lg border border-orange-500/25 bg-muted/20">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-orange-500/20 text-lg font-black text-orange-300 shrink-0">V</span>
              <div className="text-xs">
                <p className="font-semibold text-foreground flex items-center gap-1">
                  Quest level varies by entrance
                  <HelpHint>Each entrance has its own Pathfinder / D&D level above; sessions use the level of the active floor.</HelpHint>
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold flex items-center gap-2">
                    <img src="/PFVoid.svg" alt="PF" className="h-3.5 w-3.5" />
                    Pathfinder Level
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    value={levelPF !== null ? levelPF : ''}
                    onChange={(e) => setLevelPF(e.target.value === '' ? null : parseInt(e.target.value))}
                    className="bg-muted/30"
                    placeholder="TBD"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold flex items-center gap-2">
                    <img src="/DnDVoid.svg" alt="DnD" className="h-3.5 w-3.5" />
                    D&D Level
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    value={levelDnD !== null ? levelDnD : ''}
                    onChange={(e) => setLevelDnD(e.target.value === '' ? null : parseInt(e.target.value))}
                    className="bg-muted/30"
                    placeholder="TBD"
                  />
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground -mt-2 italic flex items-center gap-1">
                Leave empty for TBD.
                {isDungeon && (
                  <HelpHint>For a dungeon this is the level at the active floor; it rises by 1 per floor.</HelpHint>
                )}
              </p>
            </>
          )}

          <div className="space-y-2">
            <label className="text-sm font-semibold flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              Questgiver
            </label>
            <Input
              value={questgiver}
              onChange={(e) => setQuestgiver(e.target.value)}
              placeholder="NPC or Character Name"
              className="bg-muted/30"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-semibold flex items-center gap-2">
                <Scroll className="h-4 w-4 text-muted-foreground" />
                Description
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What needs to be done?"
              className="min-h-[100px] max-h-[250px] bg-muted/30"
            />
          </div>

          <div className="space-y-3 p-3 rounded-lg border border-border/50 bg-muted/20">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                Reward Distribution
              </label>

              <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-md border border-border/40 text-xs">
                <button
                  type="button"
                  onClick={() => setRewardType('party')}
                  className={cn(
                    "px-2.5 py-1 rounded text-[11px] font-semibold transition-all",
                    rewardType === 'party'
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Party Total
                </button>
                <button
                  type="button"
                  onClick={() => setRewardType('per_person')}
                  className={cn(
                    "px-2.5 py-1 rounded text-[11px] font-semibold transition-all",
                    rewardType === 'per_person'
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Per Person
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5 text-amber-400" />
                  Money ({rewardType === 'per_person' ? 'GP / person' : 'GP party total'})
                  <HelpHint>Gold Pieces (up to 2 decimals).</HelpHint>
                </label>
                <div className="relative">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rewardMoneyGP}
                    onChange={(e) => setRewardMoneyGP(e.target.value)}
                    placeholder="e.g. 50.00"
                    className="bg-muted/30 border-border/40 text-xs pr-10 font-mono font-bold text-amber-300"
                  />
                  <span className="absolute right-2.5 top-2 text-[10px] font-bold text-muted-foreground">
                    GP
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                  Other Loot / Special Item
                  <HelpHint>Found loot, magic item, or renown.</HelpHint>
                </label>
                <Input
                  value={rewardOther}
                  onChange={(e) => setRewardOther(e.target.value)}
                  placeholder="e.g. +1 Weapon, Special Item"
                  className="bg-muted/30 border-border/40 text-xs"
                />
              </div>
            </div>

            <QuestRewardGuide
              levelPF={hasMultipleEntrances ? null : levelPF}
              rewardType={rewardType}
              moneyGP={parseFloat(rewardMoneyGP) || 0}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-semibold">Tags (comma separated)</label>
            <Input
              value={tagsString}
              onChange={(e) => setTagsString(e.target.value)}
              placeholder="Combat, Stealth, Investigation"
              className="bg-muted/30"
            />
          </div>

          <DialogFooter className="pt-4">
            <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (quest ? 'Updating...' : 'Creating...') : (quest ? 'Save Changes' : 'Post Quest')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {/* Wide screens: the layout floats beside the modal (portal, so it neither clips nor takes modal space) */}
      {isOpen && isDungeon && typeof document !== 'undefined' && createPortal(
        <div className="hidden xl:block fixed top-1/2 -translate-y-1/2 left-[calc(50%+250px+1rem)] w-60 z-[60] pointer-events-none">
          <DungeonFloorDiagram
            totalFloors={totalDungeonLevels}
            currentFloor={currentDungeonLevel}
            entrances={dungeonEntrances}
            levelPF={levelPF}
            levelDnD={levelDnD}
          />
        </div>,
        document.body,
      )}
    </Dialog>
  )
}
