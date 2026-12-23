/** Что за деталь стоит за названием в заявке. Всё, что ниже, читается из текста, номер позиции не важен. */
export type Kind = 'pipe' | 'elbow' | 'tee' | 'coupling' | 'cap' | 'valve' | 'reducer' | 'box';

export interface Part {
  id: number;
  kind: Kind;
  /** Основной диаметр, DN. */
  dn: number;
  /** Второй диаметр: отвод тройника или узкий конец перехода. */
  dn2: number;
  /** Угол отвода или ответвления, градусы. */
  angle: number;
  /** Длина трубы, метры. */
  length: number;
}

const KINDS: readonly [RegExp, Kind][] = [
  [/переход|редукц/i, 'reducer'],
  [/клапан|затвор/i, 'valve'],
  [/заглушк/i, 'cap'],
  [/тройник/i, 'tee'],
  [/отвод|колено/i, 'elbow'],
  [/муфт/i, 'coupling'],
  [/труб[аыу](?![а-яё])/i, 'pipe'],
];

const SIZES = [32, 40, 50, 63, 75, 90, 100, 110, 125, 140, 160, 200, 225, 250, 315, 400, 500];
const ANGLES = [15, 22, 30, 45, 60, 67, 87, 88, 90];
const number = (text: string) => Number(text.replace(',', '.'));

/** В прайсах латинские буквы часто стоят вместо похожих русских: «Tруба», «Отвoд», «Дy160». */
const LOOKALIKES: Record<string, string> = { a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', t: 'т', k: 'к', m: 'м', h: 'н', b: 'в' };
const cyrillic = (text: string): string => text.toLowerCase().replace(/[acekmhobptxy]/g, (letter) => LOOKALIKES[letter]);

/** Вид определяет то, что стоит до предлога: «хомут для трубы» — это хомут, «труба с муфтой» — труба. */
function kindOf(name: string): Kind {
  const head = cyrillic(name).split(/\s(?:для|с|со|под|к|на|в)\s/)[0];
  return KINDS.find(([pattern]) => pattern.test(head))?.[1] ?? 'box';
}

/** Размеры через «×», «/» или по одному: «DN160/110», «110×45», «Ду110», «160 мм». Стенка «3,2» и класс «SN4» сюда не попадают. */
function sizesOf(name: string): { diameters: number[]; angle: number | null } {
  const text = ` ${cyrillic(name)} `
    .replace(/(?:пэ|рe|ре|sdr|sдr|сн|sн|sn|рn|рн)\s*-?\s*\d+(?:[.,]\d+)?/g, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*(?:°|град)/g, ' ')
    .replace(/\d{4,}\s*мм|\d+(?:[.,]\d+)?\s*(?:м|кг|г|мл|л)(?![а-яё])/g, ' ');
  const chain = /(?:dn|дн|ду|dу|ø)\s*(\d{2,3})((?:\s*[/х×*-]\s*\d{1,3}(?:[.,]\d+)?)*)/.exec(text) ?? /[^\d.,](\d{2,3})(?!\d|[.,]\d)((?:\s*[/х×*-]\s*\d{1,3}(?:[.,]\d+)?)*)/.exec(text);
  if (!chain) return { diameters: [], angle: null };
  const numbers = [Number(chain[1]), ...(chain[2].match(/\d+(?:[.,]\d+)?/g) ?? []).map(number)];
  const last = numbers[numbers.length - 1];
  const angle = numbers.length > 1 && ANGLES.includes(last) && !/[/]\s*\d+\s*$/.test(chain[2]) ? last : null;
  return { diameters: (angle ? numbers.slice(0, -1) : numbers).filter((size) => SIZES.includes(size)), angle };
}

export function readPart(id: number, fullName: string): Part {
  const name = fullName.slice(0, 200);
  const kind = kindOf(name);
  const { diameters, angle: chained } = sizesOf(name);
  const dn = diameters.length ? Math.max(...diameters) : 110;
  const small = diameters.length ? Math.min(...diameters) : dn;

  const degrees = /(\d{2}(?:[.,]\d)?)\s*(?:°|град)/i.exec(name);
  const bends = kind === 'elbow' || kind === 'tee';
  const angle = degrees ? number(degrees[1]) : ((bends ? chained : null) ?? (kind === 'elbow' ? 87 : 45));

  const metres = /(\d+(?:[.,]\d+)?)\s*м(?![а-яёa-z])/i.exec(name);
  const millimetres = /(\d{4,5})\s*мм/i.exec(name);
  const length = metres ? number(metres[1]) : millimetres ? Number(millimetres[1]) / 1000 : 2;

  return { id, kind, dn, dn2: kind === 'reducer' && small === dn ? 50 : small, angle: Math.min(90, Math.max(15, angle)), length };
}

/** Какой картинкой показать деталь в строке списка. */
export function pictureOf({ kind, dn, dn2, angle, length }: Part): string {
  if (kind === 'pipe') return dn > 125 ? 'pipe-large' : length < 2.5 ? 'pipe-short' : 'pipe';
  if (kind === 'elbow') return angle > 60 ? 'elbow-steep' : 'elbow';
  if (kind === 'tee') return dn2 < dn ? 'tee-reducing' : 'tee';
  return kind;
}

/** Короткая маркировка, как её печатают на самой трубе: без слов, понятных и так. */
export const markOf = (name: string): string =>
  name.replace(/^труба\s+/i, '').replace(/\s*(?:для\s+)?наружной\s+канализации/i, '').replace(/,\s+/g, '  ').trim();
