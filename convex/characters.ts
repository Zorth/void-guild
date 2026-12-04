import { query, mutation, internalMutation, QueryCtx, MutationCtx } from './_generated/server'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { Id } from './_generated/dataModel'
import { isAdmin, isMember } from './roles'
import { formatUserDisplayName } from './users'
import { getUserWorldStreaksMap } from './worlds'
import { computeEffectiveLevel } from './sessions'

export const listCharacters = query({
  args: {},
  handler: async (ctx) => {
    const user = await ctx.auth.getUserIdentity()
    if (!user) {
      return null
    }

    const memberStatus = await isMember(ctx, user.subject)

    const characters = await ctx.db
      .query('characters')
      .withIndex('by_userId', (q) => q.eq('userId', user.subject))
      .collect()
    
    return characters
      .map((c) => ({ ...c, isMember: memberStatus }))
      .sort((a, b) => (b.lvl * 1000 + b.xp) - (a.lvl * 1000 + a.xp))
  },
})

export const listCharactersByUserId = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const memberStatus = await isMember(ctx, args.userId)

    const characters = await ctx.db
      .query('characters')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .collect()
    
    return characters
      .map((c) => ({ ...c, isMember: memberStatus }))
      .sort((a, b) => (b.lvl * 1000 + b.xp) - (a.lvl * 1000 + a.xp))
  },
})

export const listCharactersByUserIds = query({
  args: { userIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) return []

    const userIds = Array.from(new Set(args.userIds)).slice(0, 100)
    const perUser = await Promise.all(
      userIds.map((userId) =>
        ctx.db
          .query('characters')
          .withIndex('by_userId', (q) => q.eq('userId', userId))
          .take(100)
      )
    )
    return perUser.flat()
  },
})

export const listAllCharacters = query({
  args: {},
  handler: async (ctx) => {
    const isAdminUser = await isAdmin(ctx)
    if (!isAdminUser) {
      throw new Error('Only admins can list all characters')
    }
    const characters = await ctx.db.query('characters').collect()
    
    // Fetch user details for each character
    const userIds = Array.from(new Set(characters.map((c) => c.userId)))
    const usersMap = new Map<string, any>()
    await Promise.all(
      userIds.map(async (uId) => {
        const u = await ctx.db
          .query('users')
          .withIndex('by_userId', (q) => q.eq('userId', uId))
          .first()
        if (u) usersMap.set(uId, u)
      })
    )

    const charactersWithOwners = characters.map((c) => {
      const owner = usersMap.get(c.userId)
      const ownerName = owner ? (owner.name || owner.username || owner.email || 'Unknown User') : 'Unknown User'
      return {
        ...c,
        ownerName,
        ownerUsername: owner?.username || null,
        ownerEmail: owner?.email || null,
        isMember: Boolean(owner?.isMember || owner?.isAdmin),
      }
    })

    return charactersWithOwners.sort((a, b) => a.name.localeCompare(b.name))
  },
})

export const listAllCharactersPublic = query({
  args: {},
  handler: async (ctx) => {
    const characters = await ctx.db.query('characters').collect()
    return characters
  },
})

export const listGuildmasters = query({
  args: {},
  handler: async (ctx) => {
    const guildmasters = await ctx.db
      .query('characters')
      .withIndex('by_rank', (q) => q.eq('rank', 'guildmaster'))
      .collect()
    return guildmasters.sort((a, b) => a.name.localeCompare(b.name))
  },
})

const CHARACTER_RANKS_KEY = 'characterRanks'

/**
 * Reads the precomputed ranking (see refreshCharacterRanks) instead of scanning every character,
 * so this subscription only re-runs when the ranking itself changes.
 */
export const getCharacterLeaderboardRanks = query({
  args: {},
  handler: async (ctx) => {
    const cache = await ctx.db
      .query('leaderboardCache')
      .withIndex('by_key', (q) => q.eq('key', CHARACTER_RANKS_KEY))
      .first()
    const ranks: Record<string, number> = {}
    cache?.orderedCharacterIds.forEach((id, index) => {
      ranks[id] = index + 1
    })
    return ranks
  },
})

/** Cron-driven: recompute the character ranking and only write when the order actually changed. */
export const refreshCharacterRanks = internalMutation({
  args: {},
  handler: async (ctx) => {
    const characters = await ctx.db.query('characters').take(8192)
    const orderedCharacterIds = characters
      .sort((a, b) => b.lvl - a.lvl || (b.xp ?? 0) - (a.xp ?? 0))
      .map((c) => c._id)

    const cache = await ctx.db
      .query('leaderboardCache')
      .withIndex('by_key', (q) => q.eq('key', CHARACTER_RANKS_KEY))
      .first()

    if (!cache) {
      await ctx.db.insert('leaderboardCache', { key: CHARACTER_RANKS_KEY, orderedCharacterIds })
      return
    }
    const unchanged =
      cache.orderedCharacterIds.length === orderedCharacterIds.length &&
      cache.orderedCharacterIds.every((id, i) => id === orderedCharacterIds[i])
    if (!unchanged) await ctx.db.patch(cache._id, { orderedCharacterIds })
  },
})

export const getCharactersByIds = query({
  args: { ids: v.array(v.id('characters')) },
  handler: async (ctx, args) => {
    const characters = await Promise.all(args.ids.map((id) => ctx.db.get(id)))
    const validChars = characters.filter((c) => c !== null)

    const userIds = Array.from(new Set(validChars.map((c) => c.userId)))
    const userMap = new Map<string, boolean>()
    await Promise.all(
      userIds.map(async (uId) => {
        const isMem = await isMember(ctx, uId)
        userMap.set(uId, isMem)
      })
    )

    return validChars.map((c) => ({
      ...c,
      isMember: userMap.get(c.userId) ?? false,
    }))
  },
})

export const getCharacterPerceptions = query({
  args: { characterIds: v.array(v.id('characters')) },
  handler: async (ctx, args) => {
    const result: Record<string, { bonus: number; proficiency?: string; vision?: 'normal' | 'low-light' | 'darkvision' }> = {}

    await Promise.all(
      args.characterIds.map(async (charId) => {
        const details = await ctx.db
          .query('characterDetails')
          .withIndex('by_characterId', (q) => q.eq('characterId', charId))
          .first()

        if (details?.saves?.perception) {
          result[charId] = {
            bonus: details.saves.perception.bonus,
            proficiency: details.saves.perception.proficiency,
            vision: details.saves.perception.vision || details.vision || 'normal',
          }
        }
      })
    )

    return result
  },
})

export const getPartyCharacterDetails = query({
  args: { characterIds: v.array(v.id('characters')) },
  handler: async (ctx, args) => {
    const result: Record<string, any> = {}

    await Promise.all(
      args.characterIds.map(async (charId) => {
        const details = await ctx.db
          .query('characterDetails')
          .withIndex('by_characterId', (q) => q.eq('characterId', charId))
          .first()

        if (details) {
          // Sanitize hitPoints to guarantee no NaN values reach the client
          let sanitizedHp = details.hitPoints
          if (sanitizedHp) {
            const rawMax = typeof sanitizedHp.max === 'number' && !isNaN(sanitizedHp.max) ? sanitizedHp.max : 20
            const maxHp = Math.max(1, rawMax)
            const currentHp = typeof sanitizedHp.current === 'number' && !isNaN(sanitizedHp.current)
              ? sanitizedHp.current
              : maxHp
            const tempHp = typeof sanitizedHp.temporary === 'number' && !isNaN(sanitizedHp.temporary)
              ? sanitizedHp.temporary
              : 0

            sanitizedHp = {
              ...sanitizedHp,
              max: maxHp,
              current: currentHp,
              temporary: tempHp,
            }
          }

          result[charId] = {
            ...details,
            hitPoints: sanitizedHp,
          }
        }
      })
    )

    return result
  },
})

export const updateCharacterPerception = mutation({
  args: {
    characterId: v.id('characters'),
    bonus: v.number(),
    vision: v.optional(v.union(v.literal('normal'), v.literal('low-light'), v.literal('darkvision'))),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const character = await ctx.db.get(args.characterId)
    if (!character) {
      throw new Error('Character not found')
    }

    const isAdminUser = await isAdmin(ctx)
    const isCharOwner = character.userId === identity.subject

    if (!isAdminUser && !isCharOwner) {
      const activeSessions = await ctx.db
        .query('sessions')
        .withIndex('by_locked', (q) => q.eq('locked', false))
        .collect()

      const isGmOfAttendingSession = activeSessions.some(
        (s) => s.owner === identity.subject && s.characters?.includes(args.characterId)
      )

      if (!isGmOfAttendingSession) {
        throw new Error('Unauthorized to update character perception')
      }
    }

    const existingDetails = await ctx.db
      .query('characterDetails')
      .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
      .first()

    if (existingDetails) {
      const currentSaves = existingDetails.saves || {}
      const currentPerception = currentSaves.perception || { bonus: 0 }
      const newVision = args.vision ?? currentPerception.vision ?? existingDetails.vision ?? 'normal'

      if (currentPerception.bonus === args.bonus && currentPerception.vision === newVision) {
        return { success: true }
      }

      await ctx.db.patch(existingDetails._id, {
        vision: newVision,
        saves: {
          ...currentSaves,
          perception: {
            ...currentPerception,
            bonus: args.bonus,
            vision: newVision,
          },
        },
      })
    } else {
      const newVision = args.vision || 'normal'
      await ctx.db.insert('characterDetails', {
        characterId: args.characterId,
        system: character.system === 'DnD' ? 'DnD' : 'PF2e',
        name: character.name,
        level: character.lvl,
        vision: newVision,
        saves: {
          perception: {
            bonus: args.bonus,
            vision: newVision,
          },
        },
        lastSyncedAt: Date.now(),
      })
    }

    return { success: true }
  },
})

export const updatePartyCharacterStats = mutation({
  args: {
    characterId: v.id('characters'),
    hitPoints: v.optional(
      v.object({
        max: v.number(),
        current: v.number(),
        temporary: v.number(),
        dieSize: v.optional(v.number()),
        ancestryHP: v.optional(v.number()),
        classHP: v.optional(v.number()),
        bonusHP: v.optional(v.number()),
      })
    ),
    armorClass: v.optional(
      v.object({
        total: v.number(),
        shieldBonus: v.optional(v.number()),
        unarmoredProf: v.optional(v.number()),
        equippedArmorName: v.optional(v.string()),
        shieldHardness: v.optional(v.number()),
        shieldCurrentHP: v.optional(v.number()),
        shieldMaxHP: v.optional(v.number()),
      })
    ),
    abilities: v.optional(
      v.object({
        str: v.number(),
        dex: v.number(),
        con: v.number(),
        int: v.number(),
        wis: v.number(),
        cha: v.number(),
      })
    ),
    saves: v.optional(
      v.object({
        fortitude: v.optional(
          v.object({
            bonus: v.number(),
            proficiency: v.optional(
              v.union(
                v.literal('U'),
                v.literal('T'),
                v.literal('E'),
                v.literal('M'),
                v.literal('L')
              )
            ),
            profValue: v.optional(v.number()),
            itemBonus: v.optional(v.number()),
          })
        ),
        reflex: v.optional(
          v.object({
            bonus: v.number(),
            proficiency: v.optional(
              v.union(
                v.literal('U'),
                v.literal('T'),
                v.literal('E'),
                v.literal('M'),
                v.literal('L')
              )
            ),
            profValue: v.optional(v.number()),
            itemBonus: v.optional(v.number()),
          })
        ),
        will: v.optional(
          v.object({
            bonus: v.number(),
            proficiency: v.optional(
              v.union(
                v.literal('U'),
                v.literal('T'),
                v.literal('E'),
                v.literal('M'),
                v.literal('L')
              )
            ),
            profValue: v.optional(v.number()),
            itemBonus: v.optional(v.number()),
          })
        ),
        perception: v.optional(
          v.object({
            bonus: v.number(),
            proficiency: v.optional(
              v.union(
                v.literal('U'),
                v.literal('T'),
                v.literal('E'),
                v.literal('M'),
                v.literal('L')
              )
            ),
            profValue: v.optional(v.number()),
            itemBonus: v.optional(v.number()),
            vision: v.optional(
              v.union(
                v.literal('normal'),
                v.literal('low-light'),
                v.literal('darkvision')
              )
            ),
          })
        ),
      })
    ),
    skills: v.optional(
      v.record(
        v.string(),
        v.object({
          name: v.string(),
          modifier: v.number(),
          proficiency: v.optional(
            v.union(
              v.literal('U'),
              v.literal('T'),
              v.literal('E'),
              v.literal('M'),
              v.literal('L')
            )
          ),
          ability: v.optional(v.string()),
          isLore: v.optional(v.boolean()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const character = await ctx.db.get(args.characterId)
    if (!character) {
      throw new Error('Character not found')
    }

    const isAdminUser = await isAdmin(ctx)
    const isCharOwner = character.userId === identity.subject

    if (!isAdminUser && !isCharOwner) {
      const activeSessions = await ctx.db
        .query('sessions')
        .withIndex('by_locked', (q) => q.eq('locked', false))
        .collect()

      const isGmOfAttendingSession = activeSessions.some(
        (s) => s.owner === identity.subject && s.characters?.includes(args.characterId)
      )

      if (!isGmOfAttendingSession) {
        throw new Error('Unauthorized to update character stats')
      }
    }

    const existingDetails = await ctx.db
      .query('characterDetails')
      .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
      .first()

    const patchPayload: Record<string, any> = {
      lastSyncedAt: Date.now(),
    }
    if (args.hitPoints !== undefined) patchPayload.hitPoints = args.hitPoints
    if (args.armorClass !== undefined) patchPayload.armorClass = args.armorClass
    if (args.abilities !== undefined) patchPayload.abilities = args.abilities
    if (args.saves !== undefined) {
      patchPayload.saves = args.saves
      if (args.saves.perception?.vision) {
        patchPayload.vision = args.saves.perception.vision
      }
    }
    if (args.skills !== undefined) patchPayload.skills = args.skills

    if (existingDetails) {
      await ctx.db.patch(existingDetails._id, patchPayload)
    } else {
      await ctx.db.insert('characterDetails', {
        characterId: args.characterId,
        system: character.system === 'DnD' ? 'DnD' : 'PF2e',
        name: character.name,
        level: character.lvl,
        lastSyncedAt: Date.now(),
        ...patchPayload,
      })
    }

    return { success: true }
  },
})

export const importCharacterSheet = mutation({
  args: {
    characterId: v.id('characters'),
    build: v.any(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const char = await ctx.db.get(args.characterId)
    if (!char) {
      throw new Error('Character not found')
    }

    const isAdminUser = await isAdmin(ctx)
    if (char.userId !== identity.subject && !isAdminUser) {
      throw new Error('Unauthorized: You do not own this character')
    }

    const rawBuild = args.build?.build || args.build?.character || args.build
    if (!rawBuild || typeof rawBuild !== 'object') {
      throw new Error('Invalid Pathbuilder build object')
    }

    // 1. Normalize Abilities
    let normalizedAbilities = undefined
    if (rawBuild.abilities && typeof rawBuild.abilities === 'object') {
      normalizedAbilities = {
        str: Number(rawBuild.abilities.str) || 10,
        dex: Number(rawBuild.abilities.dex) || 10,
        con: Number(rawBuild.abilities.con) || 10,
        int: Number(rawBuild.abilities.int) || 10,
        wis: Number(rawBuild.abilities.wis) || 10,
        cha: Number(rawBuild.abilities.cha) || 10,
      }
    }

    // 2. Normalize Hit Points
    let normalizedHitPoints = undefined
    if (rawBuild.attributes) {
      const bAttrs = rawBuild.attributes
      const conMod = normalizedAbilities ? Math.floor((normalizedAbilities.con - 10) / 2) : 0
      const charLvl = Number(rawBuild.level) || char.lvl || 1
      const calcMax =
        (Number(bAttrs.ancestryhp) || 0) +
        ((Number(bAttrs.classhp) || 8) + conMod + (Number(bAttrs.bonushpperlevel) || 0)) * charLvl +
        (Number(bAttrs.bonushp) || 0)
      const maxHp = Number(bAttrs.hp) || Number(rawBuild.hp) || calcMax || 20
      const parsedCurrentHp = rawBuild.currentHp !== undefined && rawBuild.currentHp !== null && !isNaN(Number(rawBuild.currentHp))
        ? Number(rawBuild.currentHp)
        : maxHp
      normalizedHitPoints = {
        max: maxHp,
        current: parsedCurrentHp,
        temporary: Number(rawBuild.tempHp) || 0,
        dieSize: undefined,
        ancestryHP: bAttrs.ancestryhp !== undefined ? Number(bAttrs.ancestryhp) : undefined,
        classHP: bAttrs.classhp !== undefined ? Number(bAttrs.classhp) : undefined,
        bonusHP: bAttrs.bonushp !== undefined ? Number(bAttrs.bonushp) : undefined,
      }
    }

    // 3. Normalize Armor Class
    let normalizedArmorClass = undefined
    const acTotalVal = Number(rawBuild.acTotal?.acTotal) || Number(rawBuild.ac) || Number(rawBuild.attributes?.acTotal) || 10
    const shieldBonusVal = rawBuild.acTotal?.shieldBonus ? Number(rawBuild.acTotal.shieldBonus) : undefined
    let equippedArmorName: string | undefined = undefined
    if (Array.isArray(rawBuild.armor)) {
      const wornArmor = rawBuild.armor.find((a: any) => a && (a.worn === true || a.worn === 'true'))
      if (wornArmor) {
        equippedArmorName = wornArmor.display || wornArmor.name || undefined
      }
    }
    normalizedArmorClass = {
      total: acTotalVal,
      shieldBonus: shieldBonusVal,
      unarmoredProf: undefined,
      equippedArmorName,
      shieldHardness: undefined,
      shieldCurrentHP: undefined,
      shieldMaxHP: undefined,
    }

    // 4. Normalize Saves
    let normalizedSaves: Record<string, any> | undefined = undefined
    if (rawBuild.proficiencies) {
      const charLvl = Number(rawBuild.level) || char.lvl || 1
      const toProfCode = (v: number): 'U' | 'T' | 'E' | 'M' | 'L' =>
        v === 8 ? 'L' : v === 6 ? 'M' : v === 4 ? 'E' : v === 2 ? 'T' : 'U'
      const calcSaveBonus = (profVal: number, abilityMod: number) => {
        if (profVal === 0) return abilityMod
        return charLvl + profVal + abilityMod
      }
      const conMod = normalizedAbilities ? Math.floor((normalizedAbilities.con - 10) / 2) : 0
      const dexMod = normalizedAbilities ? Math.floor((normalizedAbilities.dex - 10) / 2) : 0
      const wisMod = normalizedAbilities ? Math.floor((normalizedAbilities.wis - 10) / 2) : 0
      const p = rawBuild.proficiencies
      normalizedSaves = {
        fortitude: {
          bonus: calcSaveBonus(Number(p.fortitude) || 0, conMod),
          proficiency: toProfCode(Number(p.fortitude) || 0),
          profValue: Number(p.fortitude) || 0,
        },
        reflex: {
          bonus: calcSaveBonus(Number(p.reflex) || 0, dexMod),
          proficiency: toProfCode(Number(p.reflex) || 0),
          profValue: Number(p.reflex) || 0,
        },
        will: {
          bonus: calcSaveBonus(Number(p.will) || 0, wisMod),
          proficiency: toProfCode(Number(p.will) || 0),
          profValue: Number(p.will) || 0,
        },
        perception: {
          bonus: calcSaveBonus(Number(p.perception) || 0, wisMod),
          proficiency: toProfCode(Number(p.perception) || 0),
          profValue: Number(p.perception) || 0,
        },
      }
    }

    // 5. Normalize Skills
    let normalizedSkills: Record<string, any> | undefined = undefined
    if (rawBuild.proficiencies) {
      const charLvl = Number(rawBuild.level) || char.lvl || 1
      const toProfCode = (v: number): 'U' | 'T' | 'E' | 'M' | 'L' =>
        v === 8 ? 'L' : v === 6 ? 'M' : v === 4 ? 'E' : v === 2 ? 'T' : 'U'
      const SKILL_ABILITIES: Record<string, 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'> = {
        acrobatics: 'dex',
        arcana: 'int',
        athletics: 'str',
        crafting: 'int',
        deception: 'cha',
        diplomacy: 'cha',
        intimidation: 'cha',
        medicine: 'wis',
        nature: 'wis',
        occultism: 'int',
        performance: 'cha',
        religion: 'wis',
        society: 'int',
        stealth: 'dex',
        survival: 'wis',
        thievery: 'dex',
      }
      normalizedSkills = {}
      for (const [sKey, abKey] of Object.entries(SKILL_ABILITIES)) {
        const profVal = rawBuild.proficiencies[sKey]
        if (profVal !== undefined) {
          const abScore = normalizedAbilities ? normalizedAbilities[abKey] : 10
          const abMod = Math.floor(((abScore || 10) - 10) / 2)
          const bonus = Number(profVal) === 0 ? abMod : charLvl + Number(profVal) + abMod
          const capName = sKey.charAt(0).toUpperCase() + sKey.slice(1)
          normalizedSkills[capName] = {
            name: capName,
            modifier: bonus,
            proficiency: toProfCode(Number(profVal)),
            ability: abKey,
            isLore: false,
          }
        }
      }
      if (Array.isArray(rawBuild.lores)) {
        for (const loreItem of rawBuild.lores) {
          const loreName = Array.isArray(loreItem)
            ? loreItem[0]
            : typeof loreItem === 'string'
            ? loreItem
            : loreItem?.name
          const profVal = Array.isArray(loreItem) ? loreItem[1] : loreItem?.prof || 2
          if (loreName) {
            const intMod = normalizedAbilities ? Math.floor(((normalizedAbilities.int || 10) - 10) / 2) : 0
            const bonus = Number(profVal) === 0 ? intMod : charLvl + (Number(profVal) || 2) + intMod
            normalizedSkills[loreName] = {
              name: String(loreName),
              modifier: bonus,
              proficiency: toProfCode(Number(profVal) || 2),
              ability: 'int',
              isLore: true,
            }
          }
        }
      }
    }

    // 6. Normalize Money
    let normalizedMoney = undefined
    if (rawBuild.money && typeof rawBuild.money === 'object') {
      const cp = Number(rawBuild.money.cp) || 0
      const sp = Number(rawBuild.money.sp) || 0
      const gp = Number(rawBuild.money.gp) || 0
      const pp = Number(rawBuild.money.pp) || 0
      normalizedMoney = {
        cp,
        sp,
        gp,
        pp,
        totalInGold: Math.round((gp + pp * 10 + sp / 10 + cp / 100) * 100) / 100,
      }
    }

    // 7. Normalize Gear
    let normalizedGear: any = undefined
    const weapons: any[] = []
    if (Array.isArray(rawBuild.weapons)) {
      for (const w of rawBuild.weapons) {
        if (!w) continue
        const wName = typeof w === 'string' ? w : Array.isArray(w) ? w[0] : w.display || w.name || w[0]
        const qty =
          typeof w === 'object' && !Array.isArray(w) && w.qty
            ? Number(w.qty) || 1
            : Array.isArray(w) && typeof w[1] === 'number'
            ? w[1]
            : 1
        if (wName) {
          weapons.push({
            name: String(wName),
            die: typeof w === 'object' && !Array.isArray(w) ? w.die : undefined,
            damageType: typeof w === 'object' && !Array.isArray(w) ? w.damageType : undefined,
            attackBonus: typeof w === 'object' && !Array.isArray(w) && typeof w.attack === 'number' ? w.attack : undefined,
            potency: typeof w === 'object' && !Array.isArray(w) && typeof w.pot === 'number' ? w.pot : undefined,
            striking: typeof w === 'object' && !Array.isArray(w) && w.str ? String(w.str) : null,
            runes: typeof w === 'object' && !Array.isArray(w) && Array.isArray(w.runes) ? w.runes.map(String) : [],
            traits: typeof w === 'object' && !Array.isArray(w) && Array.isArray(w.traits) ? w.traits.map(String) : [],
            qty,
          })
        }
      }
    }

    const armor: any[] = []
    if (Array.isArray(rawBuild.armor)) {
      for (const a of rawBuild.armor) {
        if (!a) continue
        const aName = a.display || a.name
        if (aName) {
          armor.push({
            name: String(aName),
            acBonus: typeof a.acBonus === 'number' ? a.acBonus : undefined,
            potency: typeof a.pot === 'number' ? a.pot : undefined,
            resilient: a.res ? String(a.res) : undefined,
            runes: Array.isArray(a.runes) ? a.runes.map(String) : [],
            worn: Boolean(a.worn),
            qty: Number(a.qty) || 1,
          })
        }
      }
    }

    const equipment: any[] = []
    if (Array.isArray(rawBuild.equipment)) {
      for (const item of rawBuild.equipment) {
        if (!item) continue
        const itemName = typeof item === 'string' ? item : Array.isArray(item) ? item[0] : item.name || item[0]
        const qty =
          typeof item === 'object' && !Array.isArray(item) && item.qty
            ? Number(item.qty) || 1
            : Array.isArray(item) && typeof item[1] === 'number'
            ? item[1]
            : 1
        if (itemName) {
          equipment.push({ name: String(itemName), qty })
        }
      }
    }
    normalizedGear = { weapons, armor, equipment }

    // 8. Build Summary
    const featsList = Array.isArray(rawBuild.feats)
      ? rawBuild.feats
          .map((f: any) => (Array.isArray(f) ? f[0] : typeof f === 'string' ? f : f?.name))
          .filter(Boolean)
          .map(String)
      : []
    const specialsList = Array.isArray(rawBuild.specials) ? rawBuild.specials.filter(Boolean).map(String) : []
    const languagesList = Array.isArray(rawBuild.languages) ? rawBuild.languages.filter(Boolean).map(String) : []

    const buildSummary = {
      feats: featsList,
      specials: specialsList,
      languages: languagesList,
    }

    const hasDarkvision = specialsList.some((s: string) => /darkvision/i.test(s)) || featsList.some((f: string) => /darkvision/i.test(f))
    const hasLowLight = specialsList.some((s: string) => /low-light/i.test(s)) || featsList.some((f: string) => /low-light/i.test(f))
    const detectedVision: 'normal' | 'low-light' | 'darkvision' = hasDarkvision ? 'darkvision' : hasLowLight ? 'low-light' : 'normal'
    if (normalizedSaves?.perception) {
      normalizedSaves.perception.vision = detectedVision
    }

    // Existing characterDetails
    const existing = await ctx.db
      .query('characterDetails')
      .withIndex('by_characterId', (q) => q.eq('characterId', args.characterId))
      .first()

    const now = Date.now()
    // Do NOT save pathbuilderId to character per user request ("the id isn't linked to a character so don't save it")
    const detailsRecord = {
      characterId: args.characterId,
      system: (rawBuild.system as string) || existing?.system || 'PF2e',
      name: (rawBuild.name as string) || existing?.name || char.name,
      level: Number(rawBuild.level) || existing?.level || char.lvl,
      xp: Number(rawBuild.xp) || existing?.xp || char.xp,
      ancestry: (rawBuild.ancestry as string) || existing?.ancestry || char.ancestry,
      heritage: (rawBuild.heritage as string) || existing?.heritage,
      background: (rawBuild.background as string) || existing?.background,
      class: (rawBuild.class as string) || existing?.class || char.class,
      dualClass: rawBuild.dualClass !== undefined ? (rawBuild.dualClass as string | null) : existing?.dualClass,
      keyAbility: (rawBuild.keyability as any) || existing?.keyAbility,
      alignment: (rawBuild.alignment as string) || existing?.alignment,
      deity: (rawBuild.deity as string) || existing?.deity,
      size: typeof rawBuild.size === 'string' ? rawBuild.size : rawBuild.sizeName || existing?.size,
      speed: Number(rawBuild.attributes?.speed) || existing?.speed,
      hitPoints: normalizedHitPoints ?? existing?.hitPoints,
      armorClass: normalizedArmorClass ?? existing?.armorClass,
      saves: normalizedSaves ?? existing?.saves,
      abilities: normalizedAbilities ?? existing?.abilities,
      vision: detectedVision || existing?.vision || 'normal',
      skills: normalizedSkills ?? existing?.skills,
      money: normalizedMoney ?? existing?.money,
      gear: normalizedGear ?? existing?.gear,
      buildSummary: buildSummary ?? existing?.buildSummary,
      rawExport: rawBuild,
      lastSyncedAt: now,
    }

    if (existing) {
      await ctx.db.patch(existing._id, detailsRecord)
    } else {
      await ctx.db.insert('characterDetails', detailsRecord)
    }

    // Optionally update character ancestry / class if available and different
    const charProfilePatch: { ancestry?: string; class?: string } = {}
    if (rawBuild.ancestry && rawBuild.ancestry !== char.ancestry) {
      charProfilePatch.ancestry = String(rawBuild.ancestry)
    }
    if (rawBuild.class && rawBuild.class !== char.class) {
      charProfilePatch.class = String(rawBuild.class)
    }
    if (Object.keys(charProfilePatch).length > 0) {
      await ctx.db.patch(args.characterId, charProfilePatch)
    }

    return {
      success: true,
      characterName: rawBuild.name || char.name,
      money: normalizedMoney,
      lastSyncedAt: now,
    }
  },
})


async function assertUniqueCharacterName(
  ctx: MutationCtx,
  name: string,
  excludeCharacterId?: Id<'characters'>
) {
  const trimmed = name.trim()
  if (!trimmed) {
    throw new Error('Character name cannot be empty.')
  }
  const allCharacters = await ctx.db.query('characters').collect()
  const exists = allCharacters.some(
    (c) =>
      (!excludeCharacterId || c._id !== excludeCharacterId) &&
      c.name.trim().toLowerCase() === trimmed.toLowerCase()
  )
  if (exists) {
    throw new Error(`A character named "${trimmed}" already exists. Please choose a unique name.`)
  }
}

export const createCharacter = mutation({
  args: {
    name: v.string(),
    ancestry: v.optional(v.string()),
    class: v.optional(v.string()),
    originWorld: v.optional(v.string()),
    websiteLink: v.optional(v.string()),
    system: v.union(v.literal('PF'), v.literal('DnD')),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity()
    if (!user) {
      throw new Error('Not authenticated')
    }
    const trimmedName = args.name.trim()
    await assertUniqueCharacterName(ctx, trimmedName)

    const system = args.system || 'PF'
    const lvl = system === 'DnD' ? 3 : 1
    const characterId = await ctx.db.insert('characters', {
      name: trimmedName,
      ancestry: args.ancestry,
      class: args.class,
      originWorld: args.originWorld?.trim() || undefined,
      websiteLink: args.websiteLink,
      userId: user.subject,
      lvl,
      xp: 0,
      rank: 'none',
      system,
    })

    await ctx.scheduler.runAfter(0, internal.activity.logActivity, {
        type: 'character_created',
        message: `{user} created a new character: ${trimmedName}!`,
        userId: user.subject,
        metadata: { characterId, name: trimmedName }
    })
  },
})

const COSMETIC_ACHIEVEMENT_REQUIREMENTS: Record<string, string> = {
  // Fonts
  sabon_serif: 'first_session',
  'font-sabon': 'first_session',
  medieval_sharp: 'veteran_player_5',
  'font-medieval': 'veteran_player_5',
  taroca_fantasy: 'master_player_10',
  'font-taroca': 'master_player_10',
  kobold_font: 'kobold_member',
  'font-kobold': 'kobold_member',
  rounded_sans: 'link_discord',
  'font-rounded': 'link_discord',
  cinzel_decorative: 'system_polymath',
  'font-cinzel-dec': 'system_polymath',
  handwritten: 'legend_player_25',
  'font-handwritten': 'legend_player_25',
  console_futuristic: 'mythic_player_50',
  'font-console': 'mythic_player_50',
  robotic_console: 'mythic_player_50',
  'font-robotic': 'mythic_player_50',

  // Colors
  purple_text: 'tutorial_completed',
  '#D8B4FE': 'tutorial_completed',
  teal_text: 'character_trio',
  '#2DD4BF': 'character_trio',
  tangerine_text: 'express_interest',
  '#FB923C': 'express_interest',
  emerald_text: 'availability_5_days',
  '#34D399': 'availability_5_days',
  sky_blue_text: 'visit_world',
  '#38BDF8': 'visit_world',
  amber_text: 'first_commendation',
  '#FBBF24': 'first_commendation',
  ruby_text: 'loot_hoarder_5',
  '#EF4444': 'loot_hoarder_5',
  gold_text: 'rank_guildmaster',
  'gold-text': 'rank_guildmaster',
  rainbow: 'secret_logo_clicks',
  'rainbow-text': 'secret_logo_clicks',
  blaze_text: 'character_streak_5',
  'blaze-fire-text': 'character_streak_5',
  platinum_text: 'black_void_bet_create',
  'platinum-text': 'black_void_bet_create',
  velvet_violet_text: 'black_void_bet_accept',
  'velvet-violet-text': 'black_void_bet_accept',

  // Borders
  bronze_border: 'loot_first',
  'bronze-card-border': 'loot_first',
  purple_border: 'tutorial_completed',
  'purple-card-border': 'tutorial_completed',
  silver_border: 'rank_journeyman',
  'silver-card-border': 'rank_journeyman',
  gold_border: 'rank_guildmaster',
  'gold-card-border': 'rank_guildmaster',
  void_border: 'first_gm_session',
  'void-rotating-border': 'first_gm_session',
  rainbow_border: 'secret_logo_clicks',
  'rainbow-border': 'secret_logo_clicks',
  in_sync_border: 'character_streak_3',
  'in-sync-card-border': 'character_streak_3',
  quest_beacon_border: 'create_character_quest',
  'quest-beacon-border': 'create_character_quest',
  jackpot_border: 'black_void_bet_win',
  'jackpot-card-border': 'black_void_bet_win',

  // Profile Rings
  sprout_ring: 'first_character',
  'sprout-avatar-ring': 'first_character',
  compass_ring: 'worlds_played_3',
  'compass-avatar-ring': 'worlds_played_3',
  multiverse_compass_ring: 'worlds_played_5',
  'multiverse-compass-avatar-ring': 'worlds_played_5',
  laurel_spirit_ring: 'give_1_commendation',
  'laurel-spirit-avatar-ring': 'give_1_commendation',
  laurel_patron_ring: 'give_5_commendations',
  'laurel-patron-avatar-ring': 'give_5_commendations',
  laurel_ring: 'give_10_commendations',
  'laurel-avatar-ring': 'give_10_commendations',
  silver_ring: 'rank_journeyman',
  'silver-avatar-ring': 'rank_journeyman',
  gold_ring: 'rank_guildmaster',
  'gold-avatar-ring': 'rank_guildmaster',
  void_ring: 'veteran_gm_5',
  'void-avatar-ring': 'veteran_gm_5',
  jack_of_all_trades: 'comm_jack_of_all_trades',
  'jack-seal-ring': 'comm_jack_of_all_trades',
  leaderboard_rank: 'visit_leaderboard',
  'leaderboard-rank-badge': 'visit_leaderboard',
  comm_roleplay: 'comm_roleplay',
  'comm-roleplay-badge': 'comm_roleplay',
  comm_tactics: 'comm_tactics',
  'comm-tactics-badge': 'comm_tactics',
  comm_clutch: 'comm_clutch',
  'comm-clutch-badge': 'comm_clutch',
  comm_heroic: 'comm_heroic',
  'comm-heroic-badge': 'comm_heroic',
  gm_favor: 'gm_favor',
  'comm-gm-badge': 'gm_favor',

  // Background Tints
  parchment_bg: 'visit_wiki',
  'parchment-bg-tint': 'visit_wiki',
  purple_tint: 'tutorial_completed',
  'rgba(147, 51, 234, 0.15)': 'tutorial_completed',
  cyan_particles: 'level_5_char',
  'cyan-particle-bg': 'level_5_char',
  crimson_particles: 'level_10_char',
  'crimson-particle-bg': 'level_10_char',
  silver_tint: 'rank_journeyman',
  'silver-bg-tint': 'rank_journeyman',
  gold_tint: 'rank_guildmaster',
  'gold-bg-tint': 'rank_guildmaster',
  void_nebula: 'void_objective_contribution',
  'void-nebula-bg': 'void_objective_contribution',
  blaze_inferno_bg: 'character_streak_10',
  'blaze-inferno-bg': 'character_streak_10',
  gold_coins_bg: 'black_void_auction_listing',
  'gold-coins-bg': 'black_void_auction_listing',
  arcane_runes_bg: 'black_void_service_listing',
  'arcane-runes-bg': 'black_void_service_listing',
  phantom_smoke_bg: 'black_void_bet_lose',
  'phantom-smoke-bg': 'black_void_bet_lose',
}

export const updateCharacter = mutation({
  args: {
    characterId: v.id('characters'),
    name: v.optional(v.string()),
    ancestry: v.optional(v.string()),
    class: v.optional(v.string()),
    originWorld: v.optional(v.string()),
    websiteLink: v.optional(v.string()),
    system: v.union(v.literal('PF'), v.literal('DnD')),
    cosmetics: v.optional(v.object({
      nameFont: v.optional(v.string()),
      titleFont: v.optional(v.string()),
      subtitleFont: v.optional(v.string()),
      nameColor: v.optional(v.string()),
      titleColor: v.optional(v.string()),
      subtitleColor: v.optional(v.string()),
      borderShape: v.optional(v.string()),
      borderColor: v.optional(v.string()),
      profileBorder: v.optional(v.string()),
      bgColor: v.optional(v.string()),
      avatarUrl: v.optional(v.string()),
    })),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity()
    if (!user) {
      throw new Error('Not authenticated')
    }
    const character = await ctx.db.get(args.characterId)
    if (!character || character.userId !== user.subject) {
      throw new Error('Character not found or you do not have permission to edit it.')
    }

    const trimmedName = args.name !== undefined ? args.name.trim() : undefined
    if (trimmedName !== undefined && trimmedName.toLowerCase() !== character.name.trim().toLowerCase()) {
      await assertUniqueCharacterName(ctx, trimmedName, args.characterId)
    }

    if (args.cosmetics) {
      // Validate cosmetics are naturally unlocked for this user
      const userAchievements = await ctx.db
        .query('unlockedAchievements')
        .withIndex('by_userId', (q) => q.eq('userId', user.subject))
        .collect()
      const unlockedAchSet = new Set(userAchievements.map((u) => u.achievementId))
      const userIsMember = await isMember(ctx, user.subject)
      if (userIsMember) {
        unlockedAchSet.add('kobold_member')
      }

      const hasWorldCosmetic =
        args.cosmetics.borderShape?.startsWith('world_border_') ||
        args.cosmetics.profileBorder?.startsWith('world_ring_') ||
        args.cosmetics.bgColor?.startsWith('world_bg_')

      let worldStreaksMap: Record<string, { streak: number; isOwner: boolean }> = {}
      if (hasWorldCosmetic) {
        worldStreaksMap = await getUserWorldStreaksMap(ctx, user.subject)
      }

      const validateItem = (val: string | undefined, category: string) => {
        if (!val || val === 'default' || val === '' || val === 'font-sans' || val === 'rounded-lg border border-border' || val === 'border border-border') {
          return
        }

        // Check world streak cosmetics
        if (category === 'borderShape' && val.startsWith('world_border_')) {
          const wId = val.replace('world_border_', '')
          const w = worldStreaksMap[wId]
          const isUnlocked = Boolean(w?.isOwner || (w?.streak ?? 0) >= 10)
          if (!isUnlocked) {
            throw new Error(`Locked cosmetic equipped: World Sigil Sparkles Border (requires World Streak 10). Cannot save locked cosmetics.`)
          }
          return
        }

        if (category === 'profileBorder' && val.startsWith('world_ring_')) {
          const wId = val.replace('world_ring_', '')
          const w = worldStreaksMap[wId]
          const isUnlocked = Boolean(w?.isOwner || (w?.streak ?? 0) >= 3)
          if (!isUnlocked) {
            throw new Error(`Locked cosmetic equipped: World Sigil Ring (requires World Streak 3). Cannot save locked cosmetics.`)
          }
          return
        }

        if (category === 'bgColor' && val.startsWith('world_bg_')) {
          const wId = val.replace('world_bg_', '')
          const w = worldStreaksMap[wId]
          const isUnlocked = Boolean(w?.isOwner || (w?.streak ?? 0) >= 5)
          if (!isUnlocked) {
            throw new Error(`Locked cosmetic equipped: World Sigil Starlight Tint (requires World Streak 5). Cannot save locked cosmetics.`)
          }
          return
        }

        // Check achievement requirements
        const reqAch = COSMETIC_ACHIEVEMENT_REQUIREMENTS[val]
        if (reqAch && !unlockedAchSet.has(reqAch)) {
          throw new Error(`Locked cosmetic equipped: ${val} (requires achievement "${reqAch}"). Cannot save locked cosmetics.`)
        }
      }

      validateItem(args.cosmetics.nameFont, 'font')
      validateItem(args.cosmetics.titleFont, 'font')
      validateItem(args.cosmetics.subtitleFont, 'font')
      validateItem(args.cosmetics.nameColor, 'color')
      validateItem(args.cosmetics.titleColor, 'color')
      validateItem(args.cosmetics.subtitleColor, 'color')
      validateItem(args.cosmetics.borderShape, 'borderShape')
      validateItem(args.cosmetics.profileBorder, 'profileBorder')
      validateItem(args.cosmetics.bgColor, 'bgColor')

      if (args.cosmetics.avatarUrl && !userIsMember) {
        throw new Error('Custom character portrait is a Member benefit. Cannot save without active membership.')
      }
    }

    await ctx.db.patch(args.characterId, {
      name: trimmedName !== undefined ? trimmedName : character.name,
      ancestry: args.ancestry,
      class: args.class,
      originWorld: args.originWorld !== undefined ? (args.originWorld.trim() || undefined) : character.originWorld,
      websiteLink: args.websiteLink,
      system: args.system,
      cosmetics: args.cosmetics,
    })
  },
})


export const adminUpdateCharacter = mutation({
  args: {
    characterId: v.id('characters'),
    name: v.string(),
    lvl: v.number(),
    xp: v.number(),
    ancestry: v.optional(v.string()),
    class: v.optional(v.string()),
    originWorld: v.optional(v.string()),
    websiteLink: v.optional(v.string()),
    rank: v.optional(v.string()),
    system: v.union(v.literal('PF'), v.literal('DnD')),
    title: v.optional(v.string()),
    isDead: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const isAdminUser = await isAdmin(ctx)
    if (!isAdminUser) {
      throw new Error('Only admins can update any character')
    }

    const oldCharacter = await ctx.db.get(args.characterId)
    const trimmedName = args.name.trim()
    if (!oldCharacter || trimmedName.toLowerCase() !== oldCharacter.name.trim().toLowerCase()) {
      await assertUniqueCharacterName(ctx, trimmedName, args.characterId)
    }

    const patchData: any = {
      name: trimmedName,
      lvl: args.lvl,
      xp: args.xp,
      ancestry: args.ancestry,
      class: args.class,
      originWorld: args.originWorld !== undefined ? (args.originWorld.trim() || undefined) : oldCharacter?.originWorld,
      websiteLink: args.websiteLink,
      rank: args.rank,
      system: args.system,
      title: args.title,
    }

    if (args.isDead !== undefined) {
      patchData.isDead = args.isDead
      if (!args.isDead) {
        // Resurrected! Clear death information
        patchData.diedAtSessionId = undefined
        patchData.diedAtLevel = undefined
        if (oldCharacter?.diedAtSessionId) {
          const session = await ctx.db.get(oldCharacter.diedAtSessionId)
          if (session && session.deadCharacters) {
            await ctx.db.patch(oldCharacter.diedAtSessionId, {
              deadCharacters: session.deadCharacters.filter((id) => id !== args.characterId),
            })
          }
        }
      }
    }

    await ctx.db.patch(args.characterId, patchData)

    if (oldCharacter?.isDead && args.isDead === false) {
      await ctx.scheduler.runAfter(0, internal.activity.logActivity, {
        type: 'character_resurrection',
        message: `${trimmedName} was resurrected from the grave!`,
        userId: oldCharacter.userId,
        metadata: { characterId: args.characterId },
      })
      await ctx.scheduler.runAfter(0, internal.discord.sendActivityToDiscord, {
        message: `✨ **${trimmedName}** was resurrected by an admin! Welcome back to the realm of the living. ✨`,
      })
    }

    if (args.rank && args.rank !== 'none' && args.rank !== oldCharacter?.rank) {
        const rankName = args.rank.charAt(0).toUpperCase() + args.rank.slice(1);
        await ctx.scheduler.runAfter(0, internal.activity.logActivity, {
            type: 'rank_promotion',
            message: `${args.name} was promoted to ${rankName}!`,
            metadata: { characterId: args.characterId, rank: args.rank }
        })

        const isGuildmaster = args.rank === 'guildmaster';
        await ctx.scheduler.runAfter(0, internal.discord.sendActivityToDiscord, {
            embeds: [{
                title: isGuildmaster ? "👑 New Guildmaster!" : "🏅 New Journeyman!",
                description: `**${args.name}** has been promoted to the rank of **${rankName}**!`,
                color: isGuildmaster ? 0xf59e0b : 0xa855f7, // Amber vs Purple
                timestamp: new Date().toISOString(),
            }]
        })
    }

    if (oldCharacter && args.lvl > oldCharacter.lvl) {
        await ctx.scheduler.runAfter(0, internal.activity.logActivity, {
            type: 'level_up',
            message: `${args.name} reached Level ${args.lvl}!`,
            metadata: { characterId: args.characterId, newLvl: args.lvl }
        })
        await ctx.scheduler.runAfter(0, internal.discord.sendActivityToDiscord, {
            message: `**${args.name}** just reached level **${args.lvl}**!`
        })
    }
  },
})

export const markCharacterDiedInSession = mutation({
  args: {
    sessionId: v.id('sessions'),
    characterId: v.id('characters'),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity()
    if (!user) {
      throw new Error('Not authenticated')
    }

    const session = await ctx.db.get(args.sessionId)
    if (!session) {
      throw new Error('Session not found')
    }

    const isAdminUser = await isAdmin(ctx)
    const isSessionOwner = session.owner === user.subject
    if (!isSessionOwner && !isAdminUser) {
      throw new Error('Only the voidmaster (session owner) or an admin can mark a character as dead.')
    }

    const isAttending = (session.characters || []).includes(args.characterId) || session.gmCharacter === args.characterId
    if (!isAttending) {
      throw new Error('Character is not part of this session.')
    }

    const character = await ctx.db.get(args.characterId)
    if (!character) {
      throw new Error('Character not found')
    }

    if (character.isDead) {
      throw new Error('Character is already marked as deceased.')
    }

    // 1. Mark character as dead and record the session and level
    await ctx.db.patch(args.characterId, {
      isDead: true,
      diedAtSessionId: args.sessionId,
      diedAtLevel: character.lvl,
    })

    // 2. Track on session
    const deadCharacters = session.deadCharacters || []
    if (!deadCharacters.includes(args.characterId)) {
      await ctx.db.patch(args.sessionId, {
        deadCharacters: [...deadCharacters, args.characterId],
      })
    }

    // 3. Construct sad discord message
    const world = await ctx.db.get(session.world)
    const worldName = world ? world.name : 'Unknown World'
    const quest = session.questId ? await ctx.db.get(session.questId) : null

    let diedText = ''
    let discordDiedText = ''
    if (quest) {
      const questLevel = computeEffectiveLevel(session, quest) ?? quest.levelPF ?? quest.levelDnD ?? quest.level ?? session.level ?? 1
      diedText = `${character.name} died at level ${character.lvl} in ${worldName} during ${quest.name} (${questLevel})`
      discordDiedText = `**${character.name}** died at level **${character.lvl}** in **${worldName}** during ${quest.name} (${questLevel})`
    } else {
      const sessionLevel = computeEffectiveLevel(session, null) ?? session.level ?? 1
      diedText = `${character.name} died at level ${character.lvl} in ${worldName} in a level ${sessionLevel} session`
      discordDiedText = `**${character.name}** died at level **${character.lvl}** in **${worldName}** in a level ${sessionLevel} session`
    }

    // 4. Log to activity
    await ctx.scheduler.runAfter(0, internal.activity.logActivity, {
      type: 'character_death',
      message: diedText,
      userId: character.userId,
      metadata: {
        characterId: args.characterId,
        sessionId: args.sessionId,
        level: character.lvl,
      },
    })

    // 5. Send sad discord message in ourobouros inn channel
    await ctx.scheduler.runAfter(0, internal.discord.sendActivityToDiscord, {
      message: `🕯️ ${discordDiedText} 🪦`,
    })
  },
})

export const deleteCharacter = mutation({
  args: {
    characterId: v.id('characters'),
  },
  handler: async (ctx, args) => {
    const user = await ctx.auth.getUserIdentity()
    if (!user) {
      throw new Error('Not authenticated')
    }
    const character = await ctx.db.get(args.characterId)
    if (!character || character.userId !== user.subject) {
      throw new Error('Character not found or you do not have permission to delete it.')
    }
    await ctx.db.delete(args.characterId)
  },
})

export const getCharacterProfile = query({
  args: { characterId: v.id('characters') },
  handler: async (ctx, args) => {
    const character = await ctx.db.get(args.characterId)
    if (!character) return null

    const identity = await ctx.auth.getUserIdentity()
    const isAdminUser = await isAdmin(ctx)
    const isOwner = identity ? identity.subject === character.userId : false

    // Fetch character's owner info for avatar
    const owner = await ctx.db
      .query('users')
      .withIndex('by_userId', (q) => q.eq('userId', character.userId))
      .first()

    // Fetch all commendations received by this character
    const commendations = await ctx.db
      .query('commendations')
      .withIndex('by_toCharacter', (q) => q.eq('toCharacterId', args.characterId))
      .collect()

    const commendationSummary = {
      total: commendations.length,
      roleplay: 0,
      tactics: 0,
      clutch: 0,
      heroic: 0,
      gm: 0,
    }

    for (const c of commendations) {
      if (c.category in commendationSummary) {
        commendationSummary[c.category as keyof typeof commendationSummary] += 1
      }
    }

    // Fetch all quotes by this character
    const quotes = await ctx.db
      .query('quotes')
      .withIndex('by_character', (q) => q.eq('characterId', args.characterId))
      .collect()

    // Resolve quoter user names
    const quoterUserIds = Array.from(new Set(quotes.map((q) => q.userId).filter(Boolean))) as string[]
    const quoterUserDocs = await Promise.all(
      quoterUserIds.map((uid) =>
        ctx.db
          .query('users')
          .withIndex('by_userId', (q) => q.eq('userId', uid))
          .first()
      )
    )
    const quoterMap = new Map<string, string>()
    quoterUserIds.forEach((uid, idx) => {
      const u = quoterUserDocs[idx]
      const name = u?.name || u?.username || 'Adventurer'
      quoterMap.set(uid, name)
    })

    interface QuoteProfileItem {
      _id: Id<'quotes'>
      quote: string
      quoterName?: string
      userId?: string
    }

    const quotesBySession = new Map<string, QuoteProfileItem[]>()
    for (const q of quotes) {
      const list = quotesBySession.get(q.sessionId) || []
      list.push({
        _id: q._id,
        quote: q.quote,
        userId: q.userId,
        quoterName: q.userId ? quoterMap.get(q.userId) || 'Adventurer' : undefined,
      })
      quotesBySession.set(q.sessionId, list)
    }

    // Fetch sessions
    // Locked sessions
    const lockedSessions = await ctx.db
      .query('sessions')
      .withIndex('by_locked', (q) => q.eq('locked', true))
      .collect()
    // Unlocked sessions
    const unlockedSessions = await ctx.db
      .query('sessions')
      .withIndex('by_locked', (q) => q.eq('locked', false))
      .collect()

    const allSessions = [...lockedSessions, ...unlockedSessions]

    // Sort chronologically ascending
    allSessions.sort((a, b) => {
      const dateA = a.date ?? a._creationTime
      const dateB = b.date ?? b._creationTime
      if (dateA !== dateB) return dateA - dateB
      return a._creationTime - b._creationTime
    })

    const isAttendingAsPlayer = (s: typeof allSessions[0]) => {
      if (s.gmCharacter && String(s.gmCharacter) === String(args.characterId)) return false
      return Array.isArray(s.characters) && s.characters.some((c) => String(c) === String(args.characterId))
    }

    const attendingSessions = allSessions.filter(isAttendingAsPlayer)

    // Calculate streaks:
    // 1. Current world streak (for the most recent session played)
    // 2. Max world streak across history
    // 3. Consecutive session attendance streak (among all locked sessions)
    let maxWorldStreak = 0
    let currentWorldStreak = 0
    let currentWorldName: string | undefined = undefined

    // Calculate world streaks over attended locked sessions
    const lockedAttendedSessions = attendingSessions.filter((s) => Boolean(s.locked))
    let trackedWorldId: string | null = null
    let tempWorldStreak = 0

    for (const s of lockedAttendedSessions) {
      const wId = s.world ? s.world.toString() : null
      if (wId && wId === trackedWorldId) {
        tempWorldStreak += 1
      } else {
        trackedWorldId = wId
        tempWorldStreak = wId ? 1 : 0
      }
      if (tempWorldStreak > maxWorldStreak) {
        maxWorldStreak = tempWorldStreak
      }
    }

    // Current world streak from the latest session backwards
    if (lockedAttendedSessions.length > 0) {
      const latest = lockedAttendedSessions[lockedAttendedSessions.length - 1]
      if (latest.world) {
        for (let i = lockedAttendedSessions.length - 1; i >= 0; i--) {
          if (lockedAttendedSessions[i].world === latest.world) {
            currentWorldStreak += 1
          } else {
            break
          }
        }
      }
    }

    // Attendance streak: consecutive locked sessions in the guild that this character attended
    // from the latest locked session backwards
    // Sessions where this character was the GM are ignored (do not break streak and do not increment streak)
    const sortedLocked = allSessions
      .filter((s) => Boolean(s.locked))
      .sort((a, b) => {
        const dateA = a.date ?? a._creationTime
        const dateB = b.date ?? b._creationTime
        if (dateA !== dateB) return dateA - dateB
        return a._creationTime - b._creationTime
      })
    let attendanceStreak = 0
    for (let i = sortedLocked.length - 1; i >= 0; i--) {
      const s = sortedLocked[i]
      if (s.gmCharacter && String(s.gmCharacter) === String(args.characterId)) {
        // Ignored: GM session doesn't count for player streak, but also doesn't break it
        continue
      }
      if (isAttendingAsPlayer(s)) {
        attendanceStreak += 1
      } else {
        break
      }
    }

    // Map worlds
    const worldIds = Array.from(
      new Set(attendingSessions.map((s) => s.world).filter(Boolean))
    )
    const worldDocs = await Promise.all(worldIds.map((wId) => ctx.db.get(wId)))
    const worldMap = new Map<string, string>()
    worldDocs.forEach((w) => {
      if (w) worldMap.set(w._id, w.name)
    })

    // Calculate "Best Friend" / Most played with companion:
    // Count how many locked sessions this character attended as a player together with each other character (excluding GM character)
    const companionCounts = new Map<string, number>()
    for (const s of lockedAttendedSessions) {
      if (!Array.isArray(s.characters)) continue
      const gmCharId = s.gmCharacter ? s.gmCharacter.toString() : null
      // If this character was the GM character for this session, do not count companions for this session
      if (args.characterId === gmCharId) continue

      for (const charId of s.characters) {
        const charIdStr = charId.toString()
        // Do not count oneself, and do not count the GM character
        if (charIdStr === args.characterId || charIdStr === gmCharId) continue
        companionCounts.set(charIdStr, (companionCounts.get(charIdStr) || 0) + 1)
      }
    }

    let bestFriend: {
      _id: Id<'characters'>
      name: string
      lvl: number
      class?: string
      ancestry?: string
      sharedSessionsCount: number
      avatarUrl?: string
    } | null = null

    if (companionCounts.size > 0) {
      let topCharId: string | null = null
      let topCount = 0
      for (const [cId, count] of companionCounts.entries()) {
        if (count > topCount) {
          topCount = count
          topCharId = cId
        }
      }
      if (topCharId && topCount > 0) {
        const friendDoc = await ctx.db.get(topCharId as Id<'characters'>)
        if (friendDoc) {
          const friendOwner = await ctx.db
            .query('users')
            .withIndex('by_userId', (q) => q.eq('userId', friendDoc.userId))
            .first()

          bestFriend = {
            _id: friendDoc._id,
            name: friendDoc.name,
            lvl: friendDoc.lvl,
            class: friendDoc.class,
            ancestry: friendDoc.ancestry,
            sharedSessionsCount: topCount,
            avatarUrl: friendDoc.cosmetics?.avatarUrl || friendOwner?.imageUrl,
          }
        }
      }
    }

    if (lockedAttendedSessions.length > 0) {
      const latest = lockedAttendedSessions[lockedAttendedSessions.length - 1]
      if (latest.world) {
        currentWorldName = worldMap.get(latest.world)
      }
    }

    // Prepare session history list (sorted descending by date)
    // Filter out sessions where this character was the GM character (only player sessions count for character session history)
    // Filter out private sessions if caller is not authorized
    const visibleSessions = attendingSessions.filter((s) => {
      if (s.gmCharacter === args.characterId) return false
      if (!s.isPrivate) return true
      if (identity && identity.subject === s.owner) return true
      if (isAdminUser) return true
      if (isOwner) return true
      return false
    })

    const sessionsWithContext = visibleSessions.map((s) => {
      const sessionComms = commendations.filter((c) => c.sessionId === s._id)
      const commsBreakdown = {
        total: sessionComms.length,
        roleplay: sessionComms.filter((c) => c.category === 'roleplay').length,
        tactics: sessionComms.filter((c) => c.category === 'tactics').length,
        clutch: sessionComms.filter((c) => c.category === 'clutch').length,
        heroic: sessionComms.filter((c) => c.category === 'heroic').length,
        gm: sessionComms.filter((c) => c.category === 'gm').length,
      }
      const sessionQuotes = quotesBySession.get(s._id) || []

      return {
        _id: s._id,
        date: s.date,
        inGameDate: s.inGameDate,
        worldName: s.world ? worldMap.get(s.world) || 'Unknown World' : 'The Void',
        system: s.system,
        level: s.level,
        locked: s.locked,
        isGm: s.gmCharacter === args.characterId,
        commendations: commsBreakdown,
        quotes: sessionQuotes,
      }
    })

    sessionsWithContext.sort((a, b) => (b.date || 0) - (a.date || 0))

    const ownerDisplayName = formatUserDisplayName(owner?.name, owner?.username, character.userId)

    const ownerCharacters = await ctx.db
      .query('characters')
      .withIndex('by_userId', (q) => q.eq('userId', character.userId))
      .collect()

    const ownerCharIdSet = new Set(ownerCharacters.map((c) => c._id))
    const totalSessionsPlayed =
      (owner?.extraSessionsPlayed || 0) +
      allSessions.filter(
        (s) => Boolean(s.locked) && s.characters.some((cid) => ownerCharIdSet.has(cid))
      ).length

    const totalSessionsRan =
      (owner?.extraSessionsRan || 0) +
      allSessions.filter((s) => Boolean(s.locked) && s.owner === character.userId).length

    const ownerIsMember = await isMember(ctx, character.userId)

    return {
      character: {
        ...character,
        isMember: ownerIsMember,
      },
      owner: {
        userId: character.userId,
        imageUrl: owner?.imageUrl,
        name: ownerDisplayName,
        rawName: owner?.name || owner?.username || null,
        username: owner?.username || null,
        discordUsername: owner?.discordUsername || null,
        isMember: ownerIsMember,
        isGM: Boolean(owner?.isGM),
        isAdmin: Boolean(owner?.isAdmin),
        totalSessionsPlayed,
        totalSessionsRan,
        totalCharacters: ownerCharacters.length,
      },
      isOwner,
      isAdmin: isAdminUser,
      commendations: commendationSummary,
      streaks: {
        currentWorldStreak,
        maxWorldStreak,
        currentWorldName,
        attendanceStreak,
      },
      bestFriend,
      sessions: sessionsWithContext,
    }
  },
})

export const repairNaNCharacterHp = internalMutation({
  args: {},
  handler: async (ctx) => {
    const list = await ctx.db.query('characterDetails').collect()
    let repairedCount = 0
    for (const doc of list) {
      if (doc.hitPoints && (isNaN(doc.hitPoints.current) || doc.hitPoints.current === null)) {
        const rawMax = typeof doc.hitPoints.max === 'number' && !isNaN(doc.hitPoints.max) ? doc.hitPoints.max : 20
        const maxHp = Math.max(1, rawMax)
        await ctx.db.patch(doc._id, {
          hitPoints: {
            ...doc.hitPoints,
            max: maxHp,
            current: maxHp,
            temporary: typeof doc.hitPoints.temporary === 'number' && !isNaN(doc.hitPoints.temporary) ? doc.hitPoints.temporary : 0,
          },
        })
        repairedCount++
      }
    }
    return { success: true, repairedCount }
  },
})

