import { formatEta, formatMoney, keepUnits, lowerFirst, plural } from './format';
import type { ItemView, OrderView, PaymentState, Stage } from './types';

/** Шаги на схеме. Оплаты здесь нет намеренно: у неё отдельный статус рядом со счётом. */
export const STEPS = ['Заявка принята', 'Подбор товаров', 'Согласование', 'Сборка', 'Отгрузка'] as const;

interface StageInfo {
  /** Короткое имя для переключателя демонстрации. */
  label: string;
  /** Индекс текущего шага в STEPS; равен длине STEPS, когда пройдены все. */
  step: number;
  /** Текущий шаг ещё не начат: подпись, чего он ждёт. */
  waiting?: string;
  /** Нужно ли действие покупателя прямо сейчас. */
  buyerTurn?: boolean;
  payment: PaymentState;
}

export const STAGE_INFO: Record<Stage, StageInfo> = {
  received: { label: 'Заявка принята', step: 1, waiting: 'Скоро начнём', payment: 'none' },
  matching: { label: 'Идёт подбор', step: 1, payment: 'early' },
  decision: { label: 'Нужно решение', step: 2, payment: 'early', buyerTurn: true },
  payment: { label: 'Ждём оплату', step: 3, payment: 'due', buyerTurn: true, waiting: 'После оплаты' },
  assembling: { label: 'Сборка', step: 3, payment: 'paid' },
  shipping: { label: 'Отгрузка', step: 4, payment: 'paid' },
  completed: { label: 'Заказ получен', step: 5, payment: 'paid' },
};

/** Разрешённые переходы. Решение по составу обратимо, пока не поступили деньги. */
export const TRANSITIONS: Record<Stage, readonly Stage[]> = {
  received: ['matching'],
  matching: ['decision'],
  decision: ['payment', 'matching'],
  payment: ['assembling', 'decision'],
  assembling: ['shipping'],
  shipping: ['completed'],
  completed: [],
};

export const canMove = (from: Stage, to: Stage): boolean => TRANSITIONS[from].includes(to);

/** Кто? Что? «В заказе 21 позиция». */
export const positions = (count: number): string =>
  `${count}\u00a0${plural(count, 'позиция', 'позиции', 'позиций')}`;

/** Кого? Что? «Подобрали 21 позицию». */
export const positionsAcc = (count: number): string =>
  `${count}\u00a0${plural(count, 'позицию', 'позиции', 'позиций')}`;

interface StageText {
  title: string;
  turn: string;
  text: string;
  next: string;
}

/** «труба, отвод и клапан». В названиях есть запятые, поэтому при трёх и более берём точку с запятой. */
function names(items: ItemView[]): string {
  const list = items.map((item) => keepUnits(lowerFirst(item.clientName)));
  return list.length > 2 ? list.join('; ') : list.join(' и ');
}

/** Тексты для покупателя. Количества, названия и сроки берутся из заявки, а не вписаны вручную. */
export function stageText({ stage, items, totalCount, total }: OrderView): StageText {
  const offered = items.filter((item) => item.offer);
  const missing = items.filter((item) => !item.offer);
  const shipped = items.filter((item) => item.state === 'shipped');
  const rest = offered.filter((item) => item.state !== 'shipped');
  const leftOut = `не вошло: ${names(missing)}`;

  switch (stage) {
    case 'received':
      return {
        title: 'Получили вашу заявку',
        turn: 'От вас ничего не нужно',
        text: 'Менеджер проверит список и начнёт искать товары у поставщиков.',
        next: 'По каждой строке появятся предложение, цена и срок отгрузки.',
      };
    case 'matching':
      return {
        title: `Подобрали ${positionsAcc(offered.length)} из\u00a0${totalCount}`,
        turn: 'Можно просто подождать',
        text: !missing.length
          ? 'Проверяем предложения перед согласованием.'
          : total === null
            ? 'Ищем товары у поставщиков.'
            : `${missing.length === 1 ? 'Последнюю' : 'Остальные'} ещё ищем. Найденные уже в\u00a0списке, пока на\u00a0${formatMoney(total)}.`,
        next: 'Закончим подбор и попросим вас согласовать состав заказа.',
      };
    case 'decision':
      if (!offered.length) {
        return {
          title: 'Пока не нашли ни одного товара',
          turn: 'Нужно ваше решение',
          text: 'Оформить пока нечего. Можно продолжить поиск.',
          next: 'Как только появится предложение, покажем его в этом списке.',
        };
      }
      return missing.length
        ? {
            title: `Оформить ${positionsAcc(offered.length)} или подождать остальное?`,
            turn: 'Нужно ваше решение',
            text: 'Не на всё есть предложение. То, что уже подобрано, можно заказать сейчас.',
            next: 'После оформления откроем счёт к оплате. Решение можно изменить, пока он не оплачен.',
          }
        : {
            title: 'Согласуйте состав заказа',
            turn: 'Нужно ваше решение',
            text: 'Подобрали все позиции. Проверьте товары, количество и сроки.',
            next: 'После согласования откроем счёт к оплате.',
          };
    case 'payment':
      return {
        title: 'Заказ согласован, можно оплачивать',
        turn: 'Оплатите счёт',
        text: `К оплате ${formatMoney(total ?? 0)} за ${positionsAcc(offered.length)}.` + (missing.length ? ` В заказ ${leftOut}.` : ''),
        next: 'Когда деньги поступят, начнём сборку. Сроки отгрузки считаем со дня оплаты.',
      };
    case 'assembling':
      return {
        title: 'Оплата получена, собираем заказ',
        turn: 'От вас ничего не нужно',
        text: `Срок со дня оплаты: ${etaSummary(offered)}.`,
        next: new Set(offered.map((item) => item.offer?.eta)).size > 1 ? 'Отгрузим заказ. Сроки у позиций разные, поэтому он может прийти частями.' : 'Отгрузим заказ.',
      };
    case 'shipping':
      if (!rest.length) {
        return {
          title: 'Отгрузили весь заказ',
          turn: 'От вас ничего не нужно',
          text: `В пути ${positions(shipped.length)}.`,
          next: 'При получении сверьте количество со списком ниже.',
        };
      }
      return {
        title: `Отгрузили ${positionsAcc(shipped.length)} из\u00a0${offered.length}`,
        turn: 'От вас ничего не нужно',
        text: `Ждут отгрузки: ${names(rest)}. Срок со дня оплаты: ${etaSummary(rest)}.`,
        next: 'Отгрузим оставшееся. При получении сверьте количество со списком ниже.',
      };
    case 'completed':
      return {
        title: `Вы получили заказ: ${positions(offered.length)}`,
        turn: 'Заказ выполнен',
        text: 'Счёт остаётся в кабинете, его можно скачать в любой момент.',
        next: missing.length
          ? `В этот заказ ${leftOut}. Если всё ещё нужно, оформите новую заявку.`
          : 'Если что-то понадобится снова, оформите новую заявку.',
      };
  }
}

/** «7 позиций за 2–3 рабочих дня, 2 позиции за 5–7 рабочих дней». Один общий срок пишем без количества. */
function etaSummary(items: ItemView[]): string {
  const groups = new Map<string, number>();
  for (const { offer } of items) {
    if (!offer?.eta) continue;
    const eta = formatEta(offer.eta).replace(/ после оплаты$/, '');
    groups.set(eta, (groups.get(eta) ?? 0) + 1);
  }
  if (groups.size === 0) return 'уточняем';
  const known = [...groups.values()].reduce((sum, count) => sum + count, 0);
  if (groups.size === 1 && known === items.length) return [...groups.keys()][0];
  const list = [...groups].map(([eta, count]) => `${positions(count)} за ${eta}`).join(', ');
  return known < items.length ? `${list}, остальное уточняем` : list;
}

export function paymentText({ payment, pricedCount }: OrderView): { label: string; text: string } {
  switch (payment) {
    case 'none':
      return { label: 'Счёта пока нет', text: 'Подготовим его, когда появятся цены.' };
    case 'early':
      return {
        label: 'Платить пока рано',
        text: `Счёт на ${positionsAcc(pricedCount)} предварительный. Оплата после согласования.`,
      };
    case 'due':
      return { label: 'Ждёт оплаты', text: `В счёте ${positions(pricedCount)}. Скачайте его, чтобы оплатить.` };
    case 'paid':
      return { label: 'Оплачен', text: 'Деньги поступили, доплачивать ничего не нужно.' };
  }
}
