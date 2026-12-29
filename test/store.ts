import type { Frame, Order, Point, Trip } from '../src/types';

/** Noon on the third day. */
export const noon = 2 * 86_400 + 12 * 3600;
export const shop: Point = [1000, 1000];

export const order = (id: number, part: Partial<Order> = {}): Order => ({
  id,
  customer: 'Hana',
  street: '18B Street',
  flat: 304,
  house: [1000 + id * 100, 1000],
  state: 'waiting',
  slot: null,
  opens: noon,
  due: noon + 1500,
  eta: noon + 900,
  placed: noon,
  ready: noon + 240,
  delivered: null,
  units: 3,
  items: [[0, 3]],
  short: 0,
  total: 2350,
  fee: 500,
  picker: null,
  trip: null,
  mine: false,
  first: false,
  ...part,
});

/** Out to two doors and back: 100 seconds a leg, and 50 at each door. */
export const trip = (id: number, part: Partial<Trip> = {}): Trip => ({
  id,
  rider: 0,
  orders: [1, 2],
  given: 0,
  done: [noon + 150, noon + 300],
  leave: noon,
  back: noon + 400,
  over: false,
  legs: [
    { leave: noon, arrive: noon + 100, way: [shop, [2000, 1000]] },
    {
      leave: noon + 150,
      arrive: noon + 250,
      way: [
        [2000, 1000],
        [2000, 1500],
        [2000, 3000],
      ],
    },
    { leave: noon + 300, arrive: noon + 400, way: [[2000, 3000], shop] },
  ],
  ...part,
});

export const frame = (part: Partial<Frame> = {}): Frame => ({
  rev: 1,
  now: noon,
  part: 0,
  speed: 10,
  day: 20_000,
  rain: false,
  rush: 1,
  gone: 0,
  orders: [],
  pickers: [],
  riders: [],
  trips: [],
  items: [],
  ...part,
});
