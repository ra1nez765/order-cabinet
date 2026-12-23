import type { Part } from './catalog';
import { insertionOf, radiusOf, shapeOf, type Gender, type Port, type Shape } from './shapes';

/**
 * Собирает из списка деталей линию так, как её собрал бы монтажник: гладкий конец входит в раструб,
 * заглушка закрывает свободный раструб, меньший диаметр приходит в тройник большего.
 * Готовых координат нет: другой список даст другую линию. Это схема состава, а не проект трассы.
 */
export interface Piece {
  id: number;
  part: Part;
  shape: Shape;
  /** Вход детали на полу и направление её оси. */
  x: number;
  y: number;
  heading: number;
  /** −1: деталь перевёрнута, отвод поворачивает направо. */
  mirror: 1 | -1;
  /** Насколько деталь отъезжает от соседних, когда линия разобрана полностью. */
  apart: [x: number, y: number];
}

export interface Joint {
  /** Деталь с раструбом и деталь, которая в него входит. */
  socket: number;
  spigot: number;
  /** Плоскость раструба и направление внутрь него. */
  x: number;
  y: number;
  heading: number;
}

export interface Assembly {
  pieces: Piece[];
  joints: Joint[];
  /** Сколько деталей не поместилось на схему: в списке они есть. */
  hidden: number;
}

interface Cursor { x: number; y: number; heading: number; gender: Gender | null; id: number | null }
interface Block { pieces: Piece[]; joints: Joint[] }

export const MAX_PIECES = 24;
const STEP = 0.115;
/** Стык, который смотрит на зрителя торцом, сокращён перспективой, поэтому раздвигается сильнее. */
const STEP_DEPTH = 0.2;
/** Просвет между деталями, которые друг в друга не входят. */
const LOOSE = 0.14;
const RUN_LENGTH = 2.3;

const RIGHT = 0;
const AWAY = Math.PI / 2;

const turn = (x: number, y: number, heading: number, mirror: number): [number, number] => {
  const my = y * mirror;
  return [x * Math.cos(heading) - my * Math.sin(heading), x * Math.sin(heading) + my * Math.cos(heading)];
};

/** Край детали в координатах схемы. */
export function portOf(piece: Piece, port: Port): Port {
  const [x, y] = turn(port.x, port.y, piece.heading, piece.mirror);
  return { x: piece.x + x, y: piece.y + y, heading: piece.heading + port.heading * piece.mirror, gender: port.gender };
}

/** Точки оси детали в координатах схемы. */
export const spineOf = (piece: Piece): [number, number, number][] =>
  piece.shape.spine.map(([x, y, radius]) => {
    const [px, py] = turn(x, y, piece.heading, piece.mirror);
    return [piece.x + px, piece.y + py, radius];
  });

const opposite = (gender: Gender): Gender => (gender === 'socket' ? 'spigot' : 'socket');

class Line {
  pieces: Piece[] = [];
  joints: Joint[] = [];
  length = 0;

  /** Ставит деталь следующей по ходу. back: деталь развёрнута и начинается с выхода. */
  add(part: Part, at: Cursor, { back = false, mirror = 1 as 1 | -1 } = {}): { piece: Piece; next: Cursor } {
    const shape = shapeOf(part);
    const enter = back && shape.outlet ? shape.outlet : shape.inlet;
    const leave = back ? shape.inlet : shape.outlet;
    const fits = at.gender !== null && at.gender === opposite(enter.gender);
    const shift = at.gender === null ? 0 : fits ? -insertionOf(shape.radius) : LOOSE;
    const x = at.x + Math.cos(at.heading) * shift;
    const y = at.y + Math.sin(at.heading) * shift;

    const heading = back ? at.heading - Math.PI - enter.heading * mirror : at.heading;
    const [ex, ey] = turn(enter.x, enter.y, heading, mirror);
    const piece: Piece = { id: part.id, part, shape, x: x - ex, y: y - ey, heading, mirror, apart: [0, 0] };
    this.pieces.push(piece);
    if (fits && at.id !== null) {
      const inside = at.gender === 'socket';
      this.joints.push({
        socket: inside ? at.id : part.id,
        spigot: inside ? part.id : at.id,
        x: inside ? at.x : x,
        y: inside ? at.y : y,
        heading: inside ? at.heading + Math.PI : at.heading,
      });
    }
    const out = leave && portOf(piece, leave);
    this.length += out ? Math.hypot(out.x - at.x, out.y - at.y) : 0.1;
    return {
      piece,
      next: out
        ? { x: out.x, y: out.y, heading: back ? out.heading + Math.PI : out.heading, gender: out.gender, id: part.id }
        : { ...at, gender: null, id: null },
    };
  }
}

/** Кладовая деталей одного диаметра. */
class Stock {
  private parts: Part[];
  constructor(parts: Part[]) {
    this.parts = [...parts];
  }
  get size() {
    return this.parts.length;
  }
  count(test: (part: Part) => boolean) {
    return this.parts.filter(test).length;
  }
  take(test: (part: Part) => boolean): Part | undefined {
    const index = this.parts.findIndex(test);
    return index < 0 ? undefined : this.parts.splice(index, 1)[0];
  }
}

const isPipe = (part: Part) => part.kind === 'pipe';
const isSteep = (part: Part) => part.kind === 'elbow' && part.angle > 60;
const isGentle = (part: Part) => part.kind === 'elbow' && part.angle <= 60;
const isReducing = (part: Part) => part.kind === 'tee' && part.dn2 < part.dn;

type Move = 'coupling' | 'pipe' | 'pipe-back' | 'valve';
const MOVES: Record<Move, { enter: Gender; leave: Gender; uses: 0 | 1 | 2 }> = {
  coupling: { enter: 'socket', leave: 'socket', uses: 0 },
  'pipe-back': { enter: 'spigot', leave: 'socket', uses: 1 },
  pipe: { enter: 'socket', leave: 'spigot', uses: 1 },
  valve: { enter: 'spigot', leave: 'spigot', uses: 2 },
};

/** Порядок муфт, труб и клапанов, при котором стыкуется как можно больше соседних деталей. */
function bestOrder(stock: [couplings: number, pipes: number, valves: number], from: Gender | null, wantsSpigot: boolean): Move[] {
  const memo = new Map<string, { score: number; moves: Move[] }>();
  const solve = (left: number[], gender: Gender | null): { score: number; moves: Move[] } => {
    const key = `${left}${gender}`;
    const known = memo.get(key);
    if (known) return known;
    let best = { score: left.some(Boolean) ? -1 : wantsSpigot && gender === 'spigot' ? 1 : 0, moves: [] as Move[] };
    for (const move of Object.keys(MOVES) as Move[]) {
      const { enter, leave, uses } = MOVES[move];
      if (!left[uses]) continue;
      const rest = solve(left.map((n, i) => (i === uses ? n - 1 : n)), leave);
      const score = rest.score + (gender !== null && gender !== enter ? 1 : 0);
      if (score > best.score) best = { score, moves: [move, ...rest.moves] };
    }
    memo.set(key, best);
    return best;
  };
  return solve(stock, from).moves;
}

const START: Cursor = { x: 0, y: 0, heading: RIGHT, gender: null, id: null };

/** Одна линия одного диаметра. Берёт со склада столько, сколько уместно, остальное пойдёт в следующую. */
function buildRun(stock: Stock): { line: Line; tail: Cursor; dock: Piece | null } {
  const line = new Line();
  let at = START;
  let dock: Piece | null = null;
  const put = (part: Part, options?: { back?: boolean; mirror?: 1 | -1 }) => {
    const { piece, next } = line.add(part, at, options);
    at = next;
    return piece;
  };

  const reducing = stock.take(isReducing);
  if (reducing) {
    const pipe = stock.take(isPipe);
    if (pipe) put(pipe);
    dock = put(reducing);
  } else if (stock.size === 1 && stock.count(isPipe)) {
    // Одинокая труба лежит раструбом туда же, что и в линии: когда тройник уходит из заказа, ей не нужно разворачиваться.
    put(stock.take(isPipe)!);
  } else {
    const steep = stock.take(isSteep);
    if (steep) {
      at = { ...START, heading: AWAY };
      // Трубы отсортированы по длине: стояком становится самая короткая.
      const leg = stock.count(isPipe) > 1 || stock.size === 1 ? stock.take(isPipe) : undefined;
      if (leg) put(leg);
      put(steep, { mirror: -1 });
    }
  }

  while (line.length < RUN_LENGTH / 2) {
    const tee = stock.take((part) => part.kind === 'tee' && part.dn2 === part.dn);
    if (!tee) break;
    const piece = put(tee);
    const cap = stock.take((part) => part.kind === 'cap');
    if (cap) {
      const mouth = portOf(piece, piece.shape.branch!);
      line.add(cap, { ...mouth, heading: mouth.heading + Math.PI, id: tee.id });
    }
  }

  const count = (test: (part: Part) => boolean) => stock.count(test);
  const couplings = Math.min(3, count((part) => part.kind === 'coupling'));
  const pipes = Math.min(3, count(isPipe));
  const valves = Math.min(1, count((part) => part.kind === 'valve'));
  for (const move of bestOrder([couplings, pipes, valves], at.gender, count(isGentle) > 0)) {
    if (line.length > RUN_LENGTH) break;
    const kind = move === 'pipe-back' ? 'pipe' : move;
    put(stock.take((part) => part.kind === kind)!, { back: move === 'pipe-back' });
  }

  const gentle = stock.take(isGentle);
  if (gentle) put(gentle, { back: at.gender === 'socket', mirror: at.gender === 'socket' ? 1 : -1 });
  else if (at.gender === 'socket') {
    const cap = stock.take((part) => part.kind === 'cap');
    if (cap) put(cap);
  }
  if (!line.pieces.length) put(stock.take(() => true)!);
  return { line, tail: at, dock };
}

const shiftBlock = (block: Block, dx: number, dy: number) => {
  for (const item of [...block.pieces, ...block.joints]) {
    item.x += dx;
    item.y += dy;
  }
};

const merge = (into: Block, block: Block) => {
  into.pieces.push(...block.pieces);
  into.joints.push(...block.joints);
};

/** Раздвигает детали от середины линии: каждая отъезжает от соседней строго вдоль их общей оси. */
function pullApart({ pieces, joints }: Block) {
  const links = new Map<number, { id: number; dx: number; dy: number }[]>(pieces.map(({ id }) => [id, []]));
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));
  for (const { socket, spigot, heading } of joints) {
    const deep = Math.abs(Math.sin(heading)) > 0.9;
    const step = (deep ? STEP_DEPTH : STEP) * Math.max(1, byId.get(spigot)!.shape.radius / radiusOf(110));
    const [dx, dy] = [Math.cos(heading) * step, Math.sin(heading) * step];
    links.get(socket)?.push({ id: spigot, dx: -dx, dy: -dy });
    links.get(spigot)?.push({ id: socket, dx, dy });
  }
  const walk = (start: number, visit?: (id: number, from: number, dx: number, dy: number) => void) => {
    const seen = new Map([[start, 0]]);
    for (const queue = [start]; queue.length; ) {
      const id = queue.shift()!;
      for (const link of links.get(id) ?? []) {
        if (seen.has(link.id)) continue;
        seen.set(link.id, seen.get(id)! + 1);
        visit?.(link.id, id, link.dx, link.dy);
        queue.push(link.id);
      }
    }
    return seen;
  };
  const left = new Set(byId.keys());
  while (left.size) {
    const group = [...walk([...left][0]).keys()];
    const far = (id: number) => Math.max(...walk(id).values());
    const centre = group.reduce((best, id) => (far(id) < far(best) ? id : best));
    walk(centre, (id, from, dx, dy) => {
      const [ax, ay] = byId.get(from)!.apart;
      byId.get(id)!.apart = [ax + dx, ay + dy];
    });
    group.forEach((id) => left.delete(id));
  }
}

type Sample = readonly [x: number, y: number, radius: number];
/** Место, которое занимает линия и в сборе, и в разобранном виде. */
const footprint = (pieces: Piece[]): Sample[] =>
  pieces.flatMap((piece) =>
    spineOf(piece).flatMap(([x, y, r]): Sample[] => [[x, y, r], [x + piece.apart[0] * 1.2, y + piece.apart[1] * 1.2, r]]),
  );

/** Проверка наложения для многих сдвигов подряд. Соседние сдвиги обычно мешают одним и тем же точкам, их и пробуем первыми. */
function overlap(a: readonly Sample[], b: readonly Sample[], scale: number, gap: number) {
  let lastA = 0;
  let lastB = 0;
  const touch = (i: number, j: number, dx: number, dy: number) => {
    const reach = (a[i][2] + b[j][2]) * scale + gap;
    const x = a[i][0] - b[j][0] - dx;
    const y = a[i][1] - b[j][1] - dy;
    return x * x + y * y < reach * reach;
  };
  return (dx: number, dy: number): boolean => {
    if (!a.length || !b.length) return false;
    if (touch(lastA, lastB, dx, dy)) return true;
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < b.length; j++) {
        if (!touch(i, j, dx, dy)) continue;
        lastA = i;
        lastB = j;
        return true;
      }
    }
    return false;
  };
}

/** Пропорции пола, который видно в кадре: в глубину он сокращён. */
const FLOOR_RATIO = 1.35;

/** Находит для отдельной линии ближайшее свободное место, чтобы кадр вырос как можно меньше. */
function park(block: Block, groups: readonly (readonly Sample[])[]) {
  const taken = groups.flat();
  const own = footprint(block.pieces);
  const box = (samples: readonly Sample[], dx = 0, dy = 0) => {
    const xs = samples.map(([x]) => x + dx);
    const ys = samples.map(([, y]) => y + dy);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };
  const all = box(taken);
  const mine = box(own);
  const spots: [cost: number, dx: number, dy: number][] = [];
  const grid = 0.1;
  for (let x = all[0] - (mine[1] - mine[0]) - 0.4; x <= all[1] + 0.4; x += grid) {
    for (let y = all[2] - (mine[3] - mine[2]) - 0.5; y <= all[3] + 0.5; y += grid) {
      const dx = x - mine[0];
      const dy = y - mine[2];
      const width = Math.max(all[1], mine[1] + dx) - Math.min(all[0], mine[0] + dx);
      const depth = Math.max(all[3], mine[3] + dy) - Math.min(all[2], mine[2] + dy);
      const middle = Math.hypot((x + (mine[1] - mine[0]) / 2) - (all[0] + all[1]) / 2, y + (mine[3] - mine[2]) / 2 - (all[2] + all[3]) / 2);
      // При равном кадре деталь ложится ближе к зрителю и к середине.
      spots.push([Math.max(width, depth * FLOOR_RATIO) + middle * 0.12 + y * 0.03, dx, dy]);
    }
  }
  // Сначала сравниваем прямоугольники: до точек дело доходит только у близких соседей.
  const near = groups.map((group) => ({ area: box(group), hits: overlap(group, own, 1.3, 0.15) }));
  const reach = 0.15 + 2.6 * Math.max(...taken.map(([, , r]) => r), ...own.map(([, , r]) => r));
  const busy = (dx: number, dy: number) =>
    near.some(
      ({ area, hits }) =>
        area[0] < mine[1] + dx + reach && area[1] > mine[0] + dx - reach && area[2] < mine[3] + dy + reach && area[3] > mine[2] + dy - reach && hits(dx, dy),
    );
  spots.sort((a, b) => a[0] - b[0]);
  const free = spots.find(([, dx, dy]) => !busy(dx, dy));
  // По краям сетки место есть всегда: она шире занятого участка.
  if (free) shiftBlock(block, free[1], free[2]);
}

/** @param aside номера позиций, которые в заказ не вошли: линия собирается без них, а сами они лежат рядом. */
export function assemble(parts: readonly Part[], aside: ReadonlySet<number> = new Set()): Assembly {
  const shown = parts.slice(0, MAX_PIECES);
  const blocks: Block[] = [];
  const alone = (part: Part) => {
    const line = new Line();
    line.add(part, START);
    blocks.push(line);
  };

  const sizes = new Map<number, Part[]>();
  const reducers: Part[] = [];
  const singles: Part[] = [];
  for (const part of shown) {
    if (aside.has(part.id) || part.kind === 'box') singles.push(part);
    else if (part.kind === 'reducer') reducers.push(part);
    else sizes.set(part.dn, [...(sizes.get(part.dn) ?? []), part]);
  }

  const runs = [...sizes]
    .sort(([a], [b]) => a - b)
    .flatMap(([dn, list]) => {
      const stock = new Stock(list.sort((a, b) => a.length - b.length));
      const built: (ReturnType<typeof buildRun> & { dn: number })[] = [];
      while (stock.size) built.push({ ...buildRun(stock), dn });
      return built;
    });

  // Меньшая линия приходит в тройник большей, если совпали диаметр и угол.
  const joined = new Set<object>();
  const docked = new Set<object>();
  for (const big of runs) {
    const branch = big.dock && portOf(big.dock, big.dock.shape.branch!);
    if (!branch) continue;
    const small = runs.find(
      (run) =>
        run !== big && !joined.has(run) && !docked.has(run) && run.dn === big.dock!.part.dn2 && run.tail.gender === 'spigot' &&
        Math.abs(Math.sin((run.tail.heading - branch.heading) / 2)) < 0.02,
    );
    if (!small) continue;
    const insert = insertionOf(radiusOf(small.dn));
    const [dx, dy] = [
      small.tail.x - Math.cos(small.tail.heading) * insert - branch.x,
      small.tail.y - Math.sin(small.tail.heading) * insert - branch.y,
    ];
    const rest = big.line.pieces.filter((piece) => piece !== big.dock).flatMap(spineOf);
    if (overlap(small.line.pieces.flatMap(spineOf), rest, 1.1, 0)(dx, dy)) continue;
    shiftBlock(big.line, dx, dy);
    small.line.joints.push({ socket: big.dock!.id, spigot: small.tail.id!, x: branch.x + dx, y: branch.y + dy, heading: branch.heading });
    merge(small.line, big.line);
    joined.add(big);
    docked.add(small);
  }

  // Переход соединяет две линии по прямой.
  for (const part of reducers) {
    const small = runs.find((run) => !joined.has(run) && !docked.has(run) && run.dn === part.dn2 && run.tail.gender === 'spigot' && run.tail.heading === RIGHT);
    const big = runs.find(
      (run) => run !== small && !joined.has(run) && run.dn === part.dn && run.line.pieces[0].heading === RIGHT && run.line.pieces[0].shape.inlet.gender === 'socket',
    );
    if (!small) {
      alone(part);
      continue;
    }
    const { next } = small.line.add(part, small.tail);
    small.tail = next;
    small.dn = part.dn;
    if (!big || small.line.length + big.line.length > RUN_LENGTH * 1.3) continue;
    const first = big.line.pieces[0];
    const insert = insertionOf(radiusOf(big.dn));
    shiftBlock(big.line, next.x - insert - first.x, next.y - first.y);
    small.line.joints.push({ socket: first.id, spigot: part.id, x: first.x, y: first.y, heading: RIGHT });
    merge(small.line, big.line);
    small.tail = big.tail;
    joined.add(big);
  }

  blocks.unshift(...runs.filter((run) => !joined.has(run)).map((run) => run.line));
  blocks.forEach(pullApart);
  blocks.sort((a, b) => b.pieces.length - a.pieces.length);
  singles.forEach(alone);

  const taken: Sample[][] = [];
  const result: Assembly = { pieces: [], joints: [], hidden: parts.length - shown.length };
  for (const block of blocks) {
    if (taken.length) park(block, taken);
    taken.push(footprint(block.pieces));
    merge(result, block);
  }
  return result;
}
