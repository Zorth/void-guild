import { availableEntrances } from "./dungeonHelpers";

export const DISCORD_API_BASE = "https://discord.com/api/v10";
export const DISCORD_PP_EMOJI = "<a:PP:1560443992020353084>";
export const DISCORD_GP_EMOJI = "<a:GP:1560328903397212190>";
export const DISCORD_SP_EMOJI = "<a:SP:1560338662175019130>";
export const DISCORD_CP_EMOJI = "<a:CP:1560444022378594324>";

/**
 * Replaces currency abbreviations (PP, GP, SP, CP) in text with Discord custom emotes.
 */
export const formatDiscordCurrency = (text: string): string => {
  if (!text) return "";
  return text
    .replace(/\bPP\b/g, DISCORD_PP_EMOJI)
    .replace(/\bGP\b/g, DISCORD_GP_EMOJI)
    .replace(/\bSP\b/g, DISCORD_SP_EMOJI)
    .replace(/\bCP\b/g, DISCORD_CP_EMOJI);
};

/**
 * Returns formatted quest level string for Discord display. Pass the session's system to show only
 * that system's level (a session is always one system); without it both levels are listed.
 */
export const getQuestLevelStr = (q: any, compact = false, system?: "PF" | "DnD"): string => {
  const pf = q.levelPF ?? (q.levelDnD === undefined ? q.level : undefined);
  const dnd = q.levelDnD;
  let base = "Lvl ?";
  if (system === "PF") base = pf !== undefined ? `Lvl ${pf}` : "Lvl ?";
  else if (system === "DnD") base = dnd !== undefined ? `Lvl ${dnd}` : "Lvl ?";
  else if (pf !== undefined && dnd !== undefined) base = `Lvl PF:${pf}/DnD:${dnd}`;
  else if (pf !== undefined) base = `Lvl PF:${pf}`;
  else if (dnd !== undefined) base = `Lvl DnD:${dnd}`;
  // Several entrances: each has its own level, so the quest level is "V" (varies).
  if (q.isDungeon && availableEntrances(q.dungeonEntrances, q.currentDungeonLevel).length > 1) base = "Lvl V";

  if (q.isDungeon) {
    const showTotal = Boolean(q.showTotalDungeonLevels);
    const remaining = Math.max(0, (q.totalDungeonLevels || 1) - (q.currentDungeonLevel || 1) + 1);
    if (compact) {
      base += showTotal ? ` 🏰 [${remaining} left]` : ` 🏰 [Dungeon]`;
    } else {
      base += " 🏰 Dungeon";
    }
  }
  return base;
};

/**
 * Dungeon progress and entrances as small Discord subtext lines, or "" for non-dungeon quests.
 */
export const getDungeonDetailStr = (q: any): string => {
  if (!q.isDungeon) return "";
  const current = q.currentDungeonLevel || 1;
  const total = q.totalDungeonLevels || 1;
  const lines: string[] = [];
  if (q.showTotalDungeonLevels) {
    const remaining = Math.max(0, total - current + 1);
    lines.push(`-# 🏰 Floor ${current} of ${total} • ${remaining} session${remaining === 1 ? "" : "s"} left`);
  }
  const entrances = availableEntrances(q.dungeonEntrances, current);
  if (entrances.length > 1) {
    lines.push(`-# 🚪 Entrances: ${entrances.map((e: any) => `${e.name} (Floor ${e.startLevel})`).join(" · ")}`);
  }
  return lines.join("\n");
};

/**
 * Formats multi-line text into clean Discord blockquotes.
 * 
 * Discord Markdown requires "> " (greater-than + space) for each line of a quote.
 * A bare ">" without a trailing space is rendered by Discord as a literal text character ">"!
 * This helper strips accidental pre-existing quote markers, collapses excessive empty lines,
 * and ensures every non-empty line begins with "> " and empty lines use "> " (with space)
 * so Discord renders a seamless vertical embedded bar.
 */
export const formatDiscordBlockquote = (text: string): string => {
  if (!text) return "";
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()
    .split("\n");

  const formattedLines: string[] = [];
  let prevWasEmpty = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      if (!prevWasEmpty && formattedLines.length > 0) {
        formattedLines.push("> ");
        prevWasEmpty = true;
      }
    } else {
      // Strip any accidental leading markdown quote marker if entered by user (e.g. "> " or ">")
      const cleanLine = trimmed.replace(/^>\s*/, "");
      if (cleanLine.length > 0) {
        formattedLines.push(`> ${cleanLine}`);
        prevWasEmpty = false;
      }
    }
  }

  // Remove trailing empty blockquote lines
  while (formattedLines.length > 0 && formattedLines[formattedLines.length - 1] === "> ") {
    formattedLines.pop();
  }

  return formattedLines.join("\n");
};

/**
 * Formats an in-game date object into calendar string representation.
 */
export const formatInGameDate = (ig: any, eras: any[] = [], globalYearZero: boolean = false): string => {
  if (!ig) return "";

  const formatPart = (y: number, m: number, d: number) => {
    if (ig.era) {
      return `${ig.era} ${y}/${String(m + 1).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
    }

    if (!eras || eras.length === 0) {
      return `${y}/${String(m + 1).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
    }

    // Sort eras by their date (year) ascending to find the right one
    const sortedEras = [...eras].sort((a, b) => {
      const yearA = typeof a.date === 'object' ? a.date.year : a.date;
      const yearB = typeof b.date === 'object' ? b.date.year : b.date;
      return yearA - yearB;
    });

    // Find the era that this year falls into
    let currentEra = sortedEras[0];
    for (const era of sortedEras) {
      const eraDateValue = typeof era.date === 'object' ? era.date.year : era.date;
      if (y >= eraDateValue) {
        currentEra = era;
      } else {
        break;
      }
    }

    const eraDateValue = typeof currentEra.date === 'object' ? currentEra.date.year : currentEra.date;

    let eraYear;
    // If restart is false, we show the absolute year
    const yearZeroExists = currentEra.year_zero_exists ?? currentEra.settings?.year_zero_exists ?? globalYearZero;
    if (currentEra.settings?.restart === false) {
      eraYear = y;
    } else {
      eraYear = y - eraDateValue + (yearZeroExists ? 0 : 1);
    }

    let eraLabel = currentEra.abbreviation || currentEra.name;
    if (currentEra.name.length > 15 && !currentEra.abbreviation) {
      eraLabel = currentEra.name
        .split(/[\s-]+/)
        .map((word: string) => word[0]?.toUpperCase())
        .join('');
    }

    return `${eraLabel} ${eraYear}/${String(m + 1).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
  };

  const start = formatPart(ig.year, ig.month, ig.day);
  if (ig.endDay) {
    const ey = ig.endYear ?? ig.year;
    const em = ig.endMonth ?? ig.month;
    const end = formatPart(ey, em, ig.endDay);
    return `${start} - ${end}`;
  }
  return start;
};
