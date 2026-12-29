import type { CSSProperties, ReactNode } from 'react';
import { place } from '../live';
import type { Good, Order, State, Zone } from '../types';
import { Icon, type IconName } from './Icon';

export const good = (item: number): Good => place.goods[item]!;
export const itemOf = (id: string) => place.goods.findIndex((one) => one.id === id);

/** The picture of a product. The name stands beside it, so it is silent for a screen reader. */
export function Pic({
  item,
  size = 36,
  framed = true,
  large = false,
}: {
  item: number;
  size?: number;
  framed?: boolean;
  large?: boolean;
}) {
  const { id } = good(item);
  return (
    <img
      className={framed ? 'pic framed' : 'pic'}
      src={large ? `/goods/${id}.webp` : `/goods/s/${id}.webp`}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

export function Pics({ items, most = 4, size = 30 }: { items: [number, number][]; most?: number; size?: number }) {
  const shown = items.length > most ? items.slice(0, most) : items;
  return (
    <span className="pics" title={items.map(([item, units]) => `${units} × ${good(item).name}`).join('\n')}>
      {shown.map(([item]) => (
        <Pic key={item} item={item} size={size} />
      ))}
      {items.length > shown.length && <b className="num">+{items.length - shown.length}</b>}
    </span>
  );
}

export const zoneName: Record<Zone, string> = { dry: 'Dry', produce: 'Fresh', chilled: 'Chilled', frozen: 'Frozen' };
export function ZoneTag({ zone }: { zone: Zone }) {
  return (
    <span className="zone">
      <i style={{ background: `var(--${zone})` }} />
      {zoneName[zone]}
    </span>
  );
}

export const stateName: Record<State, string> = {
  booked: 'Booked',
  waiting: 'Waiting',
  picking: 'Being picked',
  packed: 'Packed',
  riding: 'On the road',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
const steps: State[] = ['picking', 'packed', 'riding', 'delivered'];

/** Four short bars: picked, packed, on the road, handed over. */
export function Track({ order, now }: { order: Order; now: number }) {
  const at = steps.indexOf(order.state);
  const late = isLate(order, now);
  if (order.state === 'cancelled') return <span className="tag">Cancelled</span>;
  return (
    <span
      className={`track ${late ? 'late' : ''} ${order.state === 'delivered' && !late ? 'done' : ''}`}
      role="img"
      aria-label={stateName[order.state]}
    >
      {steps.map((step, i) => (
        <i key={step} className={i < at || order.state === 'delivered' ? 'on' : i === at ? 'now' : ''} />
      ))}
    </span>
  );
}

export const open = (order: Order) => !['delivered', 'cancelled', 'booked'].includes(order.state);
export const isLate = (order: Order, now: number) =>
  order.state === 'delivered'
    ? order.delivered! > order.due
    : order.state !== 'cancelled' && Math.max(order.eta, now) > order.due + 30;

export function Tag({ kind = '', children }: { kind?: 'good' | 'warn' | 'late' | 'beet' | ''; children: ReactNode }) {
  return <span className={`tag ${kind}`}>{children}</span>;
}

export function StateTag({ order, now }: { order: Order; now: number }) {
  const late = isLate(order, now);
  if (order.state === 'delivered') return late ? <Tag kind="late">Delivered late</Tag> : <Tag kind="good">Delivered</Tag>;
  if (late) return <Tag kind="late">{stateName[order.state]}, late</Tag>;
  return <Tag kind={order.state === 'cancelled' || order.state === 'booked' ? '' : 'beet'}>{stateName[order.state]}</Tag>;
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={32} width={1.2} />
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  );
}

export const Loading = () => (
  <div className="loading" role="status" aria-label="Loading">
    <i />
  </div>
);

export function Choice<T extends string | number>({
  value,
  of,
  onChange,
  label,
}: {
  value: T;
  of: readonly (readonly [T, ReactNode, string?])[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {of.map(([key, text, title]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          aria-label={title}
          title={title}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
    />
  );
}

export function Stepper({
  value,
  min = 0,
  max = 99,
  by = 1,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max?: number;
  by?: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`${label}: less`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - by))}
      >
        <Icon name="minus" size={16} width={2} />
      </button>
      <output className="num">{value}</output>
      <button
        type="button"
        aria-label={`${label}: more`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + by))}
      >
        <Icon name="plus" size={16} width={2} />
      </button>
    </span>
  );
}

/** How much of something is used. */
export function Meter({
  part,
  colour = 'var(--slate)',
  style,
  label,
}: {
  part: number;
  colour?: string;
  style?: CSSProperties;
  label?: string;
}) {
  return (
    <span className="meter" style={style} role={label ? 'img' : undefined} aria-label={label}>
      <i style={{ width: `${Math.min(1, Math.max(0, part)) * 100}%`, background: colour }} />
    </span>
  );
}
