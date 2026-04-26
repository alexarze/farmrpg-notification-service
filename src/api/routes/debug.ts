import { z } from 'zod';
import type { DebugFetchResponse } from '../contracts/debug.js';
import { env } from '../../config/env.js';
import {
  extractCountdownTimestamps,
  parseKitchenActionAvailability,
  parseKitchenOverview,
  parseKitchenStatus,
} from '../../farmrpg/parsers/kitchen.js';

const debugFetchSchema = z.object({
  baseUrl: z.string().url().optional(),
  path: z.string().min(1),
  method: z.enum(['GET', 'POST']).default('GET'),
  sessionCookie: z.string().optional(),
  accept: z.string().optional(),
  xRequestedWith: z.boolean().default(true),
  extraHeadersJson: z.string().optional(),
  requestBody: z.string().optional(),
  timeoutMs: z.coerce.number().int().min(1000).max(60000).default(15000),
});

function mergeSetCookies(
  original: string,
  setCookies: string[],
): string | null {
  if (setCookies.length === 0) return null;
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
  if (!changed) return null;
  return [...map.entries()].map(([n, v]) => `${n}=${v}`).join('; ');
}

function buildKitchenParserDebug(raw: string, contentType: string | null) {
  const countdowns = extractCountdownTimestamps(raw);
  const overview = parseKitchenOverview(raw);
  const actions = parseKitchenActionAvailability(raw);
  const status = parseKitchenStatus(raw, contentType);

  return {
    countdowns,
    countdownCount: countdowns.length,
    kitchenOverview: overview,
    actionAvailability: actions,
    kitchenStatus: status,
  } satisfies DebugFetchResponse['parsers']['kitchen'];
}

export async function debugRoutes(fastify: any): Promise<void> {
  fastify.post('/debug/fetch', async (request: any, reply: any) => {
    const parsed = debugFetchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid debug request payload',
        details: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    let url: string;
    try {
      url = new URL(
        input.path,
        input.baseUrl ?? env.FARMRPG_BASE_URL,
      ).toString();
    } catch {
      return reply
        .code(400)
        .send({ error: 'Invalid baseUrl/path combination' });
    }

    const headers: Record<string, string> = {
      Accept: input.accept || 'application/json, text/html;q=0.9, */*;q=0.8',
      'User-Agent': 'farmrpg-notification-service/debug-dashboard',
    };

    if (input.xRequestedWith) {
      headers['X-Requested-With'] = 'XMLHttpRequest';
    }
    if (input.sessionCookie) {
      headers.Cookie = input.sessionCookie;
    }

    if (input.extraHeadersJson) {
      try {
        const extra = JSON.parse(input.extraHeadersJson) as Record<
          string,
          unknown
        >;
        for (const [k, v] of Object.entries(extra)) {
          if (typeof v === 'string') {
            headers[k] = v;
          }
        }
      } catch {
        return reply
          .code(400)
          .send({ error: 'extraHeadersJson must be valid JSON object' });
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    const started = Date.now();

    try {
      const response = await fetch(url, {
        method: input.method,
        headers,
        body: input.method === 'POST' ? (input.requestBody ?? '') : undefined,
        signal: controller.signal,
      });

      const rawBodyFull = await response.text();
      const rawBody =
        rawBodyFull.length > 200_000
          ? rawBodyFull.slice(0, 200_000) + '\n\n[TRUNCATED]'
          : rawBodyFull;

      const responseHeaders: Record<string, string> = {};
      for (const [key, value] of response.headers.entries()) {
        responseHeaders[key] = value;
      }

      const setCookies: string[] =
        typeof (response.headers as any).getSetCookie === 'function'
          ? (response.headers as any).getSetCookie()
          : (() => {
              const h = response.headers.get('set-cookie');
              return h ? [h] : [];
            })();
      const mergedCookie = input.sessionCookie
        ? mergeSetCookies(input.sessionCookie, setCookies)
        : null;
      const kitchenParserDebug = buildKitchenParserDebug(
        rawBodyFull,
        response.headers.get('content-type'),
      );

      return {
        meta: {
          url,
          status: response.status,
          statusText: response.statusText,
          ok: response.ok,
          durationMs: Date.now() - started,
          contentType: response.headers.get('content-type') || null,
          bodyLength: rawBodyFull.length,
          truncated: rawBodyFull.length > rawBody.length,
          responseHeaders,
          setCookies,
        },
        parsers: {
          kitchen: kitchenParserDebug,
        },
        mergedCookie,
        rawBody,
      } satisfies DebugFetchResponse;
    } catch (error: any) {
      const message =
        error?.name === 'AbortError'
          ? `Request timed out after ${input.timeoutMs}ms`
          : error?.message || 'Unknown fetch error';
      return reply.code(502).send({ error: message, url });
    } finally {
      clearTimeout(timer);
    }
  });
}
