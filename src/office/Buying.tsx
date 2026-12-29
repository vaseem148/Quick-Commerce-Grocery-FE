import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { dayName, dh, hm, many, round, span } from '../format';
import { place, useClock, useLive } from '../live';
import type { Advice } from '../types';
import { act } from '../ui/overlay';
import { Choice, good, Loading, Pic } from '../ui/parts';
import { useAsk } from '../ui/useAsk';

function Supplier({ id, advice, all, onDone }: { id: number; advice: Advice[]; all: boolean; onDone: () => void }) {
  const now = useClock(5000);
  const day = useLive((live) => live.day);
  const [changed, setChanged] = useState(new Map<number, number>());
  const units = (one: Advice) => changed.get(one.item) ?? one.units;
  const rows = advice.filter((one) => all || one.units > 0 || changed.has(one.item));
  const wanted = advice.filter((one) => units(one) > 0);
  const cost = wanted.reduce((sum, one) => sum + units(one) * good(one.item).cost, 0);
  const comes = advice[0]!.comes;
  const send = async () => {
    const done = await act(
      '/buys',
      { lines: wanted.map((one) => [one.item, units(one)]) },
      `${many(wanted.length, 'line')} ordered from ${place.suppliers[id]!.name}`,
    );
    if (done === undefined) return;
    setChanged(new Map());
    onDone();
  };
  return (
    <section className="panel supplier" aria-labelledby={`supplier-${id}`}>
      <header>
        <h2 id={`supplier-${id}`}>{place.suppliers[id]!.name}</h2>
        <p>
          comes {dayName(comes, day)} at {hm(comes)}, in {span(comes - now)}
        </p>
        <button type="button" className="btn main push" disabled={!wanted.length} onClick={() => void send()}>
          {wanted.length ? `Order ${many(wanted.length, 'line')}, AED ${round(cost / 100)}` : 'Nothing to order'}
        </button>
      </header>
      {rows.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th className="right mid-only">Will be sold</th>
              <th className="right wide-only">To be safe</th>
              <th className="right mid-only">Free</th>
              <th className="right wide-only">On the way</th>
              <th className="right">Order</th>
              <th className="right mid-only">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((one) => {
              const it = good(one.item);
              const now = units(one);
              return (
                <tr key={one.item}>
                  <td>
                    <span className="named">
                      <Pic item={one.item} />
                      <Link href={`/items/${it.id}`}>
                        <b>{it.name}</b>
                        <small>
                          {it.size}, carton of {it.pack}
                        </small>
                      </Link>
                    </span>
                  </td>
                  <td className="num right mid-only">
                    {round(one.need)}
                    <small>until {hm(one.next)}</small>
                  </td>
                  <td className="num right wide-only">+ {round(one.spare)}</td>
                  <td className="num right mid-only">− {round(one.free)}</td>
                  <td className="num right wide-only">{one.coming ? `− ${round(one.coming)}` : '–'}</td>
                  <td className="right">
                    <input
                      className="input num counted"
                      inputMode="numeric"
                      aria-label={`${it.name}, units to order`}
                      value={now}
                      onChange={(event) =>
                        setChanged(new Map(changed).set(one.item, Math.min(9999, Number(event.target.value.replace(/\D/g, '')))))
                      }
                      onBlur={() =>
                        now % it.pack && setChanged(new Map(changed).set(one.item, Math.ceil(now / it.pack) * it.pack))
                      }
                    />
                    {now !== one.units && <small>{one.units} advised</small>}
                  </td>
                  <td className="num right mid-only">{now ? dh(now * it.cost) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="soft" style={{ padding: '0 16px 16px' }}>
          Everything lasts until the delivery after the next one.
        </p>
      )}
    </section>
  );
}

export function Buying() {
  const [which, setWhich] = useState<'needed' | 'all'>('needed');
  const buys = useLive((live) => live.buys.length);
  const { data, load } = useAsk<Advice[]>('/advice', { again: buys, every: 60 });
  const groups = useMemo(() => {
    const all = place.suppliers.map((_, id) => ({ id, advice: (data ?? []).filter((one) => one.supplier === id) }));
    return all.filter(({ advice }) => advice.length).sort((a, b) => a.advice[0]!.comes - b.advice[0]!.comes);
  }, [data]);
  return (
    <div className="scroll">
      <div className="head">
        <div>
          <h1>Buying</h1>
          <p>
            What will be sold until the delivery after the next one, what is there, and what is missing. At 21:00 the store orders
            by itself whatever nobody has ordered.
          </p>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <Choice
            label="Which items"
            value={which}
            onChange={setWhich}
            of={
              [
                ['needed', 'Needed'],
                ['all', 'All items'],
              ] as const
            }
          />
        </div>
      </div>
      {data ? (
        groups.map(({ id, advice }) => <Supplier key={id} id={id} advice={advice} all={which === 'all'} onDone={load} />)
      ) : (
        <Loading />
      )}
    </div>
  );
}
