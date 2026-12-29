import { place } from '../live';
import type { Point, Rect } from '../types';

/** The store from above, with the way to the next bin. */
export function FloorPlan({ way, to, zone, done }: { way: Point[]; to: Rect | null; zone: string; done: Rect[] }) {
  const { size, racks, rooms, benches, hatch, dock } = place.floor;
  const box = (one: Rect, key: string | number, fill: string, r = 1.5) => (
    <rect key={key} x={one.x} y={one.y} width={one.w} height={one.h} rx={r} fill={fill} />
  );
  const line = way.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');
  const end = way.at(-1);
  const from = way[0];
  // The word stands on the side where the way does not go.
  const right = from && end ? end[0] < from[0] : false;
  return (
    <svg
      className="floor-plan"
      viewBox={`-4 -4 ${size[0] + 8} ${size[1] + 8}`}
      role="img"
      aria-label="Plan of the store with the way to the next shelf"
    >
      <rect x={0} y={0} width={size[0]} height={size[1]} rx={5} fill="#fff" stroke="#d5cfd2" strokeWidth={2} />
      {rooms.map((room) => (
        <g key={room.zone}>
          <rect
            x={room.place.x}
            y={room.place.y}
            width={room.place.w}
            height={room.place.h}
            rx={3}
            fill={room.zone === 'chilled' ? '#e6f1f8' : '#ebecfa'}
            stroke={`var(--${room.zone})`}
            strokeWidth={1.2}
            opacity={0.9}
          />
        </g>
      ))}
      {racks.map((rack, i) => box(rack, i, '#ddd6d9'))}
      {benches.map((bench, i) => box(bench, `b${i}`, '#e9ddd0'))}
      {box(hatch, 'hatch', '#f0c9da')}
      {box(dock, 'dock', '#ebe6e9')}
      <text x={hatch.x + hatch.w / 2} y={hatch.y + hatch.h + 13} textAnchor="middle">
        Riders
      </text>
      <text x={benches[1]!.x + benches[1]!.w / 2} y={benches[1]!.y + 25} textAnchor="middle">
        Benches
      </text>
      {done.map((one, i) => box(one, `d${i}`, '#a9cdb6'))}
      {to && (
        <rect
          x={to.x - 2}
          y={to.y - 2}
          width={to.w + 4}
          height={to.h + 4}
          rx={2.5}
          fill={`var(--${zone})`}
          stroke="#fff"
          strokeWidth={1.5}
        />
      )}
      {way.length > 1 && (
        <>
          <path d={line} fill="none" stroke="#fff" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
          <path d={line} fill="none" stroke="var(--beet)" strokeWidth={3.6} strokeLinejoin="round" strokeLinecap="round" />
        </>
      )}
      {from && way.length > 1 && (
        <>
          <rect
            x={-5.5}
            y={-5.5}
            width={11}
            height={11}
            rx={2.5}
            transform={`translate(${from[0]} ${from[1]}) rotate(45)`}
            fill="var(--ink)"
            stroke="#fff"
            strokeWidth={2}
          />
          <text className="you" x={from[0] + (right ? 12 : -12)} y={from[1] + 4} textAnchor={right ? 'start' : 'end'}>
            You
          </text>
        </>
      )}
      {end && <circle cx={end[0]} cy={end[1]} r={5} fill="#fff" stroke="var(--beet)" strokeWidth={3} />}
    </svg>
  );
}
