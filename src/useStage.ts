import { useCallback, useEffect, useState } from 'react';
import { STAGES, type Stage } from './domain/types';

function readStage(fallback: Stage): Stage {
  const value = new URLSearchParams(window.location.search).get('state');
  return STAGES.find((stage) => stage === value) ?? fallback;
}

/** Состояние хранится в адресе (?state=payment): на любой экран можно дать прямую ссылку. */
export function useStage(fallback: Stage): [Stage, (stage: Stage) => void] {
  const [stage, setStage] = useState(() => readStage(fallback));

  useEffect(() => {
    const sync = () => setStage(readStage(fallback));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [fallback]);

  const go = useCallback((next: Stage) => {
    // Повторный выбор того же состояния не должен засорять историю браузера.
    if (readStage(fallback) !== next) window.history.pushState(null, '', `?state=${next}`);
    setStage(next);
  }, [fallback]);

  return [stage, go];
}
