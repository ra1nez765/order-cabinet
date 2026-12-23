import { useEffect, useState } from 'react';
import { ORDERS, type OrderKey } from './data/orders';
import { DemoBar } from './components/DemoBar';
import { InvoicePanel } from './components/InvoicePanel';
import { ItemsTable } from './components/ItemsTable';
import { PayerDetails } from './components/PayerDetails';
import { StatusHeader } from './components/StatusHeader';
import { buildOrderView, stageFromOrder } from './domain/order';
import { canMove } from './domain/stages';
import type { Stage } from './domain/types';
import { useAddress } from './useAddress';

const defaultStage = (key: OrderKey): Stage => stageFromOrder(ORDERS[key].order);

export function App() {
  const [{ order: orderKey, stage }, go] = useAddress(defaultStage);
  const { order } = ORDERS[orderKey];
  /** Последнее решение покупателя. Показываем его только в том состоянии, куда оно привело. */
  const [decision, setDecision] = useState<{ stage: Stage; text: string } | null>(null);
  const view = buildOrderView(order, stage);

  /** При открытии всё видно сразу. Движение появляется с первой смены состояния. */
  const place = `${orderKey} ${stage}`;
  const [openedAt] = useState(place);
  const [moved, setMoved] = useState(false);
  if (!moved && place !== openedAt) setMoved(true);

  useEffect(() => {
    document.title = `Заявка № ${order.number} · Кабинет покупателя`;
  }, [order.number]);

  /** Проверяющий может открыть любое состояние и другую заявку. */
  const preview = (change: { stage?: Stage; order?: OrderKey }) => {
    setDecision(null);
    go(change);
  };

  /** Покупатель двигает заявку только по разрешённым переходам. */
  const decide = (next: Stage, text: string) => {
    if (!canMove(stage, next)) return;
    setDecision({ stage: next, text });
    go({ stage: next });
  };

  return (
    <>
      <DemoBar stage={stage} order={orderKey} onChange={preview} />
      <main className={moved ? 'is-live' : undefined}>
        <StatusHeader
          orderNumber={order.number}
          company={order.payer.name}
          view={view}
          stills={orderKey === 'task'}
          notice={decision?.stage === stage ? decision.text : null}
          invoice={order.invoice.filename ? order.invoice : null}
          onDecide={decide}
        />
        <div className="page">
          <InvoicePanel order={order} view={view} />
          <ItemsTable view={view} />
          <PayerDetails payer={order.payer} stage={stage} />
        </div>
      </main>
    </>
  );
}
