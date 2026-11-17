import { useRunStore } from '../../run/store';

export function FogOverlay() {
  const phase = useRunStore((s) => s.phase);

  if (phase !== 'running') {
    return null;
  }

  return (
    <div
      data-testid="fog-overlay"
      aria-hidden="true"
      className="fog absolute inset-0 z-20 pointer-events-none overflow-hidden bg-surface/40"
    >
      <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        <filter id="haunted-fog-filter">
          <feTurbulence type="fractalNoise" baseFrequency="0.015" numOctaves={3} result="noise" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.48
                    0 0 0 0 1
                    0 0 0 0 0.70
                    0 0 0 0.25 0"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#haunted-fog-filter)" />
      </svg>
    </div>
  );
}
