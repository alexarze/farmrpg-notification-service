import { z } from 'zod';
import { env } from '../../config/env.js';
import { listTargets, setTargetEnabled } from '../../db/repo.js';

const kitchenToggleSchema = z.object({ enabled: z.boolean() });

export async function targetRoutes(fastify: any): Promise<void> {
  fastify.get('/targets', async () => {
    const targets = await listTargets(env.DEFAULT_USER_ID);
    return {
      userId: env.DEFAULT_USER_ID,
      targets,
    };
  });

  fastify.post('/targets/kitchen', async (request: any, reply: any) => {
    const parsed = kitchenToggleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.flatten() });
    }

    await setTargetEnabled(env.DEFAULT_USER_ID, 'kitchen', parsed.data.enabled);
    return { ok: true, enabled: parsed.data.enabled };
  });
}
