import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { InvoicePanel } from './components/InvoicePanel';
import { ItemsTable } from './components/ItemsTable';
import { StatusHeader } from './components/StatusHeader';
import data from './data/order.json';
import { buildOrderView } from './domain/order';
import { STAGES, type Order, type Stage } from './domain/types';

const plain = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/[\s\u00a0\u2060]+/g, ' ');

afterEach(() => vi.unstubAllGlobals());

describe('страница целиком', () => {
  const page = (search: string) => {
    vi.stubGlobal('window', { location: { search } });
    return plain(renderToString(<App />));
  };

  it('другая заявка открывается по ссылке и не показывает чужой счёт', () => {
    const text = page('?order=long&state=payment');
    expect(text).toContain('Заявка № 853957');
    expect(text).toContain('Труба ПВХ для наружной канализации DN160 SN4, 3000 мм');
    expect(text).not.toContain('Скачать счёт');
    expect(page('?order=nope')).toContain('Заявка № 853933');
  });

  it('без адреса открывается подбор, неизвестное состояние не ломает страницу', () => {
    expect(page('')).toContain('Подобрали 9 позиций из 10');
    expect(page('?state=<script>')).toContain('Подобрали 9 позиций из 10');
  });

  it.each(STAGES.filter((stage) => stage !== 'received'))('%s: номер, плательщик, сумма и счёт на месте', (stage) => {
    const text = page(`?state=${stage}`);
    for (const part of ['Заявка № 853933', data.payer.name, data.payer.inn, '131 786 ₽', 'PDF', 'Нет цены']) {
      expect(text).toContain(part);
    }
    for (const item of data.items) {
      expect(text).toContain(item.clientName);
      if (item.supplierName) expect(text).toContain(item.supplierName);
    }
  });
});

describe('другие заявки', () => {
  const change = (patch: (item: Order['items'][number]) => object): Order => ({
    ...(data as Order),
    items: (data as Order).items.map((item) => ({ ...item, ...patch(item) })),
  });
  const render = (order: Order, stage: Stage) => {
    const view = buildOrderView(order, stage);
    return renderToString(
      <>
        <StatusHeader orderNumber={order.number} company={order.payer.name} view={view} invoice={null} notice={null} onDecide={() => {}} />
        <InvoicePanel order={order} view={view} />
        <ItemsTable view={view} />
      </>,
    );
  };
  const orders: Record<string, Order> = {
    'пустая': { ...(data as Order), items: [] },
    'без предложений': change(() => ({ supplierName: null, unitPriceKopecks: null })),
    'незнакомые товары': change((item) => ({ id: item.id + 100, clientName: `Хомут № ${item.id}` })),
    'сорок позиций': { ...(data as Order), items: Array.from({ length: 40 }, (_, i) => ({ ...(data as Order).items[i % 10], id: i + 1 })) },
    'разметка в названии': change(() => ({ clientName: '<img src=x onerror=alert(1)>' })),
  };

  it.each(Object.entries(orders))('%s: все состояния рисуются без сломанных значений', (_, order) => {
    for (const stage of STAGES) {
      const html = render(order, stage);
      expect(html).not.toMatch(/NaN|undefined|Infinity|onerror=alert\(1\)>/);
      expect(plain(html)).not.toMatch(/\bnull\b|0 из 0|на 0 позиций/);
    }
  });

  it('без предложений счёта нет, а строку из подсказки можно открыть', () => {
    const html = render(orders['без предложений'], 'matching');
    expect(html).not.toContain('invoice-demo.pdf');
    expect(html).toContain('id="item-1"');
  });

  it('когда оформить нечего, остаётся продолжить поиск', () => {
    expect(plain(render(orders['пустая'], 'decision'))).toContain('Продолжить поиск');
  });
});
