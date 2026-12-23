import type { CSSProperties } from 'react';
import { STAGE_INFO, STEPS } from '../domain/stages';
import type { Stage } from '../domain/types';

interface Props {
  stage: Stage;
  /** На шаге подбора труба заполнена ровно на долю подобранных позиций. */
  matched: number;
  total: number;
}

export function PipeTrack({ stage, matched, total }: Props) {
  const { step, waiting } = STAGE_INFO[stage];

  const fillOf = (index: number): number => {
    if (index < step) return 1;
    if (index > step || waiting) return 0;
    return stage === 'matching' ? matched / total : 0.5;
  };

  const classOf = (index: number): string => {
    if (index < step) return 'is-done';
    if (index > step) return 'is-future';
    return waiting ? 'is-waiting' : 'is-current';
  };

  const captionOf = (index: number): string => {
    if (index < step) return 'Готово';
    if (index > step) return 'Впереди';
    if (waiting) return 'После оплаты';
    if (stage === 'decision') return 'Ждём вас';
    return stage === 'matching' ? `Сейчас: ${matched} из ${total}` : 'Сейчас';
  };

  return (
    <ol className="track" aria-label="Ход обработки заявки">
      {STEPS.map((name, index) => (
        <li
          key={name}
          className={classOf(index)}
          aria-current={index === step ? 'step' : undefined}
          style={{ '--fill': fillOf(index) } as CSSProperties}
        >
          <span className="pipe" aria-hidden="true" />
          <span className="step-name">{name}</span>
          <span className="step-caption">{captionOf(index)}</span>
        </li>
      ))}
    </ol>
  );
}
