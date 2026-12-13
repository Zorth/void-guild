'use client'

import { useAdminMode } from '@/components/AdminModeProvider'
import Link from 'next/link'
import { useState, useMemo } from 'react'
import { Book, Trash2, Loader2, Sparkles, Flame, Trophy, Star, Users, ExternalLink, Globe, Medal, Crown, Quote, Skull } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Textarea } from '@/components/ui/textarea'
import { Doc, Id } from '@/convex/_generated/dataModel'
import { cn, getLevelBadgeStyle, CharacterRankIcon, getCharacterWikiUrl } from '@/lib/utils'
import { UserMetadata } from '@/app/stats/actions'
import { useQuery, useMutation, useAction } from 'convex/react'
import { useUser } from '@clerk/nextjs'
import { api } from '@/convex/_generated/api'
import { toast } from 'sonner'
import { resolveCosmeticsStyles } from '@/lib/cosmetics'
import { renderCosmeticLetters } from '@/components/characters/CosmeticText'
import ProfileAvatarWithBadge from '@/components/characters/ProfileAvatarWithBadge'
import InSyncPlasmaEffect from '@/components/characters/InSyncPlasmaEffect'
import QuestBeaconBorderEffect from '@/components/characters/QuestBeaconBorderEffect'
import BlazeTextParticles from '@/components/characters/BlazeTextParticles'
import VoidNebulaEffect from '@/components/characters/VoidNebulaEffect'
import InfernoFireEffect from '@/components/characters/InfernoFireEffect'
import TintParticlesEffect from '@/components/characters/TintParticlesEffect'
import FallingCoinsEffect from '@/components/characters/FallingCoinsEffect'
import ArcaneRunesEffect from '@/components/characters/ArcaneRunesEffect'
import PhantomSmokeEffect from '@/components/characters/PhantomSmokeEffect'
import WorldStreakBackgroundEffect from '@/components/characters/WorldStreakBackgroundEffect'
import { MembershipBadge } from '@/components/characters/MembershipBadge'
import CharacterDetailsDialog from '@/components/characters/CharacterDetailsDialog'

interface CharacterRelationship {
  count: number
  isNew: boolean
  lastSession: {
    _id: Id<'sessions'>
    date?: number
    inGameDate?: { year: number; month: number; day: number; era?: string }
    worldName?: string
  } | null
  streak: number
  worldCount?: number
  isNewToWorld?: boolean
  worldStreak?: number
  worldName?: string
}

interface AttendingCharactersListProps {
  sessionId?: Id<'sessions'>
  characters: Doc<'characters'>[]
  userCharacterIds: Set<Id<'characters'>>
  sessionLocked: boolean
  sessionPlanning?: boolean
  isSessionOwner: boolean
  isGM?: boolean
  onLeave: (characterId: Id<'characters'>) => void
  userMetadata?: Record<string, UserMetadata>
  leavingCharacterId?: string | null
  relationships?: Record<string, CharacterRelationship>
  hasUserSignedUp?: boolean
}

export default function AttendingCharactersList({ 
  sessionId,
  characters, 
  userCharacterIds, 
  sessionLocked, 
  sessionPlanning,
  isSessionOwner,
  isGM,
  onLeave,
  userMetadata,
  leavingCharacterId,
  relationships,
  hasUserSignedUp
}: AttendingCharactersListProps) {
  const sessionCommendations = useQuery(
    api.commendations.getSessionCommendations,
    sessionId ? { sessionId } : 'skip'
  )
  const characterRanks = useQuery(api.characters.getCharacterLeaderboardRanks)
  const allWorlds = useQuery(api.worlds.getAllWorlds)
  const giveCommendation = useMutation(api.commendations.giveCommendation)
  const recordWikiVisit = useMutation(api.users.recordWikiVisit)
  const syncAndGetAchievements = useMutation(api.achievements.syncAndGetAchievements)
  const { isAdmin } = useAdminMode()
  const canMarkDied = Boolean((isSessionOwner || isAdmin) && sessionId)

  const handleCommend = async (
    toCharacterId: Id<'characters'>,
    category: 'roleplay' | 'tactics' | 'clutch' | 'heroic' | 'gm',
    charName: string
  ) => {
    if (!sessionId) return
    try {
      const res = await giveCommendation({ sessionId, toCharacterId, category })
      await syncAndGetAchievements().catch(() => {})
      if (res.action === 'created') {
        toast.success(category === 'gm' ? `Awarded GM Commendation to ${charName}!` : `Commended ${charName}!`)
      } else if (res.action === 'updated') {
        toast.success(`Updated commendation for ${charName}!`)
      } else if (res.action === 'removed') {
        toast.info(category === 'gm' ? `Removed GM Commendation for ${charName}` : `Removed commendation for ${charName}`)
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to give commendation')
    }
  }

  const { user } = useUser()
  const sessionQuotes = useQuery(
    api.quotes.getSessionQuotes,
    sessionId ? { sessionId } : 'skip'
  )
  const logQuoteAction = useAction(api.quotes.logQuote)
  const deleteQuoteMutation = useMutation(api.quotes.deleteQuote)

  const quotesCountByCharacter = useMemo(() => {
    const map = new Map<string, number>()
    if (!sessionQuotes) return map
    for (const q of sessionQuotes) {
      map.set(q.characterId, (map.get(q.characterId) || 0) + 1)
    }
    return map
  }, [sessionQuotes])

  const [quoteDialogOpen, setQuoteDialogOpen] = useState(false)
  const [selectedCharForQuote, setSelectedCharForQuote] = useState<Doc<'characters'> | null>(null)
  const [characterDetailsId, setCharacterDetailsId] = useState<Id<'characters'> | null>(null)
  const [quoteText, setQuoteText] = useState('')
  const [isSubmittingQuote, setIsSubmittingQuote] = useState(false)
  const [isDeletingQuoteId, setIsDeletingQuoteId] = useState<Id<'quotes'> | null>(null)

  const markCharacterDiedInSession = useMutation(api.characters.markCharacterDiedInSession)
  const [characterToMarkDead, setCharacterToMarkDead] = useState<Doc<'characters'> | null>(null)
  const [isMarkingDead, setIsMarkingDead] = useState(false)

  const handleConfirmMarkDead = async () => {
    if (!characterToMarkDead || !sessionId) return
    setIsMarkingDead(true)
    try {
      await markCharacterDiedInSession({
        sessionId,
        characterId: characterToMarkDead._id,
      })
      toast.success(`${characterToMarkDead.name} has fallen in battle. Discord announcement sent.`)
      setCharacterToMarkDead(null)
    } catch (err: any) {
      toast.error(err.message || 'Failed to mark character as dead')
    } finally {
      setIsMarkingDead(false)
    }
  }

  const handleOpenQuoteDialog = (char: Doc<'characters'>) => {
    setSelectedCharForQuote(char)
    setQuoteText('')
    setQuoteDialogOpen(true)
  }

  const handleLogQuote = async () => {
    if (!sessionId || !selectedCharForQuote) return
    const trimmed = quoteText.trim()
    if (!trimmed) {
      toast.error('Please enter a quote')
      return
    }

    setIsSubmittingQuote(true)
    try {
      const res = await logQuoteAction({
        sessionId,
        characterId: selectedCharForQuote._id,
        quote: trimmed,
      })

      if (res.postedToDiscord) {
        toast.success(`Quote logged and sent to #ouroubouros-inn!`)
      } else if (res.error) {
        toast.info(`Quote logged, but Discord notification failed: ${res.error}`)
      } else {
        toast.success(`Quote logged for ${selectedCharForQuote.name}!`)
      }
      setQuoteText('')
      setQuoteDialogOpen(false)
    } catch (err: any) {
      toast.error(err.message || 'Failed to log quote')
    } finally {
      setIsSubmittingQuote(false)
    }
  }

  const handleDeleteQuote = async (quoteId: Id<'quotes'>) => {
    setIsDeletingQuoteId(quoteId)
    try {
      await deleteQuoteMutation({ quoteId })
      toast.success('Quote removed')
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove quote')
    } finally {
      setIsDeletingQuoteId(null)
    }
  }

  if (characters.length === 0) {
    return <p className="text-muted-foreground italic">No characters have joined this session yet.</p>
  }

  return (
    <>
      <ul className="grid grid-cols-1 gap-3">
      {characters.map((char) => {
        const isUserCharacter = userCharacterIds.has(char._id)
        const canRemove = !sessionLocked && !sessionPlanning && (isSessionOwner || isUserCharacter)
        const metadata = userMetadata?.[char.userId]
        const rel = relationships?.[char._id]

        const isGmUser = isGM ?? false
        const canCommendAsPlayer = hasUserSignedUp && !isUserCharacter
        const canCommendAsGm = isGmUser && !isUserCharacter
        const canCommend = (canCommendAsPlayer || canCommendAsGm) && !!sessionId

        const myPlayerComm = sessionCommendations?.myCommendation
        const myGmComm = sessionCommendations?.myGmCommendation

        const isPlayerCommendedByMe = myPlayerComm?.toCharacterId === char._id
        const isGmCommendedByMe = myGmComm?.toCharacterId === char._id
        const isAnyCommendedByMe = isPlayerCommendedByMe || isGmCommendedByMe

        const hasGivenPlayerComm = !!myPlayerComm
        const hasGivenGmComm = !!myGmComm
        const cosmeticsStyles = resolveCosmeticsStyles(char.cosmetics)
        
        const showMarkDied = Boolean(canMarkDied && !char.isDead)
        const hasActionButtons = Boolean(showMarkDied || sessionId || (sessionId && isUserCharacter) || canCommend)

        const actionButtons = hasActionButtons ? (
          <div className="inline-flex items-center rounded-full border border-border/50 bg-background/50 backdrop-blur-sm divide-x divide-border/40 overflow-hidden shadow-xs shrink-0">
            {showMarkDied && (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[9px] font-bold px-2.5 py-1 bg-rose-500/10 text-rose-400 hover:bg-rose-500/25 hover:text-rose-300 transition-colors shrink-0 focus:outline-none cursor-pointer"
                onClick={() => setCharacterToMarkDead(char)}
                title={`Mark ${char.name} as died in this session`}
              >
                <Skull className="h-3 w-3" />
                <span>Mark Died</span>
              </button>
            )}
            {sessionId && (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[9px] font-bold px-2.5 py-1 bg-muted/20 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors shrink-0 focus:outline-none cursor-pointer"
                onClick={() => handleOpenQuoteDialog(char)}
                title={`Log a quote by ${char.name}`}
              >
                <Quote className="h-3 w-3 text-muted-foreground" />
                <span>Quote</span>
                {(quotesCountByCharacter.get(char._id) ?? 0) > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 bg-primary/20 text-primary rounded-full text-[8px]">
                    {quotesCountByCharacter.get(char._id)}
                  </span>
                )}
              </button>
            )}
            {/* If user's own character, show Commendations received badge/popover */}
            {sessionId && isUserCharacter && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex items-center gap-1 text-[9px] font-bold px-2.5 py-1 transition-colors shrink-0 focus:outline-none cursor-pointer",
                      (sessionCommendations?.countsByCharacter[char._id]?.total ?? 0) > 0
                        ? "bg-purple-500/20 text-purple-600 dark:text-purple-300 hover:bg-purple-500/30"
                        : "bg-muted/20 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                    title="View commendations received this session"
                  >
                    <Medal className={cn("h-3 w-3", (sessionCommendations?.countsByCharacter[char._id]?.total ?? 0) > 0 ? "text-purple-500 fill-purple-500" : "")} />
                    <span>Commendations</span>
                    <span className="ml-0.5 px-1.5 py-0.2 bg-purple-500/20 text-purple-600 dark:text-purple-300 rounded-full text-[8px]">
                      {sessionCommendations?.countsByCharacter[char._id]?.total ?? 0}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-72 p-3 text-xs space-y-2.5">
                  <div className="font-bold text-sm flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-1.5">
                      <Medal className="h-4 w-4 text-purple-500" />
                      <span>Commendations</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-normal">
                      {sessionCommendations?.countsByCharacter[char._id]?.total ?? 0} total
                    </span>
                  </div>

                  {(sessionCommendations?.receivedByCharacter?.[char._id]?.length ?? 0) === 0 ? (
                    <p className="text-muted-foreground italic text-[11px] py-1">
                      No commendations received yet this session.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {sessionCommendations?.receivedByCharacter?.[char._id]?.map((comm) => (
                        <div
                          key={comm._id}
                          className="flex items-center justify-between p-1.5 rounded-md bg-muted/40 border border-border/30 text-[11px]"
                        >
                          <span className="font-medium text-foreground truncate max-w-[120px]">
                            {comm.fromUserName}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[10px] shrink-0">
                            {comm.category === 'roleplay' && <span className="text-purple-600 dark:text-purple-400">🎭 Roleplay MVP</span>}
                            {comm.category === 'tactics' && <span className="text-blue-600 dark:text-blue-400">⚔️ Tactical Genius</span>}
                            {comm.category === 'clutch' && <span className="text-emerald-600 dark:text-emerald-400">🛡️ Clutch Savior</span>}
                            {comm.category === 'heroic' && <span className="text-amber-600 dark:text-amber-400">🌟 Heroic MVP</span>}
                            {comm.category === 'gm' && <span className="text-amber-500 dark:text-amber-400 font-bold">👑 GM Award</span>}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            )}

            {canCommend && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex items-center gap-1 text-[9px] font-bold px-2.5 py-1 transition-colors shrink-0 focus:outline-none cursor-pointer",
                      isAnyCommendedByMe
                        ? "bg-purple-500/20 text-purple-600 dark:text-purple-300 hover:bg-purple-500/30"
                        : "bg-muted/20 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                    title="Commend this character"
                  >
                    <Medal className={cn("h-3 w-3", isAnyCommendedByMe ? "text-purple-500 fill-purple-500" : "")} />
                    {isAnyCommendedByMe ? (
                      <span className="flex items-center gap-1">
                        {isGmCommendedByMe && '👑 GM'}
                        {isGmCommendedByMe && isPlayerCommendedByMe && ' & '}
                        {isPlayerCommendedByMe && (
                          <>
                            {myPlayerComm?.category === 'roleplay' && '🎭 Roleplay'}
                            {myPlayerComm?.category === 'tactics' && '⚔️ Tactics'}
                            {myPlayerComm?.category === 'clutch' && '🛡️ Clutch'}
                            {myPlayerComm?.category === 'heroic' && '🌟 Heroic'}
                          </>
                        )}
                      </span>
                    ) : (
                      <span>Commend</span>
                    )}
                    {(sessionCommendations?.countsByCharacter[char._id]?.total ?? 0) > 0 && (
                      <span className="ml-0.5 px-1.5 py-0.2 bg-purple-500/20 text-purple-600 dark:text-purple-300 rounded-full text-[8px]">
                        {sessionCommendations?.countsByCharacter[char._id]?.total}
                      </span>
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-72 p-3 text-xs space-y-3">
                  <div className="font-bold text-sm flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-1.5">
                      <Medal className="h-4 w-4 text-purple-500" />
                      <span>Commend {char.name}</span>
                    </div>
                    {(sessionCommendations?.countsByCharacter[char._id]?.total ?? 0) > 0 && (
                      <span className="text-[10px] text-muted-foreground font-normal">
                        {sessionCommendations?.countsByCharacter[char._id]?.total} received
                      </span>
                    )}
                  </div>

                  {canCommendAsPlayer && (
                    <div className="space-y-2">
                      {canCommendAsGm && (
                        <div className="font-semibold text-[10px] text-muted-foreground uppercase tracking-wider">
                          Player Commendation
                        </div>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        Award 1 commendation to a fellow party member:
                      </p>

                      {hasGivenPlayerComm && !isPlayerCommendedByMe ? (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2 rounded-md italic">
                          You have already given your player commendation this session. Unselect it first to commend {char.name}.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-1.5">
                          {(!hasGivenPlayerComm || (isPlayerCommendedByMe && myPlayerComm?.category === 'roleplay')) && (
                            <Button
                              size="sm"
                              variant={isPlayerCommendedByMe && myPlayerComm?.category === 'roleplay' ? 'default' : 'outline'}
                              className="justify-start text-xs h-9 gap-2 font-normal"
                              onClick={() => handleCommend(char._id, 'roleplay', char.name)}
                            >
                              <span className="text-base">🎭</span>
                              <div className="flex flex-col items-start text-left">
                                <span className="font-semibold text-[11px]">Roleplay MVP</span>
                                <span className="text-[9px] opacity-70">Great story & in-character play</span>
                              </div>
                            </Button>
                          )}

                          {(!hasGivenPlayerComm || (isPlayerCommendedByMe && myPlayerComm?.category === 'tactics')) && (
                            <Button
                              size="sm"
                              variant={isPlayerCommendedByMe && myPlayerComm?.category === 'tactics' ? 'default' : 'outline'}
                              className="justify-start text-xs h-9 gap-2 font-normal"
                              onClick={() => handleCommend(char._id, 'tactics', char.name)}
                            >
                              <span className="text-base">⚔️</span>
                              <div className="flex flex-col items-start text-left">
                                <span className="font-semibold text-[11px]">Tactical Genius</span>
                                <span className="text-[9px] opacity-70">Smart combat & party strategies</span>
                              </div>
                            </Button>
                          )}

                          {(!hasGivenPlayerComm || (isPlayerCommendedByMe && myPlayerComm?.category === 'clutch')) && (
                            <Button
                              size="sm"
                              variant={isPlayerCommendedByMe && myPlayerComm?.category === 'clutch' ? 'default' : 'outline'}
                              className="justify-start text-xs h-9 gap-2 font-normal"
                              onClick={() => handleCommend(char._id, 'clutch', char.name)}
                            >
                              <span className="text-base">🛡️</span>
                              <div className="flex flex-col items-start text-left">
                                <span className="font-semibold text-[11px]">Clutch Savior</span>
                                <span className="text-[9px] opacity-70">Saved the team in a tight spot</span>
                              </div>
                            </Button>
                          )}

                          {(!hasGivenPlayerComm || (isPlayerCommendedByMe && myPlayerComm?.category === 'heroic')) && (
                            <Button
                              size="sm"
                              variant={isPlayerCommendedByMe && myPlayerComm?.category === 'heroic' ? 'default' : 'outline'}
                              className="justify-start text-xs h-9 gap-2 font-normal"
                              onClick={() => handleCommend(char._id, 'heroic', char.name)}
                            >
                              <span className="text-base">🌟</span>
                              <div className="flex flex-col items-start text-left">
                                <span className="font-semibold text-[11px]">Heroic MVP</span>
                                <span className="text-[9px] opacity-70">Overall outstanding performance</span>
                              </div>
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {canCommendAsGm && (
                    <div className="space-y-2">
                      {canCommendAsPlayer && <div className="border-t pt-2" />}
                      <div className="font-semibold text-[10px] text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1">
                        <Crown className="h-3.5 w-3.5" /> GM Commendation
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Award 1 player with your Gamemaster commendation:
                      </p>

                      {hasGivenGmComm && !isGmCommendedByMe ? (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2 rounded-md italic">
                          You have already given your GM commendation this session. Unselect it first to award it to {char.name}.
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant={isGmCommendedByMe ? 'default' : 'outline'}
                          className={cn(
                            "w-full justify-start text-xs h-9 gap-2 font-normal",
                            isGmCommendedByMe ? "bg-amber-600 hover:bg-amber-700 text-white" : "border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                          )}
                          onClick={() => handleCommend(char._id, 'gm', char.name)}
                        >
                          <Crown className="h-4 w-4 shrink-0 text-amber-500" />
                          <div className="flex flex-col items-start text-left">
                            <span className="font-semibold text-[11px]">GM Commendation</span>
                            <span className="text-[9px] opacity-80">Gamemaster's award for excellence</span>
                          </div>
                        </Button>
                      )}
                    </div>
                  )}

                  {/* Commendations received this session breakdown */}
                  {(sessionCommendations?.receivedByCharacter?.[char._id]?.length ?? 0) > 0 && (
                    <div className="border-t pt-2 space-y-1.5">
                      <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Received this session
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                        {sessionCommendations?.receivedByCharacter?.[char._id]?.map((comm) => (
                          <div
                            key={comm._id}
                            className="flex items-center justify-between p-1 rounded bg-muted/40 text-[10px]"
                          >
                            <span className="font-medium text-foreground truncate max-w-[120px]">
                              {comm.fromUserName}
                            </span>
                            <span className="font-semibold shrink-0">
                              {comm.category === 'roleplay' && <span className="text-purple-600 dark:text-purple-400">🎭 Roleplay</span>}
                              {comm.category === 'tactics' && <span className="text-blue-600 dark:text-blue-400">⚔️ Tactics</span>}
                              {comm.category === 'clutch' && <span className="text-emerald-600 dark:text-emerald-400">🛡️ Clutch</span>}
                              {comm.category === 'heroic' && <span className="text-amber-600 dark:text-amber-400">🌟 Heroic</span>}
                              {comm.category === 'gm' && <span className="text-amber-500 dark:text-amber-400 font-bold">👑 GM</span>}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            )}
          </div>
        ) : null

        const isWorldBg = Boolean(char.cosmetics?.bgColor?.startsWith('world_bg_'))
        const isWorldBorder = Boolean(char.cosmetics?.borderShape?.startsWith('world_border_'))
        const bgWorldId = isWorldBg ? char.cosmetics?.bgColor?.replace('world_bg_', '') : null
        const bgWorld = isWorldBg && allWorlds ? allWorlds.find((w) => w._id === bgWorldId) : null
        const borderWorldId = isWorldBorder ? char.cosmetics?.borderShape?.replace('world_border_', '') : null
        const borderWorld = isWorldBorder && allWorlds ? allWorlds.find((w) => w._id === borderWorldId) : null

        return (
            <li 
                key={char._id} 
                className={cn(
                    "flex flex-col sm:flex-row sm:items-center justify-between p-3.5 sm:p-4 rounded-lg border transition-colors gap-2.5 sm:gap-3 relative overflow-visible",
                    cosmeticsStyles.cardClassName || "bg-muted/20"
                )}
                style={cosmeticsStyles.cardStyle}
            >
              {cosmeticsStyles.cardClassName.includes('in-sync') && <InSyncPlasmaEffect />}
              {cosmeticsStyles.cardClassName.includes('quest-beacon') && <QuestBeaconBorderEffect />}
              {(cosmeticsStyles.cardClassName.includes('void-nebula') || char.cosmetics?.bgColor === 'void_nebula' || char.cosmetics?.bgColor === 'void-nebula-bg') && (
                <VoidNebulaEffect />
              )}
              {(cosmeticsStyles.cardClassName.includes('blaze-inferno') || char.cosmetics?.bgColor === 'blaze_inferno_bg' || char.cosmetics?.bgColor === 'blaze-inferno-bg') && (
                <InfernoFireEffect />
              )}
              {(cosmeticsStyles.cardClassName.includes('cyan-particle') || char.cosmetics?.bgColor === 'cyan_particles' || char.cosmetics?.bgColor === 'cyan-particle-bg') && (
                <TintParticlesEffect variant="cyan" />
              )}
              {(cosmeticsStyles.cardClassName.includes('crimson-particle') || char.cosmetics?.bgColor === 'crimson_particles' || char.cosmetics?.bgColor === 'crimson-particle-bg') && (
                <TintParticlesEffect variant="crimson" />
              )}
              {(cosmeticsStyles.cardClassName.includes('gold-bg-tint') || char.cosmetics?.bgColor === 'gold_tint' || char.cosmetics?.bgColor === 'gold-bg-tint') && (
                <TintParticlesEffect variant="gold" />
              )}
              {(cosmeticsStyles.cardClassName.includes('silver-bg-tint') || char.cosmetics?.bgColor === 'silver_tint' || char.cosmetics?.bgColor === 'silver-bg-tint') && (
                <TintParticlesEffect variant="silver" />
              )}
              {(cosmeticsStyles.cardClassName.includes('gold-coins') || char.cosmetics?.bgColor === 'gold_coins_bg' || char.cosmetics?.bgColor === 'gold-coins-bg') && (
                <FallingCoinsEffect />
              )}
              {(cosmeticsStyles.cardClassName.includes('arcane-runes') || char.cosmetics?.bgColor === 'arcane_runes_bg' || char.cosmetics?.bgColor === 'arcane-runes-bg') && (
                <ArcaneRunesEffect />
              )}
              {(cosmeticsStyles.cardClassName.includes('phantom-smoke') || char.cosmetics?.bgColor === 'phantom_smoke_bg' || char.cosmetics?.bgColor === 'phantom-smoke-bg') && (
                <PhantomSmokeEffect />
              )}
              {isWorldBg && <WorldStreakBackgroundEffect emblemUrl={bgWorld?.emblemUrl} />}

              {isWorldBorder && borderWorld?.emblemUrl && (
                <div
                  className="absolute -bottom-2.5 -right-2.5 z-20 pointer-events-none select-none"
                  title={borderWorld.name ? `${borderWorld.name} Sigil` : 'World Sigil'}
                >
                  <img
                    src={borderWorld.emblemUrl}
                    alt={borderWorld.name || 'World Sigil'}
                    className="w-11 h-11 sm:w-12 sm:h-12 object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]"
                  />
                </div>
              )}
              <div className="flex items-start sm:items-center justify-between gap-3 min-w-0 relative z-10 w-full sm:w-auto">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setCharacterDetailsId(char._id)}
                    className="shrink-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-full"
                    title={`View ${char.name}'s Profile`}
                  >
                    <ProfileAvatarWithBadge
                      imageUrl={Boolean((char as any).isMember || metadata?.isMember) && char.cosmetics?.avatarUrl ? char.cosmetics.avatarUrl : metadata?.imageUrl}
                      name={char.name}
                      cosmetics={char.cosmetics}
                      profileRingClassName={cosmeticsStyles.profileRingClassName}
                      rankNumber={characterRanks?.[char._id]}
                      streak={rel?.streak}
                      size="lg"
                    />
                  </button>
                  <div className="min-w-0">
                    <div className="font-bold flex items-center flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setCharacterDetailsId(char._id)}
                          className={cn("break-words relative text-left hover:underline focus:outline-none cursor-pointer", cosmeticsStyles.nameClassName)}
                          style={cosmeticsStyles.nameStyle}
                          title={`View ${char.name}'s Profile`}
                        >
                          {cosmeticsStyles.nameClassName?.includes('blaze-fire-text') && <BlazeTextParticles />}
                          {renderCosmeticLetters(char.name, cosmeticsStyles.nameClassName)}
                        </button>
                        {Boolean((char as any).isMember || metadata?.isMember) && <MembershipBadge />}
                        {isUserCharacter && <span className="text-[10px] bg-purple-200 dark:bg-purple-900 text-purple-700 dark:text-purple-300 px-1.5 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0">You</span>}
                        {char.isDead && (
                          <span className="text-[10px] bg-rose-500/20 text-rose-400 border border-rose-500/30 px-1.5 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0 flex items-center gap-1">
                            <Skull className="h-3 w-3" /> {char.diedAtSessionId === sessionId ? 'Died Here' : 'Deceased'}
                          </span>
                        )}
                        {/* Book Icon */}
                        <a
                            href={getCharacterWikiUrl(char.name)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation()
                              recordWikiVisit().then(() => syncAndGetAchievements()).catch(console.error)
                            }}
                            className="text-muted-foreground hover:text-purple-500 shrink-0"
                        >
                            <Book size={16} />
                        </a>
                    </div>
                    {char.title && (
                      <div className={cn("relative", cosmeticsStyles.titleClassName)} style={cosmeticsStyles.titleStyle}>
                        {cosmeticsStyles.titleClassName?.includes('blaze-fire-text') && <BlazeTextParticles />}
                        {renderCosmeticLetters(char.title, cosmeticsStyles.titleClassName)}
                      </div>
                    )}
                    <div className="text-[10px] text-muted-foreground mt-1 whitespace-normal flex items-center flex-wrap gap-1.5">
                      <span className={cn("relative", cosmeticsStyles.subtitleClassName)} style={cosmeticsStyles.subtitleStyle}>
                        {cosmeticsStyles.subtitleClassName?.includes('blaze-fire-text') && <BlazeTextParticles />}
                        {renderCosmeticLetters(`${char.ancestry || ''} ${char.class || ''}`.trim(), cosmeticsStyles.subtitleClassName)}
                      </span>

                      {hasUserSignedUp && rel && (
                        isUserCharacter ? (
                          rel.isNewToWorld ? (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 focus:outline-none shrink-0"
                                >
                                  <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/25 transition-colors">
                                    <Sparkles className="h-2.5 w-2.5" />
                                    NEW WORLD
                                  </span>
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-72 p-3 text-xs space-y-2">
                                <div>
                                  <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 text-sm mb-1">
                                    <Sparkles className="h-4 w-4" />
                                    <span>First Time in {rel.worldName || 'this World'}!</span>
                                  </div>
                                  <p className="text-muted-foreground">
                                    This is your character's first time playing in {rel.worldName || 'this world'}!
                                  </p>
                                </div>
                              </PopoverContent>
                            </Popover>
                          ) : (rel.worldCount ?? 0) > 0 ? (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 focus:outline-none shrink-0"
                                >
                                  {(rel.worldStreak ?? 0) >= 3 ? (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25 hover:bg-orange-500/25 transition-colors">
                                      <Flame className="h-2.5 w-2.5 fill-orange-500 text-orange-500" />
                                      {rel.worldStreak} world streak
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25 hover:bg-blue-500/25 transition-colors">
                                      <Globe className="h-2.5 w-2.5" />
                                      {rel.worldCount}x world
                                    </span>
                                  )}
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-72 p-3 text-xs space-y-2">
                                <div>
                                  <div className="flex items-center gap-1.5 font-bold text-sm mb-1">
                                    {(rel.worldStreak ?? 0) >= 3 ? (
                                      <span className="flex items-center gap-1 text-orange-600 dark:text-orange-400">
                                        <Flame className="h-4 w-4 fill-orange-500 text-orange-500" />
                                        {rel.worldStreak}-Session World Streak!
                                      </span>
                                    ) : (
                                      <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                                        <Globe className="h-4 w-4" />
                                        World Explorer ({rel.worldCount}x)
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-muted-foreground">
                                    Your character has played in <b>{rel.worldCount}</b> session{rel.worldCount! > 1 ? 's' : ''} in {rel.worldName || 'this world'}.
                                    {(rel.worldStreak ?? 0) >= 3 && ` Currently on a ${rel.worldStreak}-session streak in this world!`}
                                  </p>
                                </div>
                              </PopoverContent>
                            </Popover>
                          ) : null
                        ) : (rel.count > 0 || rel.isNew) ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 focus:outline-none shrink-0"
                              >
                                {rel.isNew ? (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/25 transition-colors">
                                    <Sparkles className="h-2.5 w-2.5" />
                                    NEW
                                  </span>
                                ) : rel.streak >= 3 ? (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25 hover:bg-orange-500/25 transition-colors">
                                    <Flame className="h-2.5 w-2.5 fill-orange-500 text-orange-500" />
                                    {rel.streak} streak
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25 hover:bg-blue-500/25 transition-colors">
                                    <Users className="h-2.5 w-2.5" />
                                    {rel.count}x
                                  </span>
                                )}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-72 p-3 text-xs space-y-2">
                              {rel.isNew ? (
                                <div>
                                  <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 text-sm mb-1">
                                    <Sparkles className="h-4 w-4" />
                                    <span>New Party Member!</span>
                                  </div>
                                  <p className="text-muted-foreground">
                                    This is the first time playing with this character!
                                  </p>
                                </div>
                              ) : (
                                <div>
                                  <div className="flex items-center gap-1.5 font-bold text-sm mb-1">
                                    {rel.streak >= 3 ? (
                                      <span className="flex items-center gap-1 text-orange-600 dark:text-orange-400">
                                        <Flame className="h-4 w-4 fill-orange-500 text-orange-500" />
                                        {rel.streak}-Session Streak!
                                      </span>
                                    ) : (
                                      <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                                        <Users className="h-4 w-4" />
                                        Played Together ({rel.count}x)
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-muted-foreground mb-2">
                                    You have played in <b>{rel.count}</b> session{rel.count > 1 ? 's' : ''} together.
                                    {rel.streak >= 3 && ` Currently on a ${rel.streak}-session streak!`}
                                  </p>

                                  {rel.lastSession && (
                                    <div className="pt-2 border-t space-y-2">
                                      <div className="text-[11px] text-muted-foreground">
                                        <span className="font-semibold text-foreground">Last session together:</span>{' '}
                                        <span className="font-medium text-primary">{rel.lastSession.worldName}</span>
                                        {rel.lastSession.date && (
                                          <span className="block text-[10px] text-muted-foreground mt-0.5">
                                            {new Date(rel.lastSession.date).toLocaleDateString('en-US', {
                                              month: 'short',
                                              day: 'numeric',
                                              year: 'numeric'
                                            })}
                                          </span>
                                        )}
                                      </div>

                                      <Button size="sm" variant="outline" className="w-full text-xs h-7 gap-1" asChild>
                                        <Link href={`/sessions/${rel.lastSession._id}`}>
                                          <ExternalLink className="h-3.5 w-3.5" />
                                          Go to last session
                                        </Link>
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </PopoverContent>
                          </Popover>
                        ) : null
                      )}
                    </div>
                    {char.websiteLink && (
                        <a 
                            href={char.websiteLink} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="text-[10px] text-blue-500 hover:underline break-all block mt-0.5"
                        >
                            {char.websiteLink}
                        </a>
                    )}
                </div>
              </div>

              {/* Mobile top-right: Rank, System, Level and Delete */}
              <div className="flex sm:hidden items-center gap-1.5 shrink-0 self-start pt-0.5">
                <CharacterRankIcon rank={char.rank} />
                {char.system && (
                  <img 
                    src={char.system === 'PF' ? '/PFVoid.svg' : '/DnDVoid.svg'} 
                    alt={char.system} 
                    className="h-4 w-4 mx-0.5"
                  />
                )}
                <span 
                  className="inline-flex align-middle justify-center w-14 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
                  style={getLevelBadgeStyle(char.lvl)}
                >
                  Lvl {char.lvl}
                </span>
                {canRemove && (
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 w-7 ml-0.5"
                    onClick={() => onLeave(char._id)}
                    disabled={leavingCharacterId === char._id}
                  >
                    {leavingCharacterId === char._id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                )}
              </div>
            </div>

            {/* Mobile second row: Action buttons (Death, Quote & Commend) */}
            {hasActionButtons && (
              <div className="flex sm:hidden items-center gap-2 pt-2 border-t border-border/20 w-full relative z-10">
                {actionButtons}
              </div>
            )}

            {/* Desktop right group */}
            <div className="hidden sm:flex items-center gap-2 shrink-0 relative z-10">
              {actionButtons}
              <div className="flex flex-col items-end">
                <div className="flex items-center gap-1">
                  <CharacterRankIcon rank={char.rank} />
                  {char.system && (
                    <img 
                      src={char.system === 'PF' ? '/PFVoid.svg' : '/DnDVoid.svg'} 
                      alt={char.system} 
                      className="h-4 w-4 mx-0.5"
                    />
                  )}
                  <span 
                    className="inline-flex align-middle justify-center w-14 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
                    style={getLevelBadgeStyle(char.lvl)}
                  >
                    Lvl {char.lvl}
                  </span>
                </div>
              </div>
              {canRemove && (
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 w-8"
                  onClick={() => onLeave(char._id)}
                  disabled={leavingCharacterId === char._id}
                >
                  {leavingCharacterId === char._id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </Button>
              )}
            </div>
          </li>
        )
      })}
      </ul>

      <Dialog
        open={quoteDialogOpen}
        onOpenChange={(open) => {
          setQuoteDialogOpen(open)
          if (!open) {
            setSelectedCharForQuote(null)
            setQuoteText('')
          }
        }}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Quote className="h-4 w-4 text-primary" />
              <span>Log Quote for {selectedCharForQuote?.name}</span>
            </DialogTitle>
            <DialogDescription>
              Log a memorable quote spoken by this character during this session. It will be posted to the #ouroubouros-inn Discord channel.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Textarea
                placeholder={`"I didn't roll a natural 1, reality itself made a mistake."`}
                value={quoteText}
                onChange={(e) => setQuoteText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    handleLogQuote()
                  }
                }}
                rows={3}
                className="resize-none"
                disabled={isSubmittingQuote}
                autoFocus
              />
              {quoteText.trim() && (
                <div className="rounded-md border border-border/40 bg-muted/30 p-2.5 text-xs space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Discord Callout Preview
                  </div>
                  <div className="border-l-2 border-primary/60 pl-2 italic text-foreground/90 font-serif">
                    {quoteText.trim()}
                  </div>
                  <div className="text-[10px] text-muted-foreground pt-0.5">
                    — <span className="font-semibold text-foreground">{selectedCharForQuote?.name}</span> in <span className="underline">Session</span>
                  </div>
                </div>
              )}
            </div>

            {selectedCharForQuote && (() => {
              const charQuotes = sessionQuotes?.filter((q) => q.characterId === selectedCharForQuote._id) ?? []
              if (charQuotes.length === 0) return null

              return (
                <div className="space-y-2 pt-2 border-t border-border/40">
                  <div className="text-xs font-semibold text-muted-foreground">
                    Session Quotes ({charQuotes.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                    {charQuotes.map((q) => {
                      const canDeleteQuote = 
                        q.userId === user?.id || 
                        isSessionOwner || 
                        isGM || 
                        userCharacterIds.has(selectedCharForQuote._id)

                      return (
                        <div
                          key={q._id}
                          className="group flex items-start justify-between gap-2 p-2 rounded-md bg-muted/20 border border-border/30 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="italic text-foreground/90 break-words">
                              "{q.quote}"
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {new Date(q._creationTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                          {canDeleteQuote && (
                            <button
                              type="button"
                              onClick={() => handleDeleteQuote(q._id)}
                              disabled={isDeletingQuoteId === q._id}
                              className="text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 shrink-0"
                              title="Delete quote"
                            >
                              {isDeletingQuoteId === q._id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setQuoteDialogOpen(false)}
              disabled={isSubmittingQuote}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleLogQuote}
              disabled={isSubmittingQuote || !quoteText.trim()}
              className="gap-1.5"
            >
              {isSubmittingQuote ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Posting...
                </>
              ) : (
                <>
                  <Quote className="h-3.5 w-3.5" />
                  Log & Send to Discord
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CharacterDetailsDialog
        characterId={characterDetailsId}
        isOpen={Boolean(characterDetailsId)}
        onClose={() => setCharacterDetailsId(null)}
        readOnly={true}
      />

      {/* Mark as Died Confirmation Dialog */}
      <AlertDialog open={!!characterToMarkDead} onOpenChange={(open) => !open && setCharacterToMarkDead(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-rose-500">
              <Skull className="h-5 w-5" /> Mark {characterToMarkDead?.name} as Died?
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2 text-left">
              <p>
                Are you sure you want to mark <strong>{characterToMarkDead?.name}</strong> as having died in this session?
              </p>
              <p className="text-xs text-muted-foreground">
                This will record that they died in this session, announce their death in Discord (#ouroubouros-inn), and move them to their player&apos;s fallen heroes list.
              </p>
              <p className="text-xs text-amber-500/90 font-medium">
                Note: Only an admin can resurrect them later in the admin characters view.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isMarkingDead}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 hover:bg-rose-700 text-white"
              disabled={isMarkingDead}
              onClick={handleConfirmMarkDead}
            >
              {isMarkingDead ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Skull className="h-4 w-4 mr-1" />}
              Confirm Death
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

