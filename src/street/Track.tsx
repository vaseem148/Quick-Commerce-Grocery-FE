import { useCallback, useMemo, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { dh, hm, HOUR, many } from '../format';
import { place, useClock, useLive } from '../live';
import { rest, whereIs } from '../map/moves';
import { colours, paintRider, paintShop, paintStop, paintWay, type Pen } from '../map/paint';
import { TownMap } from '../map/TownMap';
import type { Point, Time, TrackPage } from '../types';
import { Icon, Mark } from '../ui/Icon';
import { act } from '../ui/overlay';
import { Empty, good, Loading, Pic } from '../ui/parts';
import { useAsk } from '../ui/useAsk';
import { NoLine } from './Begin';
import { put, useKept } from './customer';
import { Sheet } from './Sheet';

/** The rider on the way to this door. Other doors are stops without a name. */
function Way({ order }: { order: TrackPage }) {
  const live = useLive((one) => (order.way ? one.trips.get(order.way.id) : undefined));
  const trip = live ?? order.way;
  const paint = useCallback(
    (pen: Pen, now: Time) => {
      if (trip && order.state === 'riding') {
        const mine = trip.orders.indexOf(order.id);
        const spot = whereIs(trip, now);
        trip.legs.slice(0, mine + 1).forEach((leg, i) => {
          if (i < spot.leg) return;
          const over = i === spot.leg && spot.standing && now >= leg.arrive;
          if (!over) paintWay(pen, i === spot.leg && !spot.standing ? rest(leg.way, spot) : leg.way, colours.beet, 4.5);
        });
        trip.legs.slice(trip.given, mine).forEach((leg) => paintStop(pen, leg.way.at(-1)!, colours.faint, '', false, 14));
        paintShop(pen, 24);
        paintStop(pen, order.house, colours.beet, '', true, 20);
        paintRider(pen, spot.at, spot.turn, colours.ink, order.rider ?? '', true);
      } else {
        paintShop(pen, 26);
        paintStop(pen, order.house, order.state === 'delivered' ? colours.good : colours.beet, '', true, 20);
      }
    },
    [order, trip],
  );
  const fit = useMemo((): Point[] => {
    const mine = trip ? trip.orders.indexOf(order.id) : -1;
    return [place.shop, order.house, ...(trip?.legs.slice(0, mine + 1).flatMap((leg) => leg.way) ?? [])];
  }, [order.house, order.id, trip]);
  return (
    <TownMap
      className="track-map"
      paint={paint}
      fit={fit}
      room={[44, 44, 44, 44]}
      label={`Map with the way from the store to ${order.street}`}
    />
  );
}

function Stages({ order, now }: { order: TrackPage; now: Time }) {
  const at = (text: RegExp) => order.log.findLast(([, note]) => text.test(note))?.[0];
  const picking = at(/began to pick/);
  const packed = at(/^Packed/);
  const left = at(/left with it/);
  const who = order.picker ?? 'Somebody';
  const rider = order.rider ?? 'The rider';
  const before = order.before === 0 ? 'You are next' : `${many(order.before, 'stop')} before you`;
  const list: { name: string; more: string; time?: Time; state: 'over' | 'now' | '' }[] = [
    {
      name: order.state === 'booked' ? 'Your hour is kept' : 'We have your order',
      more:
        order.state === 'booked'
          ? `Picking begins about ${hm(order.opens - 1200)}`
          : order.state === 'waiting'
            ? 'It is one of the next to be picked'
            : '',
      time: order.placed,
      state: order.state === 'booked' || order.state === 'waiting' ? 'now' : 'over',
    },
    {
      name: picking && !packed ? `${who} is picking your order` : 'Picked from the shelves',
      more: '',
      time: packed ?? picking,
      state: packed ? 'over' : picking ? 'now' : '',
    },
    {
      name: left ? `${rider} is on the way` : 'Packed, waits for the rider',
      more: order.state === 'riding' ? before : '',
      time: left,
      state: order.state === 'delivered' ? 'over' : packed ? 'now' : '',
    },
    { name: 'At your door', more: '', time: order.delivered ?? undefined, state: order.state === 'delivered' ? 'over' : '' },
  ];
  return (
    <ol className="stages" aria-label="How far your order is">
      {list.map(({ name, more, time, state }) => (
        <li key={name} className={state} aria-current={state === 'now' ? 'step' : undefined}>
          <i>{state === 'over' && <Icon name="check" size={14} width={2.6} />}</i>
          <span>
            <b>{name}</b>
            {more && <small>{more}</small>}
          </span>
          {time !== undefined && time <= now && <time className="num">{hm(time)}</time>}
        </li>
      ))}
    </ol>
  );
}

export function Track({ id }: { id: number }) {
  const row = useLive((live) => live.orders.get(id));
  const trip = useLive((live) => (row?.trip != null ? live.trips.get(row.trip) : undefined));
  const { data, trouble } = useAsk<TrackPage>(`/shop/track/${id}`, {
    again: `${row?.state}${row?.eta}${row?.picker}${trip?.given}`,
    every: 10,
  });
  const order = useKept(data);
  const [sure, setSure] = useState(false);
  const [, go] = useLocation();
  const now = useClock();
  const head = (
    <header className="track-bar">
      <Link href="/shop" className="shop-brand">
        <Mark size={30} />
        <b>Baqala</b>
      </Link>
      <NoLine />
      <Link href="/shop" className="link">
        Back to the shelves
      </Link>
    </header>
  );
  if (!order && trouble)
    return (
      <div className="tracking">
        {head}
        <Empty icon="bag" title={trouble}>
          {trouble.startsWith('There is no such') ? 'Look at the number once more.' : 'The page tries again by itself.'}
        </Empty>
      </div>
    );
  if (!order) return <Loading />;
  const eta = Math.max(order.eta, now);
  const left = Math.max(1, Math.round((eta - now) / 60));
  const late = eta > order.due + 30;
  const over = order.state === 'delivered';
  const gone = order.state === 'cancelled';
  const booked = order.state === 'booked';
  const early = order.state === 'booked' || order.state === 'waiting';
  return (
    <div className="tracking">
      {head}
      <main>
        <p className="sr" role="status">
          {gone
            ? 'The order is cancelled.'
            : over
              ? 'Handed over.'
              : order.state === 'riding'
                ? `On the way to you, at your door about ${hm(eta)}.`
                : ''}
        </p>
        <section className="arrival">
          {gone ? (
            <>
              <h1>Cancelled</h1>
              <p>Nothing is paid and nobody comes.</p>
            </>
          ) : over ? (
            <>
              <p>Handed over at</p>
              <h1 className="num">{hm(order.delivered!)}</h1>
              <p className={order.delivered! > order.due ? 'late' : 'good'}>
                {order.delivered! > order.due
                  ? `${many(Math.ceil((order.delivered! - order.due) / 60), 'minute')} later than promised. We are sorry.`
                  : `${many(Math.max(1, Math.round((order.delivered! - order.placed) / 60)), 'minute')} after you ordered`}
              </p>
            </>
          ) : (
            <>
              <p>{booked ? 'Between' : 'At your door about'}</p>
              <h1 className="num">{order.slot !== null && booked ? `${hm(order.slot)} – ${hm(order.slot + HOUR)}` : hm(eta)}</h1>
              <p className={late ? 'late' : ''}>
                {booked ? (
                  `${order.street}, flat ${order.flat}`
                ) : late ? (
                  `Later than promised: we said ${hm(order.due)}. We are sorry.`
                ) : (
                  <>
                    In {many(left, 'minute')}, promised for {hm(order.due)}
                  </>
                )}
              </p>
            </>
          )}
        </section>
        <Way order={order} />
        {!gone && <Stages order={order} now={now} />}
        {!over && !gone && (
          <section className="door-code" aria-label={`The code for the rider is ${String(order.code).split('').join(' ')}`}>
            <span>
              <b>Your code</b>
              <small>Tell it to the rider at the door</small>
            </span>
            <strong className="num" aria-hidden>
              {String(order.code)
                .split('')
                .map((digit, i) => (
                  <i key={i}>{digit}</i>
                ))}
            </strong>
          </section>
        )}
        <section className="in-the-bag" aria-labelledby="bag">
          <h2 id="bag">{over ? 'What you received' : gone ? 'What was ordered' : 'In the bag'}</h2>
          <ul>
            {order.lines.map((line) => {
              const item = line.swap ?? line.item;
              const units = line.want - line.short;
              return (
                <li key={line.item} className={units ? '' : 'none'}>
                  <Pic item={item} size={44} />
                  <span>
                    <b>{good(item).name}</b>
                    <small className={line.short || line.swap !== null ? 'warn' : ''}>
                      {line.swap !== null
                        ? `instead of ${good(line.item).name.toLowerCase()}`
                        : line.short
                          ? units
                            ? `${line.short} of ${line.want} were not there, not charged`
                            : 'was not there, not charged'
                          : good(item).size}
                    </small>
                  </span>
                  <span className="num">{units} ×</span>
                  <b className="num">{dh(line.price * units)}</b>
                </li>
              );
            })}
          </ul>
          {!gone && (
            <dl className="bill num">
              <dt>Delivery</dt>
              <dd>{order.fee ? dh(order.fee) : 'free'}</dd>
              <dt>{over ? 'Paid at the door' : 'To pay at the door'}, AED</dt>
              <dd>{dh(order.total)}</dd>
            </dl>
          )}
          <div className="after-bag">
            {early && (
              <button type="button" className="btn danger" onClick={() => setSure(true)}>
                Cancel the order
              </button>
            )}
            {(over || gone) && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  order.lines.forEach((line) => put(line.item, line.want));
                  go('/shop');
                }}
              >
                <Icon name="basket" size={18} />
                Put these into the basket again
              </button>
            )}
            <span className="soft">Order {order.id}</span>
          </div>
        </section>
      </main>
      {sure && (
        <Sheet title="Cancel the order?" onClose={() => setSure(false)}>
          <div className="sheet-body">
            <p>Nobody has begun with it yet, so it costs nothing.</p>
            <div className="dialog-foot">
              <button type="button" className="btn" onClick={() => setSure(false)}>
                Keep it
              </button>
              <button
                type="button"
                className="btn main"
                onClick={() =>
                  void act(`/orders/${id}/cancel`, { why: 'The customer cancelled in the shop' }, 'Cancelled').then(() =>
                    setSure(false),
                  )
                }
              >
                Cancel it
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
