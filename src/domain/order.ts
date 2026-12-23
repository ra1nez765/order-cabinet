import { STAGE_INFO } from './stages';
import type { ItemState, ItemView, Order, OrderItem, OrderView, Stage } from './types';

/**
 * Поставщик уточнил то, чего не было в заявке. Сейчас проверяем класс жёсткости трубы (SN):
 * от него зависит, какую нагрузку грунта она выдержит, поэтому молча подставлять его нельзя.
 */
function unrequestedDetail(item: OrderItem): string | null {
  const offered = item.supplierName?.match(/\bSN\d+/)?.[0];
  if (!offered || /\bSN\d+/.test(item.clientName)) return null;
  return `Вы не указали класс жёсткости, предлагаем ${offered}`;
}

/** Предложение есть, только если известны товар и ненулевая цена. Иначе это не «0 ₽», а отсутствие цены. */
const hasOffer = (item: OrderItem) =>
  Boolean(item.supplierName) && (item.unitPriceKopecks ?? 0) > 0 && item.quantity > 0;

/** Минимальный срок в днях: «2-3 рабочих дня после оплаты» → 2. Срок без числа считаем неизвестным. */
const etaDays = (item: OrderItem) => {
  const days = parseInt(item.shippingEta ?? '', 10);
  return Number.isNaN(days) ? Infinity : days;
};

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
      return etaDays(item) === firstEta ? 'shipped' : 'packed';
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
    // Пока заказ не оплачен, решение можно изменить, поэтому и уточнение остаётся на виду.
    hint: stage === 'matching' || stage === 'decision' || stage === 'payment' ? unrequestedDetail(item) : null,
  };
}

/** С какого состояния открыть заявку по данным учётной системы, если в адресе ничего не указано. */
export function stageFromOrder(order: Order): Stage {
  if (order.paymentStatus === 'paid') return 'assembling';
  if (order.processedCount === 0) return 'received';
  return order.processedCount < order.totalCount ? 'matching' : 'decision';
}

/** Всё, что нужно экрану, выводится из заявки и её состояния. Компоненты ничего не считают. */
export function buildOrderView(order: Order, stage: Stage): OrderView {
  const firstEta = Math.min(...order.items.filter(hasOffer).map(etaDays));
  const items = order.items.map((item) => toView(item, stage, firstEta));
  const offers = items.flatMap((item) => (item.offer ? [item.offer] : []));
  return {
    stage,
    items,
    pricedCount: offers.length,
    totalCount: items.length,
    total: offers.length ? offers.reduce((sum, offer) => sum + offer.lineTotal, 0) : null,
    totalMayChange: items.some((item) => item.state === 'searching' || item.state === 'unavailable'),
    // Нечего оценивать, нечего и оплачивать: счёт появляется вместе с первой ценой.
    payment: offers.length ? STAGE_INFO[stage].payment : 'none',
  };
}
