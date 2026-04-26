import { createHash } from 'node:crypto';
import type { KitchenState } from '../../db/types.js';

const COUNTDOWN_RE = /data-countdown-to=["']([\d\-T:]+)["']/gi;
const OVEN_NUM_RE = /href=["']oven\.php\?num=(\d+)["']/gi;
const OVEN_LIST_ITEM_RE =
  /<li\b[\s\S]*?<a\b[^>]*href=["']oven\.php\?num=(\d+)["'][\s\S]*?<\/li>/gi;
const OVEN_LINK_RE =
  /<a\b[^>]*href=["']oven\.php\?num=(\d+)["'][\s\S]*?<\/a>/gi;

function toIsoFromEpoch(input: number): string {
  return new Date(input * 1000).toISOString();
}

function normalizeEpoch(value: unknown): number | null {
  if (value == null) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;

  // Support second and millisecond epochs.
  if (numeric > 10_000_000_000) {
    return Math.floor(numeric / 1000);
  }
  if (numeric < 1_000_000_000) {
    return null;
  }
  return Math.floor(numeric);
}

function isoToEpoch(input: string): number | null {
  const ms = Date.parse(input);
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

export function extractCountdownTimestamps(raw: string): string[] {
  const out: string[] = [];
  for (const match of raw.matchAll(COUNTDOWN_RE)) {
    const iso = match[1];
    if (isoToEpoch(iso) != null) {
      out.push(iso);
    }
  }
  return out;
}

export interface KitchenOverview {
  ovenNumbers: number[];
  maxOvens: number;
  orderedCountdowns: string[];
}

export interface KitchenActionAvailability {
  readyToStirOvenIds: number[];
  readyToTasteOvenIds: number[];
  readyToSeasonOvenIds: number[];
}

export function parseKitchenOverview(raw: string): KitchenOverview {
  const ovenNumbers: number[] = [];
  for (const match of raw.matchAll(OVEN_NUM_RE)) {
    const value = Number(match[1]);
    if (Number.isInteger(value) && value > 0) {
      ovenNumbers.push(value);
    }
  }

  const maxFromLinks = ovenNumbers.length > 0 ? Math.max(...ovenNumbers) : 0;
  const maxFromTextMatch = raw.match(
    /Max ovens currently:\s*<strong>(\d+)<\/strong>/i,
  );
  const maxFromText = maxFromTextMatch ? Number(maxFromTextMatch[1]) : 0;

  return {
    ovenNumbers,
    maxOvens: Math.max(maxFromLinks, maxFromText),
    orderedCountdowns: extractCountdownTimestamps(raw),
  };
}

function uniqueSorted(values: Iterable<number>): number[] {
  return [...new Set(values)].sort((a, b) => a - b);
}

function hasActionToken(
  block: string,
  action: 'stir' | 'taste' | 'season',
): boolean {
  return new RegExp(`\\b${action}(?:ing|ed|s)?\\b`, 'i').test(block);
}

export function parseKitchenActionAvailability(
  raw: string,
): KitchenActionAvailability {
  const readyToStirOvenIds: number[] = [];
  const readyToTasteOvenIds: number[] = [];
  const readyToSeasonOvenIds: number[] = [];

  const blocks = [...raw.matchAll(OVEN_LIST_ITEM_RE)];
  const matches = blocks.length > 0 ? blocks : [...raw.matchAll(OVEN_LINK_RE)];

  for (const match of matches) {
    const ovenNum = Number(match[1]);
    if (!Number.isInteger(ovenNum) || ovenNum <= 0) {
      continue;
    }

    const block = match[0];
    if (hasActionToken(block, 'stir')) {
      readyToStirOvenIds.push(ovenNum);
    }
    if (hasActionToken(block, 'taste')) {
      readyToTasteOvenIds.push(ovenNum);
    }
    if (hasActionToken(block, 'season')) {
      readyToSeasonOvenIds.push(ovenNum);
    }
  }

  return {
    readyToStirOvenIds: uniqueSorted(readyToStirOvenIds),
    readyToTasteOvenIds: uniqueSorted(readyToTasteOvenIds),
    readyToSeasonOvenIds: uniqueSorted(readyToSeasonOvenIds),
  };
}

export interface OvenStatus {
  nextCollectAt: string | null;
  nextStirAt: string | null;
  nextTasteAt: string | null;
  nextSeasonAt: string | null;
  orderedCountdowns: string[];
}

export function parseOvenStatus(raw: string): OvenStatus {
  const orderedCountdowns = extractCountdownTimestamps(raw);
  return {
    // In oven.php the first countdown is the active meal timer.
    nextCollectAt: orderedCountdowns[0] ?? null,
    // Then action timers appear in order: Stir, Taste, Season.
    nextStirAt: orderedCountdowns[1] ?? null,
    nextTasteAt: orderedCountdowns[2] ?? null,
    nextSeasonAt: orderedCountdowns[3] ?? null,
    orderedCountdowns,
  };
}

function findMeals(parsed: any): any[] {
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.meals)) return parsed.meals;
  if (Array.isArray(parsed?.kitchen?.meals)) return parsed.kitchen.meals;
  if (Array.isArray(parsed?.queue)) return parsed.queue;
  if (Array.isArray(parsed?.kitchenQueue)) return parsed.kitchenQueue;
  return [];
}

function mealEpoch(item: any): number | null {
  return (
    normalizeEpoch(item?.doneAtEpoch) ??
    normalizeEpoch(item?.readyAtEpoch) ??
    normalizeEpoch(item?.done_at_epoch) ??
    normalizeEpoch(item?.ready_at_epoch) ??
    normalizeEpoch(item?.done_at) ??
    normalizeEpoch(item?.ready_at) ??
    null
  );
}

export function parseKitchenStatus(
  raw: string,
  contentType: string | null,
): KitchenState {
  const trimmed = raw.trim();

  if (
    contentType?.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')
  ) {
    try {
      const parsed = JSON.parse(trimmed) as any;
      const meals = findMeals(parsed);

      const timestamps = meals
        .map((item: any) => mealEpoch(item))
        .filter((value: number | null): value is number => value != null);

      const nextEpoch = timestamps.length > 0 ? Math.min(...timestamps) : null;

      return {
        activeMeals: meals.length,
        nextCompletionAt: nextEpoch ? toIsoFromEpoch(nextEpoch) : null,
        nextStirAt: null,
        nextTasteAt: null,
        nextSeasonAt: null,
        readyToStirOvenIds: [],
        readyToTasteOvenIds: [],
        readyToSeasonOvenIds: [],
        source: 'json',
        rawHash: createHash('sha256').update(trimmed).digest('hex'),
      };
    } catch {
      // Fall through to HTML parser when JSON parsing fails.
    }
  }

  const htmlMealMatches =
    raw.match(/<[^>]*(?:kitchen-item|meal-row|data-meal-id)[^>]*>/gi) ?? [];
  const overview = parseKitchenOverview(raw);
  const availability = parseKitchenActionAvailability(raw);
  const epochMatches = [
    ...raw.matchAll(
      /data-(?:done|ready|complete)-epoch=["']?(\d{9,10})["']?/gi,
    ),
  ];
  const msEpochMatches = [
    ...raw.matchAll(
      /data-(?:done|ready|complete)-(?:at|time)=["']?(\d{12,13})["']?/gi,
    ),
  ];

  const isoMatches = [
    ...raw.matchAll(
      /data-(?:done|ready|complete)-(?:iso|at)=["']?(\d{4}-\d{2}-\d{2}T[^"']+)["']?/gi,
    ),
  ];

  const htmlTimestamps = [
    ...epochMatches.map((m) => normalizeEpoch(m[1])),
    ...msEpochMatches.map((m) => normalizeEpoch(m[1])),
    ...isoMatches.map((m) => {
      return isoToEpoch(m[1]);
    }),
    ...overview.orderedCountdowns.map((iso) => isoToEpoch(iso)),
  ].filter((value: number | null): value is number => value != null);

  const nextEpoch =
    htmlTimestamps.length > 0 ? Math.min(...htmlTimestamps) : null;

  const inferredActiveMeals =
    htmlMealMatches.length > 0
      ? htmlMealMatches.length
      : overview.ovenNumbers.length;

  return {
    activeMeals: inferredActiveMeals,
    nextCompletionAt: nextEpoch ? toIsoFromEpoch(nextEpoch) : null,
    nextStirAt: null,
    nextTasteAt: null,
    nextSeasonAt: null,
    readyToStirOvenIds: availability.readyToStirOvenIds,
    readyToTasteOvenIds: availability.readyToTasteOvenIds,
    readyToSeasonOvenIds: availability.readyToSeasonOvenIds,
    source:
      inferredActiveMeals > 0 ||
      epochMatches.length > 0 ||
      overview.orderedCountdowns.length > 0
        ? 'html'
        : 'unknown',
    rawHash: createHash('sha256').update(raw).digest('hex'),
  };
}
