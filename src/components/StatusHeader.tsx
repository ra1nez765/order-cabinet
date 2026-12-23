import { useEffect, useRef } from 'react';
import { formatMoney } from '../domain/format';
import { positionsAcc, STAGE_INFO, stageText } from '../domain/stages';
import type { Order, OrderView, Stage } from '../domain/types';
import { useGlide } from '../useGlide';
import { PipeTrack } from './PipeTrack';
import { Scene } from './Scene';

interface Props {
  orderNumber: string;
  company: string;
  view: OrderView;
  notice: string | null;
  invoice: Order['invoice'] | null;
  onDecide: (next: Stage, notice: string) => void;
}

export function StatusHeader({ orderNumber, company, view, notice, invoice, onDecide }: Props) {
  const { stage, pricedCount, total } = view;
  const text = stageText(view);
  const missing = view.items.filter((item) => !item.offer);

  const body = useRef<HTMLDivElement>(null);
  useGlide(body, `${orderNumber} ${stage} ${notice}`);

  const heading = useRef<HTMLHeadingElement>(null);
  /** Состояние, с которым страницу открыли. После первого перехода null. */
  const firstStage = useRef<Stage | null>(stage);

  // Нажатая кнопка исчезает вместе с прежним состоянием. Чтобы фокус не потерялся, переносим его на заголовок.
  useEffect(() => {
    if (firstStage.current === stage && !notice) return;
    firstStage.current = null;
    if (notice || document.activeElement === document.body) heading.current?.focus({ preventScroll: !notice });
  }, [stage, notice]);

  const offered = positionsAcc(pricedCount);

  return (
    <section className="hero" aria-label="Статус заявки">
      <header className="topbar">
        <span className="brand">Кабинет покупателя</span>
        <span className="topbar-company">{company}</span>
      </header>
      <div className="hero-inner" ref={body}>
        {/* После нажатия кнопки читается заголовок с пояснением: на него переходит фокус. Второй раз то же самое не объявляем. */}
        <div className="status" aria-live={notice ? 'off' : 'polite'}>
          <div key={`${orderNumber} ${stage}`} className="status-text">
            <p className="order-number">
              <span>Заявка № {orderNumber}</span>
            </p>
            <p className={STAGE_INFO[stage].buyerTurn ? 'turn turn-buyer' : 'turn'}>{text.turn}</p>
            {notice && (
              <p className="notice" id="notice">
                {notice}
              </p>
            )}
            <h1 ref={heading} tabIndex={-1} aria-describedby={notice ? 'notice' : undefined}>
              <span>{text.title}</span>
            </h1>
            <p className="lead">
              <span>{text.text}</span>
            </p>
          </div>
        </div>

        <div className="decide" key={stage}>
          {stage === 'matching' && missing.length > 0 && total !== null && (
            <button type="button" className="button button-ghost" onClick={() => onDecide('decision', 'Поиск остановим, когда оформите заказ.')}>
              Оформить без ожидания
            </button>
          )}

          {stage === 'decision' && (
            <div className="choices">
              {total !== null && (
                <button
                  type="button"
                  className="choice choice-main"
                  onClick={() => onDecide('payment', `Вы согласовали ${offered}.`)}
                >
                  <b>Оформить {offered}</b>
                  <span>
                    На {formatMoney(total)}.{missing.length > 0 && ' Остальное не войдёт в заказ'}
                  </span>
                </button>
              )}
              {(missing.length > 0 || total === null) && (
                <button type="button" className="choice" onClick={() => onDecide('matching', 'Продолжаем поиск.')}>
                  <b>{total === null ? 'Продолжить поиск' : 'Подождать остальное'}</b>
                  <span>Когда найдём, пока неизвестно</span>
                </button>
              )}
            </div>
          )}

          {(stage === 'payment' || stage === 'completed') && (
            <div className="actions">
              {/* Заголовок зовёт оплатить, поэтому счёт можно скачать прямо здесь. На телефоне эта кнопка в нижней панели */}
              {invoice && (
                <a className={`button button-pay${stage === 'completed' ? ' button-ghost' : ''}`} href={`./${invoice.filename}`} download={`Счёт ${invoice.number}.pdf`}>
                  Скачать счёт, PDF
                </a>
              )}
              {stage === 'payment' && (
                <button type="button" className="button button-ghost" onClick={() => onDecide('decision', 'Согласование отменено.')}>
                  Изменить решение
                </button>
              )}
            </div>
          )}

          <p className="next">
            <span>
              <b>Что дальше.</b> {text.next}
            </span>
          </p>
        </div>

        <Scene view={view} />

        <PipeTrack view={view} />
      </div>
    </section>
  );
}
