import type { Time } from './types';

const two = (n: number) => String(n).padStart(2, '0');

export const DAY = 86_400;
export const HOUR = 3600;

/** 18:05 */
export function hm(at: Time) {
  const minutes = Math.floor((((at % DAY) + DAY) % DAY) / 60);
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

/** The real date of a moment, from the day on which the store began. */
export function dateOf(at: Time, first: number) {
  return new Date((first + Math.floor(at / DAY)) * DAY * 1000);
}

export function dayName(at: Time, first: number, style: 'short' | 'long' = 'short') {
  return dateOf(at, first).toLocaleDateString('en-GB', { weekday: style, day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** The end of a last day: something that ends at midnight is sold until the evening before. */
export function lastDay(ends: Time, now: Time, first: number) {
  const days = Math.floor((ends - 1) / DAY) - Math.floor(now / DAY);
  if (days < 0) return 'over';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return dateOf(ends - 1, first).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  // "22 Dec" would be the next one, and not the one after it.
  const year = days > 300 ? 'numeric' : undefined;
  return dateOf(ends - 1, first).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year, timeZone: 'UTC' });
}

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** Fils as dirhams: 1150 is 11.50 */
export const dh = (fils: number) => money.format(fils / 100);
export const round = (n: number) => whole.format(n);
export const percent = (part: number | null | undefined) => (part == null ? '–' : `${Math.round(part * 100)} %`);

/** 95 is "2 min", 4000 is "1 h 07 min". */
export function span(seconds: number) {
  const minutes = Math.round(Math.abs(seconds) / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${two(minutes % 60)} min`;
}

/** 95 is "1:35". */
export function countdown(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return s >= HOUR
    ? `${Math.floor(s / HOUR)}:${two(Math.floor((s % HOUR) / 60))}:${two(s % 60)}`
    : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

export const km = (metres: number) => `${(metres / 1000).toFixed(metres < 9950 ? 1 : 0)} km`;
export const many = (n: number, one: string, more = `${one}s`) => `${round(n)} ${n === 1 ? one : more}`;
export const hourSpan = (from: Time) => `${hm(from)} – ${hm(from + HOUR)}`;
