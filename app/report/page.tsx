import type { Metadata } from 'next'
import { ReportClient } from '@/components/report/ReportClient'

export const metadata: Metadata = {
  title: 'Guild Report',
  robots: { index: false, follow: false },
}

export default function ReportPage() {
  return <ReportClient />
}
