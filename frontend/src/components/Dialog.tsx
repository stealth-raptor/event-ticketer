import { useEffect, useId, useRef, type ReactNode } from 'react';
import { heading, quietButton } from './styles.js';

/**
 * A modal built on <dialog>, which traps focus and closes on Escape by itself.
 * Mounting opens it; unmounting closes it and gives focus back to the opener.
 */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Browsers may close without "cancel" on a repeated Escape.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(32rem,calc(100%-1.5rem))] overflow-y-auto rounded-xl bg-paper p-6 text-ink backdrop:bg-ink/80"
    >
      <h2 id={titleId} className={`${heading} mb-4 break-words`}>
        {title}
      </h2>
      {children}
      <div className="mt-4 flex justify-end">
        <button type="button" className={quietButton} onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
