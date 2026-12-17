'use client'

import { useState } from 'react'
import { Coins, BookOpen } from 'lucide-react'
import {
  PROFICIENCIES,
  LEARN_SPELL_TABLE,
  RARITY_DC_BONUS,
  earnIncome,
  formatCopper,
  type Proficiency,
  type SpellRarity,
} from '@/convex/downtimeHelpers'
import { HelpHint } from '@/components/ui/help-hint'
import { cn } from '@/lib/utils'

type HelperKind = 'income' | 'spell'

const selectClass = 'h-8 rounded-md border border-border/60 bg-background px-2 text-xs'

/** Quick lookup tables for the downtime activities that need numbers; other activities just spend 1. */
export default function DowntimeHelpers({ characterLevel }: { characterLevel: number }) {
  const [open, setOpen] = useState<HelperKind | null>(null)
  const [taskLevel, setTaskLevel] = useState(characterLevel)
  const [proficiency, setProficiency] = useState<Proficiency>('trained')
  const [spellLevel, setSpellLevel] = useState(1)

  const toggle = (kind: HelperKind) => setOpen((cur) => (cur === kind ? null : kind))
  const tab = (kind: HelperKind, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => toggle(kind)}
      className={cn(
        'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors',
        open === kind
          ? 'bg-purple-600/30 border-purple-400 text-purple-200'
          : 'border-border/60 text-muted-foreground hover:text-foreground'
      )}
    >
      {icon}
      {label}
    </button>
  )

  const income = earnIncome(taskLevel, proficiency)
  const spell = LEARN_SPELL_TABLE.find((r) => r.level === spellLevel) ?? LEARN_SPELL_TABLE[0]

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        {tab('income', 'Earn Income', <Coins className="h-3.5 w-3.5" />)}
        {tab('spell', 'Learn a Spell', <BookOpen className="h-3.5 w-3.5" />)}
      </div>

      {open === 'income' && (
        <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-3 text-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-1.5">
              Task level
              <select
                className={selectClass}
                value={taskLevel}
                onChange={(e) => setTaskLevel(Number(e.target.value))}
              >
                {Array.from({ length: 21 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}
                    {i === characterLevel ? ' (character level)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              Proficiency
              <select
                className={selectClass}
                value={proficiency}
                onChange={(e) => setProficiency(e.target.value as Proficiency)}
              >
                {PROFICIENCIES.map((p) => (
                  <option key={p} value={p}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-muted-foreground">
              DC <b className="text-foreground font-mono">{income.dc}</b>
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              ['Critical success', formatCopper(income.criticalSuccess), 'text-emerald-400'],
              ['Success', formatCopper(income.success), 'text-foreground'],
              ['Failure', formatCopper(income.failure), 'text-amber-400'],
              ['Critical failure', 'Nothing, fired', 'text-rose-400'],
            ].map(([label, value, color]) => (
              <div key={label} className="rounded-md bg-card/60 border border-border/50 py-2 px-1">
                <div className={cn('font-mono font-bold', color)}>{value}</div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {open === 'spell' && (
        <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-3 text-xs">
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-1.5">
              Spell level
              <select
                className={selectClass}
                value={spellLevel}
                onChange={(e) => setSpellLevel(Number(e.target.value))}
              >
                {LEARN_SPELL_TABLE.map((r) => (
                  <option key={r.level} value={r.level}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <HelpHint>
              Success pays the full price, critical success half. Failure costs nothing, critical failure half.
              Uncommon is +2 DC and rare +5 DC; the Voidmaster can adjust.
            </HelpHint>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(['common', 'uncommon', 'rare'] as SpellRarity[]).map((rarity) => (
              <div key={rarity} className="rounded-md bg-card/60 border border-border/50 py-2 px-1">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{rarity}</div>
                <div className="font-mono font-bold">{spell.priceGP.toLocaleString('en-US')} gp</div>
                <div className="text-muted-foreground">
                  DC <b className="text-foreground font-mono">{spell.dc + RARITY_DC_BONUS[rarity]}</b>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
