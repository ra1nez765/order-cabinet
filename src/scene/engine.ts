import {
  BufferAttribute, BufferGeometry, CylinderGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, Scene, ShadowMaterial, Vector2, Vector3, WebGLRenderer, type Material,
} from 'three';
import type { ItemState, Stage } from '../domain/types';
import type { Assembly, Joint, Piece } from './assembly';
import { ASPECT, fitCamera, FOV, frameOf, middleOf, pinOf, placeOf, project, viewOf, type Camera, type Frame, type Vec } from './camera';
import { buildPart } from './geometry';
import { partMaterial, printed, studioLight, type PartUniforms } from './materials';
import { BOX } from './shapes';

export interface ItemLook { id: number; state: ItemState; painted: boolean; label: string }
export interface SceneInput { assembly: Assembly; stage: Stage; items: readonly ItemLook[]; /** Левое поле кадра, если схема уступает место тексту. */ left?: number }

/** Пружина: доводит значение до цели и помнит скорость, поэтому движение можно прервать в любой момент. */
class Spring {
  target: number;
  velocity = 0;
  delay = 0;
  value: number;
  private stiffness: number;
  private damping: number;
  constructor(value: number, stiffness = 90, damping = 0.82) {
    this.value = value;
    this.target = value;
    this.stiffness = stiffness;
    this.damping = 2 * damping * Math.sqrt(stiffness);
  }
  to(target: number, delay = 0) {
    if (target !== this.target) this.delay = delay;
    this.target = target;
  }
  jump(value: number) {
    this.value = this.target = value;
    this.velocity = this.delay = 0;
  }
  /** true, пока движение не закончилось. */
  step(dt: number): boolean {
    if (this.delay > 0) {
      this.delay -= dt;
      return true;
    }
    for (let left = dt; left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    if (Math.abs(this.target - this.value) < 4e-4 && Math.abs(this.velocity) < 4e-3) {
      this.value = this.target;
      this.velocity = 0;
      return false;
    }
    return true;
  }
}

interface Actor {
  piece: Piece;
  group: Group;
  body: Mesh;
  uniforms: PartUniforms;
  print: Mesh<BufferGeometry, Material> | null;
  label: string;
  middle: readonly [number, number];
  x: Spring;
  y: Spring;
  lift: Spring;
  turn: Spring;
  roll: Spring;
  size: Spring;
  paint: Spring;
  ghost: Spring;
  glow: Spring;
  leaving: boolean;
  /** Тонкая линия от вынутой детали к её месту в сборке. */
  stem: Mesh;
  /** Через сколько секунд подпрыгнуть; 0 — не нужно. */
  hop: number;
}

const HEIGHT = 0.1;
const DRAG_LIMIT = { azimuth: 62, up: 26, down: 22 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Живая схема. Рисует кадр, только когда что-то движется: в покое видеокарта и батарея отдыхают. */
export class SceneEngine {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, ASPECT, 1, 40);
  private key = new DirectionalLight('#fff3e2', 2.1);
  private top = new DirectionalLight('#dff1ff', 0.5);
  private actors = new Map<number, Actor>();
  private rods = new Map<string, { mesh: Mesh; joint: Joint }>();
  private rodMaterial = new MeshBasicMaterial({ color: '#d7ecf1', transparent: true, opacity: 0.62 });
  private input: SceneInput | null = null;
  private azimuth = new Spring(0, 34, 1);
  private elevation = new Spring(0, 34, 1);
  private dragAzimuth = new Spring(0, 46, 0.9);
  private dragElevation = new Spring(0, 46, 0.9);
  private gleam = { value: -9 };
  private gleamDelay = 0;
  private eye: Camera | null = null;
  private frame = 0;
  private last = 0;
  private visible = true;
  private dragging = false;
  private raycaster = new Raycaster();
  private canvas: HTMLCanvasElement;
  private calm: boolean;
  /** Вызывается после каждого кадра: подписи поверх сцены едут вместе с деталями. */
  onFrame: () => void = () => {};
  /** Вызывается один раз, когда сцену можно показывать. */
  onReady: () => void = () => {};
  private held = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, { calm = false, floor: withFloor = true } = {}) {
    this.canvas = canvas;
    this.calm = calm;
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, failIfMajorPerformanceCaveat: true, powerPreference: 'high-performance' });
    // Проверка ошибок заставляет страницу ждать видеокарту, на готовом сайте она не нужна.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.environmentIntensity = 0.85;

    for (const [light, place, radius] of [[this.key, new Vector3(-2.2, 4.6, -2.4), 5], [this.top, new Vector3(0.5, 6, 0.8), 14]] as const) {
      light.position.copy(place);
      light.castShadow = true;
      light.shadow.mapSize.set(2048, 2048);
      light.shadow.radius = radius;
      light.shadow.bias = -0.0004;
      light.shadow.normalBias = 0.012;
      light.shadow.intensity = 1;
      this.scene.add(light, light.target);
    }
    const floor = new Mesh(new PlaneGeometry(16, 16), new ShadowMaterial({ color: '#021a22', opacity: 0.62 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    if (withFloor) this.scene.add(floor);
  }

  resize(width: number, height: number, ratio: number) {
    if (!width || !height) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.wake();
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    if (visible) this.wake();
  }

  /** Новое состояние или новый список: оставшиеся детали переезжают, лишние убираются, новые ложатся на пол. */
  show(input: SceneInput) {
    const first = !this.input;
    this.scene.environment ??= studioLight(this.renderer);
    const previous = this.input;
    this.input = input;
    const { assembly, stage, items } = input;
    const instant = this.calm;
    const looks = new Map(items.map((item) => [item.id, item]));
    const view = viewOf(stage);
    const settle = first && !this.arriving;

    if (settle || instant) {
      this.azimuth.jump(view.azimuth);
      this.elevation.jump(view.elevation);
    } else {
      if (first) {
        this.azimuth.jump(view.azimuth - 16);
        this.elevation.jump(view.elevation + 10);
      }
      this.azimuth.to(view.azimuth);
      this.elevation.to(view.elevation);
    }

    const kept = new Set<number>();
    assembly.pieces.forEach((piece, order) => {
      const look = looks.get(piece.id);
      if (!look) return;
      kept.add(piece.id);
      const old = this.actors.get(piece.id);
      const same = old && !old.leaving && JSON.stringify(old.piece.part) === JSON.stringify(piece.part);
      if (old && !same) {
        // На этом номере теперь другой товар: прежняя деталь уходит сама, под служебным номером.
        this.actors.delete(piece.id);
        this.actors.set(--this.lastGone, old);
      }
      const actor = same ? old : this.create(piece, look);
      const wasTogether = previous && placeOf(actor.piece, previous.stage, look.state);
      if (actor.label !== look.label || actor.piece.heading !== piece.heading) this.relabel(actor, piece, look.label);
      actor.piece = piece;
      actor.middle = middleOf(piece);
      const place = placeOf(piece, stage, look.state);
      const ghost = look.state === 'excluded' ? 1 : 0;
      const painted = look.painted ? 1 : 0;

      if (instant || settle) {
        for (const [spring, value] of [[actor.x, place.x], [actor.y, place.y], [actor.lift, place.lift], [actor.turn, place.turn + piece.heading], [actor.size, 1], [actor.paint, painted], [actor.ghost, ghost]] as const) spring.jump(value);
        return;
      }
      const wait = order * 0.045;
      if (!same) {
        actor.x.jump(place.x);
        actor.y.jump(place.y);
        actor.turn.jump(place.turn + piece.heading + 0.35);
        actor.lift.jump(0.9);
        actor.size.jump(0.001);
        actor.size.to(1, 0.12 + wait);
        actor.lift.to(place.lift, 0.12 + wait);
        actor.paint.jump(0);
        actor.paint.to(painted, 0.5 + wait * 1.6);
      } else {
        // Линия собирается от середины к краям, краска идёт по деталям одна за другой.
        const closing = wasTogether && Math.hypot(place.x - wasTogether.x, place.y - wasTogether.y) > 0.01;
        if (closing && ['pipe', 'coupling', 'cap'].includes(piece.part.kind)) actor.roll.velocity = 5.5;
        actor.x.to(place.x, wait);
        actor.y.to(place.y, wait);
        actor.lift.to(place.lift, wait);
        actor.paint.to(painted, wait * 1.7);
      }
      actor.turn.to(place.turn + piece.heading, wait);
      actor.ghost.to(ghost);
    });

    for (const [id, actor] of this.actors) {
      if (kept.has(id)) continue;
      if (instant) this.remove(id);
      else {
        actor.leaving = true;
        actor.size.to(0);
        actor.lift.to(0.4);
      }
    }

    for (const { mesh } of this.rods.values()) {
      mesh.geometry.dispose();
      this.scene.remove(mesh);
    }
    this.rods.clear();
    for (const joint of assembly.joints) {
      const mesh = new Mesh(new CylinderGeometry(0.0021, 0.0021, 1, 6).rotateZ(Math.PI / 2), this.rodMaterial);
      this.scene.add(mesh);
      this.rods.set(`${joint.socket}-${joint.spigot}`, { mesh, joint });
    }
    if (stage === 'completed' && !first && !instant) this.sweep(0.95);
    if (first) {
      // Все шейдеры готовим сразу: иначе первая же надпись или осевая линия остановит анимацию на четверть секунды.
      const primer = printed('0', '#000');
      if (primer) {
        const mesh = new Mesh(new PlaneGeometry(0.01, 0.01), primer.material);
        mesh.visible = false;
        this.scene.add(mesh);
      }
      // Видеокарта собирает шейдеры сама, страница в это время не стоит: первый кадр рисуем, когда всё готово.
      this.held = true;
      void this.renderer.compileAsync(this.scene, this.camera).then(() => {
        this.held = false;
        if (this.disposed) return;
        this.onReady();
        this.wake();
      });
    }
    if (first || instant) this.eye = null;
    this.wake();
  }

  private lastGone = 0;
  /** Заявку открыли без готового кадра под сценой: детали ложатся на пол по одной. */
  arriving = false;

  /** Блик проходит по всей линии слева направо. */
  sweep(delay = 0) {
    if (this.calm) return;
    this.gleamDelay = delay;
    this.gleam.value = -2.2;
    this.wake();
  }

  /** Рисует кадр сразу, не дожидаясь экрана: так снимаются готовые картинки. */
  drawNow() {
    this.step(0);
    this.draw();
  }

  /** Первое знакомство: по схеме пробегает волна и блик. Собранная линия не подпрыгивает, иначе стыки разойдутся. */
  greet() {
    if (this.calm || !this.input) return;
    const loose = !['assembling', 'shipping', 'completed'].includes(this.input.stage);
    if (loose) this.input.assembly.pieces.forEach(({ id }, order) => {
      const actor = this.actors.get(id);
      if (!actor) return;
      actor.hop = 0.5 + order * 0.055;
    });
    this.sweep(0.55);
  }

  private shapes = new Map<number, BufferGeometry>();
  /** Готовит формы по одной, отдавая странице время между ними: так она не замирает при открытии. */
  async prepare(pieces: readonly Piece[], pause: () => Promise<void>) {
    this.scene.environment = studioLight(this.renderer);
    await pause();
    if (this.disposed) return;
    for (const { id, part } of pieces) {
      this.shapes.set(id, buildPart(part));
      await pause();
      if (this.disposed) return;
    }
  }

  forget() {
    this.shapes.forEach((shape) => shape.dispose());
    this.shapes.clear();
  }

  private create(piece: Piece, look: ItemLook): Actor {
    const geometry = this.shapes.get(piece.id) ?? buildPart(piece.part);
    this.shapes.delete(piece.id);
    const box = geometry.boundingBox!;
    const uniforms: PartUniforms = {
      uPaint: { value: 0 }, uFrom: { value: box.min.x }, uTo: { value: box.max.x }, uGhost: { value: 0 }, uGlow: { value: 0 }, uGleam: this.gleam,
    };
    const body = new Mesh(geometry, partMaterial(uniforms));
    body.castShadow = body.receiveShadow = true;
    body.userData.id = piece.id;
    const group = new Group();
    group.add(body);
    this.scene.add(group);
    const actor: Actor = {
      piece, group, body, uniforms, print: null, label: '', middle: middleOf(piece), leaving: false, hop: 0, stem: new Mesh(new CylinderGeometry(0.0021, 0.0021, 1, 6), this.rodMaterial),
      x: new Spring(piece.x, 78, 0.8), y: new Spring(piece.y, 78, 0.8), lift: new Spring(0, 70, 0.72), turn: new Spring(piece.heading, 60, 0.85),
      roll: new Spring(0, 40, 0.7), size: new Spring(1, 120, 0.8), paint: new Spring(0, 14, 1), ghost: new Spring(0, 40, 1), glow: new Spring(0, 160, 0.7),
    };
    actor.stem.visible = false;
    this.scene.add(actor.stem);
    this.actors.set(piece.id, actor);
    this.relabel(actor, piece, look.label);
    return actor;
  }

  /** Пока идёт подбор, на трубе название из заявки, потом — маркировка найденного товара. */
  private relabel(actor: Actor, piece: Piece, label: string) {
    this.unprint(actor);
    actor.label = label;
    actor.print = this.print(piece, label);
    if (actor.print) actor.group.add(actor.print);
  }

  private unprint(actor: Actor) {
    if (!actor.print) return;
    actor.group.remove(actor.print);
    actor.print.geometry.dispose();
    (actor.print.material as Material & { map?: { dispose(): void } }).map?.dispose();
    actor.print.material.dispose();
    actor.print = null;
  }

  private remove(id: number) {
    const actor = this.actors.get(id);
    if (!actor) return;
    this.scene.remove(actor.group, actor.stem);
    actor.stem.geometry.dispose();
    actor.body.geometry.dispose();
    (actor.body.material as Material).dispose();
    this.unprint(actor);
    this.actors.delete(id);
  }

  /** Маркировка: изогнутая полоска на боку трубы, развёрнутая к зрителю и читаемая слева направо. */
  private print(piece: Piece, text: string): Actor['print'] {
    const { kind } = piece.part;
    if ((kind !== 'pipe' && kind !== 'box') || !text) return null;
    const ink = printed(text, kind === 'pipe' ? '#2b0f04' : '#3a2412');
    if (!ink) return null;
    const length = piece.shape.outlet?.x ?? BOX.length;
    const radius = piece.shape.radius;

    if (kind === 'box') {
      const width = BOX.length * 0.82;
      const geometry = new PlaneGeometry(width, Math.min(width / ink.ratio, BOX.width * 0.3)).rotateX(-Math.PI / 2);
      geometry.translate(BOX.length / 2, BOX.height / 2 + 0.002, BOX.width * 0.3);
      return new Mesh(geometry, ink.material);
    }

    const toward = new Vector3(-0.1, 0.72, 0.69).applyQuaternion(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), piece.heading).invert());
    const middle = Math.atan2(toward.z, toward.y);
    const axis = new Vector3(Math.cos(piece.heading), 0, -Math.sin(piece.heading));
    const sign = axis.x - axis.z * 0.2 >= 0 ? 1 : -1;
    const room = length - radius * 2.6;
    const tall = Math.min(radius * 0.5, (room * 0.9) / ink.ratio);
    const wide = tall * ink.ratio;
    const from = radius * 1.7 + room / 2;
    const rows = 6;
    const position: number[] = [];
    const normal: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= rows; i++) {
      // Верх букв там, куда указывает «нормаль × направление текста».
      const t = middle - sign * (i / rows - 0.5) * (tall / radius);
      for (const side of [0, 1]) {
        position.push(from + sign * (side - 0.5) * wide, Math.cos(t) * radius * 1.004, Math.sin(t) * radius * 1.004);
        normal.push(0, Math.cos(t), Math.sin(t));
        uv.push(side, i / rows);
      }
      if (i < rows) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    geometry.setIndex(index);
    return new Mesh(geometry, ink.material);
  }

  private wake() {
    if (this.frame || this.held || !this.visible || !this.input) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.05) : 1 / 60;
    this.last = now;
    const moving = this.step(dt);
    this.draw();
    if (moving && this.visible) this.frame = requestAnimationFrame(this.tick);
  };

  private step(dt: number): boolean {
    let moving = false;
    const run = (spring: Spring) => {
      if (spring.step(dt)) moving = true;
    };
    for (const [id, actor] of this.actors) {
      for (const spring of [actor.x, actor.y, actor.lift, actor.turn, actor.roll, actor.size, actor.paint, actor.ghost, actor.glow]) run(spring);
      if (actor.hop > 0) {
        moving = true;
        actor.hop -= dt;
        if (actor.hop <= 0) actor.lift.velocity += 0.75;
      }
      if (actor.leaving && actor.size.value < 0.02) this.remove(id);
    }
    [this.azimuth, this.elevation].forEach(run);
    if (!this.dragging) [this.dragAzimuth, this.dragElevation].forEach(run);
    if (this.gleam.value > -9) {
      moving = true;
      if (this.gleamDelay > 0) this.gleamDelay -= dt;
      else this.gleam.value += dt * 3.4;
      if (this.gleam.value > 4) this.gleam.value = -9;
    }
    return this.aim(dt) || moving || this.dragging;
  }

  private get frameNow(): Frame {
    const { stage, left } = this.input!;
    const frame = frameOf(stage);
    return left === undefined ? frame : { ...frame, left };
  }

  /** Камера всегда отъезжает ровно настолько, чтобы в кадр вошла вся схема. */
  private aim(dt: number): boolean {
    const points: [Vec, number][] = [];
    for (const actor of this.actors.values()) {
      if (actor.leaving) continue;
      const cos = Math.cos(actor.turn.target - actor.piece.heading);
      const sin = Math.sin(actor.turn.target - actor.piece.heading);
      for (const [px, py, radius] of this.spine(actor)) {
        const [dx, dy] = [px - actor.middle[0], py - actor.middle[1]];
        const x = actor.middle[0] + dx * cos - dy * sin - actor.piece.x + actor.x.value;
        const y = actor.middle[1] + dx * sin + dy * cos - actor.piece.y + actor.y.value;
        points.push([[x, HEIGHT + actor.lift.target, -y], radius * 1.3]);
      }
    }
    const goal = fitCamera(points, this.azimuth.value + this.dragAzimuth.value, this.elevation.value + this.dragElevation.value, this.frameNow);
    const ease = this.eye ? 1 - Math.exp(-dt * 9) : 1;
    const before = this.eye?.position ?? goal.position;
    // Ракурс меняется пружинами, поэтому сглаживаем только отъезд: расстояние и центр кадра.
    const inBasis = (p: Vec, basis: Camera) => [basis.right, basis.up, basis.back].map((axis) => axis[0] * p[0] + axis[1] * p[1] + axis[2] * p[2]);
    const from = this.eye ? inBasis(before, this.eye) : inBasis(goal.position, goal);
    const to = inBasis(goal.position, goal);
    const now = from.map((value, i) => value + (to[i] - value) * ease);
    this.eye = { ...goal, position: [0, 1, 2].map((i) => goal.right[i] * now[0] + goal.up[i] * now[1] + goal.back[i] * now[2]) as unknown as Vec };
    return to.some((value, i) => Math.abs(value - now[i]) > 5e-4);
  }

  private spines = new WeakMap<Piece, [number, number, number][]>();
  private spine({ piece }: Actor) {
    let known = this.spines.get(piece);
    if (!known) {
      known = piece.shape.spine.map(([x, y, radius]) => {
        const my = y * piece.mirror;
        return [piece.x + x * Math.cos(piece.heading) - my * Math.sin(piece.heading), piece.y + x * Math.sin(piece.heading) + my * Math.cos(piece.heading), radius];
      });
      this.spines.set(piece, known);
    }
    return known;
  }

  private draw() {
    const { eye } = this;
    if (!eye) return;
    this.camera.position.set(...eye.position);
    this.camera.up.set(...eye.up);
    this.camera.lookAt(eye.position[0] - eye.back[0], eye.position[1] - eye.back[1], eye.position[2] - eye.back[2]);

    let [left, right, near, far] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const actor of this.actors.values()) {
      const { piece, group, body, uniforms, middle } = actor;
      // Поворот идёт вокруг середины детали, а начало её координат — на входе.
      const turn = actor.turn.value - piece.heading;
      const [dx, dy] = [piece.x - middle[0], piece.y - middle[1]];
      const size = Math.max(0.001, actor.size.value);
      const x = middle[0] - piece.x + actor.x.value + (dx * Math.cos(turn) - dy * Math.sin(turn)) * size;
      const y = middle[1] - piece.y + actor.y.value + (dx * Math.sin(turn) + dy * Math.cos(turn)) * size;
      group.position.set(x, HEIGHT + actor.lift.value + actor.glow.value * 0.035, -y);
      group.rotation.set(0, actor.turn.value, 0);
      group.scale.setScalar(size);
      body.rotation.x = (piece.mirror < 0 ? Math.PI : 0) + actor.roll.value;
      actor.stem.visible = actor.lift.target > 0.15 && actor.lift.value > 0.12 && !actor.leaving;
      actor.stem.position.set(middle[0] - piece.x + actor.x.value, HEIGHT + actor.lift.value / 2, -(middle[1] - piece.y + actor.y.value));
      actor.stem.scale.y = Math.max(0.001, actor.lift.value);
      uniforms.uPaint.value = clamp(actor.paint.value, 0, 1);
      uniforms.uGhost.value = actor.ghost.value;
      uniforms.uGlow.value = actor.glow.value;
      if (actor.print) {
        actor.print.rotation.x = actor.roll.value;
        actor.print.material.opacity = clamp(actor.paint.value * 3 - 2, 0, 1) * 0.82;
        actor.print.visible = actor.print.material.opacity > 0.01;
      }
      [left, right] = [Math.min(left, x - 1), Math.max(right, x + 1)];
      [near, far] = [Math.min(near, -y - 1), Math.max(far, -y + 1)];
    }
    for (const { mesh, joint } of this.rods.values()) this.placeRod(mesh, joint);

    // Карта теней накрывает ровно схему, иначе на длинной линии тень станет ступенчатой.
    const centre = new Vector3((left + right) / 2, 0, (near + far) / 2);
    const reach = Math.max(right - left, far - near) / 2;
    for (const light of [this.key, this.top]) {
      const offset = light === this.key ? new Vector3(-2.2, 4.6, -2.4) : new Vector3(0.5, 6, 0.8);
      light.target.position.copy(centre);
      light.position.copy(centre).add(offset);
      const box = light.shadow.camera;
      if (Math.abs(box.right - reach) > 0.05) {
        [box.left, box.right, box.top, box.bottom, box.near, box.far] = [-reach, reach, reach, -reach, 0.5, 12];
        box.updateProjectionMatrix();
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.onFrame();
  }

  /** Осевая линия между раздвинутыми деталями, как на сборочном чертеже. */
  private placeRod(mesh: Mesh, joint: Joint) {
    const socket = this.actors.get(joint.socket);
    const spigot = this.actors.get(joint.spigot);
    const moved = (actor: Actor) => [actor.x.value - actor.piece.x, actor.y.value - actor.piece.y];
    const turned = (actor: Actor) => Math.abs(actor.turn.value - actor.piece.heading) > 0.03 || actor.lift.value > 0.03 || actor.size.value < 0.9;
    mesh.visible = false;
    if (!socket || !spigot || turned(socket) || turned(spigot)) return;
    const [ax, ay] = moved(socket);
    const [bx, by] = moved(spigot);
    const [dx, dy] = [bx - ax, by - ay];
    const gap = Math.hypot(dx, dy);
    if (gap < 0.05) return;
    // Пока деталь возвращается издалека, она не на оси, и линия указывала бы в пустоту.
    if (Math.abs(dx * Math.sin(joint.heading) - dy * Math.cos(joint.heading)) > 0.03) return;
    mesh.visible = true;
    mesh.position.set(joint.x + ax + dx / 2, HEIGHT, -(joint.y + ay + dy / 2));
    mesh.rotation.y = joint.heading;
    mesh.scale.x = gap;
  }

  /** Что под курсором. Координаты в пикселях окна. */
  pick(clientX: number, clientY: number): number | null {
    const box = this.canvas.getBoundingClientRect();
    if (!box.width) return null;
    this.raycaster.setFromCamera(new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.camera);
    const bodies = [...this.actors.values()].filter((actor) => !actor.leaving).map((actor) => actor.body);
    const id = this.raycaster.intersectObjects(bodies, false)[0]?.object.userData.id;
    return typeof id === 'number' ? id : null;
  }

  point(id: number | null) {
    for (const actor of this.actors.values()) actor.glow.to(actor.piece.id === id ? 1 : 0);
    this.wake();
  }

  /** Короткий подскок: показывает, о какой детали речь. */
  bounce(id: number) {
    const actor = this.actors.get(id);
    if (!actor || this.calm) return;
    actor.lift.velocity = 1.5;
    actor.glow.velocity = 14;
    this.wake();
  }

  /** Точка, к которой идёт выноска, в долях сцены. */
  spot(id: number): [x: number, y: number] | null {
    const actor = this.actors.get(id);
    if (!actor || !this.eye) return null;
    const [x, y] = pinOf(actor.piece);
    return project(this.eye, [x - actor.piece.x + actor.x.value, HEIGHT + actor.lift.value, -(y - actor.piece.y + actor.y.value)]);
  }

  /** Прямоугольник детали в долях сцены. */
  extent(id: number): { left: number; top: number; right: number; bottom: number } | null {
    const actor = this.actors.get(id);
    const { eye } = this;
    if (!actor || !eye) return null;
    const dots = this.spine(actor).flatMap(([x, y, r]) =>
      [[-r, 0], [r, 0], [0, -r], [0, r]].map(([ox, oh]) => project(eye, [x - actor.piece.x + actor.x.value + ox, HEIGHT + actor.lift.value + oh, -(y - actor.piece.y + actor.y.value)])),
    );
    const xs = dots.map(([x]) => x);
    const ys = dots.map(([, y]) => y);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  }

  hide(id: number, hidden: boolean) {
    this.actors.get(id)?.size.to(hidden ? 0.001 : 1);
    this.wake();
  }

  drag(dx: number, dy: number) {
    this.dragging = true;
    this.dragAzimuth.jump(clamp(this.dragAzimuth.value - dx * 0.28, -DRAG_LIMIT.azimuth, DRAG_LIMIT.azimuth));
    this.dragElevation.jump(clamp(this.dragElevation.value + dy * 0.2, -DRAG_LIMIT.down, DRAG_LIMIT.up));
    this.wake();
  }

  /** Схему отпустили: она возвращается в ракурс, под который расставлены подписи. */
  release() {
    this.dragging = false;
    this.dragAzimuth.to(0);
    this.dragElevation.to(0);
    this.wake();
  }

  /** Лёгкий поворот вслед за курсором. x и y от −1 до 1. */
  lean(x: number, y: number) {
    if (this.dragging || this.calm) return;
    this.dragAzimuth.to(-x * 3.2);
    this.dragElevation.to(y * 1.8);
    this.wake();
  }

  dispose() {
    this.disposed = true;
    this.forget();
    cancelAnimationFrame(this.frame);
    this.visible = false;
    [...this.actors.keys()].forEach((id) => this.remove(id));
    for (const { mesh } of this.rods.values()) mesh.geometry.dispose();
    this.rodMaterial.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
