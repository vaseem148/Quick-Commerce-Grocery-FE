import { beforeAll, describe, expect, it, vi } from 'vitest';
import { order, frame, noon, shop, trip } from './store';
import type { Order, Trip } from '../src/types';

vi.mock('../src/live', async (real) => ({ ...(await real<object>()), place: { shop: [1000, 1000] } }));
let paint: typeof import('../src/map/paint');
let live: typeof import('../src/live');
beforeAll(async () => {
  paint = await import('../src/map/paint');
  live = await import('../src/live');
});
const store = (orders: Order[], trips: Trip[] = []) => live.merge(null, frame({ orders, trips }));

describe('a finger on the map', () => {
  const two = [
    order(1, { state: 'riding', house: [2000, 1000], trip: 1 }),
    order(2, { state: 'riding', house: [2000, 3000], trip: 1 }),
  ];
  const near = (at: [number, number], after = 50) =>
    paint.hit(store([...two, order(5, { house: [1520, 1300] })], [trip(1)]), noon + after, at, 400);
  it('finds the rider where the rider is now', () => {
    expect(near([1500, 1050])).toEqual({ trip: 1 });
    expect(near([1500, 1050], 350)).not.toEqual({ trip: 1 });
  });
  it('finds a door of the trip, and one where nobody is going yet', () => {
    expect(near([2050, 2950])).toEqual({ trip: 1, order: 2 });
    expect(near([1520, 1310])).toEqual({ order: 5 });
  });
  it('finds nothing where nothing is', () => {
    expect(near([9000, 9000])).toEqual({});
  });
});

describe('the colour of a trip', () => {
  const colour = (due: number, part: Partial<Trip> = {}, after = 0) =>
    paint.mood(trip(1, part), store([order(1, { due: noon + 3000 }), order(2, { due: noon + due })]).orders, noon + after);
  it('is the one of the order with the least time left', () => {
    expect(colour(1500)).toBe(paint.colours.slate);
    expect(colour(360)).toBe(paint.colours.warn);
    expect(colour(200)).toBe(paint.colours.late);
  });
  it('does not care about bags that are handed over', () => {
    expect(colour(200, { given: 2 })).toBe(paint.colours.slate);
  });
});

describe('the part of the town that is shown', () => {
  it('has everything in it, and does not jump with every order', () => {
    const wide = paint.around(store([order(1, { house: [7200, 400] })]));
    expect(wide).toEqual([
      [0, 0],
      [7500, 2500],
    ]);
    expect(paint.around(store([order(1, { house: [6100, 900] })]))).toEqual(wide);
    expect(paint.around(store([order(1, { house: [7200, 400], state: 'delivered' })]))).toEqual([
      [0, 0],
      [2500, 2500],
    ]);
    expect(shop).toEqual([1000, 1000]);
  });
});
