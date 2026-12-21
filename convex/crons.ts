import { cronJobs } from "convex/server";
import { api, internal } from "./_generated/api";

const crons = cronJobs();

/**
 * Daily cleanup of past availability data.
 * This runs at 00:00 every day.
 */
crons.daily(
  "delete past availability",
  { hourUTC: 0, minuteUTC: 0 },
  api.planning.cleanupOldAvailability
);

/**
 * Check for Black Void auction house items closing in under 1 hour
 * and send a warning alert to #black-void.
 */
crons.interval(
  "notify closing soon black void listings",
  { minutes: 5 },
  internal.blackVoidDiscord.checkClosingSoonListings
);

/**
 * Finalize Black Void item listings that have passed their expiry so winners
 * and sellers see them as completed.
 */
crons.interval(
  "close expired black void listings",
  { minutes: 5 },
  internal.blackVoid.closeExpiredListings
);

/**
 * Recompute the character leaderboard ranking used by character cards.
 * Replaces a per-subscriber full table scan with one scan per interval.
 */
crons.interval(
  "refresh character ranks",
  { minutes: 30 },
  internal.characters.refreshCharacterRanks
);

/**
 * Safety net for the pending-loot cache used by getUserBlackVoidNotifications; claims and lock changes
 * refresh it immediately, this catches other session edits (e.g. loot changes).
 */
crons.interval(
  "refresh pending loot cache",
  { minutes: 15 },
  internal.blackVoid.refreshPendingLootCache
);

/**
 * Rebuild the shared notification feed slice (see getNotificationFeed). New sessions/listings/bets
 * reach notification toasts within this interval.
 */
crons.interval(
  "refresh notification feed cache",
  { minutes: 5 },
  internal.notifications.refreshNotificationFeedCache
);

/**
 * Hourly snapshot of the deployment's own function-call and database I/O usage for the admin
 * usage forecast. Does nothing until CONVEX_USAGE_KEY is set.
 */
crons.cron(
  "pull convex usage",
  "5 * * * *",
  internal.usageForecast.pull
);

export default crons;
