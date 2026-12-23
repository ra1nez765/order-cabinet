const whole = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 13178600 → «131 786 ₽». Копейки показываем, только если они есть. */
export function formatMoney(kopecks: number): string {
  const formatter = kopecks % 100 === 0 ? whole : cents;
  return `${formatter.format(kopecks / 100)}\u00a0₽`;
}

/** Не отрывает единицу измерения от числа: «3000 мм», «3 м». */
export const keepUnits = (name: string): string => name.replace(/(\d) (мм|м)(?![а-яё])/gi, '$1\u00a0$2');

const rules = new Intl.PluralRules('ru-RU');

export function plural(count: number, one: string, few: string, many: string): string {
  const form = rules.select(count);
  return form === 'one' ? one : form === 'few' ? few : many;
}

/** «Тройник DN110» → «тройник DN110», но «DN110» и «ПВХ» не трогаем. */
export const lowerFirst = (text: string): string => text.replace(/^[А-ЯЁ](?=[а-яё])/, (letter) => letter.toLowerCase());

/** «2-3 рабочих дня» → «2–3 рабочих дня». Символ \u2060 не даёт перенести строку внутри «2–3». */
export const formatEta = (eta: string): string => eta.replace(/(\d)-(\d)/g, '$1\u2060–\u2060$2');
