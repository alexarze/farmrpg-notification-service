import { env } from '../config/env.js';
import { FarmRpgClient } from '../farmrpg/client.js';
import {
  createEvent,
  getLastKitchenState,
  getSessionCookie,
  isTargetEnabled,
  saveKitchenState,
  saveSessionCookie,
} from '../db/repo.js';
import { detectKitchenEvents } from './detector.js';
import { logger } from '../lib/logger.js';

const pollLogger = logger.child({ module: 'polling', target: 'kitchen' });

export async function runKitchenPoll(
  userId: string,
): Promise<{ ok: boolean; message: string }> {
  if (!(await isTargetEnabled(userId, 'kitchen'))) {
    return { ok: true, message: 'Kitchen target disabled' };
  }

  const sessionCookie =
    (await getSessionCookie(userId)) || env.FARMRPG_SESSION_COOKIE;

  if (!sessionCookie.trim()) {
    return { ok: false, message: 'FARMRPG_SESSION_COOKIE is not configured' };
  }

  const client = new FarmRpgClient();
  const previous = await getLastKitchenState(userId);
  const {
    state: current,
    diagnostics,
    updatedCookie,
  } = await client.fetchKitchenState(sessionCookie);

  if (env.LOG_LEVEL === 'debug' || env.LOG_LEVEL === 'info') {
    pollLogger.info(
      {
        ovensChecked: diagnostics.ovensChecked,
        soonestCollectAt: diagnostics.soonestCollectAt,
        readyToStirOvenIds: diagnostics.readyToStirOvenIds,
        readyToTasteOvenIds: diagnostics.readyToTasteOvenIds,
        readyToSeasonOvenIds: diagnostics.readyToSeasonOvenIds,
      },
      'Kitchen parse diagnostics',
    );
  }

  if (updatedCookie) {
    // farmrpg_token (and possibly other cookies) rotated — persist for next poll
    env.FARMRPG_SESSION_COOKIE = updatedCookie;
    await saveSessionCookie(userId, updatedCookie);
  }

  const events = detectKitchenEvents(previous, current);
  for (const event of events) {
    await createEvent({
      userId,
      target: 'kitchen',
      eventType: event.eventType,
      title: event.title,
      body: event.body,
      payload: event.payload,
      idempotencyParts: event.idempotencyParts,
    });
  }

  await saveKitchenState(userId, current);
  return {
    ok: true,
    message: `Kitchen polled; detected ${events.length} event(s)`,
  };
}
