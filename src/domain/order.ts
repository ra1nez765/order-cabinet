import { STAGE_INFO } from './stages';
import type { ItemState, ItemView, Order, OrderItem, OrderView, Stage } from './types';

/** Расхождения, которые покупателю стоит заметить до согласования. После него подсказка уже не нужна. */
const HINTS: Record<number, string> = {
  8: 'В заявке не указан класс жёсткости. Предложена труба SN4.',
};

const hasOffer = (item: OrderItem) => item.supplierName !== null && item.unitPriceKopecks !== null;

/** Минимальный срок в днях: «2-3 рабочих дня после оплаты» → 2. */
const etaDays = (item: OrderItem) => (item.shippingEta ? parseInt(item.shippingEta, 10) : Infinity);

/** firstEta — самый короткий срок в заявке: такие позиции уезжают первой партией. */
function itemState(item: OrderItem, stage: Stage, firstEta: number): ItemState {
  if (stage === 'received') return 'queued';
  if (!hasOffer(item)) {
    if (stage === 'matching') return 'searching';
    return stage === 'decision' ? 'unavailable' : 'excluded';
  }
  switch (stage) {
    case 'assembling':
      return 'assembling';
    case 'shipping':
      return etaDays(item) === firstEta ? 'shipped' : 'assembling';
    case 'completed':
      return 'delivered';
    default:
      return 'matched';
  }
}

function toView(item: OrderItem, stage: Stage, firstEta: number): ItemView {
  const state = itemState(item, stage, firstEta);
  const showOffer = stage !== 'received' && hasOffer(item);
  return {
    id: item.id,
    clientName: item.clientName,
    quantity: item.quantity,
    unit: item.unit,
    state,
    offer: showOffer
      ? {
          name: item.supplierName!,
          sku: item.supplierSku ?? '',
          unitPrice: item.unitPriceKopecks!,
          lineTotal: item.unitPriceKopecks! * item.quantity,
          eta: item.shippingEta,
        }
      : null,
    hint: stage === 'matching' || stage === 'decision' ? (HINTS[item.id] ?? null) : null,
  };
}

/** Всё, что нужно экрану, выводится из заявки и её состояния. Компоненты ничего не считают. */
export function buildOrderView(order: Order, stage: Stage): OrderView {
  const firstEta = Math.min(...order.items.map(etaDays));
  const items = order.items.map((item) => toView(item, stage, firstEta));
  const offers = items.flatMap((item) => (item.offer ? [item.offer] : []));
  return {
    stage,
    items,
    pricedCount: offers.length,
    totalCount: items.length,
    total: offers.length ? offers.reduce((sum, offer) => sum + offer.lineTotal, 0) : null,
    totalMayChange: items.some((item) => item.state === 'searching' || item.state === 'unavailable'),
    payment: STAGE_INFO[stage].payment,
  };
}
