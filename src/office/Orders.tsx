import { useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { countdown, DAY, dh, hm, hourSpan, many } from '../format';
import { useClock, useLive } from '../live';
import type { Order, Time } from '../types';
import { Icon } from '../ui/Icon';
import { Entry, Menu } from '../ui/overlay';
import { Empty, isLate, open, Pics, stateName, Track } from '../ui/parts';
import { OrderPage } from './OrderPage';

type View = 'open' | 'late' | 'booked' | 'today' | 'delivered' | 'cancelled' | 'mine';
const today = (at: Time, now: Time) => Math.floor(at / DAY) === Math.floor(now / DAY);
const views: Record<View, [string, (order: Order, now: Time) => boolean]> = {
  open: ['Open orders', open],
  late: ['Running late', (order, now) => open(order) && isLate(order, now)],
  booked: ['Booked for later', (order) => order.state === 'booked'],
  today: ['All of today', (order, now) => today(order.due, now) || today(order.placed, now)],
  delivered: ['Delivered today', (order, now) => order.state === 'delivered' && today(order.delivered!, now)],
  cancelled: ['Cancelled', (order) => order.state === 'cancelled'],
  mine: ['Ordered by hand', (order) => order.mine],
};

const sorts = {
  due: ['Promised', (order: Order) => order.due],
  id: ['Order', (order: Order) => order.id],
  customer: ['Customer', (order: Order) => order.customer],
  total: ['Amount', (order: Order) => order.total],
} as const;
type Sort = keyof typeof sorts;

export function useWho(order: Order) {
  return useLive((live) => {
    if (order.trip !== null) {
      const trip = live.trips.get(order.trip);
      return trip ? (live.riders[trip.rider]?.name ?? '') : '';
    }
    return order.picker !== null ? (live.pickers[order.picker]?.name ?? '') : '';
  });
}

/** How long is left of what was promised. */
export function Left({ order, now }: { order: Order; now: Time }) {
  if (order.state === 'delivered') {
    const late = order.delivered! - order.due;
    return (
      <span className={late > 0 ? 'late' : 'good'}>{late > 0 ? `${countdown(late)} late` : `${countdown(-late)} early`}</span>
    );
  }
  if (order.state === 'cancelled') return <span className="soft">cancelled</span>;
  if (order.state === 'booked') return <span className="soft">{hourSpan(order.slot ?? order.due)}</span>;
  const left = order.due - now;
  return (
    <span className={left < 0 || isLate(order, now) ? 'late' : left < 240 ? 'warn' : ''}>
      {left < 0 ? `${countdown(-left)} over` : `${countdown(left)} left`}
    </span>
  );
}

function Row({ order, now, onOpen }: { order: Order; now: Time; onOpen: () => void }) {
  const who = useWho(order);
  return (
    <tr onClick={onOpen}>
      <td>
        <button type="button" className="link num">
          {order.id}
        </button>
        {order.first && (
          <span
            className="soft"
            title="Goes before all others"
            style={{ display: 'inline-block', marginLeft: 6, verticalAlign: -3 }}
          >
            <Icon name="flag" size={15} />
          </span>
        )}
      </td>
      <td>
        <b>{order.customer}</b>
        <small>
          {order.street}, flat {order.flat}
        </small>
      </td>
      <td className="wide-only">
        <Pics items={order.items} />
      </td>
      <td className="num">
        {hm(order.due)}
        <small className="num">
          <Left order={order} now={now} />
        </small>
      </td>
      <td>
        {order.state === 'booked' ? (
          <span className="soft">{order.slot !== null ? `Slot ${hm(order.slot)}` : 'Booked'}</span>
        ) : (
          <>
            <Track order={order} now={now} />
            <small>{stateName[order.state]}</small>
          </>
        )}
      </td>
      <td className="mid-only">{who || <span className="soft">–</span>}</td>
      <td className="num right mid-only">{dh(order.total)}</td>
    </tr>
  );
}

function Short({ order, now, here, onOpen }: { order: Order; now: Time; here: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" aria-current={here || undefined} onClick={onOpen}>
        <span>
          <b>{order.customer}</b>
          <b className="num">{dh(order.total)}</b>
        </span>
        <span>
          <small className="num">
            {order.id} · {order.street}
          </small>
          <small className="num">
            <Left order={order} now={now} />
          </small>
        </span>
        <Track order={order} now={now} />
      </button>
    </li>
  );
}

export function Orders({ id }: { id?: string }) {
  const [, go] = useLocation();
  const [view, setView] = useState<View>('open');
  const [sort, setSort] = useState<{ by: Sort; down: boolean }>({ by: 'due', down: false });
  const [most, setMost] = useState(60);
  const orders = useLive((live) => live.orders);
  const now = useClock();
  const counts = useMemo(() => {
    const all = [...orders.values()];
    return Object.fromEntries(
      Object.entries(views).map(([key, [, fits]]) => [key, all.filter((order) => fits(order, now)).length]),
    ) as Record<View, number>;
    // The counts follow the orders; a second more or less changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders]);
  const past = view === 'delivered' || view === 'today' || view === 'cancelled';
  const list = [...orders.values()]
    .filter((order) => views[view][1](order, now))
    .sort((a, b) => {
      const [x, y] = [sorts[sort.by][1](a), sorts[sort.by][1](b)];
      return (x < y ? -1 : x > y ? 1 : a.id - b.id) * (sort.down !== (past && sort.by === 'due') ? -1 : 1);
    });
  const chosen = id ? Number(id) : null;
  const head = (by: Sort, className = '') => (
    <th className={className} aria-sort={sort.by === by ? (sort.down ? 'descending' : 'ascending') : undefined}>
      <button type="button" onClick={() => setSort({ by, down: sort.by === by && !sort.down })}>
        {sorts[by][0]}
        {sort.by === by && (
          <span style={{ rotate: sort.down ? '0deg' : '180deg' }}>
            <Icon name="down" size={13} width={2} />
          </span>
        )}
      </button>
    </th>
  );
  return (
    <div className={chosen ? 'split' : 'split whole'}>
      <section className="list" aria-label="Orders">
        <div className="head">
          <Menu
            className="view"
            button={
              <>
                <h1>{views[view][0]}</h1>
                <Icon name="down" size={18} width={2} />
              </>
            }
          >
            {(Object.keys(views) as View[]).map((key) => (
              <Entry key={key} checked={key === view} more={counts[key]} onPick={() => (setView(key), setMost(60))}>
                {views[key][0]}
              </Entry>
            ))}
          </Menu>
          <span className="soft num">{many(list.length, 'order')}</span>
          {!chosen && (
            <a className="btn main mid-only" href="/shop" target="_blank" rel="noreferrer" style={{ marginLeft: 'auto' }}>
              <Icon name="plus" size={17} width={2} />
              New order
            </a>
          )}
        </div>
        {!list.length ? (
          <Empty icon="bag" title={view === 'late' ? 'No order is late' : 'No orders here'}>
            {view === 'mine'
              ? 'Order something in the customer shop and follow it from here.'
              : 'They appear by themselves when somebody orders.'}
          </Empty>
        ) : chosen ? (
          <ul className="shorts">
            {list.slice(0, most).map((order) => (
              <Short key={order.id} order={order} now={now} here={order.id === chosen} onOpen={() => go(`/orders/${order.id}`)} />
            ))}
          </ul>
        ) : (
          <table className="table press">
            <thead>
              <tr>
                {head('id')}
                {head('customer')}
                <th className="wide-only">Items</th>
                {head('due')}
                <th>Stage</th>
                <th className="mid-only">With</th>
                {head('total', 'right mid-only')}
              </tr>
            </thead>
            <tbody>
              {list.slice(0, most).map((order) => (
                <Row key={order.id} order={order} now={now} onOpen={() => go(`/orders/${order.id}`)} />
              ))}
            </tbody>
          </table>
        )}
        {list.length > most && (
          <button type="button" className="btn quiet wide" style={{ margin: '10px 0' }} onClick={() => setMost(most + 100)}>
            Show more
          </button>
        )}
      </section>
      {chosen ? <OrderPage key={chosen} id={chosen} /> : null}
    </div>
  );
}
