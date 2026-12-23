import { useState } from 'react';
import data from './data/order.json';
import { DemoBar } from './components/DemoBar';
import { InvoicePanel } from './components/InvoicePanel';
import { ItemsTable } from './components/ItemsTable';
import { PayerDetails } from './components/PayerDetails';
import { PipeTrack } from './components/PipeTrack';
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
      <header className="topbar">
        <span className="brand">Кабинет покупателя</span>
        <span className="topbar-company">{order.payer.name}</span>
      </header>
      <main className="page">
        <div className="overview">
          <StatusHeader
            orderNumber={order.number}
            view={view}
            notice={decision?.stage === stage ? decision.text : null}
            onDecide={decide}
          />
          <InvoicePanel order={order} view={view} />
          <PipeTrack view={view} />
        </div>
        <ItemsTable view={view} />
        <PayerDetails payer={order.payer} stage={stage} />
      </main>
    </>
  );
}
