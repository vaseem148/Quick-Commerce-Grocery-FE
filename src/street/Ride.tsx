import '../street.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { countdown, dh, hm, km, many } from '../format';
import { place, useClock, useLive } from '../live';
import { along, rest } from '../map/moves';
import { colours, paintRider, paintShop, paintStop, paintWay, type Pen } from '../map/paint';
import { TownMap } from '../map/TownMap';
import type { Point, RiderPage, Time } from '../types';
import { Icon } from '../ui/Icon';
import { act } from '../ui/overlay';
import { Loading } from '../ui/parts';
import { Begin, NoLine, remember, remembered, useNextButton, useShift } from './Begin';
import { speedAsBefore } from './customer';

type Trip = NonNullable<RiderPage['trip']>;

function RideMap({ trip }: { trip: Trip }) {
  const leg = trip.legs.at(-1);
  const paint = useCallback(
    (pen: Pen, now: Time) => {
      const on = leg !== undefined;
      trip.plan
        .slice(trip.given + (on ? 1 : 0))
        .forEach((way, i, all) =>
          paintWay(pen, way, i === all.length - 1 ? colours.faint : '#8b7f86', 2.6, i === all.length - 1 ? [2, 5] : [7, 6]),
        );
      const spot = leg && along(leg.way, (now - leg.leave) / Math.max(1, leg.arrive - leg.leave));
      if (leg && spot) paintWay(pen, rest(leg.way, spot), colours.beet, 5);
      paintShop(pen, 26);
      trip.stops.forEach((stop, i) => {
        if (i >= trip.given)
          paintStop(pen, stop.house, i === trip.given ? colours.beet : colours.slate, String(i + 1), i === trip.given, 12);
      });
      if (spot) paintRider(pen, spot.at, spot.turn, colours.ink, '', true);
    },
    [trip, leg],
  );
  const fit = useMemo((): Point[] => (leg ? leg.way : [place.shop, ...trip.plan.flat()]), [leg, trip.plan]);
  return <TownMap free className="ride-map" paint={paint} fit={fit} room={[44, 54, 44, 44]} label="Map with your way" />;
}

/** Four fields for the code that the customer tells at the door. */
function Code({ busy, onCode, wrong }: { busy: boolean; onCode: (code: number) => void; wrong: number }) {
  const [code, setCode] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setCode('');
    field.current?.focus({ preventScroll: true });
  }, [wrong]);
  return (
    <form
      className="ask-code"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.length === 4) onCode(Number(code));
      }}
    >
      <label>
        The customer’s code, 4 digits
        <span className="digits">
          <input
            ref={field}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          />
          {[0, 1, 2, 3].map((i) => (
            <i key={i} className={i === code.length ? 'num now' : 'num'} aria-hidden>
              {code[i] ?? ''}
            </i>
          ))}
        </span>
      </label>
      <button type="submit" className="btn main big wide" disabled={code.length !== 4 || busy}>
        <Icon name="check" size={22} width={2} />
        Handed over
      </button>
    </form>
  );
}

function OnTrip({ page, trip, lost, onDone }: { page: RiderPage; trip: Trip; lost: boolean; onDone: () => void }) {
  const now = useClock(500);
  const [doing, setDoing] = useState(false);
  const busy = doing || lost;
  // A button works again when the page that belongs to it is there, so that no step is done twice.
  useEffect(() => setDoing(false), [page]);
  const [wrong, setWrong] = useState(0);
  const leg = trip.legs.at(-1);
  const stop = trip.stops[trip.given];
  const there = leg !== undefined && now >= leg.arrive;
  const doIt = async (path: string, body: unknown, said?: string) => {
    setDoing(true);
    const done = await act(`/ride/${page.id}/${path}`, body, said);
    if (done === undefined) setWrong(wrong + 1);
    onDone();
  };
  const skip = leg && !there && (
    <button
      type="button"
      className="btn wide"
      disabled={busy}
      onClick={() => void act('/clock', { to: leg.arrive + 1 }).then(onDone)}
    >
      <Icon name="right" size={17} />
      Skip the ride
    </button>
  );
  const acts = useNextButton(`${trip.legs.length}${there}`);
  return (
    <div className="work ride">
      <p className="sr" role="status">
        {!leg
          ? `${many(trip.stops.length, 'bag')} for you`
          : !stop
            ? 'Back to the store'
            : there
              ? `You are at ${stop.street}, flat ${stop.flat}. Ask for the code.`
              : `Stop ${trip.given + 1} of ${trip.stops.length}: ${stop.street}, flat ${stop.flat}`}
      </p>
      <section className="task" ref={acts}>
        {!leg ? (
          <>
            <div className="task-title">
              <h1>{many(trip.stops.length, 'bag')} for you</h1>
              <p>Take them from the shelf at the window. The last one goes into the box first.</p>
            </div>
            <ol className="stops">
              {trip.stops.map((one, i) => (
                <li key={one.order}>
                  <i className="num">{i + 1}</i>
                  <span>
                    <b>{one.street}</b>
                    <small>
                      flat {one.flat}, {one.customer}
                    </small>
                  </span>
                  <span className="num">
                    <b>{one.order}</b>
                    <small>{many(one.units, 'item')}</small>
                  </span>
                </li>
              ))}
            </ol>
            <div className="task-acts">
              <button type="button" className="btn main big wide" disabled={busy} onClick={() => void doIt('go', {})}>
                <Icon name="arrow" size={20} />
                The bags are in the box, go
              </button>
            </div>
          </>
        ) : stop ? (
          <>
            <div className="task-head">
              <span>
                <b>
                  Stop {trip.given + 1} of {trip.stops.length}
                </b>
                <small className="num">Order {stop.order}</small>
              </span>
              <span className={now > stop.due ? 'late num' : 'num'}>
                <b>{now > stop.due ? `${countdown(now - stop.due)} over` : countdown(stop.due - now)}</b>
                <small>promised {hm(stop.due)}</small>
              </span>
            </div>
            <div className="task-title">
              <h1>{stop.street}</h1>
              <p className="flat">
                Flat <b className="num">{stop.flat}</b>
              </p>
              {stop.note && <p className="note">“{stop.note}”</p>}
            </div>
            <dl className="at-door">
              <div>
                <dt>For</dt>
                <dd>{stop.customer}</dd>
              </div>
              <div>
                <dt>To pay, AED</dt>
                <dd className="num">{dh(stop.total)}</dd>
              </div>
              <div>
                <dt>Items</dt>
                <dd className="num">{stop.units}</dd>
              </div>
            </dl>
            <div className="task-acts">
              {there ? (
                <>
                  <Code
                    busy={busy}
                    wrong={wrong}
                    onCode={(code) => void doIt('give', { code }, `Order ${stop.order} is handed over`)}
                  />
                  <p className="soft">
                    The customer sees the code on their phone. In this practice store you can{' '}
                    <a className="link" href={`/shop/track/${stop.order}`} target="_blank" rel="noreferrer">
                      open their page
                    </a>
                    .
                  </p>
                </>
              ) : (
                <>
                  <p className="arrive">
                    There in <b className="num">{countdown(leg.arrive - now)}</b>, at {hm(leg.arrive)}
                  </p>
                  {skip}
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="task-title">
              <h1>Back to the store</h1>
              <p>{many(trip.stops.length, 'order')} handed over. The next trip waits for you there.</p>
            </div>
            <div className="task-acts">
              <p className="arrive">
                There in <b className="num">{countdown(leg.arrive - now)}</b>, at {hm(leg.arrive)}
              </p>
              {skip}
            </div>
          </>
        )}
      </section>
      <RideMap trip={trip} />
    </div>
  );
}

function Shift({ id, onEnd }: { id: number; onEnd: () => void }) {
  const row = useLive((live) => live.riders[id]);
  const trip = useLive((live) => (row?.trip != null ? live.trips.get(row.trip) : undefined));
  const again = useMemo(() => ({ row, trip }), [row, trip]);
  const { page, lost, load } = useShift<RiderPage>(`/ride/${id}`, again, onEnd);
  const packed = useLive((live) => [...live.orders.values()].filter((order) => order.state === 'packed').length);
  if (!page) return <Loading />;
  return (
    <div className="phone-page">
      <header className="phone-bar">
        <span>
          <b>{page.name}</b>
          <small className="num">
            {many(page.orders, 'order')} on {many(page.trips, 'trip')}, {km(page.metres)}
          </small>
        </span>
        <NoLine lost={lost} />
        <button
          type="button"
          className="btn small"
          onClick={() =>
            void act(`/ride/${id}/leave`, {}, page.trip ? 'Somebody else rides the rest' : 'Until next time').then(() => {
              speedAsBefore();
              onEnd();
            })
          }
        >
          Stop
        </button>
      </header>
      {page.trip && !page.trip.over ? (
        <OnTrip page={page} trip={page.trip} lost={lost} onDone={load} />
      ) : (
        <main className="waits-for">
          <Icon name="arrow" size={40} width={1.1} />
          <h1>The next trip is yours</h1>
          <p>
            {packed
              ? `${many(packed, 'bag')} on the shelf. The trip is being put together.`
              : 'No bag is ready yet. You are asked first when one is.'}
          </p>
          <button type="button" className="btn" onClick={() => void act('/clock', { speed: 60 })}>
            <Icon name="play" size={17} />
            Let the clock run faster
          </button>
        </main>
      )}
    </div>
  );
}

export default function Ride() {
  const [id, setId] = useState(() => remembered('ride'));
  const busy = useLive((live) => id !== null && Boolean(live.riders[id]?.you && live.riders[id].trip !== null));
  const speed = useLive((live) => live.speed);
  useEffect(() => {
    if (busy && speed > 1) void act('/clock', { speed: 1 });
  }, [busy, speed]);
  useEffect(() => {
    document.title = 'Riding · Baqala';
  }, []);
  const end = useCallback(() => {
    remember('ride', null);
    setId(null);
  }, []);
  if (id === null)
    return (
      <Begin face="ride" title="Ride a trip" picture="/goods/crate.webp" onBegin={setId}>
        <p>
          You get the next trip: one to three bags whose doors lie on one way. The phone shows the way, the flat and what is to be
          paid.
        </p>
        <p>The customer sees you coming, and so does the office.</p>
      </Begin>
    );
  return <Shift id={id} onEnd={end} />;
}
