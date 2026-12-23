/**
 * Снимает с трёхмерной сцены картинки для страницы: детали в список и кадры схемы, которые видны до её загрузки.
 * Открывается только при разработке, в сборку не входит. Запуск описан в README.
 */
import '@fontsource-variable/sofia-sans';
import data from '../src/data/order.json';
import { buildOrderView } from '../src/domain/order';
import type { Stage } from '../src/domain/types';
import { assemble } from '../src/scene/assembly';
import { ASPECT } from '../src/scene/camera';
import { markOf, pictureOf, readPart } from '../src/scene/catalog';
import { SceneEngine } from '../src/scene/engine';

const NAMES = [
  'Труба DN110, 3 м', 'Труба DN110, 2 м', 'Труба DN160, 3 м', 'Отвод DN110 45°', 'Отвод DN110 87°', 'Тройник DN110 45°',
  'Тройник DN160/110 45°', 'Муфта DN110', 'Заглушка DN110', 'Клапан обратный DN110', 'Переход DN160/110', 'Смазка',
];
const WIDTH = 1440;

/** Обрезает прозрачные поля и уменьшает до нужной ширины. */
function trim(source: HTMLCanvasElement, longest: number): string {
  const copy = new OffscreenCanvas(source.width, source.height).getContext('2d')!;
  copy.drawImage(source, 0, 0);
  const { data: pixels, width, height } = copy.getImageData(0, 0, source.width, source.height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] < 8) continue;
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
    }
  }
  const [w, h] = [right - left + 1, bottom - top + 1];
  const scale = Math.min(1, longest / Math.max(w, h));
  const out = document.createElement('canvas');
  [out.width, out.height] = [Math.round(w * scale), Math.round(h * scale)];
  const context = out.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, left, top, w, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/webp', 0.86);
}

async function shoot(): Promise<Record<string, string>> {
  await document.fonts.load("650 60px 'Sofia Sans Variable'", 'ПВХ DN110 SN4');
  const files: Record<string, string> = {};
  const canvas = document.querySelector('canvas')!;
  const engine = new SceneEngine(canvas, { calm: true });
  engine.resize(WIDTH, WIDTH / ASPECT, 1);
  for (const stage of ['received', 'matching', 'decision', 'payment', 'assembling', 'shipping', 'completed'] as Stage[]) {
    const { items } = buildOrderView(data, stage);
    const aside = new Set(items.filter((item) => item.state === 'excluded').map((item) => item.id));
    engine.show({
      stage,
      assembly: assemble(items.map((item) => readPart(item.id, item.clientName)), aside),
      items: items.map((item) => ({ id: item.id, state: item.state, painted: item.offer !== null, label: markOf(item.offer?.name ?? item.clientName) })),
    });
    engine.drawNow();
    files[`stills/${stage}`] = canvas.toDataURL('image/webp', 0.8);
  }
  engine.dispose();

  const second = canvas.cloneNode() as HTMLCanvasElement;
  canvas.replaceWith(second);
  const table = new SceneEngine(second, { calm: true, floor: false });
  table.resize(WIDTH, WIDTH / ASPECT, 1);
  NAMES.forEach((name, i) => {
    const part = readPart(i + 1, name);
    const assembly = assemble([part]);
    // Труба в списке смотрит раструбом вправо, как и большинство труб на схеме.
    if (part.kind === 'pipe') assembly.pieces[0].heading += Math.PI;
    for (const painted of [true, false]) {
      table.show({ stage: 'matching', assembly, items: [{ id: part.id, state: 'matched', painted, label: '' }] });
      table.drawNow();
      files[`parts/${pictureOf(part)}${painted ? '' : '-blank'}`] = trim(second, 280);
    }
  });
  table.dispose();
  return files;
}

Object.assign(window, { shoot });
