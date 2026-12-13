import { quietButton } from './styles.js';

/** What a page shows while its data is loading or could not be loaded. */
export function LoadState({
  error,
  isPending,
  onRetry,
}: {
  error: Error | null;
  isPending: boolean;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-4 rounded-md bg-accent/15 p-4">
        <p className="font-semibold">{error.message}</p>
        <button type="button" className={quietButton} onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  return isPending ? <p role="status">Loading…</p> : null;
}
