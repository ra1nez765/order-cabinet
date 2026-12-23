import { useEffect, useState } from 'react';
import { MainAction, type ActionProps } from './MainAction';
import { Money } from './Money';

const LABEL = { none: '', early: 'Предварительно', due: 'К оплате', paid: 'Оплачено' } as const;

/**
 * Панель внизу экрана телефона: сумма и главное действие всегда под пальцем.
 * Когда на экране уже есть такая же кнопка, панель уезжает, чтобы не повторять её.
 */
export function PhoneBar({ view, invoice, onDecide }: ActionProps) {
  const { stage, payment, total } = view;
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
    <aside className={`bar${covered ? ' is-hidden' : ''}`} aria-label="Сумма и действие" inert={covered}>
      <p className="bar-sum">
        <span>{LABEL[payment]}</span>
        <b>
          <Money kopecks={total} />
        </b>
      </p>
      <MainAction view={view} invoice={invoice} onDecide={onDecide} />
    </aside>
  );
}
