import { useCallback, useEffect, useState } from 'react';
import { ORDER_KEYS, type OrderKey } from './data/orders';
import { STAGES, type Stage } from './domain/types';

interface Address { order: OrderKey; stage: Stage }

function read(defaultStage: (order: OrderKey) => Stage): Address {
  const params = new URLSearchParams(window.location.search);
  const order = ORDER_KEYS.find((key) => key === params.get('order')) ?? 'task';
  return { order, stage: STAGES.find((stage) => stage === params.get('state')) ?? defaultStage(order) };
}

/** Состояние хранится в адресе (?state=payment): на любой экран можно дать прямую ссылку. */
export function useAddress(defaultStage: (order: OrderKey) => Stage): [Address, (next: Partial<Address>) => void] {
  const [address, setAddress] = useState(() => read(defaultStage));

  useEffect(() => {
    const sync = () => setAddress(read(defaultStage));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [defaultStage]);

  const go = useCallback(
    (change: Partial<Address>) => {
      const now = read(defaultStage);
      const next = { ...now, ...change };
      // Повторный выбор того же самого не должен засорять историю браузера.
      if (next.stage !== now.stage || next.order !== now.order) {
        const params = new URLSearchParams(window.location.search);
        params.set('state', next.stage);
        if (next.order === 'task') params.delete('order');
        else params.set('order', next.order);
        window.history.pushState(null, '', `?${params}`);
      }
      setAddress(next);
    },
    [defaultStage],
  );

  return [address, go];
}
