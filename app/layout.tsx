import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { Geist, Geist_Mono, MedievalSharp, Cinzel_Decorative, Fredoka, UnifrakturCook, Caveat, Share_Tech_Mono } from 'next/font/google'
import localFont from 'next/font/local'
import './globals.css'
import { ClerkProvider } from '@clerk/nextjs'
import ConvexClientProvider from '@/components/ConvexClientProvider'
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { Toaster } from 'sonner'
import NotificationListener from '@/components/NotificationListener'
import QueryKeepAlive from '@/components/QueryKeepAlive'
import SessionClosedListener from '@/components/SessionClosedListener'
import AchievementListener from '@/components/AchievementListener'
import UserSync from '@/components/UserSync'
import { TooltipProvider } from '@/components/ui/tooltip'
import Footer from '@/components/Footer'
import { AdminModeProvider } from '@/components/AdminModeProvider'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

const medievalSharp = MedievalSharp({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-medieval-sharp',
})

const unifrakturCook = UnifrakturCook({
  weight: '700',
  subsets: ['latin'],
  variable: '--font-unifraktur',
})

const cinzelDec = Cinzel_Decorative({
  weight: ['400', '700'],
  subsets: ['latin'],
  variable: '--font-cinzel-dec',
})

const fredoka = Fredoka({
  subsets: ['latin'],
  variable: '--font-fredoka',
})

const caveat = Caveat({
  subsets: ['latin'],
  variable: '--font-caveat',
})

const shareTechMono = Share_Tech_Mono({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-share-tech-mono',
})

const oxProto = localFont({
  src: [
    {
      path: '../public/fonts/0xProtoNerdFontPropo-Regular.ttf',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../public/fonts/0xProtoNerdFontPropo-Bold.ttf',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-ox-proto',
  preload: true,
  display: 'swap',
})

const taroca = localFont({
  src: '../public/fonts/taroca-regular/Taroca-Regular.ttf',
  variable: '--font-taroca',
  preload: true,
  display: 'swap',
})

const gin = localFont({
  src: '../public/fonts/gin-test/GinTest-Regular.otf',
  variable: '--font-gin',
  preload: true,
  display: 'swap',
})

const sabon = localFont({
  src: [
    {
      path: '../public/fonts/sabon/Sabon.ttf',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../public/fonts/sabon/SabonBold.ttf',
      weight: '700',
      style: 'normal',
    },
    {
      path: '../public/fonts/sabon/SabonItalic.ttf',
      weight: '400',
      style: 'italic',
    },
    {
      path: '../public/fonts/sabon/SabonBoldItalic.ttf',
      weight: '700',
      style: 'italic',
    },
  ],
  variable: '--font-sabon',
  preload: true,
  display: 'swap',
})

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://guild.tarragon.be'

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  alternates: {
    canonical: '/',
  },
  title: {
    default: 'Guild of The Void | Character & Session Manager',
    template: '%s | Void Guild'
  },
  description: 'The central hub for The Void tabletop campaign. Manage your characters, join epic sessions, track XP, and explore new worlds with real-time Discord integration.',
  keywords: ['Pathfinder 2e', 'D&D 5e', 'TTRPG', 'Character Manager', 'Session Tracker', 'The Void'],
  openGraph: {
    title: 'Guild of The Void',
    description: 'The central hub for The Void tabletop campaign. Character management, session scheduling, and real-time XP tracking.',
    url: baseUrl,
    siteName: 'Void Guild',
    images: [
      {
        url: `${baseUrl}/PFVoid.svg`, // Defaulting to the Pathfinder logo as it's the primary system
        width: 800,
        height: 800,
        alt: 'Void Guild Logo',
      },
    ],
    locale: 'en_GB',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Guild of The Void',
    description: 'Manage your TTRPG characters and sessions in the Void.',
    images: [`${baseUrl}/PFVoid.svg`],
  },
  robots: {
    index: true,
    follow: true,
  },
  other: {
    'ai-content': 'no',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} ${geistMono.variable} ${oxProto.variable} ${taroca.variable} ${gin.variable} ${sabon.variable} ${medievalSharp.variable} ${unifrakturCook.variable} ${cinzelDec.variable} ${fredoka.variable} ${caveat.variable} ${shareTechMono.variable} antialiased font-sans`}>
        <ClerkProvider>
          <ConvexClientProvider>
            <AdminModeProvider>
            <TooltipProvider>
                <div className="min-h-screen min-h-[100dvh] flex flex-col">
                  <div className="flex-1">
                    {children}
                  </div>
                  <Footer />
                </div>
                <Toaster 
                  theme="dark" 
                  position="bottom-right" 
                  toastOptions={{
                    style: {
                      background: '#0f172a',
                      color: '#f8fafc',
                      borderColor: '#334155',
                    },
                  }}
                />
                <QueryKeepAlive />
                <NotificationListener />
                <SessionClosedListener />
                <AchievementListener />
                <UserSync />
                {/* SVG Filter for Organic Plasma Tendril Warping & Animated Fonts */}
                <svg className="fixed pointer-events-none w-0 h-0 overflow-hidden" aria-hidden="true" style={{ position: 'absolute', width: 0, height: 0 }}>
                  <defs>
                    <filter id="sync-plasma-displacement" x="-40%" y="-40%" width="180%" height="180%">
                      <feTurbulence type="fractalNoise" baseFrequency="0.04 0.03" numOctaves="2" result="noise" seed="7">
                        <animate attributeName="baseFrequency" dur="4.5s" values="0.03 0.02; 0.05 0.05; 0.03 0.02" repeatCount="indefinite" />
                      </feTurbulence>
                      <feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="G" />
                    </filter>
                    <filter id="kobold-letter-shift" x="-20%" y="-20%" width="140%" height="140%">
                      <feTurbulence type="fractalNoise" baseFrequency="0.04 0.05" numOctaves="2" result="noise" seed="42">
                        <animate attributeName="baseFrequency" dur="6s" values="0.03 0.04; 0.05 0.06; 0.03 0.04" repeatCount="indefinite" />
                      </feTurbulence>
                      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.5" xChannelSelector="R" yChannelSelector="G" />
                    </filter>
                  </defs>
                </svg>
            </TooltipProvider>
            </AdminModeProvider>
          </ConvexClientProvider>
        </ClerkProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}

