import { useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { countdown, hm, many, span } from '../format';
import { current, place, useClock, useLive } from '../live';
import { around, hit, mood, paintTraffic, type Chosen, type Pen } from '../map/paint';
import { TownMap } from '../map/TownMap';
import type { Order, OrderPage, Point, Rider, Time, Trip } from '../types';
import { useWidth } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { act } from '../ui/overlay';
import { Empty, isLate, Pics, Tag } from '../ui/parts';
import { useAsk } from '../ui/useAsk';
import { TripCard } from './TripCard';

/** A bag on the shelf. Whoever is chosen here takes it alone, right now. */
function Bag({ order, now, here, onOpen }: { order: Order; now: Time; here: boolean; onOpen: () => void }) {
  const { data } = useAsk<OrderPage>(here ? `/orders/${order.id}` : null, { every: 3 });
  const riders = useLive((live) => live.riders);
  const free = data?.choices.filter((one) => one.free <= now + 5) ?? [];
  const left = order.due - now;
  return (
    <li className={here ? 'here' : ''}>
      <button type="button" className="bag" aria-expanded={here} onClick={onOpen}>
        <span>
          <b>{order.customer}</b>
          <small>{order.street}</small>
        </span>
        <span className="num">
          <b className={isLate(order, now) ? 'late' : left < 300 ? 'warn' : ''}>
            {left < 0 ? `${countdown(-left)} over` : countdown(left)}
          </b>
          <small>due {hm(order.due)}</small>
        </span>
      </button>
      {here && (
        <div className="giving">
          <div>
            <Pics items={order.items} most={6} size={28} />
            <Link href={`/orders/${order.id}`} className="link">
              Order {order.id}
            </Link>
          </div>
          {!data ? null : free.length ? (
            <ul>
              {free.slice(0, 4).map((one) => (
                <li key={one.rider}>
                  <b>{riders[one.rider]?.name}</b>
                  <span className="num">there at {hm(one.done)}</span>
                  {one.late > 30 && <span className="late num">{countdown(one.late)} late</span>}
                  <button
                    type="button"
                    className="btn small"
                    onClick={() =>
                      void act(`/orders/${order.id}/give`, { rider: one.rider }, `${riders[one.rider]?.name} takes it`)
                    }
                  >
                    Give
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="soft">
              Nobody waits at the store.{' '}
              {data.choices[0] ? `${riders[data.choices[0].rider]?.name} is back at ${hm(data.choices[0].free)}.` : ''}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const BEFORE = 12 * 60;
const AFTER = 38 * 60;
const line = 34;

/** The board: every rider is a row, every trip a bar from the store and back to it. */
function Board({ chosen, onChoose }: { chosen: Chosen; onChoose: (one: Chosen) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(900);
  const now = useClock(500);
  const all = useLive((live) => live.riders);
  const trips = useLive((live) => live.trips);
  const orders = useLive((live) => live.orders);
  const past = useRef(new Map<number, Trip>());
  // Trips that are over leave the store of this page, but the board still shows where they were.
  for (const trip of trips.values()) past.current.set(trip.id, trip);
  for (const [id, trip] of past.current) if (trip.back < now - BEFORE - 600 && !trips.has(id)) past.current.delete(id);
  const riders = all.filter((one) => one.on || one.trip !== null).sort((a, b) => a.shift[1] - b.shift[1] || a.id - b.id);
  const names = 92;
  const from = now - BEFORE;
  const x = (at: Time) => names + ((at - from) / (BEFORE + AFTER)) * (width - names);
  const quarter = 5 * 60;
  const marks = Array.from(
    { length: Math.ceil((BEFORE + AFTER) / quarter) + 1 },
    (_, i) => (Math.ceil(from / quarter) + i) * quarter,
  ).filter((at) => at < now + AFTER);
  const rows = (rider: Rider) => [...past.current.values()].filter((trip) => trip.rider === rider.id && trip.back > from);
  return (
    <section className="board" aria-label="Riders and their trips" ref={box}>
      <div style={{ height: 26, position: 'relative' }} className="board-hours">
        {marks.map(
          (at) =>
            at % 600 === 0 &&
            x(at) > names + 16 && (
              <span key={at} className="num" style={{ left: x(at) }}>
                {hm(at)}
              </span>
            ),
        )}
      </div>
      <div className="board-rows" tabIndex={0} role="group" aria-label="All riders">
        <svg
          width={width}
          height={riders.length * line}
          role="img"
          aria-label={`${riders.filter((one) => one.trip !== null).length} of ${riders.length} riders are on a trip`}
        >
          {marks.map(
            (at) =>
              x(at) > names && (
                <line key={at} x1={x(at)} x2={x(at)} y1={0} y2={riders.length * line} stroke={at % 600 ? '#f3eff1' : '#e9e5e7'} />
              ),
          )}
          {riders.map((rider, row) => (
            <g key={rider.id} transform={`translate(0 ${row * line})`}>
              <line x1={0} x2={width} y1={line - 0.5} y2={line - 0.5} stroke="#f0ecee" />
              <text x={16} y={line / 2 + 4.5} className={rider.trip === null ? 'waits' : ''}>
                {rider.name}
              </text>
              {rows(rider).map((trip) => {
                const live = trips.get(trip.id);
                const over = !live || live.over;
                const mine = trip.id === chosen.trip;
                const colour = mine ? 'var(--beet)' : over ? '#d5cfd2' : mood(trip, orders, now);
                const [a, b] = [Math.max(names, x(trip.leave)), x(trip.back)];
                if (b <= names + 1) return null;
                return (
                  <g
                    key={trip.id}
                    className="trip"
                    onClick={() => !over && onChoose(mine ? {} : { trip: trip.id })}
                    opacity={chosen.trip != null && !mine ? 0.4 : 1}
                  >
                    <rect
                      x={a}
                      y={8}
                      width={Math.max(4, b - a)}
                      height={line - 17}
                      rx={5}
                      fill={colour}
                      opacity={over ? 1 : 0.18}
                    />
                    {!over && now > trip.leave && (
                      <rect
                        x={a}
                        y={8}
                        width={Math.max(3, Math.min(b, x(now)) - a)}
                        height={line - 17}
                        rx={5}
                        fill={colour}
                        opacity={0.34}
                      />
                    )}
                    {trip.orders.map((id, i) => {
                      const at = x(trip.done[i]!);
                      const order = orders.get(id);
                      const late = order && trip.done[i]! > order.due + 30;
                      if (at < names + 4) return null;
                      return (
                        <g key={id}>
                          <rect
                            x={at - 3}
                            y={5}
                            width={6}
                            height={line - 11}
                            rx={3}
                            fill={over ? '#a89ea4' : late ? 'var(--late)' : colour}
                            stroke="#fff"
                            strokeWidth={1.5}
                          />
                          {!over && order && x(order.due) < width && mine && (
                            <path
                              d={`M${x(order.due)} 3v${line - 7}`}
                              stroke="var(--late)"
                              strokeWidth={1.5}
                              strokeDasharray="2 2"
                            />
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </g>
          ))}
          <line x1={x(now)} x2={x(now)} y1={0} y2={riders.length * line} stroke="var(--beet)" strokeWidth={1.5} />
        </svg>
      </div>
      <b className="now num" style={{ left: x(now) }}>
        {hm(now)}
      </b>
    </section>
  );
}

export function Dispatch() {
  const [chosen, setChosen] = useState<Chosen>({});
  const now = useClock();
  const orders = useLive((live) => live.orders);
  const trips = useLive((live) => live.trips);
  const riders = useLive((live) => live.riders);
  const packed = [...orders.values()].filter((one) => one.state === 'packed').sort((a, b) => a.due - b.due);
  const soon = [...orders.values()].filter((one) => one.state === 'picking').sort((a, b) => a.ready - b.ready);
  const out = [...trips.values()].filter((trip) => !trip.over).sort((a, b) => a.back - b.back);
  const waits = riders.filter((one) => one.on && one.trip === null);
  const trip = chosen.trip == null ? undefined : trips.get(chosen.trip);
  const paint = useCallback((pen: Pen, at: Time) => paintTraffic(pen, current(), at, chosen, true), [chosen]);
  const wide = useMemo(() => around({ orders, trips }, 3000), [orders, trips]);
  const near = useMemo(
    (): Point[] | null => (trip && !trip.over ? [place.shop, ...trip.legs.flatMap((leg) => leg.way)] : null),
    [trip],
  );
  return (
    <div className="dispatch">
      <aside aria-label="Bags and trips">
        <div className="head">
          <h1>Dispatch</h1>
        </div>
        <section>
          <h2>
            Bags on the shelf <Tag>{packed.length}</Tag>
          </h2>
          {packed.length ? (
            <ul>
              {packed.map((order) => (
                <Bag
                  key={order.id}
                  order={order}
                  now={now}
                  here={chosen.order === order.id && chosen.trip == null}
                  onOpen={() => setChosen(chosen.order === order.id ? {} : { order: order.id })}
                />
              ))}
            </ul>
          ) : (
            <p className="soft none">
              None. {soon[0] ? `The next one is packed in about ${span(Math.max(60, soon[0].ready - now))}.` : ''}
            </p>
          )}
        </section>
        <section>
          <h2>
            On the road <Tag>{out.length}</Tag>
          </h2>
          <ul>
            {out.map((one) => {
              const next = orders.get(one.orders[one.given] ?? -1);
              const late = mood(one, orders, now);
              return (
                <li key={one.id} className={one.id === chosen.trip ? 'here' : ''}>
                  <button type="button" className="bag" onClick={() => setChosen(one.id === chosen.trip ? {} : { trip: one.id })}>
                    <span>
                      <b>{riders[one.rider]?.name}</b>
                      <small>{next ? `to ${next.street}` : 'on the way back'}</small>
                    </span>
                    <span className="num">
                      <b style={{ color: late === '#4a4550' ? undefined : late }}>
                        {hm(next ? (one.done[one.given] ?? one.back) : one.back)}
                      </b>
                      <small>
                        {one.given} of {one.orders.length} done
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h2>
            Waiting at the store <Tag>{waits.length}</Tag>
          </h2>
          {waits.length ? (
            <p className="waits">{waits.map((one) => one.name).join(', ')}</p>
          ) : (
            <p className="soft none">Every rider is out.</p>
          )}
        </section>
        {!packed.length && !out.length && <Empty icon="arrow" title="Quiet on the streets" />}
      </aside>
      <TownMap
        free
        paint={paint}
        fit={near ?? wide}
        room={[40, 60, near ? 190 : 40, 40]}
        label={`Map with ${many(out.length, 'trip')}`}
        onPoint={(at, reach) => setChosen(hit(current(), current().now, at, reach))}
      >
        {trip && !trip.over ? (
          <TripCard trip={trip} chosen={chosen.order ?? undefined} onClose={() => setChosen({})} />
        ) : (
          <div className="keys on-map">
            <span>
              <i className="line" style={{ background: 'var(--slate)' }} /> on time
            </span>
            <span>
              <i className="line" style={{ background: 'var(--warn)' }} /> tight
            </span>
            <span>
              <i className="line" style={{ background: 'var(--late)' }} /> late
            </span>
          </div>
        )}
        {chosen.trip != null || chosen.order != null ? (
          <button type="button" className="btn small whole-town" onClick={() => setChosen({})}>
            <Icon name="back" size={15} />
            Whole town
          </button>
        ) : null}
      </TownMap>
      <Board chosen={chosen} onChoose={setChosen} />
    </div>
  );
}
