'use client'

import { useEffect, useId, useState, type ReactNode, type SVGProps } from 'react'
import { motion, animate } from 'framer-motion'
import { cn } from '@/lib/utils'

export const displayFont = 'font-[family-name:var(--font-cinzel-dec)]'
export const bodyFont = 'font-[family-name:var(--font-sabon)]'

/** Fast start, long soft landing: objects decelerate into place instead of bouncing. */
const EASE_OUT = [0.16, 1, 0.3, 1] as const

const GOLD_TEXT =
  'bg-[linear-gradient(180deg,#fff3b0_0%,#f5d76e_30%,#d4af37_55%,#8a6a12_100%)] bg-clip-text text-transparent'

/** A flat noise tile; rasterised once as a background image, with no blend modes or filters at paint time. */
const PARCHMENT_NOISE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3'/><feColorMatrix values='0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0 0.1  0 0 0 0.5 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`

/** Large gold slide title. Only transform and opacity animate; the glow is static on the inner element. */
export function GoldTitle({ children }: { children: ReactNode }) {
  const rule = 'h-px w-8 shrink-0 sm:w-20'
  return (
    <div className="flex items-center justify-center gap-3 sm:gap-5">
      <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.25, ease: EASE_OUT }} className={cn(rule, 'origin-right bg-gradient-to-r from-transparent to-[#f5d76e]')} />
      <motion.div
        initial={{ opacity: 0, scale: 1.25, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE_OUT }}
      >
        <h2 className={cn(displayFont, GOLD_TEXT, 'text-center text-3xl font-black uppercase leading-tight tracking-[0.12em] drop-shadow-[0_2px_10px_rgba(212,175,55,0.45)] sm:text-5xl')}>
          {children}
        </h2>
      </motion.div>
      <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.25, ease: EASE_OUT }} className={cn(rule, 'origin-left bg-gradient-to-l from-transparent to-[#f5d76e]')} />
    </div>
  )
}

function Corner({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" className={cn('pointer-events-none absolute h-10 w-10 text-[#b8901f]', className)}>
      <path d="M3 44V14C3 7 7 3 14 3h30" />
      <path d="M10 44V18c0-4 4-8 8-8h26" opacity=".55" />
      <circle cx="14" cy="14" r="3" fill="currentColor" />
    </svg>
  )
}

/** Closed smooth path through points around a circle, wobbled so the edge looks like poured wax. */
function waxBlobPath(cx: number, cy: number, r: number) {
  const n = 16
  const pts = Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * Math.PI * 2
    const wobble = 1 + 0.05 * Math.sin(i * 2.3 + 0.7) + 0.045 * Math.sin(i * 5.1 + 1.9) + (i % 5 === 0 ? 0.04 : 0)
    return [cx + Math.cos(angle) * r * wobble, cy + Math.sin(angle) * r * wobble] as const
  })
  const at = (i: number) => pts[(i + n) % n]
  let d = `M ${at(0)[0].toFixed(2)} ${at(0)[1].toFixed(2)}`
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    d += ` C ${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(2)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(2)}, ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(2)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`
  }
  return d + ' Z'
}

const WAX_BLOB = waxBlobPath(50, 50, 43)

/**
 * Wax seal: an irregular glossy blob of red wax with a pressed ring, and the Void logo stamped into it
 * (light edge top-left, shadow bottom-right). Pure gradients, no filters, so it stays cheap to animate.
 */
export function VoidSeal({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const logo = '/Void_Logo.svg'
  const stamp = (props: SVGProps<SVGRectElement>) => <rect x="0" y="0" width="100" height="100" mask={`url(#${id}-m)`} {...props} />
  return (
    <svg viewBox="0 0 100 100" className={cn('drop-shadow-[0_5px_8px_rgba(0,0,0,0.65)]', className)} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-w`} cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#d84848" />
          <stop offset="0.55" stopColor="#a82323" />
          <stop offset="1" stopColor="#6e1212" />
        </radialGradient>
        <radialGradient id={`${id}-i`} cx="60%" cy="65%" r="75%">
          <stop offset="0" stopColor="#8f1d1d" />
          <stop offset="1" stopColor="#b83030" />
        </radialGradient>
        <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <image href={logo} x="16" y="16" width="68" height="68" />
        </mask>
        {/* Relief layers are clipped to the logo disc so only the swirl edges pick up light and shadow. */}
        <clipPath id={`${id}-c`}>
          <circle cx="50" cy="50" r="33.6" />
        </clipPath>
      </defs>
      <path d={WAX_BLOB} fill={`url(#${id}-w)`} />
      <path d={WAX_BLOB} fill="none" stroke="#e86a6a" strokeOpacity="0.45" strokeWidth="1.2" />
      {/* The stamped disc: a soft shaded edge instead of a hard groove, so no dark ring shows around the logo. */}
      <circle cx="50" cy="50" r="34" fill={`url(#${id}-i)`} />
      <circle cx="50" cy="50" r="34" fill="none" stroke="#f08a80" strokeOpacity="0.35" strokeWidth="0.8" />
      <g clipPath={`url(#${id}-c)`}>
        {stamp({ fill: '#3d0a0a', transform: 'translate(1.3 1.5)', opacity: 0.85 })}
        {stamp({ fill: '#ff9d90', transform: 'translate(-1.1 -1.2)', opacity: 0.7 })}
        {stamp({ fill: '#c63c3c' })}
      </g>
      <ellipse cx="34" cy="24" rx="14" ry="6" fill="#fff" opacity="0.16" transform="rotate(-35 34 24)" />
    </svg>
  )
}

/** Parchment with golden trim, ornate corners and a wax seal, with its title above it. */
export function ParchmentCard({
  title,
  children,
  className,
  scroll,
}: {
  title?: ReactNode
  children: ReactNode
  className?: string
  scroll?: boolean
}) {
  return (
    <div className="pointer-events-none flex w-full max-w-xl flex-col items-center gap-6">
      {title && <GoldTitle>{title}</GoldTitle>}
      <motion.div
        initial={{ opacity: 0, y: 36, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.7, delay: 0.15, ease: EASE_OUT }}
        className={cn('pointer-events-auto relative w-full', className)}
      >
        {/* Static glow whose opacity (not box-shadow) breathes, so it stays on the compositor. */}
        <motion.div
          aria-hidden="true"
          animate={{ opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute inset-0 rounded-3xl shadow-[0_0_70px_rgba(168,85,247,0.5)]"
        />
        <div
          className={cn(
            'relative overflow-hidden rounded-3xl border-4 border-[#d4af37] bg-gradient-to-b from-[#f6ecd2] via-[#efe0b8] to-[#e2cf9d] text-center text-[#3b2a14] shadow-[inset_0_0_60px_rgba(120,80,20,0.45)]',
            bodyFont,
          )}
        >
          <div className="pointer-events-none absolute inset-0 opacity-25" style={{ backgroundImage: PARCHMENT_NOISE }} />
          <div className="pointer-events-none absolute inset-2 rounded-2xl border border-[#b8901f]/80" />
          <div className="pointer-events-none absolute inset-3.5 rounded-xl border border-[#d4af37]/40" />
          <Corner className="left-3 top-3" />
          <Corner className="right-3 top-3 rotate-90" />
          <Corner className="bottom-3 right-3 rotate-180" />
          <Corner className="bottom-3 left-3 -rotate-90" />
          <motion.div
            initial={{ x: '-150%' }}
            animate={{ x: '150%' }}
            transition={{ duration: 1.1, delay: 0.7, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent"
          />
          <div className={cn('relative px-8 pb-10 pt-14 sm:px-12', scroll && 'max-h-[calc(100dvh-17rem)] overflow-y-auto')}>{children}</div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 -top-10 flex justify-center">
          {/* Stamps down: starts oversized and lands with a quick settle. */}
          <motion.div
            initial={{ scale: 1.8, opacity: 0, rotate: -12 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24, delay: 0.7 }}
            className="drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]"
          >
            <VoidSeal className="h-20 w-20" />
          </motion.div>
        </div>
      </motion.div>
    </div>
  )
}

/** Content step-in: a short rise and fade, staggered from the base delay once the card has settled. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.5 + delay * 0.4, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#8a6a12] sm:text-sm">{children}</p>
}

export function GoldRule() {
  return (
    <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.6, delay: 0.7, ease: EASE_OUT }} className="mx-auto my-5 flex w-3/4 items-center gap-2">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#b8901f]" />
      <div className="h-2 w-2 rotate-45 bg-[#b8901f]" />
      <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#b8901f]" />
    </motion.div>
  )
}

/** Big number that counts up from zero when it appears. */
export function CountUp({ value, delay = 0, className }: { value: number; delay?: number; className?: string }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const controls = animate(0, value, {
      duration: 1.2,
      delay: 0.5 + delay * 0.4,
      ease: EASE_OUT,
      onUpdate: (latest) => setShown(Math.round(latest)),
    })
    return () => controls.stop()
  }, [value, delay])
  return <span className={className}>{shown.toLocaleString()}</span>
}

const PF_COLOR = '#6d28d9'
const DND_COLOR = '#b45309'

function SystemColumn({ count, pct, color, delay }: { count: number; pct: number; color: string; delay: number }) {
  return (
    <div className="flex flex-1 flex-col items-center">
      {/* The value sits above the bar area, so a small share never has to fit inside its own bar. */}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: delay + 0.5 }} className="mb-1 leading-tight">
        <span className="block text-xl font-bold" style={{ color }}>{pct}%</span>
        <span className="block text-xs text-[#8a6a12]">{count}</span>
      </motion.div>
      <div className="flex h-28 w-full items-end overflow-hidden rounded-t-md border-b border-[#b8901f]">
        <motion.div
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ duration: 0.9, delay, ease: EASE_OUT }}
          style={{ height: `${Math.max(pct, 3)}%`, backgroundColor: color }}
          className="w-full origin-bottom rounded-t-md"
        />
      </div>
    </div>
  )
}

function SystemGroup({ label, pf, dnd, delay }: { label: string; pf: number; dnd: number; delay: number }) {
  const total = pf + dnd
  const pfPct = total === 0 ? 0 : Math.round((pf / total) * 100)
  const dndPct = total === 0 ? 0 : 100 - pfPct
  return (
    <div className="flex-1">
      <div className="flex gap-2">
        <SystemColumn count={pf} pct={pfPct} color={PF_COLOR} delay={delay} />
        <SystemColumn count={dnd} pct={dndPct} color={DND_COLOR} delay={delay + 0.1} />
      </div>
      <p className="mt-2 text-sm font-semibold">{label}</p>
    </div>
  )
}

/** One grouped column chart: Pathfinder and D&D side by side for each stat, with a shared legend. */
export function SystemsChart({ rows }: { rows: { label: string; pf: number; dnd: number }[] }) {
  return (
    <div>
      <div className="mb-3 flex justify-center gap-5 text-sm font-semibold">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: PF_COLOR }} />Pathfinder</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: DND_COLOR }} />D&amp;D</span>
      </div>
      <div className="flex gap-6">
        {rows.map((row, i) => (
          <SystemGroup key={row.label} {...row} delay={0.7 + i * 0.15} />
        ))}
      </div>
    </div>
  )
}
