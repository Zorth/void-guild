'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { useMutation, useQuery } from 'convex/react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { api } from '@/convex/_generated/api'
import { NebulaBackground } from './NebulaBackground'
import { ReportOverview } from './ReportOverview'
import {
  ArchetypeSlide,
  CharactersSlide,
  CompanionSlide,
  GuildSlide,
  IntroSlide,
  SessionsSlide,
  WorldSlide,
} from './ReportSlides'

const subscribeNever = () => () => {}

/** Full-screen, story-style Guild Report. Tap, swipe, arrow keys or the chevrons move between slides. */
export function ReportClient() {
  const data = useQuery(api.guildReport.getGuildReport)
  const respond = useMutation(api.guildReport.respondToPrompt)
  const [index, setIndex] = useState(0)
  const touchStart = useRef<number | null>(null)
  const recordedView = useRef(false)
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false)

  useEffect(() => {
    if (!data || recordedView.current) return
    recordedView.current = true
    respond({ choice: 'viewed' }).catch((error) => console.error('Failed to record report view', error))
  }, [data, respond])

  const slides = useMemo<{ key: string; node: ReactNode }[]>(() => {
    if (!data) return []
    const list: { key: string; node: ReactNode }[] = [{ key: 'intro', node: <IntroSlide data={data} /> }]
    list.push({ key: 'sessions', node: <SessionsSlide data={data} /> })
    list.push({ key: 'characters', node: <CharactersSlide data={data} /> })
    if (data.companions.length) list.push({ key: 'companion', node: <CompanionSlide data={data} /> })
    if (data.worlds.length) list.push({ key: 'world', node: <WorldSlide data={data} /> })
    if (data.archetypes.length) list.push({ key: 'archetype', node: <ArchetypeSlide data={data} /> })
    list.push({ key: 'guild', node: <GuildSlide data={data} /> })
    list.push({ key: 'overview', node: <ReportOverview data={data} /> })
    return list
  }, [data])

  const last = slides.length - 1
  const go = useCallback((delta: number) => setIndex((i) => Math.min(Math.max(i + delta, 0), Math.max(last, 0))), [last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  // Rendered on document.body: app/template.tsx keeps a transform on its wrapper, which would trap `fixed`.
  if (!mounted) return null
  return createPortal(
    <MotionConfig reducedMotion="user">
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-black text-white"
      onTouchStart={(e) => { touchStart.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (touchStart.current === null) return
        const dx = e.changedTouches[0].clientX - touchStart.current
        touchStart.current = null
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
      }}
    >
      <NebulaBackground />

      {data === undefined && <p className="absolute inset-0 flex items-center justify-center text-purple-200">Opening the archives…</p>}
      {data === null && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-xl text-purple-100">The Guild Report is only available in December, once you are signed in.</p>
          <Link href="/" className="text-[#e6c24f] underline">Back to the guild</Link>
        </div>
      )}

      {data && (
        <>
          <div className="absolute inset-x-0 top-0 z-30 flex gap-1 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            {slides.map((s, i) => (
              <div key={s.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
                <div className="h-full bg-[#f5d76e] transition-all duration-300" style={{ width: i <= index ? '100%' : '0%' }} />
              </div>
            ))}
          </div>
          <Link
            href="/"
            aria-label="Close Guild Report"
            className="absolute right-3 top-[calc(1.5rem+env(safe-area-inset-top))] z-40 rounded-full bg-black/50 p-2 text-white/80 hover:text-white"
          >
            <X className="h-5 w-5" />
          </Link>

          {/* Tap zones: left edge goes back, the rest goes forward. Slide content sits above them. */}
          <button type="button" aria-label="Previous slide" onClick={() => go(-1)} className="absolute inset-y-0 left-0 z-10 w-1/4" />
          <button type="button" aria-label="Next slide" onClick={() => go(1)} className="absolute inset-y-0 right-0 z-10 w-3/4" />

          <AnimatePresence mode="wait">
            <motion.div
              key={slides[index]?.key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4 pb-20 pt-16"
            >
              {slides[index]?.node}
            </motion.div>
          </AnimatePresence>

          <div className="absolute inset-x-0 bottom-0 z-30 flex justify-center gap-6 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <button type="button" aria-label="Previous" disabled={index === 0} onClick={() => go(-1)} className="rounded-full border border-[#d4af37]/60 bg-black/50 p-2 text-[#e6c24f] disabled:opacity-30">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Next" disabled={index === last} onClick={() => go(1)} className="rounded-full border border-[#d4af37]/60 bg-black/50 p-2 text-[#e6c24f] disabled:opacity-30">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </>
      )}
    </div>
    </MotionConfig>,
    document.body,
  )
}
