import type { Point, Time, Trip } from '../types';

const measured = new WeakMap<Point[], number[]>();

/** How far it is from the start of a way to each of its points. */
export function lengths(way: Point[]) {
  let sums = measured.get(way);
  if (!sums) {
    let sum = 0;
    sums = way.map((point, i) => {
      const before = way[i - 1];
      return (sum += before ? Math.hypot(point[0] - before[0], point[1] - before[1]) : 0);
    });
    measured.set(way, sums);
  }
  return sums;
}

export interface Spot {
  at: Point;
  /** The direction in radians, 0 is east. */
  turn: number;
  /** The point of the way that was passed last. */
  passed: number;
}

/** The spot on a way after a part of it, from 0 to 1. */
export function along(way: Point[], part: number): Spot {
  const sums = lengths(way);
  const goal = Math.min(1, Math.max(0, part)) * (sums.at(-1) ?? 0);
  let i = 1;
  while (i < way.length - 1 && sums[i]! < goal) i++;
  const [a, b] = [way[i - 1]!, way[i] ?? way[0]!];
  const piece = sums[i]! - sums[i - 1]!;
  const share = piece > 0 ? (goal - sums[i - 1]!) / piece : 0;
  return {
    at: [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share],
    turn: Math.atan2(b[1] - a[1], b[0] - a[0]),
    passed: i - 1,
  };
}

export interface Where extends Spot {
  leg: number;
  /** Between two legs somebody stands at a door. */
  standing: boolean;
}

export function whereIs(trip: Trip, now: Time): Where {
  let last: Where | null = null;
  for (const [leg, { leave, arrive, way }] of trip.legs.entries()) {
    if (now < leave) return last ?? { ...along(way, 0), leg, standing: true };
    if (now < arrive) return { ...along(way, (now - leave) / Math.max(1, arrive - leave)), leg, standing: false };
    last = { ...along(way, 1), leg, standing: true };
  }
  return last ?? { at: [0, 0], turn: 0, passed: 0, leg: 0, standing: true };
}

/** What is left of a way, beginning at a spot. */
export const rest = (way: Point[], spot: Spot): Point[] => [spot.at, ...way.slice(spot.passed + 1)];
