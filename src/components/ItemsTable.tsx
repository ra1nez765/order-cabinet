import { formatEta, formatMoney, keepUnits } from '../domain/format';
import { positionsAcc } from '../domain/stages';
import type { ItemState, ItemView, OrderView } from '../domain/types';
import { Money } from './Money';
import { PartPicture } from './PartPicture';

const STATE_LABEL: Record<ItemState, string> = {
  queued: 'Ждёт подбора',
  searching: 'Подбираем',
  matched: 'Подобрано',
  unavailable: 'Нужно решение',
  excluded: 'Не вошла в заказ',
  assembling: 'Собираем',
  packed: 'Ждёт отгрузки',
  shipped: 'Отгружено',
  delivered: 'Получено',
};

/** Что написать на месте предложения, когда его нет. */
const NO_OFFER: Partial<Record<ItemState, string>> = {
  searching: 'Ищем у поставщиков. Цена и срок пока неизвестны',
  unavailable: 'Предложения пока нет. Можно подождать или оформить заказ без этой позиции',
  excluded: 'Заказ оформлен без этой позиции, в счёт она не включена',
};

const quantityOf = (item: ItemView) => `${item.quantity}\u00a0${item.unit}`;

function Row({ item, index, offerLabel }: { item: ItemView; index: number; offerLabel: string }) {
  const { offer } = item;
  const waitsForShipping = ['matched', 'assembling', 'packed'].includes(item.state);
  return (
    <tr role="row" id={`item-${item.id}`} tabIndex={-1} className={`row row-${item.state}`}>
      <td role="cell" className="cell-id">{item.id}</td>
      <td role="cell" className="cell-picture">
        <PartPicture item={item} index={index} blank={!offer} />
      </td>
      <td role="cell" className="cell-client">
        <span className="cell-label">Вы просили: </span>
        {keepUnits(item.clientName)}
      </td>
      <td role="cell" className="cell-offer">
        {offer ? (
          <>
            <span className="cell-label">{offerLabel}: </span>
            {keepUnits(offer.name)}{' '}
            <span className="sku">Артикул {offer.sku}</span>
            {item.hint && <span className="hint">{item.hint}</span>}
          </>
        ) : (
          <span className="no-offer">{NO_OFFER[item.state]}</span>
        )}
      </td>
      <td role="cell" className="cell-qty">{quantityOf(item)}</td>
      <td role="cell" className={offer ? 'cell-price' : 'cell-price unknown'}>
        {offer ? formatMoney(offer.unitPrice) : 'Нет цены'}
      </td>
      <td role="cell" className={offer ? 'cell-sum' : 'cell-sum unknown'}>
        {offer ? <Money kopecks={offer.lineTotal} /> : 'Не учтена'}
      </td>
      <td role="cell" className="cell-state">
        <span className={`badge badge-${item.state}`}>
          <span className="badge-id">{item.id}. </span>
          {STATE_LABEL[item.state]}
        </span>
        {offer?.eta && waitsForShipping && <span className="eta">{formatEta(offer.eta).replace('после оплаты', 'после\u00a0оплаты')}</span>}
      </td>
    </tr>
  );
}

/** Пока предложений нет, сравнивать нечего: показываем только то, что прислал покупатель. */
function RequestList({ items }: { items: ItemView[] }) {
  return (
    <ol className="request">
      {items.map((item, index) => (
        <li key={item.id} id={`item-${item.id}`} tabIndex={-1} className="request-row">
          <span className="request-id">{item.id}</span>
          <PartPicture item={item} index={index} blank />
          <span>{keepUnits(item.clientName)}</span>
          <span className="request-qty">{quantityOf(item)}</span>
        </li>
      ))}
    </ol>
  );
}

export function ItemsTable({ view }: { view: OrderView }) {
  if (view.total === null) {
    return (
      <section className="items" aria-labelledby="items-title">
        <h2 id="items-title">Вы прислали {positionsAcc(view.totalCount)}</h2>
        <RequestList items={view.items} />
      </section>
    );
  }

  const offerLabel = view.payment === 'early' ? 'Предлагаем' : 'В заказе';

  return (
    <section className="items" aria-labelledby="items-title">
      <h2 id="items-title">Товары в заявке</h2>
      <p className="items-note">
        Названия у поставщика могут отличаться от ваших: Ду и DN обозначают один и тот же диаметр, НПВХ у поставщиков
        часто пишут как ПВХ, 3&nbsp;м = 3000&nbsp;мм. Изображения условные.
      </p>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col" className="cell-id">№</th>
            <th role="columnheader" scope="col" className="cell-picture"><span className="visually-hidden">Вид</span></th>
            <th role="columnheader" scope="col" className="cell-client">Вы просили</th>
            <th role="columnheader" scope="col" className="cell-offer">{offerLabel}</th>
            <th role="columnheader" scope="col" className="cell-qty">Кол-во</th>
            <th role="columnheader" scope="col" className="cell-price">Цена</th>
            <th role="columnheader" scope="col" className="cell-sum">Сумма</th>
            <th role="columnheader" scope="col" className="cell-state">Статус и отгрузка</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {view.items.map((item, index) => (
            <Row key={item.id} item={item} index={index} offerLabel={offerLabel} />
          ))}
        </tbody>
      </table>
      <p className="items-total">
        <span>
          {view.totalMayChange ? 'Предварительно' : 'Итого'} за {positionsAcc(view.pricedCount)}
        </span>
        <b>
          <Money kopecks={view.total} />
        </b>
      </p>
    </section>
  );
}
