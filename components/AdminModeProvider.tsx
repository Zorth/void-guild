'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from 'convex/react'
import { ShieldCheck } from 'lucide-react'
import { api } from '@/convex/_generated/api'
import { Switch } from '@/components/ui/switch'

interface AdminModeValue {
  /** True only when the user is an admin AND has switched admin mode on. */
  isAdmin: boolean
  /** True when the user has admin permissions, regardless of the toggle. */
  canUseAdminMode: boolean
  adminMode: boolean
  setAdminMode: (on: boolean) => void
}

const AdminModeContext = createContext<AdminModeValue | null>(null)

/** Admin mode is off by default so admins see the same session/world pages as everyone else. */
export function AdminModeProvider({ children }: { children: ReactNode }) {
  const isAdminUser = useQuery(api.sessions.isAdminQuery)
  const [adminMode, setAdminMode] = useState(false)
  const canUseAdminMode = Boolean(isAdminUser)

  const value = useMemo<AdminModeValue>(
    () => ({ isAdmin: canUseAdminMode && adminMode, canUseAdminMode, adminMode, setAdminMode }),
    [canUseAdminMode, adminMode],
  )
  return <AdminModeContext.Provider value={value}>{children}</AdminModeContext.Provider>
}

/** Effective admin status for session and world pages (false unless admin mode is on). */
export function useAdminMode(): AdminModeValue {
  const ctx = useContext(AdminModeContext)
  if (!ctx) throw new Error('useAdminMode must be used inside AdminModeProvider')
  return ctx
}

/** Floating toggle, rendered only for users with admin permissions. */
export function AdminModeToggle() {
  const { canUseAdminMode, adminMode, setAdminMode } = useAdminMode()
  if (!canUseAdminMode) return null
  return (
    <label className="fixed bottom-4 left-4 z-40 flex cursor-pointer items-center gap-2 rounded-full border border-purple-500/40 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-200 shadow-lg backdrop-blur">
      <ShieldCheck className={`h-4 w-4 ${adminMode ? 'text-purple-400' : 'text-slate-500'}`} />
      Admin mode
      <Switch checked={adminMode} onCheckedChange={setAdminMode} />
    </label>
  )
}
