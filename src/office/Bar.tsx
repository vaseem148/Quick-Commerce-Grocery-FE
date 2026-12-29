import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { renderSVG } from 'uqr';
import { ask } from '../api';
import { dayName, hm } from '../format';
import { clock, current, place, startAgain, useClock, useLive } from '../live';
import { Icon, type IconName } from '../ui/Icon';
import { act, Dialog, Entry, Menu, say } from '../ui/overlay';
import { Choice, Pic, stateName } from '../ui/parts';

const speeds = [
  [0, <Icon key="0" name="pause" size={16} width={2} />, 'Stop the clock'],
  [1, '1×', '1×, real time'],
  [10, '10×', '10×, ten times as fast'],
  [60, '60×', '60×, an hour in a minute'],
] as const;

function Clock() {
  const now = useClock(200);
  const [speed, day, line] = [useLive((live) => live.speed), useLive((live) => live.day), useLive((live) => live.line)];
  const second = String(now % 60).padStart(2, '0');
  return (
    <div className="clock">
      <time className="num">
        <small>{dayName(now, day)}</small>
        <b>
          {hm(now)}
          <i>:{second}</i>
        </b>
      </time>
      <Choice label="Speed of the clock" value={speed} of={speeds} onChange={(speed) => void act('/clock', { speed })} />
      {!line && <span className="tag warn">No connection</span>}
    </div>
  );
}

const rushes = [
  [1, 'As many orders as usual'],
  [1.5, 'Half as many again'],
  [2, 'Twice as many'],
] as const;

function Weather() {
  const [rain, rush] = [useLive((live) => live.rain), useLive((live) => live.rush)];
  const text = `${rain ? 'Rain' : 'Dry'}${rush > 1 ? `, ${rush}× orders` : ''}`;
  return (
    <Menu
      className={rain || rush > 1 ? 'btn quiet on' : 'btn quiet'}
      label={`${text}: weather and demand`}
      button={
        <>
          <Icon name={rain ? 'rain' : 'dry'} size={18} />
          <span className="wide-only">{text}</span>
        </>
      }
    >
      <Entry checked={!rain} onPick={() => void act('/weather', { rain: false, rush }, 'The streets are dry')}>
        Dry streets
      </Entry>
      <Entry
        checked={rain}
        onPick={() => void act('/weather', { rain: true, rush }, 'It rains: rides take longer, more people order')}
      >
        Rain
      </Entry>
      <hr />
      {rushes.map(([much, name]) => (
        <Entry key={much} checked={rush === much} onPick={() => void act('/weather', { rain, rush: much })}>
          {name}
        </Entry>
      ))}
    </Menu>
  );
}

interface Found {
  key: string;
  icon?: IconName;
  item?: number;
  text: string;
  more: string;
  to: string;
}
function look(words: string): Found[] {
  const wanted = words.trim().toLowerCase().replace(/^#/, '');
  if (!wanted) return [];
  const live = current();
  const fits = (...texts: string[]) => texts.some((text) => text.toLowerCase().includes(wanted));
  const goods = place.goods.flatMap((one, item): Found[] =>
    fits(one.name, one.arabic, one.shelf, one.code)
      ? [{ key: one.id, item, text: one.name, more: `${live.items[item]!.free} free`, to: `/items/${one.id}` }]
      : [],
  );
  const orders = [...live.orders.values()]
    .reverse()
    .filter((one) => String(one.id).startsWith(wanted) || fits(one.customer, one.street))
    .map((one): Found => ({
      key: `o${one.id}`,
      icon: 'bag',
      text: `${one.id} ${one.customer}`,
      more: stateName[one.state],
      to: `/orders/${one.id}`,
    }));
  const people = live.riders
    .filter((one) => fits(one.name))
    .map((one): Found => ({ key: `r${one.id}`, icon: 'arrow', text: one.name, more: 'Rider', to: '/team' }));
  return [...goods.slice(0, 5), ...orders.slice(0, 5), ...people.slice(0, 2)];
}

function Search() {
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [, go] = useLocation();
  const field = useRef<HTMLInputElement>(null);
  const found = useMemo(() => look(words), [words]);
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => {
      const typing = (event.target as HTMLElement).matches('input, textarea, select');
      if ((event.key === '/' && !typing) || (event.key === 'k' && (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        field.current?.focus();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const pick = (one: Found | undefined) => {
    if (!one) return;
    go(one.to);
    setWords('');
    setOpen(false);
    field.current?.blur();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') setAt((at + 1) % Math.max(1, found.length));
    else if (event.key === 'ArrowUp') setAt((at + found.length - 1) % Math.max(1, found.length));
    else if (event.key === 'Enter') pick(found[at]);
    else if (event.key === 'Escape') field.current?.blur();
    else return;
    event.preventDefault();
  };
  const listed = open && words.trim() !== '';
  return (
    <div className="search">
      <Icon name="search" size={17} />
      <input
        ref={field}
        type="search"
        placeholder="Find an order, a customer or an item"
        aria-label="Find an order, a customer or an item"
        role="combobox"
        aria-expanded={listed}
        aria-controls="found"
        aria-activedescendant={listed && found[at] ? `found-${at}` : undefined}
        value={words}
        onChange={(event) => (setWords(event.target.value), setAt(0), setOpen(true))}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={keys}
      />
      <kbd>/</kbd>
      {listed && (
        <div className="menu found" id="found" role="listbox" aria-label="Found">
          {found.map((one, i) => (
            <button
              key={one.key}
              id={`found-${i}`}
              type="button"
              role="option"
              aria-selected={i === at}
              tabIndex={-1}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pick(one)}
            >
              {one.item !== undefined ? <Pic item={one.item} size={28} /> : <Icon name={one.icon!} size={18} />}
              <span className="cut">{one.text}</span>
              <small>{one.more}</small>
            </button>
          ))}
          {!found.length && (
            <p className="soft" style={{ padding: '8px 10px' }}>
              Nothing is called “{words.trim()}”
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function OnPhone({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState('');
  const [face, setFace] = useState<'shop' | 'pick' | 'ride'>('shop');
  useEffect(() => void ask<{ key: string }>('/open', {}).then((answer) => setKey(answer.key)), []);
  const url = `${location.origin}/${face}?store=${key}`;
  const near = ['localhost', '127.0.0.1'].includes(location.hostname);
  return (
    <Dialog title="Open this store on a phone" onClose={onClose}>
      <div className="on-phone">
        <Choice
          label="Which screen"
          value={face}
          onChange={setFace}
          of={
            [
              ['shop', 'Customer'],
              ['pick', 'Picker'],
              ['ride', 'Rider'],
            ] as const
          }
        />
        {key && (
          <div
            className="qr"
            role="img"
            aria-label="Code for the camera of a phone"
            dangerouslySetInnerHTML={{ __html: renderSVG(url, { border: 1, blackColor: '#1e1a1d' }) }}
          />
        )}
        <p>The phone works in the same store: what it orders, picks or delivers is seen here at once.</p>
        {near && (
          <p className="soft">This page runs on localhost. A phone needs the address of this computer in the same network.</p>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => void navigator.clipboard.writeText(url).then(() => say('Link copied'))}
        >
          Copy the link
        </button>
      </div>
    </Dialog>
  );
}

export function Bar() {
  const [shown, setShown] = useState<'phone' | 'fresh' | null>(null);
  const [, go] = useLocation();
  return (
    <header className="bar">
      <Clock />
      <Weather />
      <Search />
      <Menu
        end
        className="btn main"
        button={
          <>
            <Icon name="plus" size={17} width={2} />
            <span className="wide-only">New</span>
          </>
        }
        label="New"
      >
        <Entry onPick={() => open('/shop', '_blank')}>
          <Icon name="bag" size={18} /> Order
        </Entry>
        <Entry onPick={() => go('/buying')}>
          <Icon name="list" size={18} /> Purchase
        </Entry>
        <Entry onPick={() => go('/slots')}>
          <Icon name="clock" size={18} /> Delivery slot
        </Entry>
      </Menu>
      <button
        type="button"
        className="btn quiet just wide-only"
        aria-label="Open on a phone"
        title="Open on a phone"
        onClick={() => setShown('phone')}
      >
        <Icon name="phone" />
      </button>
      <Menu end className="btn quiet just" button={<Icon name="more" width={2.6} />} label="More">
        <Entry onPick={() => setShown('phone')}>
          <Icon name="phone" size={18} /> Open on a phone
        </Entry>
        <Entry onPick={() => void act('/clock', { to: Math.ceil((clock() + 1) / 3600) * 3600 }, 'An hour forward')}>
          <Icon name="right" size={18} /> Go to the next full hour
        </Entry>
        <hr />
        <Entry onPick={() => setShown('fresh')}>
          <Icon name="again" size={18} /> Begin with a new store
        </Entry>
      </Menu>
      {shown === 'phone' && <OnPhone onClose={() => setShown(null)} />}
      {shown === 'fresh' && (
        <Dialog title="Begin with a new store?" onClose={() => setShown(null)}>
          <p>
            Everything that was ordered, moved and changed here is forgotten. The new store opens in the afternoon of its eighth
            day.
          </p>
          <div className="dialog-foot">
            <button type="button" className="btn" onClick={() => setShown(null)}>
              Keep this one
            </button>
            <button
              type="button"
              className="btn main"
              onClick={() =>
                void startAgain().then(
                  () => (setShown(null), go('/'), say('A new store')),
                  (trouble: Error) => say(trouble.message, true),
                )
              }
            >
              New store
            </button>
          </div>
        </Dialog>
      )}
    </header>
  );
}
