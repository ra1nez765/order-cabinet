import { describe, expect, it } from 'vitest';
import data from '../data/order.json';
import { buildOrderView } from '../domain/order';
import { STAGES } from '../domain/types';
import { assemble } from './assembly';
import { fitCamera, FRAME, outline, project, viewOf } from './camera';
import { readPart } from './catalog';

const lists = [1, 3, 10, 22].map((count) =>
  Array.from({ length: count }, (_, i) => readPart(i + 1, data.items[i % data.items.length].clientName)),
);

describe('кадр', () => {
  it.each(STAGES)('%s: при любом списке и любом повороте все детали в кадре', (stage) => {
    const states = buildOrderView(data, stage).items;
    const stateOf = (id: number) => states[(id - 1) % states.length].state;
    for (const parts of lists) {
      const points = outline(assemble(parts), stage, stateOf, 0.1);
      const { azimuth, elevation } = viewOf(stage);
      for (const turn of [-50, 0, 50]) {
        const camera = fitCamera(points, azimuth + turn, elevation);
        for (const [point] of points) {
          const [x, y] = project(camera, point);
          expect(x).toBeGreaterThan(FRAME.left);
          expect(x).toBeLessThan(1 - FRAME.right);
          expect(y).toBeGreaterThan(FRAME.top);
          expect(y).toBeLessThan(1 - FRAME.bottom);
        }
      }
    }
  });

  it('пустая схема не ломает камеру', () => {
    expect(fitCamera([], 0, 40).position.every(Number.isFinite)).toBe(true);
  });
});
