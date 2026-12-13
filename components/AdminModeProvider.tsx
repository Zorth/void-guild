'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from 'convex/react'
import { ShieldCheck } from 'lucide-react'
import { api } from '@/convex/_generated/api'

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

/** Floating icon toggle (filled when active), rendered only for users with admin permissions. */
export function AdminModeToggle() {
  const { canUseAdminMode, adminMode, setAdminMode } = useAdminMode()
  if (!canUseAdminMode) return null
  return (
    <button
      type="button"
      role="switch"
      aria-checked={adminMode}
      aria-label="Admin mode"
      title={adminMode ? 'Admin mode on' : 'Admin mode off'}
      onClick={() => setAdminMode(!adminMode)}
      className={`fixed bottom-4 left-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border shadow-lg backdrop-blur transition-colors ${
        adminMode
          ? 'border-purple-400 bg-purple-600 text-white'
          : 'border-slate-600 bg-slate-900/90 text-slate-400 hover:text-slate-200'
      }`}
    >
      <ShieldCheck className="h-5 w-5" />
    </button>
  )
}
