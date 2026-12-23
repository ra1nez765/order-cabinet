import { formatMoney } from '../domain/format';
import { paymentText } from '../domain/stages';
import type { Order, OrderView } from '../domain/types';

interface Props {
  order: Order;
  view: OrderView;
}

export function InvoicePanel({ order, view }: Props) {
  const payment = paymentText(view);
  return (
    <section className="invoice" aria-labelledby="invoice-title">
      <h2 id="invoice-title">{view.totalMayChange ? 'Предварительный итог' : 'Сумма заказа'}</h2>
      {view.total === null ? (
        <p className="total total-empty">Ещё не посчитана</p>
      ) : (
        <p className="total">{formatMoney(view.total)}</p>
      )}
      {view.totalMayChange && (
        <p className="total-note">
          За {view.pricedCount} позиций из {view.totalCount}. Когда подберём остальное, сумма вырастет.
        </p>
      )}
      <div className={`payment payment-${view.payment}`}>
        <h3>Оплата</h3>
        <p className="payment-label">{payment.label}</p>
        <p>{payment.text}</p>
      </div>
      {view.payment !== 'none' && (
        <>
          <a
            className={view.payment === 'due' ? 'button button-primary' : 'button button-quiet'}
            href={`./${order.invoice.filename}`}
            download={`Счёт ${order.invoice.number}.pdf`}
          >
            {view.payment === 'early' ? 'Предварительный счёт, PDF' : 'Скачать счёт, PDF'}
          </a>
          <p className="invoice-note">№ {order.invoice.number}. Учебный документ: банковских реквизитов в нём нет.</p>
        </>
      )}
    </section>
  );
}
