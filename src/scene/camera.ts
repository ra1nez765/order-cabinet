import type { ItemState, Stage } from '../domain/types';
import { spineOf, type Assembly, type Piece } from './assembly';

/** Пространство сцены: x вправо, y вверх, z на зрителя. Схема лежит на полу, её «от зрителя» — это минус z. */
export type Vec = readonly [x: number, y: number, z: number];

export interface Placement { x: number; y: number; lift: number; turn: number }

/** Насколько линия разобрана: 1 — детали порознь, 0 — собрана. */
const SPREAD: Record<Stage, number> = { received: 1.2, matching: 1, decision: 1, payment: 0.72, assembling: 0.42, shipping: 0, completed: 0 };

/** Ракурс для каждого состояния: от вида сверху на разложенные детали к низкому виду на готовую линию. */
const VIEW: Record<Stage, readonly [azimuth: number, elevation: number]> = {
  received: [-30, 54],
  matching: [-22, 46],
  decision: [-22, 46],
  payment: [-19, 43],
  assembling: [-15, 40],
  shipping: [-20, 38],
  completed: [-26, 34],
};
export const viewOf = (stage: Stage): { azimuth: number; elevation: number } => ({ azimuth: VIEW[stage][0], elevation: VIEW[stage][1] });

/** Где лежит деталь в этом состоянии. Поворот считается вокруг середины детали. */
export function placeOf(piece: Piece, stage: Stage, state: ItemState): Placement {
  const inLine = piece.apart[0] !== 0 || piece.apart[1] !== 0;
  const spread = SPREAD[stage];
  // До подбора детали лежат как выгрузили: чуть вразнобой, но всегда одинаково для одной и той же заявки.
  const loose = stage === 'received' ? (((piece.id * 37) % 11) - 5) / 5 : 0;
  return {
    x: piece.x + piece.apart[0] * spread,
    y: piece.y + piece.apart[1] * spread,
    // Неотгруженную деталь вынимаем из линии вверх; ту, что лежит отдельно, только приподнимаем.
    lift: state === 'packed' ? (inLine ? 0.26 : 0.07) : 0,
    turn: loose * 0.13,
  };
}

export const middleOf = (piece: Piece): readonly [number, number] => {
  const spine = spineOf(piece);
  return spine.reduce(([x, y], [px, py]) => [x + px / spine.length, y + py / spine.length], [0, 0]);
};

/** Куда показывает выноска: у трубы на раструб, чтобы точка не закрывала маркировку. */
export function pinOf(piece: Piece): readonly [number, number] {
  if (piece.part.kind !== 'pipe') return middleOf(piece);
  const along = piece.shape.radius * 0.8;
  return [piece.x + Math.cos(piece.heading) * along, piece.y + Math.sin(piece.heading) * along];
}

/** Точки, которые обязаны попасть в кадр. */
export function outline(assembly: Assembly, stage: Stage, stateOf: (id: number) => ItemState, height: number): [Vec, number][] {
  return assembly.pieces.flatMap((piece) => {
    const place = placeOf(piece, stage, stateOf(piece.id));
    return spineOf(piece).map(([x, y, radius]): [Vec, number] => [
      [x - piece.x + place.x, height + place.lift, -(y - piece.y + place.y)],
      radius * 1.3,
    ]);
  });
}

export interface Camera { right: Vec; up: Vec; back: Vec; position: Vec; tangent: readonly [x: number, y: number] }

export const FOV = 17;
export const ASPECT = 1.845;
/** Поля кадра в долях его размера: слева место под заголовок, снизу под подписи. */
export interface Frame { left: number; right: number; top: number; bottom: number }
export const FRAME: Frame = { left: 0.03, right: 0.03, top: 0.05, bottom: 0.09 };
/** Там, где покупатель выбирает, слева стоят две кнопки и длинный вопрос: схема уступает им место. */
export const frameOf = (stage: Stage): Frame => (stage === 'decision' ? { ...FRAME, left: 0.18 } : FRAME);

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Ставит камеру так близко, как можно, чтобы все точки остались внутри полей. Решение точное, без подбора. */
export function fitCamera(points: readonly [Vec, number][], azimuth: number, elevation: number, frame: Frame = FRAME): Camera {
  const az = (azimuth * Math.PI) / 180;
  const el = (elevation * Math.PI) / 180;
  const right: Vec = [Math.cos(az), 0, -Math.sin(az)];
  const back: Vec = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const up: Vec = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)];
  const ty = Math.tan((FOV * Math.PI) / 360);
  const tx = ty * ASPECT;
  // Наклоны четырёх граней видимой пирамиды с учётом полей.
  const sides = { left: tx * (1 - 2 * frame.left), right: tx * (1 - 2 * frame.right), top: ty * (1 - 2 * frame.top), bottom: ty * (1 - 2 * frame.bottom) };

  const span = (axis: Vec, low: number, high: number) => {
    let a = -Infinity;
    let b = -Infinity;
    for (const [point, radius] of points) {
      const along = dot(point, axis);
      const depth = dot(point, back) + radius;
      a = Math.max(a, along + radius + high * depth);
      b = Math.max(b, -along + radius + low * depth);
    }
    return { a, b, distance: (a + b) / (low + high) };
  };
  if (!points.length) return { right, up, back, position: [back[0] * 8, back[1] * 8, back[2] * 8], tangent: [tx, ty] };

  const h = span(right, sides.left, sides.right);
  const v = span(up, sides.bottom, sides.top);
  // Одна-две детали не должны занимать весь экран.
  const z = Math.max(h.distance, v.distance, 3.4);
  const middle = (s: typeof h, low: number, high: number) => (s.a - high * z + low * z - s.b) / 2;
  const cx = middle(h, sides.left, sides.right);
  const cy = middle(v, sides.bottom, sides.top);
  return {
    right,
    up,
    back,
    position: [0, 1, 2].map((i) => right[i] * cx + up[i] * cy + back[i] * z) as unknown as Vec,
    tangent: [tx, ty],
  };
}

/** Точка сцены → доли кадра: 0,0 вверху слева, 1,1 внизу справа. */
export function project(camera: Camera, point: Vec): [x: number, y: number] {
  const v: Vec = [point[0] - camera.position[0], point[1] - camera.position[1], point[2] - camera.position[2]];
  const depth = -dot(v, camera.back);
  return [0.5 + dot(v, camera.right) / depth / camera.tangent[0] / 2, 0.5 - dot(v, camera.up) / depth / camera.tangent[1] / 2];
}
