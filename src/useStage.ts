import { useCallback, useEffect, useState } from 'react';
import { STAGES, type Stage } from './domain/types';

/** Состояние из учебных данных: 9 позиций из 10 подобраны, счёт не оплачен. */
const DEFAULT_STAGE: Stage = 'matching';

function readStage(): Stage {
  const value = new URLSearchParams(window.location.search).get('state');
  return STAGES.find((stage) => stage === value) ?? DEFAULT_STAGE;
}

/** Состояние хранится в адресе (?state=payment): на любой экран можно дать прямую ссылку. */
export function useStage(): [Stage, (stage: Stage) => void] {
  const [stage, setStage] = useState(readStage);

  useEffect(() => {
    const sync = () => setStage(readStage());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const go = useCallback((next: Stage) => {
    window.history.pushState(null, '', `?state=${next}`);
    setStage(next);
  }, []);

  return [stage, go];
}
