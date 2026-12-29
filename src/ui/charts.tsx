import { type ReactNode, useEffect, useRef, useState } from 'react';

export function useWidth<E extends HTMLElement>(first = 600) {
  const box = useRef<E>(null);
  const [width, setWidth] = useState(first);
  useEffect(() => {
    const sizes = new ResizeObserver(([one]) => setWidth(Math.max(80, Math.round(one!.contentRect.width))));
    sizes.observe(box.current!);
    return () => sizes.disconnect();
  }, []);
  return [box, width] as const;
}

/** Round numbers for an axis that begins at zero. */
export function ticks(most: number, count = 4) {
  if (!(most > 0)) return [0, 1];
  const raw = most / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const by = ([1, 2, 2.5, 5, 10].find((n) => n * power >= raw) ?? 10) * power;
  const list = [0];
  while (list.at(-1)! < most - 1e-9) list.push(+(list.length * by).toFixed(6));
  return list;
}

function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const right = x > width / 2;
  return (
    <div className="tip" style={{ top: y, ...(right ? { right: width - x + 12 } : { left: x + 12 }) }}>
      {children}
    </div>
  );
}

const left = 34;
const foot = 22;

export interface Column {
  key: string;
  label: string;
  parts: number[];
  /** Drawn as an empty column behind the others: what is expected. */
  ghost?: number;
  tip: ReactNode;
}

/** Columns that stand on zero, made of one or two parts. */
export function Columns({
  data,
  colours,
  height = 180,
  unit = (n: number) => String(n),
  label,
  every = 1,
  mark,
}: {
  data: Column[];
  colours: string[];
  height?: number;
  unit?: (n: number) => string;
  label: string;
  every?: number;
  /** The column that stands for now. */
  mark?: string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(
    ...data.map((one) =>
      Math.max(
        one.ghost ?? 0,
        one.parts.reduce((a, b) => a + b, 0),
      ),
    ),
    1,
  );
  const steps = ticks(most);
  const top = steps.at(-1)!;
  const step = (width - left) / data.length;
  const wide = Math.min(26, Math.max(3, step - Math.max(3, step * 0.28)));
  const high = height - foot - 8;
  const y = (n: number) => 8 + high - (n / top) * high;
  const skip = Math.max(every, Math.ceil(38 / step));
  return (
    <figure className="chart" ref={box} onPointerLeave={() => setAt(null)}>
      <svg height={height} role="img" aria-label={label}>
        {steps.map((n) => (
          <g key={n}>
            <line x1={left} x2={width} y1={y(n)} y2={y(n)} className={n ? 'grid' : 'base'} />
            <text x={left - 7} y={y(n) + 4} textAnchor="end">
              {unit(n)}
            </text>
          </g>
        ))}
        {data.map((one, i) => {
          const x = left + step * i + (step - wide) / 2;
          let sum = 0;
          const last = one.parts.findLastIndex((n) => n > 0);
          return (
            <g key={one.key} opacity={at === null || at === i ? 1 : 0.55}>
              {one.ghost ? (
                <rect
                  x={x + 0.5}
                  y={y(one.ghost)}
                  width={wide - 1}
                  height={Math.max(0, y(0) - y(one.ghost))}
                  rx={3}
                  fill="#f3eff1"
                  stroke="#cbc4c8"
                  strokeDasharray="3 3"
                />
              ) : null}
              {one.parts.map((n, part) => {
                if (n <= 0) return null;
                const from = y(sum) - (sum ? 2 : 0);
                sum += n;
                const to = Math.min(y(sum), from - 1);
                const r = part === last ? Math.min(4, wide / 2, from - to) : 0;
                return (
                  <path
                    key={part}
                    fill={colours[part]}
                    d={`M${x} ${from}V${to + r}Q${x} ${to} ${x + r} ${to}H${x + wide - r}Q${x + wide} ${to} ${x + wide} ${to + r}V${from}Z`}
                  />
                );
              })}
              {i % skip === 0 && (
                <text
                  x={left + step * i + step / 2}
                  y={height - 4}
                  textAnchor="middle"
                  style={one.key === mark ? { fill: 'var(--beet)', fontWeight: 600 } : undefined}
                >
                  {one.label}
                </text>
              )}
              <rect x={left + step * i} y={0} width={step} height={height} fill="transparent" onPointerEnter={() => setAt(i)} />
            </g>
          );
        })}
      </svg>
      {at !== null && data[at] && (
        <Tip x={left + step * (at + 0.5)} y={4} width={width}>
          {data[at].tip}
        </Tip>
      )}
    </figure>
  );
}

export interface Line {
  colour: string;
  name: string;
  /** low, middle, high */
  points: [number, number, number][];
  dash?: boolean;
}

/** Lines over time, each with the room in which it may end up. */
export function Bands({
  lines,
  label,
  x,
  height = 200,
  unit = (n: number) => String(n),
  tip,
  limit,
}: {
  lines: Line[];
  label: string;
  /** Text under each point, '' for none. */
  x: string[];
  height?: number;
  unit?: (n: number) => string;
  tip: (index: number) => ReactNode;
  /** A line that should not be crossed. */
  limit?: { at: number; text: string };
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(limit?.at ?? 0, ...lines.flatMap((line) => line.points.map((p) => p[2])), 1);
  const steps = ticks(most);
  const high = height - foot - 8;
  const y = (n: number) => 8 + high - (n / steps.at(-1)!) * high;
  const count = x.length;
  const px = (i: number) => left + ((width - left - 8) * i) / Math.max(1, count - 1);
  const path = (points: number[]) => points.map((n, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  return (
    <figure
      className="chart"
      ref={box}
      onPointerLeave={() => setAt(null)}
      onPointerMove={(event) => {
        const { left: from } = box.current!.getBoundingClientRect();
        setAt(Math.max(0, Math.min(count - 1, Math.round(((event.clientX - from - left) / (width - left - 8)) * (count - 1)))));
      }}
    >
      <svg height={height} role="img" aria-label={label}>
        {steps.map((n) => (
          <g key={n}>
            <line x1={left} x2={width} y1={y(n)} y2={y(n)} className={n ? 'grid' : 'base'} />
            <text x={left - 7} y={y(n) + 4} textAnchor="end">
              {unit(n)}
            </text>
          </g>
        ))}
        {x.map((text, i) => {
          if (!text) return null;
          return (
            <text key={i} x={px(i)} y={height - 4} textAnchor={i === count - 1 ? 'end' : i ? 'middle' : 'start'}>
              {text}
            </text>
          );
        })}
        {lines.map((line) => (
          <path
            key={line.name}
            d={`${path(line.points.map((p) => p[2]))}${line.points
              .map((_, i) => count - 1 - i)
              .map((i) => `L${px(i).toFixed(1)} ${y(line.points[i]![0]).toFixed(1)}`)
              .join('')}Z`}
            fill={line.colour}
            opacity={0.13}
          />
        ))}
        {limit && (
          <g>
            <line x1={left} x2={width} y1={y(limit.at)} y2={y(limit.at)} stroke="var(--late)" strokeDasharray="4 4" />
            <text x={width} y={y(limit.at) - 6} textAnchor="end" style={{ fill: 'var(--late-ink)' }}>
              {limit.text}
            </text>
          </g>
        )}
        {lines.map((line) => (
          <path
            key={line.name}
            d={path(line.points.map((p) => p[1]))}
            fill="none"
            stroke={line.colour}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeDasharray={line.dash ? '5 4' : undefined}
          />
        ))}
        {at !== null && (
          <g>
            <line x1={px(at)} x2={px(at)} y1={8} y2={y(0)} stroke="#a89ea4" />
            {lines.map(
              (line) =>
                line.points[at] && (
                  <circle
                    key={line.name}
                    cx={px(at)}
                    cy={y(line.points[at][1])}
                    r={4.5}
                    fill={line.colour}
                    stroke="#fff"
                    strokeWidth={2}
                  />
                ),
            )}
          </g>
        )}
      </svg>
      {at !== null && (
        <Tip x={px(at)} y={6} width={width}>
          {tip(at)}
        </Tip>
      )}
    </figure>
  );
}

/** A small line without numbers, for the side of a figure. */
export function Spark({
  points,
  colour = 'var(--slate)',
  width = 96,
  height = 30,
}: {
  points: (number | null)[];
  colour?: string;
  width?: number;
  height?: number;
}) {
  const known = points.filter((n): n is number => n !== null);
  if (known.length < 2) return null;
  const [low, high] = [Math.min(...known), Math.max(...known)];
  const at = (n: number, i: number) =>
    [(i / (points.length - 1)) * (width - 6) + 3, height - 4 - ((n - low) / Math.max(high - low, 1e-9)) * (height - 8)] as const;
  const line = points.flatMap((n, i) => (n === null ? [] : [at(n, i)]));
  const end = line.at(-1)!;
  return (
    <svg width={width} height={height} aria-hidden style={{ overflow: 'visible' }}>
      <path
        d={line.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')}
        fill="none"
        stroke={colour}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={end[0]} cy={end[1]} r={3} fill={colour} stroke="#fff" strokeWidth={1.5} />
    </svg>
  );
}
