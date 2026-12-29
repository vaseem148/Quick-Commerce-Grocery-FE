import { type PointerEvent as Pointer, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { clock, loadTown } from '../live';
import type { Point, Time } from '../types';
import { Icon } from '../ui/Icon';
import { drawBase, makeSheet, type Sheet, type View } from './base';
import type { Pen } from './paint';

let sheet: Sheet | undefined;

interface Props {
  /** Draws everything that moves. It is called again and again. */
  paint: (pen: Pen, now: Time) => void;
  /** These points shall be seen. When they change, the picture moves there. */
  fit?: Point[];
  /** Room that something else covers, in pixels: top, right, bottom, left. */
  room?: [number, number, number, number];
  onPoint?: (at: Point, reach: number) => void;
  /** The wheel and one finger move the map and not the page. */
  free?: boolean;
  label: string;
  className?: string;
  children?: ReactNode;
}

const LEAST = 0.012;
const MOST = 0.25;

export function TownMap({ paint, fit, room = [36, 36, 36, 36], onPoint, free = false, label, className = '', children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const [there, setThere] = useState(Boolean(sheet));
  const brush = useRef(paint);
  const state = useRef({
    view: null as View | null,
    goal: null as { from: View; to: View; since: number } | null,
    w: 0,
    h: 0,
    stale: true,
    held: new Map<number, Point>(),
    moved: 0,
  });

  useEffect(() => {
    brush.current = paint;
  });
  useEffect(() => {
    if (sheet) return;
    let gone = false;
    void Promise.all([loadTown(), document.fonts.ready]).then(([town]) => {
      sheet ??= makeSheet(town);
      if (!gone) setThere(true);
    });
    return () => void (gone = true);
  }, []);

  const wanted = useCallback(
    (points: Point[]): View => {
      const { w, h } = state.current;
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => y);
      const [left, right, up, down] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const [wide, high] = [Math.max(60, w - room[1] - room[3]), Math.max(60, h - room[0] - room[2])];
      const k = Math.min(0.11, Math.max(LEAST, Math.min(wide / Math.max(right - left, 600), high / Math.max(down - up, 600))));
      // Behind the last house there is nothing to see. The picture stays inside the town where it can.
      const inside = (middle: number, seen: number, size: number) =>
        seen >= size ? size / 2 : Math.min(size - seen / 2, Math.max(seen / 2, middle));
      const [wideTown, highTown] = sheet!.town.size;
      const x = inside((left + right) / 2, wide / k, wideTown);
      const y = inside((up + down) / 2, high / k, highTown);
      return { x: x + (room[1] - room[3]) / 2 / k, y: y + (room[2] - room[0]) / 2 / k, k };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [room.join()],
  );
  const goTo = useCallback((to: View) => {
    const at = state.current;
    if (!at.view || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      at.view = to;
      at.stale = true;
    } else {
      at.goal = { from: at.view, to, since: performance.now() };
    }
  }, []);

  const goal = fit?.length ? fit : null;
  const key = goal ? goal.flat().join() : '';
  const points = useRef(goal);
  points.current = goal;
  useEffect(() => {
    if (there && points.current && state.current.w) goTo(wanted(points.current));
  }, [key, there, goTo, wanted]);

  useEffect(() => {
    if (!there || !sheet) return;
    const at = state.current;
    const holder = box.current!;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const papers = [base.current!, top.current!] as const;
    const [low, high] = papers.map((paper) => paper.getContext('2d')!) as [CanvasRenderingContext2D, CanvasRenderingContext2D];
    let seen = true;
    let frame = 0;
    let last = 0;
    const measure = () => {
      const { width, height } = holder.getBoundingClientRect();
      if (!width || !height) return;
      [at.w, at.h] = [width, height];
      for (const paper of papers) [paper.width, paper.height] = [width * ratio, height * ratio];
      at.view ??= wanted(points.current ?? [[0, 0], sheet!.town.size]);
      at.stale = true;
      last = 0;
    };
    const step = (time: number) => {
      frame = requestAnimationFrame(step);
      if (!seen || document.hidden || !at.view) return;
      if (at.goal) {
        const part = Math.min(1, (time - at.goal.since) / 420);
        const soft = 1 - (1 - part) ** 3;
        const { from, to } = at.goal;
        // Sizes are multiplied and not added, otherwise a long way in would be fast first and slow then.
        const k = from.k * (to.k / from.k) ** soft;
        const share = from.k === to.k ? soft : (1 / from.k - 1 / k) / (1 / from.k - 1 / to.k);
        at.view = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, k };
        at.stale = true;
        if (part === 1) [at.view, at.goal] = [to, null];
      }
      if (!at.stale && time - last < 32) return;
      last = time;
      if (at.stale) {
        drawBase(low, sheet!, at.view, at, ratio);
        at.stale = false;
      }
      high.setTransform(ratio, 0, 0, ratio, 0, 0);
      high.clearRect(0, 0, at.w, at.h);
      const { x, y, k } = at.view;
      brush.current({ ctx: high, k, to: ([u, v]) => [(u - x) * k + at.w / 2, (v - y) * k + at.h / 2] }, clock());
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(holder);
    const eye = new IntersectionObserver(([one]) => void (seen = one!.isIntersecting));
    eye.observe(holder);
    measure();
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      eye.disconnect();
    };
  }, [there, wanted]);

  const place = (event: { clientX: number; clientY: number }): Point => {
    const { left, top: up } = box.current!.getBoundingClientRect();
    return [event.clientX - left, event.clientY - up];
  };
  const town = ([x, y]: Point): Point => {
    const { view, w, h } = state.current;
    return [(x - w / 2) / view!.k + view!.x, (y - h / 2) / view!.k + view!.y];
  };
  const zoom = useCallback((by: number, about?: Point) => {
    const at = state.current;
    if (!at.view) return;
    const now = at.goal?.to ?? at.view;
    const k = Math.min(MOST, Math.max(LEAST, now.k * by));
    const [dx, dy] = about ? [about[0] - at.w / 2, about[1] - at.h / 2] : [0, 0];
    const to = { k, x: now.x + dx / now.k - dx / k, y: now.y + dy / now.k - dy / k };
    if (about) [at.view, at.goal, at.stale] = [to, null, true];
    else at.goal = { from: at.view, to, since: performance.now() };
  }, []);

  useEffect(() => {
    const element = box.current!;
    const wheel = (event: WheelEvent) => {
      if (!free && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0016)), place(event));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [free, zoom]);

  const down = (event: Pointer) => {
    const at = state.current;
    if ((event.target as Element).closest('button, a')) return;
    if (!free && event.pointerType === 'touch') return;
    at.held.set(event.pointerId, place(event));
    at.moved = 0;
  };
  const move = (event: Pointer) => {
    const at = state.current;
    const before = at.held.get(event.pointerId);
    if (!before || !at.view) return;
    const now = place(event);
    const [dx, dy] = [now[0] - before[0], now[1] - before[1]];
    at.moved += Math.hypot(dx, dy);
    if (at.moved > 4 && !box.current!.hasPointerCapture(event.pointerId)) box.current!.setPointerCapture(event.pointerId);
    if (at.held.size === 2) {
      const other = [...at.held].find(([id]) => id !== event.pointerId)![1];
      const far = (p: Point) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      zoom(far(now) / far(before), [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2]);
    }
    const { view } = at;
    at.view = { ...view, x: view.x - dx / view.k / at.held.size, y: view.y - dy / view.k / at.held.size };
    [at.goal, at.stale] = [null, true];
    at.held.set(event.pointerId, now);
  };
  const up = (event: Pointer) => void state.current.held.delete(event.pointerId);

  return (
    <div
      ref={box}
      className={`town ${className}`}
      style={{ touchAction: free ? 'none' : 'pan-y' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(event) => {
        if ((event.target as Element).closest('button, a') || state.current.moved > 6 || !state.current.view) return;
        onPoint?.(town(place(event)), 20 / state.current.view.k);
      }}
    >
      <canvas ref={base} aria-hidden />
      <canvas ref={top} role="img" aria-label={label} />
      {children}
      <div className="town-zoom">
        <button type="button" aria-label="Closer" onClick={() => zoom(1.6)}>
          <Icon name="plus" size={18} />
        </button>
        <button type="button" aria-label="Further away" onClick={() => zoom(1 / 1.6)}>
          <Icon name="minus" size={18} />
        </button>
      </div>
      <a className="town-source" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        © OpenStreetMap contributors
      </a>
    </div>
  );
}
