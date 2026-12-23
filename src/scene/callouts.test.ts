import { describe, expect, it } from 'vitest';
import { placeCallouts, type Box } from './callouts';

const frame: Box = { left: 0, top: 0, right: 900, bottom: 480 };
const hit = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('подписи на схеме', () => {
  it('не накладываются друг на друга, на текст и на детали и не выходят из кадра', () => {
    const text: Box = { left: 0, top: 0, right: 300, bottom: 200 };
    const parts = Array.from({ length: 30 }, (_, i) => ({ id: 1 + (i % 3), x: 330 + i * 18, y: 230 - i * 4, radius: 22 }));
    const boxes = placeCallouts(
      [1, 2, 3].map((id) => ({ own: id, width: 220, height: 70, pin: [420 + id * 110, 220 - id * 24] as const })),
      parts,
      frame,
      [text],
    );
    expect(boxes).toHaveLength(3);
    boxes.forEach((box, i) => {
      expect(hit(box, text)).toBe(false);
      expect(parts.some(({ x, y, radius }) => hit(box, { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius }))).toBe(false);
      expect(box.left >= 0 && box.right <= frame.right && box.top >= 0 && box.bottom <= frame.bottom).toBe(true);
      boxes.slice(i + 1).forEach((other) => expect(hit(box, other)).toBe(false));
    });
  });

  it('без подписей ничего не считает', () => {
    expect(placeCallouts([], [], frame, [])).toEqual([]);
  });
});
