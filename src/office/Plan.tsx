import { memo, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { lastDay, many } from '../format';
import { clock, place, useClock, useLive } from '../live';
import { along, rest } from '../map/moves';
import type { Bin, Item, Point, Rect, Time } from '../types';
import { Icon } from '../ui/Icon';
import { Choice, Empty, good, Meter, Pic, zoneName, ZoneTag } from '../ui/parts';

/** From the floor, in decimetres, to the picture: x runs down to the right, y down to the left. */
export const iso = (x: number, y: number, z = 0): Point => [(x - y) * 0.866, (x + y) * 0.5 - z];
const poly = (...points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
const top = ({ x, y, w, h }: Rect, z = 0) => poly(iso(x, y, z), iso(x + w, y, z), iso(x + w, y + h, z), iso(x, y + h, z));
const right = ({ x, y, w, h }: Rect, z: number, from = 0) =>
  poly(iso(x + w, y, z), iso(x + w, y + h, z), iso(x + w, y + h, from), iso(x + w, y, from));
const front = ({ x, y, w, h }: Rect, z: number, from = 0) =>
  poly(iso(x, y + h, z), iso(x + w, y + h, z), iso(x + w, y + h, from), iso(x, y + h, from));

const high = 15;
type Mode = 'zone' | 'full' | 'ends';

/** All bins above one spot of the floor. */
interface Stack {
  key: string;
  place: Rect;
  bins: Bin[];
  first: number;
}
const stacks: () => Stack[] = (() => {
  let made: Stack[] | undefined;
  return () => {
    if (made) return made;
    const all = new Map<string, Stack>();
    place.floor.bins.forEach((bin, i) => {
      const key = `${bin.place.x}/${bin.place.y}`;
      const stack = all.get(key);
      if (stack) stack.bins.push(bin);
      else all.set(key, { key, place: bin.place, bins: [bin], first: i });
    });
    return (made = [...all.values()]);
  };
})();

interface Inside {
  item: number;
  units: number;
  full: number;
  ends: Time | null;
}
const inside = (items: Item[]) => {
  const all = new Map<number, Inside>();
  for (const item of items) for (const [bin, units, full, ends] of item.bins) all.set(bin, { item: item.id, units, full, ends });
  return all;
};

const shades = ['#f3e3ea', '#e7c1d2', '#d58fae', '#bd5787', '#a3195b'];
const shade = (full: number) => shades[Math.min(4, Math.floor(full * 5))]!;
function colour(stack: Stack, mode: Mode, bins: Map<number, Inside>, now: Time) {
  const there = stack.bins.flatMap((_, i) => bins.get(binAt(stack, i)) ?? []);
  if (mode === 'zone') return `var(--${stack.bins[0]!.zone})`;
  if (!there.length) return '#fff';
  if (mode === 'full') return shade(there.reduce((sum, one) => sum + one.full, 0) / stack.bins.length);
  const days = Math.min(
    ...there.map((one) => (one.ends === null ? 99 : Math.floor((one.ends - 1) / 86_400) - Math.floor(now / 86_400))),
  );
  return days <= 0 ? 'var(--late)' : days === 1 ? '#e08a2e' : days <= 3 ? '#f0c58d' : '#d9d2d6';
}
/** The number of a bin of a stack: the list of the floor has the levels of a spot one after the other. */
const binAt = (stack: Stack, level: number) => place.floor.bins.indexOf(stack.bins[level]!);

const Rooms = memo(function Rooms() {
  const { size, rooms, benches, hatch, dock } = place.floor;
  const [w, h] = size;
  const floor = { x: 0, y: 0, w, h };
  const name = (x: number, y: number, text: string, turn = 30) => {
    const [u, v] = iso(x, y);
    return (
      <text transform={`translate(${u} ${v}) rotate(${turn}) skewX(${turn})`} className="painted">
        {text}
      </text>
    );
  };
  return (
    <>
      <path d={poly(iso(-3, -3, -5), iso(w + 3, -3, -5), iso(w + 3, h + 3, -5), iso(-3, h + 3, -5))} fill="#ddd5d9" />
      <path d={right({ x: -3, y: -3, w: w + 6, h: h + 6 }, 0, -5)} fill="#c9bfc4" />
      <path d={front({ x: -3, y: -3, w: w + 6, h: h + 6 }, 0, -5)} fill="#d5ccd0" />
      <path d={top({ x: -3, y: -3, w: w + 6, h: h + 6 })} fill="#efe9ec" />
      <path d={top(floor)} fill="#fbf9fa" />
      {rooms.map((room) => (
        <path key={room.zone} d={top(room.place)} fill={`var(--${room.zone})`} opacity={0.12} />
      ))}
      <path d={top(dock)} fill="#ece5e8" />
      <path d={top(hatch)} fill="var(--beet)" opacity={0.16} />
      {name(12, 13, 'Dock')}
      {name(230, 209, 'Riders')}
      {name(196, 113, 'Chilled 4°')}
      {name(290, 89, 'Frozen −18°')}
      {rooms.map(({ zone, place: at }) => (
        <g key={zone} opacity={0.55}>
          <path
            d={poly(iso(at.x, at.y), iso(at.x + at.w, at.y), iso(at.x + at.w, at.y, 26), iso(at.x, at.y, 26))}
            fill={`var(--${zone})`}
            opacity={0.18}
          />
          <path
            d={poly(iso(at.x, at.y), iso(at.x, at.y + at.h), iso(at.x, at.y + at.h, 26), iso(at.x, at.y, 26))}
            fill={`var(--${zone})`}
            opacity={0.28}
          />
        </g>
      ))}
      {benches.map((bench) => (
        <g key={bench.x}>
          <path d={right(bench, 8)} fill="#c9bfc4" />
          <path d={front(bench, 8)} fill="#d8d0d4" />
          <path d={top(bench, 8)} fill="#f4eff1" stroke="#d5ccd0" strokeWidth={0.5} />
        </g>
      ))}
    </>
  );
});

const Shelves = memo(function Shelves({
  mode,
  bins,
  day,
  chosen,
}: {
  mode: Mode;
  bins: Map<number, Inside>;
  day: number;
  chosen: string | null;
}) {
  const list = [...stacks()].sort((a, b) => a.place.x + a.place.y - b.place.x - b.place.y);
  return (
    <>
      {list.map((stack) => {
        const fill = colour(stack, mode, bins, day);
        const here = stack.key === chosen;
        const z = here ? high + 5 : high;
        return (
          <g key={stack.key} data-stack={stack.key} className="stack">
            <path d={right(stack.place, z)} fill={fill} />
            <path d={right(stack.place, z)} fill="#1e1a1d" opacity={0.3} />
            <path d={front(stack.place, z)} fill={fill} />
            <path d={front(stack.place, z)} fill="#1e1a1d" opacity={0.16} />
            <path d={right(stack.place, z / 2 + 0.5, z / 2 - 0.5)} fill="#fff" opacity={0.55} />
            <path d={top(stack.place, z)} fill={fill} stroke={here ? 'var(--ink)' : '#fff'} strokeWidth={here ? 1.2 : 0.7} />
          </g>
        );
      })}
    </>
  );
});

/** Pickers and the goods that wait: these move, everything else stands still. */
function Moving() {
  useClock(50);
  const now = clock();
  const pickers = useLive((live) => live.pickers);
  const packed = useLive((live) => live.orders);
  const buys = useLive((live) => live.buys);
  const { hatch, dock } = place.floor;
  const bags = [...packed.values()].filter((order) => order.state === 'packed').slice(0, 12);
  const pallets = buys
    .filter((buy) => buy.stage === 'arrived' || buy.stage === 'stowing')
    .reduce((sum, buy) => sum + buy.lines.filter((line) => !line.stored).length, 0);
  const box = (at: Rect, z: number, colours: [string, string, string]) => (
    <>
      <path d={right(at, z)} fill={colours[0]} />
      <path d={front(at, z)} fill={colours[1]} />
      <path d={top(at, z)} fill={colours[2]} />
    </>
  );
  return (
    <g pointerEvents="none">
      {Array.from({ length: Math.min(24, pallets) }, (_, i) => (
        <g key={i}>
          {box({ x: dock.x + 3 + (i % 12) * 8, y: dock.y + 1 + Math.floor(i / 12) * 7, w: 6, h: 5 }, 6, [
            '#a9814f',
            '#bd9560',
            '#d6b283',
          ])}
        </g>
      ))}
      {bags.map((order, i) => (
        <g key={order.id}>{box({ x: hatch.x + 4 + i * 10, y: hatch.y + 1, w: 6, h: 5 }, 9, ['#7f1047', '#91154f', '#c2457f'])}</g>
      ))}
      {pickers.map((picker) => {
        const { work } = picker;
        if (!picker.on || !work?.way.length) return null;
        const part = (now - work.leave) / Math.max(1, work.arrive - work.leave);
        const spot = along(work.way, part);
        const [x, y] = iso(...spot.at);
        const line = part < 1 ? rest(work.way, spot).map((point) => iso(...point)) : [];
        return (
          <g key={picker.id}>
            {line.length > 1 && (
              <path
                d={`M${line.map((p) => p.join(' ')).join('L')}`}
                fill="none"
                stroke="var(--beet)"
                strokeWidth={1.5}
                strokeDasharray="1 3"
                strokeLinecap="round"
              />
            )}
            <ellipse cx={x} cy={y} rx={3.4} ry={1.9} fill="#1e1a1d" opacity={0.28} />
            <path d={`M${x} ${y}V${y - 21}`} stroke="var(--ink)" strokeWidth={1.2} />
            <g transform={`translate(${x} ${y - 28})`}>
              <rect
                x={-5 - picker.name.length * 2.1}
                y={-6.5}
                width={10 + picker.name.length * 4.2}
                height={13}
                rx={3.5}
                fill="var(--ink)"
                stroke="#fff"
                strokeWidth={1}
              />
              <text textAnchor="middle" y={2.7} fill="#fff" className="who">
                {picker.name}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

function Bins({ stack, bins }: { stack: Stack; bins: Map<number, Inside> }) {
  const now = useClock(10_000);
  const day = useLive((live) => live.day);
  return (
    <ul className="bins">
      {stack.bins.map((bin, i) => {
        const there = bins.get(binAt(stack, i));
        return (
          <li key={bin.code}>
            <h3 className="num">
              {bin.code}
              <small>{bin.level === 1 ? 'lower board' : bin.level === 2 ? 'upper board' : `board ${bin.level}`}</small>
            </h3>
            {there ? (
              <Link href={`/items/${good(there.item).id}`}>
                <Pic item={there.item} size={64} />
                <span>
                  <b>{good(there.item).name}</b>
                  <small>
                    {many(there.units, 'unit')}
                    {there.ends !== null && `, sell by ${lastDay(there.ends, now, day)}`}
                  </small>
                  <Meter part={there.full} label={`${Math.round(there.full * 100)} per cent full`} />
                </span>
              </Link>
            ) : (
              <p className="soft">Empty</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Pickers() {
  const pickers = useLive((live) => live.pickers);
  const orders = useLive((live) => live.orders);
  const on = pickers.filter((one) => one.on);
  if (!on.length) return <Empty icon="shifts" title="No picker is on shift" />;
  return (
    <ul className="walkers">
      {on.map((one) => {
        const order = one.work && orders.get(one.work.order);
        return (
          <li key={one.id}>
            <b>{one.name}</b>
            {order && one.work ? (
              <>
                <Link href={`/orders/${order.id}`} className="link num">
                  {order.id}
                </Link>
                <small className="num">
                  {one.work.next < one.work.of ? `${one.work.next + 1} of ${one.work.of}` : 'packing'}
                  {one.work.bin !== null && `, ${place.floor.bins[one.work.bin]?.code}`}
                </small>
                <Meter part={one.work.next / Math.max(1, one.work.of)} />
              </>
            ) : (
              <small>waits for an order</small>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Plan() {
  const [mode, setMode] = useState<Mode>('zone');
  const [chosen, setChosen] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [, go] = useLocation();
  const items = useLive((live) => live.items);
  const now = useClock(60_000);
  const bins = useMemo(() => inside(items), [items]);
  const drawing = useRef<SVGSVGElement>(null);
  const day = Math.floor(now / 86_400) * 86_400;
  const shown = near ?? chosen;
  const stack = stacks().find((one) => one.key === shown);
  const under = (target: EventTarget) => (target as Element).closest('[data-stack]')?.getAttribute('data-stack') ?? null;
  const legend = {
    zone: (['dry', 'produce', 'chilled', 'frozen'] as const).map((zone) => [`var(--${zone})`, zoneName[zone]] as const),
    full: [
      ['#fff', 'empty'],
      [shades[0]!, 'a little'],
      [shades[2]!, 'half'],
      [shades[4]!, 'full'],
    ] as const,
    ends: [
      ['var(--late)', 'last day today'],
      ['#e08a2e', 'tomorrow'],
      ['#f0c58d', 'three days'],
      ['#d9d2d6', 'later'],
    ] as const,
  }[mode];
  return (
    <div className="plan">
      <div className="head">
        <h1>Store plan</h1>
        <Choice
          label="What the colours show"
          value={mode}
          onChange={setMode}
          of={
            [
              ['zone', 'Zones'],
              ['full', 'How full'],
              ['ends', 'Sell by'],
            ] as const
          }
        />
        <div className="keys">
          {legend.map(([fill, name]) => (
            <span key={name}>
              <i style={{ background: fill, boxShadow: fill === '#fff' ? 'inset 0 0 0 1px #cbc4c8' : undefined }} />
              {name}
            </span>
          ))}
        </div>
      </div>
      <div className="plan-picture">
        <svg
          ref={drawing}
          viewBox="-206 -34 526 344"
          role="img"
          aria-label="The store seen from above, with its shelves and the pickers"
          onPointerOver={(event) => setNear(under(event.target))}
          onPointerLeave={() => setNear(null)}
          onClick={(event) => setChosen(under(event.target))}
        >
          <Rooms />
          <Shelves mode={mode} bins={bins} day={day} chosen={shown} />
          <Moving />
        </svg>
      </div>
      <aside>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const wanted = code.trim().toUpperCase();
            const found = stacks().find((one) => one.bins.some((bin) => bin.code.startsWith(wanted)));
            if (wanted && found) setChosen(found.key);
            const item = place.goods.find((one) => one.name.toUpperCase().includes(wanted));
            if (wanted && !found && item) go(`/items/${item.id}`);
          }}
        >
          <input
            className="input"
            aria-label="Find a shelf"
            placeholder="Shelf, for example C07"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <button type="submit" className="btn just" aria-label="Find">
            <Icon name="search" size={17} />
          </button>
        </form>
        {stack ? (
          <>
            <h2>
              Shelf {stack.bins[0]!.code.split('-')[0]} <ZoneTag zone={stack.bins[0]!.zone} />
            </h2>
            <Bins stack={stack} bins={bins} />
          </>
        ) : (
          <>
            <h2>Pickers on the floor</h2>
            <Pickers />
            <p className="soft hint">Choose a shelf to see what lies there.</p>
          </>
        )}
      </aside>
    </div>
  );
}
