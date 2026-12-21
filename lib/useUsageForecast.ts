'use client'

import { useMemo, useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { analyze, METRICS, type Analysis } from '@/convex/usageAnalysis'

/**
 * Function-call / database I/O forecast for admins. Pass `enabled: false` to skip the subscription.
 * Returns undefined while loading and null for non-admins.
 */
export function useUsageForecast(enabled: boolean) {
  const data = useQuery(api.usageForecast.overview, enabled ? {} : 'skip')
  // Fixed at mount: the data only changes hourly, so a ticking clock would just re-render for nothing.
  const [now] = useState(() => Date.now())
  return useMemo(() => {
    if (!data) return data
    const metrics: Analysis[] = METRICS.map((m) => analyze(m, data.records, now))
    return {
      configured: data.configured,
      updatedAt: data.updatedAt,
      seedStatus: data.seedStatus,
      metrics,
      history: data.records.map((r) => ({ date: r.date, values: Object.fromEntries(Object.entries(r.metrics).map(([k, x]) => [k, x.day])) })),
    }
  }, [data, now])
}
