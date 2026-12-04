#!/usr/bin/env node
// Guards against new full-table scans in Convex code (`ctx.db.query('x')...collect()` with no index).
// Existing offenders are recorded in scripts/convex-reads-baseline.json; new ones fail the check.
// Fix a failure by adding .withIndex(...) and a .take(n)/.paginate(), not by raising the baseline.
// Run `node scripts/check-convex-reads.mjs --update-baseline` only after removing offenders.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const dir = 'convex'
const baselinePath = 'scripts/convex-reads-baseline.json'
const counts = {}

for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
  const src = readFileSync(join(dir, file), 'utf8')
  const re = /\.query\(\s*['"](\w+)['"]\s*\)([\s\S]*?)\.(collect|take|first|unique|paginate)\(/g
  for (const m of src.matchAll(re)) {
    if (m[3] !== 'collect' || /withIndex|withSearchIndex/.test(m[2])) continue
    const key = `${file}:${m[1]}`
    counts[key] = (counts[key] ?? 0) + 1
  }
}

if (process.argv.includes('--update-baseline')) {
  writeFileSync(baselinePath, JSON.stringify(counts, null, 2) + '\n')
  console.log(`Baseline written (${Object.keys(counts).length} entries).`)
  process.exit(0)
}

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {}
const regressions = Object.entries(counts).filter(([k, n]) => n > (baseline[k] ?? 0))
if (regressions.length) {
  console.error('New unindexed full-table .collect() calls in convex/:')
  regressions.forEach(([k, n]) => console.error(`  ${k}: ${n} (baseline ${baseline[k] ?? 0})`))
  console.error('Use .withIndex(...) with .take(n)/.paginate() instead.')
  process.exit(1)
}
console.log('Convex read check passed.')
