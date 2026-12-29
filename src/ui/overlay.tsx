import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ask } from '../api';
import { Icon } from './Icon';

/** A button that opens a list. Arrows walk through it, Escape closes it. */
export function Menu({
  button,
  className = 'btn',
  label,
  children,
  end = false,
}: {
  button: ReactNode;
  className?: string;
  label?: string;
  children: ReactNode;
  end?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const entries = () => [...(list.current?.querySelectorAll<HTMLElement>('button, a') ?? [])];

  useLayoutEffect(() => {
    if (!open || !list.current || !holder.current) return;
    entries()[0]?.focus({ preventScroll: true });
    const box = list.current.getBoundingClientRect();
    if (box.right > innerWidth - 8) list.current.style.translate = `${innerWidth - 8 - box.right}px`;
    if (box.left < 8) list.current.style.translate = `${8 - box.left}px`;
    if (box.bottom > innerHeight - 8) Object.assign(list.current.style, { top: 'auto', bottom: 'calc(100% + 4px)' });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => !holder.current?.contains(event.target as Node) && setOpen(false);
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, [open]);

  const keys = (event: KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.stopPropagation();
      setOpen(false);
      holder.current?.querySelector('button')?.focus();
    }
  };
  return (
    <div ref={holder} style={{ position: 'relative' }} onKeyDown={open ? keys : undefined}>
      <button
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        {button}
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          role="menu"
          className="menu"
          style={{ top: 'calc(100% + 4px)', [end ? 'right' : 'left']: 0 }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function Entry({
  children,
  onPick,
  more,
  checked,
}: {
  children: ReactNode;
  onPick: () => void;
  more?: ReactNode;
  checked?: boolean;
}) {
  return (
    <button type="button" role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} onClick={onPick}>
      {checked !== undefined && (
        <span style={{ width: 16, flex: 'none' }}>{checked && <Icon name="check" size={16} width={2} />}</span>
      )}
      {children}
      {more !== undefined && <small className="num">{more}</small>}
    </button>
  );
}

export function Dialog({
  title,
  onClose,
  children,
  width,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  // It is closed while it is still in the page, otherwise the focus does not go back to where it came from.
  useLayoutEffect(() => {
    const dialog = box.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={box}
      className="dialog"
      aria-labelledby={id}
      style={width ? { width: `min(${width}px, calc(100vw - 32px))` } : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => event.target === box.current && onClose()}
    >
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="btn quiet just" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
      {/* An open dialog covers the messages of the page. */}
      <Toasts />
    </dialog>
  );
}

interface Said {
  id: number;
  text: string;
  bad: boolean;
}
let said: Said[] = [];
let next = 1;
const ears = new Set<() => void>();
const set = (list: Said[]) => {
  said = list;
  ears.forEach((ear) => ear());
};
export function say(text: string, bad = false) {
  const id = next++;
  set([...said.slice(-2), { id, text, bad }]);
  setTimeout(() => set(said.filter((one) => one.id !== id)), bad ? 6000 : 3500);
}
export function Toasts() {
  const list = useSyncExternalStore(
    (ear) => {
      ears.add(ear);
      return () => void ears.delete(ear);
    },
    () => said,
  );
  return (
    <div className="toasts" role="status">
      {list.map((one) => (
        <div key={one.id} className={one.bad ? 'toast bad' : 'toast'}>
          <Icon name={one.bad ? 'warning' : 'check'} size={18} width={1.9} />
          {one.text}
        </div>
      ))}
    </div>
  );
}

/** Asks the server to do something. What goes wrong is said at the edge of the page. */
export async function act<T>(path: string, body: unknown = {}, done?: string): Promise<T | undefined> {
  try {
    const answer = await ask<T>(path, body);
    if (done) say(done);
    return answer;
  } catch (trouble) {
    say((trouble as Error).message, true);
    return undefined;
  }
}
