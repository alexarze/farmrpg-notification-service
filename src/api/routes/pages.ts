import { env } from '../../config/env.js';
import { getSessionCookie, listSubscriptions } from '../../db/repo.js';
import { renderPage } from '../../web/page-shell.js';
import type {
  HomePageInitialData,
  HomeStatusResponse,
} from '../contracts/home.js';

async function buildHomeStatus(): Promise<HomeStatusResponse> {
  const subscriptions = await listSubscriptions(env.DEFAULT_USER_ID);
  const sessionCookie = await getSessionCookie(env.DEFAULT_USER_ID);

  return {
    webPushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
    subscriptionCount: subscriptions.length,
    sessionConfigured: Boolean(
      (sessionCookie || env.FARMRPG_SESSION_COOKIE).trim(),
    ),
    userId: env.DEFAULT_USER_ID,
  };
}

async function buildHomeInitialData(): Promise<HomePageInitialData> {
  return {
    pushStatus: await buildHomeStatus(),
  };
}

export async function pageRoutes(fastify: any): Promise<void> {
  fastify.get('/', async (_request: any, reply: any) => {
    const initialData = await buildHomeInitialData();
    return reply.type('text/html; charset=utf-8').send(
      renderPage({
        pageId: 'home',
        initialData,
      }),
    );
  });

  fastify.get('/debug', async (_request: any, reply: any) => {
    return reply.type('text/html; charset=utf-8').send(
      renderPage({
        pageId: 'debug',
        initialData: {
          baseUrl: env.FARMRPG_BASE_URL,
          kitchenPath: env.FARMRPG_KITCHEN_PATH,
        },
      }),
    );
  });
}
