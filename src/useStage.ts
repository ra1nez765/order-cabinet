import { useCallback, useEffect, useState } from 'react';
import { STAGES, type Stage } from './domain/types';

const read = (fallback: Stage): Stage => {
  const asked = new URLSearchParams(window.location.search).get('state');
  return STAGES.find((stage) => stage === asked) ?? fallback;
};

/** Состояние хранится в адресе (?state=payment): на любой экран можно дать прямую ссылку. */
export function useStage(fallback: Stage): [Stage, (next: Stage) => void] {
  const [stage, setStage] = useState(() => read(fallback));

  useEffect(() => {
    const sync = () => setStage(read(fallback));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [fallback]);

  const go = useCallback(
    (next: Stage) => {
      // Повторный выбор того же самого не должен засорять историю браузера.
      if (next !== read(fallback)) {
        const params = new URLSearchParams(window.location.search);
        params.set('state', next);
        window.history.pushState(null, '', `?${params}`);
      }
      setStage(next);
    },
    [fallback],
  );

  return [stage, go];
}
