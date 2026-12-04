'use client'

import { UserMetadata } from "@/app/stats/actions"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { UserCharacterPreview } from '@/components/sessions/UserCharacterPreviewTooltip'

interface InterestedPlayersListProps {
  interestedPlayers: { userId: string; username: string }[]
  userMetadata?: Record<string, UserMetadata>
}

export default function InterestedPlayersList({ interestedPlayers, userMetadata }: InterestedPlayersListProps) {
  if (!interestedPlayers || interestedPlayers.length === 0) {
    return <p className="text-muted-foreground italic">No players have expressed interest yet.</p>
  }

  return (
    <TooltipProvider delayDuration={100}>
      <ul className="grid grid-cols-1 gap-3">
        {interestedPlayers.map((player) => (
          <Tooltip key={player.userId} disableHoverableContent>
            <TooltipTrigger asChild>
              <li className="flex items-center justify-between p-4 rounded-lg border bg-muted/20 cursor-help hover:bg-muted/30 transition-colors">
                <div className="font-bold">{userMetadata?.[player.userId]?.name || player.username}</div>
              </li>
            </TooltipTrigger>
            <TooltipContent side="top" align="center" sideOffset={6} collisionPadding={16} className="p-0 border border-border bg-card text-card-foreground shadow-xl z-50">
              <UserCharacterPreview userId={player.userId} />
            </TooltipContent>
          </Tooltip>
        ))}
      </ul>
    </TooltipProvider>
  )
}
