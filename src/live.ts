import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { ask, type Trouble } from './api';
import type { Buy, Frame, Item, Order, Picker, Place, Rider, Slot, Summary, Time, Town, Trip } from './types';

/** Everything that the pages know about the store. A frame from the server makes a new one; what did not change stays. */
export interface Live {
  rev: number;
  now: Time;
  speed: number;
  day: number;
  rain: boolean;
  rush: number;
  orders: Map<number, Order>;
  trips: Map<number, Trip>;
  pickers: Picker[];
  riders: Rider[];
  items: Item[];
  slots: Slot[];
  buys: Buy[];
  summary: Summary;
  line: boolean;
}

export function merge(old: Live | null, frame: Frame): Live {
  const listed = <T extends { id: number }>(before: T[] | undefined, changed: T[]) => {
    if (!changed.length && before) return before;
    const list = [...(before ?? [])];
    for (const one of changed) list[one.id] = one;
    return list;
  };
  let orders = old?.orders ?? new Map<number, Order>();
  if (frame.orders.length) {
    orders = new Map(orders);
    for (const order of frame.orders) orders.set(order.id, order);
    for (const id of orders.keys()) if (id < frame.gone) orders.delete(id);
  }
  let trips = old?.trips ?? new Map<number, Trip>();
  if (frame.trips.length) {
    trips = new Map(trips);
    for (const trip of frame.trips) {
      if (trip.over) trips.delete(trip.id);
      else trips.set(trip.id, trip);
    }
  }
  return {
    rev: frame.rev,
    now: frame.now,
    speed: frame.speed,
    day: frame.day,
    rain: frame.rain,
    rush: frame.rush,
    orders,
    trips,
    pickers: listed(old?.pickers, frame.pickers),
    riders: listed(old?.riders, frame.riders),
    items: listed(old?.items, frame.items),
    slots: frame.slots ?? old?.slots ?? [],
    buys: frame.buys ?? old?.buys ?? [],
    summary: (frame.summary ?? old?.summary)!,
    line: true,
  };
}

let live: Live;
/** The moment on the clock of this device that belongs to `live.now`. */
let heard = 0;
let part = 0;
let source: EventSource | null = null;
let retry = 0;
const watchers = new Set<() => void>();

function take(frame: Frame) {
  // A store that has been read from the disk again may know less than this page. Then everything is sent once more.
  live = merge(live && frame.rev >= live.rev ? live : null, frame);
  heard = performance.now();
  part = frame.part;
  watchers.forEach((tell) => tell());
}

// A browser keeps at most six lines to one address. A page that nobody sees gives its line back, also when it only waits
// for the Back button. As soon as it is seen again, it hears what has happened since then.
function rest() {
  clearTimeout(retry);
  source?.close();
  source = null;
}

function listen() {
  rest();
  if (document.hidden) return;
  source = new EventSource(`/api/live?since=${live.rev}`);
  source.onmessage = (message) => take(JSON.parse(message.data as string) as Frame);
  source.onerror = () => {
    rest();
    live = { ...live, line: false };
    watchers.forEach((tell) => tell());
    retry = window.setTimeout(again, 2000);
  };
}

async function again() {
  try {
    take(await ask<Frame>('/now'));
  } catch (trouble) {
    // The server throws a store away when nobody has come for days. Then this browser gets a new one.
    if ((trouble as Trouble).status === 401) return location.reload();
  }
  listen();
}

const wake = () => {
  if (!source) listen();
};

export let place: Place;

/** Opens the store of this browser, or makes one. */
export async function begin() {
  // The goods and the shelves are the same in every store, so they need not wait for this one.
  const things = place ? Promise.resolve(place) : ask<Place>('/place');
  things.catch(() => {});
  const join = new URLSearchParams(location.search).get('store');
  if (join) {
    await ask('/join', { key: join }).catch(() => ask('/open', {}));
    history.replaceState(null, '', location.pathname);
  } else {
    await ask('/open', {});
  }
  live = merge(null, await ask<Frame>('/now'));
  place = await things;
  heard = performance.now();
  listen();
  document.addEventListener('visibilitychange', () => (document.hidden ? rest() : wake()));
  addEventListener('pagehide', rest);
  addEventListener('pageshow', (event) => event.persisted && wake());
}

export async function startAgain() {
  rest();
  await ask('/fresh', {});
  live = merge(null, await ask<Frame>('/now'));
  heard = performance.now();
  watchers.forEach((tell) => tell());
  listen();
}

const watch = (tell: () => void) => {
  watchers.add(tell);
  return () => void watchers.delete(tell);
};

/** A part of the store. The page is drawn again when this part has become another one. */
export function useLive<T>(part: (live: Live) => T): T {
  return useSyncExternalStore(watch, () => part(live));
}

export const current = () => live;

/** The time in the store at this very moment, a little ahead of the last frame. */
export function clock(): Time {
  const gone = Math.min((performance.now() - heard) / 1000, 1.5);
  return live.now + part + (live.line ? gone * live.speed : 0);
}

/** Draws again every so often, for everything that counts down. */
export function useClock(every = 1000): Time {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const timer = setInterval(again, every);
    return () => clearInterval(timer);
  }, [every]);
  return Math.floor(clock());
}

let town: Promise<Town> | undefined;
export const loadTown = () => (town ??= ask<Town>('/town'));
