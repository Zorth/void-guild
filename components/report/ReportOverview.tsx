'use client'

import { useEffect, useRef, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Reveal, bodyFont, displayFont } from './ReportParts'
import { archetypeTitle, type ReportData } from './ReportSlides'
import { canvasToBlob, renderShareCard } from './shareImage'

function buildStats(data: ReportData) {
  const fav = data.favouriteCharacter
  const names = (items: { name: string }[]) => items.map((i) => i.name).join(' & ')
  return [
    { label: 'Sessions played', value: String(data.sessionsPlayed) },
    { label: 'Top players', value: data.topPercent !== null ? `Top ${data.topPercent}%` : '-' },
    { label: 'Characters made', value: String(data.charactersMade) },
    { label: 'XP gained', value: data.totalXp.toLocaleString() },
    { label: 'Most played character', value: fav?.name ?? '-' },
    { label: data.companions.length > 1 ? 'Best party' : 'Best companion', value: data.companions.length ? names(data.companions) : '-' },
    { label: 'Most visited world', value: data.worlds.length ? names(data.worlds) : '-' },
    { label: 'Commends received', value: String(data.totalCommends) },
  ]
}

/** Final slide: the shareable summary, rendered once to an image that can be saved or copied. */
export function ReportOverview({ data }: { data: ReportData }) {
  const displayRef = useRef<HTMLSpanElement>(null)
  const bodyRef = useRef<HTMLSpanElement>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    const family = (el: HTMLElement | null, fallback: string) =>
      (el && getComputedStyle(el).fontFamily) || fallback
    renderShareCard(
      { year: data.year, playerName: data.playerName, stats: buildStats(data), archetype: archetypeTitle(data) },
      { display: family(displayRef.current, 'serif'), body: family(bodyRef.current, 'serif') },
    )
      .then(canvasToBlob)
      .then((result) => {
        if (cancelled) return
        url = URL.createObjectURL(result)
        setBlob(result)
        setPreviewUrl(url)
      })
      .catch((error) => {
        console.error('Failed to render share image', error)
        toast.error('Could not create the share image')
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [data])

  const save = () => {
    if (!previewUrl) return
    const link = document.createElement('a')
    link.href = previewUrl
    link.download = `guild-report-${data.year}.png`
    link.click()
  }

  const copy = async () => {
    if (!blob) return
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      toast.error('Copying images is not supported in this browser. Use Save image instead.')
      return
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      toast.success('Copied to clipboard')
    } catch (error) {
      console.error('Clipboard write failed', error)
      toast.error('Could not copy the image. Use Save image instead.')
    }
  }

  return (
    <div className="pointer-events-auto flex max-h-full w-full max-w-md flex-col items-center gap-4">
      <span ref={displayRef} className={`${displayFont} hidden`} />
      <span ref={bodyRef} className={`${bodyFont} hidden`} />
      <Reveal className="min-h-0 w-full">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Your Guild Report summary"
            className="mx-auto max-h-[68dvh] w-auto max-w-full rounded-2xl border-2 border-[#d4af37] shadow-[0_0_60px_rgba(168,85,247,0.4)]"
          />
        ) : (
          <p className="py-24 text-center text-purple-200">Forging your report…</p>
        )}
      </Reveal>
      <Reveal delay={0.4} className="flex gap-3">
        <Button onClick={save} disabled={!blob} className="bg-[#d4af37] text-black hover:bg-[#e6c24f]">
          <Download className="mr-2 h-4 w-4" /> Save image
        </Button>
        <Button onClick={copy} disabled={!blob} variant="outline" className="border-[#d4af37] bg-black/40 text-[#e6c24f] hover:bg-black/60">
          <Copy className="mr-2 h-4 w-4" /> Copy
        </Button>
      </Reveal>
    </div>
  )
}
