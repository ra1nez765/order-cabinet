import { useEffect, useState } from 'react';
import { positionsAcc } from '../domain/stages';
import type { Order, OrderView, Stage } from '../domain/types';
import { Money } from './Money';

interface Props {
  view: OrderView;
  invoice: Order['invoice'];
  onDecide: (next: Stage, notice: string) => void;
}

const LABEL = { none: '', early: 'Предварительно', due: 'К оплате', paid: 'Оплачено' } as const;

/**
 * Панель внизу экрана телефона: сумма и главное действие всегда под пальцем.
 * Когда на экране уже есть такая же кнопка, панель уезжает, чтобы не повторять её.
 */
export function PhoneBar({ view, invoice, onDecide }: Props) {
  const { stage, payment, total, pricedCount } = view;
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    const twins = [...document.querySelectorAll('.choices, .document')];
    const seen = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(({ target, isIntersecting }) => (isIntersecting ? seen.add(target) : seen.delete(target)));
        setCovered(seen.size > 0);
      },
      { rootMargin: '0px 0px -76px 0px', threshold: 0.35 },
    );
    twins.forEach((twin) => observer.observe(twin));
    return () => observer.disconnect();
  }, [stage]);

  if (total === null || payment === 'none') return null;
  return (
    <aside className={`phone-bar${covered ? ' is-covered' : ''}`} aria-label="Сумма и действие" inert={covered}>
      <p>
        <span>{LABEL[payment]}</span>
        <b>
          <Money kopecks={total} />
        </b>
      </p>
      {stage === 'decision' ? (
        <button type="button" className="button button-main" onClick={() => onDecide('payment', `Вы согласовали ${positionsAcc(pricedCount)}.`)}>
          Оформить
        </button>
      ) : (
        invoice.filename && (
          <a className={payment === 'due' ? 'button button-main' : 'button button-ghost'} href={`./${invoice.filename}`} download={`Счёт ${invoice.number}.pdf`}>
            {payment === 'due' ? 'Скачать счёт' : 'Счёт, PDF'}
          </a>
        )
      )}
    </aside>
  );
}
