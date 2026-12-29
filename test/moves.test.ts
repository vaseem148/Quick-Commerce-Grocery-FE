import { describe, expect, it } from 'vitest';
import { along, rest, whereIs } from '../src/map/moves';
import type { Point } from '../src/types';
import { noon, shop, trip } from './store';

const corner: Point[] = [
  [0, 0],
  [300, 0],
  [300, 100],
];

describe('along a way', () => {
  it('distance counts, not the number of corners', () => {
    expect(along(corner, 0.5).at).toEqual([200, 0]);
    expect(along(corner, 0.75)).toMatchObject({ at: [300, 0], turn: 0, passed: 0 });
    expect(along(corner, 0.875).at).toEqual([300, 50]);
    expect(along(corner, 0.875).turn).toBeCloseTo(Math.PI / 2);
  });
  it('nobody rides off the end', () => {
    expect(along(corner, -1).at).toEqual([0, 0]);
    expect(along(corner, 7).at).toEqual([300, 100]);
  });
  it('a way of one point is a place to stand', () => {
    expect(along([[5, 5]], 0.5).at).toEqual([5, 5]);
  });
  it('the rest begins where the rider is', () => {
    expect(rest(corner, along(corner, 0.5))).toEqual([
      [200, 0],
      [300, 0],
      [300, 100],
    ]);
    expect(rest(corner, along(corner, 0.875))).toEqual([
      [300, 50],
      [300, 100],
    ]);
  });
});

describe('a rider', () => {
  const at = (after: number) => whereIs(trip(1), noon + after);
  it('waits at the store before the trip begins', () => {
    expect(at(-30)).toMatchObject({ at: shop, leg: 0, standing: true });
  });
  it('is on the way, at a door, and on the way again', () => {
    expect(at(50)).toMatchObject({ at: [1500, 1000], leg: 0, standing: false });
    expect(at(120)).toMatchObject({ at: [2000, 1000], leg: 0, standing: true });
    expect(at(175)).toMatchObject({ at: [2000, 1500], leg: 1, standing: false });
  });
  it('is back at the store after the last leg', () => {
    expect(at(9000)).toMatchObject({ at: shop, leg: 2, standing: true });
  });
});
