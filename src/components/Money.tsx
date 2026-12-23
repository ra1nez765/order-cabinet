import { formatMoney } from '../domain/format';

/** Крупная сумма: знак рубля меньше цифр, чтобы взгляд цеплялся за число. */
export function Money({ kopecks }: { kopecks: number }) {
  const text = formatMoney(kopecks);
  return (
    <>
      {text.slice(0, -1)}
      <span className="ruble">{text.slice(-1)}</span>
    </>
  );
}
