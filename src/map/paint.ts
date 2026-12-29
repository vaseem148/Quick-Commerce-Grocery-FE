import type { Live } from '../live';
import { place } from '../live';
import { isLate, open } from '../ui/parts';
import type { Order, Point, Time, Trip } from '../types';
import { rest, whereIs } from './moves';

/** What a page draws with: the way from the town to the picture is already in it. */
export interface Pen {
  ctx: CanvasRenderingContext2D;
  to: (point: Point) => Point;
  k: number;
}

export const colours = {
  ink: '#1e1a1d',
  slate: '#4a4550',
  beet: '#a3195b',
  good: '#1f7a46',
  warn: '#b45f06',
  late: '#c62f1d',
  faint: '#a89ea4',
};
const font = "'Vend Sans Variable', 'Segoe UI', sans-serif";
const labelFont = `600 12px ${font}`;

export function paintWay({ ctx, to }: Pen, way: Point[], colour: string, width = 3, dash: number[] = [], under = true) {
  if (way.length < 2) return;
  ctx.beginPath();
  way.forEach((point, i) => (i ? ctx.lineTo(...to(point)) : ctx.moveTo(...to(point))));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (under) {
    ctx.strokeStyle = 'rgb(255 255 255 / 85%)';
    ctx.lineWidth = width + 2.5;
    ctx.stroke();
  }
  ctx.setLineDash(dash);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

export function paintShop({ ctx, to }: Pen, size = 26) {
  const [x, y] = to(place.shop);
  const s = size / 32;
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.shadowColor = 'rgb(40 20 32 / 35%)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(-2, -2, size + 4, size + 4, 8.5 * s + 1);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.scale(s, s);
  ctx.fillStyle = colours.beet;
  ctx.beginPath();
  ctx.roundRect(0, 0, 32, 32, 7);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fill(new Path2D('M6 8h20l1.500 7a3.800 3.800 0 0 1-7.600.4 3.900 3.900 0 0 1-7.800 0A3.800 3.800 0 0 1 4.500 15z'));
  ctx.fillRect(7, 20.5, 18, 4.5);
  ctx.restore();
}

/** A door: a round field with a number, or a small one without. */
export function paintStop({ ctx, to }: Pen, at: Point, colour: string, text = '', filled = false, size = 10) {
  const [x, y] = to(at);
  ctx.beginPath();
  ctx.arc(x, y, text ? size : size / 2, 0, Math.PI * 2);
  ctx.fillStyle = filled ? colour : '#fff';
  ctx.strokeStyle = filled ? '#fff' : colour;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = 'rgb(40 20 32 / 25%)';
  ctx.shadowBlur = 4;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();
  if (!text) return;
  ctx.fillStyle = filled ? '#fff' : colour;
  ctx.font = `700 ${size * 1.2}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

/** A rider is an arrow that shows where the ride goes. */
export function paintRider({ ctx, to }: Pen, at: Point, turn: number, colour: string, name = '', big = false) {
  const [x, y] = to(at);
  const s = big ? 1.25 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.save();
  ctx.rotate(turn);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-8, 8.5);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, -8.5);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgb(40 20 32 / 45%)';
  ctx.shadowBlur = 6;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
  if (name) paintLabel(ctx, name, 15 * s, 0, colour);
  ctx.restore();
}

export function paintLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  colour: string,
  align: CanvasTextAlign = 'left',
) {
  ctx.font = labelFont;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgb(255 255 255 / 92%)';
  ctx.lineWidth = 4;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

/** How well a trip is doing: the order with the least time left decides. */
export function mood(trip: Trip, orders: Map<number, Order>, now: Time) {
  let left = Infinity;
  trip.orders.forEach((id, i) => {
    const order = orders.get(id);
    if (order && i >= trip.given) left = Math.min(left, order.due - Math.max(trip.done[i] ?? order.eta, now));
  });
  return left < -30 ? colours.late : left < 90 ? colours.warn : colours.slate;
}

export interface Chosen {
  trip?: number | null;
  order?: number | null;
}

/** The part of the town where something happens. It grows in steps, so that the picture stays when little changes. */
export function around(live: Pick<Live, 'orders' | 'trips'>, step = 2500): Point[] {
  const all = [place.shop];
  for (const order of live.orders.values()) if (open(order)) all.push(order.house);
  for (const trip of live.trips.values()) if (!trip.over) trip.legs.forEach((leg) => all.push(...leg.way));
  let [left, top, right, bottom] = [...place.shop, ...place.shop];
  for (const [x, y] of all)
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  return [
    [Math.floor(left / step) * step, Math.floor(top / step) * step],
    [Math.ceil(right / step) * step, Math.ceil(bottom / step) * step],
  ];
}

type Box = [left: number, top: number, right: number, bottom: number];
const touch = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Everything that happens in the town at this moment. */
export function paintTraffic(pen: Pen, live: Live, now: Time, chosen: Chosen = {}, names = false) {
  const some = chosen.trip != null || chosen.order != null;
  const { ctx } = pen;
  for (const order of live.orders.values()) {
    if (!open(order) || order.state === 'riding') continue;
    const mine = order.id === chosen.order;
    ctx.globalAlpha = some && !mine ? 0.45 : 1;
    paintStop(
      pen,
      order.house,
      mine ? colours.beet : isLate(order, now) ? colours.late : colours.faint,
      '',
      false,
      mine ? 16 : 11,
    );
  }
  const trips = [...live.trips.values()].filter((trip) => !trip.over);
  const here = (trip: Trip) => trip.id === chosen.trip || (chosen.order != null && trip.orders.includes(chosen.order));
  trips.sort((a, b) => Number(here(a)) - Number(here(b)));
  for (const trip of trips) {
    const mine = here(trip);
    const colour = mine ? colours.beet : mood(trip, live.orders, now);
    const spot = whereIs(trip, now);
    ctx.globalAlpha = some && !mine ? 0.35 : 1;
    trip.legs.forEach((leg, i) => {
      if (i < spot.leg || (i === spot.leg && spot.standing && now >= leg.arrive)) return;
      const way = i === spot.leg && !spot.standing ? rest(leg.way, spot) : leg.way;
      const home = i >= trip.orders.length;
      paintWay(pen, way, home ? colours.faint : colour, home ? 1.6 : mine ? 4 : 2.8, home ? [2, 5] : [], !home);
    });
  }
  for (const trip of trips) {
    const mine = here(trip);
    const colour = mine ? colours.beet : mood(trip, live.orders, now);
    ctx.globalAlpha = some && !mine ? 0.35 : 1;
    trip.orders.forEach((id, i) => {
      const order = live.orders.get(id);
      if (!order || i < trip.given) return;
      paintStop(pen, order.house, colour, String(i - trip.given + 1), id === chosen.order, mine ? 11 : 9);
    });
  }
  ctx.globalAlpha = 1;
  paintShop(pen);
  const taken: Box[] = [];
  const riders = trips.map((trip) => {
    const mine = here(trip);
    const spot = whereIs(trip, now);
    const colour = mine ? colours.beet : mood(trip, live.orders, now);
    const [x, y] = pen.to(spot.at);
    ctx.globalAlpha = some && !mine ? 0.5 : 1;
    paintRider(pen, spot.at, spot.turn, colour, '', mine);
    taken.push([x - 9, y - 9, x + 9, y + 9]);
    return { x, y, mine, colour, name: names || mine ? (live.riders[trip.rider]?.name ?? '') : '' };
  });
  // A name goes to the right of its arrow or to the left. Where neither is free it is left out.
  for (const { x, y, mine, colour, name } of riders.reverse()) {
    if (!name) continue;
    ctx.font = labelFont;
    const wide = ctx.measureText(name).width;
    const off = mine ? 19 : 15;
    const right: Box = [x + off, y - 8, x + off + wide, y + 8];
    const left: Box = [x - off - wide, y - 8, x - off, y + 8];
    const free = [right, left].find((box) => !taken.some((other) => touch(box, other)));
    if (!free) continue;
    taken.push(free);
    ctx.globalAlpha = some && !mine ? 0.5 : 1;
    paintLabel(ctx, name, free[0], y, colour);
  }
  ctx.globalAlpha = 1;
}

/** What lies under a finger: a rider first, then a door. */
export function hit(live: Live, now: Time, at: Point, reach: number): Chosen {
  let best = reach;
  let found: Chosen = {};
  const near = (point: Point, one: Chosen, bonus = 0) => {
    const far = Math.hypot(point[0] - at[0], point[1] - at[1]) - bonus;
    if (far < best) [best, found] = [far, one];
  };
  for (const trip of live.trips.values()) {
    if (trip.over) continue;
    near(whereIs(trip, now).at, { trip: trip.id }, reach / 4);
    trip.orders.forEach((id, i) => {
      const order = live.orders.get(id);
      if (order && i >= trip.given) near(order.house, { trip: trip.id, order: id });
    });
  }
  for (const order of live.orders.values()) if (open(order) && order.state !== 'riding') near(order.house, { order: order.id });
  return found;
}
