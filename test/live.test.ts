import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merge } from '../src/live';
import type { Frame, Item, Rider } from '../src/types';
import { frame, noon, order, trip } from './store';

const item = (id: number, free: number) => ({ id, free }) as Item;
const rider = (id: number, name: string) => ({ id, name }) as Rider;

describe('a frame from the server', () => {
  const old = merge(
    null,
    frame({
      orders: [order(1), order(2), order(3)],
      trips: [trip(1), trip(2)],
      items: [item(0, 5), item(1, 9)],
      riders: [rider(0, 'Bilal')],
    }),
  );

  it('changes what is in it and leaves everything else as it was', () => {
    const live = merge(old, frame({ rev: 2, orders: [order(2, { state: 'packed' })], items: [item(1, 8)] }));
    expect(live.orders.get(2)!.state).toBe('packed');
    expect(live.orders.get(1)).toBe(old.orders.get(1));
    expect(live.items[1]!.free).toBe(8);
    expect(live.items[0]).toBe(old.items[0]);
    // The very same lists: nothing that shows only them is drawn again.
    expect(live.trips).toBe(old.trips);
    expect(live.riders).toBe(old.riders);
    expect(old.orders.get(2)!.state).toBe('waiting');
  });

  it('that only moves the clock makes no new list at all', () => {
    const live = merge(old, frame({ rev: 1, now: noon + 10 }));
    expect(live.now).toBe(noon + 10);
    for (const part of ['orders', 'trips', 'items', 'riders', 'pickers', 'slots', 'buys', 'summary'] as const)
      expect(live[part]).toBe(old[part]);
  });

  it('takes away trips that are over and orders that are long gone', () => {
    const live = merge(old, frame({ rev: 2, trips: [trip(1, { over: true })], orders: [order(4)], gone: 3 }));
    expect([...live.trips.keys()]).toEqual([2]);
    expect([...live.orders.keys()]).toEqual([3, 4]);
  });
});

describe('the line to the server', () => {
  class Line {
    static last: Line;
    static asked: string[] = [];
    onmessage?: (message: { data: string }) => void;
    onerror?: () => void;
    closed = false;
    constructor(url: string) {
      Line.asked.push(url);
      Line.last = this;
    }
    close() {
      this.closed = true;
    }
    says(part: Partial<Frame>) {
      this.onmessage!({ data: JSON.stringify(frame(part)) });
    }
  }
  let now: Frame | null;
  let page: EventTarget & { hidden: boolean };
  let tab: EventTarget;
  const show = (seen: boolean) => {
    page.hidden = !seen;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    Line.asked = [];
    now = frame({ rev: 7, orders: [order(1), order(2)] });
    page = Object.assign(new EventTarget(), { hidden: false });
    tab = new EventTarget();
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('addEventListener', tab.addEventListener.bind(tab));
    const answers: Record<string, () => unknown> = {
      '/api/open': () => ({}),
      '/api/join': () => ({}),
      '/api/now': () => now,
      '/api/place': () => ({ goods: [] }),
    };
    vi.stubGlobal('EventSource', Line);
    vi.stubGlobal('location', { search: '?store=abc', pathname: '/orders', reload: vi.fn() });
    vi.stubGlobal('history', { replaceState: vi.fn() });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        const answer = answers[path]!();
        return new Response(JSON.stringify(answer), { status: answer ? 200 : 401 });
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('opens the store of a shared link once, and does not keep its key in the address', async () => {
    const { begin } = await import('../src/live');
    await begin();
    const calls = vi.mocked(fetch).mock.calls;
    expect(calls.map(([path]) => path)).toEqual(['/api/place', '/api/join', '/api/now']);
    expect(calls[1]).toMatchObject(['/api/join', { body: '{"key":"abc"}' }]);
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/orders');
    expect(Line.asked).toEqual(['/api/live?since=7']);
  });

  it('is picked up again when it breaks, and asks only for what is new', async () => {
    const { begin, current } = await import('../src/live');
    await begin();
    Line.last.says({ rev: 9, orders: [order(2, { state: 'packed' })] });
    Line.last.onerror!();
    expect(current().line).toBe(false);
    expect(Line.last.closed).toBe(true);
    now = frame({ rev: 12, now: noon + 60, orders: [order(2, { state: 'riding' }), order(3)] });
    await vi.advanceTimersByTimeAsync(2100);
    expect(Line.asked).toEqual(['/api/live?since=7', '/api/live?since=12']);
    expect(current().line).toBe(true);
    expect([...current().orders.values()].map((one) => one.state)).toEqual(['waiting', 'riding', 'waiting']);
  });

  it('is given back while nobody sees the page, because a browser has only six of them', async () => {
    const { begin, current } = await import('../src/live');
    await begin();
    show(false);
    expect(Line.last.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(Line.asked).toHaveLength(1);
    show(true);
    expect(Line.asked).toEqual(['/api/live?since=7', '/api/live?since=7']);
    Line.last.says({ rev: 8, orders: [order(3)] });
    expect([...current().orders.keys()]).toEqual([1, 2, 3]);
    // The page waits for the Back button, and comes back from there.
    tab.dispatchEvent(new Event('pagehide'));
    expect(Line.last.closed).toBe(true);
    tab.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(Line.asked.at(-1)).toBe('/api/live?since=8');
    expect(Line.last.closed).toBe(false);
  });

  it('is not opened by a page in the background', async () => {
    page.hidden = true;
    const { begin } = await import('../src/live');
    await begin();
    expect(Line.asked).toEqual([]);
    show(true);
    expect(Line.asked).toEqual(['/api/live?since=7']);
  });

  it('leads to a new store when the old one is gone', async () => {
    const { begin } = await import('../src/live');
    await begin();
    now = null;
    Line.last.onerror!();
    await vi.advanceTimersByTimeAsync(2100);
    expect(location.reload).toHaveBeenCalled();
    expect(Line.asked).toHaveLength(1);
  });

  it('forgets what it knew when the server knows less than the page', async () => {
    const { begin, current } = await import('../src/live');
    await begin();
    Line.last.says({ rev: 4, orders: [order(1, { state: 'delivered' })] });
    expect([...current().orders.keys()]).toEqual([1]);
  });

  it('lets the clock run on between two frames, but not for long', async () => {
    const { begin, clock } = await import('../src/live');
    await begin();
    expect(clock()).toBe(noon);
    vi.advanceTimersByTime(1000);
    expect(clock()).toBeCloseTo(noon + 10, 0);
    vi.advanceTimersByTime(60_000);
    expect(clock()).toBeCloseTo(noon + 15, 0);
  });
});
