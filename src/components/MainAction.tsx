import { positionsAcc } from '../domain/stages';
import type { Order, OrderView, Stage } from '../domain/types';

export interface ActionProps {
  view: OrderView;
  invoice: Order['invoice'];
  onDecide: (next: Stage, notice: string) => void;
}

/** Главное действие рядом с суммой: оформить заказ, скачать счёт для оплаты или просто открыть счёт. */
export function MainAction({ view, invoice, onDecide }: ActionProps) {
  const { stage, payment, pricedCount } = view;
  if (stage === 'decision') {
    return (
      <button type="button" className="button button-main" onClick={() => onDecide('payment', `Вы согласовали ${positionsAcc(pricedCount)}.`)}>
        Оформить
      </button>
    );
  }
  if (!invoice.filename) return null;
  return (
    <a className={payment === 'due' ? 'button button-main' : 'button button-ghost'} href={`./${invoice.filename}`} download={`Счёт ${invoice.number}.pdf`}>
      {payment === 'due' ? 'Скачать счёт' : 'Счёт, PDF'}
    </a>
  );
}
