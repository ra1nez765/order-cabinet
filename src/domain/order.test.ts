import { describe, expect, it } from 'vitest';
import data from '../data/order.json';
import { formatEta, formatMoney, keepUnits } from './format';
import { buildOrderView } from './order';
import { canMove, STAGE_INFO, STEPS, stageText, TRANSITIONS } from './stages';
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
    expect(items.filter((item) => item.state === 'assembling').map((item) => item.id)).toEqual([8, 9]);
  });
});

describe('переходы', () => {
  it('нельзя собрать заказ без согласования и оплаты', () => {
    expect(canMove('matching', 'payment')).toBe(false);
    expect(canMove('decision', 'assembling')).toBe(false);
    expect(canMove('payment', 'assembling')).toBe(true);
  });

  it('из согласования можно вернуться к подбору', () => {
    expect(TRANSITIONS.decision).toContain('matching');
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
  const plain = (text: string) => text.replace(/\u00a0/g, ' ');

  it('берут количество и номера из заявки', () => {
    expect(plain(stageText(view('matching')).title)).toBe('Подобрали 9 позиций из 10');
    expect(plain(stageText(view('matching')).text)).toContain('тройник DN160/110 45° (4 шт.)');
    expect(plain(stageText(view('shipping')).title)).toBe('Отгрузили 7 позиций из 9');
    expect(plain(stageText(view('shipping')).text)).toContain('№ 8, 9');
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

describe('форматирование', () => {
  it('показывает рубли и сроки по-русски', () => {
    expect(formatMoney(13_178_600).replace(/\s/g, ' ')).toBe('131 786 ₽');
    expect(formatMoney(12_345).replace(/\s/g, ' ')).toBe('123,45 ₽');
    expect(keepUnits('SN4, 3000 мм')).toBe('SN4, 3000\u00a0мм');
    expect(formatEta('5-7 рабочих дней')).toBe('5–7 рабочих дней');
  });
});
