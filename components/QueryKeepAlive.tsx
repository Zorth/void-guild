'use client'

import { useConvexAuth, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'

/**
 * Holds long-lived subscriptions to cheap, widely shared queries for the whole session.
 * Convex drops a subscription when its last component unmounts, so each SPA navigation would otherwise
 * re-execute these queries (billed as function calls). Identical subscriptions elsewhere share this one.
 */
export default function QueryKeepAlive() {
  const { isAuthenticated } = useConvexAuth()
  const args = isAuthenticated ? {} : 'skip'

  useQuery(api.sessions.isAdminQuery, args)
  useQuery(api.sessions.isGameMasterQuery, args)
  useQuery(api.characters.listCharacters, args)
  useQuery(api.characters.getCharacterLeaderboardRanks, args)
  useQuery(api.worlds.getAllWorlds, args)

  return null
}
