'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery } from 'convex/react'
import { ScrollText, Sparkles } from 'lucide-react'
import { api } from '@/convex/_generated/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** December-only home page entry points: a one-time prompt and a permanent banner. */
export function GuildReportEntry() {
  const state = useQuery(api.guildReport.getPromptState)
  const respond = useMutation(api.guildReport.respondToPrompt)
  const router = useRouter()
  // Closing the dialog without answering only hides it for this page load.
  const [closed, setClosed] = useState(false)

  if (!state?.available) return null

  const answer = (choice: 'viewed' | 'declined') => {
    setClosed(true)
    respond({ choice }).catch((error) => console.error('Failed to save report answer', error))
    if (choice === 'viewed') router.push('/report')
  }

  return (
    <>
      <Link
        href="/report"
        className="group mb-8 flex items-center gap-4 rounded-xl border border-[#d4af37]/60 bg-gradient-to-r from-purple-950/70 via-black to-purple-950/70 p-4 shadow-[0_0_30px_rgba(168,85,247,0.2)] transition hover:border-[#e6c24f]"
      >
        <Sparkles className="h-8 w-8 shrink-0 text-[#e6c24f]" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[#e6c24f]">Your Guild Report {state.year} is ready</p>
          <p className="text-sm text-muted-foreground">See how your year in the Void went{state.answered ? ' (again)' : ''}.</p>
        </div>
        <span className="text-sm text-[#e6c24f] group-hover:underline">View</span>
      </Link>

      <Dialog open={!state.answered && !closed} onOpenChange={(open) => !open && setClosed(true)}>
        <DialogContent className="border-[#d4af37]/60 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ScrollText className="h-5 w-5 text-[#e6c24f]" /> Your Guild Report {state.year}
            </DialogTitle>
            <DialogDescription>
              Your year in the Void is ready: sessions, companions, worlds and the archetype you earned. Want to take a look?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => answer('declined')}>No thanks</Button>
            <Button onClick={() => answer('viewed')} className="bg-[#d4af37] text-black hover:bg-[#e6c24f]">Show me</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
