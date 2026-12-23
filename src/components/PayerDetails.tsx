import { STAGE_INFO } from '../domain/stages';
import type { Order, Stage } from '../domain/types';

export function PayerDetails({ payer, stage }: { payer: Order['payer']; stage: Stage }) {
  const paid = STAGE_INFO[stage].payment === 'paid';
  return (
    <section className="payer" aria-labelledby="payer-title">
      <div>
        <h2 id="payer-title">Плательщик</h2>
        <p>{paid ? 'На эту компанию оформлен счёт.' : 'Проверьте до оплаты: на эту компанию оформляется счёт.'}</p>
      </div>
      <dl>
        <div className="wide"><dt>Компания</dt><dd>{payer.name}</dd></div>
        <div><dt>ИНН</dt><dd>{payer.inn}</dd></div>
        <div><dt>КПП</dt><dd>{payer.kpp}</dd></div>
        <div><dt>Адрес</dt><dd>{payer.address}</dd></div>
        <div><dt>Почта</dt><dd>{payer.email}</dd></div>
      </dl>
      <p className="payer-note">{payer.note}</p>
    </section>
  );
}
