import '../street.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useRoute } from 'wouter';
import { ask } from '../api';
import { dh, hm, many } from '../format';
import { place, useClock, useLive } from '../live';
import type { ItemPage, Times } from '../types';
import { Icon, Mark } from '../ui/Icon';
import { Empty, good, itemOf, Loading, open } from '../ui/parts';
import { useAsk } from '../ui/useAsk';
import { Basket, Units } from './Basket';
import { NoLine } from './Begin';
import { put, useCustomer, useDoors, useKept, useMedia, useSuccessor } from './customer';
import { Sheet } from './Sheet';
import { Track } from './Track';
import { Where } from './Where';

const shelves = [
  ['fruit', 'Fruit', 'bananas'],
  ['vegetables', 'Vegetables', 'tomatoes'],
  ['bakery', 'Bakery', 'khubz'],
  ['dairy', 'Dairy, eggs, meat', 'milk'],
  ['pantry', 'Pantry', 'rice'],
  ['drinks', 'Drinks', 'juice'],
  ['snacks', 'Snacks', 'crisps'],
  ['frozen', 'Frozen', 'icecream'],
  ['home', 'Household', 'laundry'],
] as const;

/** Until something is in the basket, the time is worked out for what people usually order. */
const usual = () => ['tomatoes', 'khubz', 'milk', 'eggs', 'water'].map((id) => [itemOf(id), 1]);

function Tile({ item, onInstead }: { item: number; onInstead: (item: number) => void }) {
  const one = good(item);
  const row = useLive((live) => live.items[item]!);
  const units = useCustomer().lines.find(([other]) => other === item)?.[1] ?? 0;
  const gone = row.free <= 0 && !units;
  const picture = useSuccessor<HTMLDivElement>(units > 0, 'button:last-of-type');
  return (
    <li className={gone ? 'tile gone' : 'tile'}>
      <div className="tile-picture" {...picture}>
        <img src={`/goods/${one.id}.webp`} width={280} height={280} alt="" loading="lazy" decoding="async" />
        {row.off > 0 && !gone && <span className="tag beet">{row.off} % less today</span>}
        {gone ? null : units ? (
          <Units item={item} units={units} most={Math.min(24, row.free)} />
        ) : (
          <button type="button" className="tile-add" aria-label={`Put ${one.name} into the basket`} onClick={() => put(item, 1)}>
            <Icon name="plus" size={20} width={2} />
          </button>
        )}
      </div>
      <p className="tile-price num">
        <b>{dh(row.now)}</b>
        {row.off > 0 && <s>{dh(row.price)}</s>}
      </p>
      <h3>{one.name}</h3>
      <p className="tile-size">
        {one.size}
        {!gone && row.free <= 5 && <span className="warn">{row.free} left</span>}
      </p>
      {gone && (
        <button type="button" className="btn small" onClick={() => onInstead(item)}>
          Sold out. What else?
        </button>
      )}
    </li>
  );
}

/** What somebody can take when an item is sold out. */
function Instead({ item, onClose }: { item: number; onClose: () => void }) {
  const [others, setOthers] = useState<number[]>();
  const items = useLive((live) => live.items);
  useEffect(() => {
    ask<ItemPage>(`/items/${good(item).id}`).then(
      (page) => setOthers(page.instead),
      () => setOthers([]),
    );
  }, [item]);
  const there = others?.filter((other) => items[other]!.free > 0) ?? [];
  const same = place.goods.flatMap((one, i) =>
    i !== item && !there.includes(i) && one.shelf === good(item).shelf && items[i]!.free > 0 ? [i] : [],
  );
  const list = [...there, ...same].slice(0, 6);
  return (
    <Sheet title={`Instead of ${good(item).name}`} onClose={onClose}>
      <div className="sheet-body">
        {!others ? (
          <Loading />
        ) : list.length ? (
          <ul className="tiles">
            {list.map((other) => (
              <Tile key={other} item={other} onInstead={() => {}} />
            ))}
          </ul>
        ) : (
          <Empty icon="box" title="There is nothing like it right now" />
        )}
      </div>
    </Sheet>
  );
}

/** Which shelf fills the page at the moment. */
function useShelfInSight(ready: boolean) {
  const [at, setAt] = useState<string>(shelves[0][0]);
  useEffect(() => {
    if (!ready) return;
    const look = () => {
      const line = innerHeight * 0.4;
      const end = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      const here = shelves.findLast(([key]) => (document.getElementById(key)?.getBoundingClientRect().top ?? Infinity) < line);
      setAt((end ? shelves.at(-1)! : (here ?? shelves[0]))[0]);
    };
    look();
    addEventListener('scroll', look, { passive: true });
    return () => removeEventListener('scroll', look);
  }, [ready]);
  return at;
}

function Storefront() {
  const me = useCustomer();
  const doors = useDoors();
  const items = useLive((live) => live.items);
  const lastOrder = useLive((live) => (me.last === null ? undefined : live.orders.get(me.last)));
  const wide = useMedia('(width >= 1000px)');
  const [words, setWords] = useState('');
  const [asksWhere, setAsksWhere] = useState(false);
  const [opened, setOpened] = useState(false);
  const [instead, setInstead] = useState<number | null>(null);
  const now = useClock(5000);
  const asked = useMemo(() => ({ door: me.door, lines: me.lines.length ? me.lines : usual() }), [me.door, me.lines]);
  const { data: times, trouble } = useAsk<Times>(me.door !== null ? '/shop/times' : null, { body: asked, every: 12 });
  const known = useKept(times);
  const line = useLive((live) => live.line);
  const wanted = words.trim().toLowerCase();
  const found = wanted
    ? place.goods.flatMap((one, i) =>
        [one.name, one.arabic, one.shelf, one.size].some((text) => text.toLowerCase().includes(wanted)) ? [i] : [],
      )
    : [];
  const at = useShelfInSight(!wanted);
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tab = tabs.current?.querySelector<HTMLElement>(`[href="#${at}"]`);
    const box = tabs.current;
    if (tab && box && box.scrollWidth > box.clientWidth)
      box.scrollTo({ left: tab.offsetLeft - box.clientWidth / 2 + tab.clientWidth / 2, behavior: 'smooth' });
  }, [at]);
  const units = me.lines.reduce((sum, line) => sum + line[1], 0);
  const worth = me.lines.reduce((sum, [item, count]) => sum + items[item]!.now * count, 0);
  const quick = known?.now ? Math.max(1, Math.round((known.now.eta - known.clock) / 60)) : null;
  const next = known?.slots.find((slot) => slot.open && slot.fee !== null);
  const street = me.door === null ? undefined : doors?.[me.door]?.[1];
  const basket = (
    <Basket street={street} times={known} trouble={trouble} onWhere={() => setAsksWhere(true)} onDone={() => setOpened(false)} />
  );
  return (
    <div className="shop">
      <header className="shop-bar">
        <a className="skip" href="#shelves">
          Skip to the shelves
        </a>
        {wide && (
          <a className="skip" href="#basket">
            Skip to the basket
          </a>
        )}
        <Link href="/shop" className="shop-brand" aria-label="Baqala, to the start of the shop">
          <Mark size={32} />
          <b>Baqala</b>
        </Link>
        <button type="button" className="address" onClick={() => setAsksWhere(true)}>
          <Icon name="pin" size={19} />
          <span>
            <small>Deliver to</small>
            {street ? (
              <b>
                {street}, flat {me.flat}
              </b>
            ) : (
              <b className="to-come" aria-label="The address is being looked up" />
            )}
          </span>
          <Icon name="down" size={16} width={2} />
        </button>
        <div className="search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search the shelves"
            aria-label="Search the shelves"
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        </div>
        <p className="quick">
          {!line ? (
            <NoLine />
          ) : quick ? (
            <>
              <b className="num">{quick} min</b>
              <small>to your door</small>
            </>
          ) : known ? (
            <>
              <b className="num">{next ? hm(next.from) : 'Closed'}</b>
              <small>is the next hour</small>
            </>
          ) : null}
        </p>
      </header>
      <nav className="shelves" aria-label="Shelves" ref={tabs}>
        {shelves.map(([key, name, picture]) => (
          <a key={key} href={`#${key}`} aria-current={!wanted && at === key ? 'true' : undefined} onClick={() => setWords('')}>
            <img src={`/goods/s/${picture}.webp`} width={44} height={44} alt="" />
            {name}
          </a>
        ))}
      </nav>
      <main id="shelves" tabIndex={-1}>
        {lastOrder && open(lastOrder) && (
          <Link href={`/shop/track/${lastOrder.id}`} className="running">
            <Icon name="bag" size={20} />
            <span>
              <b>Your order {lastOrder.id} is on its way through the store</b>
              <small>At your door about {hm(Math.max(lastOrder.eta, now))}</small>
            </span>
            <Icon name="right" size={18} />
          </Link>
        )}
        {wanted ? (
          <section aria-label="Found">
            <h2>{found.length ? `Found for “${words.trim()}”` : `Nothing found for “${words.trim()}”`}</h2>
            {found.length ? (
              <ul className="tiles">
                {found.map((item) => (
                  <Tile key={item} item={item} onInstead={setInstead} />
                ))}
              </ul>
            ) : (
              <Empty icon="search" title="Try another word">
                The store has {place.goods.length} products: bread, milk, fruit and what a kitchen needs.
              </Empty>
            )}
          </section>
        ) : (
          <>
            <div className="front">
              <div>
                <h1>The corner shop in Karama, at your door</h1>
                <p>
                  Delivery now costs AED 5.00 and is free from AED 75.00. An hour of your choice is free when a rider passes your
                  street anyway.
                </p>
              </div>
              <img src="/goods/shelf.webp" width={2000} height={760} alt="" fetchPriority="high" />
            </div>
            {shelves.map(([key, name]) => (
              <section key={key} id={key} aria-labelledby={`${key}-name`}>
                <h2 id={`${key}-name`}>{name}</h2>
                <ul className="tiles">
                  {place.goods.map((one, item) => one.shelf === key && <Tile key={one.id} item={item} onInstead={setInstead} />)}
                </ul>
              </section>
            ))}
            <footer className="shop-foot">
              <p>
                This is a practice store. Nothing is sold and nobody comes to your door.{' '}
                <Link href="/" className="link">
                  Look behind the counter
                </Link>
              </p>
            </footer>
          </>
        )}
      </main>
      {wide ? (
        <aside className="shop-side" id="basket" tabIndex={-1} aria-label="Basket">
          <h2>Basket</h2>
          {basket}
        </aside>
      ) : (
        units > 0 && (
          <div className="shop-below">
            <button type="button" className="btn main big wide" onClick={() => setOpened(true)}>
              <Icon name="basket" size={21} />
              Basket, {many(units, 'item')}
              <span className="num">AED {dh(worth)}</span>
            </button>
          </div>
        )
      )}
      {!wide && opened && (
        <Sheet title="Basket" onClose={() => setOpened(false)} full>
          <div className="sheet-body">{basket}</div>
        </Sheet>
      )}
      {asksWhere && doors && <Where doors={doors} onClose={() => setAsksWhere(false)} />}
      {instead !== null && <Instead item={instead} onClose={() => setInstead(null)} />}
    </div>
  );
}

export default function Shop() {
  const [tracks, params] = useRoute('/shop/track/:id');
  useEffect(() => {
    document.title = tracks ? 'Your order · Baqala' : 'Baqala, groceries in Karama';
  }, [tracks]);
  return tracks ? <Track key={params.id} id={Number(params.id)} /> : <Storefront />;
}
