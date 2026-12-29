import { useCallback, useMemo } from 'react';
import { useLocation } from 'wouter';
import { DAY, dayName, hm, HOUR, hourSpan, many, span } from '../format';
import { current, place, useClock, useLive } from '../live';
import { paintShop, paintStop, paintWay, type Pen } from '../map/paint';
import { TownMap } from '../map/TownMap';
import type { Point, Slot, Time } from '../types';
import { Icon } from '../ui/Icon';
import { act } from '../ui/overlay';
import { Empty, Meter, Stepper, Switch, Tag } from '../ui/parts';
import { Link } from 'wouter';

const loops = ['#a3195b', '#1f78b4', '#b5771a', '#3e8a3b', '#5b62c9', '#4a4550'];
const set = (slot: Slot, change: Partial<Pick<Slot, 'open' | 'rounds'>>) =>
  act(`/slots/${slot.from}`, { open: change.open ?? slot.open, rounds: change.rounds ?? slot.rounds });

function Load({ used, most, name }: { used: number; most: number; name: string }) {
  const part = most ? used / most : 0;
  return (
    <div className="load">
      <span className="num">
        {Math.round(used / 60)} <small>of {Math.round(most / 60)} min</small>
      </span>
      <Meter
        part={part}
        colour={part > 0.9 ? 'var(--warn)' : 'var(--slate)'}
        label={`${name}: ${Math.round(part * 100)} per cent used`}
      />
    </div>
  );
}

function Hour({
  slot,
  now,
  here,
  compact,
  onOpen,
}: {
  slot: Slot;
  now: Time;
  here: boolean;
  compact: boolean;
  onOpen: () => void;
}) {
  const most = slot.rounds * 3;
  const begun = slot.from <= now;
  return (
    <tr className={`${here ? 'here' : ''} ${!slot.open ? 'shut' : ''}`} onClick={onOpen}>
      <td>
        <button type="button" className="num link">
          {hourSpan(slot.from)}
        </button>
        {begun && <small>running</small>}
      </td>
      <td>
        {compact ? (
          <Meter part={slot.orders / most} label={`${slot.orders} of ${most} places taken`} />
        ) : (
          <span className="boxes" role="img" aria-label={`${slot.orders} of ${most} places taken`}>
            {Array.from({ length: slot.rounds }, (_, i) => (
              <span key={i}>
                {[0, 1, 2].map((n) => (
                  <i key={n} className={n < (slot.used[i]?.stops.length ?? 0) ? 'on' : ''} />
                ))}
              </span>
            ))}
          </span>
        )}
      </td>
      <td className="num" style={{ whiteSpace: 'nowrap' }}>
        {slot.orders} <span className="soft">of {most}</span>
      </td>
      {!compact && (
        <>
          <td className="mid-only">
            <Load used={slot.riding[0]} most={slot.riding[1]} name="Riders" />
          </td>
          <td className="mid-only">
            <Load used={slot.work[0]} most={slot.work[1]} name="Pickers" />
          </td>
          <td className="wide-only" onClick={(event) => event.stopPropagation()}>
            <Stepper
              label={`Rounds at ${hm(slot.from)}`}
              value={slot.rounds}
              min={1}
              max={20}
              onChange={(rounds) => void set(slot, { rounds })}
            />
          </td>
        </>
      )}
      {!compact && (
        <td className="right" onClick={(event) => event.stopPropagation()}>
          <Switch
            on={slot.open}
            disabled={begun}
            label={`Slot ${hourSpan(slot.from)} can be booked`}
            onChange={(open) => void set(slot, { open })}
          />
        </td>
      )}
    </tr>
  );
}

function Rounds({ slot }: { slot: Slot }) {
  const [, go] = useLocation();
  const orders = useLive((live) => live.orders);
  const now = useClock();
  const day = useLive((live) => live.day);
  const paint = useCallback(
    (pen: Pen) => {
      slot.used.forEach((round, i) => {
        if (!round.stops.length) return;
        const way: Point[] = [place.shop, ...round.stops.map((stop) => stop.house), place.shop];
        paintWay(pen, way, loops[i % loops.length]!, 2.4, [1, 6]);
      });
      slot.used.forEach((round, i) =>
        round.stops.forEach((stop, n) => paintStop(pen, stop.house, loops[i % loops.length]!, String(n + 1), true, 10)),
      );
      paintShop(pen);
    },
    [slot],
  );
  const fit = useMemo(() => [place.shop, ...slot.used.flatMap((round) => round.stops.map((stop) => stop.house))], [slot.used]);
  return (
    <section className="detail" aria-label={`Slot ${hourSpan(slot.from)}`}>
      <header className="detail-head" style={{ paddingBottom: 14 }}>
        <div>
          <h1 className="num">{hourSpan(slot.from)}</h1>
          <Tag kind={!slot.open ? 'warn' : slot.orders >= slot.rounds * 3 ? 'beet' : 'good'}>
            {!slot.open ? 'Closed' : slot.orders >= slot.rounds * 3 ? 'Full' : 'Can be booked'}
          </Tag>
        </div>
        <p>
          {dayName(slot.from, day, 'long')}.{' '}
          {slot.orders
            ? `${many(slot.orders, 'order')} on ${many(slot.used.filter((round) => round.stops.length).length, 'round')}`
            : 'Nothing booked yet'}
        </p>
        <button type="button" className="btn quiet just close" aria-label="Close" onClick={() => go('/slots')}>
          <Icon name="close" />
        </button>
        <div className="acts">
          <Stepper label="Rounds" value={slot.rounds} min={1} max={20} onChange={(rounds) => void set(slot, { rounds })} />
          <span className="soft" style={{ alignSelf: 'center' }}>
            rounds of three doors and at most 30 minutes
          </span>
          <span className="push">
            Open{' '}
            <Switch
              on={slot.open}
              disabled={slot.from <= now}
              label="This hour can be booked"
              onChange={(open) => void set(slot, { open })}
            />
          </span>
        </div>
      </header>
      <TownMap className="loops" paint={paint} fit={fit} label={`The rounds of the slot ${hourSpan(slot.from)}`} />
      <div className="detail-body rounds">
        {slot.used.map((round, i) => (
          <article key={i}>
            <h2>
              <i style={{ background: loops[i % loops.length] }} />
              Round {i + 1}
              <small>{round.stops.length ? span(round.takes) : 'empty'}</small>
            </h2>
            <ol>
              {round.stops.map((stop, n) => {
                const order = stop.order === null ? undefined : orders.get(stop.order);
                return (
                  <li key={n}>
                    <i className="num">{n + 1}</i>
                    {order ? (
                      <Link href={`/orders/${order.id}`}>
                        <b>{order.customer}</b>
                        <small>{order.street}</small>
                      </Link>
                    ) : (
                      <span>
                        <b>Kept for a basket</b>
                        <small>somebody is choosing right now</small>
                      </span>
                    )}
                  </li>
                );
              })}
              {round.stops.length < 3 && <li className="soft">{many(3 - round.stops.length, 'free place')}</li>}
            </ol>
          </article>
        ))}
        {now > slot.from && <p className="soft">This hour has begun. What rides together is now decided minute by minute.</p>}
      </div>
    </section>
  );
}

export function Slots({ id }: { id?: string }) {
  const [, go] = useLocation();
  const slots = useLive((live) => live.slots);
  const day = useLive((live) => live.day);
  const now = useClock(5000);
  const chosen = slots.find((slot) => String(slot.from) === id);
  const next = slots.filter((slot) => slot.from + HOUR > now);
  const days = [...new Set(next.map((slot) => Math.floor(slot.from / DAY)))];
  const orders = useLive((live) => live.orders);
  const alone = useMemo(() => {
    // What the rounds save: the same doors, each with a ride of its own.
    const far = (a: Point, b: Point) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) / 10 / 5;
    let [own, round] = [0, 0];
    for (const slot of current().slots) {
      for (const { stops } of slot.used) {
        if (!stops.length) continue;
        own += stops.reduce((sum, stop) => sum + 2 * far(place.shop, stop.house), 0);
        const way = [place.shop, ...stops.map((stop) => stop.house), place.shop];
        round += way.slice(1).reduce((sum, point, i) => sum + far(way[i]!, point), 0);
      }
    }
    return own ? 1 - round / own : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, slots]);
  return (
    <div className={chosen ? 'split slots' : 'split whole slots'}>
      <section className="list" aria-label="Hours">
        <div className="head">
          <h1 style={{ paddingLeft: 10 }}>Delivery slots</h1>
          {!chosen && alone > 0 && (
            <span className="soft mid-only">
              Doors that lie on one way share a round. That saves {Math.round(alone * 100)} % of the riding.
            </span>
          )}
        </div>
        {days.map((one) => (
          <table key={one} className="table press">
            <thead>
              <tr>
                <th>
                  {one === Math.floor(now / DAY) ? 'Today' : 'Tomorrow'}
                  <span className="mid-only">, {dayName(one * DAY, day)}</span>
                </th>
                <th>Rounds and doors</th>
                <th>Taken</th>
                {!chosen && (
                  <>
                    <th className="mid-only">Riders</th>
                    <th className="mid-only">Pickers</th>
                    <th className="wide-only">Rounds</th>
                  </>
                )}
                {!chosen && <th className="right">Open</th>}
              </tr>
            </thead>
            <tbody>
              {next
                .filter((slot) => Math.floor(slot.from / DAY) === one)
                .map((slot) => (
                  <Hour
                    key={slot.from}
                    slot={slot}
                    now={now}
                    here={slot === chosen}
                    compact={Boolean(chosen)}
                    onOpen={() => go(`/slots/${slot.from}`)}
                  />
                ))}
            </tbody>
          </table>
        ))}
        {!next.length && <Empty icon="clock" title="No hours to book" />}
      </section>
      {chosen && <Rounds key={chosen.from} slot={chosen} />}
    </div>
  );
}
