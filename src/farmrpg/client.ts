import { env } from '../config/env.js';
import {
  parseKitchenActionAvailability,
  parseKitchenOverview,
  parseKitchenStatus,
} from './parsers/kitchen.js';
import type { KitchenState } from '../db/types.js';
import { logger } from '../lib/logger.js';

const clientLogger = logger.child({ module: 'farmrpg-client' });

export interface KitchenPollDiagnostics {
  soonestCollectAt: string | null;
  ovensChecked: number;
  readyToStirOvenIds: number[];
  readyToTasteOvenIds: number[];
  readyToSeasonOvenIds: number[];
}

export interface KitchenFetchResult {
  state: KitchenState;
  diagnostics: KitchenPollDiagnostics;
  /** Merged cookie string if any tokens were rotated by the server, undefined if unchanged. */
  updatedCookie?: string;
}

export interface SessionValidationResult {
  ok: boolean;
  message: string;
  updatedCookie?: string;
}

/**
 * Merge refreshed cookies from Set-Cookie response headers into the original cookie string.
 * Returns undefined if nothing changed.
 */
function applySetCookies(
  original: string,
  setCookies: string[],
): string | undefined {
  if (setCookies.length === 0) return undefined;

  const map = new Map<string, string>();
  for (const pair of original.split(';')) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    map.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }

  let changed = false;
  for (const sc of setCookies) {
    const semi = sc.indexOf(';');
    const nameVal = semi === -1 ? sc : sc.slice(0, semi);
    const eq = nameVal.indexOf('=');
    if (eq === -1) continue;
    const name = nameVal.slice(0, eq).trim();
    const value = nameVal.slice(eq + 1).trim();
    if (map.get(name) !== value) {
      map.set(name, value);
      changed = true;
    }
  }

  if (!changed) return undefined;
  return [...map.entries()].map(([n, v]) => `${n}=${v}`).join('; ');
}

export class FarmRpgClient {
  private async fetchPage(
    path: string,
    sessionCookie: string,
  ): Promise<{
    raw: string;
    contentType: string | null;
    updatedCookie?: string;
  }> {
    const url = new URL(path, env.FARMRPG_BASE_URL).toString();

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Cookie: sessionCookie,
        Accept: '*/*',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: env.FARMRPG_BASE_URL + '/',
        'User-Agent': 'farmrpg-notification-service/0.1',
      },
    });

    if (!response.ok) {
      throw new Error(
        `FarmRPG request failed with status ${response.status} at ${path}`,
      );
    }

    const raw = await response.text();
    if (!raw.trim()) {
      clientLogger.warn(
        {
          path,
          status: response.status,
          contentType: response.headers.get('content-type'),
          bodyLength: raw.length,
          sessionCookieConfigured: Boolean(sessionCookie.trim()),
          sessionCookieLength: sessionCookie.length,
        },
        'FarmRPG returned an empty body; session cookie may be invalid, expired, or missing required auth cookies',
      );
    }

    if (env.LOG_LEVEL === 'debug') {
      const preview = raw.slice(0, 1200).replace(/\s+/g, ' ').trim();
      clientLogger.debug(
        {
          path,
          status: response.status,
          contentType: response.headers.get('content-type'),
          bodyLength: raw.length,
          bodyPreview: preview,
          previewTruncated: raw.length > 1200,
        },
        'FarmRPG raw response preview',
      );
    }

    const setCookies =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [];
    const updatedCookie = applySetCookies(sessionCookie, setCookies);

    return {
      raw,
      contentType: response.headers.get('content-type'),
      updatedCookie,
    };
  }

  async fetchKitchenState(sessionCookie: string): Promise<KitchenFetchResult> {
    const kitchenPage = await this.fetchPage(
      env.FARMRPG_KITCHEN_PATH,
      sessionCookie,
    );

    const state = parseKitchenStatus(kitchenPage.raw, kitchenPage.contentType);
    const overview = parseKitchenOverview(kitchenPage.raw);
    const availability = parseKitchenActionAvailability(kitchenPage.raw);
    const ovenIds =
      overview.ovenNumbers.length > 0
        ? [...new Set(overview.ovenNumbers)].sort((a, b) => a - b)
        : Array.from({ length: overview.maxOvens }, (_, i) => i + 1);

    const diagnostics: KitchenPollDiagnostics = {
      soonestCollectAt: state.nextCompletionAt,
      ovensChecked: ovenIds.length,
      readyToStirOvenIds: availability.readyToStirOvenIds,
      readyToTasteOvenIds: availability.readyToTasteOvenIds,
      readyToSeasonOvenIds: availability.readyToSeasonOvenIds,
    };

    return { state, diagnostics, updatedCookie: kitchenPage.updatedCookie };
  }

  async validateSessionCookie(
    sessionCookie: string,
  ): Promise<SessionValidationResult> {
    const kitchenPage = await this.fetchPage(
      env.FARMRPG_KITCHEN_PATH,
      sessionCookie,
    );
    const raw = kitchenPage.raw.trim();
    if (!raw) {
      return {
        ok: false,
        message:
          'FarmRPG returned an empty body. The session cookie is likely invalid, expired, or missing required auth cookies.',
      };
    }

    const overview = parseKitchenOverview(kitchenPage.raw);
    const looksLikeKitchenPage =
      overview.maxOvens > 0 ||
      overview.ovenNumbers.length > 0 ||
      kitchenPage.raw.includes('/oven.php?num=') ||
      kitchenPage.raw.includes('data-countdown-to=') ||
      /kitchen/i.test(kitchenPage.raw);

    if (!looksLikeKitchenPage) {
      return {
        ok: false,
        message:
          'FarmRPG responded, but the page did not look like the authenticated kitchen page. Double-check that the full Cookie header was pasted.',
      };
    }

    return {
      ok: true,
      message: 'FarmRPG session validated successfully.',
      updatedCookie: kitchenPage.updatedCookie,
    };
  }
}
