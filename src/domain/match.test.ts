import { describe, expect, it } from 'vitest';
import data from '../data/order.json';
import { compareNames, type Piece } from './match';

const same = (pieces: Piece[]) => pieces.filter((piece) => piece.same).map((piece) => piece.text);
const whole = (pieces: Piece[]) => pieces.map((piece) => piece.text).join('');

describe('compareNames', () => {
  it('находит один параметр в разной записи', () => {
    const { client, offer } = compareNames('Труба НПВХ для наружной канализации SN4 Ду110, 3 м', 'Труба ПВХ Sinikon DN110×3,2 SN4, 3000 мм');
    expect(same(client)).toEqual(['SN4', 'Ду110', '3 м']);
    expect(same(offer)).toEqual(['DN110', 'SN4', '3000 мм']);
  });

  it('не выделяет то, чего покупатель не просил или что не совпало', () => {
    expect(same(compareNames('Труба DN160, 3 м', 'Труба DN160 SN4, 3000 мм').offer)).toEqual(['DN160', '3000 мм']);
    expect(same(compareNames('Отвод DN110 45°', 'Отвод DN110, 87°').client)).toEqual(['DN110']);
    expect(same(compareNames('Тройник DN160/110', 'Тройник DN160').client)).toEqual([]);
  });

  it('понимает неразрывный пробел и не меняет ни одного символа', () => {
    expect(same(compareNames('Труба 3\u00a0м', 'Труба 3000\u00a0мм').client)).toEqual(['3\u00a0м']);
    for (const { clientName, supplierName } of data.items) {
      if (!supplierName) continue;
      const { client, offer } = compareNames(clientName, supplierName);
      expect([whole(client), whole(offer)]).toEqual([clientName, supplierName]);
      expect(same(client).length).toBeGreaterThan(0);
      expect(same(client).length).toBe(same(offer).length);
    }
  });
});
