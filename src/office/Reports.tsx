import { useState } from 'react';
import { Link } from 'wouter';
import { DAY, dateOf, dayName, HOUR, hm, km, percent, round } from '../format';
import { useLive } from '../live';
import type { Report, Sums } from '../types';
import { Columns } from '../ui/charts';
import { Choice, good, Loading, Pic } from '../ui/parts';
import { useAsk } from '../ui/useAsk';

const add = (list: Sums[]) => {
  const sum = { ...list[0]! } as unknown as Record<string, number>;
  for (const one of list.slice(1))
    for (const [key, value] of Object.entries(one)) if (typeof value === 'number') sum[key] = (sum[key] ?? 0) + value;
  const all = sum as unknown as Sums;
  return {
    ...all,
    punctual: all.delivered ? all.on_time / all.delivered : null,
    minutes: all.quick ? all.took / all.quick / 60 : null,
  };
};

const tones = ['#f3eff1', '#ecd3de', '#dfaec5', '#ce82a6', '#b94f83', '#a3195b', '#7f1047'];
type Heat = 'delivered' | 'minutes' | 'late';

function HeatMap({ report }: { report: Report }) {
  const [what, setWhat] = useState<Heat>('delivered');
  const [at, setAt] = useState<[number, number] | null>(null);
  const value = (sum: Sums | undefined) =>
    !sum?.delivered
      ? null
      : what === 'delivered'
        ? sum.delivered
        : what === 'minutes'
          ? sum.minutes
          : 1 - sum.on_time / sum.delivered;
  const hours = Array.from({ length: 17 }, (_, i) => i + 7);
  const most = Math.max(...report.days.flatMap((day) => hours.map((hour) => value(day.hours[hour]) ?? 0)), 1e-9);
  const least = what === 'minutes' ? 8 : 0;
  const tone = (n: number | null) =>
    n === null ? '#fff' : tones[Math.min(6, Math.max(0, Math.floor(((n - least) / Math.max(most - least, 1e-9)) * 6.99)))];
  const write = (n: number | null) =>
    n === null
      ? 'nothing delivered'
      : what === 'delivered'
        ? `${n} orders`
        : what === 'minutes'
          ? `${n.toFixed(1)} min`
          : `${percent(n)} late`;
  const seen = at && report.days[at[0]];
  return (
    <section className="panel" aria-labelledby="heat">
      <header>
        <h2 id="heat">Hour by hour</h2>
        <p>
          {seen && at ? `${dayName(seen.day * DAY, report.first)}, ${hm(at[1] * HOUR)}: ${write(value(seen.hours[at[1]]))}` : ''}
        </p>
        <div className="push">
          <Choice
            label="What the colours show"
            value={what}
            onChange={setWhat}
            of={
              [
                ['delivered', 'Orders'],
                ['minutes', 'Minutes'],
                ['late', 'Late'],
              ] as const
            }
          />
        </div>
      </header>
      <div className="inside">
        <table className="heat" onPointerLeave={() => setAt(null)}>
          <thead>
            <tr>
              <th>
                <span className="sr">Day</span>
              </th>
              {hours.map((hour) => (
                <th key={hour} className="num">
                  {String(hour).padStart(2, '0')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.days.map((day, i) => (
              <tr key={day.day}>
                <th>{dayName(day.day * DAY, report.first)}</th>
                {hours.map((hour) => {
                  const n = value(day.hours[hour]);
                  return (
                    <td key={hour} onPointerEnter={() => setAt([i, hour])}>
                      <i style={{ background: tone(n) }}>
                        <span className="sr">{write(n)}</span>
                      </i>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Reports() {
  const hour = useLive((live) => Math.floor(live.now / HOUR));
  const { data } = useAsk<Report>('/report', { again: hour });
  if (!data) return <Loading />;
  const week = data.days.slice(-8, -1);
  const all = add(week.map((day) => day.sum));
  const daily = week.map((one) => one.sum.punctual ?? 1);
  const saved = all.unsorted ? 1 - all.walked / all.unsorted : 0;
  const left = all.sales - all.cost - all.waste;
  const sold = data.sold.map((units, item) => [item, units] as const).sort((a, b) => b[1] - a[1]);
  const top = sold.slice(0, 8);
  const facts: [string, string, string][] = [
    ['Orders delivered', round(all.delivered), `${round(all.delivered / week.length)} a day`],
    ['On time', percent(all.punctual), `from ${percent(Math.min(...daily))} to ${percent(Math.max(...daily))} a day`],
    ['From order to door', `${all.minutes?.toFixed(1)} min`, 'orders for now, without slots'],
    ['Sales', `AED ${round(all.sales / 100)}`, `AED ${(all.sales / 100 / all.delivered).toFixed(2)} an order`],
  ];
  const day = (at: number) => dateOf(at * DAY, data.first).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  const columns = (parts: (sum: Sums) => number[], tip: (sum: Sums) => string[]) =>
    week.map(({ day: at, sum }) => ({
      key: String(at),
      label: day(at),
      parts: parts(sum),
      tip: (
        <>
          <b>{dayName(at * DAY, data.first)}</b>
          {tip(sum).map((line) => (
            <span key={line} style={{ display: 'block' }}>
              {line}
            </span>
          ))}
        </>
      ),
    }));
  return (
    <div className="scroll reports">
      <div className="head">
        <div>
          <h1>Reports</h1>
          <p>
            Seven full days, {dayName(week[0]!.day * DAY, data.first)} to {dayName(week.at(-1)!.day * DAY, data.first)}
          </p>
        </div>
      </div>
      <section className="facts panel" aria-label="The week">
        {facts.map(([name, figure, more]) => (
          <div key={name}>
            <h2>{name}</h2>
            <strong>{figure}</strong>
            <p>{more}</p>
          </div>
        ))}
      </section>
      <div className="row halves">
        <section className="panel" aria-labelledby="by-day">
          <header>
            <h2 id="by-day">Orders by day</h2>
            <div className="keys">
              <span>
                <i style={{ background: 'var(--slate)' }} /> on time
              </span>
              <span>
                <i style={{ background: 'var(--late)' }} /> late
              </span>
            </div>
          </header>
          <div className="inside">
            <Columns
              label="Orders on time and late on each day"
              colours={['var(--slate)', 'var(--late)']}
              height={220}
              data={columns(
                (sum) => [sum.on_time, sum.delivered - sum.on_time],
                (sum) => [
                  `${sum.on_time} on time`,
                  `${sum.delivered - sum.on_time} late`,
                  `${sum.minutes?.toFixed(1)} min on average`,
                ],
              )}
            />
          </div>
        </section>
        <section className="panel" aria-labelledby="money">
          <header>
            <h2 id="money">Sales by day, AED</h2>
            <div className="keys">
              <span>
                <i style={{ background: '#c9bfc4' }} /> goods
              </span>
              <span>
                <i style={{ background: 'var(--beet)' }} /> margin
              </span>
            </div>
          </header>
          <div className="inside">
            <Columns
              label="Sales of each day, split into the cost of the goods and the margin"
              colours={['#c9bfc4', 'var(--beet)']}
              height={220}
              unit={(n) => (n >= 1000 ? `${n / 1000}k` : String(n))}
              data={columns(
                (sum) => [(sum.cost + sum.waste) / 100, (sum.sales - sum.cost - sum.waste) / 100],
                (sum) => [
                  `Sales ${round(sum.sales / 100)}`,
                  `Goods ${round(sum.cost / 100)}`,
                  `Thrown away ${round(sum.waste / 100)}`,
                ],
              )}
            />
          </div>
        </section>
      </div>
      <div className="row">
        <HeatMap report={data} />
      </div>
      <div className="row three">
        <section className="panel" aria-labelledby="picking">
          <header>
            <h2 id="picking">Picking</h2>
          </header>
          <dl className="pairs num">
            <dt>Walked for one order</dt>
            <dd>{(all.walked / 10 / all.picked).toFixed(0)} m</dd>
            <dt>In the order of the list it would be</dt>
            <dd>{(all.unsorted / 10 / all.picked).toFixed(0)} m</dd>
            <dt>Saved by the shorter round</dt>
            <dd className="good">{percent(saved)}</dd>
            <dt>Time to pick an order</dt>
            <dd>{(all.picking / 60 / all.picked).toFixed(1)} min</dd>
            <dt>Pickers at work</dt>
            <dd>{percent(all.picking / 3600 / all.pickers)}</dd>
          </dl>
        </section>
        <section className="panel" aria-labelledby="riding">
          <header>
            <h2 id="riding">Riding</h2>
          </header>
          <dl className="pairs num">
            <dt>Orders on one trip</dt>
            <dd>{(all.carried / all.trips).toFixed(2)}</dd>
            <dt>Ridden for one order</dt>
            <dd>{km(all.metres / all.carried)}</dd>
            <dt>Trips a day</dt>
            <dd>{round(all.trips / week.length)}</dd>
            <dt>Riders on the road</dt>
            <dd>{percent(all.riding / 3600 / all.riders)}</dd>
            <dt>Ridden in the week</dt>
            <dd>{km(all.metres)}</dd>
          </dl>
        </section>
        <section className="panel" aria-labelledby="stock">
          <header>
            <h2 id="stock">Goods and money</h2>
          </header>
          <dl className="pairs num">
            <dt>Margin after goods and waste</dt>
            <dd>AED {round(left / 100)}</dd>
            <dt>Of the sales</dt>
            <dd>{percent(left / all.sales)}</dd>
            <dt>Thrown away</dt>
            <dd>
              {round(all.wasted)} units, AED {round(all.waste / 100)}
            </dd>
            <dt>Asked for but sold out</dt>
            <dd>{round(all.missed)}</dd>
            <dt>Went away, the wait was too long</dt>
            <dd>{round(all.lost)}</dd>
          </dl>
        </section>
      </div>
      <div className="row">
        <section className="panel" aria-labelledby="sold">
          <header>
            <h2 id="sold">Sold most</h2>
            <Link href="/items" className="link">
              All items
            </Link>
          </header>
          <ol className="top-sold">
            {top.map(([item, units]) => (
              <li key={item}>
                <Link href={`/items/${good(item).id}`}>
                  <Pic item={item} size={84} framed={false} large />
                  <b>{good(item).name}</b>
                  <span className="num">{round(units)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
