import { useEffect, useRef } from 'react';
import { formatMoney, keepUnits } from '../domain/format';
import { positions, positionsAcc, STAGE_INFO, stageText } from '../domain/stages';
import type { ItemView, OrderView, Stage } from '../domain/types';

interface Props {
  orderNumber: string;
  view: OrderView;
  notice: string | null;
  onDecide: (next: Stage, notice: string) => void;
}

/** Плавно показывает строку в списке и переводит на неё фокус, не добавляя запись в историю. */
function showRow(id: number) {
  const row = document.getElementById(`item-${id}`);
  if (!row) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
}

function Attention({ items }: { items: ItemView[] }) {
  return (
    <ul className="attention" aria-label="Позиции, на которые стоит посмотреть">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" onClick={() => showRow(item.id)}>
            <b>
              {keepUnits(item.clientName)}, {item.quantity}&nbsp;{item.unit}
            </b>
            <span>{item.offer ? item.hint : 'Предложения пока нет'}</span>
            <span className="attention-more">Показать строку {item.id}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function StatusHeader({ orderNumber, view, notice, onDecide }: Props) {
  const { stage, pricedCount, total } = view;
  const text = stageText(view);
  const missing = view.items.filter((item) => !item.offer);
  const attention = view.totalMayChange ? view.items.filter((item) => !item.offer || item.hint) : [];
  attention.sort((a, b) => Number(a.offer !== null) - Number(b.offer !== null));

  const heading = useRef<HTMLHeadingElement>(null);
  const firstStage = useRef(stage);
  const changed = firstStage.current !== stage || notice !== null;

  // Нажатая кнопка исчезает вместе с прежним состоянием. Чтобы фокус не потерялся, переносим его на заголовок.
  useEffect(() => {
    if (firstStage.current === stage && !notice) return;
    if (notice || document.activeElement === document.body) heading.current?.focus({ preventScroll: !notice });
  }, [stage, notice]);

  const offered = positionsAcc(pricedCount);

  return (
    <section className="status">
      <p className="order-number">Заявка № {orderNumber}</p>
      <div aria-live="polite">
        <div key={stage} className={changed ? 'status-text is-new' : 'status-text'}>
          {notice && <p className="notice">{notice}</p>}
          <h1 ref={heading} tabIndex={-1}>
            {text.title}
          </h1>
          <p className={STAGE_INFO[stage].buyerTurn ? 'turn turn-buyer' : 'turn'}>{text.turn}</p>
          <p className="lead">{text.text}</p>
        </div>
      </div>

      {attention.length > 0 && <Attention items={attention} />}

      {stage === 'matching' && missing.length > 0 && total !== null && (
        <div className="actions">
          <button type="button" className="button" onClick={() => onDecide('decision', 'Поиск остановим, когда оформите заказ.')}>
            Оформить без ожидания
          </button>
        </div>
      )}

      {stage === 'decision' && (
        <>
          {total !== null && (
            <p className="summary">
              Состав заказа: {positions(pricedCount)} на <b>{formatMoney(total)}</b>.
              {missing.length > 0 && ' Остальное можно будет заказать отдельно.'}
            </p>
          )}
          <div className="actions">
            {total !== null && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => onDecide('payment', `Вы согласовали ${offered}.`)}
              >
                Оформить {offered}
              </button>
            )}
            {missing.length > 0 && (
              <button type="button" className="button" onClick={() => onDecide('matching', 'Продолжаем поиск.')}>
                {total === null ? 'Продолжить поиск' : 'Подождать остальное'}
              </button>
            )}
          </div>
        </>
      )}

      {stage === 'payment' && (
        <div className="actions">
          <button type="button" className="button" onClick={() => onDecide('decision', 'Согласование отменено.')}>
            Изменить решение
          </button>
        </div>
      )}

      <p className="next">
        <b>Что дальше.</b> {text.next}
      </p>
    </section>
  );
}
