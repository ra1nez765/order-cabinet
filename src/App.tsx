import { useEffect, useState } from 'react';
import data from './data/order.json';
import { DemoBar } from './components/DemoBar';
import { InvoicePanel } from './components/InvoicePanel';
import { ItemsTable } from './components/ItemsTable';
import { PayerDetails } from './components/PayerDetails';
import { PhoneBar } from './components/PhoneBar';
import { StatusHeader } from './components/StatusHeader';
import { buildOrderView, stageFromOrder } from './domain/order';
import { canMove } from './domain/stages';
import type { Order, Stage } from './domain/types';
import { useStage } from './useStage';

const order = data as Order;
const openedByDefault = stageFromOrder(order);

export function App() {
  const [stage, go] = useStage(openedByDefault);
  /** Последнее решение покупателя. Показываем его только в том состоянии, куда оно привело. */
  const [decision, setDecision] = useState<{ stage: Stage; text: string } | null>(null);
  const view = buildOrderView(order, stage);

  /** При открытии всё видно сразу. Движение появляется с первой смены состояния. */
  const [openedAt] = useState(stage);
  const [moved, setMoved] = useState(false);
  if (!moved && stage !== openedAt) setMoved(true);

  useEffect(() => {
    document.title = `Заявка № ${order.number} · Кабинет покупателя`;
  }, []);

  /** Проверяющий может открыть любое состояние. */
  const preview = (next: Stage) => {
    setDecision(null);
    go(next);
  };

  /** Покупатель двигает заявку только по разрешённым переходам. */
  const decide = (next: Stage, text: string) => {
    if (!canMove(stage, next)) return;
    setDecision({ stage: next, text });
    go(next);
  };

  return (
    <>
      <DemoBar stage={stage} onChange={preview} />
      <main className={moved ? 'is-live' : undefined}>
        <StatusHeader
          orderNumber={order.number}
          company={order.payer.name}
          view={view}
          notice={decision?.stage === stage ? decision.text : null}
          invoice={order.invoice.filename ? order.invoice : null}
          onDecide={decide}
        />
        <div className="page">
          <InvoicePanel order={order} view={view} />
          <ItemsTable view={view} invoice={order.invoice} onDecide={decide} />
          <PayerDetails payer={order.payer} stage={stage} />
        </div>
        <PhoneBar view={view} invoice={order.invoice} onDecide={decide} />
      </main>
    </>
  );
}
