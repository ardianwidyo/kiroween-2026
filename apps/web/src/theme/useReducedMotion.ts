import { useEffect, useState } from 'react';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (): void => {
      setReduced(mq.matches);
    };
    mq.addEventListener('change', handleChange);
    window.addEventListener('reduced-motion-change', handleChange);
    return () => {
      mq.removeEventListener('change', handleChange);
      window.removeEventListener('reduced-motion-change', handleChange);
    };
  }, []);

  return reduced;
}
