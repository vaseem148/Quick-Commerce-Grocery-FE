import { useCallback, useMemo, useState } from 'react';
import { colours, type Pen, paintShop, paintStop } from '../map/paint';
import { TownMap } from '../map/TownMap';
import type { Door, Point } from '../types';
import { Icon } from '../ui/Icon';
import { change, who } from './customer';
import { Sheet } from './Sheet';

const spot = ([, , x, y]: Door): Point => [x, y];

/** Where to? A touch on the map finds the nearest house, and the name of a street does the same without a map. */
export function Where({ doors, onClose }: { doors: Door[]; onClose: () => void }) {
  const [door, setDoor] = useState(doors[who().door ?? 0] ?? doors[0]!);
  const [flat, setFlat] = useState(String(who().flat));
  const [words, setWords] = useState(door[1]);
  const streets = useMemo(
    () => [...new Set(doors.map(([, street]) => street))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    [doors],
  );
  const there = doors.filter(([, street]) => street === door[1]);
  const at = there.indexOf(door);

  const paint = useCallback(
    (pen: Pen) => {
      const { ctx, to, k } = pen;
      if (k > 0.024) {
        ctx.fillStyle = '#b7adb3';
        const r = Math.min(4.5, k * 90);
        for (const one of doors) {
          const [x, y] = to(spot(one));
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      paintShop(pen, 24);
      paintStop(pen, spot(door), colours.beet, '', true, 22);
    },
    [doors, door],
  );
  const pick = (one: Door) => {
    setDoor(one);
    setWords(one[1]);
  };
  const near = ([x, y]: Point) => {
    let [best, far] = [door, Infinity];
    for (const one of doors) {
      const way = Math.hypot(one[2] - x, one[3] - y);
      if (way < far) [best, far] = [one, way];
    }
    pick(best);
  };
  const known = streets.includes(words);
  const number = Number(flat);
  const fine = known && Number.isInteger(number) && number > 0 && number < 10_000;
  const fit = useMemo((): Point[] => {
    const [x, y] = spot(door);
    return [
      [x - 1900, y - 1900],
      [x + 1900, y + 1900],
    ];
  }, [door]);
  return (
    <Sheet title="Delivery address" onClose={onClose} full>
      <TownMap
        free
        paint={paint}
        fit={fit}
        room={[10, 10, 10, 10]}
        onPoint={near}
        label={`Map with the chosen house on ${door[1]}`}
      >
        <p className="map-hint">Choose your house on the map</p>
      </TownMap>
      <form
        className="where"
        onSubmit={(event) => {
          event.preventDefault();
          if (!fine) return;
          change({ door: door[0], flat: number });
          onClose();
        }}
      >
        <label className="street">
          Street
          <input
            className="input"
            list="streets"
            value={words}
            aria-invalid={!known}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              setWords(event.target.value);
              const found = doors.find(([, street]) => street.toLowerCase() === event.target.value.trim().toLowerCase());
              if (found) pick(found);
            }}
          />
          <datalist id="streets">
            {streets.map((street) => (
              <option key={street} value={street} />
            ))}
          </datalist>
        </label>
        <label>
          Flat
          <input
            className="input num"
            inputMode="numeric"
            maxLength={4}
            value={flat}
            onChange={(event) => setFlat(event.target.value.replace(/\D/g, ''))}
          />
        </label>
        <p className={known ? 'soft' : 'late'}>
          {known
            ? `House ${at + 1} of ${there.length} on this street`
            : 'We do not know this street. Choose one from the list or touch the map.'}
          {known && there.length > 1 && (
            <button type="button" className="link" onClick={() => setDoor(there[(at + 1) % there.length]!)}>
              Another house
            </button>
          )}
        </p>
        <button type="submit" className="btn main big wide" disabled={!fine}>
          <Icon name="pin" size={19} />
          Deliver to {known ? door[1] : 'this address'}
        </button>
      </form>
    </Sheet>
  );
}
