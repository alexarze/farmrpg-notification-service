import { z } from 'zod';
import { env, isWebPushConfigured } from '../../config/env.js';
import {
  createEvent,
  getSessionCookie,
  listSubscriptions,
  saveSessionCookie,
} from '../../db/repo.js';
import { FarmRpgClient } from '../../farmrpg/client.js';
import { dispatchPendingEvents } from '../../notifications/webpush.js';

const farmRpgClient = new FarmRpgClient();
const farmRpgSessionSchema = z.object({
  sessionCookie: z.string().min(1),
});

function normalizeCookieHeader(cookie: string): string {
  return cookie
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('; ');
}

export async function setupRoutes(fastify: any): Promise<void> {
  fastify.get('/push/status', async () => {
    const subscriptions = await listSubscriptions(env.DEFAULT_USER_ID);
    const sessionCookie = await getSessionCookie(env.DEFAULT_USER_ID);

    return {
      webPushConfigured: isWebPushConfigured(),
      subscriptionCount: subscriptions.length,
      sessionConfigured: Boolean(
        (sessionCookie || env.FARMRPG_SESSION_COOKIE).trim(),
      ),
      userId: env.DEFAULT_USER_ID,
    };
  });

  fastify.post('/farmrpg/session', async (request: any, reply: any) => {
    const parsed = farmRpgSessionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        message: 'A FarmRPG Cookie header is required.',
      });
    }

    const normalizedCookie = normalizeCookieHeader(parsed.data.sessionCookie);
    const validation =
      await farmRpgClient.validateSessionCookie(normalizedCookie);
    if (!validation.ok) {
      return reply.code(400).send({ ok: false, message: validation.message });
    }

    const finalCookie = validation.updatedCookie ?? normalizedCookie;
    await saveSessionCookie(env.DEFAULT_USER_ID, finalCookie);
    env.FARMRPG_SESSION_COOKIE = finalCookie;

    return {
      ok: true,
      message: validation.message,
      rotated: Boolean(validation.updatedCookie),
    };
  });

  fastify.post('/notifications/test', async () => {
    await createEvent({
      userId: env.DEFAULT_USER_ID,
      target: 'kitchen',
      eventType: 'test_notification',
      title: 'FarmRPG Notification Service',
      body: 'Test notification from local API',
      payload: { source: 'manual_test' },
      idempotencyParts: ['manual_test', new Date().toISOString()],
    });

    const dispatch = await dispatchPendingEvents();
    return { ok: dispatch.sent > 0, dispatch };
  });
}
