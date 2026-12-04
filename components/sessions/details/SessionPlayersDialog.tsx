'use client'

import { useMemo } from 'react'
import { useQuery } from 'convex/react'
import { Users } from 'lucide-react'
import { api } from '@/convex/_generated/api'
import type { Doc, Id } from '@/convex/_generated/dataModel'
import { UserMetadata } from '@/app/stats/actions'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { getLevelBadgeStyle, CharacterRankIcon } from '@/lib/utils'

interface SessionPlayersDialogProps {
  attendingCharacters: Doc<'characters'>[]
  interestedPlayers: { userId: string; username: string }[]
  userMetadata?: Record<string, UserMetadata>
  system: 'PF' | 'DnD'
}

interface PlayerRow {
  userId: string
  name: string
}

function PlayersTable({
  title,
  players,
  charactersByUser,
  attendingIds,
  loading,
}: {
  title: string
  players: PlayerRow[]
  charactersByUser: Map<string, Doc<'characters'>[]>
  attendingIds: Set<Id<'characters'>>
  loading: boolean
}) {
  if (players.length === 0) return null

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title} ({players.length})
      </h3>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Player</th>
              <th className="px-3 py-2 font-medium">Character</th>
              <th className="px-3 py-2 font-medium">Class</th>
              <th className="px-3 py-2 font-medium text-right">Level</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player) => {
              const chars = charactersByUser.get(player.userId) ?? []
              if (chars.length === 0) {
                return (
                  <tr key={player.userId} className="border-t">
                    <td className="px-3 py-2 font-bold align-top">{player.name}</td>
                    <td colSpan={3} className="px-3 py-2 italic text-muted-foreground">
                      {loading ? <Skeleton className="h-4 w-32" /> : 'No eligible characters.'}
                    </td>
                  </tr>
                )
              }
              return chars.map((char, idx) => (
                <tr key={char._id} className={idx === 0 ? 'border-t' : ''}>
                  <td className="px-3 py-2 font-bold align-top">{idx === 0 ? player.name : ''}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-2">
                      <CharacterRankIcon rank={char.rank} className="w-4 h-4" />
                      <span className="font-medium">{char.name}</span>
                      {attendingIds.has(char._id) && (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          Signed up
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{char.class || '—'}</td>
                  <td className="px-3 py-2 text-right">
                    <span
                      className="inline-flex justify-center w-14 rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap"
                      style={getLevelBadgeStyle(char.lvl)}
                    >
                      Lvl {char.lvl}
                    </span>
                  </td>
                </tr>
              ))
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default function SessionPlayersDialog({ attendingCharacters, interestedPlayers, userMetadata, system }: SessionPlayersDialogProps) {
  const nameOf = (userId: string, fallback: string) => userMetadata?.[userId]?.name || fallback

  const { signedUpPlayers, interestedOnly } = useMemo(() => {
    const signed = new Map<string, PlayerRow>()
    attendingCharacters.forEach((c) => {
      if (!signed.has(c.userId)) signed.set(c.userId, { userId: c.userId, name: nameOf(c.userId, 'Unknown player') })
    })
    const interested = interestedPlayers
      .filter((p) => !signed.has(p.userId))
      .map((p) => ({ userId: p.userId, name: nameOf(p.userId, p.username) }))
    return { signedUpPlayers: Array.from(signed.values()), interestedOnly: interested }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attendingCharacters, interestedPlayers, userMetadata])

  const userIds = useMemo(
    () => [...signedUpPlayers, ...interestedOnly].map((p) => p.userId),
    [signedUpPlayers, interestedOnly]
  )
  const characters = useQuery(api.characters.listCharactersByUserIds, userIds.length > 0 ? { userIds } : 'skip')

  const charactersByUser = useMemo(() => {
    const map = new Map<string, Doc<'characters'>[]>()
    ;(characters ?? [])
      .filter((c) => !c.isDead && c.system === system)
      .sort((a, b) => b.lvl * 1000 + b.xp - (a.lvl * 1000 + a.xp))
      .forEach((c) => map.set(c.userId, [...(map.get(c.userId) ?? []), c]))
    return map
  }, [characters, system])

  const attendingIds = useMemo(() => new Set(attendingCharacters.map((c) => c._id)), [attendingCharacters])
  const total = signedUpPlayers.length + interestedOnly.length

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" title="View all players and their characters" aria-label="View all players and their characters">
          <Users className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Players &amp; Characters</DialogTitle>
          <DialogDescription>
            Living {system === 'PF' ? 'Pathfinder' : 'D&D'} characters of everyone signed up or interested, to help plan parties.
          </DialogDescription>
        </DialogHeader>
        {total === 0 ? (
          <p className="text-muted-foreground italic">No players yet.</p>
        ) : (
          <div className="space-y-6">
            <PlayersTable title="Signed up" players={signedUpPlayers} charactersByUser={charactersByUser} attendingIds={attendingIds} loading={characters === undefined} />
            <PlayersTable title="Interested" players={interestedOnly} charactersByUser={charactersByUser} attendingIds={attendingIds} loading={characters === undefined} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
