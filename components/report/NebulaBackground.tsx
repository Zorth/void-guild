'use client'

import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  size: number
  vx: number
  vy: number
  alpha: number
  phase: number
  ember: boolean
}

/** Large soft clouds; drawn once by the browser as gradients and drifted with CSS transforms only. */
const CLOUDS = [
  { left: '-25%', top: '-30%', color: '109, 40, 217', alpha: 0.4, duration: 30, delay: 0 },
  { left: '30%', top: '-10%', color: '168, 85, 247', alpha: 0.22, duration: 36, delay: -12 },
  { left: '-10%', top: '35%', color: '88, 28, 135', alpha: 0.45, duration: 32, delay: -6 },
]

/** Pre-renders a soft glowing dot once so each frame is a cheap drawImage instead of a path fill. */
function createSprite(color: string) {
  const size = 32
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const g = sprite.getContext('2d')
  if (!g) return sprite
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, `rgba(${color}, 1)`)
  gradient.addColorStop(0.35, `rgba(${color}, 0.45)`)
  gradient.addColorStop(1, `rgba(${color}, 0)`)
  g.fillStyle = gradient
  g.fillRect(0, 0, size, size)
  return sprite
}

/** Black backdrop with drifting purple nebula clouds and a light canvas of stars and golden embers. */
export function NebulaBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const starSprite = createSprite('216, 190, 255')
    const emberSprite = createSprite('255, 200, 90')
    let width = 0
    let height = 0
    let particles: Particle[] = []
    let frame = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.min(70, Math.floor((width * height) / 14000))
      particles = Array.from({ length: count }, (_, i) => {
        const ember = i % 5 === 0
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          size: ember ? 8 + Math.random() * 8 : 4 + Math.random() * 7,
          vx: (Math.random() - 0.5) * (ember ? 0.3 : 0.1),
          vy: ember ? -(0.25 + Math.random() * 0.5) : -(0.03 + Math.random() * 0.15),
          alpha: ember ? 0.9 : 0.35 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2,
          ember,
        }
      })
    }

    const draw = (time: number) => {
      ctx.clearRect(0, 0, width, height)
      const t = time / 1000
      for (const p of particles) {
        if (!reduceMotion) {
          p.x += p.vx
          p.y += p.vy
          if (p.y < -p.size) p.y = height + p.size
          if (p.x < -p.size) p.x = width + p.size
          if (p.x > width + p.size) p.x = -p.size
        }
        ctx.globalAlpha = p.alpha * (0.65 + 0.35 * Math.sin(t * 1.4 + p.phase))
        ctx.drawImage(p.ember ? emberSprite : starSprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
      }
      if (!reduceMotion) frame = requestAnimationFrame(draw)
    }

    resize()
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden bg-black" aria-hidden="true">
      {CLOUDS.map((cloud) => (
        <div
          key={cloud.left}
          className="nebula-cloud absolute h-[90vmax] w-[90vmax] rounded-full"
          style={{
            left: cloud.left,
            top: cloud.top,
            background: `radial-gradient(circle, rgba(${cloud.color}, ${cloud.alpha}) 0%, rgba(${cloud.color}, ${cloud.alpha / 3}) 40%, transparent 68%)`,
            animationDuration: `${cloud.duration}s`,
            animationDelay: `${cloud.delay}s`,
          }}
        />
      ))}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  )
}
