import { describe, expect, it } from 'vitest';
import { shelfAhead } from '../src/office/ItemPage';
import { ticks } from '../src/ui/charts';
import type { Time } from '../src/types';
import { noon } from './store';

const hours = (units: number, count = 6) => Array.from({ length: count }, (_, i): [Time, number] => [noon + i * 3600, units]);
const left = (...rest: Parameters<typeof shelfAhead>) => shelfAhead(...rest).map(([, units]) => units);

describe('what will be on the shelf', () => {
  it('falls with what people are expected to buy, and not below zero', () => {
    expect(left(10, hours(4), noon, noon + 90_000, 0)).toEqual([10, 6, 2, 0, 0, 0]);
  });
  it('jumps in the hour in which the lorry comes', () => {
    expect(left(10, hours(4), noon, noon + 2 * 3600 + 60, 20)).toEqual([10, 6, 2, 20, 16, 12]);
  });
  it('counts only what is left of this hour', () => {
    const [now, next] = shelfAhead(10, hours(4), noon + 2700, noon + 90_000, 0);
    expect(now).toEqual([noon + 2700, 10]);
    expect(next).toEqual([noon + 3600, 9]);
  });
  it('knows that boxes at the dock are nearly on the shelf', () => {
    expect(left(0, hours(4), noon + 600, noon - 4000, 20)[1]).toBe(20);
  });
});

describe('the axis of a chart', () => {
  it('has round numbers and ends above the highest', () => {
    expect(ticks(17)).toEqual([0, 5, 10, 15, 20]);
    expect(ticks(0.62)).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
    expect(ticks(4000)).toEqual([0, 1000, 2000, 3000, 4000]);
  });
  it('is there even when nothing happened', () => {
    expect(ticks(0)).toEqual([0, 1]);
  });
});
