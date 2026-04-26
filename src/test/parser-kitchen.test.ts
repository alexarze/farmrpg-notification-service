import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractCountdownTimestamps,
  parseKitchenActionAvailability,
  parseKitchenOverview,
  parseKitchenStatus,
} from '../farmrpg/parsers/kitchen.js';

function fixture(name: string): string {
  return fs.readFileSync(
    path.join(process.cwd(), 'src/test/fixtures', name),
    'utf8',
  );
}

describe('parseKitchenStatus', () => {
  it('parses top-level meals JSON payload', () => {
    const parsed = parseKitchenStatus(
      fixture('kitchen-json-meals.json'),
      'application/json; charset=utf-8',
    );

    expect(parsed.source).toBe('json');
    expect(parsed.activeMeals).toBe(2);
    expect(parsed.nextCompletionAt).toBe('2026-04-22T12:00:00.000Z');
  });

  it('parses queue payload with millisecond timestamps', () => {
    const parsed = parseKitchenStatus(
      fixture('kitchen-json-queue-ms.json'),
      'application/json',
    );

    expect(parsed.source).toBe('json');
    expect(parsed.activeMeals).toBe(2);
    expect(parsed.nextCompletionAt).toBe('2026-04-22T12:00:00.000Z');
  });

  it('falls back to HTML parsing for XHR HTML payloads', () => {
    const parsed = parseKitchenStatus(
      fixture('kitchen-html-sample.html'),
      'text/html',
    );

    expect(parsed.source).toBe('html');
    expect(parsed.activeMeals).toBe(2);
    expect(parsed.nextCompletionAt).toBe('2026-04-22T12:00:00.000Z');
  });

  it('returns unknown source for malformed content', () => {
    const parsed = parseKitchenStatus('no kitchen data here', 'text/plain');

    expect(parsed.source).toBe('unknown');
    expect(parsed.activeMeals).toBe(0);
    expect(parsed.nextCompletionAt).toBe(null);
  });

  it('extracts oven count + ordered countdowns from kitchen.php html', () => {
    const raw = fixture('kitchen-html-real.html');
    const overview = parseKitchenOverview(raw);

    expect(overview.maxOvens).toBe(6);
    expect(overview.ovenNumbers).toEqual([1, 2, 3, 4, 5]);
    expect(overview.orderedCountdowns).toHaveLength(5);
    expect(overview.orderedCountdowns[0]).toBe('2026-04-24T13:25:45');
  });

  it('extracts per-oven action availability from kitchen.php html', () => {
    const raw = fixture('kitchen-html-actions.html');
    const availability = parseKitchenActionAvailability(raw);
    const status = parseKitchenStatus(raw, 'text/html');

    expect(availability.readyToStirOvenIds).toEqual([1, 4]);
    expect(availability.readyToTasteOvenIds).toEqual([2, 4]);
    expect(availability.readyToSeasonOvenIds).toEqual([3, 4]);
    expect(status.readyToStirOvenIds).toEqual([1, 4]);
    expect(status.readyToTasteOvenIds).toEqual([2, 4]);
    expect(status.readyToSeasonOvenIds).toEqual([3, 4]);
  });
});
