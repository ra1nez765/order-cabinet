/** Расстановка подписей: каждая ищет рядом со своей деталью место, где не закроет другие детали, подписи и текст. */
export interface Box { left: number; top: number; right: number; bottom: number }
export interface Callout { pin: readonly [number, number]; width: number; height: number; own: number }
export interface Obstacle { x: number; y: number; radius: number; id: number }
export interface Placed extends Box {
  pin: readonly [number, number];
  /** Угол подписи, к которому приходит выноска. */
  anchor: [number, number];
  /** Подпись раскрывается влево от выноски. */
  flip: boolean;
}

const over = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const inside = ([x, y]: Point, box: Box, gap: number) =>
  x > box.left - gap && x < box.right + gap && y > box.top - gap && y < box.bottom + gap;

const outside = (box: Box, frame: Box) =>
  Math.max(0, frame.left - box.left) + Math.max(0, box.right - frame.right) + Math.max(0, frame.top - box.top) + Math.max(0, box.bottom - frame.bottom);

type Point = readonly [number, number];
const along = (from: Point, to: Point, t: number): Point => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];

const side = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
/** Пересекаются ли отрезки ab и cd. */
const cross = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

const orders = (count: number): number[][] =>
  count === 0 ? [[]] : orders(count - 1).flatMap((rest) => Array.from({ length: count }, (_, at) => [...rest.slice(0, at), count - 1, ...rest.slice(at)]));

/** Первая подпись может занять место, без которого второй некуда встать, поэтому пробуем все очерёдности. */
export function placeCallouts(callouts: readonly Callout[], obstacles: readonly Obstacle[], frame: Box, texts: readonly Box[]): Placed[] {
  let best = { cost: Infinity, boxes: [] as Placed[] };
  // Очерёдностей становится слишком много уже на пятой подписи.
  const turns = callouts.length > 4 ? [callouts.map((_, i) => i)] : orders(callouts.length);
  for (const order of turns) {
    const { cost, boxes } = placeInTurn(order.map((i) => callouts[i]), obstacles, frame, texts);
    if (cost < best.cost) best = { cost, boxes: callouts.map((_, i) => boxes[order.indexOf(i)]) };
  }
  return best.boxes;
}

function placeInTurn(callouts: readonly Callout[], obstacles: readonly Obstacle[], frame: Box, texts: readonly Box[]): { cost: number; boxes: Placed[] } {
  const done: Placed[] = [];
  let total = 0;
  for (const { pin, width, height, own } of callouts) {
    const options: { cost: number; box: Placed }[] = [];
    for (const down of [true, false]) {
      for (const flip of [false, true]) {
        for (const slant of [0, 50, -50, 90, -90, 130, -130, 190, -190]) {
          // Без наклона выноска не короче 34 px, вбок она может идти и горизонтально.
          for (let reach = slant ? 0 : 34; reach <= 340; reach += 18) {
            const ax = pin[0] + slant;
            const ay = pin[1] + (down ? reach : -reach);
            const left = flip ? ax - width : ax;
            const top = down ? ay : ay - height;
            const box: Placed = { left, top, right: left + width, bottom: top + height, anchor: [ax, ay], flip, pin };
            options.push({ cost: reach * 0.25 + Math.abs(slant) * 0.45 + outside(box, frame) * 40 + (flip ? 6 : 0) + (down ? 0 : 10), box });
          }
        }
      }
    }
    // Начинаем с удобных мест: как только помехи делают вариант хуже найденного, он отбрасывается.
    options.sort((a, b) => a.cost - b.cost);
    let best = { cost: Infinity, box: options[0].box };
    for (const { cost: base, box } of options) {
      if (base >= best.cost) break;
      const cost = base + hindrance(box, own, best.cost - base);
      if (cost < best.cost) best = { cost, box };
    }
    done.push(best.box);
    total += best.cost;
  }
  return { cost: total, boxes: done };

  function hindrance(box: Placed, own: number, limit: number): number {
    const { pin, anchor } = box;
    let cost = 0;
    const wide = { left: box.left - 14, top: box.top - 10, right: box.right + 14, bottom: box.bottom + 10 };
    for (const other of [...texts, ...done]) cost += over(wide, other) * 0.4;
    // Выноска не должна зачёркивать чужую подпись, а подпись — лечь на чужую выноску.
    for (let t = 0; t <= 1 && cost < limit; t += 0.05) {
      const point = along(pin, anchor, t);
      for (const other of [...texts, ...done]) if (inside(point, other, 22)) cost += 60;
      for (const other of done) if (inside(along(other.pin, other.anchor, t), box, 22)) cost += 60;
    }
    for (const other of done) if (cross(pin, anchor, other.pin, other.anchor)) cost += 200;
    const [lx, ly] = [anchor[0] - pin[0], anchor[1] - pin[1]];
    const length = lx * lx + ly * ly;
    for (const { x, y, radius, id } of obstacles) {
      if (cost >= limit) break;
      const dx = Math.max(box.left - x, 0, x - box.right);
      const dy = Math.max(box.top - y, 0, y - box.bottom);
      if (dx * dx + dy * dy < (radius + 8) ** 2) cost += 160;
      if (id === own) continue;
      // Выноска не должна идти поверх чужой детали.
      const t = Math.min(1, Math.max(0, ((x - pin[0]) * lx + (y - pin[1]) * ly) / length));
      if ((x - pin[0] - lx * t) ** 2 + (y - pin[1] - ly * t) ** 2 < radius * radius) cost += 80;
    }
    return cost;
  }
}
