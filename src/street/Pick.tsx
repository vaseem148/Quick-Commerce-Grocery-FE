import '../street.css';
import { useCallback, useEffect, useState } from 'react';
import { countdown, hm, lastDay, many } from '../format';
import { useClock, useLive } from '../live';
import type { PickerPage, Time } from '../types';
import { Icon } from '../ui/Icon';
import { act } from '../ui/overlay';
import { good, Loading, Pic, zoneName } from '../ui/parts';
import { Begin, NoLine, remember, remembered, useNextButton, useShift } from './Begin';
import { speedAsBefore } from './customer';
import { FloorPlan } from './FloorPlan';
import { Sheet } from './Sheet';

function endsWhen(ends: Time, now: Time, day: number) {
  const last = lastDay(ends, now, day);
  return last === 'today' || last === 'tomorrow' ? last : `on ${last}`;
}

function Task({ page, lost, onDone }: { page: PickerPage; lost: boolean; onDone: () => void }) {
  const work = page.work!;
  const step = work.steps[work.next];
  const now = useClock();
  const day = useLive((live) => live.day);
  const [less, setLess] = useState(false);
  const [doing, setDoing] = useState(false);
  const busy = doing || lost;
  // A button works again when the page that belongs to it is there, so that no step is done twice.
  useEffect(() => setDoing(false), [page]);
  const left = work.due - now;
  const doIt = async (path: string, body: unknown, said?: string) => {
    setDoing(true);
    await act(`/pick/${page.id}/${path}`, body, said);
    setLess(false);
    onDone();
  };
  const zone = step ? good(step.item).zone : 'dry';
  const acts = useNextButton(work.next);
  return (
    <div className="work">
      <p className="sr" role="status">
        {step
          ? `${step.bin}, ${zoneName[zone]}. Take ${step.units} of ${good(step.item).name}, ${good(step.item).size}.`
          : `Order ${work.order} is complete. Pack it.`}
      </p>
      <section className="task" ref={acts}>
        <div className="task-head">
          <span>
            <b className="num">Order {work.order}</b>
            <small>{work.customer}</small>
          </span>
          <span className={left < 0 ? 'late num' : 'num'}>
            <b>{left < 0 ? `${countdown(-left)} over` : countdown(left)}</b>
            <small>promised {hm(work.due)}</small>
          </span>
        </div>
        <div className="task-steps" role="img" aria-label={`${work.next} of ${work.steps.length} are in the bag`}>
          {work.steps.map((one, i) => (
            <i key={i} className={one.done ? 'on' : i === work.next ? 'now' : ''} />
          ))}
        </div>
        {step ? (
          <>
            <div className="bin-code" style={{ background: `var(--${zone})` }}>
              <strong className="num">{step.bin}</strong>
              <span>
                {zoneName[zone]}
                <small>{Math.max(1, Math.round(work.metres))} m from here</small>
              </span>
            </div>
            <div className="take">
              <img src={`/goods/${good(step.item).id}.webp`} width={220} height={220} alt="" />
              <div>
                <h1>{good(step.item).name}</h1>
                <p>{good(step.item).size}</p>
                <strong className="num" aria-label={`Take ${step.units}`}>
                  {step.units}
                </strong>
                <p className="ends">Take what ends {endsWhen(step.ends, now, day)}</p>
              </div>
            </div>
            <div className="task-acts">
              <button
                type="button"
                className="btn main big wide"
                disabled={busy}
                onClick={() => void doIt('take', { found: step.units })}
              >
                <Icon name="check" size={22} width={2} />
                Got {step.units === 1 ? 'it' : `all ${step.units}`}
              </button>
              <button type="button" className="btn wide" disabled={busy} onClick={() => setLess(true)}>
                {step.units === 1 ? 'It is not there' : 'Not all are there'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="pack-up">
              <img src="/goods/crate.webp" width={264} height={220} alt="" />
              <h1>Everything is in the bag</h1>
              <p>
                Take it to the bench, close it and write <b className="num">{work.order}</b> on it. Then put it on the shelf at
                the riders’ window.
              </p>
              {work.note && <p className="note">“{work.note}”</p>}
            </div>
            <div className="task-acts">
              <button
                type="button"
                className="btn main big wide"
                disabled={busy}
                onClick={() => void doIt('pack', {}, `Order ${work.order} waits for a rider`)}
              >
                <Icon name="bag" size={21} />
                Packed, it is on the shelf
              </button>
            </div>
          </>
        )}
      </section>
      <section className="beside-task" aria-label="Plan and list">
        <FloorPlan
          way={work.way}
          to={step?.place ?? null}
          zone={zone}
          done={work.steps.filter((one) => one.done).map((one) => one.place)}
        />
        <ol className="pick-list">
          {work.steps.map((one, i) => (
            <li key={i} className={one.done ? 'on' : i === work.next ? 'now' : ''}>
              <Pic item={one.item} size={36} />
              <span>
                <b>{good(one.item).name}</b>
                <small>{good(one.item).size}</small>
              </span>
              <span className="num">{one.units} ×</span>
              <b className="num">{one.bin}</b>
            </li>
          ))}
        </ol>
      </section>
      {less && step && (
        <Sheet title={`${good(step.item).name}: how many are there?`} onClose={() => setLess(false)}>
          <div className="sheet-body">
            <div className="how-many">
              {Array.from({ length: step.units }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  className="btn big num"
                  disabled={busy}
                  onClick={() => void doIt('take', { found: n })}
                >
                  {n || 'None'}
                </button>
              ))}
            </div>
            <p className="soft">
              By the book there are {step.there}. What is missing is written off. The phone then looks for it on another shelf, or
              for something similar.
            </p>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Shift({ id, onEnd }: { id: number; onEnd: () => void }) {
  const row = useLive((live) => live.pickers[id]);
  const waiting = useLive((live) => [...live.orders.values()].filter((order) => order.state === 'waiting').length);
  const { page, lost, load } = useShift<PickerPage>(`/pick/${id}`, row, onEnd);
  if (!page) return <Loading />;
  return (
    <div className="phone-page">
      <header className="phone-bar">
        <span>
          <b>{page.name}</b>
          <small className="num">
            {many(page.orders, 'order')}, {many(page.units, 'item')}, {Math.round(page.metres)} m
          </small>
        </span>
        <NoLine lost={lost} />
        <button
          type="button"
          className="btn small"
          onClick={() =>
            void act(`/pick/${id}/leave`, {}, page.work ? 'Somebody else finishes this order' : 'Until next time').then(() => {
              speedAsBefore();
              onEnd();
            })
          }
        >
          Stop
        </button>
      </header>
      {page.work ? (
        <Task page={page} lost={lost} onDone={load} />
      ) : (
        <main className="waits-for">
          <Icon name="bag" size={40} width={1.1} />
          <h1>The next order is yours</h1>
          <p>
            {waiting
              ? `${many(waiting, 'order')} wait right now.`
              : 'No order waits. In the evening one comes every minute or two.'}
          </p>
          <button type="button" className="btn" onClick={() => void act('/clock', { speed: 60 })}>
            <Icon name="play" size={17} />
            Let the clock run faster
          </button>
        </main>
      )}
    </div>
  );
}

/** The clock was let run while nobody had anything to do. With work in the hands it goes at normal speed again. */
function useCalm(busy: boolean) {
  const speed = useLive((live) => live.speed);
  useEffect(() => {
    if (busy && speed > 1) void act('/clock', { speed: 1 });
  }, [busy, speed]);
}

export default function Pick() {
  const [id, setId] = useState(() => remembered('pick'));
  const busy = useLive((live) => id !== null && Boolean(live.pickers[id]?.you && live.pickers[id].work));
  useCalm(busy);
  useEffect(() => {
    document.title = 'Picking · Baqala';
  }, []);
  const end = useCallback(() => {
    remember('pick', null);
    setId(null);
  }, []);
  if (id === null)
    return (
      <Begin face="pick" title="Pick an order" picture="/goods/crate.webp" onBegin={setId}>
        <p>
          You get the next order that waits. The phone shows one shelf after the other, in the shortest order, and which batch to
          take first.
        </p>
        <p>Everything you take is gone from the stock in the office at the same moment.</p>
      </Begin>
    );
  return <Shift id={id} onEnd={end} />;
}
