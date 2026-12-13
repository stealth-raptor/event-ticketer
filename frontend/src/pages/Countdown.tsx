import { useEffect, useState } from 'react';

/** Time left until `deadline`, as m:ss. Calls `onEnd` when it reaches zero. */
export function Countdown({ deadline, onEnd }: { deadline: number; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    // Read from the clock each time: timers pause in background tabs.
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (seconds === 0) onEnd();
  }, [seconds, onEnd]);

  return (
    <span role="timer" aria-label="Time left" className="font-display text-4xl">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}
