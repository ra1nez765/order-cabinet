import type { CSSProperties } from 'react';
import { STAGE_INFO, STEPS } from '../domain/stages';
import type { OrderView } from '../domain/types';

export function PipeTrack({ view }: { view: OrderView }) {
  const { stage, items, pricedCount, totalCount } = view;
  const { step, waiting } = STAGE_INFO[stage];
  const shipped = items.filter((item) => item.state === 'shipped').length;

  /** Текущий отрезок заполняется, только когда есть что посчитать: подобранные или отгруженные позиции. */
  const progress: Partial<Record<typeof stage, [number, number]>> = {
    matching: [pricedCount, totalCount],
    shipping: [shipped, pricedCount],
  };
  const current = progress[stage];

  /** По трубе бежит свет, пока над заказом работаем мы. Когда ждём покупателя, она спокойна. */
  const working = (index: number) => index === step && !waiting && stage !== 'decision';

  const classOf = (index: number): string => {
    if (index < step) return 'is-done';
    if (index > step) return 'is-future';
    return waiting ? 'is-waiting' : 'is-current';
  };

  const fillOf = (index: number): number => {
    if (index < step) return 1;
    return index === step && current && current[1] > 0 ? current[0] / current[1] : 0;
  };

  const captionOf = (index: number): string => {
    if (index < step) return 'Готово';
    if (index > step) return 'Впереди';
    if (waiting) return waiting;
    if (stage === 'decision') return 'Ждём вас';
    return current && current[1] > 0 ? `Сейчас: ${current[0]} из ${current[1]}` : 'Сейчас';
  };

  return (
    <ol className="track" aria-label="Ход обработки заявки">
      {STEPS.map((name, index) => (
        <li
          key={name}
          className={classOf(index)}
          aria-current={index === step ? 'step' : undefined}
          style={{ '--fill': fillOf(index), '--step': index } as CSSProperties}
        >
          <span className="pipe" aria-hidden="true">{working(index) && <i className="flow" />}</span>
          <span className="step-name">{name}</span>
          <span className="step-caption">{captionOf(index)}</span>
        </li>
      ))}
    </ol>
  );
}
