'use client'

import { Input } from '@/components/ui/input'

export interface CoinAmounts {
    gp: string
    sp: string
    cp: string
}

export const EMPTY_COINS: CoinAmounts = { gp: '', sp: '', cp: '' }

/** 1 gp = 10 sp = 100 cp. Returns the total in GP, rounded to the nearest copper. */
export function coinsToGP({ gp, sp, cp }: CoinAmounts): number {
    const total = (parseFloat(gp) || 0) + (parseFloat(sp) || 0) / 10 + (parseFloat(cp) || 0) / 100
    return Math.round(total * 100) / 100
}

/** Splits a GP value into whole gold / silver / copper pieces for editing. */
export function gpToCoins(valueGP: number): CoinAmounts {
    const totalCp = Math.round(valueGP * 100)
    const gp = Math.floor(totalCp / 100)
    const sp = Math.floor((totalCp % 100) / 10)
    const cp = totalCp % 10
    return { gp: String(gp), sp: String(sp), cp: String(cp) }
}

/** Readable label for a coin total, e.g. "12 gp, 5 sp". */
export function formatCoins(coins: CoinAmounts): string {
    const parts = (['gp', 'sp', 'cp'] as const)
        .map((k) => ({ k, n: parseFloat(coins[k]) || 0 }))
        .filter(({ n }) => n > 0)
        .map(({ k, n }) => `${n} ${k}`)
    return parts.length > 0 ? parts.join(', ') : 'Coins'
}

interface CoinFieldsProps {
    coins: CoinAmounts
    onChange: (coins: CoinAmounts) => void
}

export function CoinFields({ coins, onChange }: CoinFieldsProps) {
    const labels = { gp: 'Gold', sp: 'Silver', cp: 'Copper' } as const
    return (
        <div className="grid grid-cols-3 gap-3">
            {(['gp', 'sp', 'cp'] as const).map((k) => (
                <div key={k} className="space-y-1.5">
                    <label className="text-xs font-medium">{labels[k]} ({k})</label>
                    <Input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={coins[k]}
                        onChange={(e) => onChange({ ...coins, [k]: e.target.value })}
                        className="font-mono"
                    />
                </div>
            ))}
        </div>
    )
}
