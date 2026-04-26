import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from './client.js';
import type {
  KitchenState,
  NotificationEvent,
  PollTargetName,
} from './types.js';

export async function ensureDefaultUser(
  userId: string,
  sessionCookie: string,
): Promise<void> {
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: { id: userId },
  });

  if (sessionCookie.trim()) {
    await db.farmRpgCredential.upsert({
      where: { userId },
      update: { sessionCookie },
      create: { userId, sessionCookie },
    });
  }

  await db.pollTarget.upsert({
    where: {
      userId_target: {
        userId,
        target: 'kitchen',
      },
    },
    update: { enabled: true },
    create: {
      userId,
      target: 'kitchen',
      enabled: true,
    },
  });
}

export async function saveSessionCookie(
  userId: string,
  cookie: string,
): Promise<void> {
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: { id: userId },
  });

  await db.farmRpgCredential.upsert({
    where: { userId },
    update: { sessionCookie: cookie },
    create: { userId, sessionCookie: cookie },
  });
}

export async function getSessionCookie(userId: string): Promise<string | null> {
  const credential = await db.farmRpgCredential.findUnique({
    where: { userId },
    select: { sessionCookie: true },
  });
  return credential?.sessionCookie ?? null;
}

export async function setTargetEnabled(
  userId: string,
  target: PollTargetName,
  enabled: boolean,
): Promise<void> {
  await db.pollTarget.upsert({
    where: {
      userId_target: { userId, target },
    },
    update: { enabled },
    create: { userId, target, enabled },
  });
}

export async function isTargetEnabled(
  userId: string,
  target: PollTargetName,
): Promise<boolean> {
  const row = await db.pollTarget.findUnique({
    where: {
      userId_target: { userId, target },
    },
    select: { enabled: true },
  });

  if (!row) return true;
  return row.enabled;
}

export async function listTargets(
  userId: string,
): Promise<Array<{ target: string; enabled: boolean }>> {
  const rows = await db.pollTarget.findMany({
    where: { userId },
    orderBy: { target: 'asc' },
    select: {
      target: true,
      enabled: true,
    },
  });

  return rows.map((row) => ({
    target: row.target,
    enabled: row.enabled,
  }));
}

export async function getLastKitchenState(
  userId: string,
): Promise<KitchenState | null> {
  const row = await db.lastSeenState.findUnique({
    where: {
      userId_target: {
        userId,
        target: 'kitchen',
      },
    },
    select: { payloadJson: true },
  });

  if (!row) return null;
  return JSON.parse(row.payloadJson) as KitchenState;
}

export async function saveKitchenState(
  userId: string,
  state: KitchenState,
): Promise<void> {
  await db.lastSeenState.upsert({
    where: {
      userId_target: {
        userId,
        target: 'kitchen',
      },
    },
    update: {
      payloadJson: JSON.stringify(state),
    },
    create: {
      userId,
      target: 'kitchen',
      payloadJson: JSON.stringify(state),
    },
  });
}

export async function saveSubscription(
  userId: string,
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
): Promise<void> {
  await db.notificationSubscription.upsert({
    where: { endpoint: subscription.endpoint },
    update: {
      userId,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
    create: {
      endpoint: subscription.endpoint,
      userId,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
  });
}

export async function removeSubscription(endpoint: string): Promise<void> {
  await db.notificationSubscription.deleteMany({
    where: { endpoint },
  });
}

export async function listSubscriptions(
  userId: string,
): Promise<
  Array<{ endpoint: string; keys: { p256dh: string; auth: string } }>
> {
  const rows = await db.notificationSubscription.findMany({
    where: { userId },
    select: {
      endpoint: true,
      p256dh: true,
      auth: true,
    },
  });

  return rows.map((row) => ({
    endpoint: row.endpoint,
    keys: {
      p256dh: row.p256dh,
      auth: row.auth,
    },
  }));
}

export async function createEvent(input: {
  userId: string;
  target: PollTargetName;
  eventType: string;
  title: string;
  body: string;
  payload: unknown;
  idempotencyParts: string[];
}): Promise<boolean> {
  const payloadJson = JSON.stringify(input.payload);
  const idempotencyKey = createHash('sha256')
    .update([...input.idempotencyParts, payloadJson].join('|'))
    .digest('hex');

  try {
    await db.notificationEvent.create({
      data: {
        userId: input.userId,
        target: input.target,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        payloadJson,
        idempotencyKey,
      },
    });
    return true;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return false;
    }
    throw error;
  }
}

export async function listPendingEvents(): Promise<NotificationEvent[]> {
  const rows = await db.notificationEvent.findMany({
    where: { status: 'pending' },
    orderBy: { id: 'asc' },
    take: 50,
    select: {
      id: true,
      userId: true,
      target: true,
      eventType: true,
      title: true,
      body: true,
      payloadJson: true,
      idempotencyKey: true,
      status: true,
      createdAt: true,
    },
  });

  return rows.map((row) => ({
    ...row,
    target: row.target as PollTargetName,
    status: row.status as NotificationEvent['status'],
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function markEventSent(eventId: number): Promise<void> {
  await db.notificationEvent.update({
    where: { id: eventId },
    data: {
      status: 'sent',
      sentAt: new Date(),
    },
  });
}

export async function markEventFailed(
  eventId: number,
  errorMessage: string,
): Promise<void> {
  await db.notificationEvent.update({
    where: { id: eventId },
    data: {
      status: 'failed',
      errorMessage: errorMessage.slice(0, 500),
    },
  });
}
