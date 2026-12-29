import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { Icon } from '../ui/Icon';
import { Toasts } from '../ui/overlay';

/** Comes up from below on a phone and lies in the middle of a wide screen. */
export function Sheet({
  title,
  onClose,
  children,
  full = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  full?: boolean;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  // It has to be closed while it is still in the page, otherwise the focus does not go back to where it came from.
  useLayoutEffect(() => {
    const sheet = box.current!;
    if (!sheet.open) sheet.showModal();
    return () => sheet.close();
  }, []);
  return (
    <dialog
      ref={box}
      className={full ? 'sheet full' : 'sheet'}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => event.target === box.current && onClose()}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button type="button" className="btn quiet just" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {children}
      {/* An open dialog covers the messages of the page. */}
      <Toasts />
    </dialog>
  );
}
