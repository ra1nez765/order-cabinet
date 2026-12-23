import { positions, STAGE_INFO, stageText } from '../domain/stages';
import type { OrderView } from '../domain/types';

interface Props {
  orderNumber: string;
  view: OrderView;
  notice: string | null;
  onConfirm: () => void;
  onWait: () => void;
}

export function StatusHeader({ orderNumber, view, notice, onConfirm, onWait }: Props) {
  const { stage, pricedCount, totalMayChange } = view;
  const { buyerTurn } = STAGE_INFO[stage];
  const text = stageText(view);
  const missing = view.items.find((item) => !item.offer);
  return (
    <section className="status">
      <p className="order-number">Заявка № {orderNumber}</p>
      <div aria-live="polite">
        {notice && <p className="notice">{notice}</p>}
        <h1>{text.title}</h1>
        <p className={buyerTurn ? 'turn turn-buyer' : 'turn'}>{text.turn}</p>
        <p className="lead">
          {text.text}
          {totalMayChange && missing && (
            <>
              {' '}
              <a className="jump" href={`#item-${missing.id}`}>
                Показать в списке
              </a>
            </>
          )}
        </p>
      </div>
      {stage === 'decision' && (
        <div className="actions">
          <button type="button" className="button button-primary" onClick={onConfirm}>
            Оформить {positions(pricedCount)}
          </button>
          {missing && (
            <button type="button" className="button" onClick={onWait}>
              Подождать товар № {missing.id}
            </button>
          )}
        </div>
      )}
      <p className="next">
        <b>Что дальше.</b> {text.next}
      </p>
    </section>
  );
}
