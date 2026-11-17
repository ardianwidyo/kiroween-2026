import { useEffect, useState } from 'react';
import { useRunStore } from '../run/store';

export function ServiceBanner() {
  const serviceError = useRunStore((s) => s.serviceError);
  const dismiss = useRunStore((s) => s.dismissServiceError);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!serviceError?.retryAt) {
      setSecondsLeft(null);
      return;
    }

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((serviceError.retryAt! - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };

    updateCountdown();
    const intervalId = setInterval(updateCountdown, 500);
    return () => clearInterval(intervalId);
  }, [serviceError]);

  if (!serviceError) return null;

  return (
    <div
      role="alert"
      data-testid="service-banner"
      className="bg-raised border-b border-blood px-4 py-2 text-xs text-bloodText flex items-center justify-between gap-3"
    >
      <div>
        <span className="font-semibold">{serviceError.message}</span>
        {secondsLeft !== null && secondsLeft > 0 && (
          <span className="ml-2 text-mist">(Retry in {secondsLeft}s)</span>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss error"
        onClick={() => dismiss()}
        className="px-2 py-0.5 rounded bg-surface text-mist hover:text-bone"
      >
        Dismiss
      </button>
    </div>
  );
}
