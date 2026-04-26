import { z } from 'zod';
import { env } from '../../config/env.js';
import { saveSubscription, removeSubscription } from '../../db/repo.js';

const subscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const removeSchema = z.object({ endpoint: z.string().url() });

export async function subscriptionRoutes(fastify: any): Promise<void> {
  fastify.get('/push/public-key', async () => ({
    publicKey: env.VAPID_PUBLIC_KEY,
  }));

  fastify.post('/subscriptions/register', async (request: any, reply: any) => {
    const parsed = subscriptionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    await saveSubscription(env.DEFAULT_USER_ID, parsed.data);
    return { ok: true };
  });

  fastify.post(
    '/subscriptions/unregister',
    async (request: any, reply: any) => {
      const parsed = removeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: parsed.error.flatten() });
      }

      await removeSubscription(parsed.data.endpoint);
      return { ok: true };
    },
  );
}
