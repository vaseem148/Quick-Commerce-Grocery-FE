import { useState } from 'react';
import { useLocation } from 'wouter';
import { dateOf, DAY, dayName, dh, hm, lastDay, many, round, span } from '../format';
import { place, useClock, useLive } from '../live';
import type { Buy, Time } from '../types';
import { Icon } from '../ui/Icon';
import { act } from '../ui/overlay';
import { Empty, good, Meter, Pic, Tag } from '../ui/parts';

const stages: Record<Buy['stage'], [string, 'beet' | 'warn' | 'good' | '']> = {
  arrived: ['At the dock', 'beet'],
  stowing: ['Going to the shelves', 'warn'],
  ordered: ['Ordered', ''],
  stored: ['On the shelves', 'good'],
};
const order: Buy['stage'][] = ['arrived', 'stowing', 'ordered', 'stored'];
const WAITS = 25 * 60;

const asDate = (ends: Time, first: number) =>
  dateOf(ends - 1, first)
    .toISOString()
    .slice(0, 10);
const fromDate = (text: string, first: number): Time => (Date.parse(text) / 86_400_000 - first + 1) * DAY;

function Count({ buy }: { buy: Buy }) {
  const now = useClock(1000);
  const day = useLive((live) => live.day);
  const [counted, setCounted] = useState(
    () => new Map(buy.lines.map((line) => [line.item, { came: String(line.came), ends: line.ends }])),
  );
  const change = (item: number, part: Partial<{ came: string; ends: Time }>) =>
    setCounted(new Map(counted).set(item, { ...counted.get(item)!, ...part }));
  const lines = buy.lines.map((line) => ({ ...line, said: counted.get(line.item)! }));
  const wrong = lines.filter((line) => Number(line.said.came) !== line.units);
  const fine = lines.every((line) => line.said.came !== '' && line.said.ends > now);
  const left = (buy.came ?? now) + WAITS - now;
  return (
    <>
      <table className="table">
        <thead>
          <tr>
            <th>Item</th>
            <th className="right mid-only">Ordered</th>
            <th className="right">Counted</th>
            <th>Last day</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const differs = Number(line.said.came) - line.units;
            const name = good(line.item).name;
            return (
              <tr key={line.item}>
                <td>
                  <span className="named">
                    <Pic item={line.item} />
                    <span>
                      <b>{name}</b>
                      <small>{good(line.item).size}</small>
                    </span>
                  </span>
                </td>
                <td className="num right mid-only">{line.units}</td>
                <td className="right">
                  <input
                    className="input num counted"
                    inputMode="numeric"
                    aria-label={`${name}, counted`}
                    value={line.said.came}
                    onChange={(event) => change(line.item, { came: event.target.value.replace(/\D/g, '').slice(0, 4) })}
                  />
                  {differs !== 0 && <small className="late">{differs < 0 ? `${-differs} missing` : `${differs} too many`}</small>}
                </td>
                <td>
                  <input
                    className="input dated"
                    type="date"
                    aria-label={`${name}, last day`}
                    min={dateOf(now, day).toISOString().slice(0, 10)}
                    value={asDate(line.said.ends, day)}
                    onChange={(event) => event.target.value && change(line.item, { ends: fromDate(event.target.value, day) })}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <footer className="foot">
        <p className="soft">
          {wrong.length ? `${many(wrong.length, 'line')} differ from the order. ` : 'Everything is as it was ordered. '}
          {left > 0 && `If nobody counts, the note of the driver is taken in ${span(Math.max(60, left))}.`}
        </p>
        <button
          type="button"
          className="btn main"
          disabled={!fine}
          onClick={() =>
            void act(
              `/buys/${buy.id}/receive`,
              { lines: lines.map((line) => [line.item, Number(line.said.came), line.said.ends]) },
              'Counted. The goods go to their shelves.',
            )
          }
        >
          Take {many(lines.length, 'line')} into the stock
        </button>
      </footer>
    </>
  );
}

function Lines({ buy }: { buy: Buy }) {
  const day = useLive((live) => live.day);
  const now = useClock(20_000);
  const came = buy.stage !== 'ordered';
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Item</th>
          <th className="right">Ordered</th>
          {came && (
            <>
              <th className="right">Came</th>
              <th className="mid-only">Sell by</th>
              <th className="right">On the shelf</th>
            </>
          )}
          {!came && <th className="right">Cost</th>}
        </tr>
      </thead>
      <tbody>
        {buy.lines.map((line) => (
          <tr key={line.item}>
            <td>
              <span className="named">
                <Pic item={line.item} />
                <span>
                  <b>{good(line.item).name}</b>
                  <small>{good(line.item).size}</small>
                </span>
              </span>
            </td>
            <td className="num right">{line.units}</td>
            {came && (
              <>
                <td className={line.came < line.units ? 'num right late' : 'num right'}>{line.came}</td>
                <td className="mid-only">{lastDay(line.ends, now, day)}</td>
                <td className="right">
                  {line.stored ? (
                    <span className="good" style={{ display: 'inline-block' }}>
                      <Icon name="check" size={18} />
                    </span>
                  ) : (
                    <span className="soft">waits</span>
                  )}
                </td>
              </>
            )}
            {!came && <td className="num right">{dh(line.units * good(line.item).cost)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Delivery({ buy }: { buy: Buy }) {
  const [, go] = useLocation();
  const day = useLive((live) => live.day);
  const stored = buy.lines.filter((line) => line.stored).length;
  return (
    <section className="detail" aria-label={`Delivery ${buy.id}`}>
      <header className="detail-head" style={{ paddingBottom: 14 }}>
        <div>
          <h1>{place.suppliers[buy.supplier]!.name}</h1>
          <Tag kind={stages[buy.stage][1]}>{stages[buy.stage][0]}</Tag>
        </div>
        <p className="num">
          Delivery {buy.id}. Ordered {dayName(buy.sent, day)}, {hm(buy.sent)}
          {buy.came === null ? `, comes ${dayName(buy.due, day)} at ${hm(buy.due)}` : `, came at ${hm(buy.came)}`}
        </p>
        <button type="button" className="btn quiet just close" aria-label="Close" onClick={() => go('/receiving')}>
          <Icon name="close" />
        </button>
        {buy.stage === 'stowing' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10 }}>
            <Meter part={stored / buy.lines.length} colour="var(--good)" style={{ maxWidth: 260 }} />
            <span className="soft num">
              {stored} of {buy.lines.length} lines on the shelves
            </span>
          </div>
        )}
      </header>
      {buy.stage === 'arrived' ? <Count key={buy.id} buy={buy} /> : <Lines buy={buy} />}
    </section>
  );
}

export function Receiving({ id }: { id?: string }) {
  const [, go] = useLocation();
  const buys = useLive((live) => live.buys);
  const day = useLive((live) => live.day);
  const now = useClock(5000);
  const chosen = buys.find((buy) => String(buy.id) === id);
  const list = [...buys]
    .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || (a.stage === 'stored' ? b.due - a.due : a.due - b.due))
    .slice(0, 40);
  return (
    <div className={chosen ? 'split' : 'split whole'}>
      <section className="list" aria-label="Deliveries">
        <div className="head">
          <h1 style={{ paddingLeft: 10 }}>Receiving</h1>
        </div>
        {!list.length ? (
          <Empty icon="dock" title="Nothing has been ordered">
            What is ordered on the page Buying comes here.
          </Empty>
        ) : chosen ? (
          <ul className="shorts">
            {list.map((buy) => (
              <li key={buy.id}>
                <button type="button" aria-current={buy === chosen || undefined} onClick={() => go(`/receiving/${buy.id}`)}>
                  <span>
                    <b>{place.suppliers[buy.supplier]!.name}</b>
                  </span>
                  <span>
                    <small>{stages[buy.stage][0]}</small>
                    <small className="num">
                      {dayName(buy.came ?? buy.due, day)}, {hm(buy.came ?? buy.due)}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <table className="table press">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>State</th>
                <th>Comes</th>
                <th className="right mid-only">Lines</th>
                <th className="right wide-only">Units</th>
                <th className="right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {list.map((buy) => (
                <tr key={buy.id} onClick={() => go(`/receiving/${buy.id}`)}>
                  <td>
                    <button type="button" className="link">
                      {place.suppliers[buy.supplier]!.name}
                    </button>
                    <small className="num">{buy.id}</small>
                  </td>
                  <td>
                    <Tag kind={stages[buy.stage][1]}>{stages[buy.stage][0]}</Tag>
                  </td>
                  <td className="num">
                    {dayName(buy.came ?? buy.due, day)}, {hm(buy.came ?? buy.due)}
                    {buy.stage === 'ordered' && <small>in {span(buy.due - now)}</small>}
                  </td>
                  <td className="num right mid-only">{buy.lines.length}</td>
                  <td className="num right wide-only">{round(buy.lines.reduce((sum, line) => sum + line.units, 0))}</td>
                  <td className="num right">{dh(buy.lines.reduce((sum, line) => sum + line.units * good(line.item).cost, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {chosen && <Delivery key={chosen.id} buy={chosen} />}
    </div>
  );
}
