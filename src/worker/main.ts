import cron from 'node-cron';
import { env } from '../config/env.js';
import { ensureDefaultUser } from '../db/repo.js';
import { dispatchPendingEvents } from '../notifications/webpush.js';
import { runKitchenPoll } from '../polling/coordinator.js';
import { logger } from '../lib/logger.js';

const workerLogger = logger.child({ module: 'worker' });

await ensureDefaultUser(env.DEFAULT_USER_ID, env.FARMRPG_SESSION_COOKIE);

async function tick(): Promise<void> {
  try {
    const result = await runKitchenPoll(env.DEFAULT_USER_ID);
    workerLogger.info(
      { message: result.message },
      'Kitchen poll tick complete',
    );
  } catch (error) {
    workerLogger.error({ error }, 'Poll failed');
  }

  try {
    await dispatchPendingEvents();
  } catch (error) {
    workerLogger.error({ error }, 'Dispatch failed');
  }
}

function scheduleTickWithRandomDelay(): void {
  const maxDelayMs = env.POLL_RANDOM_DELAY_MS;
  const delayMs =
    maxDelayMs > 0 ? Math.floor(Math.random() * (maxDelayMs + 1)) : 0;

  if (delayMs > 0) {
    workerLogger.debug({ delayMs }, 'Applying random poll delay');
  }

  setTimeout(() => {
    void tick();
  }, delayMs);
}

cron.schedule(env.POLL_CRON, () => {
  scheduleTickWithRandomDelay();
});

workerLogger.info(
  { cron: env.POLL_CRON, pollRandomDelayMs: env.POLL_RANDOM_DELAY_MS },
  'Worker started',
);
void tick();
