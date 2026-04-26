import type { KitchenState } from '../db/types.js';

export interface KitchenTransitionEvent {
  eventType:
    | 'kitchen_ready'
    | 'kitchen_stir_ready'
    | 'kitchen_taste_ready'
    | 'kitchen_season_ready';
  title: string;
  body: string;
  payload: Record<string, unknown>;
  idempotencyParts: string[];
}

function toMillis(value: string | null): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function buildActionReadyEvent(input: {
  eventType:
    | 'kitchen_stir_ready'
    | 'kitchen_taste_ready'
    | 'kitchen_season_ready';
  title: string;
  body: string;
  readyOvenIds: number[];
  previous: KitchenState | null;
  current: KitchenState;
}): KitchenTransitionEvent {
  return {
    eventType: input.eventType,
    title: input.title,
    body: input.body,
    payload: {
      previous: input.previous,
      current: input.current,
      readyOvenIds: input.readyOvenIds,
      readyCount: input.readyOvenIds.length,
    },
    idempotencyParts: [input.eventType, input.current.rawHash],
  };
}

function findNewReadyOvens(
  previousOvenIds: number[] | undefined,
  currentOvenIds: number[] | undefined,
): number[] {
  const previous = new Set(previousOvenIds ?? []);
  return (currentOvenIds ?? []).filter((ovenId) => !previous.has(ovenId));
}

export function detectKitchenEvents(
  previous: KitchenState | null,
  current: KitchenState,
  now = Date.now(),
): KitchenTransitionEvent[] {
  const events: KitchenTransitionEvent[] = [];
  const prevNextMs = toMillis(previous?.nextCompletionAt ?? null);
  const currNextMs = toMillis(current.nextCompletionAt);

  const wasActive = (previous?.activeMeals ?? 0) > 0;
  const isInactive = current.activeMeals === 0;
  if (wasActive && isInactive) {
    events.push({
      eventType: 'kitchen_ready',
      title: 'FarmRPG Kitchen',
      body: 'Meals are complete in the kitchen!',
      payload: {
        previous,
        current,
        reason: 'active_to_inactive',
      },
      idempotencyParts: ['kitchen_ready', current.rawHash],
    });
  }

  if (currNextMs && currNextMs <= now && (previous?.activeMeals ?? 0) > 0) {
    events.push({
      eventType: 'kitchen_ready',
      title: 'FarmRPG Kitchen',
      body: 'Meals are complete in the kitchen!',
      payload: {
        previous,
        current,
        reason: 'timestamp_reached',
      },
      idempotencyParts: ['kitchen_ready', String(currNextMs)],
    });
  }
  const stirReadyOvenIds = findNewReadyOvens(
    previous?.readyToStirOvenIds,
    current.readyToStirOvenIds,
  );
  if (stirReadyOvenIds.length > 0) {
    events.push(
      buildActionReadyEvent({
        eventType: 'kitchen_stir_ready',
        title: 'FarmRPG Kitchen Stir Ready',
        body: 'Meals are ready to be stirred!',
        readyOvenIds: stirReadyOvenIds,
        previous,
        current,
      }),
    );
  }

  const tasteReadyOvenIds = findNewReadyOvens(
    previous?.readyToTasteOvenIds,
    current.readyToTasteOvenIds,
  );
  if (tasteReadyOvenIds.length > 0) {
    events.push(
      buildActionReadyEvent({
        eventType: 'kitchen_taste_ready',
        title: 'FarmRPG Kitchen Taste Ready',
        body: 'Meals are ready to be tasted!',
        readyOvenIds: tasteReadyOvenIds,
        previous,
        current,
      }),
    );
  }

  const seasonReadyOvenIds = findNewReadyOvens(
    previous?.readyToSeasonOvenIds,
    current.readyToSeasonOvenIds,
  );
  if (seasonReadyOvenIds.length > 0) {
    events.push(
      buildActionReadyEvent({
        eventType: 'kitchen_season_ready',
        title: 'FarmRPG Kitchen Season Ready',
        body: 'Meals are ready to be seasoned!',
        readyOvenIds: seasonReadyOvenIds,
        previous,
        current,
      }),
    );
  }

  return events;
}
