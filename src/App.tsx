import { useState } from 'react';
import data from './data/order.json';
import { DemoBar } from './components/DemoBar';
import { InvoicePanel } from './components/InvoicePanel';
import { ItemsTable } from './components/ItemsTable';
import { PayerDetails } from './components/PayerDetails';
import { PipeTrack } from './components/PipeTrack';
import { StatusHeader } from './components/StatusHeader';
import { buildOrderView } from './domain/order';
import { canMove, positions } from './domain/stages';
import type { Order, Stage } from './domain/types';
import { useStage } from './useStage';

const order: Order = data;

export function App() {
  const [stage, setStage] = useStage();
  const [notice, setNotice] = useState<string | null>(null);
  const view = buildOrderView(order, stage);

  /** Проверяющий может открыть любое состояние. */
  const preview = (next: Stage) => {
    setNotice(null);
    setStage(next);
  };

  /** Покупатель двигает заявку только по разрешённым переходам. */
  const decide = (next: Stage, message: string) => {
    if (!canMove(stage, next)) return;
    setNotice(message);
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
            notice={notice}
            onConfirm={() => decide('payment', `Решение принято: оформляем ${positions(view.pricedCount)}.`)}
            onWait={() => decide('matching', 'Решение принято: продолжаем поиск.')}
          />
          <InvoicePanel order={order} view={view} />
          <PipeTrack stage={stage} matched={view.pricedCount} total={view.totalCount} />
        </div>
        <ItemsTable view={view} />
        <PayerDetails payer={order.payer} stage={stage} />
      </main>
    </>
  );
}
