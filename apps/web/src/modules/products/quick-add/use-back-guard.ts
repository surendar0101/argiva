/** While something would be lost, Back and closing the tab ask first. Links are behind the sheet. */
import { useEffect, useRef } from 'react';

export function useBackGuard() {
  const armed = useRef(false);
  const leaving = useRef(false);
  const latest = useRef({ atRisk: false, ask: () => {} });

  const arm = () => {
    if (armed.current || !latest.current.atRisk) return;
    window.history.pushState({ ...(window.history.state as Record<string, unknown> | null), argivaQuickAdd: true }, '');
    armed.current = true;
  };
  useEffect(() => {
    const back = () => {
      if (!armed.current) return;
      armed.current = false;
      if (!latest.current.atRisk) return;
      arm();
      latest.current.ask();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!latest.current.atRisk) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('popstate', back);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('popstate', back);
      window.removeEventListener('beforeunload', unload);
    };
  }, []);

  return {
    /** Told on every drawing whether anything would be lost, and how to ask. */
    watch: (atRisk: boolean, ask: () => void) => {
      if (leaving.current) return;
      latest.current = { atRisk, ask };
      arm();
    },
    /** Takes the extra step back out of the history, then goes. */
    goAway: (go: () => void) => {
      leaving.current = true;
      latest.current = { ...latest.current, atRisk: false };
      if (!armed.current) return go();
      armed.current = false;
      window.addEventListener('popstate', () => go(), { once: true });
      window.history.back();
    },
  };
}
