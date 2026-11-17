import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

let reducedMotionPreference = false;

export function setReducedMotionForTest(value: boolean): void {
  reducedMotionPreference = value;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('reduced-motion-change'));
  }
}

class ResizeObserverStub {
  observe(): void {
    // no-op for jsdom
  }
  unobserve(): void {
    // no-op for jsdom
  }
  disconnect(): void {
    // no-op for jsdom
  }
}

if (typeof window !== 'undefined') {
  window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string): MediaQueryList => {
      const listeners = new Set<(event: MediaQueryListEvent) => void>();
      const computeMatches = (): boolean => {
        if (query.includes('prefers-reduced-motion')) {
          return reducedMotionPreference;
        }
        return false;
      };
      return {
        get matches() {
          return computeMatches();
        },
        media: query,
        onchange: null,
        addListener: (cb: (e: MediaQueryListEvent) => void) => {
          listeners.add(cb);
        },
        removeListener: (cb: (e: MediaQueryListEvent) => void) => {
          listeners.delete(cb);
        },
        addEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === 'function') {
            listeners.add(cb as (e: MediaQueryListEvent) => void);
          }
        },
        removeEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === 'function') {
            listeners.delete(cb as (e: MediaQueryListEvent) => void);
          }
        },
        dispatchEvent: () => true,
      };
    },
  });
}

afterEach(() => {
  cleanup();
  reducedMotionPreference = false;
  try {
    window.localStorage.clear();
  } catch {
    // ignore if localStorage is mocked to throw
  }
});
