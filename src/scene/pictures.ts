import type { Stage } from '../domain/types';
import { pictureOf, type Part } from './catalog';

/** Готовые изображения сняты с этой же трёхмерной сцены: см. art/README.md. */
const parts = import.meta.glob<string>('../assets/parts/*.webp', { eager: true, query: '?url', import: 'default' });
const stills = import.meta.glob<string>('../assets/stills/*.webp', { eager: true, query: '?url', import: 'default' });

export const partPicture = (part: Part, blank: boolean): string => parts[`../assets/parts/${pictureOf(part)}${blank ? '-blank' : ''}.webp`];

/** Кадр схемы из задания: виден сразу, пока загружается живая сцена, и остаётся, если она не запустилась. */
export const stillOf = (stage: Stage): string | null => stills[`../assets/stills/${stage}.webp`] ?? null;
