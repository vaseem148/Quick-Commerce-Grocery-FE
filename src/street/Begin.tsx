import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ask, type Trouble } from '../api';
import { useLive } from '../live';
import { Mark } from '../ui/Icon';
import { act, say } from '../ui/overlay';
import { useAsk } from '../ui/useAsk';
import { realTime, useKept } from './customer';

/** Which hand picker or rider this window is. Another window is somebody else. */
export function remember(face: string, id: number | null) {
  try {
    if (id === null) sessionStorage.removeItem(`baqala.${face}`);
    else sessionStorage.setItem(`baqala.${face}`, String(id));
  } catch {
    // Then a reload means to begin again.
  }
}
export function remembered(face: string) {
  try {
    const id = sessionStorage.getItem(`baqala.${face}`);
    return id === null ? null : Number(id);
  } catch {
    return null;
  }
}

/** The page of a hand picker or rider. Reception may be bad between the shelves, but only the store ends a shift. */
export function useShift<T extends { you: boolean }>(path: string, again: unknown, onEnd: () => void) {
  const { data, trouble, load } = useAsk<T>(path, { again });
  const page = useKept(data);
  const ended = page !== undefined && !page.you;
  useEffect(() => {
    if (ended) onEnd();
  }, [ended, onEnd]);
  useEffect(() => {
    if (!trouble) return;
    let over = false;
    const look = () =>
      void ask(path).then(
        () => !over && load(),
        (why: Trouble) => !over && why.status === 404 && onEnd(),
      );
    look();
    const timer = setInterval(look, 2500);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, [trouble, path, load, onEnd]);
  return { page: ended ? undefined : page, lost: trouble !== undefined, load };
}

export function NoLine({ lost = false }: { lost?: boolean }) {
  const line = useLive((live) => live.line);
  return line && !lost ? null : (
    <span className="tag warn" role="status">
      No connection
    </span>
  );
}

/** When a step is done its button goes away. Whoever works with the keyboard goes on at the next one. */
export function useNextButton(step: unknown) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body)
      box.current?.querySelector<HTMLElement>('input, .btn')?.focus({ preventScroll: true });
  }, [step]);
  return box;
}

/** The first page of somebody who starts to work: a name, and what is going to happen. */
export function Begin({
  face,
  title,
  picture,
  children,
  onBegin,
}: {
  face: 'pick' | 'ride';
  title: string;
  picture: string;
  children: ReactNode;
  onBegin: (id: number) => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const begin = async () => {
    setBusy(true);
    const answer = await act<{ id: number }>(`/${face}/join`, { name });
    setBusy(false);
    if (!answer) return;
    if (await realTime()) say('The clock of the store now runs at normal speed');
    remember(face, answer.id);
    onBegin(answer.id);
  };
  return (
    <main className="begin">
      <Mark size={44} />
      <h1>{title}</h1>
      <img src={picture} width={260} height={217} alt="" />
      <div className="begin-text">{children}</div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void begin();
        }}
      >
        <label className="field">
          Your name
          <input
            className="input"
            autoComplete="given-name"
            maxLength={24}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button type="submit" className="btn main big wide" disabled={!name.trim() || busy}>
          Begin
        </button>
      </form>
    </main>
  );
}
