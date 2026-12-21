<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

# Developer & Agent Guidelines for Guild of The Void

## 1. Convex Architecture & Resource Limits

All backend code in `convex/` must strictly adhere to the following platform resource limits and performance constraints to avoid database I/O spikes and transaction timeouts:

### Platform Limits & Constraints
* **Document Size**: Maximum **1 MB** total size per document (UTF-8 encoded). Avoid storing unbounded arrays inside a single document (e.g. `v.array(v.object(...))`). Store child records in dedicated tables using foreign keys (`v.id("tableName")`).
* **Array & Object Limits**: Maximum **8,192 elements** per array field; maximum **1,024 entries** per object field.
* **Transaction Caps**: A single mutation/query transaction allows at most **32,768 documents read** (or 16 MB) and **8,192 documents written** (or 16 MB).
* **Execution Timeout**: Query and mutation functions must complete within **10 seconds**.

### Database I/O Optimization Rules
* **Mandatory Indexing**: **NEVER** use `.collect()` or `.filter()` without a preceding `.withIndex()`. Scans over unindexed collections read every document in memory and rapidly consume database I/O.
* **Bounded Queries**: Unbounded table queries MUST use `.take(n)` or `.paginate(...)`. Never rely on `.collect()` for growing collections.
* **Event-Driven Updates (No Polling Loops)**: **NEVER** use `setInterval` or continuous background polling to trigger mutations or query re-evaluations. Trigger syncs and evaluations strictly on user actions (clicks, page loads, auth state changes).
* **Client-Side Throttling**: Heavy sync mutations (e.g. `users.syncUser`) MUST be guarded by client-side throttling (e.g. 5-minute `sessionStorage` cooldown) to prevent repeated backend calls during SPA navigation.
* **Reactive Scan Cost**: A subscribed query re-runs in full whenever any document it read changes, so a full-table scan in a `query` is re-billed for every open tab on every write. Never scan `characters`, `sessions`, `users` or `worlds` in a reactive query; read a precomputed document instead (see `leaderboardCache` / `refreshCharacterRanks`), and skip subscriptions (`useQuery(..., 'skip')`) for UI that isn't visible (e.g. closed dialogs).
* **Enforced Check**: `npm run check:convex` fails on new unindexed `.query(...).collect()` calls (baseline in `scripts/convex-reads-baseline.json`). Run it with `npx tsc --noEmit` before finishing any Convex change.
* **Diff Validation**: Before calling `ctx.db.patch()`, verify that field values have actually changed (`isDiff`) to eliminate zero-change database write transactions.

---

## 2. Clerk Authentication & API Limits

### Rate Limits & Auth Rules
* **Rate Limits**: Clerk Backend REST API enforces a rate limit of **20 requests/second** per IP / instance. Avoid calling raw Clerk APIs inside Convex queries/mutations.
* **JWT Caching**: Session JWTs issued by Clerk have short lifespans (~60s). `ConvexProviderWithAuth` automatically handles background token refreshes.
* **Server-Side Identity Verification**:
  * **ALWAYS** obtain user identity via `ctx.auth.getUserIdentity()`.
  * **NEVER** accept a client-supplied `userId` parameter as the sole authorization mechanism.
  * **Canonical Identifier**: Prefer `identity.tokenIdentifier` for database lookups and document ownership checks.

---

## 3. Frontend & React Standards

* **Strict Rules of Hooks**: NEVER invoke React hooks (`useState`, `useQuery`, `useMutation`, `useAction`, `useUser`, `useEffect`, etc.) conditionally or after early returns (e.g. `if (characters.length === 0) return ...`). Always place all hook initializations at the top level of the component.
* **Component Modularity**: Keep container files under 400 lines; extract dialog tabs and complex forms into dedicated subcomponents.
* **Dark Theme Standard**: Void Guild operates exclusively in dark mode (`.dark`). Never introduce light theme toggles or overrides.

---

## 4. Discord & Third-Party Integrations

* **Channel Targeting**: Use `process.env.DISCORD_CHANNEL_ID` for `#ouroubouros-inn` activity feed / character quotes, and `process.env.DISCORD_FORUM_CHANNEL_ID` for session forum threads.
* **Black Void Notifications**: Use `process.env.DISCORD_BV_CHANNEL_ID` for `#black-void` auction listings, service inquiries, and Deathroll betting duels. Public deathroll challenges post an invite embed that updates in place as a live scoreboard. When accepted, a play-by-play thread is created; the opening thread message pings the two betters (if their Discord accounts are linked) with character names pitted against each other, automatically adding them to the thread while keeping subsequent roll turns embed-only to prevent mention spam.
* **Plain Markdown & Embed Suppression**: Quote broadcasts must be formatted in plain markdown using a blockquote callout (`> “quote”\n— **Name** in [World](url)`). Always set `flags: 4` (`SUPPRESS_EMBEDS`) in the Discord API payload to suppress automatic URL link preview cards.
* **Resilient Execution**: External API calls inside Convex actions should handle errors gracefully and never roll back successful local database mutations.

---

## 5. Code Quality & Verification

* **Strict TypeScript**: Run `npx tsc --noEmit` before declaring any task complete. 0 errors allowed.
* **Read Check**: Run `npm run check:convex` (no new unindexed `.collect()` calls).
* **Production Build**: Run `npm run build` to ensure static page generation and Next.js bundle succeed cleanly.
* **Single-Source Docstrings**: Preserve existing comments and docstrings.
* **Error Handling**: Log and address root causes—never wrap failing logic in empty `catch` blocks or dummy fallbacks.

---

## 6. Domain Rules: GM Characters vs. Player Characters

* **GM Character Separation**: In any session `s`, `s.gmCharacter` represents the Voidmaster running the session and receiving GM XP. The GM character is **never** an active party member / player character in that session.
* **Strict "Played Together" Exclusion**: GM characters must **never** be counted as "playing together" with players in sessions they ran. Mutual session counts, mutual streaks, and "Played Together" relationships only apply to sessions where **both** characters participated as active player characters (`s.characters` excluding `s.gmCharacter`).
* **Companion & "Best Friend" Calculations**: A GM character must never be listed or tallied as a companion or "Best Friend" for any player character, nor can a GM character accumulate player companions from sessions they GMed.
* **Attendance & World Streaks**:
  * Running a session as a GM (`s.gmCharacter === character._id`) must **never** increment a character's player attendance streak or world streak, nor can it count as a world session played by that character.
  * Running a session as a GM does **not** break a character's ongoing player attendance streak (it is skipped neutrally).
* **Achievements & Milestones**: Companion milestones (e.g. `character_streak_3/5/10`) and world streak achievements must strictly evaluate only active player attendee records (`s.characters` where `s.gmCharacter !== charId`).

---

## 7. Admin Mode

* On session and world pages, admin-only UI must be gated by `useAdminMode().isAdmin` (`components/AdminModeProvider.tsx`), never by a raw `useQuery(api.sessions.isAdminQuery)`. Admin mode is off by default so admins see the same page as everyone else; the owner always sees their own edit controls.
* Server-side authorization still uses `isAdmin(ctx)`; admin mode is a UI filter only.

## 8. Discord Bot Integration

* Void Guild slash commands run in the separate `discord-bot` project (`src/voidguild/`), not in `app/api/interactions/route.ts`. Changes to command behaviour must be made there and the bot redeployed. See the `discord-bot` README, section 4.

## 9. Guild Report

* `/report` (`components/report/`) is a December-only, story-style yearly recap. Data comes from one query, `convex/guildReport.ts` `getGuildReport`, which returns `null` outside December. The home prompt/banner use the cheap `getPromptState` query; the answer is stored on `users.guildReportResponse`.
* The shareable image is drawn on a canvas (`shareImage.ts`), not captured from the DOM. GM-run sessions never count as player sessions.

## 10. Dungeon Quests

* **Floor vs. level**: never mix them. A *floor* is a step of the dungeon (one session each); a *level* is the PF / D&D character level of the content. User-facing text says "Floor" for floors and "Level" only for PF / D&D levels. The stored fields keep their legacy names but always mean floors: `totalDungeonLevels` (total floors), `currentDungeonLevel` (active floor, 1-based), `dungeonEntrances[].startLevel` (start floor).
* **Entrances** (`dungeonEntrances`) are alternate starting floors, effectively separate quests. 2+ are required (a single entrance is dropped), never more than the total floors, each with a unique start floor in `1..total` and a name. Rules and the level math live in `convex/dungeonHelpers.ts` (`normalizeDungeonEntrances`, `levelsAtFloor`); `quests.createQuest`/`updateQuest` and `external_api.createQuest`/`updateQuest` all use them.
* **Quest level "V"**: with 2+ entrances the quest has no level of its own; each entrance carries `levelPF` / `levelDnD` at its start floor. The stored quest `levelPF`/`levelDnD` are derived from the active floor (entrance level + 1 per floor), so XP/filters keep working. The UI and Discord show "V" instead of a number. These rules apply only when `isDungeon` is true.
* **Cleared entrances are hidden**: `availableEntrances(entrances, currentFloor)` keeps entrances whose start floor is at or below the active floor's depth (`startLevel >= currentDungeonLevel`). It is derived, nothing is stored, so lowering the active floor brings them back. Use it for every entrance list, badge, picker and Discord embed, and for the "V" check. The quest edit dialog shows all entrances. Exception: the session page's quest card and the session's Select Quest dialog also show cleared entrances as a plain struck-through name (not selectable), so players see the progress.
* **Picking an entrance for a session**: the Select Quest dialog (`SessionManagement.tsx`) lists entrances as buttons; clicking one runs `quests.setDungeonLevel` and then selects the quest, so the session level follows. The tactical Treasure Guide follows the quest level and has a Floor selector to prepare loot for deeper floors.
* **Quest edit modal** (`components/quests/QuestDialog.tsx`): help text lives in `HelpHint` (?) popovers (`components/ui/help-hint.tsx`, hover or tap). `DungeonFloorDiagram.tsx` draws the floor layout, floating beside the modal at `xl` and inline below that.
* **Discord bot**: `getQuestLevelStr` is duplicated in `discord-bot/src/voidguild/discordHelpers.ts` (with a local `availableEntrances`). Keep both copies in sync and redeploy the bot; it is not run from this repo.

## 11. Usage Forecast

* The admin **Usage Stats** dialog (`components/UsageStatsDialog.tsx`) starts with `components/UsageForecast.tsx`: function calls and database I/O against the free plan caps, with a month-end projection and spike detection. Caps and thresholds live in `convex/usageAnalysis.ts` (pure, client-importable).
* Data: the hourly cron `usageForecast.pull` reads the deployment's own beta `/api/v1/get_current_usage` and keeps one `usageDays` row per UTC day for 62 days. It needs `CONVEX_USAGE_KEY` (a deploy key) in the Convex env, set with `npx convex env set --prod CONVEX_USAGE_KEY "<key>"`; without it the dialog shows the setup step. The `overview` query returns raw records and the client runs `analyze` (queries can't read the clock).
* Warnings are in-UI only: banners in the dialog, and the user-menu entry reads "Usage Stats (limit warning)" when a metric is `warn` or `danger`. The scan-based stats below it (`usageStats.ts`) are separate and still cost database I/O when run.
