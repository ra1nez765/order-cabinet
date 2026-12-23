import type { Order, OrderItem } from '../domain/types';
import task from './order.json';

/**
 * Первая заявка — из задания, без изменений. Две другие придуманы, чтобы проверить страницу на другом списке:
 * коротком, где всё найдено, и длинном, где нескольких позиций не хватает.
 */
type Row = [client: string, supplier: string | null, quantity: number, unit: string, kopecks: number | null, eta: string | null];

const FAST = '2-3 рабочих дня после оплаты';
const SLOW = '5-7 рабочих дней после оплаты';

function sample(number: string, rows: Row[]): Order {
  const items = rows.map(([clientName, supplierName, quantity, unit, unitPriceKopecks, shippingEta], index): OrderItem => ({
    id: index + 1,
    clientName,
    supplierName,
    supplierSku: supplierName && `TEST-${String(index + 1).padStart(3, '0')}`,
    quantity,
    unit,
    unitPriceKopecks,
    lineTotalKopecks: unitPriceKopecks && unitPriceKopecks * quantity,
    shippingEta,
    status: supplierName ? 'matched' : 'pending',
  }));
  return {
    number,
    paymentStatus: 'unpaid',
    processedCount: items.filter((item) => item.supplierName).length,
    totalCount: items.length,
    currency: 'RUB',
    totalKopecks: items.reduce((sum, item) => sum + (item.lineTotalKopecks ?? 0), 0),
    payer: task.payer,
    invoice: { number: `DEMO-${number}`, filename: null, note: '' },
    items,
  };
}

const short = sample('853941', [
  ['Труба Ду110, 2 м', 'Труба ПВХ для наружной канализации DN110 SN4, 2000 мм', 6, 'шт.', 139000, FAST],
  ['Отвод DN110 45°', 'Отвод ПВХ для наружной канализации DN110, 45°', 4, 'шт.', 24500, FAST],
  ['Заглушка DN110', 'Заглушка ПВХ для наружной канализации DN110', 1, 'шт.', 15800, FAST],
  ['Смазка для монтажа', 'Смазка силиконовая для раструбных труб, 250 г', 2, 'шт.', 38000, FAST],
]);

const long = sample('853957', [
  ['Труба НПВХ SN4 Ду110, 3 м', 'Труба ПВХ для наружной канализации DN110 SN4, 3000 мм', 24, 'шт.', 203800, FAST],
  ['Труба НПВХ SN4 Ду110, 1 м', 'Труба ПВХ для наружной канализации DN110 SN4, 1000 мм', 10, 'шт.', 79000, FAST],
  ['Труба НПВХ SN4 Ду110, 2 м', 'Труба ПВХ для наружной канализации DN110 SN4, 2000 мм', 16, 'шт.', 139000, FAST],
  ['Труба DN160 SN4, 3 м', 'Труба ПВХ для наружной канализации DN160 SN4, 3000 мм', 12, 'шт.', 431000, SLOW],
  ['Труба DN160 SN4, 2 м', 'Труба ПВХ для наружной канализации DN160 SN4, 2000 мм', 6, 'шт.', 296000, SLOW],
  ['Отвод DN110 87°', 'Отвод ПВХ для наружной канализации DN110, 87°', 8, 'шт.', 26500, FAST],
  ['Отвод DN110 45°', 'Отвод ПВХ для наружной канализации DN110, 45°', 14, 'шт.', 24500, FAST],
  ['Отвод DN160 45°', null, 4, 'шт.', null, null],
  ['Тройник DN110 45°', 'Тройник ПВХ для наружной канализации DN110, 45°', 5, 'шт.', 57500, FAST],
  ['Тройник DN160/110 45°', 'Тройник ПВХ для наружной канализации DN160/110, 45°', 5, 'шт.', 118000, FAST],
  ['Муфта DN110', 'Муфта ПВХ соединительная для наружной канализации DN110', 10, 'шт.', 23500, FAST],
  ['Муфта DN160', 'Муфта ПВХ соединительная для наружной канализации DN160', 4, 'шт.', 49500, FAST],
  ['Заглушка DN110', 'Заглушка ПВХ для наружной канализации DN110', 6, 'шт.', 15800, FAST],
  ['Клапан обратный DN160', null, 1, 'шт.', null, null],
  ['Переход DN160/110', 'Переход ПВХ эксцентрический DN160/110', 3, 'шт.', 47500, SLOW],
  ['Смазка для монтажа', 'Смазка силиконовая для раструбных труб, 250 г', 6, 'шт.', 38000, FAST],
]);

export const ORDERS = {
  task: { label: 'Из задания, 10 позиций', order: task as Order },
  short: { label: 'Короткая, 4 позиции', order: short },
  long: { label: 'Длинная, 16 позиций', order: long },
} as const;
export type OrderKey = keyof typeof ORDERS;
export const ORDER_KEYS = Object.keys(ORDERS) as OrderKey[];
