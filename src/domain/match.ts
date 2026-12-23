export interface Piece {
  text: string;
  /** Этот параметр есть в обоих названиях, пусть и записан по-разному. */
  same: boolean;
}

/** Параметры, по которым сверяют деталь: диаметр, класс жёсткости, длина, угол. */
const PARAMETER = /(?:Ду|DN)\s?(\d+(?:\/\d+)?)|SN(\d+)|(\d+)\s(мм|м)(?![а-яё])|(\d+)°/g;

/** Одинаковый ключ у разных записей одного параметра: «Ду110» и «DN110», «3 м» и «3000 мм». */
function keyOf([, diameter, stiffness, length, unit, angle]: RegExpMatchArray): string {
  if (diameter) return `диаметр ${diameter}`;
  if (stiffness) return `SN ${stiffness}`;
  if (length) return `длина ${Number(length) * (unit === 'м' ? 1000 : 1)}`;
  return `угол ${angle}`;
}

const keysOf = (name: string) => new Set([...name.matchAll(PARAMETER)].map(keyOf));

function split(name: string, shared: Set<string>): Piece[] {
  const pieces: Piece[] = [];
  let end = 0;
  for (const match of name.matchAll(PARAMETER)) {
    if (!shared.has(keyOf(match))) continue;
    if (match.index > end) pieces.push({ text: name.slice(end, match.index), same: false });
    pieces.push({ text: match[0], same: true });
    end = match.index + match[0].length;
  }
  if (end < name.length) pieces.push({ text: name.slice(end), same: false });
  return pieces;
}

/** Делит два названия одной позиции на части, чтобы страница могла показать, что в них совпало. */
export function compareNames(client: string, offer: string): { client: Piece[]; offer: Piece[] } {
  const offered = keysOf(offer);
  const shared = new Set([...keysOf(client)].filter((key) => offered.has(key)));
  return { client: split(client, shared), offer: split(offer, shared) };
}
