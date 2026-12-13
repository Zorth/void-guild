export interface ShareStat {
  label: string
  value: string
}

export interface ShareCardData {
  year: number
  playerName: string
  stats: ShareStat[]
  archetype: string | null
}

const W = 1080
const H = 1620
const GOLD = '#d4af37'
const INK = '#3b2a14'

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

/** Sets the largest font size (down to `min`) at which `text` fits in `maxWidth`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxWidth: number, min = 24) {
  let current = size
  ctx.font = `${weight} ${current}px ${family}`
  while (ctx.measureText(text).width > maxWidth && current > min) {
    current -= 2
    ctx.font = `${weight} ${current}px ${family}`
  }
}

/** Draws the Void logo in gold, centred on (cx, cy); the cut-out swirl shows the parchment. */
async function drawGoldLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
  const logo = new Image()
  logo.src = '/Void_Logo.svg'
  try {
    await logo.decode()
  } catch (error) {
    console.warn('Void logo failed to load for the share image', error)
    return
  }
  const size = radius * 2
  const tint = document.createElement('canvas')
  tint.width = tint.height = size
  const t = tint.getContext('2d')
  if (!t) return
  t.drawImage(logo, 0, 0, size, size)
  t.globalCompositeOperation = 'source-in'
  const gold = t.createLinearGradient(0, 0, size, size)
  gold.addColorStop(0, '#fff3b0')
  gold.addColorStop(0.35, '#f5d76e')
  gold.addColorStop(0.65, '#d4af37')
  gold.addColorStop(1, '#8a6a12')
  t.fillStyle = gold
  t.fillRect(0, 0, size, size)
  ctx.save()
  ctx.shadowColor = 'rgba(138, 106, 18, 0.5)'
  ctx.shadowBlur = 20
  ctx.shadowOffsetY = 4
  ctx.drawImage(tint, cx - radius, cy - radius)
  ctx.restore()
}

/** Draws the shareable summary card (no DOM capture, so it is identical on every device). */
export async function renderShareCard(data: ShareCardData, fonts: { display: string; body: string }) {
  // A font that fails to download must not block the card; canvas falls back to the next family in the stack.
  const loads = await Promise.allSettled([
    document.fonts.load(`700 40px ${fonts.display}`),
    document.fonts.load(`400 40px ${fonts.body}`),
  ])
  loads.forEach((result) => {
    if (result.status === 'rejected') console.warn('Share image font failed to load, using fallback', result.reason)
  })
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported')

  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  const clouds: [number, number, number, string][] = [
    [200, 250, 700, '88, 28, 135'],
    [900, 600, 650, '109, 40, 217'],
    [500, 1400, 750, '67, 20, 110'],
  ]
  for (const [x, y, r, color] of clouds) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(${color}, 0.45)`)
    g.addColorStop(1, `rgba(${color}, 0)`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  // Deterministic star field so repeated renders look the same.
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(216, 190, 255, ${0.2 + rand() * 0.6})`
    ctx.beginPath()
    ctx.arc(rand() * W, rand() * H, rand() * 1.8 + 0.4, 0, Math.PI * 2)
    ctx.fill()
  }

  // Parchment panel with a double golden trim.
  const px = 70
  const py = 70
  const pw = W - px * 2
  const ph = H - py * 2
  const parchment = ctx.createLinearGradient(0, py, 0, py + ph)
  parchment.addColorStop(0, '#f6ecd2')
  parchment.addColorStop(1, '#e9d9b0')
  ctx.fillStyle = parchment
  ctx.beginPath()
  ctx.roundRect(px, py, pw, ph, 28)
  ctx.fill()
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 8
  ctx.stroke()
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(px + 22, py + 22, pw - 44, ph - 44, 18)
  ctx.stroke()

  await drawGoldLogo(ctx, W / 2, 225, 110)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#8a6a12'
  ctx.font = `600 30px ${fonts.body}`
  ctx.fillText('GUILD OF THE VOID', W / 2, 395)
  ctx.fillStyle = INK
  const title = `Guild Report ${data.year}`
  fitFont(ctx, title, 700, 92, fonts.display, pw - 120)
  ctx.fillText(title, W / 2, 475)
  ctx.font = `400 44px ${fonts.body}`
  ctx.fillText(data.playerName, W / 2, 540)

  ctx.strokeStyle = GOLD
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(220, 580)
  ctx.lineTo(W - 220, 580)
  ctx.stroke()

  // Stat grid, two columns.
  const cols = 2
  const cellW = (pw - 160) / cols
  const cellH = 165
  const startY = 640
  data.stats.forEach((stat, i) => {
    const cx = px + 80 + (i % cols) * cellW + cellW / 2
    const cy = startY + Math.floor(i / cols) * cellH
    ctx.fillStyle = '#8a6a12'
    ctx.font = `600 24px ${fonts.body}`
    ctx.fillText(stat.label.toUpperCase(), cx, cy)
    ctx.fillStyle = INK
    let size = 52
    ctx.font = `700 ${size}px ${fonts.display}`
    while (ctx.measureText(stat.value).width > cellW - 30 && size > 24) {
      size -= 2
      ctx.font = `700 ${size}px ${fonts.display}`
    }
    const lines = wrapText(ctx, stat.value, cellW - 30).slice(0, 2)
    lines.forEach((line, li) => ctx.fillText(line, cx, cy + 62 + li * (size + 4)))
  })

  if (data.archetype) {
    ctx.fillStyle = '#8a6a12'
    ctx.font = `600 24px ${fonts.body}`
    ctx.fillText('YOUR ARCHETYPE', W / 2, H - 230)
    ctx.fillStyle = INK
    fitFont(ctx, data.archetype, 700, 64, fonts.display, pw - 120)
    ctx.fillText(data.archetype, W / 2, H - 155)
  }
  ctx.fillStyle = '#8a6a12'
  ctx.font = `400 26px ${fonts.body}`
  ctx.fillText('guild.tarragon.be', W / 2, H - 100)

  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create image'))), 'image/png'),
  )
}
