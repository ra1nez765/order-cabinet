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

/** Порядок важен: «клапан» и «заглушка» проверяются раньше, чем слова, которые могут стоять рядом с ними. */
const KINDS: readonly [RegExp, Kind][] = [
  [/клапан|затвор/i, 'valve'],
  [/заглушк/i, 'cap'],
  [/тройник/i, 'tee'],
  [/отвод|колено|полуотвод/i, 'elbow'],
  [/переход|редукц|патрубок переходн/i, 'reducer'],
  [/муфт/i, 'coupling'],
  [/труб[аыу](?![а-яё])/i, 'pipe'],
];

const SIZES = [32, 40, 50, 75, 90, 100, 110, 125, 160, 200, 250, 315, 400, 500];
const number = (text: string) => Number(text.replace(',', '.'));

/** Ищем «DN160/110», «Ду110», «110×45» и просто «110». Длина «3000 мм» и угол «45°» диаметром не считаются. */
function diameters(name: string): number[] {
  const text = ` ${name.replace(/\d+(?:[.,]\d+)?\s*(?:°|град|мм|м(?![а-яё]))/gi, ' ')} `;
  const found =
    /(?:DN|Ду|Ø)\s*(\d{2,3})(?:\s*[/xх×-]\s*(\d{2,3})(?![\d,.]))?/i.exec(text) ??
    /[^\d,.](\d{2,3})\s*[/xх×-]\s*(\d{2,3})(?![\d,.])/i.exec(text) ??
    /[^\d,.A-Za-z](\d{2,3})(?![\d,.])/.exec(text);
  return (found?.slice(1) ?? []).map(Number).filter((size) => SIZES.includes(size));
}

export function readPart(id: number, name: string): Part {
  const kind = KINDS.find(([pattern]) => pattern.test(name))?.[1] ?? 'box';
  const found = diameters(name);
  const [dn, dn2] = found.length > 1 ? [Math.max(...found), Math.min(...found)] : [found[0] ?? 110, found[0] ?? 110];

  const degrees = /(\d{2}(?:[.,]\d)?)\s*(?:°|град)/i.exec(name);
  const angle = degrees ? number(degrees[1]) : kind === 'elbow' ? 87 : 45;

  const metres = /(\d+(?:[.,]\d+)?)\s*м(?![а-яё])/i.exec(name);
  const millimetres = /(\d{3,5})\s*мм/i.exec(name);
  const length = metres ? number(metres[1]) : millimetres ? Number(millimetres[1]) / 1000 : 2;

  return { id, kind, dn, dn2: kind === 'reducer' && dn2 === dn ? 50 : dn2, angle: Math.min(90, Math.max(15, angle)), length };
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
