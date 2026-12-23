import { useEffect, useLayoutEffect, type RefObject } from 'react';

const places = new WeakMap<Element, number>();
const blocksOf = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('.scene-wrap, .track')];

/** Слова прежнего состояния: React их уже убрал, но им ещё нужно погаснуть. */
interface Words { element: HTMLElement; parent: HTMLElement; top: number; left: number; width: number }
const words = new WeakMap<HTMLElement, Words[]>();

/** Высота подложки под окном статуса. Есть только на телефоне. */
const windows = new WeakMap<HTMLElement, number>();
const windowOf = (box: HTMLElement) => {
  // Высоту берём по последнему блоку внутри: у самой подложки посреди анимации она промежуточная.
  const last = box.querySelector<HTMLElement>('.decide:not(.is-gone)');
  return last && getComputedStyle(box, '::before').content !== 'none' ? last.offsetTop + last.offsetHeight : 0;
};

const remember = (box: HTMLElement) => {
  windows.set(box, windowOf(box));
  blocksOf(box).forEach((block) => places.set(block, block.offsetTop));
  words.set(box, [...box.querySelectorAll<HTMLElement>(':is(.status-text, .decide):not(.is-gone)')].map((element) => {
    const parent = element.parentElement!;
    const [at, from] = [element.getBoundingClientRect(), parent.getBoundingClientRect()];
    return { element, parent, top: at.top - from.top, left: at.left - from.left, width: at.width };
  }));
};

/** Старый текст гаснет на своём месте под новым, поэтому экран ни на миг не пустеет. */
function fadeOut({ element, parent, top, left, width }: Words) {
  const ghost = element.cloneNode(true) as HTMLElement;
  ghost.className += ' is-gone';
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.querySelectorAll('[id]').forEach((child) => child.removeAttribute('id'));
  Object.assign(ghost.style, { top: `${top}px`, left: `${left}px`, width: `${width}px` });
  parent.append(ghost);
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.then(() => ghost.remove(), () => ghost.remove());
}

/**
 * На телефоне блоки стоят друг под другом, и в новом состоянии текст над схемой становится выше или ниже.
 * Прежние слова гаснут, а схема и ход заказа переезжают на новое место плавно, чтобы взгляд их не терял.
 */
export function useGlide(ref: RefObject<HTMLElement | null>, moment: string) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    if (window.matchMedia('(max-width: 1180px) and (prefers-reduced-motion: no-preference)').matches) {
      box.querySelectorAll('.is-gone').forEach((ghost) => ghost.remove());
      words.get(box)?.filter(({ element }) => !element.isConnected).forEach((old) => fadeOut(old));
      const [before, now] = [windows.get(box) ?? 0, windowOf(box)];
      if (before && now && before !== now) {
        box.animate([{ height: `${before}px` }, { height: `${now}px` }], { pseudoElement: '::before', duration: 650, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      }
      for (const block of blocksOf(box)) {
        const shift = (places.get(block) ?? block.offsetTop) - block.offsetTop;
        if (shift) block.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      }
    }
    remember(box);
  }, [ref, moment]);

  // Шрифт и поворот экрана тоже двигают блоки, но это не смена состояния: просто запоминаем новые места.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new ResizeObserver(() => remember(box));
    observer.observe(box);
    return () => observer.disconnect();
  }, [ref]);
}
