import { useState } from 'react';
import { useLocation } from 'wouter';
import { dh, hm, lastDay, many, round, span } from '../format';
import { place, useClock, useLive } from '../live';
import type { Item, Time, Zone } from '../types';
import { Icon } from '../ui/Icon';
import { Entry, Menu } from '../ui/overlay';
import { Choice, Empty, good, itemOf, Pic, Tag, zoneName, ZoneTag } from '../ui/parts';
import { ItemPage } from './ItemPage';

type View = 'all' | 'low' | 'ends' | 'off' | 'out';
const DAY_LONG = 86_400;
const low = (item: Item, now: Time) => item.free > 0 && now + item.lasts < item.comes && item.lasts < 1.5 * DAY_LONG;
const views: Record<View, [string, (item: Item, now: Time) => boolean]> = {
  all: ['All items', () => true],
  low: ['Gone before the next delivery', low],
  out: ['Sold out', (item) => item.free === 0],
  ends: [
    'Last day today',
    (item, now) => item.ends !== null && Math.floor((item.ends - 1) / DAY_LONG) <= Math.floor(now / DAY_LONG),
  ],
  off: ['Marked down', (item) => item.off > 0],
};
const zones = [
  ['every', 'Every zone'],
  ...(['dry', 'produce', 'chilled', 'frozen'] as const).map((zone) => [zone, zoneName[zone]] as const),
] as const;

/** How long the units on the shelf last, against the next delivery. */
export function Lasts({ item, now }: { item: Item; now: Time }) {
  if (!item.free) return <Tag kind="late">Sold out</Tag>;
  const until = now + item.lasts;
  const short = until < item.comes;
  const most = Math.max(item.comes - now, 1) * 1.8;
  return (
    <span className={short ? 'lasts short' : 'lasts'} title={`Next delivery ${hm(item.comes)}`}>
      <span className="num">
        {item.lasts >= 4 * DAY_LONG - 60
          ? '4 days and more'
          : item.lasts > 2 * DAY_LONG
            ? many(Math.floor(item.lasts / DAY_LONG), 'day')
            : span(item.lasts)}
      </span>
      <i>
        <b style={{ width: `${Math.min(100, (item.lasts / most) * 100)}%` }} />
        <u style={{ left: `${Math.min(100, ((item.comes - now) / most) * 100)}%` }} />
      </i>
    </span>
  );
}

function Row({
  item,
  now,
  compact,
  here,
  onOpen,
}: {
  item: Item;
  now: Time;
  compact: boolean;
  here: boolean;
  onOpen: () => void;
}) {
  const it = good(item.id);
  const day = useLive((live) => live.day);
  const ends = item.ends === null ? null : lastDay(item.ends, now, day);
  return (
    <tr className={here ? 'here' : ''} onClick={onOpen}>
      <td>
        <span className="named">
          <Pic item={item.id} size={40} />
          <span>
            <button type="button">
              <b>{it.name}</b>
            </button>
            <small>{it.size}</small>
          </span>
        </span>
      </td>
      {!compact && (
        <>
          <td className="wide-only">
            <ZoneTag zone={it.zone} />
          </td>
          <td className="wide-only num">
            {place.floor.bins[item.bins[0]?.[0] ?? -1]?.code ?? '–'}
            {item.bins.length > 1 && <small>and {item.bins.length - 1} more</small>}
          </td>
        </>
      )}
      <td className="num right">
        {round(item.free)}
        {item.held > 0 && <small>{item.held} held</small>}
      </td>
      {!compact && (
        <>
          <td className="mid-only">
            <Lasts item={item} now={now} />
          </td>
          <td className="mid-only">{ends === null ? '–' : <span className={ends === 'today' ? 'warn' : ''}>{ends}</span>}</td>
          <td className="num wide-only">
            {item.coming ? (
              <>
                {item.coming}
                <small>{hm(item.comes)}</small>
              </>
            ) : (
              <span className="soft">–</span>
            )}
          </td>
        </>
      )}
      <td className="num right">
        {dh(item.now)}
        {item.off > 0 && <small className="late">{item.off} % off</small>}
      </td>
    </tr>
  );
}

export function Items({ id }: { id?: string }) {
  const [, go] = useLocation();
  const [view, setView] = useState<View>('all');
  const [zone, setZone] = useState<Zone | 'every'>('every');
  const items = useLive((live) => live.items);
  const now = useClock(5000);
  const chosen = id === undefined ? -1 : itemOf(id);
  const list = items.filter((item) => views[view][1](item, now) && (zone === 'every' || good(item.id).zone === zone));
  if (view === 'low') list.sort((a, b) => a.lasts - b.lasts);
  if (view === 'ends') list.sort((a, b) => a.ends! - b.ends!);
  const compact = chosen >= 0;
  return (
    <div className={compact ? 'split items' : 'split whole items'}>
      <section className="list" aria-label="Items">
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
              <Entry
                key={key}
                checked={key === view}
                more={items.filter((item) => views[key][1](item, now)).length}
                onPick={() => setView(key)}
              >
                {views[key][0]}
              </Entry>
            ))}
          </Menu>
          {!compact && (
            <div className="mid-only" style={{ marginLeft: 'auto' }}>
              <Choice label="Zone" value={zone} onChange={setZone} of={zones} />
            </div>
          )}
        </div>
        {list.length ? (
          <table className="table press">
            <thead>
              <tr>
                <th>Item</th>
                {!compact && (
                  <>
                    <th className="wide-only">Zone</th>
                    <th className="wide-only">Shelf</th>
                  </>
                )}
                <th className="right">Free</th>
                {!compact && (
                  <>
                    <th className="mid-only">Lasts</th>
                    <th className="mid-only">Sell by</th>
                    <th className="wide-only">On the way</th>
                  </>
                )}
                <th className="right">Price</th>
              </tr>
            </thead>
            <tbody>
              {list.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  now={now}
                  compact={compact}
                  here={item.id === chosen}
                  onOpen={() => go(`/items/${good(item.id).id}`)}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <Empty
            icon="box"
            title={
              view === 'out' ? 'Nothing is sold out' : view === 'off' ? 'Nothing is marked down' : 'Nothing to worry about here'
            }
          >
            {view === 'low'
              ? 'Everything lasts until the next delivery.'
              : view === 'ends'
                ? 'No item reaches its last day today.'
                : ''}
          </Empty>
        )}
      </section>
      {id !== undefined &&
        (compact ? <ItemPage key={chosen} item={chosen} /> : <Empty icon="box" title="There is no such item" />)}
    </div>
  );
}
