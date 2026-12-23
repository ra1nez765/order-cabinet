import { describe, expect, it } from 'vitest';
import { buildOrderView } from '../domain/order';
import { ORDER_KEYS, ORDERS } from './orders';
import task from './order.json';

describe('заявки', () => {
  it('заявка из задания показана без изменений', () => {
    expect(ORDERS.task.order).toBe(task);
    expect(buildOrderView(ORDERS.task.order, 'matching').total).toBe(13178600);
  });

  it.each(ORDER_KEYS)('%s: итог и число подобранных совпадают с позициями', (key) => {
    const { order } = ORDERS[key];
    const view = buildOrderView(order, 'matching');
    expect(view.total).toBe(order.totalKopecks);
    expect(view.pricedCount).toBe(order.processedCount);
    expect(view.totalCount).toBe(order.totalCount);
  });
});
