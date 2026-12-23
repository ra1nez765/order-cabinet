import type { ItemState, Stage } from '../domain/types';
import data from './parts.json';

type Shift = readonly [x: number, y: number];

interface Sprite {
  box: number[];
  shadow: number[];
  outline: number[][];
  /** Раструб, повёрнутый к нам открытой стороной: сквозь него видна вошедшая труба. */
  mouth?: number[][];
}

/** Картинки деталей по номеру позиции. Для незнакомой позиции картинки нет, и схема её просто не рисует. */
const sprites = data.parts as Record<string, Sprite>;
const files = import.meta.glob<string>('../assets/parts/*.webp', { eager: true, query: '?url', import: 'default' });

export const spriteOf = (id: number): Sprite | undefined => sprites[id];
export const picture = (kind: 'part' | 'blank' | 'shadow', id: number): string => files[`../assets/parts/${kind}-${id}.webp`];

/** В этом порядке детали встают на место. */
export const ORDER = [6, 5, 1, 7, 4, 9, 2, 3, 10, 8];

/**
 * Снизу вверх. Труба входит в раструб, поэтому открытый к нам раструб рисуется дважды:
 * целиком под трубой и ещё раз над ней, но уже с вырезанным отверстием.
 */
export const LAYERS: readonly { id: number; front?: true }[] = [
  { id: 3 },
  { id: 9 },
  { id: 3, front: true },
  { id: 1 },
  { id: 7 },
  { id: 6 },
  { id: 5 },
  { id: 4 },
  { id: 2 },
  { id: 4, front: true },
  { id: 5, front: true },
  { id: 6, front: true },
  { id: 10 },
  { id: 8 },
  { id: 10, front: true },
];

/** Каждая деталь отъезжает от соседней строго вдоль своей оси. */
const STEP = 0.115;
const DIAGONAL = STEP * Math.SQRT1_2;
const APART: Record<number, Shift> = {
  6: [0, 0],
  5: [-STEP, 0],
  7: [-STEP + DIAGONAL, DIAGONAL],
  4: [-2 * STEP, 0],
  // Эта труба смотрит на нас торцом: просвет сокращён перспективой, поэтому отъезжает дальше.
  2: [-2 * STEP, -0.2],
  1: [STEP, 0],
  9: [2 * STEP, 0],
  3: [3 * STEP, 0],
  10: [3 * STEP + DIAGONAL, -DIAGONAL],
  8: [2 * STEP + DIAGONAL, -DIAGONAL],
};

/** Насколько линия разобрана: 1 — детали порознь, 0 — собрана. */
const SPREAD: Record<Stage, number> = {
  received: 1.15,
  matching: 1,
  decision: 1,
  payment: 0.72,
  assembling: 0.42,
  shipping: 0,
  completed: 0,
};

/** Точка на детали, от которой идёт выноска, в процентах её картинки. По умолчанию середина. */
const PIN: Record<number, Shift> = { 8: [17, 66], 9: [50, 25] };
export const pinOf = (id: number): Shift => PIN[id] ?? [50, 50];

/** Разобранная линия длиннее, поэтому показываем её чуть мельче. */
export const zoomOf = (stage: Stage): number => 1 - 0.13 * SPREAD[stage];

/** Неотгруженные детали вынуты из готовой линии, а не вошедшая в заказ отставлена в сторону. */
const WAITING: Record<number, Shift> = { 9: [0.02, 0.3], 8: [-0.2, 0] };
const EXCLUDED: Shift = [0.16, -0.06];

/** Сдвиг детали на экране в долях ширины сцены. Камера ортогональная, поэтому сдвиг по полу — обычный сдвиг картинки. */
export function place(id: number, stage: Stage, state: ItemState, extra = 0): Shift {
  const [ax, ay] = APART[id] ?? [0, 0];
  const spread = SPREAD[stage] + extra;
  const [wx, wy] = state === 'packed' ? (WAITING[id] ?? [0, 0]) : state === 'excluded' ? EXCLUDED : [0, 0];
  const x = ax * spread + wx;
  const y = ay * spread + wy;
  const { x: cx, y: cy } = data.camera;
  return [(x * cx[0] + y * cy[0]) * 100, (x * cx[1] + y * cy[1]) * 100];
}

export const ASPECT = data.camera.aspect;
