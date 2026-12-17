'use client'

import { Scale } from 'lucide-react'
import { questRewardComparison } from '@/convex/treasureGuide'
import { HelpHint } from '@/components/ui/help-hint'
import { cn } from '@/lib/utils'

interface QuestRewardGuideProps {
  levelPF: number | null
  rewardType: 'party' | 'per_person'
  moneyGP: number
}

const fmt = (n: number) => `${Math.round(n * 100) / 100} gp`

/** Shows quest creators what a regular session of the quest's level yields, to price the gold reward against. */
export default function QuestRewardGuide({ levelPF, rewardType, moneyGP }: QuestRewardGuideProps) {
  if (levelPF === null || levelPF < 1) {
    return <p className="text-[11px] text-muted-foreground">Set a Pathfinder level to compare the reward with a regular mission.</p>
  }

  const c = questRewardComparison(levelPF, rewardType, moneyGP)
  const hasMoney = moneyGP > 0
  const pct = Math.round(c.ratio * 100)
  const tone = c.ratio > 1.1 ? 'text-emerald-400' : c.ratio < 0.9 ? 'text-amber-400' : 'text-foreground'

  return (
    <div className="rounded-md border border-border/40 bg-card/40 px-3 py-2 space-y-1.5 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Scale className="h-3.5 w-3.5 text-purple-400" />
          Regular level {c.level} mission
          <HelpHint>
            What a normal session of this level yields in loot (Pathfinder 2e treasure guideline), with items counted at
            full price. A flat amount per session, or the per-person amount when a patron pays each adventurer. Pricing
            above this makes your quest more attractive than a regular mission; below makes it less. Only the gold
            amount is compared, not the other reward. Gold is also worth more than the items regular missions pay in,
            since items sell for half price.
          </HelpHint>
        </span>
      </div>
      <div className="font-mono">
        <b>{fmt(c.sessionTotal)}</b> <span className="text-muted-foreground">per session</span>
        <span className="text-muted-foreground"> · </span>
        <b>{fmt(c.perPerson)}</b> <span className="text-muted-foreground">per person</span>
      </div>
      {hasMoney && (
        <>
          <div className="h-1.5 rounded-full bg-muted/50 overflow-hidden">
            <div
              className={cn('h-full rounded-full', c.ratio > 1.1 ? 'bg-emerald-500' : c.ratio < 0.9 ? 'bg-amber-500' : 'bg-primary')}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
          <p className={tone}>
            Your {fmt(moneyGP)} {rewardType === 'per_person' ? 'per person' : 'party total'} is {pct}% of a regular
            mission ({fmt(c.benchmark)}).
            {c.ratio > 1.1 ? ' Players will likely favour it.' : c.ratio < 0.9 ? ' Players may pass it over.' : ''}
          </p>
        </>
      )}
    </div>
  )
}
