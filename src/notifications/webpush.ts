import webpush from 'web-push';
import { env, isWebPushConfigured } from '../config/env.js';
import {
  listPendingEvents,
  listSubscriptions,
  markEventFailed,
  markEventSent,
  removeSubscription,
} from '../db/repo.js';

const FARMRPG_NOTIFICATION_ICON = '/assets/farmrpg-emblem.png';

export interface DispatchSummary {
  configured: boolean;
  pendingEvents: number;
  processed: number;
  sent: number;
  failed: number;
  skippedNoSubscriptions: number;
  errors: Array<{ eventId: number; message: string }>;
}

if (isWebPushConfigured()) {
  webpush.setVapidDetails(
    env.VAPID_SUBJECT,
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,
  );
}

export async function dispatchPendingEvents(): Promise<DispatchSummary> {
  const summary: DispatchSummary = {
    configured: isWebPushConfigured(),
    pendingEvents: 0,
    processed: 0,
    sent: 0,
    failed: 0,
    skippedNoSubscriptions: 0,
    errors: [],
  };

  if (!summary.configured) {
    return summary;
  }

  const events = await listPendingEvents();
  summary.pendingEvents = events.length;

  for (const event of events) {
    summary.processed += 1;
    const subscriptions = await listSubscriptions(event.userId);
    if (subscriptions.length === 0) {
      await markEventFailed(
        event.id,
        'No subscriptions registered for this user',
      );
      summary.failed += 1;
      summary.skippedNoSubscriptions += 1;
      summary.errors.push({
        eventId: event.id,
        message: `No subscriptions found for user '${event.userId}'`,
      });
      continue;
    }

    const payload = JSON.stringify({
      title: event.title,
      body: event.body,
      icon: FARMRPG_NOTIFICATION_ICON,
      badge: FARMRPG_NOTIFICATION_ICON,
      target: event.target,
      eventType: event.eventType,
      createdAt: event.createdAt,
      data: JSON.parse(event.payloadJson),
    });

    let delivered = false;
    let lastError = 'Unknown push send failure';

    for (const subscription of subscriptions) {
      try {
        await webpush.sendNotification(
          subscription as webpush.PushSubscription,
          payload,
        );
        delivered = true;
      } catch (error: any) {
        const statusCode = error?.statusCode;
        const body = typeof error?.body === 'string' ? error.body : '';
        lastError = `Subscription send failed (${statusCode ?? 'unknown'}): ${body || error?.message || 'no details'}`;
        if (statusCode === 404 || statusCode === 410) {
          await removeSubscription(subscription.endpoint);
          continue;
        }
      }
    }

    if (delivered) {
      await markEventSent(event.id);
      summary.sent += 1;
    } else {
      await markEventFailed(event.id, lastError);
      summary.failed += 1;
      summary.errors.push({ eventId: event.id, message: lastError });
    }
  }

  return summary;
}
