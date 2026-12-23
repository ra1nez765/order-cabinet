import { describe, expect, it } from 'vitest';
import data from '../data/order.json';
import { STAGES } from '../domain/types';
import { LAYERS, ORDER, picture, place, spriteOf } from './layout';

describe('схема заказа', () => {
  const ids = data.items.map((item) => item.id);

  it('у каждой позиции заявки есть деталь, и каждая рисуется один раз', () => {
    const sorted = (list: number[]) => [...list].sort((a, b) => a - b);
    expect(sorted(ORDER)).toEqual(ids);
    expect(sorted(LAYERS.filter((layer) => !layer.front).map((layer) => layer.id))).toEqual(ids);
    for (const id of ids) {
      expect(spriteOf(id)).toBeDefined();
      for (const kind of ['part', 'blank', 'shadow'] as const) expect(picture(kind, id)).toMatch(/webp/);
    }
  });

  it('труба лежит между двумя слоями раструба, в который входит', () => {
    const at = (id: number, front?: true) => LAYERS.findIndex((layer) => layer.id === id && layer.front === front);
    for (const [pipe, socket] of [[2, 4], [4, 5], [5, 6], [9, 3], [8, 10]]) {
      expect(spriteOf(socket)!.mouth).toBeDefined();
      expect(at(pipe)).toBeGreaterThan(at(socket));
      expect(at(pipe)).toBeLessThan(at(socket, true));
    }
  });

  it('полученный заказ собран: ни одна деталь не сдвинута', () => {
    for (const id of ids) expect(place(id, 'completed', 'delivered').map(Math.abs)).toEqual([0, 0]);
  });

  it('от подбора к сборке детали только сближаются', () => {
    const spread = (stage: (typeof STAGES)[number]) =>
      ids.reduce((sum, id) => sum + Math.hypot(...place(id, stage, 'matched')), 0);
    const path = STAGES.map(spread);
    expect(path).toEqual([...path].sort((a, b) => b - a));
  });

  it('незнакомая позиция не ломает схему', () => {
    expect(spriteOf(99)).toBeUndefined();
    expect(place(99, 'matching', 'matched').map(Math.abs)).toEqual([0, 0]);
  });
});
