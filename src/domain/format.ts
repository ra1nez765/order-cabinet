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

export const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

export const idList = (items: { id: number }[]): string => items.map((item) => item.id).join(', ');

/** «2-3 рабочих дня после оплаты» → «2–3 рабочих дня после оплаты». */
export const formatEta = (eta: string): string => eta.replace(/(\d)-(\d)/g, '$1–$2');
