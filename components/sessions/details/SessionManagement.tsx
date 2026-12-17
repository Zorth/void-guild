'use client'

import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Pencil, CheckCircle2, Shield, Send, Bell, XCircle, Scroll, Calendar, CalendarRange, Clock, Unlock, User, Globe, Target, Sprout, RefreshCw, Coins, Sparkles, Castle, DoorOpen } from 'lucide-react'
import SessionDialog from '@/components/sessions/SessionDialog'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
  } from '@/components/ui/alert-dialog'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    DialogDescription,
} from '@/components/ui/dialog'
import { getLevelBadgeStyle, getDualLevelBadgeStyle, CharacterRankIcon, cn, formatInGameYear } from '@/lib/utils'
import { Doc, Id } from '@/convex/_generated/dataModel'
import { api } from '@/convex/_generated/api'
import { useAction, useMutation } from 'convex/react'
import { toast } from 'sonner'
import { useState, useMemo } from 'react'
import { availableEntrances } from '@/convex/dungeonHelpers'

interface SessionManagementProps {
  session: any // Using any for simplicity as it includes combined GM data
  isAdmin: boolean
  quests?: Doc<'quests'>[]
  currentWorldDate?: { year: number, month: number, day: number }
  worldCalendar?: string
  onSelectQuest: (questId?: Id<'quests'>) => void
  onUpdateInGameDate: (inGameDate?: any) => void
  onSendToDiscord: (type: 'new' | 'remind' | 'cancel') => void
  onLock: () => void
  onForceLock: () => void
  onUnlock: () => void
  onForceUnlock: () => void
  xpGainsPreview?: any[]
  onOpenObjectiveContribute?: () => void
}

export default function SessionManagement({
  session,
  isAdmin,
  quests,
  currentWorldDate,
  worldCalendar,
  onSelectQuest,
  onUpdateInGameDate,
  onSendToDiscord,
  onLock,
  onForceLock,
  onUnlock,
  onForceUnlock,
  xpGainsPreview,
  onOpenObjectiveContribute
}: SessionManagementProps) {
  const [isQuestDialogOpen, setIsQuestDialogOpen] = useState(false)
  const [isInGameDateDialogOpen, setIsInGameDateDialogOpen] = useState(false)
  const [isResyncing, setIsResyncing] = useState(false)
  const resyncDiscord = useAction(api.discord.resyncSessionDiscord)
  const setDungeonLevel = useMutation(api.quests.setDungeonLevel)

  // Picks the dungeon quest together with the entrance the party takes, so the session level follows it.
  const handlePickEntrance = async (quest: any, ent: { name: string; startLevel: number; levelPF?: number; levelDnD?: number }) => {
    try {
      await setDungeonLevel({
        questId: quest._id,
        level: ent.startLevel,
        levelPF: ent.levelPF,
        levelDnD: ent.levelDnD,
      })
      onSelectQuest(quest._id)
      setIsQuestDialogOpen(false)
      toast.success(`${quest.name}: starting at ${ent.name} (Floor ${ent.startLevel})`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to switch entrance')
    }
  }

  const handleResyncDiscord = async () => {
    setIsResyncing(true)
    try {
      await resyncDiscord({ sessionId: session._id })
      toast.success('Discord forum post refreshed and starter message pinned!')
    } catch (err: any) {
      toast.error(err.message || 'Failed to resync with Discord')
    } finally {
      setIsResyncing(false)
    }
  }

  const { eras, yearZeroExists } = useMemo(() => {
    if (!worldCalendar) return { eras: [], yearZeroExists: false }
    try {
      const parsed = JSON.parse(worldCalendar)
      return {
        eras: parsed.static_data?.eras || parsed.static?.eras || [],
        yearZeroExists: parsed.static_data?.settings?.year_zero_exists || parsed.static?.settings?.year_zero_exists || false
      }
    } catch (e) {
      return { eras: [], yearZeroExists: false }
    }
  }, [worldCalendar])

  // In-game date editing state
  const [tempDate, setTempDate] = useState({
    year: session.inGameDate?.year ?? currentWorldDate?.year ?? 1,
    month: session.inGameDate?.month ?? currentWorldDate?.month ?? 0,
    day: session.inGameDate?.day ?? currentWorldDate?.day ?? 1,
    era: session.inGameDate?.era ?? '',
    hasEnd: !!session.inGameDate?.endDay,
    endYear: session.inGameDate?.endYear ?? session.inGameDate?.year ?? currentWorldDate?.year ?? 1,
    endMonth: session.inGameDate?.endMonth ?? session.inGameDate?.month ?? currentWorldDate?.month ?? 0,
    endDay: session.inGameDate?.endDay ?? session.inGameDate?.day ?? currentWorldDate?.day ?? 1,
  })

  const handleSaveInGameDate = () => {
    onUpdateInGameDate({
        year: tempDate.year,
        month: tempDate.month,
        day: tempDate.day,
        era: tempDate.era || undefined,
        endYear: tempDate.hasEnd ? tempDate.endYear : undefined,
        endMonth: tempDate.hasEnd ? tempDate.endMonth : undefined,
        endDay: tempDate.hasEnd ? tempDate.endDay : undefined,
    })
    setIsInGameDateDialogOpen(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Session Management</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                {session.isIntro ? <Sprout className="h-3.5 w-3.5 text-emerald-400" /> : <Scroll className="h-3 w-3" />}
                {session.isIntro ? "Intro Session (No Quest Needed)" : "Active Quest"}
            </h4>
            <div className="flex items-center justify-between p-2 bg-muted/30 rounded-md border border-border/40">
                <div className="text-sm truncate mr-2">
                    {session.isIntro ? (
                        <span className="font-medium text-emerald-400 flex items-center gap-1.5 truncate">
                            <Sprout className="h-4 w-4 shrink-0" />
                            Intro Session for Beginners
                        </span>
                    ) : session.quest ? (
                        <span className="font-medium text-primary">{session.quest.name}</span>
                    ) : (
                        <span className="italic text-muted-foreground">No quest selected</span>
                    )}
                </div>
                {!session.isIntro && (
                    <Dialog open={isQuestDialogOpen} onOpenChange={setIsQuestDialogOpen}>
                        <DialogTrigger asChild>
                            <Button variant="outline" size="sm" className="h-7 text-[10px] uppercase font-bold tracking-tight" disabled={session.locked}>
                                {session.quest ? "Change" : "Select"}
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[425px]">
                            <DialogHeader>
                                <DialogTitle>Select Quest</DialogTitle>
                                <DialogDescription>
                                    Choose a specific quest for this session to display it on Discord and the session page.
                                </DialogDescription>
                            </DialogHeader>
                        <div className="grid gap-2 py-4 max-h-[300px] overflow-y-auto pr-2">
                            <Button 
                                variant={!session.questId ? "secondary" : "ghost"}
                                className="justify-start font-normal"
                                onClick={() => {
                                    onSelectQuest(undefined)
                                    setIsQuestDialogOpen(false)
                                }}
                            >
                                <XCircle className="h-4 w-4 mr-2" />
                                No Active Quest
                            </Button>
                            {quests?.map((quest) => (
                                <Button 
                                    key={quest._id}
                                    variant={session.questId === quest._id ? "secondary" : "ghost"}
                                    className="justify-start font-normal h-auto py-2 px-3 text-left"
                                    onClick={() => {
                                        onSelectQuest(quest._id)
                                        setIsQuestDialogOpen(false)
                                    }}
                                >
                                    <div className="flex flex-col items-start gap-1">
                                        <div className="flex items-center gap-2 font-bold text-sm">
                                            {(() => {
                                                const levelPF = quest.levelPF ?? quest.level;
                                                const levelDnD = quest.levelDnD ?? quest.level;
                                                const numLevel = typeof session.level === 'number' ? session.level : undefined;
                                                
                                                let displayLevel: number | '?' = '?';
                                                let badgeStyle: React.CSSProperties = {};

                                                if (session.system === 'PF') {
                                                    const l = levelPF ?? numLevel;
                                                    displayLevel = (l ?? 0) > 0 ? l! : '?';
                                                    if (typeof displayLevel === 'number') badgeStyle = getLevelBadgeStyle(displayLevel);
                                                } else if (session.system === 'DnD') {
                                                    const l = levelDnD ?? numLevel;
                                                    displayLevel = (l ?? 0) > 0 ? l! : '?';
                                                    if (typeof displayLevel === 'number') badgeStyle = getLevelBadgeStyle(displayLevel);
                                                } else {
                                                    const isDual = levelPF !== undefined && levelDnD !== undefined && levelPF !== levelDnD;
                                                    if (isDual) {
                                                        const l = levelPF ?? numLevel;
                                                        displayLevel = (l ?? 0) > 0 ? l! : '?';
                                                        badgeStyle = getDualLevelBadgeStyle(levelPF, levelDnD);
                                                    } else {
                                                        const l = levelPF ?? levelDnD ?? numLevel;
                                                        displayLevel = (l ?? 0) > 0 ? l! : '?';
                                                        if (typeof displayLevel === 'number') badgeStyle = getLevelBadgeStyle(displayLevel);
                                                    }
                                                }

                                                return (
                                                    <div 
                                                        className="flex items-center justify-center rounded-full h-5 w-5 text-[8px]"
                                                        style={badgeStyle}
                                                    >
                                                        {displayLevel}
                                                    </div>
                                                );
                                            })()}
                                            <span className="font-semibold break-words" title={quest.name}>{quest.name}</span>
                                            {quest.isDungeon && (() => {
                                                const total = quest.totalDungeonLevels || 1
                                                const current = quest.currentDungeonLevel || 1
                                                const remaining = Math.max(0, total - current + 1)
                                                const entrances = availableEntrances((quest as any).dungeonEntrances, current)
                                                const hasMultiple = entrances.length > 1
                                                const showTotal = Boolean((quest as any).showTotalDungeonLevels)
                                                return (
                                                    <span 
                                                        className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/40 shrink-0"
                                                        title={showTotal 
                                                            ? `Dungeon Quest: Floor ${current}/${total} (${remaining} session${remaining === 1 ? '' : 's'} remaining)`
                                                            : `Dungeon Quest: Floor ${current}`
                                                        }
                                                    >
                                                        <Castle className="h-2.5 w-2.5 text-orange-400" />
                                                        <span>Dungeon{showTotal ? ` (${remaining} left)` : ''}</span>
                                                        {hasMultiple && (
                                                            <span className="text-[8px] bg-orange-500/30 text-orange-200 px-1 rounded font-normal">
                                                                {entrances.length} entrances
                                                            </span>
                                                        )}
                                                    </span>
                                                )
                                            })()}
                                            {!quest.worldId && (
                                                <span 
                                                    className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/40 shrink-0"
                                                    title="Global Quest (Shared across all worlds)"
                                                >
                                                    <Globe className="h-2.5 w-2.5 text-blue-400" />
                                                    <span>Global</span>
                                                </span>
                                            )}
                                            {quest.characterId && (
                                                <span 
                                                    className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 shrink-0"
                                                    title="Character Quest"
                                                >
                                                    <User className="h-2.5 w-2.5 text-purple-400" />
                                                    <span>PC Quest</span>
                                                </span>
                                            )}
                                            {quest.isSponsored && (
                                                <span 
                                                    className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0"
                                                    title="20% Guild Sponsored Journeyman Quest"
                                                >
                                                    <Sparkles className="h-2.5 w-2.5 text-amber-400" />
                                                    <span>20% Sponsored</span>
                                                </span>
                                            )}
                                        </div>
                                        {quest.isDungeon && availableEntrances((quest as any).dungeonEntrances, quest.currentDungeonLevel).length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1 text-[9px] text-orange-300">
                                                <span className="font-semibold flex items-center gap-0.5">
                                                    <DoorOpen className="h-2.5 w-2.5" /> Start at:
                                                </span>
                                                {([...((quest as any).dungeonEntrances ?? [])] as any[]).sort((a, b) => a.startLevel - b.startLevel).map((ent: any, idx: number) => {
                                                    // Entrances onto cleared floors stay visible as a single struck-through line
                                                    if (ent.startLevel < (quest.currentDungeonLevel || 1)) {
                                                        return (
                                                            <span key={idx} className="px-1 text-muted-foreground/60 line-through">
                                                                {ent.name}
                                                            </span>
                                                        )
                                                    }
                                                    const isActive = (quest.currentDungeonLevel || 1) === ent.startLevel
                                                    const entLevel = session.system === 'PF' ? ent.levelPF : ent.levelDnD
                                                    return (
                                                        <span
                                                            key={idx}
                                                            role="button"
                                                            tabIndex={0}
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                void handlePickEntrance(quest, ent)
                                                            }}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter' || e.key === ' ') {
                                                                    e.preventDefault()
                                                                    e.stopPropagation()
                                                                    void handlePickEntrance(quest, ent)
                                                                }
                                                            }}
                                                            title={`Start this session at ${ent.name} (Floor ${ent.startLevel})`}
                                                            className={cn(
                                                                "px-1 py-0.2 rounded border font-mono cursor-pointer transition-colors",
                                                                isActive 
                                                                    ? "bg-orange-500/25 border-orange-500/60 text-orange-200 font-bold"
                                                                    : "bg-muted/40 border-border/30 text-muted-foreground hover:bg-orange-500/20 hover:text-orange-200"
                                                            )}
                                                        >
                                                            {ent.name}: Floor {ent.startLevel}{entLevel !== undefined ? ` · Lvl ${entLevel}` : ''}
                                                        </span>
                                                    )
                                                })}
                                            </div>
                                        )}
                                        {(quest.rewardMoneyGP || quest.rewardOther || quest.reward) && (
                                            <div className="flex items-center gap-1 text-[10px] text-amber-300 font-mono">
                                                <Coins className="h-3 w-3 text-amber-400 shrink-0" />
                                                <span className="truncate">
                                                    {quest.rewardMoneyGP 
                                                        ? `${quest.rewardMoneyGP} GP${quest.rewardType === 'per_person' ? ' / person' : ''}${quest.rewardOther ? ` + ${quest.rewardOther}` : ''}`
                                                        : quest.reward}
                                                </span>
                                            </div>
                                        )}
                                        {quest.description && (
                                            <div className="text-[10px] text-muted-foreground italic line-clamp-1">
                                                {quest.description}
                                            </div>
                                        )}
                                    </div>
                                </Button>
                            ))}
                        </div>
                    </DialogContent>
                </Dialog>
                )}
            </div>
        </div>

        <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                <Calendar className="h-3 w-3" />
                In-Game Date
            </h4>
            <div className="flex items-center justify-between p-2 bg-muted/30 rounded-md border border-border/40">
                <div className="text-sm truncate mr-2">
                    {session.inGameDate ? (
                        <div className="flex flex-col">
                            <span className="font-medium text-primary">
                                {session.inGameDate.era 
                                    ? `${session.inGameDate.era} ${session.inGameDate.year}/${String(session.inGameDate.month + 1).padStart(2, '0')}/${String(session.inGameDate.day).padStart(2, '0')}`
                                    : `${formatInGameYear(session.inGameDate.year, eras, yearZeroExists, { useAbbreviation: true, labelFirst: true })}/${String(session.inGameDate.month + 1).padStart(2, '0')}/${String(session.inGameDate.day).padStart(2, '0')}`
                                }
                            </span>
                            {session.inGameDate.endDay && (
                                <span className="text-[10px] text-muted-foreground">
                                    to {session.inGameDate.era 
                                        ? `${session.inGameDate.era} ${session.inGameDate.endYear ?? session.inGameDate.year}/${String(session.inGameDate.endMonth! + 1).padStart(2, '0')}/${String(session.inGameDate.day).padStart(2, '0')}`
                                        : `${formatInGameYear(session.inGameDate.endYear ?? session.inGameDate.year, eras, yearZeroExists, { useAbbreviation: true, labelFirst: true })}/${String(session.inGameDate.endMonth! + 1).padStart(2, '0')}/${String(session.inGameDate.endDay).padStart(2, '0')}`
                                    }
                                </span>
                            )}
                        </div>
                    ) : (
                        <span className="italic text-muted-foreground">No date set</span>
                    )}
                </div>
                <Dialog open={isInGameDateDialogOpen} onOpenChange={setIsInGameDateDialogOpen}>
                    <DialogTrigger asChild>
                        <Button variant="outline" size="sm" className="h-7 text-[10px] uppercase font-bold tracking-tight" disabled={session.locked}>
                            {session.inGameDate ? "Edit" : "Set"}
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[425px]">
                        <DialogHeader>
                            <DialogTitle>Set In-Game Date</DialogTitle>
                            <DialogDescription>
                                Specify when this session takes place in your world's timeline.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-6 py-4">
                            <div className="space-y-4">
                                <h5 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2 border-b pb-1">
                                    <Clock className="h-3 w-3" /> Start Date
                                </h5>
                                <div className="grid grid-cols-4 gap-2">
                                    <div className="space-y-1">
                                        <label className="text-[9px] font-bold uppercase ml-1">Day</label>
                                        <Input type="number" className="h-8 text-xs" value={tempDate.day} onChange={e => setTempDate({...tempDate, day: parseInt(e.target.value)})} />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[9px] font-bold uppercase ml-1">Month</label>
                                        <Input type="number" className="h-8 text-xs" value={tempDate.month + 1} onChange={e => setTempDate({...tempDate, month: parseInt(e.target.value) - 1})} />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[9px] font-bold uppercase ml-1">Year</label>
                                        <Input type="number" className="h-8 text-xs" value={tempDate.year} onChange={e => setTempDate({...tempDate, year: parseInt(e.target.value)})} />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[9px] font-bold uppercase ml-1">Era</label>
                                        <Input type="text" className="h-8 text-xs" placeholder="e.g. 2E" value={tempDate.era} onChange={e => setTempDate({...tempDate, era: e.target.value})} />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-4 border-t pt-4">
                                <div className="flex items-center space-x-2">
                                    <Checkbox 
                                        id="has-end-date" 
                                        checked={tempDate.hasEnd} 
                                        onCheckedChange={(checked) => setTempDate({...tempDate, hasEnd: !!checked})} 
                                    />
                                    <label htmlFor="has-end-date" className="text-sm font-medium leading-none cursor-pointer">
                                        Span multiple days?
                                    </label>
                                </div>

                                {tempDate.hasEnd && (
                                    <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                                        <h5 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2 border-b pb-1">
                                            <CalendarRange className="h-3 w-3" /> End Date
                                        </h5>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div className="space-y-1">
                                                <label className="text-[9px] font-bold uppercase ml-1">Day</label>
                                                <Input type="number" className="h-8 text-xs" value={tempDate.endDay} onChange={e => setTempDate({...tempDate, endDay: parseInt(e.target.value)})} />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-[9px] font-bold uppercase ml-1">Month</label>
                                                <Input type="number" className="h-8 text-xs" value={tempDate.endMonth + 1} onChange={e => setTempDate({...tempDate, endMonth: parseInt(e.target.value) - 1})} />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-[9px] font-bold uppercase ml-1">Year</label>
                                                <Input type="number" className="h-8 text-xs" value={tempDate.endYear} onChange={e => setTempDate({...tempDate, endYear: parseInt(e.target.value)})} />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="flex justify-between items-center mt-4">
                            <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" onClick={() => onUpdateInGameDate(undefined)} disabled={session.locked}>
                                Clear Date
                            </Button>
                            <div className="flex gap-2">
                                <Button variant="ghost" size="sm" onClick={() => setIsInGameDateDialogOpen(false)}>Cancel</Button>
                                <Button size="sm" onClick={handleSaveInGameDate}>Save Date</Button>
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </div>

        <div className="space-y-2">
            <Dialog>
                <DialogTrigger asChild>
                    <Button variant="outline" className="w-full justify-start" disabled={session.locked}>
                        <img src="/discord-icon.svg" alt="Discord" className="mr-2 h-4 w-4" />
                        Post Message
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Discord Notification</DialogTitle>
                        <DialogDescription>
                            Choose the type of notification you want to send to the community.
                        </DialogDescription>
                    </DialogHeader>
                <div className="grid grid-cols-1 gap-6 py-4">
                    <div className="space-y-2">
                        <Button 
                            onClick={() => onSendToDiscord('new')} 
                            className="w-full justify-start gap-2 bg-[#5865F2] hover:bg-[#4752C4] text-white border-none"
                        >
                            <Send className="h-4 w-4" />
                            <span className="font-bold">New Session Alert</span>
                        </Button>
                        <p className="text-[11px] text-muted-foreground px-1">
                            Post an announcement in #ourobouros pinging the system role with a link to the forum thread.
                        </p>
                    </div>

                    <div className="space-y-2">
                        <Button 
                            onClick={() => onSendToDiscord('remind')} 
                            variant="outline"
                            className="w-full justify-start gap-2 border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                            disabled={!session.date}
                        >
                            <Bell className="h-4 w-4" />
                            <span className="font-bold">Send Reminder</span>
                        </Button>
                        <p className="text-[11px] text-muted-foreground px-1">
                            Post a reminder in #ourobouros pinging the system role with available spots, time left, and forum link. {!session.date && "(Requires a date)"}
                        </p>
                    </div>

                    <div className="space-y-2">
                        <Button 
                            variant="destructive" 
                            onClick={() => onSendToDiscord('cancel')} 
                            className="w-full justify-start gap-2"
                            disabled={!session.date}
                        >
                            <XCircle className="h-4 w-4" />
                            <span className="font-bold">Cancel Session</span>
                        </Button>
                        <p className="text-[11px] text-muted-foreground px-1">
                            Notify everyone that the session is cancelled and will no longer happen. {!session.date && "(Requires a date)"}
                        </p>
                    </div>

                    <div className="border-t pt-4 space-y-2">
                        <Button 
                            variant="secondary" 
                            onClick={handleResyncDiscord} 
                            disabled={isResyncing}
                            className="w-full justify-start gap-2 border border-border/60"
                        >
                            <RefreshCw className={cn("h-4 w-4", isResyncing && "animate-spin")} />
                            <span className="font-bold">{isResyncing ? "Syncing..." : "Resync Forum Post & Pin"}</span>
                        </Button>
                        <p className="text-[11px] text-muted-foreground px-1">
                            Manually sync all session signups, title details, and ensure the starter message is pinned in the forum thread.
                        </p>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    </div>
        
        <SessionDialog 
            session={session} 
            trigger={
                <Button variant="outline" className="w-full justify-start" disabled={session.locked}>
                    <Pencil className="h-4 w-4 mr-2" />
                    Edit Session
                </Button>
            }
            hasWorld={true}
        />

        {!session.locked ? (
            <AlertDialog>
                <AlertDialogTrigger asChild>
                    <Button variant="default" className="w-full justify-start">
                        <CheckCircle2 className="h-4 w-4 mr-2" />
                        End Session
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="max-w-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirm End of Session</AlertDialogTitle>
                        <AlertDialogDescription>
                            The following characters will be awarded XP and potentially level up based on the session level ({session.level ?? 'Level TBD'}).
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="py-4 space-y-4 max-h-[400px] overflow-auto">
                        <div className="grid grid-cols-3 font-bold text-sm border-b pb-2">
                            <span>Character</span>
                            <span className="text-center">XP Gain</span>
                            <span className="text-right">New Level</span>
                        </div>
                        {xpGainsPreview?.map((p) => (
                            <div key={p.id} className="grid grid-cols-3 text-sm items-center py-2 border-b last:border-0">
                                <div className="flex flex-col">
                                    <span className="font-semibold">{p.name}</span>
                                    <div className="flex items-center gap-1 mt-0.5">
                                        <CharacterRankIcon rank={p.rank} />
                                        <span 
                                            className="inline-flex align-middle justify-center w-14 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
                                            style={getLevelBadgeStyle(p.currentLvl)}
                                        >
                                            Lvl {p.currentLvl}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground">({p.currentXp} XP)</span>
                                    </div>
                                    {p.isGMCharacter && <span className="text-[10px] text-primary flex items-center gap-1"><Shield className="h-2 w-2"/> GM</span>}
                                </div>
                                <div className="text-center font-mono text-green-600">
                                    +{p.xpGain}
                                </div>
                                <div className="text-right">
                                    {p.newLvl > p.currentLvl ? (
                                        <div className="flex flex-col items-end">
                                            <span 
                                                className="inline-flex align-middle justify-center w-14 rounded-full px-2 py-0.5 text-[10px] font-bold border-2 border-green-500 bg-green-100 text-green-700 whitespace-nowrap"
                                            >
                                                Lvl {p.newLvl} ↑
                                            </span>
                                            <div className="text-[10px] text-muted-foreground">({p.newXp} XP)</div>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-end">
                                            <span 
                                                className="inline-flex align-middle justify-center w-14 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
                                                style={getLevelBadgeStyle(p.newLvl)}
                                            >
                                                Lvl {p.newLvl}
                                            </span>
                                            <div className="text-[10px] text-muted-foreground">({p.newXp} XP)</div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                    <AlertDialogFooter className="flex-wrap justify-end">
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={onLock} disabled={session.level === undefined || session.planning}>Confirm & Award XP</AlertDialogAction>
                        {isAdmin && (
                            <AlertDialogAction onClick={onForceLock} variant="destructive">
                                Force Close (No XP)
                            </AlertDialogAction>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        ) : (session.isOwner || isAdmin) && (
            <AlertDialog>
                <AlertDialogTrigger asChild>
                    <Button variant="destructive" className="w-full justify-start">
                        <Unlock className="h-4 w-4 mr-2" />
                        Unlock Session
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    {isAdmin ? (
                        <>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Admin: Unlock Session</AlertDialogTitle>
                                <AlertDialogDescription className="text-destructive font-bold">
                                    Choose how to unlock this session.
                                    WARNING: Reverting XP will break current XP values if this isn&apos;t the latest session for these characters.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter className="flex-wrap justify-end">
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={onUnlock} variant="destructive">
                                    Unlock (Revert XP)
                                </AlertDialogAction>
                                <AlertDialogAction onClick={onForceUnlock} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">
                                    Force Unlock (Keep XP)
                                </AlertDialogAction>
                            </AlertDialogFooter>                    
                        </>
                    ) : (
                        <>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Unlock Restricted</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Only Guild Admins can unlock a session once it has been finalized.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Close</AlertDialogCancel>
                            </AlertDialogFooter>
                        </>
                    )}
                </AlertDialogContent>
            </AlertDialog>
        )}
        {session.locked && session.isOwner && onOpenObjectiveContribute && (
            <Button 
                variant="outline" 
                className="w-full justify-start border-purple-500/40 text-purple-300 hover:bg-purple-500/10 hover:text-purple-200 font-medium h-auto min-h-[36px] py-2 px-3 whitespace-normal text-left gap-2"
                onClick={onOpenObjectiveContribute}
            >
                <Target className="h-4 w-4 text-purple-400 shrink-0" />
                <span>{session.voidContribution ? `Edit Objective Contribution (${session.voidContribution})` : 'Add Objective Contribution'}</span>
            </Button>
        )}
      </CardContent>
    </Card>
  )
}
