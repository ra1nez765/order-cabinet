/** Данные в том виде, в каком их отдаёт учётная система (order.json). Суммы в копейках. */
export interface OrderItem {
  id: number;
  clientName: string;
  supplierName: string | null;
  supplierSku: string | null;
  quantity: number;
  unit: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  shippingEta: string | null;
  status: string;
}

export interface Order {
  number: string;
  paymentStatus: string;
  processedCount: number;
  totalCount: number;
  currency: string;
  totalKopecks: number;
  payer: { name: string; inn: string; kpp: string; address: string; email: string; note: string };
  /** filename: null, если документ ещё не приложен. */
  invoice: { number: string; filename: string | null; note: string };
  items: OrderItem[];
}

/** Состояния заявки. Порядок совпадает с обычным ходом работы. */
export const STAGES = [
  'received',
  'matching',
  'decision',
  'payment',
  'assembling',
  'shipping',
  'completed',
] as const;
export type Stage = (typeof STAGES)[number];

export type PaymentState = 'none' | 'early' | 'due' | 'paid';

export type ItemState =
  | 'queued'
  | 'searching'
  | 'matched'
  | 'unavailable'
  | 'excluded'
  | 'assembling'
  | 'packed'
  | 'shipped'
  | 'delivered';

export interface Offer {
  name: string;
  sku: string;
  unitPrice: number;
  lineTotal: number;
  eta: string | null;
}

export interface ItemView {
  id: number;
  clientName: string;
  quantity: number;
  unit: string;
  state: ItemState;
  /** null, пока предложения нет. Интерфейс обязан показать это словами, а не нулём. */
  offer: Offer | null;
  hint: string | null;
}

export interface OrderView {
  stage: Stage;
  items: ItemView[];
  pricedCount: number;
  totalCount: number;
  /** null, пока не оценена ни одна позиция. */
  total: number | null;
  /** true, если к сумме ещё может добавиться неоценённая позиция. */
  totalMayChange: boolean;
  payment: PaymentState;
}
