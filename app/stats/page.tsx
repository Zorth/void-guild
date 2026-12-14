'use client'

import { useQuery, useMutation } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ChevronLeft, Crown, Shield, Swords, Book, Skull } from 'lucide-react'
import { useState, useMemo, useEffect } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@clerk/nextjs'
import { cn, formatDisplayName, getCharacterWikiUrl } from '@/lib/utils'
import { Id } from '@/convex/_generated/dataModel'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import CharacterDetailsDialog from '@/components/characters/CharacterDetailsDialog'

export default function StatsPage() {
    const { userId } = useAuth();
    const characters = useQuery(api.characters.listAllCharactersPublic);
    const leaderboardStats = useQuery(api.users.getLeaderboardStats);
    const recordLeaderboardVisit = useMutation(api.users.recordLeaderboardVisit);
    const recordWikiVisit = useMutation(api.users.recordWikiVisit);
    const syncAndGetAchievements = useMutation(api.achievements.syncAndGetAchievements);
    const [characterDetailsId, setCharacterDetailsId] = useState<Id<'characters'> | null>(null);

    useEffect(() => {
      if (userId) {
        const visitKey = 'void_leaderboard_visited'
        if (typeof window !== 'undefined' && sessionStorage.getItem(visitKey)) {
          return
        }
        recordLeaderboardVisit()
          .then(() => {
            if (typeof window !== 'undefined') sessionStorage.setItem(visitKey, '1')
          })
          .catch(() => {});
      }
    }, [userId, recordLeaderboardVisit]);

    const sortedCharacters = useMemo(() => {
      if (!characters) return [];
      return characters
        .map((c) => ({ ...c, xpGained: ((c.lvl - (c.system === 'DnD' ? 3 : 1)) * 1000) + c.xp }))
        .filter((c) => c.xpGained > 0)
        .sort((a, b) => b.xpGained - a.xpGained);
    }, [characters]);

    const gmStats = leaderboardStats?.gmLeaderboard;
    const playerStats = leaderboardStats?.playerLeaderboard;
  

  return (
    <div className="container mx-auto py-8 px-4 pt-[calc(2rem+env(safe-area-inset-top))]">
      <div className="flex items-center mb-8">
        <Button variant="ghost" size="sm" className="sm:px-3 sm:w-auto w-9 px-0" asChild>
          <Link href="/">
            <ChevronLeft className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Back to Home</span>
          </Link>
        </Button>
        <h1 className="text-4xl font-bold flex-grow text-center pr-20">Server Statistics</h1>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Character Leaderboard */}
        <Card className="animate-in fade-in slide-in-from-bottom-full duration-700 fill-mode-both">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="flex items-center gap-2 cursor-help">
                    <Swords /> Character Leaderboard
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  Ordered by total XP gained, not level. Unplayed characters are hidden.
                </TooltipContent>
              </Tooltip>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {sortedCharacters.length > 0 ? (
              <ul className="space-y-2">
                {sortedCharacters.map((char, index) => {
                  const isUser = char.userId === userId;
                  return (
                    <li 
                      key={char._id} 
                      className={cn(
                        "flex flex-col sm:flex-row sm:items-center justify-between py-1 border-b border-border/50 last:border-0 gap-1 sm:gap-4 px-2 -mx-2 transition-colors",
                        isUser && "bg-purple-50/50 dark:bg-purple-900/10 rounded-md"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="text-muted-foreground tabular-nums shrink-0">{index + 1}.</span>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => setCharacterDetailsId(char._id)}
                              className={cn("font-medium truncate text-left hover:underline cursor-pointer focus:outline-none", isUser && "text-purple-700 dark:text-purple-300")}
                              title={`View ${char.name}'s Profile`}
                            >
                              {char.name}
                            </button>
                            {isUser && (
                              <span className="text-[8px] bg-purple-200 dark:bg-purple-900 text-purple-700 dark:text-purple-300 px-1 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0">You</span>
                            )}
                            {char.isDead && (
                              <span className="text-[9px] bg-rose-500/20 text-rose-400 border border-rose-500/30 px-1.5 py-0.2 rounded-full uppercase tracking-wider font-bold shrink-0 flex items-center gap-0.5" title="Fallen in battle">
                                <Skull className="h-2.5 w-2.5" /> Deceased
                              </span>
                            )}
                            <a 
                                href={getCharacterWikiUrl(char.name)} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="text-muted-foreground hover:text-purple-500 shrink-0"
                                onClick={() => {
                                  recordWikiVisit().then(() => syncAndGetAchievements()).catch(console.error);
                                }}
                            >
                                <Book size={14} />
                            </a>
                          </div>
                          {char.title && (
                            <span className="text-xs text-muted-foreground/80 truncate italic leading-tight">
                              {char.title}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className={cn("font-bold text-sm sm:text-base shrink-0 sm:ml-auto whitespace-nowrap", isUser && "text-purple-600 dark:text-purple-400")}>Lvl {char.lvl} <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-normal">{char.xpGained.toLocaleString()} XP</span></span>
                    </li>
                  );
                })}
              </ul>
            ) : characters === undefined ? (
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : <p className="text-muted-foreground italic text-center py-4">No characters found.</p>}
          </CardContent>
        </Card>

        {/* Game Master Leaderboard */}
        <Card className="animate-in fade-in slide-in-from-bottom-full duration-700 delay-150 fill-mode-both">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Crown className="text-amber-500" /> Game Masters
            </CardTitle>
          </CardHeader>
          <CardContent>
             {gmStats ? (
                <ul className="space-y-2">
                    {gmStats.map((stat, index) => {
                        const isUser = stat.userId === userId;
                        return (
                          <li 
                            key={stat.userId} 
                            className={cn(
                              "flex flex-col sm:flex-row sm:items-center justify-between py-1 border-b border-border/50 last:border-0 gap-1 sm:gap-4 px-2 -mx-2 transition-colors",
                              isUser && "bg-purple-50/50 dark:bg-purple-900/10 rounded-md"
                            )}
                          >
                              <span className="flex items-center gap-2 min-w-0">
                                  <span className="text-muted-foreground tabular-nums shrink-0">{index + 1}.</span>
                                  <span className={cn("font-medium truncate", isUser && "text-purple-700 dark:text-purple-300")} title={formatDisplayName(stat.displayName)}>
                                    {formatDisplayName(stat.displayName)}
                                  </span>
                                  {isUser && (
                                    <span className="text-[8px] bg-purple-200 dark:bg-purple-900 text-purple-700 dark:text-purple-300 px-1 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0">You</span>
                                  )}
                              </span>
                              <span className={cn("font-bold text-sm sm:text-base shrink-0 sm:ml-auto text-muted-foreground", isUser && "text-purple-600 dark:text-purple-400")}>
                                  {stat.count} <span className="text-[10px] uppercase tracking-wider">Sessions</span>
                              </span>
                          </li>
                        );
                    })}
                </ul>
             ) : (
                <div className="space-y-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
             )}
          </CardContent>
        </Card>

        {/* Player Leaderboard */}
        <Card className="animate-in fade-in slide-in-from-bottom-full duration-700 delay-300 fill-mode-both">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="text-blue-500" /> Top Players
            </CardTitle>
          </CardHeader>
          <CardContent>
            {playerStats ? (
                <ul className="space-y-2">
                    {playerStats.map((stat, index) => {
                        const isUser = stat.userId === userId;
                        return (
                          <li 
                            key={stat.userId} 
                            className={cn(
                              "flex flex-col sm:flex-row sm:items-center justify-between py-1 border-b border-border/50 last:border-0 gap-1 sm:gap-4 px-2 -mx-2 transition-colors",
                              isUser && "bg-purple-50/50 dark:bg-purple-900/10 rounded-md"
                            )}
                          >
                              <span className="flex items-center gap-2 min-w-0">
                                  <span className="text-muted-foreground tabular-nums shrink-0">{index + 1}.</span>
                                  <span className={cn("font-medium truncate", isUser && "text-purple-700 dark:text-purple-300")} title={formatDisplayName(stat.displayName)}>
                                    {formatDisplayName(stat.displayName)}
                                  </span>
                                  {isUser && (
                                    <span className="text-[8px] bg-purple-200 dark:bg-purple-900 text-purple-700 dark:text-purple-300 px-1 py-0.5 rounded-full uppercase tracking-wider font-bold shrink-0">You</span>
                                  )}
                              </span>
                              <span className={cn("font-bold text-sm sm:text-base shrink-0 sm:ml-auto text-muted-foreground", isUser && "text-purple-600 dark:text-purple-400")}>
                                  {stat.count} <span className="text-[10px] uppercase tracking-wider">Sessions</span>
                              </span>
                          </li>
                        );
                    })}
                </ul>
            ) : (
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <CharacterDetailsDialog
        characterId={characterDetailsId}
        isOpen={Boolean(characterDetailsId)}
        onClose={() => setCharacterDetailsId(null)}
        readOnly={true}
      />
    </div>
  )
}
