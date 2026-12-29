import { Link } from 'wouter';
import { hm, km, many } from '../format';
import { lengths } from '../map/moves';
import { useLive } from '../live';
import type { Trip } from '../types';
import { Icon } from '../ui/Icon';

export const tripMetres = (trip: Trip) => trip.legs.reduce((sum, leg) => sum + (lengths(leg.way).at(-1) ?? 0), 0) / 10;

/** One trip in a few lines: who rides, where to, and when each door is reached. */
export function TripCard({ trip, onClose, chosen }: { trip: Trip; onClose: () => void; chosen?: number }) {
  const rider = useLive((live) => live.riders[trip.rider]);
  const orders = useLive((live) => live.orders);
  return (
    <div className="trip-card">
      <header>
        <b>{rider?.name}</b>
        <span className="soft">
          {many(trip.orders.length, 'order')}, {km(tripMetres(trip))}, back at {hm(trip.back)}
        </span>
        <button type="button" className="btn quiet small just" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <ol>
        {trip.orders.map((id, i) => {
          const order = orders.get(id);
          if (!order) return null;
          const over = i < trip.given;
          const late = trip.done[i]! > order.due + 30;
          return (
            <li key={id} className={`${over ? 'over' : ''} ${id === chosen ? 'chosen' : ''}`}>
              <i className="num">{over ? <Icon name="check" size={13} width={2.4} /> : i - trip.given + 1}</i>
              <Link href={`/orders/${id}`}>
                <b>{order.customer}</b>
                <span>{order.street}</span>
              </Link>
              <time className="num">
                {hm(trip.done[i]!)}
                <small className={late ? 'late' : ''}>due {hm(order.due)}</small>
              </time>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
