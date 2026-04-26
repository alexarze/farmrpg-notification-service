import { describe, expect, it } from 'vitest';
import { detectKitchenEvents } from '../polling/detector.js';
import type { KitchenState } from '../db/types.js';

function state(input: Partial<KitchenState>): KitchenState {
  return {
    activeMeals: input.activeMeals ?? 0,
    nextCompletionAt: input.nextCompletionAt ?? null,
    nextStirAt: input.nextStirAt ?? null,
    nextTasteAt: input.nextTasteAt ?? null,
    nextSeasonAt: input.nextSeasonAt ?? null,
    readyToStirOvenIds: input.readyToStirOvenIds ?? [],
    readyToTasteOvenIds: input.readyToTasteOvenIds ?? [],
    readyToSeasonOvenIds: input.readyToSeasonOvenIds ?? [],
    source: input.source ?? 'json',
    rawHash: input.rawHash ?? Math.random().toString(16),
  };
}

describe('detectKitchenEvents', () => {
  it('emits ready event when queue moves from active to inactive', () => {
    const prev = state({
      activeMeals: 1,
      nextCompletionAt: '2026-04-22T10:00:00.000Z',
      rawHash: 'a',
    });
    const curr = state({
      activeMeals: 0,
      nextCompletionAt: null,
      rawHash: 'b',
    });

    const events = detectKitchenEvents(
      prev,
      curr,
      Date.parse('2026-04-22T10:05:00.000Z'),
    );
    const ready = events.find((e) => e.eventType === 'kitchen_ready');
    expect(ready).toBeTruthy();
    expect(ready?.body).toBe('Meals are complete in the kitchen!');
  });

  it('does not emit a time reduced event when completion moves earlier', () => {
    const prev = state({
      activeMeals: 1,
      nextCompletionAt: '2026-04-22T10:10:00.000Z',
    });
    const curr = state({
      activeMeals: 1,
      nextCompletionAt: '2026-04-22T10:05:00.000Z',
    });

    const events = detectKitchenEvents(
      prev,
      curr,
      Date.parse('2026-04-22T10:00:00.000Z'),
    );
    expect(events.some((e) => e.eventType === 'kitchen_ready')).toBe(false);
    expect(events).toHaveLength(0);
  });

  it('does not emit any time-based change event for insignificant drift', () => {
    const prev = state({
      activeMeals: 1,
      nextCompletionAt: '2026-04-22T10:10:00.000Z',
    });
    const curr = state({
      activeMeals: 1,
      nextCompletionAt: '2026-04-22T10:09:50.000Z',
    });

    const events = detectKitchenEvents(
      prev,
      curr,
      Date.parse('2026-04-22T10:00:00.000Z'),
    );
    expect(events).toHaveLength(0);
  });

  it('emits one stir ready event when ovens gain the stir icon', () => {
    const prev = state({
      activeMeals: 1,
      readyToStirOvenIds: [2],
    });
    const curr = state({
      activeMeals: 1,
      readyToStirOvenIds: [2, 4, 6],
    });

    const events = detectKitchenEvents(prev, curr);

    const event = events.find((e) => e.eventType === 'kitchen_stir_ready');
    expect(event).toBeTruthy();
    expect(event?.body).toBe('Meals are ready to be stirred!');
    expect(event?.payload.readyOvenIds).toEqual([4, 6]);
    expect(event?.payload.readyCount).toBe(2);
    expect(
      events.filter((e) => e.eventType === 'kitchen_stir_ready'),
    ).toHaveLength(1);
  });

  it('emits one taste ready event when ovens gain the taste icon', () => {
    const prev = state({
      activeMeals: 1,
      readyToTasteOvenIds: [1],
    });
    const curr = state({
      activeMeals: 1,
      readyToTasteOvenIds: [1, 3, 5],
    });

    const events = detectKitchenEvents(prev, curr);

    const event = events.find((e) => e.eventType === 'kitchen_taste_ready');
    expect(event).toBeTruthy();
    expect(event?.body).toBe('Meals are ready to be tasted!');
    expect(event?.payload.readyOvenIds).toEqual([3, 5]);
    expect(event?.payload.readyCount).toBe(2);
    expect(
      events.filter((e) => e.eventType === 'kitchen_taste_ready'),
    ).toHaveLength(1);
  });

  it('emits one season ready event when ovens gain the season icon', () => {
    const prev = state({
      activeMeals: 1,
      readyToSeasonOvenIds: [2],
    });
    const curr = state({
      activeMeals: 1,
      readyToSeasonOvenIds: [2, 5, 7],
    });

    const events = detectKitchenEvents(prev, curr);

    const event = events.find((e) => e.eventType === 'kitchen_season_ready');
    expect(event).toBeTruthy();
    expect(event?.body).toBe('Meals are ready to be seasoned!');
    expect(event?.payload.readyOvenIds).toEqual([5, 7]);
    expect(event?.payload.readyCount).toBe(2);
    expect(
      events.filter((e) => e.eventType === 'kitchen_season_ready'),
    ).toHaveLength(1);
  });

  it('does not re-emit action-ready events for ovens that remain ready', () => {
    const prev = state({
      activeMeals: 1,
      readyToStirOvenIds: [1],
      readyToTasteOvenIds: [2],
      readyToSeasonOvenIds: [3],
    });
    const curr = state({
      activeMeals: 1,
      readyToStirOvenIds: [1],
      readyToTasteOvenIds: [2],
      readyToSeasonOvenIds: [3],
    });

    const events = detectKitchenEvents(prev, curr);

    expect(events.some((e) => e.eventType === 'kitchen_stir_ready')).toBe(
      false,
    );
    expect(events.some((e) => e.eventType === 'kitchen_taste_ready')).toBe(
      false,
    );
    expect(events.some((e) => e.eventType === 'kitchen_season_ready')).toBe(
      false,
    );
  });
});
