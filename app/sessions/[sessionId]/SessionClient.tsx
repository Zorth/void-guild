'use client'

import { useAdminMode, AdminModeToggle } from '@/components/AdminModeProvider'
import { useParams, notFound } from 'next/navigation'
import { useQuery, useMutation, useAction, Authenticated, Unauthenticated } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useState, useEffect, useMemo } from 'react'
import { Id, Doc } from '@/convex/_generated/dataModel'
import Link from 'next/link'
import { Book, Calendar, ChevronLeft, Lock as LockIcon, Shield, MapPin, Clock, Unlock, Globe, Scroll, Trophy, Menu, User, Target, UserPlus, Coins, Map, Sprout, Loader2, Sparkles, Castle, DoorOpen, Compass } from 'lucide-react'
import { useAuth, SignInButton } from '@clerk/nextjs'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatTime as formatTimeUtil, getLevelBadgeStyle, getDualLevelBadgeStyle, CharacterRankIcon, getSessionWikiUrl, cn } from '@/lib/utils'
import { fireJoinParticles, fireGoldParticles } from '@/lib/particles'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { UserMetadata } from '@/app/stats/actions'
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
    DialogTrigger,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
    DialogClose,
} from '@/components/ui/dialog'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// Sub-components
import AttendingCharactersList from '@/components/sessions/details/AttendingCharactersList'
import InterestedPlayersList from '@/components/sessions/details/InterestedPlayersList'
import SessionPlayersDialog from '@/components/sessions/details/SessionPlayersDialog'
import SessionManagement from '@/components/sessions/details/SessionManagement'
import SessionJoinForm from '@/components/sessions/details/SessionJoinForm'
import QuestList from '@/components/quests/QuestList'
import LootList from '@/components/sessions/details/LootList'
import ToolSidebar from '@/components/sessions/ToolSidebar'
import VoidmasterLeftSidebar from '@/components/sessions/VoidmasterLeftSidebar'
import ReputationSystem from '@/components/world/ReputationSystem'
import VoidObjectiveContributeModal from '@/components/sessions/details/VoidObjectiveContributeModal'
import { availableEntrances } from '@/convex/dungeonHelpers'

interface SessionWithGM extends Doc<'sessions'> {
  isExpeditionEffective?: boolean
    attendingCharacters: Doc<'characters'>[];
    isOwner: boolean;
    canManage: boolean;
    gmCharacterData?: Doc<'characters'> | null;
    guildmasterCutCharacterData?: Doc<'characters'> | null;
    worldName: string;
    interestedPlayers?: { userId: string; username: string }[];
    quest?: Doc<'quests'> | null;
    hasMap?: boolean;
    busyCharacterSessions?: Record<
      Id<'characters'>,
      { sessionId: Id<'sessions'>; worldName: string; date?: number }
    >;
}

export default function SessionClient() {
  const params = useParams()
  const sessionId = params.sessionId as string

  const { userId } = useAuth()
  const session = useQuery(api.sessions.getSession, { sessionId }) as SessionWithGM | undefined | null
  const world = useQuery(api.worlds.getWorldByName, session?.worldName ? { name: session.worldName } : "skip")
  const hasMapDirect = useQuery(api.maps.hasWorldMap, session?.world ? { worldId: session.world } : "skip")
  const hasMap = session?.hasMap ?? hasMapDirect ?? false
  const xpGainsPreview = useQuery(api.sessions.previewXPGains, session?._id ? { sessionId: session._id } : "skip")
  const userCharacters = useQuery(api.characters.listCharacters)
  const joinSession = useMutation(api.sessions.joinSession)
  const joinIntroSession = useMutation(api.sessions.joinIntroSession)
  const leaveSession = useMutation(api.sessions.leaveSession)
  const swapSessionCharacter = useMutation(api.sessions.swapSessionCharacter)
  const lockSession = useMutation(api.sessions.lockSession)
  const unlockSession = useMutation(api.sessions.unlockSession)
  const forceLockSession = useMutation(api.sessions.forceLockSession)
  const forceUnlockSession = useMutation(api.sessions.forceUnlockSession)
  const adminAddCharacterToSession = useMutation(api.sessions.adminAddCharacterToSession)
  const inviteCharacterToSession = useMutation(api.sessions.inviteCharacterToSession)
  const selectQuest = useMutation(api.sessions.selectQuest)
  const setDungeonLevel = useMutation(api.quests.setDungeonLevel)
  const importQuestRewards = useMutation(api.sessions.importQuestRewardsToLoot)
  const expressInterest = useMutation(api.sessions.expressInterest)
  const withdrawInterest = useMutation(api.sessions.withdrawInterest)
  const updateInGameDate = useMutation(api.sessions.updateInGameDate)
  const recordWikiVisit = useMutation(api.users.recordWikiVisit)
  const syncAndGetAchievements = useMutation(api.achievements.syncAndGetAchievements)
  const sendNotification = useAction(api.discord.sendSessionNotification)

  const { isAdmin } = useAdminMode()
  const allCharacters = useQuery(api.characters.listAllCharacters, isAdmin ? undefined : "skip")
  const worldQuests = useQuery(api.quests.getQuestsByWorld, session?.world ? { worldId: session.world } : "skip")
  const currentObjective = useQuery(api.voidObjectives.getCurrentObjective)
  const eligibility = useQuery(api.sessions.checkSessionEligibility, session?._id ? { sessionId: session._id } : "skip")

  const currentWorldDate = useMemo(() => {
    if (!world?.calendar) return null;
    try {
        const parsed = JSON.parse(world.calendar);
        return parsed.dynamic_data;
    } catch {
        return null;
    }
  }, [world]);

  const [selectedCharacterId, setSelectedCharacterId] = useState<Id<'characters'> | ''>('')
  const [selectedAdminCharacterId, setSelectedAdminCharacterId] = useState<Id<'characters'> | ''>('')
  const [selectedInviteCharacterId, setSelectedInviteCharacterId] = useState<Id<'characters'> | ''>('')
  const [inviteSearchQuery, setInviteSearchQuery] = useState('')
  const [isInviting, setIsInviting] = useState(false)
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false)
  const [isJoining, setIsJoining] = useState(false)
  const [isExpressingInterest, setIsExpressingInterest] = useState(false)
  const [leavingCharacterId, setLeavingCharacterId] = useState<string | null>(null)
  const [optimisticInterestedPlayers, setOptimisticInterestedPlayers] = useState<{ userId: string; username: string }[] | null>(null)
  const [isJoinSuccessDialogOpen, setIsJoinSuccessDialogOpen] = useState(false)
  const [isObjectiveContributeOpen, setIsObjectiveContributeOpen] = useState(false)
  const [isSyncingQuestRewards, setIsSyncingQuestRewards] = useState(false)

  const handleSyncQuestRewards = async () => {
    if (!session?._id || isSyncingQuestRewards) return
    setIsSyncingQuestRewards(true)
    try {
      const res = await importQuestRewards({
        sessionId: session._id,
        overwriteExisting: true,
      })
      toast.success(
        res?.count && res.count > 0
          ? `Re-synced ${res.count} quest reward item(s) to loot!`
          : 'Re-synced quest rewards to loot!'
      )
    } catch (e: any) {
      toast.error(e?.message || 'Failed to re-sync quest rewards')
    } finally {
      setIsSyncingQuestRewards(false)
    }
  }

  const userIds = useMemo(() => {
    if (!session) return [];
    const ids = new Set<string>();
    if (session.attendingCharacters) {
        session.attendingCharacters.forEach(c => ids.add(c.userId));
    }
    if (session.interestedPlayers) {
        session.interestedPlayers.forEach(p => {
            if (p.userId.startsWith('user_')) ids.add(p.userId);
        });
    }
    return Array.from(ids);
  }, [session?.attendingCharacters, session?.interestedPlayers]);

  const usersMetadataRaw = useQuery(api.users.getUsersByIds, { userIds });

  const userMetadata = useMemo(() => {
    if (!usersMetadataRaw) return {};
    const map: Record<string, UserMetadata> = {};
    usersMetadataRaw.forEach(user => {
        map[user.userId] = {
            name: user.name || user.username || `User ${user.userId.slice(-4)}`,
            imageUrl: user.imageUrl,
            extraSessionsPlayed: user.extraSessionsPlayed,
            extraSessionsRan: user.extraSessionsRan,
        };
    });
    return map;
  }, [usersMetadataRaw]);

  useEffect(() => {
    if (session?.interestedPlayers) {
      setOptimisticInterestedPlayers(null)
    }
  }, [session?.interestedPlayers])

  const currentInterestedPlayers = optimisticInterestedPlayers ?? session?.interestedPlayers ?? []

  const isOwnerOrAdmin = Boolean(session?.isOwner || isAdmin)

  const userCharacterIds = useMemo(() => {
    return new Set(userCharacters?.map(c => c._id) ?? [])
  }, [userCharacters])

  const hasUserCharacterInSession = useMemo(() => {
    return (userCharacters ?? []).some(userChar =>
      (session?.attendingCharacters ?? []).some(sessionChar => sessionChar._id === userChar._id)
    )
  }, [userCharacters, session?.attendingCharacters])

  const userCharactersInSession = useMemo(() => {
    return (session?.attendingCharacters ?? []).filter(sessionChar =>
      userCharacterIds.has(sessionChar._id)
    )
  }, [session?.attendingCharacters, userCharacterIds])

  const userCharacterInSessionId = userCharactersInSession[0]?._id

  const characterRelationships = useQuery(
    api.sessions.getAttendingCharacterRelationships,
    session && userCharacterInSessionId ? { sessionId: session._id, userCharacterId: userCharacterInSessionId } : "skip"
  )

  const canInvite = Boolean(session && !session.locked && (
    Boolean(isAdmin) || 
    Boolean(session.isOwner) ||
    (!session.isPrivate && hasUserCharacterInSession)
  ))

  const availableInviteCharacters = useQuery(
    api.sessions.getAvailableCharactersToInvite,
    canInvite && session?._id ? { sessionId: session._id } : "skip"
  )

  const filteredInviteCharacters = useMemo(() => {
    if (!availableInviteCharacters) return []
    if (!inviteSearchQuery.trim()) return availableInviteCharacters
    const q = inviteSearchQuery.toLowerCase()
    return availableInviteCharacters.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.class && c.class.toLowerCase().includes(q)) ||
      (c.ownerName && c.ownerName.toLowerCase().includes(q)) ||
      (c.rank && c.rank.toLowerCase().includes(q))
    )
  }, [availableInviteCharacters, inviteSearchQuery])

  const isLoading = session === undefined || 
                    isAdmin === undefined || 
                    (isAdmin && allCharacters === undefined);

  if (isLoading) {
    return (
        <div className="min-h-screen min-h-[100dvh] bg-background flex flex-col px-4">
            <div className="grid grid-cols-1 lg:grid-cols-[672px_320px] 2xl:grid-cols-[1fr_672px_1fr] gap-8 justify-center flex-1 w-full max-w-[1600px] mx-auto">
                <header className="col-span-full py-8 pt-[calc(2rem+env(safe-area-inset-top))]">
                    <div className="flex justify-between items-center w-full">
                        <Skeleton className="h-9 w-32" />
                        <div className="flex gap-2">
                            <Skeleton className="h-9 w-24" />
                            <Skeleton className="h-9 w-24" />
                        </div>
                    </div>
                </header>

                <aside className="hidden 2xl:block col-start-1">
                    <div className="flex justify-end p-6">
                        <Skeleton className="h-[500px] w-80 rounded-lg" />
                    </div>
                </aside>

                <main className="w-full max-w-2xl mx-auto lg:mx-0 lg:col-start-1 2xl:col-start-2 space-y-8 pb-12">
                    <Card>
                        <CardHeader>
                            <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                                <div className="space-y-4 flex-grow w-full">
                                    <Skeleton className="h-10 w-3/4" />
                                    <Skeleton className="h-6 w-1/2" />
                                    <div className="space-y-2">
                                        <Skeleton className="h-4 w-2/3" />
                                        <Skeleton className="h-4 w-1/2" />
                                    </div>
                                </div>
                                <Skeleton className="h-7 w-24 rounded-full" />
                            </div>
                        </CardHeader>
                        <CardContent>
                            <Skeleton className="h-6 w-48 mb-6" />
                            <div className="space-y-4">
                                <Skeleton className="h-16 w-full" />
                                <Skeleton className="h-16 w-full" />
                                <Skeleton className="h-16 w-full" />
                            </div>
                        </CardContent>
                    </Card>
                </main>

                <aside className="hidden lg:block w-80 lg:col-start-2 2xl:col-start-3">
                    <div className="space-y-8 py-0">
                        <Card>
                            <CardHeader><Skeleton className="h-8 w-32" /></CardHeader>
                            <CardContent className="space-y-4">
                                <Skeleton className="h-10 w-full" />
                                <Skeleton className="h-10 w-full" />
                            </CardContent>
                        </Card>
                    </div>
                </aside>
            </div>
        </div>
    )
  }

  if (session === null) {
    notFound()
    return null
  }

  const handleJoin = async (event: React.MouseEvent) => {
    if (!selectedCharacterId) return
    setIsJoining(true)
    fireJoinParticles(event.clientX, event.clientY);
    try {
        await joinSession({
            sessionId: session._id,
            characterId: selectedCharacterId as Id<'characters'>,
        })
        track('session_joined', { worldName: session.worldName })
        setSelectedCharacterId('')
        setIsJoinSuccessDialogOpen(true)
    } catch (e) {
        alert(e instanceof Error ? e.message : 'Failed to join session')
    } finally {
        setIsJoining(false)
    }
  }

  const handleJoinIntro = async (event: React.MouseEvent) => {
    setIsJoining(true)
    fireJoinParticles(event.clientX, event.clientY);
    try {
        await joinIntroSession({
            sessionId: session._id,
            characterId: selectedCharacterId ? (selectedCharacterId as Id<'characters'>) : undefined,
        })
        track('session_joined', { worldName: session.worldName, isIntro: true })
        setSelectedCharacterId('')
        setIsJoinSuccessDialogOpen(true)
    } catch (e) {
        alert(e instanceof Error ? e.message : 'Failed to sign up for intro session')
    } finally {
        setIsJoining(false)
    }
  }

  const handleLeave = async (characterId: Id<'characters'>) => {
    setLeavingCharacterId(characterId)
    try {
        await leaveSession({ sessionId: session._id, characterId })
    } catch (e) {
        alert(e instanceof Error ? e.message : 'Failed to leave session')
    } finally {
        setLeavingCharacterId(null)
    }
  }

  const handleSwapCharacter = async (oldCharacterId: Id<'characters'>, newCharacterId: Id<'characters'>) => {
    try {
      await swapSessionCharacter({
        sessionId: session._id,
        oldCharacterId,
        newCharacterId,
      })
      const newChar = userCharacters?.find((c) => c._id === newCharacterId)
      toast.success(`Changed character to ${newChar?.name || 'new character'}!`)
      track('session_character_swapped', { worldName: session.worldName })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to change character')
      throw e
    }
  }

  const handleLock = async () => {
    try { 
        await lockSession({ sessionId: session._id }) 
        fireGoldParticles(window.innerWidth / 2, window.innerHeight / 2);
        toast.success("Thank you, Voidmaster!", {
            description: "Running a session means a lot to us. Your work and effort are very much appreciated!",
            duration: 8000,
            icon: '🏆'
        });
        // Prompt Voidmaster for contribution to this month's objective
        setIsObjectiveContributeOpen(true)
    }
    catch (e) { alert(e instanceof Error ? e.message : 'Failed to lock session') }
  }

  const handleUnlock = async () => {
    try { await unlockSession({ sessionId: session._id }) }
    catch (e) { alert(e instanceof Error ? e.message : 'Failed to unlock session') }
  }

  const handleForceLock = async () => {
    try { 
        await forceLockSession({ sessionId: session._id }) 
        fireGoldParticles(window.innerWidth / 2, window.innerHeight / 2);
        toast.success("Thank you, Voidmaster!", {
            description: "Running a session means a lot to us. Your work and effort are very much appreciated!",
            duration: 8000,
            icon: '🏆'
        });
        // Prompt Voidmaster for contribution to this month's objective
        setIsObjectiveContributeOpen(true)
    }
    catch (e) { alert(e instanceof Error ? e.message : 'Failed to force close session') }
  }

  const handleForceUnlock = async () => {
    try { await forceUnlockSession({ sessionId: session._id }) }
    catch (e) { alert(e instanceof Error ? e.message : 'Failed to force unlock session') }
  }

  const handleAdminAddCharacter = async () => {
    if (!selectedAdminCharacterId) return
    try {
        await adminAddCharacterToSession({
            sessionId: session._id,
            characterId: selectedAdminCharacterId as Id<'characters'>,
        })
        setSelectedAdminCharacterId('')
    } catch (e) {
        alert(e instanceof Error ? e.message : 'Failed to add character as admin')
    }
  }

  const handleExpressInterest = async () => {
    if (!session || !userId) return
    
    // Optimistic Update
    const userDisplay = userCharacters?.[0]?.name || 'You'
    setOptimisticInterestedPlayers([...currentInterestedPlayers, { userId, username: userDisplay }])
    
    setIsExpressingInterest(true)
    try { 
        await expressInterest({ sessionId: session._id }) 
        track('session_interest_expressed', { worldName: session.worldName })
    }
    catch (e) { 
        setOptimisticInterestedPlayers(null)
        alert(e instanceof Error ? e.message : 'Failed to express interest') 
    }
    finally { setIsExpressingInterest(false) }
  }

  const handleWithdrawInterest = async () => {
    if (!session || !userId) return

    // Optimistic Update
    setOptimisticInterestedPlayers(currentInterestedPlayers.filter(p => p.userId !== userId))

    setIsExpressingInterest(true)
    try { await withdrawInterest({ sessionId: session._id }) }
    catch (e) { 
        setOptimisticInterestedPlayers(null)
        alert(e instanceof Error ? e.message : 'Failed to withdraw interest') 
    }
    finally { setIsExpressingInterest(false) }
  }

  const handleSendToDiscord = async (type: 'new' | 'remind' | 'cancel') => {
    try {
      await sendNotification({ sessionId: session._id, type })
      toast.success(`Discord ${type} notification sent!`)
    } catch (error) {
      console.error('Failed to send to Discord:', error)
      toast.error('Failed to send session details to Discord.')
    }
  }

  const handleInviteCharacter = async () => {
    if (!selectedInviteCharacterId || !session) return
    setIsInviting(true)
    try {
      await inviteCharacterToSession({
        sessionId: session._id,
        characterId: selectedInviteCharacterId as Id<'characters'>,
      })
      toast.success(session.isPrivate ? "Character added to private session!" : "Character invited to session!")
      setSelectedInviteCharacterId('')
      setInviteSearchQuery('')
      setIsInviteDialogOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to invite character')
    } finally {
      setIsInviting(false)
    }
  }

  const busyCharacterSessions = session.busyCharacterSessions ?? {}

  const eligibleSystemAndLevelCharacters = (userCharacters ?? []).filter(char => {
    if (char.isDead || session.characters.includes(char._id) || char.system !== session.system) {
      return false
    }
    if (typeof session.level === 'number' && session.level > 0) {
      return Math.abs(char.lvl - session.level) < 5
    }
    return true
  })

  const availableCharacters = eligibleSystemAndLevelCharacters.filter(
    char => !busyCharacterSessions[char._id]
  )

  const busyCharacters = eligibleSystemAndLevelCharacters
    .filter(char => Boolean(busyCharacterSessions[char._id]))
    .map(char => ({
      character: char,
      ...busyCharacterSessions[char._id],
    }))

  const outOfLevelCharacters = (userCharacters ?? [])
    .filter(char => {
      if (char.isDead || session.characters.includes(char._id) || char.system !== session.system) {
        return false
      }
      if (typeof session.level === 'number' && session.level > 0) {
        return Math.abs(char.lvl - session.level) >= 5
      }
      return false
    })
    .map(char => ({
      character: char,
      reason: char.lvl > (session.level as number) ? ('high' as const) : ('low' as const),
    }))

  const hasCharactersOutOfLevelRange = outOfLevelCharacters.length > 0
  const adminAvailableCharacters = allCharacters?.filter(char => 
    !char.isDead &&
    !session.characters.includes(char._id) &&
    char.system === session.system &&
    !busyCharacterSessions[char._id]
  ) ?? []
  const isFull = session.characters.length >= session.maxPlayers

  const getGoogleCalendarLink = () => {
    if (!session.date) return null
    const start = new Date(session.date).toISOString().replace(/-|:|\.\d+/g, '')
    const end = new Date(session.date + 4 * 3600000).toISOString().replace(/-|:|\.\d+/g, '')
    const title = encodeURIComponent(`Void Guild: ${session.worldName}`)
    const details = encodeURIComponent(`Session for world "${session.worldName}".\n\nLevel: ${session.level ?? 'TBD'}\nPlayers joined: ${session.attendingCharacters.length}/${session.maxPlayers}\nLink: ${window.location.origin}/sessions/${session._id}`)
    const location = encodeURIComponent(session.location || '')
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${start}/${end}&details=${details}&location=${location}`
  }

  const calendarLink = getGoogleCalendarLink()

  const rightColumnContent = (
    <div className="space-y-8">
      {!session.isOwner && (
        <>
          <Authenticated>
            {!hasUserCharacterInSession && !session.isPrivate && (
              session.isIntro && !session.planning ? (
                <Card className="border-emerald-500/30 bg-emerald-500/5">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg text-emerald-400">
                      <Sprout className="h-5 w-5 text-emerald-400" />
                      Intro Session Sign Up
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {session.locked ? (
                      <div className="text-sm text-muted-foreground italic text-center p-4 bg-muted/30 rounded-md">
                        This session has ended.
                      </div>
                    ) : isFull ? (
                      <div className="text-sm text-destructive italic text-center p-4 bg-destructive/5 rounded-md">
                        This intro session is currently full.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-muted-foreground">
                          New players welcome! No existing character is required. Sign up to reserve your spot, and the Voidmaster will help you create your character during the session.
                        </p>
                        <Button
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-2"
                          onClick={handleJoinIntro}
                          disabled={isJoining}
                        >
                          {isJoining ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Signing up...
                            </>
                          ) : (
                            <>
                              <Sprout className="h-4 w-4" />
                              Sign Up for Intro Session
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <Card className={session.planning ? "border-purple-200 bg-purple-50/20" : ""}>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                        Interested?
                        {session.planning && <div className="text-[8px] bg-purple-600 text-white px-1.5 py-0.5 rounded-full uppercase tracking-widest font-black">Planning</div>}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {session.locked ? (
                    <div className="text-sm text-muted-foreground italic text-center p-4 bg-muted/30 rounded-md">
                        This session has ended.
                    </div>
                    ) : (
                    <div className="space-y-4">
                        {session.planning ? (
                            <div className="text-sm text-purple-700 dark:text-purple-300 italic text-center p-4 bg-purple-500/10 rounded-md">
                                This session is in <b>planning</b>. Let the Voidmaster know you&apos;re interested!
                            </div>
                        ) : isFull && !currentInterestedPlayers?.some(p => p.userId === userId) && (
                            <div className="text-sm text-destructive italic text-center p-4 bg-destructive/5 rounded-md">
                                This session is currently full, but you can still express interest.
                            </div>
                        )}
                        {currentInterestedPlayers?.some(p => p.userId === userId) ? (
                        <Button className="w-full" variant="outline" onClick={handleWithdrawInterest} disabled={isExpressingInterest}>
                            {isExpressingInterest ? 'Updating...' : 'Not anymore :('}
                        </Button>
                        ) : (
                        <Button className="w-full" onClick={handleExpressInterest} disabled={isExpressingInterest} variant={session.planning ? "default" : "outline"}>
                            {isExpressingInterest ? 'Updating...' : 'Yes! :)'}
                        </Button>
                        )}
                    </div>
                    )}
                </CardContent>
                </Card>
              )
            )}

            <SessionJoinForm 
              sessionLocked={session.locked}
              sessionPlanning={session.planning}
              sessionIsPrivate={session.isPrivate}
              sessionIsIntro={session.isIntro}
              sessionSystem={session.system}
              sessionLevel={typeof session.level === 'number' ? session.level : undefined}
              hasCharactersOutOfLevelRange={hasCharactersOutOfLevelRange}
              isFull={isFull}
              availableCharacters={availableCharacters}
              busyCharacters={busyCharacters}
              outOfLevelCharacters={outOfLevelCharacters}
              userCharactersCount={userCharacters?.length ?? 0}
              matchingSystemCharactersCount={(userCharacters ?? []).filter(c => c.system === session.system).length}
              selectedCharacterId={selectedCharacterId}
              hasUserCharacterInSession={hasUserCharacterInSession}
              userCharactersInSession={userCharactersInSession}
              onCharacterSelect={(id) => setSelectedCharacterId(id)}
              onJoin={handleJoin}
              onJoinIntro={handleJoinIntro}
              onLeave={handleLeave}
              onChangeCharacter={handleSwapCharacter}
              isJoining={isJoining}
              leavingCharacterId={leavingCharacterId}
              eligibility={eligibility}
            />
          </Authenticated>

          <Unauthenticated>
            <Card>
                <CardHeader>
                    <CardTitle>Join the Void</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground mb-4">
                        Sign in to join this session, express interest, or manage your characters.
                    </p>
                    <SignInButton mode="modal">
                        <Button className="w-full">Sign In / Sign Up</Button>
                    </SignInButton>
                </CardContent>
            </Card>
          </Unauthenticated>
        </>
      )}

      {isOwnerOrAdmin && (
          <SessionManagement 
              session={session}
              isAdmin={!!isAdmin}
              quests={worldQuests}
              currentWorldDate={currentWorldDate}
              worldCalendar={world?.calendar}
              onSelectQuest={async (questId) => {
                if (session?._id) {
                  await selectQuest({ sessionId: session._id, questId });
                  if (questId) {
                    try {
                      const res = await importQuestRewards({ sessionId: session._id, overwriteExisting: true });
                      if (res?.count && res.count > 0) {
                        toast.success(`Quest linked & ${res.count} reward item(s) imported to loot!`);
                      } else {
                        toast.success("Quest linked to session");
                      }
                    } catch {
                      toast.success("Quest linked to session");
                    }
                  } else {
                    toast.success("Quest unlinked");
                  }
                }
              }}
              onUpdateInGameDate={async (inGameDate) => {
                if (session?._id) {
                  await updateInGameDate({ sessionId: session._id, inGameDate });
                  toast.success("In-game date updated");
                }
              }}
              onSendToDiscord={handleSendToDiscord}
              onLock={handleLock}
              onForceLock={handleForceLock}
              onUnlock={handleUnlock}
              onForceUnlock={handleForceUnlock}
              xpGainsPreview={xpGainsPreview || []}
              onOpenObjectiveContribute={() => setIsObjectiveContributeOpen(true)}
          />
      )}

      {session.isOwner || session.locked ? (
        <LootList 
          session={session as any} 
          userCharacterIds={userCharacterIds} 
        />
      ) : (
        <QuestList 
          worldId={session?.world} 
          worldOwner={world?.owner} 
          isSidebar={true} 
          filters={{ pf: session?.system === 'PF', dnd: session?.system === 'DnD' }} 
        />
      )}
    </div>
  );

  return (
    <div className="min-h-screen min-h-[100dvh] bg-background flex flex-col px-4">
      <AdminModeToggle />
      <div className="grid grid-cols-1 lg:grid-cols-[672px_320px] 2xl:grid-cols-[1fr_672px_1fr] gap-8 justify-center flex-1 w-full max-w-[1600px] mx-auto">
        {/* Header row spanning all columns */}
        <header className="col-span-full py-8 pt-[calc(2rem+env(safe-area-inset-top))]">
            <div className="flex justify-between items-center w-full">
                <Button variant="ghost" size="sm" className="sm:px-3 sm:w-auto w-9 px-0 h-9" asChild>
                    <Link href="/">
                        <ChevronLeft className="h-4 w-4 sm:mr-2" />
                        <span className="hidden sm:inline">Back to Home</span>
                    </Link>
                </Button>
                <div className="flex gap-2">
                    {isOwnerOrAdmin && (
                        <div className="2xl:hidden">
                            <Dialog>
                                <DialogTrigger asChild>
                                    <Button variant="outline" size="sm" className="sm:px-3 sm:w-auto w-9 px-0 h-9">
                                        <Menu className="h-4 w-4 sm:mr-2" />
                                        <span className="hidden sm:inline font-bold">Tools</span>
                                    </Button>
                                </DialogTrigger>
                                <DialogContent className="max-w-none w-screen h-[100dvh] m-0 rounded-none p-0 overflow-hidden bg-background border-none flex flex-col">
                                    <DialogHeader className="p-4 pt-[calc(1rem+env(safe-area-inset-top))] border-b bg-muted/30 shrink-0">
                                        <DialogTitle className="flex items-center gap-2">
                                            <Shield className="h-4 w-4" />
                                            Voidmaster Tools
                                        </DialogTitle>
                                        <DialogDescription>
                                            Manage your session, tactical view, and world calendar.
                                        </DialogDescription>
                                    </DialogHeader>
                                    <div className="p-4 flex-grow overflow-y-auto custom-scrollbar">
                                        <div className="max-w-md mx-auto h-full pb-20">
                                            <VoidmasterLeftSidebar 
                                                sessionId={session._id} 
                                                worldId={session.world}
                                                worldName={session.worldName}
                                                isAdmin={!!isAdmin}
                                            />
                                        </div>
                                    </div>
                                    <DialogFooter className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t bg-muted/30 shrink-0 mt-auto">
                                        <DialogClose asChild>
                                            <Button variant="secondary" className="w-full h-12 text-lg font-bold">Close Tools</Button>
                                        </DialogClose>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>
                        </div>
                    )}
                    {calendarLink && (
                        <Button variant="outline" size="sm" asChild className="sm:px-3 sm:w-auto w-9 px-0 h-9">
                            <a href={calendarLink} target="_blank" rel="noopener noreferrer">
                                <Calendar className="h-4 w-4 sm:mr-2" />
                                <span className="hidden sm:inline">Calendar</span>
                            </a>
                        </Button>
                    )}
                    {(isAdmin || session.isOwner) && session.locked && (
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="destructive" size="sm" className="sm:px-3 sm:w-auto w-9 px-0 h-9">
                                    <Unlock className="h-4 w-4 sm:mr-2" />
                                    <span className="hidden sm:inline">Unlock</span>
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
                                            <AlertDialogAction onClick={handleUnlock} variant="destructive">
                                                Unlock (Revert XP)
                                            </AlertDialogAction>
                                            <AlertDialogAction onClick={handleForceUnlock} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">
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
                </div>
            </div>
        </header>

        {/* Left Side: Stretches to edge */}
        <aside className="hidden 2xl:flex justify-end lg:col-start-1">
            {isOwnerOrAdmin && (
                <div className="w-80 sticky top-0 h-screen overflow-y-auto p-6 z-40 custom-scrollbar">
                    <VoidmasterLeftSidebar 
                        sessionId={session._id} 
                        worldId={session.world}
                        worldName={session.worldName}
                        isAdmin={!!isAdmin}
                    />
                </div>
            )}
            {!isOwnerOrAdmin && (
                <div className="w-80" />
            )}
        </aside>

        {/* Central pillar area */}
        <main className="w-full max-w-2xl mx-auto lg:mx-0 lg:col-start-1 2xl:col-start-2 space-y-8 pb-12">
              <Card className={session.locked ? "border-amber-200 bg-amber-50/10" : session.isPrivate ? "border-amber-500/30 bg-amber-500/5" : session.isIntro ? "border-emerald-500/30 bg-emerald-500/5" : session.planning ? "border-purple-200 bg-purple-50/10" : ""}>
                <CardHeader>
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                    <div className="space-y-4 flex-grow w-full">
                      <div>
                        <CardTitle className="text-2xl sm:text-3xl font-bold flex flex-wrap items-center gap-2 sm:gap-3">
                            <span className="break-words">{session.worldName}</span>
                            <div className="flex items-center gap-2 shrink-0">
                                {session.locked && <LockIcon className="h-5 w-5 text-amber-500" />}
                                {session.isPrivate && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-500 border border-amber-500/30 shadow-xs uppercase tracking-wider">
                                        <LockIcon className="h-3 w-3" />
                                        Private
                                    </span>
                                )}
                                {session.isIntro && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-400 border border-emerald-500/30 shadow-xs uppercase tracking-wider">
                                        <Sprout className="h-3.5 w-3.5" />
                                        Intro
                                    </span>
                                )}
                                {session.isExpeditionEffective && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-bold text-sky-400 border border-sky-500/30 shadow-xs uppercase tracking-wider">
                                        <Compass className="h-3.5 w-3.5" />
                                        Expedition
                                    </span>
                                )}
                                {session.planning && <div className="text-[10px] bg-purple-600 text-white px-2 py-0.5 rounded-full uppercase tracking-widest font-black shadow-sm">Planning</div>}
                                <a 
                                    href={getSessionWikiUrl(session.date, session.worldName)} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-muted-foreground hover:text-purple-500 transition-colors"
                                    onClick={() => {
                                        track('session_report_viewed', { worldName: session.worldName });
                                        recordWikiVisit().then(() => syncAndGetAchievements()).catch(console.error);
                                    }}
                                >
                                    <Book size={20} />
                                </a>
                                <Link 
                                    href={`/world/${encodeURIComponent(session.worldName)}`}
                                    className="text-muted-foreground hover:text-purple-500 transition-colors"
                                    title="View World Details"
                                >
                                    <Globe size={20} />
                                </Link>
                                {hasMap && (
                                    <Link 
                                        href={`/world/${encodeURIComponent(session.worldName)}/map`}
                                        className="text-muted-foreground hover:text-purple-500 transition-colors"
                                        title="View World Map"
                                    >
                                        <Map size={20} />
                                    </Link>
                                )}
                            </div>
                        </CardTitle>
                        <div className="text-base sm:text-lg text-muted-foreground mt-1">
                            {session.date ? (
                                <>{formatDate(new Date(session.date))} at {formatTimeUtil(new Date(session.date))}</>
                            ) : (
                                <span className="italic">Date and Time TBD</span>
                            )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {session.date ? (
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Clock className="h-4 w-4 shrink-0" />
                                    <span>Please arrive between {formatTimeUtil(new Date(session.date))} and {formatTimeUtil(new Date(session.date + 30 * 60 * 1000))}</span>
                                </div>
                                <p className="text-[10px] text-muted-foreground ml-6 italic">Session starts at second listed time.</p>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <Clock className="h-4 w-4 shrink-0" />
                                <span>Arrival time will be announced once a date is set.</span>
                            </div>
                        )}
                        {session.location && (
                            <div className="flex items-center gap-2 text-sm text-primary hover:underline">
                                <MapPin className="h-4 w-4 shrink-0" />
                                <a href={session.location} target="_blank" rel="noopener noreferrer">
                                    View session location on Google Maps
                                </a>
                            </div>
                        )}
                      </div>

                      <div className="mt-2 flex gap-2 flex-wrap items-center">
                        <div className="flex items-center gap-2 bg-secondary px-2 py-0.5 rounded-md whitespace-nowrap">
                            <span className="text-sm font-medium">
                                Session Level {session.level ?? 'TBD'}
                            </span>
                            {session.system && (
                                <img 
                                    src={session.system === 'PF' ? '/PFVoid.svg' : '/DnDVoid.svg'} 
                                    alt={session.system} 
                                    className="h-4 w-4"
                                />
                            )}
                        </div>
                        {session.gmCharacterData && (
                            <span className="text-sm font-medium px-2 py-0.5 bg-primary/10 text-primary border border-primary/20 rounded-md flex items-center gap-1 whitespace-nowrap">
                                <Shield className="h-3 w-3" /> GM: {session.gmCharacterData.name}
                                {session.gmCharacterData.system && (
                                    <img 
                                        src={session.gmCharacterData.system === 'PF' ? '/PFVoid.svg' : '/DnDVoid.svg'} 
                                        alt={session.gmCharacterData.system} 
                                        className="h-3.5 w-3.5 ml-0.5"
                                    />
                                )}
                            </span>
                        )}
                      </div>
                    </div>
                    <div className="bg-muted px-3 py-1 rounded-full text-sm font-semibold whitespace-nowrap self-start">
                        {session.attendingCharacters.length} / {session.maxPlayers} Players
                    </div>
                  </div>
                  {session.isPrivate && (
                    <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded-md text-sm text-amber-600 dark:text-amber-400 font-medium flex items-start gap-2.5">
                        <LockIcon className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" /> 
                        <div className="space-y-0.5">
                            <span className="font-bold">Private Session (Unlisted)</span>
                            <p className="text-xs text-muted-foreground font-normal">
                                This session is private and not listed in the public session list. Players and characters can only join when added manually by the session&apos;s owner.
                            </p>
                        </div>
                    </div>
                  )}
                  {session.locked && (
                    <div className="mt-4 p-3 bg-amber-100/50 border border-amber-200 rounded-md text-sm text-amber-700 font-medium flex items-center gap-2">
                        <LockIcon className="h-4 w-4 shrink-0" /> 
                        <span>This session has ended. Participating characters have been awarded XP.</span>
                    </div>
                  )}
                </CardHeader>

                {session.isIntro ? (
                    <div className="px-6 pb-6">
                        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-lg overflow-hidden">
                            <div className="bg-emerald-500/10 px-4 py-2 border-b border-emerald-500/20 flex items-center justify-between">
                                <div className="flex items-center gap-2 font-bold text-sm text-emerald-400">
                                    <Sprout className="h-4 w-4 shrink-0" />
                                    <span>Intro Session for New Players</span>
                                </div>
                                <div 
                                    className="flex items-center justify-center rounded-full font-bold h-6 w-6 text-[10px] shrink-0"
                                    style={getLevelBadgeStyle(session.system === 'PF' ? 1 : 3)}
                                >
                                    {session.system === 'PF' ? 1 : 3}
                                </div>
                            </div>
                            <div className="p-4 space-y-2">
                                <h4 className="font-bold text-lg text-foreground">Welcome to the Void!</h4>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    This is a dedicated <strong>Intro Session</strong> designed specifically for new players. You do not need to choose or prepare a quest beforehand—the Game Master will guide you through your first adventure!
                                </p>
                                <div className="flex items-center gap-2 pt-1 text-xs text-emerald-400/90 font-medium">
                                    <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-md">
                                        🌱 Fixed Level: <strong>{session.system === 'PF' ? 'Level 1 (Pathfinder)' : 'Level 3 (D&D 5e)'}</strong>
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : session.quest && (() => {
                    const q = session.quest;
                    const levelPF = q.levelPF ?? q.level;
                    const levelDnD = q.levelDnD ?? q.level;
                    const numLevel = typeof session.level === 'number' ? session.level : undefined;
                    
                    const isDual = levelPF !== undefined && levelDnD !== undefined && levelPF !== levelDnD;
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
                        <div className="px-6 pb-6">
                            <div className="bg-primary/5 border border-primary/20 rounded-lg overflow-hidden">
                                <div className="bg-primary/10 px-4 py-2 border-b border-primary/20 flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                                    <div className="flex items-center gap-2 font-bold text-sm flex-wrap">
                                        <Scroll className="h-4 w-4 text-primary" />
                                        Active Quest
                                        {q.isDungeon && (() => {
                                            const total = (q as any).totalDungeonLevels || 1
                                            const current = (q as any).currentDungeonLevel || 1
                                            const remaining = Math.max(0, total - current + 1)
                                            const showTotal = Boolean((q as any).showTotalDungeonLevels || isOwnerOrAdmin)
                                            return (
                                                <span 
                                                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/40 ml-1 shadow-xs"
                                                    title={showTotal 
                                                        ? `Dungeon Quest: Floor ${current}/${total} (${remaining} session${remaining === 1 ? '' : 's'} remaining)`
                                                        : `Dungeon Quest: Floor ${current}`
                                                    }
                                                >
                                                    <Castle className="h-2.5 w-2.5 text-orange-400" />
                                                    Dungeon{showTotal ? ` (${remaining} left)` : ''}
                                                </span>
                                            )
                                        })()}
                                        {q.characterId && (
                                            <span 
                                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 ml-1 shadow-xs"
                                                title={`Character Quest (Given by ${(q as any).characterName || q.questgiver?.replace(/^Character:\s*/, '') || 'a player character'})`}
                                            >
                                                <User className="h-2.5 w-2.5 text-purple-400" />
                                                Character Quest
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {session.isOwner && (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                disabled={isSyncingQuestRewards}
                                                onClick={handleSyncQuestRewards}
                                                className="h-7 px-2.5 text-xs border-purple-500/40 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 hover:text-purple-200 gap-1.5 cursor-pointer font-medium"
                                            >
                                                {isSyncingQuestRewards ? (
                                                    <Loader2 className="h-3 w-3 animate-spin" />
                                                ) : (
                                                    <Sparkles className="h-3 w-3 text-purple-400" />
                                                )}
                                                <span>Re-sync Quest Reward</span>
                                            </Button>
                                        )}
                                        <div 
                                            className="flex items-center justify-center rounded-full font-bold h-6 w-6 text-[10px]"
                                            style={badgeStyle}
                                        >
                                            {displayLevel}
                                        </div>
                                    </div>
                                </div>
                                <div className="p-3.5 space-y-2.5">
                                    <h4 className="font-bold text-base sm:text-lg leading-snug">
                                        <span className="inline-flex items-center align-middle mr-1.5 gap-0.5 shrink-0">
                                            {levelPF !== undefined && <img src="/PFVoid.svg" alt="PF" className="h-4 w-4 inline-block" />}
                                            {levelDnD !== undefined && <img src="/DnDVoid.svg" alt="DnD" className="h-4 w-4 inline-block" />}
                                        </span>
                                        <span className="align-middle">{q.name}</span>
                                    </h4>
                                    {q.tags && q.tags.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1">
                                            {q.tags.map(tag => (
                                                <span 
                                                    key={tag} 
                                                    className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider shrink-0"
                                                >
                                                    {tag}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    {q.isDungeon && availableEntrances((q as any).dungeonEntrances, (q as any).currentDungeonLevel).length > 0 && (
                                        <div className="p-2 rounded bg-orange-500/5 border border-orange-500/20 space-y-1.5 text-xs">
                                            <div className="flex items-center justify-between text-[11px] font-bold text-orange-300">
                                                <span className="flex items-center gap-1.5">
                                                    <DoorOpen className="h-3.5 w-3.5 text-orange-400" />
                                                    Dungeon Entrances / Checkpoints
                                                </span>
                                                {isOwnerOrAdmin && !session.locked && (
                                                    <span className="text-[10px] text-muted-foreground font-normal">
                                                        Select starting floor
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {([...((q as any).dungeonEntrances ?? [])] as any[]).sort((a, b) => a.startLevel - b.startLevel).map((ent: any, idx: number) => {
                                                    const isSelected = (q as any).currentDungeonLevel === ent.startLevel
                                                    // Entrances onto cleared floors stay visible as a single struck-through line
                                                    if (ent.startLevel < ((q as any).currentDungeonLevel || 1)) {
                                                        return (
                                                            <span key={idx} className="px-2 py-1 text-[11px] text-muted-foreground/60 line-through">
                                                                {ent.name}
                                                            </span>
                                                        )
                                                    }
                                                    return (
                                                        <button
                                                            key={idx}
                                                            type="button"
                                                            disabled={!isOwnerOrAdmin || session.locked}
                                                            onClick={async (e) => {
                                                                e.stopPropagation()
                                                                if (!isOwnerOrAdmin || session.locked) return
                                                                try {
                                                                    await setDungeonLevel({
                                                                        questId: q._id,
                                                                        level: ent.startLevel,
                                                                        levelPF: ent.levelPF,
                                                                        levelDnD: ent.levelDnD,
                                                                    })
                                                                    toast.success(`Dungeon active entrance set to ${ent.name} (Floor ${ent.startLevel})`)
                                                                } catch (err: any) {
                                                                    toast.error(err.message || 'Failed to switch entrance')
                                                                }
                                                            }}
                                                            className={cn(
                                                                "px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1.5 border transition-all",
                                                                isSelected
                                                                    ? "bg-orange-500 text-white border-orange-600 shadow-xs font-bold"
                                                                    : "bg-muted/40 border-orange-500/30 text-orange-200 hover:bg-orange-500/20",
                                                                (!isOwnerOrAdmin || session.locked) && "cursor-default"
                                                            )}
                                                            title={isOwnerOrAdmin && !session.locked ? `Select ${ent.name} (Start at Floor ${ent.startLevel})` : undefined}
                                                        >
                                                            <DoorOpen className="h-3 w-3" />
                                                            <span>{ent.name}</span>
                                                            <span className={cn(
                                                                "px-1 rounded text-[9px] font-bold",
                                                                isSelected ? "bg-white/20 text-white" : "bg-orange-500/20 text-orange-300"
                                                            )}>
                                                                Floor {ent.startLevel}
                                                            </span>
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    )}
                                    {q.characterId && (
                                        <div className="flex items-center gap-2 text-[11px] text-purple-300 bg-purple-500/10 border border-purple-500/20 rounded-md px-2.5 py-1.5 flex-wrap">
                                            <User className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span>Given by Character:</span>
                                                <strong className="text-purple-200">{(q as any).characterName || q.questgiver?.replace(/^Character:\s*/, '') || 'Player Character'}</strong>
                                                {q.characterRank && <CharacterRankIcon rank={q.characterRank} />}
                                            </div>
                                            {q.isSponsored && (
                                                <span className="ml-auto text-[9px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                                    Guild Sponsored
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    {q.description && (
                                        <div className="text-sm text-muted-foreground leading-relaxed [&_>_*:first-child]:mt-0 [&>p]:mt-2 [&>ul]:list-disc [&>ul]:pl-4 [&>ul]:mt-2 [&>ol]:list-decimal [&>ol]:pl-4 [&>ol]:mt-2 [&>blockquote]:border-l-4 [&>blockquote]:pl-4 [&>blockquote]:italic [&>blockquote]:mt-2 [&_a]:text-primary [&_a]:underline">
                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                                {q.description}
                                            </ReactMarkdown>
                                        </div>
                                    )}
                                    <div className="flex flex-wrap gap-4 pt-1">
                                        {q.reward && (
                                            <div className="flex items-start gap-2 text-xs">
                                                <Trophy className="h-3.5 w-3.5 text-yellow-500 shrink-0" />
                                                <span><span className="font-bold text-muted-foreground uppercase mr-1">Reward:</span> {q.reward}</span>
                                            </div>
                                        )}
                                        {!q.characterId && q.questgiver && (
                                            <div className="flex items-start gap-2 text-xs">
                                                <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                                <span><span className="font-bold text-muted-foreground uppercase mr-1">Questgiver:</span> {q.questgiver}</span>
                                            </div>
                                        )}
                                        {isDual && (
                                            <div className="flex items-center gap-1 bg-muted/50 px-2 py-0.5 rounded text-[10px] font-bold border border-border/20">
                                                <img src="/PFVoid.svg" alt="PF" className="h-3 w-3 mr-0.5" />
                                                <span 
                                                    className="inline-flex items-center justify-center rounded-full w-4 h-4 text-[8px]"
                                                    style={getLevelBadgeStyle(levelPF)}
                                                >
                                                    {levelPF}
                                                </span>
                                                <img src="/DnDVoid.svg" alt="DnD" className="h-3 w-3 ml-1.5 mr-0.5" />
                                                <span 
                                                    className="inline-flex items-center justify-center rounded-full w-4 h-4 text-[8px]"
                                                    style={getLevelBadgeStyle(levelDnD)}
                                                >
                                                    {levelDnD}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                <CardContent>
                  <h3 className="text-xl font-semibold mb-4 flex items-center justify-between">
                    <span>Attending Characters</span>
                    <div className="flex items-center gap-2">
                      {canInvite && (
                        <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
                          <DialogTrigger asChild>
                            <Button variant="outline" size="sm" className="gap-1.5 text-xs font-semibold">
                              <UserPlus className="h-3.5 w-3.5" />
                              {session.isPrivate ? "Add Character" : "Invite Character"}
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="sm:max-w-[425px]">
                            <DialogHeader>
                              <DialogTitle className="flex items-center gap-2">
                                <UserPlus className="h-4 w-4 text-primary" />
                                {session.isPrivate ? "Add Character to Session" : "Invite Character"}
                              </DialogTitle>
                              <DialogDescription>
                                {session.isPrivate 
                                  ? "Search and select a character to add them manually to this private session."
                                  : "Select a character to add to this session."}
                              </DialogDescription>
                            </DialogHeader>
                            <div className="grid gap-4 py-4">
                              {session.locked ? (
                                <p className="text-sm text-muted-foreground italic text-center p-4 bg-muted/30 rounded-md">This session has ended.</p>
                              ) : isFull ? (
                                <p className="text-sm text-destructive italic text-center p-4 bg-destructive/5 rounded-md">This session is full, cannot add more players.</p>
                              ) : availableInviteCharacters && availableInviteCharacters.length > 0 ? (
                                <div className="space-y-4">
                                  <div className="space-y-1.5">
                                    <label htmlFor="invite-search" className="text-xs font-medium text-muted-foreground">Search Characters</label>
                                    <input
                                      id="invite-search"
                                      type="text"
                                      placeholder="Filter by name, class, or player..."
                                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                      value={inviteSearchQuery}
                                      onChange={(e) => setInviteSearchQuery(e.target.value)}
                                    />
                                  </div>
                                  <div className="flex flex-col gap-1.5">
                                    <label htmlFor="invite-character-select" className="text-sm font-medium">Select Character</label>
                                    <select
                                      id="invite-character-select"
                                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                      value={selectedInviteCharacterId}
                                      onChange={(e) => setSelectedInviteCharacterId(e.target.value as Id<'characters'>)}
                                    >
                                      <option value="">-- Choose a character ({filteredInviteCharacters.length} available) --</option>
                                      {filteredInviteCharacters.map((char) => {
                                        const rankStr = char.rank && char.rank !== 'none' ? ` [${char.rank.toUpperCase()}]` : '';
                                        const isLevelTooLow = !session.isPrivate && typeof session.level === 'number' && session.level > 0 && char.lvl < session.level - 4;
                                        const isLevelTooHigh = !session.isPrivate && typeof session.level === 'number' && session.level > 0 && char.lvl > session.level + 4;
                                        return (
                                          <option key={char._id} value={char._id} disabled={isLevelTooLow || isLevelTooHigh}>
                                            {char.name} (Lvl {char.lvl} {char.class || 'Unknown'}{rankStr}) - {char.ownerName}{isLevelTooLow ? ' -- level too low' : isLevelTooHigh ? ' -- level too high' : ''}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </div>
                                  <Button 
                                    className="w-full" 
                                    disabled={!selectedInviteCharacterId || isInviting} 
                                    onClick={handleInviteCharacter}
                                  >
                                    {isInviting ? 'Inviting...' : 'Invite Character'}
                                  </Button>
                                </div>
                              ) : availableInviteCharacters === undefined ? (
                                <p className="text-sm text-muted-foreground italic text-center p-4 bg-muted/10 rounded-md">Loading characters...</p>
                              ) : (
                                <p className="text-sm text-muted-foreground italic text-center p-4 bg-muted/10 rounded-md">No eligible characters available to invite.</p>
                              )}
                            </div>
                          </DialogContent>
                        </Dialog>
                      )}
                    </div>
                  </h3>
                  <AttendingCharactersList 
                    sessionId={session._id}
                    characters={session.attendingCharacters || []}
                    userCharacterIds={userCharacterIds}
                    sessionLocked={session.locked}
                    sessionPlanning={session.planning}
                    isSessionOwner={isOwnerOrAdmin}
                    isGM={session.isOwner}
                    onLeave={handleLeave}
                    userMetadata={userMetadata}
                    leavingCharacterId={leavingCharacterId}
                    relationships={characterRelationships}
                    hasUserSignedUp={hasUserCharacterInSession}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-xl font-semibold">Interested Players</CardTitle>
                  <SessionPlayersDialog
                    attendingCharacters={session.attendingCharacters || []}
                    interestedPlayers={currentInterestedPlayers}
                    userMetadata={userMetadata}
                    system={session.system}
                  />
                </CardHeader>
                <CardContent>
                  <InterestedPlayersList 
                    interestedPlayers={currentInterestedPlayers} 
                    userMetadata={userMetadata}
                  />
                </CardContent>
              </Card>

              <ReputationSystem 
                worldId={session.world} 
                worldName={session.worldName} 
                charactersInSession={session.characters}
              />

              {/* MOBILE ONLY content */}
              <div className="lg:hidden space-y-8">
                {rightColumnContent}
              </div>

              <div className="text-center mt-12 mb-8 text-sm text-muted-foreground">
                Thank you for playing with us!<br/>
                We encourage tipping your <b className="text-primary">Voidmaster</b> for their hard work.
              </div>
        </main>

        {/* Right Column: Sits to the right of the centered pillar */}
        <aside className="hidden lg:block w-80 flex-none z-30 lg:col-start-2 2xl:col-start-3">
          <div className="sticky top-8 pb-8">
            {rightColumnContent}
          </div>
        </aside>

        {/* Right Section Spacer */}
        <div className="hidden 2xl:block"></div>
      </div>

      <AlertDialog open={isJoinSuccessDialogOpen} onOpenChange={setIsJoinSuccessDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Successfully Joined!</AlertDialogTitle>
            <AlertDialogDescription>
              You have successfully joined the session for <strong>{session.worldName}</strong>. 
              Would you like to add this session to your Google Calendar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Maybe Later</AlertDialogCancel>
            {calendarLink && (
              <AlertDialogAction asChild>
                <a href={calendarLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Add to Calendar
                </a>
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Voidmaster contribution popup when session is locked */}
      <VoidObjectiveContributeModal
        isOpen={isObjectiveContributeOpen}
        onClose={() => setIsObjectiveContributeOpen(false)}
        sessionId={session._id}
        initialAmount={session.pendingVoidContribution ?? session.voidContribution}
      />
    </div>
  )
}
