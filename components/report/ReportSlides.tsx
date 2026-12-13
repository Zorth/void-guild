'use client'

import type { FunctionReturnType } from 'convex/server'
import type { api } from '@/convex/_generated/api'
import { CountUp, Eyebrow, GoldRule, ParchmentCard, Reveal, SystemsChart, displayFont } from './ReportParts'

export type ReportData = NonNullable<FunctionReturnType<typeof api.guildReport.getGuildReport>>

export const ARCHETYPES: Record<string, { title: string; blurb: string }> = {
  roleplay: { title: 'Roleplayer', blurb: 'You bring the table to life with voices, flair and unforgettable moments.' },
  tactics: { title: 'Tactician', blurb: 'Every battle bends to your plans, and your party is better for it.' },
  clutch: { title: 'Saviour', blurb: 'When all seemed lost, you pulled the party back from the brink.' },
  gm: { title: "Voidmaster's Pet", blurb: 'The Voidmaster sees you. Favourites are a dangerous thing to be.' },
  heroic: { title: 'Hero', blurb: 'Brave, selfless and always first through the door.' },
}

/** Titles for ties between commend types; keys are in server priority order (roleplay, tactics, clutch, gm, heroic). */
const COMBO_ARCHETYPES: Record<string, { title: string; blurb: string }> = {
  'roleplay+tactics': { title: 'The Schemer', blurb: 'Silver-tongued and three moves ahead, you win scenes and battles alike.' },
  'roleplay+clutch': { title: 'The Curtain Caller', blurb: 'Perfect timing, dramatic monologue, party saved. Applause.' },
  'roleplay+gm': { title: 'The Court Jester', blurb: 'The Voidmaster adores your performances, and the table does too.' },
  'roleplay+heroic': { title: 'The Living Legend', blurb: 'Your deeds are already being turned into songs.' },
  'tactics+clutch': { title: 'The Ace in the Hole', blurb: 'A plan for everything, and a miracle for when the plan fails.' },
  'tactics+gm': { title: "The Voidmaster's Right Hand", blurb: 'Clever enough to impress the one who built the dungeon.' },
  'tactics+heroic': { title: 'The Warlord', blurb: 'You lead from the front, with a map in hand.' },
  'clutch+gm': { title: "Fortune's Favourite", blurb: 'The dice, and the Voidmaster, keep bending your way.' },
  'clutch+heroic': { title: 'The Last Bastion', blurb: 'When everyone else has fallen, you are still standing.' },
  'gm+heroic': { title: 'The Chosen One', blurb: 'The prophecy named you, and the Voidmaster agrees.' },
  'roleplay+tactics+clutch': { title: 'The Fate Weaver', blurb: 'Words, plans and perfect timing bend the story to your will.' },
  'roleplay+tactics+gm': { title: 'The Shadow Advisor', blurb: 'Whispering in the right ears and steering the whole campaign.' },
  'roleplay+tactics+heroic': { title: 'The Grand Marshal', blurb: 'You inspire the party with speeches, then win the war.' },
  'roleplay+clutch+gm': { title: 'Darling of the Void', blurb: 'Every scene you touch becomes a highlight.' },
  'roleplay+clutch+heroic': { title: 'The Songbound Champion', blurb: 'A hero whose last-second rescues deserve a ballad.' },
  'roleplay+gm+heroic': { title: 'The Prophesied One', blurb: 'The story itself seems to be written around you.' },
  'tactics+clutch+gm': { title: "The Void's Gambit", blurb: 'Calculated risks that somehow always pay off.' },
  'tactics+clutch+heroic': { title: 'The Unbreakable Vanguard', blurb: 'Plan, pivot, protect. Nothing gets past you.' },
  'tactics+gm+heroic': { title: 'The Crowned Champion', blurb: 'A strategist-hero the Voidmaster would hire in a heartbeat.' },
  'clutch+gm+heroic': { title: 'The Miracle Worker', blurb: 'Impossible odds are just a warm-up for you.' },
}
const MANY_ARCHETYPE = { title: 'The Paragon', blurb: 'Four different kinds of greatness. The guild has never seen the like.' }
const ALL_ARCHETYPE = { title: 'The Void Incarnate', blurb: 'Every kind of commendation, in equal measure. You are the Void.' }

/** One archetype for the top commend type, or a combined title when several types tie. */
export function resolveArchetype(keys: string[]) {
  if (keys.length === 1) return ARCHETYPES[keys[0]]
  if (keys.length >= 5) return ALL_ARCHETYPE
  if (keys.length === 4) return MANY_ARCHETYPE
  return COMBO_ARCHETYPES[keys.join('+')] ?? { title: keys.map((k) => ARCHETYPES[k].title).join(' & '), blurb: '' }
}

const heading = `${displayFont} text-3xl font-bold leading-tight sm:text-4xl`
const bigNumber = `${displayFont} text-7xl font-bold text-[#6d28d9] sm:text-8xl`

export function archetypeTitle(data: ReportData) {
  if (data.archetypes.length === 0) return null
  return resolveArchetype(data.archetypes).title
}

const joinNames = (names: string[]) =>
  names.length <= 2 ? names.join(' & ') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`

export function IntroSlide({ data }: { data: ReportData }) {
  return (
    <ParchmentCard title="Guild Report">
      <Reveal><Eyebrow>Guild of the Void</Eyebrow></Reveal>
      <Reveal delay={0.4}><p className={`${displayFont} mt-2 text-7xl font-bold text-[#6d28d9] sm:text-8xl`}>{data.year}</p></Reveal>
      <GoldRule />
      <Reveal delay={1.2}><p className="text-xl">{data.playerName}, your year in the Void awaits.</p></Reveal>
      <Reveal delay={1.6}><p className="mt-6 text-sm text-[#8a6a12]">Tap to continue</p></Reveal>
    </ParchmentCard>
  )
}

export function SessionsSlide({ data }: { data: ReportData }) {
  return (
    <ParchmentCard title="Sessions Played">
      <div className="my-4"><CountUp value={data.sessionsPlayed} delay={0.4} className={bigNumber} /></div>
      {data.topPercent !== null ? (
        <Reveal delay={2}>
          <p className="text-xl">
            That puts you in the top <strong className="text-[#6d28d9]">{data.topPercent}%</strong> of the {data.playersTotal} players who braved the Void this year.
          </p>
        </Reveal>
      ) : (
        <Reveal delay={1}><p className="text-xl">No sessions yet this year. The Void is patient.</p></Reveal>
      )}
    </ParchmentCard>
  )
}

export function CharactersSlide({ data }: { data: ReportData }) {
  const fav = data.favouriteCharacter
  return (
    <ParchmentCard title="Your Roster">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <CountUp value={data.charactersMade} delay={0.4} className={`${displayFont} text-5xl font-bold text-[#6d28d9]`} />
          <p className="mt-1 text-sm uppercase tracking-widest text-[#8a6a12]">{data.charactersMade === 1 ? 'Character made' : 'Characters made'}</p>
        </div>
        <div>
          <CountUp value={data.totalXp} delay={0.6} className={`${displayFont} text-5xl font-bold text-[#6d28d9]`} />
          <p className="mt-1 text-sm uppercase tracking-widest text-[#8a6a12]">XP gained</p>
        </div>
      </div>
      {fav && (
        <Reveal delay={2}>
          <GoldRule />
          <Eyebrow>Most played character</Eyebrow>
          <p className={`${heading} mt-2`}>{fav.name}</p>
          <p className="mt-1">{[fav.ancestry, fav.class].filter(Boolean).join(' ')}</p>
          <p className="mt-1 text-sm text-[#8a6a12]">{fav.sessions} {fav.sessions === 1 ? 'session' : 'sessions'} · {fav.xp.toLocaleString()} XP</p>
        </Reveal>
      )}
    </ParchmentCard>
  )
}

export function CompanionSlide({ data }: { data: ReportData }) {
  const names = data.companions.map((c) => c.name)
  return (
    <ParchmentCard title={names.length > 1 ? 'Best Party' : 'Best Companion'}>
      <Reveal delay={0.8}>
        <div className="my-5 flex justify-center gap-3">
          {data.companions.map((c) =>
            c.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={c.name} src={c.imageUrl} alt={c.name} className="h-20 w-20 rounded-full border-4 border-[#d4af37] object-cover" />
            ) : null,
          )}
        </div>
      </Reveal>
      <Reveal delay={1.2}><p className={heading}>{joinNames(names)}</p></Reveal>
      <Reveal delay={2}>
        <p className="mt-4 text-lg">
          {names.length > 1 ? 'Each shared' : 'You shared'} <strong className="text-[#6d28d9]">{data.companionSessions}</strong> {data.companionSessions === 1 ? 'session' : 'sessions'} at the same table.
        </p>
      </Reveal>
    </ParchmentCard>
  )
}

export function WorldSlide({ data }: { data: ReportData }) {
  const names = data.worlds.map((w) => w.name)
  return (
    <ParchmentCard title={names.length > 1 ? 'Most Visited Worlds' : 'Most Visited World'}>
      <Reveal delay={0.8}><p className={`${heading} my-6`}>{joinNames(names)}</p></Reveal>
      <Reveal delay={1.6}>
        <p className="text-lg">
          You returned {names.length > 1 ? 'to each of them ' : ''}<strong className="text-[#6d28d9]">{data.worldSessions}</strong> {data.worldSessions === 1 ? 'time' : 'times'}.
        </p>
      </Reveal>
    </ParchmentCard>
  )
}

export function ArchetypeSlide({ data }: { data: ReportData }) {
  const keys = data.archetypes
  const archetype = resolveArchetype(keys)
  return (
    <ParchmentCard title="Your Archetype">
      <Reveal delay={1}><p className={`${displayFont} my-6 text-4xl font-bold text-[#6d28d9] sm:text-5xl`}>{archetype.title}</p></Reveal>
      <Reveal delay={1.6}>
        <p className="text-lg italic">{archetype.blurb}</p>
        {keys.length > 1 && (
          <p className="mt-3 text-sm text-[#8a6a12]">A tie between {joinNames(keys.map((k) => ARCHETYPES[k].title))}</p>
        )}
      </Reveal>
      <Reveal delay={2.2}>
        <GoldRule />
        <p className="text-lg">You got <strong className="text-[#6d28d9]">{data.totalCommends}</strong> {data.totalCommends === 1 ? 'commend' : 'commends'} this year.</p>
      </Reveal>
    </ParchmentCard>
  )
}

export function GuildSlide({ data }: { data: ReportData }) {
  const { sessions, characters } = data.guild.systems
  const popular = data.guild.popular
  const title = [popular?.ancestry?.name, popular?.class?.name].filter(Boolean).join(' ')
  const statNumber = `${displayFont} text-5xl font-bold text-[#6d28d9]`
  const statLabel = 'mt-1 text-xs uppercase tracking-widest text-[#8a6a12]'
  return (
    <ParchmentCard scroll title={`The Guild in ${data.year}`}>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <CountUp value={data.guild.characters} delay={0.3} className={statNumber} />
          <p className={statLabel}>Characters made</p>
        </div>
        <div>
          <CountUp value={data.guild.sessions} delay={0.6} className={statNumber} />
          <p className={statLabel}>Sessions played</p>
        </div>
      </div>
      <GoldRule />
      <SystemsChart
        rows={[
          { label: 'Sessions played', pf: sessions.PF, dnd: sessions.DnD },
          { label: 'Characters made', pf: characters.PF, dnd: characters.DnD },
        ]}
      />
      {popular && (
        <Reveal delay={1.9}>
          <GoldRule />
          <Eyebrow>Most popular character</Eyebrow>
          <p className={`${displayFont} mt-2 text-3xl font-bold text-[#6d28d9] sm:text-4xl`}>{title}</p>
          <p className="mt-2 text-sm">
            {popular.ancestry && <>{popular.ancestry.count} chose <strong>{popular.ancestry.name}</strong></>}
            {popular.ancestry && popular.class && ' · '}
            {popular.class && <>{popular.class.count} played <strong>{popular.class.name}</strong></>}
          </p>
        </Reveal>
      )}
    </ParchmentCard>
  )
}
