import { useEffect, useLayoutEffect, type RefObject } from 'react';

const places = new WeakMap<Element, number>();
const blocksOf = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('.scene-wrap, .track')];
const remember = (box: HTMLElement) => blocksOf(box).forEach((block) => places.set(block, block.offsetTop));

/**
 * На телефоне блоки стоят друг под другом, и в новом состоянии текст над схемой становится выше или ниже.
 * Схема и ход заказа переезжают на новое место плавно, чтобы взгляд их не терял.
 */
export function useGlide(ref: RefObject<HTMLElement | null>, moment: string) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    if (window.matchMedia('(max-width: 1180px) and (prefers-reduced-motion: no-preference)').matches) {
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
