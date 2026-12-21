/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as achievements from "../achievements.js";
import type * as activity from "../activity.js";
import type * as blackVoid from "../blackVoid.js";
import type * as blackVoidBets from "../blackVoidBets.js";
import type * as blackVoidDiscord from "../blackVoidDiscord.js";
import type * as blackVoidOrders from "../blackVoidOrders.js";
import type * as calendar from "../calendar.js";
import type * as characters from "../characters.js";
import type * as commendations from "../commendations.js";
import type * as crons from "../crons.js";
import type * as deathroll from "../deathroll.js";
import type * as discord from "../discord.js";
import type * as discordHelpers from "../discordHelpers.js";
import type * as discordInteractions from "../discordInteractions.js";
import type * as downtime from "../downtime.js";
import type * as downtimeHelpers from "../downtimeHelpers.js";
import type * as dungeonHelpers from "../dungeonHelpers.js";
import type * as external_api from "../external_api.js";
import type * as guildReport from "../guildReport.js";
import type * as http from "../http.js";
import type * as icsHelpers from "../icsHelpers.js";
import type * as lootDistribution from "../lootDistribution.js";
import type * as maps from "../maps.js";
import type * as migrations from "../migrations.js";
import type * as moneyHelpers from "../moneyHelpers.js";
import type * as notifications from "../notifications.js";
import type * as planning from "../planning.js";
import type * as questSyncHelpers from "../questSyncHelpers.js";
import type * as quests from "../quests.js";
import type * as quotes from "../quotes.js";
import type * as roles from "../roles.js";
import type * as sessions from "../sessions.js";
import type * as treasureGuide from "../treasureGuide.js";
import type * as usageAnalysis from "../usageAnalysis.js";
import type * as usageForecast from "../usageForecast.js";
import type * as usageStats from "../usageStats.js";
import type * as users from "../users.js";
import type * as voidObjectives from "../voidObjectives.js";
import type * as worlds from "../worlds.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  achievements: typeof achievements;
  activity: typeof activity;
  blackVoid: typeof blackVoid;
  blackVoidBets: typeof blackVoidBets;
  blackVoidDiscord: typeof blackVoidDiscord;
  blackVoidOrders: typeof blackVoidOrders;
  calendar: typeof calendar;
  characters: typeof characters;
  commendations: typeof commendations;
  crons: typeof crons;
  deathroll: typeof deathroll;
  discord: typeof discord;
  discordHelpers: typeof discordHelpers;
  discordInteractions: typeof discordInteractions;
  downtime: typeof downtime;
  downtimeHelpers: typeof downtimeHelpers;
  dungeonHelpers: typeof dungeonHelpers;
  external_api: typeof external_api;
  guildReport: typeof guildReport;
  http: typeof http;
  icsHelpers: typeof icsHelpers;
  lootDistribution: typeof lootDistribution;
  maps: typeof maps;
  migrations: typeof migrations;
  moneyHelpers: typeof moneyHelpers;
  notifications: typeof notifications;
  planning: typeof planning;
  questSyncHelpers: typeof questSyncHelpers;
  quests: typeof quests;
  quotes: typeof quotes;
  roles: typeof roles;
  sessions: typeof sessions;
  treasureGuide: typeof treasureGuide;
  usageAnalysis: typeof usageAnalysis;
  usageForecast: typeof usageForecast;
  usageStats: typeof usageStats;
  users: typeof users;
  voidObjectives: typeof voidObjectives;
  worlds: typeof worlds;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
