import { useCallback, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { DAY, hm, HOUR, many, percent, round, span } from '../format';
import { current, useClock, useLive } from '../live';
import { around, hit, paintTraffic, type Chosen, type Pen } from '../map/paint';
import { TownMap } from '../map/TownMap';
import type { Look, Report, Time, Worry } from '../types';
import { Bands, Columns, Spark } from '../ui/charts';
import { Icon, type IconName } from '../ui/Icon';
import { Empty, isLate, Loading, Meter, open, Pic, stateName } from '../ui/parts';
import { useAsk } from '../ui/useAsk';
import { TripCard } from './TripCard';

function Facts({ report }: { report?: Report }) {
  const { today, yesterday, promise } = useLive((live) => live.summary);
  const orders = useLive((live) => live.orders);
  const stages = (['waiting', 'picking', 'packed', 'riding'] as const).map(
    (state) => [state, [...orders.values()].filter((one) => one.state === state).length] as const,
  );
  const count = stages.reduce((sum, [, n]) => sum + n, 0);
  const hours = report?.days.at(-1)?.hours ?? [];
  const more = yesterday.sales ? today.sales / yesterday.sales - 1 : 0;
  return (
    <section className="facts panel" aria-label="The store right now">
      <div>
        <h2>An order placed now arrives in</h2>
        <strong>
          {promise ? (
            <>
              {Math.round(promise / 60)} <small>min</small>
            </>
          ) : (
            'closed'
          )}
        </strong>
        <p>{today.minutes ? `${today.minutes.toFixed(1)} min on average today` : 'No order delivered yet'}</p>
        <Spark points={hours.slice(7).map((hour) => hour.minutes)} colour="var(--beet)" />
      </div>
      <div>
        <h2>On time today</h2>
        <strong>{percent(today.punctual)}</strong>
        <p>
          {round(today.on_time)} of {round(today.delivered)} orders, {percent(yesterday.punctual)} yesterday
        </p>
      </div>
      <div>
        <h2>Open orders</h2>
        <strong>{count}</strong>
        <p>
          {stages
            .filter(([, n]) => n)
            .map(([state, n]) => `${n} ${stateName[state].toLowerCase()}`)
            .join(', ') || 'Everything is delivered'}
        </p>
      </div>
      <div>
        <h2>Sales today</h2>
        <strong>
          <small>AED</small> {round(today.sales / 100)}
        </strong>
        <p>
          <span className={more >= 0 ? 'good' : 'warn'}>{`${more >= 0 ? '+' : '−'}${Math.abs(more * 100).toFixed(1)} %`}</span>{' '}
          against yesterday until this hour
        </p>
      </div>
    </section>
  );
}

const signs: Record<Worry['kind'], [IconName, string]> = {
  late: ['clock', 'late'],
  dock: ['dock', 'beet'],
  out: ['box', 'late'],
  low: ['box', 'warn'],
  old: ['label', 'warn'],
};

function Decisions() {
  const worries = useLive((live) => live.summary.worries);
  return (
    <section className="panel decisions" aria-labelledby="decisions">
      <header>
        <h2 id="decisions">Needs a decision</h2>
        {worries.length > 0 && <span className="tag">{worries.length}</span>}
      </header>
      {worries.length ? (
        <ul>
          {worries.map((worry) => (
            <li key={worry.link + worry.kind}>
              <Link href={worry.link}>
                {worry.item === null ? (
                  <span className={`sign ${signs[worry.kind][1]}`}>
                    <Icon name={signs[worry.kind][0]} size={19} />
                  </span>
                ) : (
                  <Pic item={worry.item} size={40} />
                )}
                <span>
                  <b>{worry.text}</b>
                  <small>{worry.more}</small>
                </span>
                <Icon name="right" size={16} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="check" title="Nothing waits for you">
          Late orders, empty shelves, old goods and deliveries at the dock are listed here.
        </Empty>
      )}
    </section>
  );
}

function OnTheRoad() {
  const [chosen, setChosen] = useState<Chosen>({});
  const riders = useLive((live) => live.riders);
  const trips = useLive((live) => live.trips);
  const orders = useLive((live) => live.orders);
  const on = riders.filter((one) => one.on);
  const out = on.filter((one) => one.trip !== null);
  const trip = chosen.trip == null ? undefined : trips.get(chosen.trip);
  const paint = useCallback((pen: Pen, now: Time) => paintTraffic(pen, current(), now, chosen, true), [chosen]);
  const busy = useMemo(() => around({ orders, trips }), [orders, trips]);
  return (
    <section className="panel road" aria-labelledby="road">
      <header>
        <h2 id="road">On the road</h2>
        <p>
          {out.length} of {many(on.length, 'rider')} out
        </p>
        <Link href="/dispatch" className="link">
          Open dispatch
        </Link>
      </header>
      <TownMap
        paint={paint}
        fit={busy}
        room={[24, 60, 34, 60]}
        label={`Map of Karama with ${out.length} riders on the road`}
        onPoint={(at, reach) => setChosen(hit(current(), current().now, at, reach))}
      >
        {trip && !trip.over ? (
          <TripCard trip={trip} onClose={() => setChosen({})} />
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
      </TownMap>
    </section>
  );
}

function Hours({ report }: { report?: Report }) {
  const now = useClock(30_000);
  const today = report?.days.at(-1);
  const before = report?.days.slice(0, -1) ?? [];
  const data = Array.from({ length: 17 }, (_, i) => {
    const hour = i + 7;
    const sum = today?.hours[hour];
    const usual = before.reduce((all, day) => all + (day.hours[hour]?.delivered ?? 0), 0) / Math.max(1, before.length);
    const late = (sum?.delivered ?? 0) - (sum?.on_time ?? 0);
    return {
      key: String(hour),
      label: String(hour).padStart(2, '0'),
      parts: [sum?.on_time ?? 0, late],
      ghost: usual,
      tip: (
        <>
          <b>
            {hm(hour * HOUR)} to {hm(hour * HOUR + HOUR)}
          </b>
          <br />
          {sum ? `${sum.on_time} on time, ${late} late` : 'still to come'}
          <br />
          {Math.round(usual)} on a usual day
        </>
      ),
    };
  });
  return (
    <section className="panel" aria-labelledby="hours">
      <header>
        <h2 id="hours">Delivered today</h2>
        <div className="keys">
          <span>
            <i style={{ background: 'var(--slate)' }} /> on time
          </span>
          <span>
            <i style={{ background: 'var(--late)' }} /> late
          </span>
          <span>
            <i style={{ background: '#f3eff1', outline: '1px dashed #b9b0b5' }} /> usual
          </span>
        </div>
      </header>
      <div className="inside">
        {report ? (
          <Columns
            data={data}
            colours={['var(--slate)', 'var(--late)']}
            height={210}
            label="Orders delivered in each hour of today"
            mark={String(Math.floor((now % DAY) / HOUR))}
          />
        ) : (
          <Loading />
        )}
      </div>
    </section>
  );
}

function Ahead() {
  const [again, setAgain] = useState(0);
  const { data } = useAsk<Look>('/look', { again, every: 120, body: {} });
  const points = data?.same.points ?? [];
  return (
    <section className="panel" aria-labelledby="ahead">
      <header>
        <h2 id="ahead">What customers will wait</h2>
        <button
          type="button"
          className="btn quiet small just"
          aria-label="Work it out again"
          title="Work it out again"
          onClick={() => setAgain(again + 1)}
        >
          <Icon name="again" size={16} />
        </button>
        <Link href="/what-if" className="link">
          Try a change
        </Link>
      </header>
      <div className="inside">
        {data ? (
          <>
            <Bands
              label="Minutes until an order arrives, in the next three hours"
              height={178}
              unit={(n) => String(Math.round(n))}
              x={points.map((point, i) => (i % 6 === 0 ? hm(point.at) : ''))}
              lines={[{ colour: 'var(--beet)', name: 'minutes', points: points.map((point) => point.minutes) }]}
              tip={(i) => (
                <>
                  <b>{hm(points[i]!.at)}</b>
                  <br />
                  {Math.round(points[i]!.minutes[1])} min, between {Math.round(points[i]!.minutes[0])} and{' '}
                  {Math.round(points[i]!.minutes[2])}
                </>
              )}
            />
            <p className="under">
              The next three hours were played {data.runs} times in {data.took} ms. In the middle{' '}
              {Math.round(data.same.sum.placed)} orders come in and {percent(data.same.sum.punctual)} are on time.
            </p>
          </>
        ) : (
          <Loading />
        )}
      </div>
    </section>
  );
}

function News() {
  const news = useLive((live) => live.summary.news);
  const now = useClock(5000);
  return (
    <section className="panel happened" aria-labelledby="news">
      <header>
        <h2 id="news">Just happened</h2>
      </header>
      {news.length ? (
        <ol className="news">
          {news.slice(0, 12).map((one, i) => (
            <li key={`${one.at}${i}`}>
              <time className="num">{hm(one.at)}</time>
              {one.link ? <Link href={one.link}>{one.text}</Link> : <span>{one.text}</span>}
              <small>{now - one.at < 60 ? 'now' : `${span(now - one.at)} ago`}</small>
            </li>
          ))}
        </ol>
      ) : (
        <Empty icon="clock" title="Quiet so far" />
      )}
    </section>
  );
}

function Tonight() {
  const slots = useLive((live) => live.slots);
  const now = useClock(30_000);
  const next = slots.filter((slot) => slot.from + HOUR > now).slice(0, 6);
  return (
    <section className="panel" aria-labelledby="tonight">
      <header>
        <h2 id="tonight">Booked hours</h2>
        <Link href="/slots" className="link">
          All slots
        </Link>
      </header>
      <ul className="tonight">
        {next.map((slot) => {
          const most = slot.rounds * 3;
          return (
            <li key={slot.from}>
              <Link href={`/slots/${slot.from}`}>
                <b className="num">{hm(slot.from)}</b>
                <Meter part={slot.orders / most} label={`${slot.orders} of ${most} places taken`} />
                <small className="num">
                  {!slot.open ? 'closed' : slot.orders >= most ? 'full' : `${slot.orders} of ${most}`}
                </small>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Home() {
  const hour = Math.floor(useClock(5000) / HOUR);
  const { data: report } = useAsk<Report>('/report', { again: hour, every: 20 });
  const pickers = useLive((live) => live.pickers.filter((one) => one.on).length);
  const riders = useLive((live) => live.riders.filter((one) => one.on).length);
  const rain = useLive((live) => live.rain);
  const late = useLive((live) => [...live.orders.values()].filter((one) => open(one) && isLate(one, live.now)).length);
  return (
    <div className="home scroll">
      <div className="head">
        <div>
          <h1>Karama store</h1>
          <p>
            {many(pickers, 'picker')} and {many(riders, 'rider')} on shift, {rain ? 'rain on the streets' : 'dry streets'}
            {late ? <span className="late">, {many(late, 'order')} running late</span> : ', nothing is late'}
          </p>
        </div>
      </div>
      <Facts report={report} />
      <div className="row road-row">
        <OnTheRoad />
        <div className="beside">
          <Decisions />
          <News />
        </div>
      </div>
      <div className="row thirds">
        <Hours report={report} />
        <Ahead />
        <Tonight />
      </div>
    </div>
  );
}
