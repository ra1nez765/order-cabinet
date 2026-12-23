import { describe, expect, it } from 'vitest';
import data from '../data/order.json';
import { assemble, MAX_PIECES, portOf, spineOf } from './assembly';
import { readPart, type Part } from './catalog';

const task = data.items.map((item) => readPart(item.id, item.clientName));
const pairs = (parts: Part[], aside?: Set<number>) =>
  assemble(parts, aside).joints.map(({ socket, spigot }) => [socket, spigot].sort((a, b) => a - b).join('-')).sort();

describe('название → деталь', () => {
  it.each([
    ['Труба НПВХ для наружной канализации SN4 Ду110, 3 м', { kind: 'pipe', dn: 110, length: 3 }],
    ['Труба ПВХ Sinikon DN110×3,2 SN4, 3000 мм', { kind: 'pipe', dn: 110, length: 3 }],
    ['Отвод DN110 87°', { kind: 'elbow', dn: 110, angle: 87 }],
    ['Отвод 160х45°', { kind: 'elbow', dn: 160, angle: 45 }],
    ['Тройник DN160/110 45°', { kind: 'tee', dn: 160, dn2: 110, angle: 45 }],
    ['Тройник 110х110х87°', { kind: 'tee', dn: 110, dn2: 110, angle: 87 }],
    ['Клапан обратный DN110', { kind: 'valve', dn: 110 }],
    ['Переход эксцентрический DN160/110', { kind: 'reducer', dn: 160, dn2: 110 }],
    ['Заглушка для трубы Ду50', { kind: 'cap', dn: 50 }],
    ['Труба канализационная 160 мм 2 м', { kind: 'pipe', dn: 160, length: 2 }],
    ['Труба DN160, 3 м', { kind: 'pipe', dn: 160, length: 3 }],
    ['Труба 160, 3 м', { kind: 'pipe', dn: 160, length: 3 }],
    ['Труба ПВХ 110 мм', { kind: 'pipe', dn: 110, length: 2 }],
    ['Труба ПНД ПЭ100 110х6,6 SDR17', { kind: 'pipe', dn: 110 }],
    ['Труба ПЭ 80 160х9,5 SDR17', { kind: 'pipe', dn: 160 }],
    ['Труба DN110x3.2 SN8 3000 мм', { kind: 'pipe', dn: 110, length: 3 }],
    ['Отвод 110х45', { kind: 'elbow', dn: 110, angle: 45 }],
    ['Тройник 160х110х87', { kind: 'tee', dn: 160, dn2: 110, angle: 87 }],
    ['Tруба DN110', { kind: 'pipe', dn: 110 }],
    ['Отвoд DN110 45°', { kind: 'elbow', angle: 45 }],
    ['Труба Дy160', { kind: 'pipe', dn: 160 }],
    ['Труба в комплекте с муфтой DN110', { kind: 'pipe', dn: 110 }],
    ['Хомут для трубы DN110', { kind: 'box' }],
    ['Муфта переходная 110х50', { kind: 'reducer', dn: 110, dn2: 50 }],
    [`Труба DN${'9'.repeat(20000)}`, { kind: 'pipe', dn: 110 }],
    ['Смазка силиконовая, 250 г', { kind: 'box' }],
    ['<img src=x onerror=alert(1)>', { kind: 'box' }],
    ['', { kind: 'box', dn: 110 }],
  ])('%s', (name, expected) => {
    expect(readPart(1, name)).toMatchObject(expected);
  });
});

describe('схема из учебной заявки', () => {
  it('собирается в одну линию: все десять деталей соединены', () => {
    expect(pairs(task)).toEqual(['1-6', '1-9', '2-4', '3-9', '4-5', '5-6', '5-7', '3-10', '8-10'].sort());
  });

  it('без тройника линия перестраивается, а сам он лежит отдельно', () => {
    const joints = pairs(task, new Set([10]));
    expect(joints).toHaveLength(7);
    expect(joints.join()).not.toContain('10');
  });

  it('в каждом стыке гладкий конец входит в раструб, а не проходит мимо', () => {
    const { pieces, joints } = assemble(task);
    for (const joint of joints) {
      const ports = (id: number) => {
        const piece = pieces.find((candidate) => candidate.id === id)!;
        const { inlet, outlet, branch } = piece.shape;
        return [inlet, outlet, branch].flatMap((port) => (port ? [portOf(piece, port)] : []));
      };
      const near = (id: number, gender: string) =>
        Math.min(...ports(id).filter((port) => port.gender === gender).map((port) => Math.hypot(port.x - joint.x, port.y - joint.y)));
      expect(near(joint.socket, 'socket')).toBeLessThan(1e-6);
      expect(near(joint.spigot, 'spigot')).toBeGreaterThan(0.02);
      expect(near(joint.spigot, 'spigot')).toBeLessThan(0.08);
    }
  });
});

describe('любой другой список', () => {
  const NAMES = [
    'Труба DN110, 3 м', 'Труба DN50, 1 м', 'Труба DN160, 6 м', 'Отвод DN110 45°', 'Отвод DN110 87°', 'Отвод DN50 45°', 'Тройник DN110 45°',
    'Тройник DN160/110 45°', 'Тройник DN110/50 87°', 'Муфта DN110', 'Муфта DN160', 'Заглушка DN110', 'Клапан обратный DN110', 'Переход DN160/110',
    'Переход DN110/50', 'Смазка силиконовая', 'Хомут',
  ];
  /** Простой повторяемый генератор: одни и те же «случайные» заявки при каждом запуске. */
  const orders = Array.from({ length: 120 }, (_, seed) => {
    let value = seed * 7919 + 13;
    const next = (limit: number) => (value = (value * 48271) % 2147483647) % limit;
    return Array.from({ length: 1 + next(18) }, (_, i) => readPart(i + 1, NAMES[next(NAMES.length)]));
  });

  it('каждая деталь на схеме ровно одна, координаты конечные', () => {
    for (const parts of orders) {
      const { pieces } = assemble(parts);
      expect(pieces.map(({ id }) => id).sort((a, b) => a - b)).toEqual(parts.map(({ id }) => id));
      expect(pieces.flatMap((piece) => [piece.x, piece.y, piece.heading, ...piece.apart]).every(Number.isFinite)).toBe(true);
    }
  });

  it('детали, которые не соединены, не лежат друг на друге', () => {
    for (const parts of orders) {
      const { pieces, joints } = assemble(parts);
      // Соседи и соседи соседей стоят на одной оси вплотную, их расстояние проверяют стыки.
      const near = (id: number) => joints.flatMap(({ socket, spigot }) => (socket === id ? [spigot] : spigot === id ? [socket] : []));
      for (const a of pieces) {
        for (const b of pieces) {
          if (a.id >= b.id || [a.id, ...near(a.id)].some((id) => near(b.id).includes(id))) continue;
          // Детали на одной оси сравниваем по длине, остальные по расстоянию между осями.
          const along = (piece: typeof a) => spineOf(piece).map(([x, y]) => x * Math.cos(a.heading) + y * Math.sin(a.heading));
          const across = (a.x - b.x) * Math.sin(a.heading) - (a.y - b.y) * Math.cos(a.heading);
          if (Math.abs(across) < 0.01 && (Math.min(...along(a)) > Math.max(...along(b)) || Math.max(...along(a)) < Math.min(...along(b)))) continue;
          const gap = Math.min(
            ...spineOf(a).flatMap(([ax, ay, ar]) => spineOf(b).map(([bx, by, br]) => Math.hypot(ax - bx, ay - by) - ar - br)),
          );
          expect(gap, JSON.stringify([parts.map((p) => `${p.id}:${p.kind}${p.dn}/${p.dn2}/${p.angle}`).join(' '), a.id, b.id, joints.map((j) => `${j.socket}<${j.spigot}`)])).toBeGreaterThan(0);
        }
      }
    }
  });

  it('самые тяжёлые списки считаются быстро', () => {
    for (const name of ['Тройник DN160/110 45°', 'Отвод DN110 87°', 'Клапан DN200']) {
      const parts = Array.from({ length: 24 }, (_, i) => readPart(i + 1, name));
      assemble(parts);
      const start = performance.now();
      assemble(parts);
      expect(performance.now() - start, name).toBeLessThan(150);
    }
  });

  it('пустой и очень длинный список не ломают схему', () => {
    expect(assemble([])).toEqual({ pieces: [], joints: [], hidden: 0 });
    const long = Array.from({ length: 60 }, (_, i) => readPart(i + 1, NAMES[i % NAMES.length]));
    const { pieces, hidden } = assemble(long);
    expect(pieces).toHaveLength(MAX_PIECES);
    expect(hidden).toBe(60 - MAX_PIECES);
  });

  it('труба не разворачивается, когда её сосед не вошёл в заказ', () => {
    const headingOf = (aside?: Set<number>) => assemble(task, aside).pieces.find((piece) => piece.id === 8)!.heading;
    expect(headingOf(new Set([10]))).toBeCloseTo(headingOf());
  });
});
