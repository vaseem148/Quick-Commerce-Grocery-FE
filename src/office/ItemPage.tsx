import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { DAY, dayName, dh, hm, HOUR, lastDay, many, round, span } from '../format';
import { place, useClock, useLive } from '../live';
import type { Item, ItemPage as Page, Time } from '../types';
import { Bands } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { act, Dialog } from '../ui/overlay';
import { Empty, good, Loading, Pic, Tag, ZoneTag } from '../ui/parts';
import { useAsk } from '../ui/useAsk';

/** What will be on the shelf in the next 30 hours: it falls with every expected hour and jumps when the lorry comes. */
export function shelfAhead(free: number, expected: [Time, number][], now: Time, comes: Time, coming: number) {
  let left = free;
  const then = Math.max(comes, now);
  return expected.map(([from, units], i): [Time, number] => {
    const at: [Time, number] = [i ? from : now, Math.max(0, left)];
    const part = i ? 1 : Math.max(0, (from + HOUR - now) / HOUR);
    left = Math.max(0, left - units * part);
    if (coming && then >= from && then < from + HOUR) left += coming;
    return at;
  });
}

function Ahead({ page, item }: { page: Page; item: Item }) {
  const now = useClock(20_000);
  const line = shelfAhead(item.free, page.expected, now, item.comes, item.coming);
  const gone = line.findIndex(([, left]) => left <= 0);
  const docked = item.coming > 0 && item.comes <= now;
  const comes = docked ? 0 : page.expected.findIndex(([from]) => item.comes >= from && item.comes < from + HOUR);
  const text = docked
    ? `${item.coming} more stand at the dock. They can be sold as soon as they are on the shelf.`
    : gone >= 0 && (comes < 0 || gone <= comes)
      ? `At this rate the shelf is empty at about ${hm(line[gone]![0])}. The next delivery comes at ${hm(item.comes)}${item.coming ? ` with ${item.coming}` : ', but nothing is ordered'}.`
      : item.coming
        ? `It lasts until ${item.coming} more arrive at ${hm(item.comes)}.`
        : 'It lasts longer than the next 30 hours.';
  return (
    <section>
      <h2>On the shelf, hour by hour</h2>
      <p className="soft">{text}</p>
      {!item.coming && page.advice.units > 0 && (
        <button
          type="button"
          className="btn small"
          style={{ marginTop: 8 }}
          onClick={() => void act('/buys', { lines: [[item.id, page.advice.units]] }, `${page.advice.units} ordered`)}
        >
          Order {page.advice.units} from {place.suppliers[page.advice.supplier]!.name}
        </button>
      )}
      <Bands
        height={176}
        label="Units on the shelf in the next 30 hours"
        x={line.map(([at], i) => (i % 5 === 0 ? hm(i ? at : now) : ''))}
        unit={(n) => String(Math.round(n))}
        lines={[
          {
            colour: gone >= 0 && (comes < 0 || gone <= comes) ? 'var(--late)' : 'var(--slate)',
            name: 'units',
            points: line.map(([, left]) => [0, left, left]),
          },
        ]}
        tip={(i) => (
          <>
            <b>{hm(line[i]![0])}</b>
            <br />
            {Math.round(line[i]![1])} left
            <br />
            {page.expected[i]![1].toFixed(1)} sold in this hour
          </>
        )}
      />
    </section>
  );
}

function Shelves({ page, item, onDone }: { page: Page; item: Item; onDone: () => void }) {
  const [open, setOpen] = useState<{ way: 'count' | 'waste'; row: Page['shelves'][number] } | null>(null);
  const [units, setUnits] = useState('');
  const now = useClock(20_000);
  const day = useLive((live) => live.day);
  const id = good(item.id).id;
  const say = Number(units);
  const fine =
    units !== '' && Number.isInteger(say) && say >= 0 && (open?.way === 'count' || (say > 0 && say <= (open?.row.units ?? 0)));
  const send = async () => {
    if (!open || !fine) return;
    const { bin, batch } = open.row;
    const done = await act(
      `/items/${id}/${open.way}`,
      { bin, batch, units: say },
      open.way === 'count' ? 'Counted' : `${say} thrown away`,
    );
    if (done === undefined) return;
    setOpen(null);
    onDone();
  };
  const ask = (way: 'count' | 'waste', row: Page['shelves'][number]) => {
    setOpen({ way, row });
    setUnits(way === 'count' ? String(row.units) : '');
  };
  return (
    <section>
      <h2>Batches</h2>
      <p className="soft">Pickers take the batch that ends first.</p>
      {page.shelves.length ? (
        <table className="table plain">
          <thead>
            <tr>
              <th>Shelf</th>
              <th>Sell by</th>
              <th className="mid-only">Came</th>
              <th className="right">Units</th>
              <th>
                <span className="sr">Correct</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.shelves.map((row) => (
              <tr key={`${row.bin}-${row.batch}`}>
                <td className="num">{place.floor.bins[row.bin]?.code}</td>
                <td>
                  <span className={lastDay(row.ends, now, day) === 'today' ? 'warn' : ''}>{lastDay(row.ends, now, day)}</span>
                </td>
                <td className="mid-only soft">{dayName(row.came, day)}</td>
                <td className="num right">
                  {row.units}
                  {row.listed > 0 && <small>{row.listed} for pickers</small>}
                </td>
                <td className="right">
                  <button type="button" className="btn quiet small" onClick={() => ask('count', row)}>
                    Count
                  </button>
                  <button
                    type="button"
                    className="btn quiet small just"
                    aria-label={`Throw away from ${place.floor.bins[row.bin]?.code}`}
                    title="Throw away"
                    onClick={() => ask('waste', row)}
                  >
                    <Icon name="bin" size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="soft" style={{ padding: '14px 0' }}>
          The shelf is empty.
        </p>
      )}
      {open && (
        <Dialog
          title={
            open.way === 'count'
              ? `Count ${place.floor.bins[open.row.bin]?.code}`
              : `Throw away from ${place.floor.bins[open.row.bin]?.code}`
          }
          onClose={() => setOpen(null)}
          width={400}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <label className="field">
              {open.way === 'count' ? `How many are there? The book says ${open.row.units}.` : `How many of ${open.row.units}?`}
              <input
                className="input num"
                inputMode="numeric"
                autoFocus
                value={units}
                onChange={(event) => setUnits(event.target.value.replace(/\D/g, ''))}
              />
            </label>
            <div className="dialog-foot">
              <button type="button" className="btn" onClick={() => setOpen(null)}>
                Leave it
              </button>
              <button type="submit" className="btn main" disabled={!fine}>
                {open.way === 'count' ? 'Correct the book' : 'Throw away'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}

function Price({ item }: { item: Item }) {
  const it = good(item.id);
  const [price, setPrice] = useState((item.price / 100).toFixed(2));
  const fils = Math.round(Number(price) * 100);
  const margin = 1 - it.cost / Math.max(1, item.now);
  return (
    <section>
      <h2>Price</h2>
      <form
        className="price"
        onSubmit={(event) => {
          event.preventDefault();
          void act(`/items/${it.id}/price`, { price: fils }, `${it.name} now costs ${dh(fils)}`);
        }}
      >
        <label className="field">
          Usual price, AED
          <input
            className="input num"
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value.replace(',', '.').replace(/[^\d.]/g, ''))}
          />
        </label>
        <button type="submit" className="btn" disabled={!(fils > 0) || fils === item.price}>
          Save
        </button>
        <p className="soft num">
          Bought for {dh(it.cost)}. {Math.round(margin * 100)} % stays.
        </p>
      </form>
      <p className="offs">
        <span>Until midnight</span>
        {[0, 20, 30, 50].map((off) => (
          <button
            key={off}
            type="button"
            className="btn small"
            aria-pressed={item.off === off}
            onClick={() =>
              void act(`/items/${it.id}/off`, { off }, off ? `${off} % off until midnight` : 'The usual price again')
            }
          >
            {off ? `−${off} %` : 'Usual'}
          </button>
        ))}
      </p>
    </section>
  );
}

function Moves({ page }: { page: Page }) {
  const day = useLive((live) => live.day);
  if (!page.moves.length) return <Empty icon="swap" title="Nothing has been moved yet" />;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>When</th>
          <th className="right">Units</th>
          <th>From</th>
          <th>To</th>
          <th className="mid-only">Order</th>
        </tr>
      </thead>
      <tbody>
        {page.moves.map(([at, units, from, to, order], i) => (
          <tr key={i} style={{ height: 40 }}>
            <td className="num">
              {hm(at)} <span className="soft">{dayName(at, day)}</span>
            </td>
            <td className="num right">{units}</td>
            <td>{from}</td>
            <td>{to}</td>
            <td className="mid-only">
              {order ? (
                <Link href={`/orders/${order}`} className="link num">
                  {order}
                </Link>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Where the number comes from that the store wants to buy. */
export function Reason({ advice, now }: { advice: Page['advice']; now: Time }) {
  const day = useLive((live) => live.day);
  const rows: [string, number, string?][] = [
    [`Sold until ${hm(advice.next)}, ${dayName(advice.next, day)}`, advice.need, 'expected from the last seven days'],
    ['For days that are better than usual', advice.spare],
    ['Free on the shelves', -advice.free],
    ['On the way', -advice.coming],
  ];
  const sum = advice.need + advice.spare - advice.free - advice.coming;
  return (
    <dl className="reason num">
      {rows.map(([name, units, more]) => (
        <div key={name}>
          <dt>
            {name}
            {more && <small>{more}</small>}
          </dt>
          <dd>{`${units < 0 ? '−' : ''}${round(Math.abs(units))}`}</dd>
        </div>
      ))}
      <div>
        <dt>
          Order now
          <small>
            {advice.units
              ? `whole cartons, comes in ${span(advice.comes - now)}`
              : sum > 0
                ? 'less than one carton'
                : 'enough is there'}
            {advice.most < advice.need + advice.spare && ', no more than is sold before it ends'}
          </small>
        </dt>
        <dd>{round(advice.units)}</dd>
      </div>
    </dl>
  );
}

export function ItemPage({ item: id }: { item: number }) {
  const [, go] = useLocation();
  const item = useLive((live) => live.items[id]!);
  const [tab, setTab] = useState<'overview' | 'moves' | 'buying'>('overview');
  const { data, trouble, load } = useAsk<Page>(`/items/${good(id).id}`, {
    again: `${item.onHand}/${item.held}/${item.coming}`,
    every: 60,
  });
  const now = useClock(5000);
  const it = good(id);
  const sold = data?.asked.filter(([at]) => at >= Math.floor(now / DAY) * DAY).reduce((sum, [, units]) => sum + units, 0);
  return (
    <section className="detail" aria-label={it.name}>
      <header className="detail-head item-head">
        <Pic item={id} size={104} large framed={false} />
        <div className="title">
          <h1>{it.name}</h1>
          <span lang="ar" dir="rtl" className="soft">
            {it.arabic}
          </span>
          {item.off > 0 && <Tag kind="late">{item.off} % off</Tag>}
        </div>
        <p>
          <span>
            {it.size}, {it.shelf}
          </span>
          <ZoneTag zone={it.zone} />
          <span className="num soft">{it.code}</span>
        </p>
        <button type="button" className="btn quiet just close" aria-label="Close" onClick={() => go('/items')}>
          <Icon name="close" />
        </button>
        <div className="tabs" role="tablist">
          {(
            [
              ['overview', 'Overview'],
              ['moves', 'Movements'],
              ['buying', 'Buying'],
            ] as const
          ).map(([key, name]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
              {name}
            </button>
          ))}
        </div>
      </header>
      {trouble ? (
        <Empty icon="warning" title={trouble} />
      ) : !data ? (
        <Loading />
      ) : tab === 'overview' ? (
        <div className="detail-body item">
          <dl className="numbers num">
            <div>
              <dt>Free to sell</dt>
              <dd className={item.free ? '' : 'late'}>{item.free}</dd>
            </div>
            <div>
              <dt>Held for orders</dt>
              <dd>{item.held}</dd>
            </div>
            <div>
              <dt>On the way</dt>
              <dd>{item.coming}</dd>
            </div>
            <div>
              <dt>Asked for today</dt>
              <dd>{sold}</dd>
            </div>
          </dl>
          <Ahead page={data} item={item} />
          <div className="two even">
            <Shelves page={data} item={item} onDone={load} />
            <div>
              <Price key={item.price} item={item} />
              <section>
                <h2>If it is missing</h2>
                <p className="soft">Customers who allow it get one of these for the same price.</p>
                <div className="instead">
                  {data.instead.map((other) => (
                    <Link key={other} href={`/items/${good(other).id}`}>
                      <Pic item={other} size={40} />
                      {good(other).name}
                    </Link>
                  ))}
                  {!data.instead.length && <span className="soft">Nothing here is similar.</span>}
                </div>
              </section>
            </div>
          </div>
        </div>
      ) : tab === 'moves' ? (
        <Moves page={data} />
      ) : (
        <div className="detail-body" style={{ maxWidth: 560 }}>
          <Reason advice={data.advice} now={now} />
          <p style={{ marginTop: 16 }}>
            <Link href="/buying" className="link">
              Order from {place.suppliers[data.advice.supplier]!.name}
            </Link>
          </p>
          <p className="soft" style={{ marginTop: 6 }}>
            {many(it.pack, 'unit')} in a carton.
          </p>
        </div>
      )}
    </section>
  );
}
