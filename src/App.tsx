import { useState } from 'react';
import data from './data/order.json';
import { DemoBar } from './components/DemoBar';
import { InvoicePanel } from './components/InvoicePanel';
import { ItemsTable } from './components/ItemsTable';
import { PayerDetails } from './components/PayerDetails';
import { StatusHeader } from './components/StatusHeader';
import { buildOrderView, stageFromOrder } from './domain/order';
import { canMove } from './domain/stages';
import type { Order, Stage } from './domain/types';
import { useStage } from './useStage';

const order: Order = data;
const initialStage = stageFromOrder(order);

export function App() {
  const [stage, setStage] = useStage(initialStage);
  /** Последнее решение покупателя. Показываем его только в том состоянии, куда оно привело. */
  const [decision, setDecision] = useState<{ stage: Stage; text: string } | null>(null);
  const view = buildOrderView(order, stage);

  /** При открытии всё видно сразу. Движение появляется с первой смены состояния. */
  const [openedAt] = useState(stage);
  const [moved, setMoved] = useState(false);
  if (!moved && stage !== openedAt) setMoved(true);

  /** Проверяющий может открыть любое состояние. */
  const preview = (next: Stage) => {
    setDecision(null);
    setStage(next);
  };

  /** Покупатель двигает заявку только по разрешённым переходам. */
  const decide = (next: Stage, text: string) => {
    if (!canMove(stage, next)) return;
    setDecision({ stage: next, text });
    setStage(next);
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
