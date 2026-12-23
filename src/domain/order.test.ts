import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import data from '../data/order.json';
import { formatEta, formatMoney, keepUnits } from './format';
import { buildOrderView, stageFromOrder } from './order';
import { canMove, positions, positionsAcc, STAGE_INFO, STEPS, stageText, TRANSITIONS } from './stages';
import { STAGES, type Order } from './types';

const order: Order = data;
const view = (stage: (typeof STAGES)[number]) => buildOrderView(order, stage);

describe('исходные данные', () => {
  it('сумма строки равна цене, умноженной на количество', () => {
    for (const item of order.items) {
      if (item.unitPriceKopecks === null) continue;
      expect(item.unitPriceKopecks * item.quantity).toBe(item.lineTotalKopecks);
    }
  });
});

describe('согласованность с учётной системой', () => {
  it('заявка открывается в состоянии из данных', () => {
    expect(stageFromOrder(order)).toBe('matching');
    expect(stageFromOrder({ ...order, processedCount: 0 })).toBe('received');
    expect(stageFromOrder({ ...order, processedCount: 10 })).toBe('decision');
    expect(stageFromOrder({ ...order, paymentStatus: 'paid' })).toBe('assembling');
  });

  it('счётчики заявки совпадают со строками', () => {
    expect(view('matching').pricedCount).toBe(order.processedCount);
    expect(view('matching').totalCount).toBe(order.totalCount);
  });

  it('файл счёта лежит в сборке под именем из заявки', () => {
    expect(existsSync(`public/${order.invoice.filename}`)).toBe(true);
  });
});

describe('уточнения поставщика', () => {
  it('отмечает только класс жёсткости, которого не было в заявке', () => {
    const hinted = view('decision').items.filter((item) => item.hint);
    expect(hinted.map((item) => item.id)).toEqual([8]);
    expect(hinted[0].hint).toContain('SN4');
    expect(view('payment').items.find((item) => item.hint)?.id).toBe(8);
    expect(view('assembling').items.some((item) => item.hint)).toBe(false);
  });
});

describe('итог', () => {
  it('во всех состояниях с ценами равен 131 786 ₽', () => {
    for (const stage of STAGES.slice(1)) {
      expect(view(stage).total).toBe(13_178_600);
      expect(view(stage).total).toBe(order.totalKopecks);
      expect(view(stage).pricedCount).toBe(9);
    }
  });

  it('до подбора отсутствует, а не равен нулю', () => {
    expect(view('received').total).toBeNull();
  });

  it('может измениться только до согласования', () => {
    expect(STAGES.filter((stage) => view(stage).totalMayChange)).toEqual(['matching', 'decision']);
  });
});

describe('позиция без предложения', () => {
  it('никогда не получает цену', () => {
    for (const stage of STAGES) expect(view(stage).items[9].offer).toBeNull();
  });

  it('меняет статус вместе с заявкой', () => {
    expect(STAGES.map((stage) => view(stage).items[9].state)).toEqual([
      'queued', 'searching', 'unavailable', 'excluded', 'excluded', 'excluded', 'excluded',
    ]);
  });
});

describe('отгрузка', () => {
  it('первой партией уезжают 7 позиций с коротким сроком', () => {
    const { items } = view('shipping');
    expect(items.filter((item) => item.state === 'shipped')).toHaveLength(7);
    expect(items.filter((item) => item.state === 'packed').map((item) => item.id)).toEqual([8, 9]);
  });
});

describe('переходы', () => {
  it('нельзя собрать заказ без согласования и оплаты', () => {
    expect(canMove('matching', 'payment')).toBe(false);
    expect(canMove('decision', 'assembling')).toBe(false);
    expect(canMove('payment', 'assembling')).toBe(true);
  });

  it('решение по составу можно изменить до оплаты, но не после', () => {
    expect(canMove('decision', 'matching')).toBe(true);
    expect(canMove('payment', 'decision')).toBe(true);
    for (const stage of ['assembling', 'shipping', 'completed'] as const) {
      expect(TRANSITIONS[stage]).not.toContain('decision');
    }
  });

  it('оплата не начинается раньше согласования, а сборка раньше оплаты', () => {
    for (const stage of STAGES) {
      const { payment, step, waiting } = STAGE_INFO[stage];
      if (payment === 'due' || payment === 'paid') expect(step).toBeGreaterThanOrEqual(3);
      if (step >= 3 && !waiting) expect(payment).toBe('paid');
      expect(step).toBeLessThanOrEqual(STEPS.length);
    }
  });
});

describe('тексты для покупателя', () => {
  const plain = (text: string) => text.replace(/\u00a0/g, ' ').replace(/\u2060/g, '');

  it('берут количество и номера из заявки', () => {
    expect(plain(stageText(view('matching')).title)).toBe('Подобрали 9 позиций из 10');
    expect(plain(stageText(view('matching')).text)).toContain('Последнюю ещё ищем. Найденные уже в списке, пока на 131 786 ₽');
    expect(plain(stageText(view('shipping')).title)).toBe('Отгрузили 7 позиций из 9');
    expect(plain(stageText(view('shipping')).text)).toBe('Ждут отгрузки: труба DN160, 3 м и клапан обратный DN110. Срок со дня оплаты: 5–7 рабочих дней.');
  });

  it('меняются, если последнюю позицию подобрали до согласования', () => {
    const items = order.items.map((item) =>
      item.id === 10
        ? { ...item, supplierName: 'Тестовый тройник', supplierSku: 'TEST', unitPriceKopecks: 100, shippingEta: '2-3 рабочих дня после оплаты' }
        : item,
    );
    const full = buildOrderView({ ...order, items }, 'decision');
    expect(full.total).toBe(13_178_600 + 400);
    expect(full.totalMayChange).toBe(false);
    expect(stageText(full).title).toBe('Согласуйте состав заказа');
  });
});

describe('другие данные', () => {
  const plain = (text: string) => text.replace(/\u00a0/g, ' ').replace(/\u2060/g, '');
  const withItems = (change: (item: Order['items'][number]) => object) =>
    ({ ...order, items: order.items.map((item) => ({ ...item, ...change(item) })) }) as Order;
  const variants: Record<string, Order> = {
    'нет ни одного предложения': withItems(() => ({ supplierName: null, unitPriceKopecks: null, shippingEta: null })),
    'сроки неизвестны': withItems(() => ({ shippingEta: null })),
    'один общий срок': withItems(() => ({ shippingEta: '2-3 рабочих дня после оплаты' })),
    'срок без числа': withItems((item) => (item.id === 1 ? { shippingEta: 'в наличии' } : {})),
    'нулевая цена': withItems((item) => (item.id === 1 ? { unitPriceKopecks: 0 } : {})),
    'одна позиция': { ...order, items: order.items.slice(0, 1) },
    'пустая заявка': { ...order, items: [] },
  };

  it.each(Object.entries(variants))('%s: в текстах нет пустых и сломанных значений', (_, data) => {
    for (const stage of STAGES) {
      const current = buildOrderView(data, stage);
      const text = plain(Object.values(stageText(current)).join(' '));
      expect(text).not.toMatch(/NaN|undefined|null|Infinity|: \.|\s{2}/);
      if (current.total !== null) expect(current.total).toBeGreaterThan(0);
    }
  });

  it('без единой цены нет ни счёта, ни оплаты', () => {
    for (const stage of STAGES) {
      expect(buildOrderView(variants['нет ни одного предложения'], stage).payment).toBe('none');
    }
  });

  it('неизвестные сроки названы один раз и понятно', () => {
    expect(plain(stageText(buildOrderView(variants['сроки неизвестны'], 'assembling')).text)).toBe('Срок со дня оплаты: уточняем.');
    const partly = withItems((item) => (item.id === 9 ? { shippingEta: null } : {}));
    expect(plain(stageText(buildOrderView(partly, 'assembling')).text)).toBe(
      'Срок со дня оплаты: 7 позиций за 2–3 рабочих дня, 1 позиция за 5–7 рабочих дней, остальное уточняем.',
    );
  });

  it('срок без числа не ломает первую партию', () => {
    const { items } = buildOrderView(variants['срок без числа'], 'shipping');
    expect(items.filter((item) => item.state === 'shipped')).toHaveLength(6);
  });

  it('нулевая цена считается отсутствием цены', () => {
    expect(buildOrderView(variants['нулевая цена'], 'matching').items[0].offer).toBeNull();
  });

  it('склоняет количество', () => {
    expect(plain(positionsAcc(21))).toBe('21 позицию');
    expect(plain(positionsAcc(2))).toBe('2 позиции');
    expect(plain(positions(11))).toBe('11 позиций');
  });
});

describe('форматирование', () => {
  it('показывает рубли и сроки по-русски', () => {
    expect(formatMoney(13_178_600).replace(/\s/g, ' ')).toBe('131 786 ₽');
    expect(formatMoney(12_345).replace(/\s/g, ' ')).toBe('123,45 ₽');
    expect(keepUnits('SN4, 3000 мм')).toBe('SN4, 3000\u00a0мм');
    expect(formatEta('5-7 рабочих дней')).toBe('5\u2060–\u20607 рабочих дней');
  });
});
