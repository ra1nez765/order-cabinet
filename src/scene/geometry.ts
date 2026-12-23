import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Part } from './catalog';
import { bendOf, BOX, couplingLength, forkOf, pipeLength, radiusOf, reducerOf, socketOf, valveLength } from './shapes';

/** Из чего сделан участок детали. Шейдер читает это число и подбирает цвет, блеск и металличность. */
export const SURFACE = { plastic: 0, rubber: 1, lid: 2, steel: 3, carton: 4, tape: 5 } as const;
type Surface = (typeof SURFACE)[keyof typeof SURFACE];

type Profile = readonly (readonly [along: number, radius: number])[];

const SIDES = 72;
const CREASE = Math.cos((35 * Math.PI) / 180);
const X = new Vector3(1, 0, 0);

interface Spin {
  origin?: Vector3;
  direction?: Vector3;
  surface?: Surface;
  sides?: number;
  closed?: boolean;
  /** Открытые края: внутри детали тем темнее, чем дальше от них. */
  open?: readonly number[];
}

/** Накопитель одной детали. Оси как в сцене: x вдоль детали, y вверх, −z влево от хода трубы. */
class Solid {
  private position: number[] = [];
  private normal: number[] = [];
  private tone: number[] = [];
  private index: number[] = [];

  private push(p: Vector3, n: Vector3, shade: number, surface: number): number {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.tone.push(shade, surface);
    return this.position.length / 3 - 1;
  }

  /** Соединяет два кольца вершин. Сторону выбираем по нормали, чтобы не следить за обходом контура. */
  private stitch(a: number, b: number, sides: number) {
    const at = (i: number) => new Vector3().fromArray(this.position, i * 3);
    const [p, q, r, s] = [a, b, b + 1, a + 1].map(at);
    // Сумма двух треугольников: на острие конуса один из них вырождается в отрезок.
    const face = q.clone().sub(p).cross(r.clone().sub(p)).add(r.clone().sub(p).cross(s.clone().sub(p)));
    const facing = face.dot(new Vector3().fromArray(this.normal, a * 3)) > 0;
    for (let k = 0; k < sides; k++) {
      const quad = [a + k, b + k, b + k + 1, a + k + 1];
      this.index.push(...(facing ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => quad[i]));
    }
  }

  /** Тело вращения вокруг оси direction. Контур идёт снаружи по ходу оси, внутри обратно. */
  spin(profile: Profile, { origin = new Vector3(), direction = X, surface = SURFACE.plastic, sides = SIDES, closed = true, open = [] }: Spin = {}) {
    const axis = direction.clone().normalize();
    const side = Math.abs(axis.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
    side.addScaledVector(axis, -side.dot(axis)).normalize();
    const third = axis.clone().cross(side);

    const segments = profile
      .map((from, i) => ({ from, to: profile[(i + 1) % profile.length] }))
      .slice(0, closed ? undefined : -1)
      .map(({ from, to }) => ({ from, to, n: [from[1] - to[1], to[0] - from[0]], size: Math.hypot(to[0] - from[0], to[1] - from[1]) }))
      .filter(({ size }) => size > 1e-6)
      .map((s) => ({ ...s, n: [s.n[0] / s.size, s.n[1] / s.size] }));

    segments.forEach((segment, i) => {
      const soften = (other: typeof segment | undefined) => {
        if (!other || other.n[0] * segment.n[0] + other.n[1] * segment.n[1] < CREASE) return segment.n;
        const sum = [other.n[0] + segment.n[0], other.n[1] + segment.n[1]];
        const size = Math.hypot(sum[0], sum[1]);
        return [sum[0] / size, sum[1] / size];
      };
      const before = segments[i - 1] ?? (closed ? segments.at(-1) : undefined);
      const after = segments[i + 1] ?? (closed ? segments[0] : undefined);
      const inside = segment.n[1] < -0.3;
      const rings = [
        { point: segment.from, n: soften(before) },
        { point: segment.to, n: soften(after) },
      ].map(({ point: [along, radius], n }) => {
        const depth = open.length ? Math.min(...open.map((edge) => Math.abs(along - edge))) : 0;
        const shade = inside && open.length ? Math.max(0.05, 0.62 - (depth / Math.max(radius, 0.01)) * 0.5) : 1;
        let first = -1;
        for (let k = 0; k <= sides; k++) {
          const t = (2 * Math.PI * k) / sides;
          const out = side.clone().multiplyScalar(Math.cos(t)).addScaledVector(third, Math.sin(t));
          const p = origin.clone().addScaledVector(axis, along).addScaledVector(out, radius);
          const id = this.push(p, axis.clone().multiplyScalar(n[0]).addScaledVector(out, n[1]).normalize(), shade, surface);
          if (first < 0) first = id;
        }
        return first;
      });
      this.stitch(rings[0], rings[1], sides);
    });
    return this;
  }

  /** Раструб: кромка, валик под резиновое кольцо и само кольцо. origin — плоскость входа, direction смотрит внутрь. */
  socket(r: number, origin = new Vector3(), direction = X) {
    const length = socketOf(r);
    const wall = r * 0.075;
    const outer = r * 1.13;
    const bead = r * 1.27;
    const k = r / 0.055;
    this.spin(
      [
        [0, outer - wall * 0.2], [0.004 * k, outer + wall * 0.35], [0.012 * k, outer + wall * 0.5], [length * 0.16, outer + wall * 0.3],
        [length * 0.22, bead - 0.002 * k], [length * 0.28, bead], [length * 0.46, bead], [length * 0.52, bead - 0.002 * k],
        [length * 0.6, outer + wall * 0.2], [length * 0.86, outer], [length * 1.1, r + 0.0005], [length * 1.1, r - wall],
        [length * 0.9, r + 0.0006], [0.012 * k, r + 0.0012 * k], [0.002 * k, r + 0.003 * k],
      ],
      { origin, direction, open: [0] },
    );
    return this.spin(
      [[0.006 * k, r + 0.0016 * k], [0.006 * k, r - 0.0035 * k], [0.016 * k, r - 0.005 * k], [0.022 * k, r + 0.0016 * k]],
      { origin, direction, surface: SURFACE.rubber, open: [0] },
    );
  }

  /** Гладкая труба с фаской на дальнем конце. */
  tube(r: number, from: number, to: number, origin = new Vector3(), direction = X) {
    const wall = r * 0.075;
    const edge = r * 0.07;
    return this.spin(
      [[from, r], [to - edge * 2.2, r], [to, r - edge * 0.9], [to, r - wall], [from, r - wall]],
      { origin, direction, open: [to] },
    );
  }

  /** Гнутый участок: начинается в x = start, поворачивает на angle влево. */
  bend(r: number, start: number, bendRadius: number, angle: number, steps = 26) {
    for (const [radius, sign] of [[r, 1], [r * 0.925, -1]] as const) {
      let previous = -1;
      for (let i = 0; i <= steps; i++) {
        const t = (angle * i) / steps;
        const centre = new Vector3(start + bendRadius * Math.sin(t), 0, -bendRadius * (1 - Math.cos(t)));
        const left = new Vector3(-Math.sin(t), 0, -Math.cos(t));
        let first = -1;
        for (let k = 0; k <= SIDES; k++) {
          const q = (2 * Math.PI * k) / SIDES;
          const out = left.clone().multiplyScalar(Math.cos(q)).setY(Math.sin(q));
          const id = this.push(centre.clone().addScaledVector(out, radius), out.clone().multiplyScalar(sign), sign > 0 ? 1 : 0.07, SURFACE.plastic);
          if (first < 0) first = id;
        }
        if (previous >= 0) this.stitch(previous, first, SIDES);
        previous = first;
      }
    }
    return this;
  }

  slab(centre: Vector3, size: Vector3, surface: Surface) {
    const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
    axes.forEach((axis, i) => {
      const u = axes[(i + 1) % 3];
      const v = axes[(i + 2) % 3];
      const half = [size.getComponent(i) / 2, size.getComponent((i + 1) % 3) / 2, size.getComponent((i + 2) % 3) / 2];
      for (const sign of [1, -1]) {
        const n = axis.clone().multiplyScalar(sign);
        const corner = ([a, b]: number[]) =>
          this.push(centre.clone().addScaledVector(n, half[0]).addScaledVector(u, a * half[1]).addScaledVector(v, b * half[2]), n, 1, surface);
        const [a, b, c, d] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(corner);
        this.index.push(...(sign > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
      }
    });
    return this;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    geometry.setAttribute('tone', new BufferAttribute(new Float32Array(this.tone), 2));
    geometry.setIndex(this.index);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export function buildPart(part: Part): BufferGeometry {
  const r = radiusOf(part.dn);
  const s = socketOf(r);
  const k = r / 0.055;
  const solid = new Solid();

  switch (part.kind) {
    case 'pipe':
      return solid.socket(r).tube(r, s * 0.9, pipeLength(part)).build();

    case 'elbow': {
      const { angle, start, bendRadius, stub } = bendOf(part);
      const end = new Vector3(start + bendRadius * Math.sin(angle), 0, -bendRadius * (1 - Math.cos(angle)));
      return solid
        .socket(r)
        .bend(r, start, bendRadius, angle)
        .tube(r, 0, stub, end, new Vector3(Math.cos(angle), 0, -Math.sin(angle)))
        .build();
    }

    case 'tee': {
      const rb = radiusOf(part.dn2);
      const { angle, x, reach, length } = forkOf(part);
      const out = new Vector3(-Math.cos(angle), 0, -Math.sin(angle));
      const fork = new Vector3(x, 0, 0);
      return solid
        .socket(r)
        .tube(r, s * 0.9, length)
        .tube(rb, 0, reach - socketOf(rb) * 0.9, fork, out)
        .socket(rb, fork.clone().addScaledVector(out, reach), out.clone().negate())
        .build();
    }

    case 'coupling': {
      const length = couplingLength(r);
      const c = r;
      const [a, b] = [length * 0.04, length * 0.16];
      solid.spin(
        [
          [0, c * 1.1], [a, c * 1.17], [b, c * 1.17], [b + a, c * 1.27], [b + a * 5, c * 1.27], [b + a * 6, c * 1.17],
          [length - b - a * 6, c * 1.17], [length - b - a * 5, c * 1.27], [length - b - a, c * 1.27], [length - b, c * 1.17], [length - a, c * 1.17], [length, c * 1.1],
          [length, c * 1.02], [0, c * 1.02],
        ],
        { open: [0, length] },
      );
      for (const at of [length * 0.05, length * 0.88]) {
        solid.spin([[at, c * 1.03], [at, c * 0.95], [at + length * 0.07, c * 0.95], [at + length * 0.07, c * 1.03]], { surface: SURFACE.rubber, open: [0, length] });
      }
      return solid.build();
    }

    case 'cap': {
      const e = r * 0.55;
      return solid
        .spin([
          [0, r * 0.93], [0, r], [e, r], [e, r * 1.18], [e + 0.004 * k, r * 1.24], [e + 0.016 * k, r * 1.24], [e + 0.02 * k, r * 1.18],
          [e + 0.02 * k, r * 0.72], [e + 0.016 * k, r * 0.66], [e + 0.014 * k, 0.0001], [e, 0.0001], [e, r * 0.93],
        ])
        .build();
    }

    case 'reducer': {
      const { small, big, cone, length } = reducerOf(part);
      const start = socketOf(small);
      return solid
        .socket(small)
        .spin([[start, small], [start + cone * 0.2, small * 1.04], [start + cone * 0.8, big * 0.97], [start + cone, big], [start + cone, big * 0.9], [start, small * 0.9]])
        .tube(big, start + cone * 0.98, length)
        .build();
    }

    case 'valve': {
      const length = valveLength(r);
      const centre = length * 0.53;
      const up = new Vector3(0, 1, 0);
      const top = new Vector3(centre, r * 0.7, 0);
      const wall = r * 0.925;
      solid.spin([[r * 0.05, r], [length - r * 0.05, r], [length, r * 0.94], [length, wall], [0, wall], [0, r * 0.94]], { open: [0, length] });
      solid.spin([[-1.92, 1], [-1.82, 1.25], [-1.55, 1.42], [1.36, 1.42], [1.72, 1.25], [1.92, 1]].map(([x, q]) => [x * r, q * r] as const), {
        origin: new Vector3(centre, 0, 0),
        closed: false,
      });
      solid.spin([[0, 1.2], [0.82, 1.2], [0.9, 1.31], [1.02, 1.31]].map(([x, q]) => [x * r, q * r] as const), { origin: top, direction: up, closed: false });
      solid.spin(
        [[0.98, 0.002], [0.98, 1.38], [1.04, 1.44], [1.2, 1.44], [1.25, 1.38], [1.25, 1.06], [1.2, 1], [1.2, 0.002]].map(([x, q]) => [x * r, q * r] as const),
        { origin: top, direction: up, surface: SURFACE.lid },
      );
      for (let i = 0; i < 6; i++) {
        const t = (Math.PI / 3) * i + 0.3;
        const origin = top.clone().add(new Vector3(Math.cos(t), 0, Math.sin(t)).multiplyScalar(r * 1.22));
        solid.spin([[1.24, 0.002], [1.24, 0.115], [1.34, 0.1], [1.36, 0.002]].map(([x, q]) => [x * r, q * r] as const), {
          origin, direction: up, surface: SURFACE.steel, sides: 6, closed: false,
        });
      }
      return solid.build();
    }

    case 'box': {
      const centre = new Vector3(BOX.length / 2, 0, 0);
      return solid
        .slab(centre, new Vector3(BOX.length, BOX.height, BOX.width), SURFACE.carton)
        .slab(centre, new Vector3(BOX.length + 0.002, BOX.height + 0.002, BOX.width * 0.17), SURFACE.tape)
        .build();
    }
  }
}
