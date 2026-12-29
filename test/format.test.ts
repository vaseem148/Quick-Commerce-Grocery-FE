import { describe, expect, it } from 'vitest';
import { countdown, DAY, dayName, dh, hm, hourSpan, km, lastDay, many, percent, span } from '../src/format';
import { noon } from './store';

// Day 20,000 after 1970 is Friday, 4 October 2024.
const first = 20_000;

describe('times', () => {
  it('are told as on a clock, also after many days and before the first', () => {
    expect(hm(noon + 65)).toBe('12:01');
    expect(hm(300 * DAY + 86_399)).toBe('23:59');
    expect(hm(-60)).toBe('23:59');
    expect(hourSpan(noon + 11 * 3600)).toBe('23:00 – 00:00');
  });
  it('belong to a real date', () => {
    expect(dayName(0, first)).toBe('Fri 4 Oct');
    expect(dayName(noon, first, 'long')).toBe('Sunday 6 Oct');
  });
  it('that are left are counted down, and never below zero', () => {
    expect(countdown(95)).toBe('1:35');
    expect(countdown(3600 + 62)).toBe('1:01:02');
    expect(countdown(-4)).toBe('0:00');
    expect(span(95)).toBe('2 min');
    expect(span(4020)).toBe('1 h 07 min');
  });
});

describe('the last day of something fresh', () => {
  const midnight = 3 * DAY;
  it('is the day before the midnight at which it ends', () => {
    expect(lastDay(midnight, noon, first)).toBe('today');
    expect(lastDay(midnight + 1, noon, first)).toBe('tomorrow');
    expect(lastDay(midnight + DAY, noon, first)).toBe('tomorrow');
    expect(lastDay(midnight + 3 * DAY, noon, first)).toBe('Wednesday');
    expect(lastDay(midnight + 20 * DAY, noon, first)).toBe('26 Oct');
    expect(lastDay(midnight + 100 * DAY, noon, first)).toBe('14 Jan');
    expect(lastDay(midnight + 360 * DAY, noon, first)).toBe('1 Oct 2025');
    expect(lastDay(2 * DAY, noon, first)).toBe('over');
  });
});

describe('amounts', () => {
  it('are written the way that a till does it', () => {
    expect(dh(1150)).toBe('11.50');
    expect(dh(123_456_705)).toBe('1,234,567.05');
    expect(percent(0.962)).toBe('96 %');
    expect(percent(null)).toBe('–');
    expect(km(9949)).toBe('9.9 km');
    expect(km(9950)).toBe('10 km');
    expect(many(1, 'box', 'boxes')).toBe('1 box');
    expect(many(1200, 'box', 'boxes')).toBe('1,200 boxes');
  });
});
