import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { env } from '../config/env.js';
import { ensureDefaultUser, getSessionCookie } from '../db/repo.js';
import { debugRoutes } from './routes/debug.js';
import { pageRoutes } from './routes/pages.js';
import { setupRoutes } from './routes/setup.js';
import { subscriptionRoutes } from './routes/subscriptions.js';
import { targetRoutes } from './routes/targets.js';

const app = Fastify({ logger: true });
const FARMRPG_EMBLEM_URL = 'https://farmrpg.com/img/emblem01.png';
const NOTIFICATION_ICON_PATH = '/assets/farmrpg-emblem.png';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

await app.register(cors, { origin: true });
await app.register(fastifyStatic, {
  root: path.resolve(__dirname, '../../dist/public/assets'),
  prefix: '/assets/',
});
await app.register(debugRoutes);
await app.register(pageRoutes);
await app.register(setupRoutes);
await app.register(subscriptionRoutes);
await app.register(targetRoutes);

await ensureDefaultUser(env.DEFAULT_USER_ID, env.FARMRPG_SESSION_COOKIE);
if (!env.FARMRPG_SESSION_COOKIE.trim()) {
  env.FARMRPG_SESSION_COOKIE =
    (await getSessionCookie(env.DEFAULT_USER_ID)) ?? '';
}

app.get('/health', async () => ({ ok: true }));

app.get(NOTIFICATION_ICON_PATH, async (_request, reply) => {
  const response = await fetch(FARMRPG_EMBLEM_URL);
  if (!response.ok) {
    return reply.code(502).send({ error: 'Failed to fetch FarmRPG emblem.' });
  }

  const contentType = response.headers.get('content-type') || 'image/png';
  const bytes = Buffer.from(await response.arrayBuffer());
  reply.header('Cache-Control', 'public, max-age=86400');
  return reply.type(contentType).send(bytes);
});

app.get('/sw.js', async (_request, reply) => {
  reply.header('Cache-Control', 'no-store');
  return reply.type('application/javascript')
    .send(`self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  const payload = event.data ? event.data.json() : {};
  const title = payload.title || 'FarmRPG Notification';
  const body = payload.body || 'New update';
  const icon = payload.icon || '${NOTIFICATION_ICON_PATH}';
  const badge = payload.badge || icon;
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon,
    badge,
    data: payload,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow('/'));
});`);
});

app.listen({ port: env.PORT, host: '0.0.0.0' }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});
