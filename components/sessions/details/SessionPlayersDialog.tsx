'use client'

import { useMemo, useState } from 'react'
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

function PlayersGrid({
  signedUpPlayers,
  interestedOnly,
  charactersByUser,
  attendingIds,
  loading,
}: {
  signedUpPlayers: PlayerRow[]
  interestedOnly: PlayerRow[]
  charactersByUser: Map<string, Doc<'characters'>[]>
  attendingIds: Set<Id<'characters'>>
  loading: boolean
}) {
  const players = [...signedUpPlayers, ...interestedOnly]
  const firstInterestedIdx = signedUpPlayers.length

  const levels = useMemo(() => {
    const set = new Set<number>()
    charactersByUser.forEach((chars) => chars.forEach((c) => set.add(c.lvl)))
    return Array.from(set).sort((a, b) => b - a)
  }, [charactersByUser])

  const groupBorder = (idx: number) => (idx === firstInterestedIdx && idx > 0 ? 'border-l-2 border-l-border' : 'border-l')

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm border-collapse">
        <thead className="bg-muted/30 text-xs">
          <tr>
            <th rowSpan={2} className="px-3 py-2 text-left font-medium text-muted-foreground align-bottom">
              Level <span className="font-normal">(players)</span>
            </th>
            {signedUpPlayers.length > 0 && (
              <th colSpan={signedUpPlayers.length} className="border-l px-3 py-1.5 text-center font-semibold uppercase tracking-wide text-muted-foreground">
                Signed up ({signedUpPlayers.length})
              </th>
            )}
            {interestedOnly.length > 0 && (
              <th colSpan={interestedOnly.length} className={`px-3 py-1.5 text-center font-semibold uppercase tracking-wide text-muted-foreground ${signedUpPlayers.length > 0 ? 'border-l-2 border-l-border' : 'border-l'}`}>
                Interested ({interestedOnly.length})
              </th>
            )}
          </tr>
          <tr className="border-t">
            {players.map((player, idx) => (
              <th key={player.userId} className={`px-3 py-2 text-left font-bold ${groupBorder(idx)}`}>
                {player.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {levels.length === 0 && (
            <tr className="border-t">
              <td colSpan={players.length + 1} className="px-3 py-3 italic text-muted-foreground">
                {loading ? <Skeleton className="h-4 w-40" /> : 'No eligible characters.'}
              </td>
            </tr>
          )}
          {levels.map((lvl) => {
            const playerCount = players.filter((p) => charactersByUser.get(p.userId)?.some((c) => c.lvl === lvl)).length
            return (
              <tr key={lvl} className="border-t">
                <td className="px-3 py-2 align-top whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="inline-flex justify-center w-14 rounded-full px-2 py-0.5 text-xs font-bold"
                      style={getLevelBadgeStyle(lvl)}
                    >
                      Lvl {lvl}
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">{playerCount}</span>
                  </span>
                </td>
                {players.map((player, idx) => {
                  const chars = (charactersByUser.get(player.userId) ?? []).filter((c) => c.lvl === lvl)
                  return (
                    <td key={player.userId} className={`px-3 py-2 align-top ${groupBorder(idx)}`}>
                      <ul className="space-y-1">
                        {chars.map((char) => (
                          <li key={char._id} className="leading-tight">
                            <span className="inline-flex items-center gap-1.5">
                              <CharacterRankIcon rank={char.rank} className="w-3.5 h-3.5" />
                              <span className={attendingIds.has(char._id) ? 'font-semibold text-primary' : 'font-medium'}>{char.name}</span>
                            </span>
                            <div className="text-xs text-muted-foreground">{char.class || '—'}</div>
                          </li>
                        ))}
                      </ul>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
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
  const [open, setOpen] = useState(false)
  // Only subscribe while the dialog is open so closed dialogs cost no reads.
  const characters = useQuery(api.characters.listCharactersByUserIds, open && userIds.length > 0 ? { userIds } : 'skip')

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
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" title="View all players and their characters" aria-label="View all players and their characters">
          <Users className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Players &amp; Characters</DialogTitle>
          <DialogDescription>
            Living {system === 'PF' ? 'Pathfinder' : 'D&D'} characters of everyone signed up or interested, to help plan parties.
          </DialogDescription>
        </DialogHeader>
        {total === 0 ? (
          <p className="text-muted-foreground italic">No players yet.</p>
        ) : (
          <div className="space-y-2">
            <PlayersGrid signedUpPlayers={signedUpPlayers} interestedOnly={interestedOnly} charactersByUser={charactersByUser} attendingIds={attendingIds} loading={characters === undefined} />
            <p className="text-xs text-muted-foreground">
              The number next to each level is how many players have a character at that level. <span className="font-semibold text-primary">Highlighted</span> characters are already signed up.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
