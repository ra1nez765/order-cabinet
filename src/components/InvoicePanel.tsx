import invoicePage from '../assets/invoice-page.webp';
import { paymentText, positionsAcc } from '../domain/stages';
import type { Order, OrderView } from '../domain/types';
import { Money } from './Money';

interface Props {
  order: Order;
  view: OrderView;
}

export function InvoicePanel({ order, view }: Props) {
  const payment = paymentText(view);
  return (
    <section className={`invoice invoice-${view.payment}`} aria-labelledby="invoice-title">
      <div className="invoice-sum">
        <h2 id="invoice-title">{view.totalMayChange || (view.payment === 'early' && view.total !== null) ? 'Предварительный итог' : 'Сумма заказа'}</h2>
        {view.total === null ? (
          <p className="total total-empty">Ещё не посчитана</p>
        ) : (
          <p className="total">
            <Money kopecks={view.total} />
          </p>
        )}
        {view.totalMayChange && view.total !== null && (
          <p className="total-note">
            За {positionsAcc(view.pricedCount)} из {view.totalCount}. Когда подберём остальное, сумма вырастет.
          </p>
        )}
      </div>
      <div className="payment">
        <h3>Оплата</h3>
        <p className="payment-label" key={view.payment}>
          {payment.label}
        </p>
        <p>{payment.text}</p>
      </div>
      {view.payment !== 'none' && order.invoice.filename && (
        <div className="document">
          <a href={`./${order.invoice.filename}`} download={`Счёт ${order.invoice.number}.pdf`}>
            <span className="paper" aria-hidden="true">
              <img src={invoicePage} alt="" decoding="sync" />
              {view.payment === 'paid' && <span className="stamp">Оплачен</span>}
            </span>
            <span className={view.payment === 'due' ? 'button button-primary' : 'button'}>
              {view.payment === 'early' ? 'Предварительный счёт, PDF' : 'Скачать счёт, PDF'}
            </span>
          </a>
          <p className="invoice-note">№ {order.invoice.number}. Учебный документ: банковских реквизитов в нём нет.</p>
        </div>
      )}
      {view.payment !== 'none' && !order.invoice.filename && (
        <div className="document document-missing">
          <p>Это проверочная заявка, счёта к ней нет. Учебный PDF приложен к заявке из задания.</p>
        </div>
      )}
    </section>
  );
}
