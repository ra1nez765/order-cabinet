import type { Part } from './catalog';

/**
 * Размеры деталей в условных единицах сцены: пропорции узнаваемые, но не чертёжные
 * (трёхметровая труба в настоящем масштабе была бы тонкой ниткой).
 * Деталь лежит вдоль своей оси X: вход в начале координат, движение вправо.
 */
export type Gender = 'socket' | 'spigot';

export interface Port {
  x: number;
  y: number;
  /** Куда идёт труба через этот край, если двигаться от входа к выходу; у ответвления — внутрь детали. */
  heading: number;
  gender: Gender;
}

export interface Shape {
  radius: number;
  inlet: Port;
  /** У заглушки и коробки выхода нет. */
  outlet: Port | null;
  branch: Port | null;
  /** Точки по оси детали: по ним считаются кадр, столкновения и место подписи. */
  spine: readonly (readonly [x: number, y: number, radius: number])[];
}

const BASE = 0.055;
export const radiusOf = (dn: number): number => Math.min(0.13, Math.max(0.03, BASE * (dn / 110)));
export const socketOf = (radius: number): number => radius * 1.15;
/** Насколько гладкий конец заходит в раструб. */
export const insertionOf = (radius: number): number => radius * 0.86;

/** 87° и 90° на схеме неотличимы, а прямой угол держит линию ровной. */
const radians = (angle: number): number => ((angle >= 80 ? 90 : angle) * Math.PI) / 180;

export const BOX = { length: 0.25, width: 0.18, height: 0.13 };

const line = (x0: number, y0: number, x1: number, y1: number, radius: number) => {
  const count = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.05));
  return Array.from({ length: count + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / count, y0 + ((y1 - y0) * i) / count, radius] as const);
};

export interface Bend { angle: number; start: number; bendRadius: number; stub: number }
export function bendOf(part: Part): Bend {
  const radius = radiusOf(part.dn);
  return { angle: radians(part.angle), start: socketOf(radius), bendRadius: radius * (part.angle > 60 ? 1.55 : 1.9), stub: radius * 1.4 };
}

export interface Fork { angle: number; x: number; reach: number; length: number }
/** Ответвление наклонено к раструбу, как у настоящего тройника, и не должно задевать его кромку. */
export function forkOf(part: Part): Fork {
  const r = radiusOf(part.dn);
  const rb = radiusOf(part.dn2);
  const a = radians(part.angle);
  const x = socketOf(r) + r * Math.max(0, 1 / Math.tan(a)) + rb / Math.sin(a);
  return { angle: a, x, reach: (r + 1.27 * rb * Math.cos(a)) / Math.sin(a) + socketOf(rb) + rb * 0.4, length: x + rb / Math.sin(a) + r * 0.7 };
}

export const pipeLength = (part: Part): number =>
  (0.33 + 0.1 * Math.min(6, Math.max(1, part.length))) * Math.min(1.5, radiusOf(part.dn) / BASE);
export const couplingLength = (radius: number): number => radius * 2.4;
export const valveLength = (radius: number): number => radius * 6.5;
export const reducerOf = (part: Part) => {
  const small = radiusOf(part.dn2);
  const big = radiusOf(part.dn);
  return { small, big, cone: big * 0.9, length: socketOf(small) + big * 0.9 + big * 1.4 };
};

export function shapeOf(part: Part): Shape {
  const radius = radiusOf(part.dn);
  const inlet = (gender: Gender): Port => ({ x: 0, y: 0, heading: 0, gender });
  const straight = (length: number, from: Gender, to: Gender, r = radius): Shape => ({
    radius,
    inlet: inlet(from),
    outlet: { x: length, y: 0, heading: 0, gender: to },
    branch: null,
    spine: line(0, 0, length, 0, r),
  });

  switch (part.kind) {
    case 'pipe':
      return straight(pipeLength(part), 'socket', 'spigot');
    case 'coupling':
      return straight(couplingLength(radius), 'socket', 'socket');
    case 'valve':
      return straight(valveLength(radius), 'spigot', 'spigot', radius * 1.3);
    case 'reducer': {
      const { small, length } = reducerOf(part);
      return { ...straight(length, 'socket', 'spigot'), radius: small };
    }
    case 'cap':
      return { radius, inlet: inlet('spigot'), outlet: null, branch: null, spine: line(0, 0, radius * 1.7, 0, radius) };
    case 'elbow': {
      const { angle: a, start, bendRadius, stub } = bendOf(part);
      const end = [start + bendRadius * Math.sin(a), bendRadius * (1 - Math.cos(a))];
      const x = end[0] + stub * Math.cos(a);
      const y = end[1] + stub * Math.sin(a);
      const arc = Array.from({ length: 7 }, (_, i) => {
        const t = (a * i) / 6;
        return [start + bendRadius * Math.sin(t), bendRadius * (1 - Math.cos(t)), radius] as const;
      });
      return {
        radius,
        inlet: inlet('socket'),
        outlet: { x, y, heading: a, gender: 'spigot' },
        branch: null,
        spine: [...line(0, 0, start, 0, radius), ...arc, ...line(end[0], end[1], x, y, radius)],
      };
    }
    case 'tee': {
      const fork = forkOf(part);
      const a = Math.PI - fork.angle;
      const mouth = [fork.x + fork.reach * Math.cos(a), fork.reach * Math.sin(a)];
      return {
        radius,
        inlet: inlet('socket'),
        outlet: { x: fork.length, y: 0, heading: 0, gender: 'spigot' },
        branch: { x: mouth[0], y: mouth[1], heading: a + Math.PI, gender: 'socket' },
        spine: [...line(0, 0, fork.length, 0, radius), ...line(fork.x, 0, mouth[0], mouth[1], radiusOf(part.dn2))],
      };
    }
    case 'box':
      return { radius: BOX.height / 2, inlet: inlet('spigot'), outlet: null, branch: null, spine: line(BOX.width / 2, 0, BOX.length - BOX.width / 2, 0, BOX.width / 2) };
  }
}
