import { useEffect, useState } from 'react';
import { hm, many, percent } from '../format';
import { useLive } from '../live';
import type { Band, Look, LookSide } from '../types';
import { Bands } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { Choice, Loading, Stepper } from '../ui/parts';
import { useAsk } from '../ui/useAsk';

interface Change {
  pickers: number;
  riders: number;
  rush: number;
  rain: boolean;
}

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
/** The second half of the hours: what a change does needs a while to show. */
const later = (side: LookSide, of: (point: LookSide['points'][number]) => Band) =>
  mean(side.points.slice(side.points.length / 2).map((point) => of(point)[1]));

function Verdict({ look, change }: { look: Look; change: Change }) {
  const [before, after] = [look.same, look.changed];
  if (!after)
    return <p className="verdict">Nothing is changed yet. This is how the next three hours look with the team that is here.</p>;
  const [a, b] = [later(before, (p) => p.minutes), later(after, (p) => p.minutes)];
  const more = b - a;
  const parts = [
    change.riders && `${many(Math.abs(change.riders), 'rider')} ${change.riders > 0 ? 'more' : 'fewer'}`,
    change.pickers && `${many(Math.abs(change.pickers), 'picker')} ${change.pickers > 0 ? 'more' : 'fewer'}`,
  ].filter(Boolean);
  const who = parts.length ? `With ${parts.join(' and ')}` : 'Like this';
  const how =
    Math.abs(more) < 0.7
      ? 'customers wait as long as now'
      : `customers wait ${Math.abs(more).toFixed(0)} min ${more > 0 ? 'longer' : 'less'}`;
  const lost = Math.round(after.sum.lost - before.sum.lost);
  return (
    <p className="verdict">
      {who}, <b className={more > 0.7 ? 'late' : more < -0.7 ? 'good' : ''}>{how}</b>
      {Math.abs(lost) >= 2 && `, and ${many(Math.abs(lost), 'order')} ${lost > 0 ? 'more go' : 'fewer go'} to somebody else`}.
    </p>
  );
}

function Chart({
  look,
  name,
  of,
  unit,
  more,
  limit,
}: {
  look: Look;
  name: string;
  more: string;
  of: (point: LookSide['points'][number]) => Band;
  unit: (n: number) => string;
  limit?: { at: number; text: string };
}) {
  const { points } = look.same;
  return (
    <section className="panel" aria-label={name}>
      <header>
        <h2>{name}</h2>
        <p>{more}</p>
      </header>
      <div className="inside">
        <Bands
          label={name}
          height={196}
          unit={unit}
          limit={limit}
          x={points.map((point, i) => (i % 3 === 0 ? hm(point.at) : ''))}
          lines={[
            { colour: 'var(--slate)', name: 'as it is', points: points.map(of) },
            ...(look.changed ? [{ colour: 'var(--beet)', name: 'changed', points: look.changed.points.map(of) }] : []),
          ]}
          tip={(i) => (
            <>
              <b>{hm(points[i]!.at)}</b>
              <br />
              as it is {unit(of(points[i]!)[1])}
              {look.changed?.points[i] && (
                <>
                  <br />
                  changed {unit(of(look.changed.points[i])[1])}
                </>
              )}
            </>
          )}
        />
      </div>
    </section>
  );
}

export function WhatIf() {
  const rain = useLive((live) => live.rain);
  const rush = useLive((live) => live.rush);
  const riders = useLive((live) => live.riders.filter((one) => one.on).length);
  const pickers = useLive((live) => live.pickers.filter((one) => one.on).length);
  const [change, setChange] = useState<Change>({ pickers: 0, riders: 0, rush, rain });
  const [sent, setSent] = useState(change);
  useEffect(() => {
    const timer = setTimeout(() => setSent(change), 350);
    return () => clearTimeout(timer);
  }, [change]);
  const {
    data: look,
    busy,
    load,
  } = useAsk<Look>('/look', {
    body: {
      pickers: sent.pickers,
      riders: sent.riders,
      rush: sent.rush === rush ? undefined : sent.rush,
      rain: sent.rain === rain ? undefined : sent.rain,
    },
  });
  const set = (part: Partial<Change>) => setChange({ ...change, ...part });
  const touched = change.pickers !== 0 || change.riders !== 0 || change.rush !== rush || change.rain !== rain;
  const rows: [string, (side: LookSide) => string][] = [
    ['Orders that come in', (side) => side.sum.placed.toFixed(0)],
    ['Delivered', (side) => side.sum.delivered.toFixed(0)],
    ['On time', (side) => percent(side.sum.punctual)],
    ['Minutes from order to door', (side) => (side.sum.minutes ?? 0).toFixed(1)],
    ['Orders on one trip', (side) => (side.sum.carried / Math.max(1, side.sum.trips)).toFixed(2)],
    ['Riders on the road', (side) => percent(later(side, (p) => p.riders))],
    ['Pickers at work', (side) => percent(later(side, (p) => p.pickers))],
    ['Went away, the wait was too long', (side) => side.sum.lost.toFixed(1)],
  ];
  return (
    <div className="scroll">
      <div className="head">
        <div>
          <h1>What if</h1>
          <p>Copies of this store run three hours ahead, with customers nobody knows yet. The real store does not notice.</p>
        </div>
      </div>
      <div className="what-if">
        <form className="panel controls" onSubmit={(event) => event.preventDefault()}>
          <div>
            <span>
              <b>Riders</b>
              <small>{riders} on shift now</small>
            </span>
            <Stepper
              label="Riders, more or fewer"
              value={change.riders}
              min={-Math.min(20, riders)}
              max={20}
              onChange={(riders) => set({ riders })}
            />
          </div>
          <div>
            <span>
              <b>Pickers</b>
              <small>{pickers} on shift now</small>
            </span>
            <Stepper
              label="Pickers, more or fewer"
              value={change.pickers}
              min={-Math.min(10, pickers)}
              max={10}
              onChange={(pickers) => set({ pickers })}
            />
          </div>
          <div>
            <span>
              <b>Orders</b>
              <small>against a usual day</small>
            </span>
            <Choice
              label="Orders"
              value={change.rush}
              onChange={(rush) => set({ rush })}
              of={
                [
                  [0.7, '−30 %'],
                  [1, 'usual'],
                  [1.5, '+50 %'],
                  [2, '× 2'],
                ] as const
              }
            />
          </div>
          <div>
            <span>
              <b>Weather</b>
              <small>rain slows riders down</small>
            </span>
            <Choice
              label="Weather"
              value={change.rain ? 1 : 0}
              onChange={(rain) => set({ rain: rain === 1 })}
              of={
                [
                  [0, 'dry'],
                  [1, 'rain'],
                ] as const
              }
            />
          </div>
          <footer>
            <button type="button" className="btn small" onClick={load}>
              <Icon name="again" size={15} /> Play again
            </button>
            <button
              type="button"
              className="btn quiet small"
              disabled={!touched}
              onClick={() => setChange({ pickers: 0, riders: 0, rush, rain })}
            >
              Reset
            </button>
          </footer>
        </form>
        {look ? (
          <div className={busy ? 'results busy' : 'results'} aria-busy={busy}>
            <Verdict look={look} change={sent} />
            <div className="keys" style={{ marginBottom: 12 }}>
              <span>
                <i className="line" style={{ background: 'var(--slate)' }} /> as it is
              </span>
              {look.changed && (
                <span>
                  <i className="line" style={{ background: 'var(--beet)' }} /> with the change
                </span>
              )}
              <span className="soft">
                {look.runs} runs each, worked out in {look.took} ms. The pale field holds eight of ten runs.
              </span>
            </div>
            <Chart
              look={look}
              name="What a customer is promised"
              more="minutes"
              of={(p) => p.minutes}
              unit={(n) => `${Math.round(n)}`}
              limit={{ at: 50, text: 'nobody is promised more than 50 min' }}
            />
            <div className="row halves">
              <Chart
                look={look}
                name="Bags waiting for a rider"
                more=""
                of={(p) => p.packed}
                unit={(n) => `${Math.round(n * 10) / 10}`}
              />
              <Chart
                look={look}
                name="Orders waiting for a picker"
                more=""
                of={(p) => p.waiting}
                unit={(n) => `${Math.round(n * 10) / 10}`}
              />
            </div>
            <section className="panel" style={{ marginTop: 16 }} aria-label="In numbers">
              <table className="table plain numbers-table">
                <thead>
                  <tr>
                    <th>Average of all runs, three hours</th>
                    <th className="right">As it is</th>
                    {look.changed && <th className="right">Changed</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([name, of]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td className="num right">{of(look.same)}</td>
                      {look.changed && <td className="num right">{of(look.changed)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        ) : (
          <Loading />
        )}
      </div>
    </div>
  );
}
