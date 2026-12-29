import { useCallback, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { countdown, dayName, dh, hm, hourSpan, many } from '../format';
import { current, useClock, useLive } from '../live';
import { colours, type Pen, paintRider, paintShop, paintStop, paintWay } from '../map/paint';
import { rest, whereIs } from '../map/moves';
import { TownMap } from '../map/TownMap';
import { place } from '../live';
import type { OrderPage as Page, Other, Point, Time } from '../types';
import { Icon } from '../ui/Icon';
import { act, Dialog } from '../ui/overlay';
import { Empty, good, isLate, Loading, Pic, StateTag } from '../ui/parts';
import { useAsk } from '../ui/useAsk';

/** The way of one order through the store, with the time at every step. */
function Steps({ order, now }: { order: Page; now: Time }) {
  const at = (text: RegExp) => order.log.findLast(([, note]) => text.test(note))?.[0];
  const going = order.state === 'riding' || order.state === 'delivered';
  const steps: [string, Time | undefined, boolean][] = [
    ['Ordered', order.placed, true],
    ['Picking', at(/began to pick/), Boolean(at(/began to pick/))],
    ['Packed', at(/^Packed/) ?? order.ready, Boolean(at(/^Packed/))],
    ['Left', at(/left with it/), going],
    ['At the door', order.delivered ?? order.eta, order.state === 'delivered'],
  ];
  const next = steps.findIndex(([, , over]) => !over);
  return (
    <ol className="steps">
      {steps.map(([name, time, over], i) => (
        <li key={name} className={over ? 'over' : i === next && order.state !== 'cancelled' ? 'now' : ''}>
          <i>{over && <Icon name="check" size={12} width={2.6} />}</i>
          <b>{name}</b>
          <time className="num">
            {time && (over || name === 'At the door' || name === 'Packed') && order.state !== 'cancelled'
              ? `${over ? '' : 'about '}${hm(time)}`
              : over && time
                ? hm(time)
                : ' '}
          </time>
        </li>
      ))}
      <li className={isLate(order, now) ? 'due late' : 'due'}>
        <b>Promised</b>
        <time className="num">{hm(order.due)}</time>
      </li>
    </ol>
  );
}

function Lines({ order }: { order: Page }) {
  const goods = order.total - order.fee;
  return (
    <table className="table lines">
      <thead>
        <tr>
          <th>Item</th>
          <th className="wide-only">Shelf</th>
          <th className="right">Units</th>
          <th className="right wide-only">Price</th>
          <th className="right">Sum</th>
        </tr>
      </thead>
      <tbody>
        {order.lines.map((line) => {
          const item = line.swap ?? line.item;
          const units = line.want - line.short;
          return (
            <tr key={line.item}>
              <td>
                <span className="named">
                  <Pic item={item} />
                  <span>
                    <b>{good(item).name}</b>
                    <small>{line.swap !== null ? `instead of ${good(line.item).name}` : good(item).size}</small>
                  </span>
                </span>
              </td>
              <td className="num wide-only">{line.bin}</td>
              <td className="num right">
                {units}
                {line.short > 0 && <small className="late">{line.short} missing</small>}
                {!line.short && line.got > 0 && line.got < line.want && <small>{line.got} in the bag</small>}
              </td>
              <td className="num right wide-only">{dh(line.price)}</td>
              <td className="num right">{dh(line.price * units)}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={5}>
            <dl className="sums num">
              <dt>Goods</dt>
              <dd>{dh(goods)}</dd>
              <dt>Delivery</dt>
              <dd>{order.fee ? dh(order.fee) : 'free'}</dd>
              <dt>Total, AED</dt>
              <dd>{dh(order.total)}</dd>
            </dl>
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

/** Every rider that could take it, and what it would mean. */
function Why({ order, now, onGive }: { order: Page; now: Time; onGive: (rider: number) => void }) {
  const riders = useLive((live) => live.riders);
  const trip = order.way;
  const others = trip ? (order.why?.others ?? []) : order.choices;
  if (!others.length && !trip) return null;
  const mine: Other | null = trip
    ? { rider: trip.rider, free: trip.leave, done: trip.done.at(-1) ?? trip.back, late: 0, cost: order.why?.cost ?? 0 }
    : null;
  const rows = [...(mine ? [mine] : []), ...others].slice(0, 5);
  const best = mine ?? others[0]!;
  const from = Math.min(now, ...rows.map((one) => one.free), order.ready);
  const last = Math.max(...rows.map((one) => one.done));
  // The promise belongs into the picture, unless it is hours away or the times are those of a trip with other orders.
  const promised = (!trip || trip.orders.length === 1) && order.due - from < 2 * (last - from);
  const until = promised ? Math.max(last, order.due) : last;
  const part = (at: Time) => `${(Math.max(0, at - from) / Math.max(until - from, 1)) * 100}%`;
  return (
    <section className="block" aria-labelledby="why">
      <h2 id="why">{trip ? `Why ${riders[trip.rider]?.name ?? 'this rider'}` : 'Who could take it'}</h2>
      <p className="soft">
        {trip
          ? trip.orders.length > 1
            ? `It goes together with ${many(trip.orders.length - 1, 'other order')} on one trip. The times below are for the whole trip.`
            : 'It goes alone: no other bag fits the way and the promise.'
          : order.state === 'packed'
            ? 'The bag is ready. The best trip is worked out again whenever something changes.'
            : 'If it were ready now. The trip is decided when the bag is packed.'}
      </p>
      <ul className="whys">
        {rows.map((one) => (
          <li key={one.rider} className={one === best ? 'best' : ''}>
            <b>{riders[one.rider]?.name}</b>
            <span className="reach" title={`Free at ${hm(one.free)}, handed over at ${hm(one.done)}`}>
              <i style={{ left: part(Math.max(one.free, order.ready)), right: `calc(100% - ${part(one.done)})` }} />
              {promised && <u style={{ left: part(order.due) }} title={`Promised for ${hm(order.due)}`} />}
            </span>
            <span className="num">{hm(one.done)}</span>
            <small className={one.late > 30 ? 'late num' : 'num'}>
              {one.late > 30
                ? `${countdown(one.late)} late`
                : one === best
                  ? trip
                    ? 'chosen'
                    : 'first choice'
                  : one.free > now
                    ? `free ${hm(one.free)}`
                    : one.done - best.done < 20
                      ? 'just as good'
                      : `+${countdown(one.done - best.done)}`}
            </small>
            {!trip && order.state === 'packed' && one.free <= now ? (
              <button type="button" className="btn small" onClick={() => onGive(one.rider)}>
                Give
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RouteMap({ order }: { order: Page }) {
  const trips = useLive((live) => live.trips);
  const trip = order.way ? (trips.get(order.way.id) ?? order.way) : null;
  const orders = useLive((live) => live.orders);
  const paint = useCallback(
    (pen: Pen, now: Time) => {
      const late = isLate(order, now);
      if (trip) {
        const spot = whereIs(trip, now);
        const mine = trip.orders.indexOf(order.id);
        trip.legs.slice(0, mine + 1).forEach((leg, i) => {
          paintWay(pen, leg.way, '#c9bfc4', 3);
          if (i === spot.leg && !spot.standing) paintWay(pen, rest(leg.way, spot), late ? colours.late : colours.beet, 4);
          else if (i > spot.leg || now < leg.leave) paintWay(pen, leg.way, late ? colours.late : colours.beet, 4);
        });
        trip.orders.forEach((id, i) => {
          const other = orders.get(id);
          if (other && id !== order.id && i < mine) paintStop(pen, other.house, colours.faint, String(i + 1), i < trip.given, 8);
        });
        paintShop(pen, 24);
        paintStop(
          pen,
          order.house,
          late ? colours.late : colours.beet,
          trip.orders.length > 1 ? String(mine + 1) : '',
          order.state === 'delivered',
          12,
        );
        if (order.state === 'riding') paintRider(pen, spot.at, spot.turn, colours.ink, current().riders[trip.rider]?.name, true);
      } else {
        paintShop(pen, 24);
        paintStop(pen, order.house, late ? colours.late : colours.beet, '', order.state === 'delivered', 16);
      }
    },
    [order, trip, orders],
  );
  const fit = useMemo((): Point[] => {
    const mine = trip ? trip.orders.indexOf(order.id) : -1;
    return [place.shop, order.house, ...(trip?.legs.slice(0, mine + 1).flatMap((leg) => leg.way) ?? [])];
  }, [order.house, order.id, trip]);
  return <TownMap className="route" paint={paint} fit={fit} label={`The way from the store to ${order.street}`} />;
}

function Move({ order, onClose }: { order: Page; onClose: () => void }) {
  const slots = useLive((live) => live.slots);
  const now = useClock();
  const day = useLive((live) => live.day);
  const free = slots.filter(
    (slot) => slot.open && slot.from > now + 1800 && slot.from !== order.slot && slot.orders < slot.rounds * 3,
  );
  return (
    <Dialog title="Move it to another hour" onClose={onClose}>
      <p className="soft">
        The customer is asked first, of course. Only hours that still have a place are listed; whether the way fits is checked
        when you choose.
      </p>
      <div className="hours">
        {free.map((slot) => (
          <button
            key={slot.from}
            type="button"
            className="btn"
            onClick={() =>
              void act(`/orders/${order.id}/move`, { from: slot.from }, `Moved to ${hourSpan(slot.from)}`).then(
                (done) => done !== undefined && onClose(),
              )
            }
          >
            <span className="num">{hourSpan(slot.from)}</span>
            <small>{dayName(slot.from, day).split(' ')[0]}</small>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

function Cancel({ order, onClose }: { order: Page; onClose: () => void }) {
  const [why, setWhy] = useState('The customer changed their mind');
  const reasons = ['The customer changed their mind', 'Ordered twice', 'The address is wrong', 'Too much is missing'];
  return (
    <Dialog title={`Cancel order ${order.id}?`} onClose={onClose}>
      <div className="radios">
        {reasons.map((reason) => (
          <label key={reason}>
            <input type="radio" name="why" checked={why === reason} onChange={() => setWhy(reason)} />
            {reason}
          </label>
        ))}
      </div>
      <p className="soft">
        {order.state === 'booked' || order.state === 'waiting'
          ? 'Nothing has been taken from the shelves yet.'
          : 'What is in the bag goes back to its shelves.'}
      </p>
      <div className="dialog-foot">
        <button type="button" className="btn" onClick={onClose}>
          Keep it
        </button>
        <button
          type="button"
          className="btn main"
          onClick={() =>
            void act(`/orders/${order.id}/cancel`, { why }, 'Cancelled').then((done) => done !== undefined && onClose())
          }
        >
          Cancel the order
        </button>
      </div>
    </Dialog>
  );
}

export function OrderPage({ id }: { id: number }) {
  const [, go] = useLocation();
  const row = useLive((live) => live.orders.get(id));
  const trip = useLive((live) => (row?.trip != null ? live.trips.get(row.trip) : undefined));
  const { data: order, trouble } = useAsk<Page>(`/orders/${id}`, {
    again: `${row?.state}${row?.eta}${row?.picker}${row?.first}${row?.due}${trip?.given}`,
    every: row?.state === 'packed' ? 4 : 0,
  });
  const [tab, setTab] = useState<'order' | 'history'>('order');
  const [asked, setAsked] = useState<'move' | 'cancel' | null>(null);
  const now = useClock();
  const day = useLive((live) => live.day);
  if (trouble)
    return (
      <section className="detail">
        <Empty icon="bag" title={trouble}>
          Orders are kept for three days.
        </Empty>
      </section>
    );
  if (!order)
    return (
      <section className="detail">
        <Loading />
      </section>
    );
  const early = order.state === 'booked' || order.state === 'waiting';
  return (
    <section className="detail" aria-label={`Order ${id}`}>
      <header className="detail-head">
        <div>
          <h1>
            <span className="num">{order.id}</span> {order.customer}
          </h1>
          <StateTag order={order} now={now} />
        </div>
        <p>
          {order.street}, flat {order.flat}
          {order.slot !== null && `. Slot ${hourSpan(order.slot)}, ${dayName(order.slot, day)}`}
          {order.note && `. “${order.note}”`}
        </p>
        <button type="button" className="btn quiet just close" aria-label="Close" onClick={() => go('/orders')}>
          <Icon name="close" />
        </button>
        <div className="acts">
          {order.state === 'waiting' && !order.first && (
            <button type="button" className="btn small" onClick={() => void act(`/orders/${id}/first`, {}, 'It is picked next')}>
              <Icon name="flag" size={16} />
              Pick it first
            </button>
          )}
          {early && (
            <button type="button" className="btn small" onClick={() => setAsked('move')}>
              <Icon name="clock" size={16} />
              Move
            </button>
          )}
          <a className="btn small" href={`/shop/track/${id}`} target="_blank" rel="noreferrer">
            <Icon name="phone" size={16} />
            What the customer sees
          </a>
          {['booked', 'waiting', 'picking', 'packed'].includes(order.state) && (
            <button type="button" className="btn small danger" onClick={() => setAsked('cancel')}>
              Cancel
            </button>
          )}
        </div>
        <div className="tabs" role="tablist">
          {(['order', 'history'] as const).map((key) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
              {key === 'order' ? 'Order' : 'History'}
            </button>
          ))}
        </div>
      </header>
      {tab === 'order' ? (
        <div className="detail-body">
          <Steps order={order} now={now} />
          <div className="two">
            <Lines order={order} />
            <div>
              <RouteMap order={order} />
              <Why
                order={order}
                now={now}
                onGive={(rider) => void act(`/orders/${id}/give`, { rider }, `${current().riders[rider]?.name} takes it`)}
              />
            </div>
          </div>
        </div>
      ) : (
        <ol className="history">
          {order.log.map(([at, text], i) => (
            <li key={i}>
              <time className="num">{hm(at)}</time>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      )}
      {asked === 'move' && <Move order={order} onClose={() => setAsked(null)} />}
      {asked === 'cancel' && <Cancel order={order} onClose={() => setAsked(null)} />}
    </section>
  );
}
