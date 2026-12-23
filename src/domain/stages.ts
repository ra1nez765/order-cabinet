import { formatEta, idList, keepUnits, lowerFirst, plural } from './format';
import type { ItemView, OrderView, PaymentState, Stage } from './types';

/** Шаги на схеме. Оплаты здесь нет намеренно: у неё отдельный статус рядом со счётом. */
export const STEPS = ['Заявка принята', 'Подбор товаров', 'Согласование', 'Сборка', 'Отгрузка'] as const;

interface StageInfo {
  /** Короткое имя для переключателя демонстрации. */
  label: string;
  /** Индекс текущего шага в STEPS; равен длине STEPS, когда пройдены все. */
  step: number;
  /** Текущий шаг ещё не начат, потому что ждёт оплаты. */
  waiting?: boolean;
  /** Нужно ли действие покупателя прямо сейчас. */
  buyerTurn?: boolean;
  payment: PaymentState;
}

export const STAGE_INFO: Record<Stage, StageInfo> = {
  received: { label: 'Заявка принята', step: 0, payment: 'none' },
  matching: { label: 'Идёт подбор', step: 1, payment: 'early' },
  decision: { label: 'Нужно решение', step: 2, payment: 'early', buyerTurn: true },
  payment: { label: 'Ждём оплату', step: 3, payment: 'due', buyerTurn: true, waiting: true },
  assembling: { label: 'Сборка', step: 3, payment: 'paid' },
  shipping: { label: 'Отгрузка', step: 4, payment: 'paid' },
  completed: { label: 'Заказ получен', step: 5, payment: 'paid' },
};

/** Разрешённые переходы. Назад можно только из согласования: покупатель решил ждать. */
export const TRANSITIONS: Record<Stage, readonly Stage[]> = {
  received: ['matching'],
  matching: ['decision'],
  decision: ['payment', 'matching'],
  payment: ['assembling'],
  assembling: ['shipping'],
  shipping: ['completed'],
  completed: [],
};

export const canMove = (from: Stage, to: Stage): boolean => TRANSITIONS[from].includes(to);

export const positions = (count: number): string =>
  `${count}\u00a0${plural(count, 'позиция', 'позиции', 'позиций')}`;

interface StageText {
  title: string;
  turn: string;
  text: string;
  next: string;
}

const nameWithQuantity = (item: ItemView) =>
  `${keepUnits(lowerFirst(item.clientName))} (${item.quantity}\u00a0${item.unit})`;

/** Тексты для покупателя. Количества, номера и сроки берутся из заявки, а не вписаны вручную. */
export function stageText({ stage, items, totalCount }: OrderView): StageText {
  const idle = 'От вас ничего не нужно';
  const offered = items.filter((item) => item.offer);
  const missing = items.filter((item) => !item.offer);
  const missingIds = `№\u00a0${idList(missing)}`;
  const missingNames = missing.map(nameWithQuantity).join(', ');
  const shipped = items.filter((item) => item.state === 'shipped');
  const rest = offered.filter((item) => item.state !== 'shipped');

  switch (stage) {
    case 'received':
      return {
        title: 'Получили вашу заявку',
        turn: idle,
        text: `В ней ${positions(totalCount)}. Менеджер проверит список и начнёт искать товары у поставщиков.`,
        next: 'По каждой строке появятся предложение, цена и срок отгрузки.',
      };
    case 'matching':
      return {
        title: `Подобрали ${positions(offered.length)} из\u00a0${totalCount}`,
        turn: idle,
        text: missing.length
          ? `Ещё ищем: ${missingNames}. Остальные предложения уже можно проверить.`
          : 'Проверяем предложения перед согласованием.',
        next: 'Закончим подбор и попросим вас согласовать состав заказа.',
      };
    case 'decision':
      return missing.length
        ? {
            title: `Решите, ждать ли товар ${missingIds}`,
            turn: 'Нужно ваше решение',
            text: `Предложения пока нет: ${missingNames}. Остальное готово к оформлению.`,
            next: `Если оформить ${positions(offered.length)}, следующим шагом будет оплата счёта. Если ждать, продолжим поиск.`,
          }
        : {
            title: 'Согласуйте состав заказа',
            turn: 'Нужно ваше решение',
            text: 'Подобрали все позиции. Проверьте товары, количество и сроки.',
            next: 'После согласования следующим шагом будет оплата счёта.',
          };
    case 'payment':
      return {
        title: 'Заказ согласован, можно оплачивать',
        turn: 'Оплатите счёт',
        text:
          `В заказе ${positions(offered.length)}, состав и сумма больше не изменятся.` +
          (missing.length ? ` Не вошло: ${missingNames}.` : ''),
        next: 'Когда деньги поступят, начнём сборку. От этого дня считаются сроки отгрузки.',
      };
    case 'assembling':
      return {
        title: 'Оплата получена, собираем заказ',
        turn: idle,
        text: `Сроки отгрузки: ${etaSummary(offered)}.`,
        next: 'Отгрузим первую часть, не дожидаясь остальных позиций.',
      };
    case 'shipping':
      return {
        title: `Отгрузили ${positions(shipped.length)} из\u00a0${offered.length}`,
        turn: idle,
        text: `Ещё собираем товары №\u00a0${idList(rest)}. Срок: ${etaSummary(rest)}.`,
        next: 'Отгрузим оставшееся. При получении сверьте количество со списком ниже.',
      };
    case 'completed':
      return {
        title: 'Заказ получен полностью',
        turn: 'Заявка закрыта',
        text: `Все оплаченные товары у вас: ${positions(offered.length)}. Счёт остаётся в кабинете.`,
        next: missing.length
          ? `Товар ${missingIds} можно заказать отдельной заявкой: ${missingNames}.`
          : 'Если что-то понадобится снова, оформите новую заявку.',
      };
  }
}

/** «7 позиций за 2–3 рабочих дня после оплаты, 2 позиции за 5–7 рабочих дней после оплаты». */
function etaSummary(items: ItemView[]): string {
  const groups = new Map<string, number>();
  for (const { offer } of items) {
    const eta = offer?.eta ? `за ${formatEta(offer.eta)}` : 'срок уточняем';
    groups.set(eta, (groups.get(eta) ?? 0) + 1);
  }
  return [...groups].map(([eta, count]) => `${positions(count)} ${eta}`).join(', ');
}

export function paymentText({ payment, pricedCount }: OrderView): { label: string; text: string } {
  switch (payment) {
    case 'none':
      return { label: 'Счёта пока нет', text: 'Подготовим его, когда появятся цены.' };
    case 'early':
      return {
        label: 'Платить пока рано',
        text: `Можно посмотреть предварительный счёт на ${positions(pricedCount)}. Оплата после согласования.`,
      };
    case 'due':
      return { label: 'Ждёт оплаты', text: `В счёте ${positions(pricedCount)}. Сумма окончательная.` };
    case 'paid':
      return { label: 'Оплачен', text: 'Деньги поступили, доплачивать ничего не нужно.' };
  }
}
