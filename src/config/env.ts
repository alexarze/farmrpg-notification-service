import { config as loadDotEnv } from 'dotenv';
import { z } from 'zod';

loadDotEnv();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/farmrpg'),
  FARMRPG_SESSION_COOKIE: z.string().default(''),
  FARMRPG_BASE_URL: z.string().url().default('https://farmrpg.com'),
  FARMRPG_KITCHEN_PATH: z.string().default('/kitchen.php'),
  POLL_CRON: z.string().default('*/1 * * * *'),
  POLL_RANDOM_DELAY_MS: z.coerce.number().int().min(0).default(0),
  VAPID_SUBJECT: z.string().default('mailto:you@example.com'),
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  DEFAULT_USER_ID: z.string().default('default-user'),
});

export const env = envSchema.parse(process.env);

export function isWebPushConfigured(): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

export function hasFarmRpgSession(): boolean {
  return Boolean(env.FARMRPG_SESSION_COOKIE.trim());
}
