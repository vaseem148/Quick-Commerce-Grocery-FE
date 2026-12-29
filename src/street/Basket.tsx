import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { countdown, DAY, dayName, dh, hm, HOUR, many } from '../format';
import { clock, useClock, useLive } from '../live';
import type { Time, Times } from '../types';
import { Icon } from '../ui/Icon';
import { act, say } from '../ui/overlay';
import { Choice, good, Pic } from '../ui/parts';
import { change, type Customer, put, realTime, speedAsBefore, useCustomer, useSuccessor, who } from './customer';

interface Kept {
  basket: number;
  until: Time;
  fee: number;
  slot: Time | null;
  /** The door and the goods for which it was worked out. */
  wish: string;
}

const wishOf = ({ door, lines }: Customer) => JSON.stringify([door, lines]);

/** Less, the number, more: for one thing in the basket or on its tile. */
export function Units({ item, units, most }: { item: number; units: number; most: number }) {
  const { name } = good(item);
  return (
    <span className="units" role="group" aria-label={name}>
      <button
        type="button"
        aria-label={units === 1 ? `Take ${name} out` : `One ${name} less`}
        onClick={() => put(item, units - 1)}
      >
        <Icon name={units === 1 ? 'bin' : 'minus'} size={17} width={1.9} />
      </button>
      <output className="num">{units}</output>
      <button type="button" aria-label={`One ${name} more`} disabled={units >= most} onClick={() => put(item, units + 1)}>
        <Icon name="plus" size={17} width={2} />
      </button>
    </span>
  );
}

function Hours({
  times,
  kept,
  onPick,
  busy,
}: {
  times: Times;
  kept: Kept | null;
  onPick: (slot: Time | null) => void;
  busy: boolean;
}) {
  const now = useClock(5000);
  const day = useLive((live) => live.day);
  const days = [...new Set(times.slots.map((slot) => Math.floor(slot.from / DAY)))];
  const [shown, setShown] = useState(Math.floor((kept?.slot ?? times.slots[0]?.from ?? now) / DAY));
  const today = Math.floor(now / DAY);
  const price = (fee: number) => (fee ? dh(fee) : 'free');
  return (
    <fieldset className="when" disabled={busy}>
      <legend>When</legend>
      <label className={times.now ? 'soonest' : 'soonest shut'}>
        <input
          type="radio"
          name="when"
          checked={kept !== null && kept.slot === null}
          disabled={!times.now}
          onChange={() => onPick(null)}
        />
        <span>
          <b>{times.now ? `Now, about ${hm(times.now.eta)}` : 'Now is not possible'}</b>
          <small>
            {times.now
              ? `At the latest at ${hm(times.now.due)}`
              : now % DAY < 7 * HOUR || now % DAY > 23 * HOUR
                ? 'The store is closed. Choose an hour.'
                : 'Everybody is busy. Choose an hour.'}
          </small>
        </span>
        <b className="num">{times.now && price(times.fee)}</b>
      </label>
      {days.length > 1 && (
        <Choice
          label="Day"
          value={shown}
          onChange={setShown}
          of={days.map(
            (one) => [one, one === today ? 'Later today' : one === today + 1 ? 'Tomorrow' : dayName(one * DAY, day)] as const,
          )}
        />
      )}
      <div className="slots-of-day">
        {times.slots
          .filter((slot) => Math.floor(slot.from / DAY) === shown)
          .map((slot) => {
            const mine = kept?.slot === slot.from;
            const full = !mine && (!slot.open || slot.fee === null);
            const fee = mine ? kept.fee : (slot.fee ?? 0);
            return (
              <label key={slot.from} className={full ? 'shut' : ''}>
                <input type="radio" name="when" checked={mine} disabled={full} onChange={() => onPick(slot.from)} />
                <span className="num">
                  {hm(slot.from)} – {hm(slot.from + HOUR)}
                </span>
                <small className={!full && fee <= 300 ? 'near' : ''}>
                  {full
                    ? slot.open
                      ? 'full'
                      : 'closed'
                    : fee === 0
                      ? 'free, a rider is near you anyway'
                      : fee <= 300
                        ? `${dh(fee)}, a rider comes close by`
                        : dh(fee)}
                </small>
              </label>
            );
          })}
      </div>
    </fieldset>
  );
}

export function Basket({
  street,
  times,
  trouble,
  onWhere,
  onDone,
}: {
  street?: string;
  times?: Times;
  /** Why this basket cannot be ordered as it is. */
  trouble?: string;
  onWhere: () => void;
  onDone?: () => void;
}) {
  const me = useCustomer();
  const items = useLive((live) => live.items);
  const [, go] = useLocation();
  const [step, setStep] = useState<'basket' | 'delivery'>('basket');
  const [kept, setKept] = useState<Kept | null>(null);
  const [busy, setBusy] = useState(false);
  const holding = useRef<Kept | null>(null);
  const closed = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const box = useRef<HTMLDivElement>(null);
  const lineList = useSuccessor<HTMLUListElement>(me.lines.length, 'button');
  const now = useClock(500);
  const mine = (item: number) => (kept ? (me.lines.find(([one]) => one === item)?.[1] ?? 0) : 0);
  const free = (item: number) => (items[item]?.free ?? 0) + mine(item);
  const worth = me.lines.reduce((sum, [item, units]) => sum + items[item]!.now * units, 0);
  const short = me.lines.filter(([item, units]) => units > free(item));
  const fee = kept ? kept.fee : (times?.fee ?? 0);
  const over = kept !== null && now >= kept.until;
  const settled = kept !== null && kept.wish === wishOf(me);
  const units = me.lines.reduce((sum, line) => sum + line[1], 0);

  const hold = (one: Kept | null) => {
    holding.current = one;
    setKept(one);
  };
  const leave = (basket: number) => void act('/shop/leave', { basket });
  // One after the other, so that nothing is kept twice.
  const keep = (slot: Time | null) => {
    const turn = queue.current.then(async () => {
      const me = who();
      const { name, door, flat, lines, swaps, note } = me;
      setBusy(true);
      const answer = await act<Pick<Kept, 'basket' | 'until' | 'fee'>>('/shop/keep', {
        customer: name,
        door,
        flat,
        lines,
        swaps,
        note,
        slot,
        old: holding.current?.basket ?? null,
      });
      if (answer && closed.current) leave(answer.basket);
      hold(answer && !closed.current ? { ...answer, slot, wish: wishOf(me) } : null);
      setBusy(false);
      return answer;
    });
    queue.current = turn;
    return turn;
  };
  const back = () => {
    if (holding.current) leave(holding.current.basket);
    hold(null);
    setStep('basket');
    speedAsBefore();
  };
  // Whoever closes the page gives everything back.
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      if (!holding.current) return;
      leave(holding.current.basket);
      holding.current = null;
      speedAsBefore();
    };
  }, []);
  const toDelivery = async () => {
    setStep('delivery');
    if (await realTime()) say('While you order, the clock of the store runs at normal speed');
    if (times?.now) await keep(null);
  };
  // Another address is another way, and other goods are another price: it has to be kept again.
  const again = useRef(keep);
  useEffect(() => {
    again.current = keep;
  });
  const { door, lines } = me;
  useEffect(() => {
    const timer = setTimeout(() => {
      if (holding.current && holding.current.wish !== wishOf(who())) void again.current(holding.current.slot);
    }, 350);
    return () => clearTimeout(timer);
  }, [door, lines]);
  // The other half begins at the top, and the keyboard goes along.
  useEffect(() => {
    box.current?.closest('.sheet, .shop-side')?.scrollTo(0, 0);
    if (step === 'delivery' && document.activeElement === document.body) box.current?.querySelector('button')?.focus();
  }, [step]);
  const order = async () => {
    const shown = kept!.fee;
    const answer = await keep(kept!.slot);
    if (!answer) return;
    if (answer.fee > shown)
      return say(`Delivery at this time costs ${dh(answer.fee)} by now. Press again if that is fine.`, true);
    setBusy(true);
    const done = await act<{ order: number }>('/shop/confirm', { basket: answer.basket });
    setBusy(false);
    if (!done) return;
    holding.current = null;
    change({ lines: [], last: done.order, note: '' });
    speedAsBefore();
    onDone?.();
    go(`/shop/track/${done.order}`);
  };

  if (!me.lines.length)
    return (
      <div className="basket">
        <div className="nothing">
          <img src="/goods/crate.webp" width={240} height={200} alt="" />
          <b>Nothing in the basket yet</b>
          <p>What you put in is still here when you come back.</p>
        </div>
      </div>
    );
  const missing = 7500 - worth;
  return (
    <div className="basket" ref={box}>
      {step === 'basket' ? (
        <>
          <ul className="basket-lines" {...lineList}>
            {me.lines.map(([item, units]) => (
              <li key={item} className={units > free(item) ? 'short' : ''}>
                <Pic item={item} size={48} />
                <span>
                  <b>{good(item).name}</b>
                  <small>{units > free(item) ? (free(item) ? `only ${free(item)} left` : 'sold out') : good(item).size}</small>
                </span>
                <Units item={item} units={units} most={Math.min(24, free(item))} />
                <b className="num">{dh(items[item]!.now * units)}</b>
              </li>
            ))}
          </ul>
          <dl className="bill num">
            <dt>{many(units, 'item')}</dt>
            <dd>{dh(worth)}</dd>
            <dt>
              Delivery now
              {missing > 0 && <small>free with {dh(missing)} more</small>}
            </dt>
            <dd>{missing > 0 ? dh(500) : 'free'}</dd>
          </dl>
          <div className="basket-end">
            {trouble && <p className="basket-trouble">{trouble}</p>}
            {short.length ? (
              <button type="button" className="btn big wide" onClick={() => short.forEach(([item]) => put(item, free(item)))}>
                Take what is there
              </button>
            ) : (
              <button
                type="button"
                className="btn main big wide"
                disabled={Boolean(trouble) || !times}
                onClick={() => void toDelivery()}
              >
                Choose a time
                <span className="num">AED {dh(worth + (missing > 0 ? 500 : 0))}</span>
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <button type="button" className="link basket-back" onClick={back}>
            <Icon name="back" size={16} />
            {many(units, 'item')}, {dh(worth)}
          </button>
          <div className="to">
            <span>
              <small>To</small>
              <b>
                {street ?? 'Your street'}, flat {me.flat}
              </b>
            </span>
            <button type="button" className="link" onClick={onWhere}>
              Change
            </button>
          </div>
          {times && <Hours times={times} kept={kept} busy={busy} onPick={(slot) => void keep(slot)} />}
          <label className="field">
            Name at the door
            <input
              className="input"
              autoComplete="given-name"
              maxLength={40}
              value={me.name}
              placeholder="So that the rider can greet you"
              onChange={(event) => change({ name: event.target.value })}
            />
          </label>
          <label className="field">
            Note for the rider
            <input
              className="input"
              maxLength={140}
              value={me.note}
              placeholder="Second lift, the bell does not work"
              onChange={(event) => change({ note: event.target.value })}
            />
          </label>
          <fieldset className="field">
            <legend>If something is missing</legend>
            <Choice
              label="If something is missing"
              value={me.swaps ? 'swap' : 'leave'}
              of={
                [
                  ['swap', 'Bring something similar'],
                  ['leave', 'Leave it out'],
                ] as const
              }
              onChange={(way) => change({ swaps: way === 'swap' })}
            />
          </fieldset>
          <dl className="bill num">
            <dt>Goods</dt>
            <dd>{dh(worth)}</dd>
            <dt>Delivery</dt>
            <dd>{kept ? (fee ? dh(fee) : 'free') : '–'}</dd>
          </dl>
          <div className="basket-end">
            {kept && !over && (
              <p className="kept">
                <Icon name="clock" size={17} />
                <span>
                  Goods and time are kept for you: <b className="num">{countdown(kept.until - clock())}</b>
                </span>
              </p>
            )}
            {over ? (
              <button type="button" className="btn main big wide" disabled={busy} onClick={() => void keep(kept.slot)}>
                Eight minutes are over. Keep it again
              </button>
            ) : (
              <button type="button" className="btn main big wide" disabled={!settled || busy} onClick={() => void order()}>
                {kept || busy ? 'Order' : 'Choose a time first'}
                {kept && <span className="num">AED {dh(worth + fee)}</span>}
              </button>
            )}
            <p className="paid">Paid at the door, by card or in cash</p>
          </div>
        </>
      )}
    </div>
  );
}
