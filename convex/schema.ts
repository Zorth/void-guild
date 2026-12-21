import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
    // One row per participant (players + GM character) per session; see convex/downtime.ts
    downtimeRecords: defineTable({
        sessionId: v.id("sessions"),
        characterId: v.id("characters"),
        earned: v.boolean(), // false when the character was late and got no new downtime activity
        spent: v.number(),
        kept: v.number(), // banked after this session
        wasted: v.number(), // lost to the 3-activity cap
        bankedBefore: v.number(),
    }).index('by_session_and_character', ['sessionId', 'characterId'])
      .index('by_characterId', ['characterId']),
    characters: defineTable({
        name: v.string(),
        title: v.optional(v.string()),
        userId: v.string(),
        lvl: v.number(),
        xp: v.number(),
        ancestry: v.optional(v.string()),
        class: v.optional(v.string()),
        originWorld: v.optional(v.string()),
        websiteLink: v.optional(v.string()),
        rank: v.optional(v.string()), // none, journeyman, guildmaster
        system: v.union(v.literal('PF'), v.literal('DnD')),
        isDead: v.optional(v.boolean()),
        downtimeBanked: v.optional(v.number()), // Saved-up downtime activities (0-3)
        diedAtSessionId: v.optional(v.id("sessions")),
        diedAtLevel: v.optional(v.number()),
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
    }).index('by_userId', ['userId'])
      .index('by_name', ['name'])
      .index('by_rank', ['rank'])
      .index('by_system', ['system']),
    sessions: defineTable({
        date: v.optional(v.number()),
        world: v.id("worlds"),
        level: v.optional(v.number()),
        maxPlayers: v.number(),
        locked: v.boolean(),
        planning: v.optional(v.boolean()),
        isPrivate: v.optional(v.boolean()),
        isIntro: v.optional(v.boolean()),
        isExpedition: v.optional(v.boolean()), // Any level may join; flat 250 XP for everyone
        characters: v.array(v.id("characters")),
        deadCharacters: v.optional(v.array(v.id("characters"))),
        gmCharacter: v.optional(v.id("characters")),
        location: v.optional(v.string()), // Google Maps link
        xpGains: v.optional(v.array(v.object({
            characterId: v.id("characters"),
            xpGained: v.number(),
            oldLvl: v.number(),
            oldXp: v.number()
        }))),
        owner: v.string(), // Clerk userId of the GM
        interestedPlayers: v.optional(v.array(v.object({ // New field for interested players
            userId: v.string(),
            username: v.string(),
        }))),
        questId: v.optional(v.id("quests")),
        system: v.union(v.literal('PF'), v.literal('DnD')),
        inGameDate: v.optional(v.object({
            year: v.number(),
            month: v.number(), // 0-indexed to match JS/internal logic
            day: v.number(),
            era: v.optional(v.string()),
            endYear: v.optional(v.number()),
            endMonth: v.optional(v.number()),
            endDay: v.optional(v.number()),
        })),
        discordThreadId: v.optional(v.string()),
        loot: v.optional(v.array(v.object({
            id: v.string(),
            name: v.string(),
            link: v.optional(v.string()),
            valueGP: v.number(),
            isGood: v.boolean(),
            isPerCharacter: v.optional(v.boolean()),
            isCurrency: v.optional(v.boolean()),
            fromQuest: v.optional(v.boolean()),
            quantity: v.optional(v.number()),
            claimedBy: v.optional(v.id("characters")),
            claimedByCharacters: v.optional(v.array(v.id("characters"))),
        }))),
        lootDistribution: v.optional(v.object({
            excludedCharacters: v.optional(v.array(v.id("characters"))),
            characterWeights: v.optional(v.array(v.object({
                characterId: v.id("characters"),
                percent: v.number(),
            }))),
            itemExclusions: v.optional(v.array(v.object({
                lootId: v.string(),
                characterIds: v.array(v.id("characters")),
            }))),
        })),
        guildmasterCut: v.optional(v.object({
            characterId: v.id("characters"),
            claimed: v.optional(v.boolean()),
        })),
        voidContribution: v.optional(v.number()),
        pendingVoidContribution: v.optional(v.number()),
  }).index('by_locked', ['locked'])
    .index('by_owner', ['owner'])
    .index('by_world', ['world'])
    .index('by_date', ['date'])
    .index('by_discordThreadId', ['discordThreadId'])
    .index('by_guildmaster_cut', ['guildmasterCut.characterId']),
    worlds: defineTable({
        name: v.string(),
        owner: v.string(), // Clerk userId of the world owner
        link: v.optional(v.string()),
        factions: v.optional(v.array(v.string())),
        factionGroups: v.optional(v.array(v.object({ 
            name: v.string(), 
            factions: v.array(v.string()) 
        }))),
        reputationVisible: v.optional(v.boolean()),
        calendar: v.optional(v.string()), // JSON string from Fantasy Calendar
        calendarVisible: v.optional(v.boolean()),
        description: v.optional(v.string()),
        mapEmbed: v.optional(v.string()),
        emblemUrl: v.optional(v.string()),
        emblemStorageId: v.optional(v.id('_storage')),
    }).index('by_owner', ['owner'])
      .index('by_name', ['name']),
    reputations: defineTable({
        worldId: v.id('worlds'),
        characterId: v.id('characters'),
        factionName: v.string(),
        value: v.number(),
    }).index('by_world_character', ['worldId', 'characterId'])
      .index('by_world_faction', ['worldId', 'factionName'])
      .index('by_world_character_faction', ['worldId', 'characterId', 'factionName']),
    quotes: defineTable({
        sessionId: v.id('sessions'),
        characterId: v.id('characters'),
        quote: v.string(),
        userId: v.optional(v.string()),
    }).index('by_session', ['sessionId'])
      .index('by_character', ['characterId'])
      .index('by_session_character', ['sessionId', 'characterId']),
    availability: defineTable({
        userId: v.string(),
        date: v.number(), // Start of day timestamp
        username: v.string(),
        isGM: v.boolean(),
    }).index('by_date', ['date']).index('by_user_date', ['userId', 'date']),
    activity: defineTable({
        type: v.string(), // "session_created", "level_up", "rank_promotion", "character_created"
        message: v.string(),
        userId: v.optional(v.string()), // The user who triggered the activity
        metadata: v.any(),
    }).index('by_type', ['type']),
    quests: defineTable({
        name: v.string(),
        level: v.optional(v.number()), // 1-20 or 0 for unknown (DEPRECATED: Use levelPF)
        levelPF: v.optional(v.number()),
        levelDnD: v.optional(v.number()),
        worldId: v.optional(v.id("worlds")), // Optional for worldless quests (The Void)
        description: v.optional(v.string()),
        questgiver: v.optional(v.string()),
        reward: v.optional(v.string()),
        rewardType: v.optional(v.union(v.literal('party'), v.literal('per_person'))), // 'party' (default) or 'per_person'
        rewardMoneyGP: v.optional(v.number()), // Gold Piece reward with up to 2 decimals
        rewardOther: v.optional(v.string()), // Found loot, special magic items, or custom extra reward
        tags: v.optional(v.array(v.string())),
        owner: v.string(), // Clerk userId of the creator
        characterId: v.optional(v.id("characters")), // Character owner for character quests
        characterRank: v.optional(v.string()), // 'none' | 'journeyman' | 'guildmaster' at time of creation
        isSponsored: v.optional(v.boolean()), // 20% (1/5th) reimbursed by Guild of the Void
        sponsoredAmount: v.optional(v.string()), // Formatted reimbursement string e.g. "1,000 SP" or "100 GP"
        netCost: v.optional(v.string()), // Actual out-of-pocket cost for the issuer e.g. "4,000 SP" or "80 GP"
        reimbursementClaimed: v.optional(v.boolean()), // Claim checkmark for reimbursement payback in character sheet log
        paymentClaimed: v.optional(v.boolean()), // Claim checkmark for paying out adventurers ('to be paid') in character sheet log
        isSuggested: v.optional(v.boolean()), // True if suggested to a world owner by a Guildmaster
        suggestionStatus: v.optional(v.union(v.literal('pending'), v.literal('approved'), v.literal('rejected'))), // Approval status
        isCompleted: v.optional(v.boolean()),
        isHidden: v.optional(v.boolean()), // Hidden from regular players by world owner
        isExpedition: v.optional(v.boolean()), // Sessions running this quest are Expeditions (any level, flat 250 XP)
        completedSessionId: v.optional(v.id("sessions")),
        completedAt: v.optional(v.number()),
        // Dungeon fields
        isDungeon: v.optional(v.boolean()), // True if this quest is a dungeon with multiple sequential levels
        totalDungeonLevels: v.optional(v.number()), // Total number of levels / sessions required (e.g. 3)
        showTotalDungeonLevels: v.optional(v.boolean()), // If true, total floors/remaining sessions are visible to players (hidden by default)
        currentDungeonLevel: v.optional(v.number()), // Current level index completed / reached (1-based, starts at 1)
        dungeonEntrances: v.optional(v.array(v.object({
            name: v.string(), // e.g. "Main Gate", "Flooded Underhalls", "Upper Spire"
            startLevel: v.number(), // The starting level for this entrance (e.g. 1 or 5)
            levelPF: v.optional(v.number()), // Optional PF specific level for this entrance
            levelDnD: v.optional(v.number()), // Optional DnD specific level for this entrance
        }))),
        completedSessionIds: v.optional(v.array(v.id("sessions"))), // Completed session history for dungeon runs
    }).index('by_worldId', ['worldId'])
      .index('by_characterId', ['characterId'])
      .index('by_worldId_isSuggested', ['worldId', 'isSuggested']),
    sessionStates: defineTable({
        sessionId: v.id('sessions'),
        initiative: v.optional(v.array(v.object({
            id: v.string(),
            name: v.string(),
            counter: v.optional(v.number()),
        }))),
        currentIndex: v.optional(v.number()),
        round: v.optional(v.number()),
        timeSeconds: v.optional(v.number()),
        isClockRunning: v.optional(v.boolean()),
        multiplier: v.optional(v.number()),
    }).index('by_sessionId', ['sessionId']),
    users: defineTable({
        userId: v.string(), // Clerk subject
        isAdmin: v.boolean(),
        isGM: v.boolean(),
        name: v.optional(v.string()),
        username: v.optional(v.string()),
        email: v.optional(v.string()),
        imageUrl: v.optional(v.string()),
        extraSessionsPlayed: v.optional(v.number()),
        extraSessionsRan: v.optional(v.number()),
        logoClicks: v.optional(v.number()),
        // Answer to the yearly "view your Guild Report?" prompt; only the latest year is kept.
        guildReportResponse: v.optional(v.object({
            year: v.number(),
            choice: v.union(v.literal('viewed'), v.literal('declined')),
        })),
        visitedWorld: v.optional(v.boolean()),
        visitedWiki: v.optional(v.boolean()),
        visitedLeaderboard: v.optional(v.boolean()),
        isMember: v.optional(v.boolean()),
        discordId: v.optional(v.string()),
        discordUsername: v.optional(v.string()),
        apiKey: v.optional(v.string()),
        apiKeyLastUsed: v.optional(v.number()),
        notificationPreferences: v.optional(v.object({
            enabled: v.boolean(),
            browserPush: v.optional(v.boolean()),
            levelUp: v.optional(v.boolean()),
            newSession: v.optional(v.boolean()),
            newListing: v.optional(v.boolean()),
            newBet: v.optional(v.boolean()),
            betExpiring: v.optional(v.boolean()),
        })),
    }).index('by_userId', ['userId'])
      .index('by_discordId', ['discordId'])
      .index('by_apiKey', ['apiKey']),
    commendations: defineTable({
        sessionId: v.id('sessions'),
        fromUserId: v.string(), // Clerk subject of the giver
        toCharacterId: v.id('characters'), // Character receiving the commendation
        category: v.union(
            v.literal('roleplay'),
            v.literal('tactics'),
            v.literal('clutch'),
            v.literal('heroic'),
            v.literal('gm')
        ),
    }).index('by_session_fromUser', ['sessionId', 'fromUserId'])
      .index('by_toCharacter', ['toCharacterId'])
      .index('by_fromUserId', ['fromUserId'])
      .index('by_session', ['sessionId']),
    unlockedAchievements: defineTable({
        userId: v.string(), // Clerk subject
        achievementId: v.string(), // Hardcoded ID
        unlockedAt: v.number(), // Timestamp
        notifiedAt: v.optional(v.number()), // Timestamp when toast was shown
    }).index('by_userId', ['userId'])
      .index('by_userId_achievementId', ['userId', 'achievementId']),
    blackVoidListings: defineTable({
        characterId: v.id('characters'), // Listing owner character
        type: v.union(v.literal('item'), v.literal('service')),
        name: v.string(),
        description: v.optional(v.string()),
        nethysUrl: v.optional(v.string()),
        // Item specific fields
        startingBid: v.optional(v.number()),
        buyoutPrice: v.optional(v.number()),
        durationDays: v.optional(v.number()), // min 1, max 30
        expiresAt: v.optional(v.number()),
        // Service specific fields
        priceType: v.optional(v.union(v.literal('percentage'), v.literal('flat'), v.literal('custom'))),
        percentage: v.optional(v.number()),
        markupGp: v.optional(v.number()),
        priceDetails: v.optional(v.string()),
        minLevel: v.optional(v.number()),
        maxLevel: v.optional(v.number()),
        // Status and transactions
        status: v.union(v.literal('active'), v.literal('completed'), v.literal('cancelled')),
        winningBidderCharacterId: v.optional(v.id('characters')),
        winningAmount: v.optional(v.number()),
        winningType: v.optional(v.union(v.literal('bid'), v.literal('buyout'))),
        maxAutoBid: v.optional(v.number()),
        sellerClaimed: v.optional(v.boolean()), // Checkmark for seller adding earnings to character sheet
        buyerClaimed: v.optional(v.boolean()), // Checkmark for buyer adding item/expense to character sheet
        closingNotificationSent: v.optional(v.boolean()), // True if 1-hour warning sent to Discord
    }).index('by_characterId', ['characterId'])
      .index('by_status', ['status'])
      .index('by_type_status', ['type', 'status'])
      .index('by_status_expiresAt', ['status', 'expiresAt'])
      .index('by_winningBidderCharacterId', ['winningBidderCharacterId']),
    blackVoidBids: defineTable({
        listingId: v.id('blackVoidListings'),
        characterId: v.id('characters'),
        amount: v.number(),
        maxAutoBid: v.optional(v.number()),
        isBuyout: v.boolean(),
        createdAt: v.number(),
        buyerClaimed: v.optional(v.boolean()),
    }).index('by_listingId', ['listingId'])
      .index('by_characterId', ['characterId']),
    // A client contacting a service provider; the Discord thread is where orders for it get discussed
    blackVoidInquiries: defineTable({
        listingId: v.id('blackVoidListings'),
        serviceName: v.string(), // Snapshot so the inquiry survives the listing being deleted
        providerCharacterId: v.id('characters'),
        buyerCharacterId: v.id('characters'),
        discordThreadId: v.optional(v.string()),
        createdAt: v.number(),
    }).index('by_providerCharacterId', ['providerCharacterId'])
      .index('by_buyerCharacterId', ['buyerCharacterId']),
    // Standing orders: after contact, either party proposes price and/or item; once agreed and delivered it is logged on both sheets
    blackVoidOrders: defineTable({
        inquiryId: v.id('blackVoidInquiries'),
        listingId: v.id('blackVoidListings'),
        serviceName: v.string(), // Snapshot so the order survives the listing being deleted
        providerCharacterId: v.id('characters'),
        buyerCharacterId: v.id('characters'),
        description: v.optional(v.string()),
        priceGp: v.number(), // Agreed payment from buyer to provider (0 for item-only orders)
        itemName: v.optional(v.string()), // Item delivered to the buyer
        itemQty: v.optional(v.number()),
        status: v.union(
            v.literal('proposed'),
            v.literal('agreed'),
            v.literal('delivered'),
            v.literal('cancelled')
        ),
        lastProposedByCharacterId: v.id('characters'), // The other party is the one who can accept
        providerClaimed: v.optional(v.boolean()), // Provider added payment to character sheet
        buyerClaimed: v.optional(v.boolean()), // Buyer deducted payment / added item on character sheet
        createdAt: v.number(),
        updatedAt: v.number(),
        deliveredAt: v.optional(v.number()),
    }).index('by_providerCharacterId', ['providerCharacterId'])
      .index('by_buyerCharacterId', ['buyerCharacterId']),
    blackVoidBets: defineTable({
        senderCharacterId: v.id('characters'),
        targetCharacterId: v.optional(v.id('characters')), // Specific opponent or null for open challenge
        wagerAmount: v.number(), // GP wager amount
        deathrollValue: v.number(), // Starting max roll (e.g. 1000, up to 1000000)
        message: v.optional(v.string()), // Optional message/flavor
        status: v.union(
            v.literal('pending'),
            v.literal('accepted'),
            v.literal('declined'),
            v.literal('cancelled'),
            v.literal('completed')
        ),
        acceptedByCharacterId: v.optional(v.id('characters')),
        winnerCharacterId: v.optional(v.id('characters')),
        loserCharacterId: v.optional(v.id('characters')),
        lossReason: v.optional(v.union(v.literal('rolled_zero'), v.literal('timeout'))),
        currentRollMax: v.optional(v.number()),
        currentTurnCharacterId: v.optional(v.id('characters')),
        turnDeadline: v.optional(v.number()), // 24-hour timestamp deadline
        rolls: v.optional(v.array(v.object({
            characterId: v.id('characters'),
            roll: v.number(),
            outOf: v.number(),
            timestamp: v.number(),
        }))),
        winnerClaimed: v.optional(v.boolean()), // Ledger claim checkmark for winner
        loserClaimed: v.optional(v.boolean()), // Ledger claim checkmark for loser
        discordMessageId: v.optional(v.string()), // #black-void invite post (public challenges only)
        discordThreadId: v.optional(v.string()), // Live play-by-play thread on the invite post
        createdAt: v.number(),
        updatedAt: v.optional(v.number()),
    }).index('by_senderCharacterId_and_status', ['senderCharacterId', 'status'])
      .index('by_targetCharacterId_and_status', ['targetCharacterId', 'status'])
      .index('by_status', ['status'])
      .index('by_senderCharacterId', ['senderCharacterId'])
      .index('by_targetCharacterId', ['targetCharacterId'])
      .index('by_acceptedByCharacterId', ['acceptedByCharacterId'])
      .index('by_winnerCharacterId', ['winnerCharacterId'])
      .index('by_loserCharacterId', ['loserCharacterId']),
    characterDetails: defineTable({
        characterId: v.id('characters'),
        pathbuilderId: v.optional(v.number()),
        system: v.string(), // "PF2e"
        name: v.optional(v.string()),
        level: v.optional(v.number()),
        xp: v.optional(v.number()),
        ancestry: v.optional(v.string()),
        heritage: v.optional(v.string()),
        background: v.optional(v.string()),
        class: v.optional(v.string()),
        dualClass: v.optional(v.union(v.string(), v.null())),
        keyAbility: v.optional(v.union(
            v.literal('str'),
            v.literal('dex'),
            v.literal('con'),
            v.literal('int'),
            v.literal('wis'),
            v.literal('cha')
        )),
        alignment: v.optional(v.string()),
        deity: v.optional(v.string()),
        size: v.optional(v.string()),
        speed: v.optional(v.number()),
        hitPoints: v.optional(v.object({
            max: v.number(),
            current: v.number(),
            temporary: v.number(),
            dieSize: v.optional(v.number()),
            ancestryHP: v.optional(v.number()),
            classHP: v.optional(v.number()),
            bonusHP: v.optional(v.number()),
        })),
        armorClass: v.optional(v.object({
            total: v.number(),
            shieldBonus: v.optional(v.number()),
            unarmoredProf: v.optional(v.number()),
            equippedArmorName: v.optional(v.string()),
            shieldHardness: v.optional(v.number()),
            shieldCurrentHP: v.optional(v.number()),
            shieldMaxHP: v.optional(v.number()),
        })),
        saves: v.optional(v.object({
            fortitude: v.optional(v.object({
                bonus: v.number(),
                proficiency: v.optional(v.union(v.literal('U'), v.literal('T'), v.literal('E'), v.literal('M'), v.literal('L'))),
                profValue: v.optional(v.number()),
                itemBonus: v.optional(v.number()),
            })),
            reflex: v.optional(v.object({
                bonus: v.number(),
                proficiency: v.optional(v.union(v.literal('U'), v.literal('T'), v.literal('E'), v.literal('M'), v.literal('L'))),
                profValue: v.optional(v.number()),
                itemBonus: v.optional(v.number()),
            })),
            will: v.optional(v.object({
                bonus: v.number(),
                proficiency: v.optional(v.union(v.literal('U'), v.literal('T'), v.literal('E'), v.literal('M'), v.literal('L'))),
                profValue: v.optional(v.number()),
                itemBonus: v.optional(v.number()),
            })),
            perception: v.optional(v.object({
                bonus: v.number(),
                proficiency: v.optional(v.union(v.literal('U'), v.literal('T'), v.literal('E'), v.literal('M'), v.literal('L'))),
                profValue: v.optional(v.number()),
                itemBonus: v.optional(v.number()),
                vision: v.optional(v.union(v.literal('normal'), v.literal('low-light'), v.literal('darkvision'))),
            })),
        })),
        vision: v.optional(v.union(v.literal('normal'), v.literal('low-light'), v.literal('darkvision'))),
        abilities: v.optional(v.object({
            str: v.number(),
            dex: v.number(),
            con: v.number(),
            int: v.number(),
            wis: v.number(),
            cha: v.number(),
        })),
        skills: v.optional(v.record(v.string(), v.object({
            name: v.string(),
            modifier: v.number(),
            proficiency: v.optional(v.union(v.literal('U'), v.literal('T'), v.literal('E'), v.literal('M'), v.literal('L'))),
            ability: v.optional(v.string()),
            isLore: v.optional(v.boolean()),
        }))),
        conditions: v.optional(v.array(v.object({
            name: v.string(),
            value: v.optional(v.number()),
        }))),
        money: v.optional(v.object({
            cp: v.optional(v.number()),
            sp: v.optional(v.number()),
            gp: v.optional(v.number()),
            pp: v.optional(v.number()),
            totalInGold: v.optional(v.number()),
        })),
        gear: v.optional(v.object({
            weapons: v.optional(v.array(v.object({
                name: v.string(),
                die: v.optional(v.string()),
                damageType: v.optional(v.string()),
                attackBonus: v.optional(v.number()),
                potency: v.optional(v.number()),
                striking: v.optional(v.union(v.string(), v.null())),
                runes: v.optional(v.array(v.string())),
                traits: v.optional(v.array(v.string())),
                qty: v.number(),
            }))),
            armor: v.optional(v.array(v.object({
                name: v.string(),
                acBonus: v.optional(v.number()),
                potency: v.optional(v.number()),
                resilient: v.optional(v.string()),
                runes: v.optional(v.array(v.string())),
                worn: v.optional(v.boolean()),
                qty: v.number(),
            }))),
            equipment: v.optional(v.array(v.object({
                name: v.string(),
                qty: v.number(),
                bulk: v.optional(v.string()),
                container: v.optional(v.string()),
            }))),
        })),
        buildSummary: v.optional(v.object({
            classFeatures: v.optional(v.array(v.string())),
            ancestryFeats: v.optional(v.array(v.string())),
            classFeats: v.optional(v.array(v.string())),
            skillFeats: v.optional(v.array(v.string())),
            generalFeats: v.optional(v.array(v.string())),
            languages: v.optional(v.array(v.string())),
            specialResistances: v.optional(v.array(v.string())),
            feats: v.optional(v.array(v.string())),
            specials: v.optional(v.array(v.string())),
        })),
        rawExport: v.optional(v.any()), // Compact optional raw snapshot
        lastSyncedAt: v.number(),
    }).index('by_characterId', ['characterId']),
    voidObjectives: defineTable({
        monthKey: v.string(), // "YYYY-MM" (e.g. "2026-03")
        title: v.string(),
        description: v.string(),
        unit: v.optional(v.string()), // e.g. "bugs", "kills", "points"
        tier1Goal: v.number(),
        tier2Goal: v.number(),
        tier3Goal: v.number(),
        currentProgress: v.number(),
        deadline: v.number(), // timestamp for end of the month
    }).index('by_monthKey', ['monthKey']),
    voidObjectiveContributions: defineTable({
        monthKey: v.string(),
        characterId: v.id('characters'),
        amount: v.number(), // total contributed
        rewardClaimed: v.optional(v.boolean()),
        claimedTier: v.optional(v.number()), // 1, 2, 3 or 0 if none
        claimedRewardGP: v.optional(v.number()),
        claimedAt: v.optional(v.number()),
        lastSessionId: v.optional(v.id('sessions')),
    }).index('by_monthKey_character', ['monthKey', 'characterId'])
      .index('by_monthKey', ['monthKey'])
      .index('by_character', ['characterId']),
    sessionClaimedLogs: defineTable({
        sessionId: v.id('sessions'),
        characterId: v.id('characters'),
        claimedMoneyAmount: v.number(), // Amount of GP claimed for money cut at the time of claim
        claimedAt: v.number(),
    }).index('by_session_character', ['sessionId', 'characterId']),
    worldMaps: defineTable({
        worldId: v.id('worlds'),
        name: v.string(),
        slug: v.string(), // Unique identifier for URL parameter e.g. "overworld", "capital-city"
        isHomeMap: v.optional(v.boolean()),
        imageUrl: v.optional(v.string()), // Background map image URL
        tileUrl: v.optional(v.string()), // Tile pyramid URL template e.g. "https://maps.tarragon.be/slug_tiles_files/{z}/{x}_{y}.webp"
        tileSize: v.optional(v.number()), // Tile size in px (default 256)
        minZoom: v.optional(v.number()), // Minimum zoom level for tile pyramid
        maxZoom: v.optional(v.number()), // Maximum zoom level for tile pyramid
        width: v.optional(v.number()), // Base width in px (default 2000)
        height: v.optional(v.number()), // Base height in px (default 2000)
        // Hex / Square Grid settings
        gridType: v.optional(v.union(v.literal('none'), v.literal('hex'), v.literal('hex_flat'), v.literal('square'))),
        gridSize: v.optional(v.number()), // Grid cell size in px
        gridOffsetX: v.optional(v.number()),
        gridOffsetY: v.optional(v.number()),
        gridScale: v.optional(v.number()), // Real-world distance per cell (e.g. 6 miles)
        gridScaleUnit: v.optional(v.string()), // Unit (e.g. "miles", "km", "ft")
        isExplorationMap: v.optional(v.boolean()),
        revealedCells: v.optional(v.array(v.string())), // Array of "col,row" strings for revealed cells
        hideFromMenu: v.optional(v.boolean()), // Hide from top-left map dropdown for players
        imageUpdatedAt: v.optional(v.number()), // Timestamp to bust browser HTTP cache when image is updated at same URL
    }).index('by_worldId', ['worldId'])
      .index('by_worldId_slug', ['worldId', 'slug']),
    mapLayers: defineTable({
        mapId: v.id('worldMaps'),
        name: v.string(),
        imageUrl: v.optional(v.string()),
        tileUrl: v.optional(v.string()),
        tileSize: v.optional(v.number()),
        minZoom: v.optional(v.number()),
        maxZoom: v.optional(v.number()),
        order: v.number(),
        defaultEnabled: v.boolean(),
        allowUserToggle: v.boolean(),
        imageUpdatedAt: v.optional(v.number()),
    }).index('by_mapId', ['mapId']),
    mapPins: defineTable({
        mapId: v.id('worldMaps'),
        layerId: v.optional(v.id('mapLayers')),
        questId: v.optional(v.id('quests')), // Linked quest for quest markers
        x: v.number(), // Normalized 0-100% or px coordinate
        y: v.number(),
        title: v.string(),
        description: v.optional(v.string()),
        style: v.union(v.literal('icon'), v.literal('text_only')),
        icon: v.optional(v.string()), // Lucide icon name e.g. "MapPin", "Castle", "Skull"
        color: v.optional(v.string()),
        targetMapId: v.optional(v.id('worldMaps')), // Link to another map when clicked
        minZoom: v.optional(v.number()), // Optional zoom threshold for text popup
        gmOnly: v.optional(v.boolean()), // Secret pin visible only to world owner / GM
    }).index('by_mapId', ['mapId'])
      .index('by_questId', ['questId']),
    mapAreas: defineTable({
        mapId: v.id('worldMaps'),
        layerId: v.optional(v.id('mapLayers')),
        name: v.string(),
        description: v.optional(v.string()),
        points: v.array(v.object({ x: v.number(), y: v.number() })), // Polygon points
        color: v.optional(v.string()),
        fillOpacity: v.optional(v.number()), // 0 for invisible, 0.1-0.9 for transparent
        targetMapId: v.optional(v.id('worldMaps')), // Link to another map
        gmOnly: v.optional(v.boolean()), // Secret area visible only to world owner / GM
    }).index('by_mapId', ['mapId']),
    mapGridNotes: defineTable({
        mapId: v.id('worldMaps'),
        cellKey: v.string(), // "col,row" or point identifier
        x: v.optional(v.number()), // Normalized 0-100% coordinate
        y: v.optional(v.number()),
        userId: v.string(), // Clerk subject of the note creator
        authorName: v.optional(v.string()),
        note: v.string(),
        wikiLink: v.optional(v.string()), // Link or path to Void Wiki (https://void.tarragon.be)
        updatedAt: v.number(),
    }).index('by_mapId_cellKey', ['mapId', 'cellKey'])
      .index('by_mapId', ['mapId']),
    // Precomputed rankings so reactive queries read one small document instead of scanning a whole table.
    leaderboardCache: defineTable({
        key: v.string(),
        orderedCharacterIds: v.array(v.id('characters')), // best rank first
    }).index('by_key', ['key']),
    // Shared (user-independent) slice of the notification feed, rebuilt by cron so per-user subscriptions
    // read one small document instead of sessions/listings/bets. payload shape: see buildFeedPayload in notifications.ts.
    feedCache: defineTable({
        key: v.string(),
        payload: v.any(),
    }).index('by_key', ['key']),
    // Admin "usage stats" measurement: per-table counts/bytes, with an older baseline for growth estimates.
    usageSnapshots: defineTable({
        key: v.string(),
        takenAt: v.number(),
        tables: v.array(v.object({ name: v.string(), count: v.number(), bytes: v.number(), maxDocBytes: v.number() })),
        previousTakenAt: v.optional(v.number()),
        previousTables: v.optional(v.array(v.object({ name: v.string(), count: v.number(), bytes: v.number(), maxDocBytes: v.number() }))),
    }).index('by_key', ['key']),
    // One row per UTC day of the deployment's own function-call / database I/O usage (hourly cron, see usageForecast.ts).
    usageDays: defineTable({
        date: v.string(), // YYYY-MM-DD, UTC
        updatedAt: v.number(),
        seedStatus: v.optional(v.string()),
        metrics: v.record(v.string(), v.object({ day: v.number(), month: v.number() })),
    }).index('by_date', ['date']),
})


