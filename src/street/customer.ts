import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ask } from '../api';
import { current, place } from '../live';
import { act } from '../ui/overlay';
import type { Door } from '../types';

/** What the shop remembers about the person who holds the phone. */
export interface Customer {
  name: string;
  door: number | null;
  flat: number;
  note: string;
  swaps: boolean;
  lines: [item: number, units: number][];
  /** The last order, to find the way back to it. */
  last: number | null;
}

const place_ = 'baqala.customer';
const nobody: Customer = { name: '', door: null, flat: 304, note: '', swaps: true, lines: [], last: null };

/** A private window may refuse to remember anything. The shop works all the same. */
function remembered(): Customer {
  try {
    const kept = JSON.parse(localStorage.getItem(place_) ?? '{}') as Partial<Customer>;
    const lines = (kept.lines ?? []).filter(([item, units]) => place.goods[item] && units > 0 && units <= 24);
    return { ...nobody, ...kept, lines };
  } catch {
    return nobody;
  }
}

let customer: Customer | undefined;
const ears = new Set<() => void>();
const listen = (ear: () => void) => {
  ears.add(ear);
  return () => void ears.delete(ear);
};

export const who = () => (customer ??= remembered());

export function change(part: Partial<Customer>) {
  customer = { ...who(), ...part };
  try {
    localStorage.setItem(place_, JSON.stringify(customer));
  } catch {
    // Then it is forgotten when the page is closed.
  }
  ears.forEach((ear) => ear());
}

export const useCustomer = () => useSyncExternalStore(listen, who);

export function put(item: number, units: number) {
  const { lines } = who();
  const there = lines.some(([one]) => one === item);
  change({
    lines:
      units <= 0
        ? lines.filter(([one]) => one !== item)
        : there
          ? lines.map((line) => (line[0] === item ? [item, units] : line))
          : [...lines, [item, units]],
  });
}

let asked: Promise<Door[]> | undefined;
let doors: Door[] | undefined;

/** Every house that the riders know. Somebody who comes for the first time lives a few streets away. */
export function useDoors() {
  const [list, setList] = useState(doors);
  useEffect(() => {
    if (list) return;
    asked ??= ask<Door[]>('/doors');
    let gone = false;
    asked.then(
      (all) => {
        doors = all;
        if (who().door === null || !all[who().door!]) {
          const far = ([, , x, y]: Door) => Math.abs(Math.hypot(x - place.shop[0], y - place.shop[1]) - 9000);
          change({ door: all.filter((door) => door[2] < place.shop[0]).sort((a, b) => far(a) - far(b))[0]![0] });
        }
        if (!gone) setList(all);
      },
      () => (asked = undefined),
    );
    return () => void (gone = true);
  }, [list]);
  return list;
}

/** Whoever does something by hand needs time as it is. The speed from before comes back afterwards. */
let before = 0;
export async function realTime() {
  const { speed } = current();
  if (speed === 1) return false;
  before = speed;
  await act('/clock', { speed: 1 });
  return true;
}
export function speedAsBefore() {
  if (before && current().speed === 1) void act('/clock', { speed: before });
  before = 0;
}

/** What was known last. Without a connection an old page is better than none. */
export function useKept<T>(value: T | undefined) {
  const [kept, setKept] = useState(value);
  if (value !== undefined && value !== kept) setKept(value);
  return value ?? kept;
}

/**
 * A button that puts something in or takes it out is replaced by another one. Whoever pressed it with the keyboard goes on at its
 * successor and not at the top of the page.
 */
export function useSuccessor<T extends HTMLElement>(change: unknown, successor: string) {
  const box = useRef<T>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current && document.activeElement === document.body)
      box.current?.querySelector<HTMLElement>(successor)?.focus({ preventScroll: true });
    pressed.current = false;
  }, [change, successor]);
  return { ref: box, onClickCapture: () => void (pressed.current = true) };
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (ear) => {
      const media = matchMedia(query);
      media.addEventListener('change', ear);
      return () => media.removeEventListener('change', ear);
    },
    () => matchMedia(query).matches,
  );
}
