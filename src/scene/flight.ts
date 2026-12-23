import type { Box } from './callouts';
import { sceneLink } from './link';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const INTERRUPT = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

let finish: (() => void) | null = null;

/** Обрывает полёт, когда страница под ним сменилась. */
export const cancelFlight = (): void => finish?.();

interface Trip {
  image: HTMLImageElement;
  from: Box;
  /** Куда прилетает картинка и куда при этом прокручена страница. */
  to: () => Box;
  scrollTo: number;
  onLand: () => void;
}

/** Картинка детали плывёт по экрану, пока страница под ней прокручивается. Любое действие человека обрывает полёт. */
function fly({ image, from, to, scrollTo, onLand }: Trip) {
  finish?.();
  const ghost = image.cloneNode() as HTMLImageElement;
  const ratio = image.naturalWidth / image.naturalHeight || 1.5;
  const fit = (box: Box) => {
    const width = Math.min(box.right - box.left, (box.bottom - box.top) * ratio);
    return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, width };
  };
  ghost.className = 'flight';
  ghost.style.width = `${fit(from).width}px`;
  document.body.append(ghost);

  const startScroll = window.scrollY;
  const start = fit(from);
  const { left, right, top, bottom } = to();
  const target = fit({ left, right, top: top + startScroll - scrollTo, bottom: bottom + startScroll - scrollTo });
  const time = Math.min(1150, 720 + Math.abs(scrollTo - startScroll) * 0.35);
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    INTERRUPT.forEach((name) => window.removeEventListener(name, stop));
    finish = null;
    ghost.remove();
    onLand();
  };
  finish = stop;

  const began = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - began) / time));
    const k = ease(t);
    window.scrollTo({ top: startScroll + (scrollTo - startScroll) * ease(Math.min(1, t * 1.06)), behavior: 'instant' });
    // Деталь приподнимается к зрителю в середине пути и ложится точно на место.
    const arc = Math.sin(Math.PI * k);
    const x = start.x + (target.x - start.x) * k;
    const y = start.y + (target.y - start.y) * k - arc * 46;
    const scale = (start.width + (target.width - start.width) * k) / start.width + arc * 0.12;
    ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${arc * -7}deg) scale(${scale})`;
    if (t < 1) frame = requestAnimationFrame(tick);
    else stop();
  };
  tick(began);
  INTERRUPT.forEach((name) => window.addEventListener(name, stop, { passive: true }));
}

const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;

/** Ведёт от детали к её строке в списке и переводит туда фокус, не добавляя запись в историю. */
export function showRow(id: number): void {
  const row = document.getElementById(`item-${id}`);
  if (!row) return;
  const box = row.getBoundingClientRect();
  const scrollTo = Math.min(maxScroll(), Math.max(0, window.scrollY + box.top + box.height / 2 - window.innerHeight / 2));
  const image = row.querySelector<HTMLImageElement>('.thumb img');
  const from = sceneLink()?.boxOf(id);
  finish?.();
  row.focus({ preventScroll: true });
  if (calm() || !image || !from) {
    window.scrollTo({ top: scrollTo, behavior: calm() ? 'instant' : 'smooth' });
    return;
  }
  sceneLink()?.hide(id, true);
  row.classList.add('is-awaiting');
  fly({
    image,
    from,
    to: () => image.getBoundingClientRect(),
    scrollTo,
    onLand: () => {
      row.classList.remove('is-awaiting');
      sceneLink()?.hide(id, false);
    },
  });
}

/** Обратный путь: от строки к детали на схеме. */
export function showPart(id: number, image: HTMLImageElement | null): void {
  const scene = document.getElementById('scene');
  if (!scene) return;
  const box = scene.getBoundingClientRect();
  const scrollTo = Math.min(maxScroll(), Math.max(0, window.scrollY + box.top + box.height / 2 - window.innerHeight / 2));
  const target = sceneLink()?.boxOf(id);
  if (calm() || !image || !target) {
    window.scrollTo({ top: scrollTo, behavior: calm() ? 'instant' : 'smooth' });
    sceneLink()?.flash(id);
    return;
  }
  sceneLink()?.hide(id, true);
  fly({
    image,
    from: image.getBoundingClientRect(),
    to: () => sceneLink()?.boxOf(id) ?? target,
    scrollTo,
    onLand: () => {
      sceneLink()?.hide(id, false);
      sceneLink()?.flash(id);
    },
  });
}
