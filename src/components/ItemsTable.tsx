import { formatEta, formatMoney, keepUnits } from '../domain/format';
import { positions } from '../domain/stages';
import type { ItemState, ItemView, OrderView } from '../domain/types';

const STATE_LABEL: Record<ItemState, string> = {
  queued: 'Ждёт подбора',
  searching: 'Подбираем',
  matched: 'Подобрано',
  unavailable: 'Нужно решение',
  excluded: 'Не вошла в заказ',
  assembling: 'Собираем',
  shipped: 'Отгружено',
  delivered: 'Получено',
};

/** Что написать на месте предложения, когда его нет. */
const NO_OFFER: Partial<Record<ItemState, string>> = {
  queued: 'Ещё не подобрано',
  searching: 'Ищем у поставщиков. Цена и срок пока неизвестны',
  unavailable: 'Предложения пока нет. Решите: ждать или оформить заказ без этой позиции',
  excluded: 'Не нашли к моменту согласования. В счёт не включена',
};

function Row({ item }: { item: ItemView }) {
  const { offer } = item;
  return (
    <tr role="row" id={`item-${item.id}`} className={`row row-${item.state}`}>
      <td role="cell" className="cell-id">{item.id}</td>
      <td role="cell" className="cell-client">
        <span className="cell-label">Вы просили</span>
        {keepUnits(item.clientName)}
      </td>
      <td role="cell" className="cell-offer">
        <span className="cell-label">Предлагаем</span>
        {offer ? (
          <>
            {keepUnits(offer.name)}
            <span className="sku">Артикул {offer.sku}</span>
            {item.hint && <span className="hint">{item.hint}</span>}
          </>
        ) : (
          <span className="no-offer">{NO_OFFER[item.state]}</span>
        )}
      </td>
      <td role="cell" className="cell-qty">
        <span className="cell-label">Количество</span>
        {item.quantity}&nbsp;{item.unit}
      </td>
      <td role="cell" className="cell-price">
        <span className="cell-label">Цена</span>
        {offer ? formatMoney(offer.unitPrice) : <span className="unknown">{item.state === 'queued' ? 'Пока нет' : 'Нет цены'}</span>}
      </td>
      <td role="cell" className="cell-sum">
        <span className="cell-label">Сумма</span>
        {offer ? formatMoney(offer.lineTotal) : <span className="unknown">{item.state === 'queued' ? 'Пока нет' : 'Не учтена'}</span>}
      </td>
      <td role="cell" className="cell-state">
        <span className={`badge badge-${item.state}`}>
          <span className="badge-id">№ {item.id} </span>
          {STATE_LABEL[item.state]}
        </span>
        {offer?.eta && item.state !== 'shipped' && item.state !== 'delivered' && (
          <span className="eta">{formatEta(offer.eta)}</span>
        )}
      </td>
    </tr>
  );
}

export function ItemsTable({ view }: { view: OrderView }) {
  const hasOffers = view.pricedCount > 0;
  return (
    <section className="items" aria-labelledby="items-title">
      <div className="items-head">
        <h2 id="items-title">Товары в заявке</h2>
        {hasOffers && (
          <p>
            Названия у поставщика могут отличаться от ваших: Ду и DN обозначают один и тот же диаметр, НПВХ у
            поставщиков часто пишут как ПВХ, 3 м = 3000 мм.
          </p>
        )}
      </div>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">№</th>
            <th role="columnheader" scope="col">Вы просили</th>
            <th role="columnheader" scope="col">Предлагаем</th>
            <th role="columnheader" scope="col" className="num">Кол-во</th>
            <th role="columnheader" scope="col" className="num">Цена</th>
            <th role="columnheader" scope="col" className="num">Сумма</th>
            <th role="columnheader" scope="col">Статус и отгрузка</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {view.items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </tbody>
      </table>
      {view.total !== null && (
        <p className="items-total">
          <span>
            {view.totalMayChange ? 'Предварительно' : 'Итого'} за {positions(view.pricedCount)}
          </span>
          <b>{formatMoney(view.total)}</b>
        </p>
      )}
    </section>
  );
}
