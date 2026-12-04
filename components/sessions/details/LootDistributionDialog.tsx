'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useMutation } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { Doc, Id } from '@/convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog'
import { Ban, Loader2, RotateCcw, SlidersHorizontal, Users, Package } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { computeLootShares, type LootDistribution, type LootDistributionItem } from '@/convex/lootDistribution'

interface LootDistributionDialogProps {
    sessionId: Id<'sessions'>
    loot: (LootDistributionItem & { name: string })[]
    characters: Doc<'characters'>[]
    distribution?: LootDistribution
    trigger: ReactNode
}

const PERCENT_PRESETS = [100, 75, 50, 25]

const formatGP = (val: number) => `${(Math.round(val * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} GP`

export default function LootDistributionDialog({ sessionId, loot, characters, distribution, trigger }: LootDistributionDialogProps) {
    const setLootDistribution = useMutation(api.sessions.setLootDistribution)

    const [open, setOpen] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [excluded, setExcluded] = useState<Set<string>>(new Set())
    const [weights, setWeights] = useState<Record<string, number>>({})
    const [itemExclusions, setItemExclusions] = useState<Record<string, Set<string>>>({})
    const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set())
    const [bulkCharacterId, setBulkCharacterId] = useState('')

    const characterIds = useMemo(() => characters.map((c) => c._id as string), [characters])

    const loadFromSession = () => {
        setExcluded(new Set(distribution?.excludedCharacters ?? []))
        setWeights(Object.fromEntries((distribution?.characterWeights ?? []).map((w) => [w.characterId, w.percent])))
        setItemExclusions(Object.fromEntries((distribution?.itemExclusions ?? []).map((e) => [e.lootId, new Set(e.characterIds)])))
        setSelectedItems(new Set())
        setBulkCharacterId(characterIds[0] ?? '')
    }

    const draft: LootDistribution = useMemo(() => ({
        excludedCharacters: [...excluded],
        characterWeights: Object.entries(weights).map(([characterId, percent]) => ({ characterId, percent })),
        itemExclusions: Object.entries(itemExclusions).map(([lootId, ids]) => ({ lootId, characterIds: [...ids] })),
    }), [excluded, weights, itemExclusions])

    const preview = useMemo(() => computeLootShares(loot, characterIds, draft), [loot, characterIds, draft])

    const toggleSet = <T,>(set: Set<T>, value: T, on: boolean) => {
        const next = new Set(set)
        if (on) next.add(value)
        else next.delete(value)
        return next
    }

    const setItemExcluded = (lootId: string, characterId: string, on: boolean) => {
        setItemExclusions((prev) => ({ ...prev, [lootId]: toggleSet(prev[lootId] ?? new Set<string>(), characterId, on) }))
    }

    const applyBulk = (on: boolean) => {
        if (!bulkCharacterId || selectedItems.size === 0) return
        setItemExclusions((prev) => {
            const next = { ...prev }
            for (const lootId of selectedItems) {
                next[lootId] = toggleSet(next[lootId] ?? new Set<string>(), bulkCharacterId, on)
            }
            return next
        })
    }

    const handleReset = () => {
        setExcluded(new Set())
        setWeights({})
        setItemExclusions({})
    }

    const handleSave = async () => {
        setIsSaving(true)
        try {
            await setLootDistribution({
                sessionId,
                excludedCharacters: (draft.excludedCharacters ?? []) as Id<'characters'>[],
                characterWeights: (draft.characterWeights ?? []).map((w) => ({
                    characterId: w.characterId as Id<'characters'>,
                    percent: w.percent,
                })),
                itemExclusions: (draft.itemExclusions ?? []).map((e) => ({
                    lootId: e.lootId,
                    characterIds: e.characterIds as Id<'characters'>[],
                })),
            })
            toast.success('Loot distribution saved')
            setOpen(false)
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Failed to save loot distribution')
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (next) loadFromSession(); setOpen(next) }}>
            <DialogTrigger asChild>{trigger}</DialogTrigger>
            <DialogContent className="sm:max-w-[640px] max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <SlidersHorizontal className="h-5 w-5 text-primary" />
                        Loot Distribution
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-5 py-2 text-sm">
                    <p className="text-xs text-muted-foreground">
                        By default everything is split equally. Exclude adventurers from the loot, give them a reduced share, or keep them out of specific items.
                        Items they are excluded from are split between the others.
                    </p>

                    <section className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" /> Adventurers
                        </h4>
                        <div className="space-y-1.5">
                            {characters.map((c) => {
                                const isExcluded = excluded.has(c._id)
                                const percent = weights[c._id] ?? 100
                                return (
                                    <div key={c._id} className={cn("flex items-center gap-2 flex-wrap rounded-md border border-border/40 bg-muted/20 px-2.5 py-1.5", isExcluded && "opacity-60")}>
                                        <span className="font-medium flex-1 min-w-[120px] truncate">{c.name}</span>
                                        <div className="flex items-center gap-1">
                                            {PERCENT_PRESETS.map((p) => (
                                                <Button
                                                    key={p}
                                                    type="button"
                                                    size="sm"
                                                    variant={percent === p && !isExcluded ? 'default' : 'outline'}
                                                    disabled={isExcluded}
                                                    onClick={() => setWeights((prev) => ({ ...prev, [c._id]: p }))}
                                                    className="h-6 px-1.5 text-[10px] cursor-pointer"
                                                >
                                                    {p}%
                                                </Button>
                                            ))}
                                            <Input
                                                type="number"
                                                min={0}
                                                max={100}
                                                disabled={isExcluded}
                                                value={percent}
                                                onChange={(e) => {
                                                    const n = Math.min(100, Math.max(0, Number(e.target.value) || 0))
                                                    setWeights((prev) => ({ ...prev, [c._id]: n }))
                                                }}
                                                className="h-6 w-14 px-1.5 text-xs"
                                            />
                                        </div>
                                        <span className="font-mono text-xs text-muted-foreground w-24 text-right">
                                            {formatGP(preview.shares[c._id] ?? 0)}
                                        </span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={isExcluded ? 'destructive' : 'outline'}
                                            onClick={() => setExcluded((prev) => toggleSet(prev, c._id as string, !isExcluded))}
                                            className="h-6 px-2 text-[10px] gap-1 cursor-pointer"
                                        >
                                            <Ban className="h-3 w-3" />
                                            {isExcluded ? 'Excluded' : 'Exclude'}
                                        </Button>
                                    </div>
                                )
                            })}
                        </div>
                    </section>

                    <section className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Package className="h-3.5 w-3.5" /> Items
                        </h4>
                        {loot.length === 0 ? (
                            <p className="text-xs text-muted-foreground italic">No loot entries yet.</p>
                        ) : (
                            <>
                                <div className="flex items-center gap-2 flex-wrap rounded-md border border-border/40 bg-muted/20 px-2.5 py-1.5">
                                    <span className="text-xs text-muted-foreground">With {selectedItems.size} selected:</span>
                                    <select
                                        value={bulkCharacterId}
                                        onChange={(e) => setBulkCharacterId(e.target.value)}
                                        className="bg-muted/40 border border-border/40 rounded-md px-2 py-1 text-xs"
                                    >
                                        {characters.map((c) => (
                                            <option key={c._id} value={c._id} className="bg-popover text-foreground">{c.name}</option>
                                        ))}
                                    </select>
                                    <Button type="button" size="sm" variant="outline" disabled={selectedItems.size === 0} onClick={() => applyBulk(true)} className="h-6 px-2 text-[10px] cursor-pointer">Exclude</Button>
                                    <Button type="button" size="sm" variant="outline" disabled={selectedItems.size === 0} onClick={() => applyBulk(false)} className="h-6 px-2 text-[10px] cursor-pointer">Include</Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => setSelectedItems(selectedItems.size === loot.length ? new Set() : new Set(loot.map((i) => i.id)))}
                                        className="h-6 px-2 text-[10px] ml-auto cursor-pointer"
                                    >
                                        {selectedItems.size === loot.length ? 'Select none' : 'Select all'}
                                    </Button>
                                </div>
                                <div className="space-y-1.5">
                                    {loot.map((item) => {
                                        const itemExcluded = itemExclusions[item.id] ?? new Set<string>()
                                        return (
                                            <div key={item.id} className="rounded-md border border-border/40 bg-muted/20 px-2.5 py-1.5 space-y-1.5">
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <Checkbox
                                                        checked={selectedItems.has(item.id)}
                                                        onCheckedChange={(checked) => setSelectedItems((prev) => toggleSet(prev, item.id, checked === true))}
                                                    />
                                                    <span className="font-medium truncate">{item.name}</span>
                                                </label>
                                                <div className="flex items-center gap-1 flex-wrap pl-6">
                                                    {characters.map((c) => {
                                                        const out = excluded.has(c._id) || itemExcluded.has(c._id)
                                                        return (
                                                            <button
                                                                key={c._id}
                                                                type="button"
                                                                disabled={excluded.has(c._id)}
                                                                onClick={() => setItemExcluded(item.id, c._id, !itemExcluded.has(c._id))}
                                                                title={out ? `Include ${c.name}` : `Exclude ${c.name}`}
                                                                className={cn(
                                                                    "px-1.5 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed",
                                                                    out
                                                                        ? "border-destructive/40 bg-destructive/10 text-destructive line-through"
                                                                        : "border-border/40 bg-muted/40 text-muted-foreground hover:bg-muted/70"
                                                                )}
                                                            >
                                                                {c.name}
                                                            </button>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </>
                        )}
                    </section>

                    <div className="rounded-lg border border-border/40 bg-muted/20 p-3 text-xs flex justify-between">
                        <span className="text-muted-foreground">Total session loot</span>
                        <span className="font-mono font-medium">{formatGP(preview.totalValue)}</span>
                    </div>
                </div>

                <DialogFooter className="gap-2 sm:gap-0">
                    <Button type="button" variant="ghost" size="sm" onClick={handleReset} className="mr-auto gap-1 text-muted-foreground cursor-pointer">
                        <RotateCcw className="h-3.5 w-3.5" /> Reset to equal split
                    </Button>
                    <Button onClick={handleSave} disabled={isSaving} className="cursor-pointer">
                        {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
                        Save Distribution
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
