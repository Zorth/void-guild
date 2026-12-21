'use client'

import { useState } from 'react'
import { UserButton } from '@clerk/nextjs'
import { useQuery } from 'convex/react'
import { Trophy, Key, Bell, CalendarDays, Gauge } from 'lucide-react'
import { api } from '@/convex/_generated/api'
import { UsageStatsDialog } from '@/components/UsageStatsDialog'
import { CalendarFeedDialog } from '@/components/CalendarFeedDialog'
import { DragonHeadIcon } from '@/components/characters/MembershipBadge'
import AchievementsModal from '@/components/AchievementsModal'
import { ApiKeyDialog } from '@/components/ApiKeyDialog'
import { NotificationsDialog } from '@/components/NotificationsDialog'
import { usageNeedsAttention } from '@/components/UsageForecast'
import { useUsageForecast } from '@/lib/useUsageForecast'

export default function CustomUserButton() {
  const [isAchievementsOpen, setIsAchievementsOpen] = useState(false)
  const [isApiDialogOpen, setIsApiDialogOpen] = useState(false)
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false)
  const [isCalendarOpen, setIsCalendarOpen] = useState(false)
  const [isUsageOpen, setIsUsageOpen] = useState(false)
  const isAdmin = useQuery(api.sessions.isAdminQuery)
  const forecast = useUsageForecast(isAdmin === true)
  const usageAlert = usageNeedsAttention(forecast?.metrics)

  return (
    <>
      <UserButton
        appearance={{
          elements: {
            footer: 'hidden',
          },
        }}
      >
        <UserButton.MenuItems>
          <UserButton.Action
            label="Buy Membership"
            labelIcon={<DragonHeadIcon className="h-4 w-4 text-amber-400" />}
            onClick={() => window.open('https://tarragon.be', '_blank', 'noopener,noreferrer')}
          />
          <UserButton.Action
            label="Notifications"
            labelIcon={<Bell className="h-4 w-4 text-purple-400" />}
            onClick={() => setIsNotificationsOpen(true)}
          />
          <UserButton.Action
            label="Calendar Feed"
            labelIcon={<CalendarDays className="h-4 w-4 text-purple-400" />}
            onClick={() => setIsCalendarOpen(true)}
          />
          <UserButton.Action
            label="Achievements"
            labelIcon={<Trophy className="h-4 w-4 text-amber-500" />}
            onClick={() => setIsAchievementsOpen(true)}
          />
          <UserButton.Action
            label="API Access Key"
            labelIcon={<Key className="h-4 w-4 text-amber-400" />}
            onClick={() => setIsApiDialogOpen(true)}
          />
          {isAdmin ? (
            <UserButton.Action
              label={usageAlert ? 'Usage Stats (limit warning)' : 'Usage Stats'}
              labelIcon={<Gauge className={`h-4 w-4 ${usageAlert ? 'text-amber-400' : 'text-emerald-400'}`} />}
              onClick={() => setIsUsageOpen(true)}
            />
          ) : null}
        </UserButton.MenuItems>
      </UserButton>

      <NotificationsDialog
        open={isNotificationsOpen}
        onOpenChange={setIsNotificationsOpen}
      />

      <CalendarFeedDialog
        open={isCalendarOpen}
        onOpenChange={setIsCalendarOpen}
      />

      <AchievementsModal
        open={isAchievementsOpen}
        onOpenChange={setIsAchievementsOpen}
      />

      <ApiKeyDialog
        open={isApiDialogOpen}
        onOpenChange={setIsApiDialogOpen}
      />

      {isAdmin ? <UsageStatsDialog open={isUsageOpen} onOpenChange={setIsUsageOpen} /> : null}
    </>
  )
}
