import { Link } from 'wouter';
import { DAY, hm, HOUR, km, many, round } from '../format';
import { useClock, useLive } from '../live';
import type { Picker, Rider } from '../types';
import { act } from '../ui/overlay';
import { Switch, Tag } from '../ui/parts';

const [first, last] = [6, 24];
const part = (hour: number) => `${((hour - first) / (last - first)) * 100}%`;

function Shift({ from, to, on, now }: { from: number; to: number; on: boolean; now: number }) {
  return (
    <span className="shift" role="img" aria-label={to > from ? `Shift from ${from}:00 to ${to}:00` : 'No shift'}>
      {to > from && <i className={on ? 'on' : ''} style={{ left: part(from), right: `calc(100% - ${part(to)})` }} />}
      <u style={{ left: part(now) }} />
    </span>
  );
}

function Doing({ who, picks }: { who: Picker | Rider; picks: boolean }) {
  const trips = useLive((live) => live.trips);
  if (!who.on && !(picks ? (who as Picker).work : (who as Rider).trip)) return <span className="soft">at home</span>;
  if (picks) {
    const { work } = who as Picker;
    return work ? (
      <span>
        picks{' '}
        <Link href={`/orders/${work.order}`} className="link num">
          {work.order}
        </Link>
      </span>
    ) : (
      <span className="soft">waits</span>
    );
  }
  const rider = who as Rider;
  const trip = rider.trip === null ? undefined : trips.get(rider.trip);
  return trip ? <span className="num">on the road, back {hm(trip.back)}</span> : <span className="soft">waits at the store</span>;
}

function People({ list, picks }: { list: (Picker | Rider)[]; picks: boolean }) {
  const now = useClock(5000);
  const hour = (now % DAY) / HOUR;
  const sorted = [...list].sort((a, b) => a.shift[0] - b.shift[0] || a.id - b.id);
  const on = list.filter((one) => one.on).length;
  const most = Math.max(...list.map((one) => one.orders), 1);
  return (
    <section className="panel" aria-label={picks ? 'Pickers' : 'Riders'}>
      <header>
        <h2>{picks ? 'Pickers' : 'Riders'}</h2>
        <p>
          {on} of {list.length} on shift
        </p>
      </header>
      <table className="table team">
        <thead>
          <tr>
            <th>Name</th>
            <th>Now</th>
            <th className="mid-only hours-axis">
              <div>
                {[6, 9, 12, 15, 18, 21, 24].map((h) => (
                  <span key={h} className="num" style={{ left: part(h) }}>
                    {String(h).padStart(2, '0')}
                  </span>
                ))}
              </div>
            </th>
            <th className="right wide-only">Orders today</th>
            <th className="right wide-only">{picks ? 'Units' : 'Per trip'}</th>
            <th className="right wide-only">{picks ? 'Walked' : 'Ridden'}</th>
            <th className="right">On shift</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((one) => (
            <tr key={one.id}>
              <td>
                <b>{one.name}</b> {one.you && <Tag kind="beet">by hand</Tag>}
              </td>
              <td>
                <Doing who={one} picks={picks} />
              </td>
              <td className="mid-only">
                <Shift from={one.shift[0]} to={one.shift[1]} on={one.on} now={hour} />
              </td>
              <td className="num right wide-only">
                <span className="amount">
                  <i style={{ width: `${(one.orders / most) * 100}%` }} />
                  {one.orders}
                </span>
              </td>
              <td className="num right wide-only">
                {picks
                  ? round((one as Picker).units)
                  : (one as Rider).trips
                    ? (one.orders / (one as Rider).trips).toFixed(1)
                    : '–'}
              </td>
              <td className="num right wide-only">{km(one.metres)}</td>
              <td className="right">
                <Switch
                  on={one.on}
                  label={`${one.name} is on shift`}
                  onChange={(on) =>
                    void act(
                      '/duty',
                      { picker: picks, id: one.id, on },
                      on
                        ? `${one.name} begins`
                        : `${one.name} goes home${(picks ? (one as Picker).work : (one as Rider).trip) !== null ? ' after this order' : ''}`,
                    )
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Team() {
  const pickers = useLive((live) => live.pickers);
  const riders = useLive((live) => live.riders);
  return (
    <div className="scroll">
      <div className="head">
        <div>
          <h1>Team</h1>
          <p>
            {many(pickers.length, 'picker')} and {many(riders.length, 'rider')}. Whoever is sent home finishes what they have
            begun; the promise to new customers changes at once.
          </p>
        </div>
      </div>
      <People list={pickers} picks />
      <People list={riders} picks={false} />
    </div>
  );
}
