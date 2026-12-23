import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatMoney, keepUnits } from '../domain/format';
import type { ItemView, OrderView } from '../domain/types';
import { LAYERS, ORDER, picture, pinOf, place, spriteOf, zoomOf } from '../scene/layout';
import { showRow } from '../scene/showRow';

const NO_OFFER_YET = ['queued', 'searching', 'unavailable', 'excluded'];

const percent = ([left, top, width, height]: number[]): CSSProperties => ({
  left: `${left}%`,
  top: `${top}%`,
  width: `${width}%`,
  height: `${height}%`,
});

const polygon = (points: number[][]): string => points.map(([x, y]) => `${x}% ${y}%`).join(',');

/** Что подписать прямо на схеме: чего не хватает, что уточнить и что ещё едет. */
function noteOf(item: ItemView): { text: string; quiet: boolean } | null {
  switch (item.state) {
    case 'searching':
    case 'unavailable':
      return { text: 'Предложения пока нет', quiet: false };
    case 'excluded':
      return { text: 'Не вошёл в заказ', quiet: true };
    case 'packed':
      return { text: 'Ждёт отгрузки', quiet: true };
    default:
      return item.hint ? { text: item.hint, quiet: false } : null;
  }
}

/**
 * Заявка в виде трубопровода: одна деталь на позицию. Пока идёт подбор, детали лежат порознь,
 * после оплаты линия собирается. Деталь без предложения остаётся белой заготовкой.
 */
export function Scene({ view }: { view: OrderView }) {
  const { stage } = view;
  const [arrived, setArrived] = useState(false);
  const [pointed, setPointed] = useState<number | null>(null);

  // В первом кадре детали уже видны и чуть раздвинуты, дальше их ведут обычные CSS-переходы.
  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setArrived(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, []);

  // Ещё не показанные цветные детали распаковываем заранее, иначе первый переход к подбору дёрнется.
  const art = useRef<HTMLDivElement>(null);
  useEffect(() => {
    art.current?.querySelectorAll('img').forEach((image) => image.decode().catch(() => {}));
  }, []);

  const parts = ORDER.flatMap((id, order) => {
    const item = view.items.find((candidate) => candidate.id === id);
    const sprite = spriteOf(id);
    if (!item || !sprite) return [];
    const [x, y] = place(id, stage, item.state, arrived ? 0 : 0.3);
    return [{ id, item, sprite, x, y, order }];
  });

  const notes = view.items
    .flatMap((item) => {
      const note = noteOf(item);
      return note ? [{ item, note, part: parts.find((part) => part.id === item.id) }] : [];
    })
    .sort((a, b) => Number(a.item.offer !== null) - Number(b.item.offer !== null));

  const layers = LAYERS.flatMap(({ id, front }) => {
    const part = parts.find((candidate) => candidate.id === id);
    return part && (!front || part.sprite.mouth) ? [{ ...part, front }] : [];
  });

  const active = parts.find((part) => part.id === pointed);

  return (
    <div className={`scene-wrap scene-${stage}`}>
      <div className="scene" style={{ '--zoom': zoomOf(stage) } as CSSProperties}>
        <div className="scene-art" aria-hidden="true" ref={art}>
          {parts.map(({ id, item, sprite, x, y, order }) => (
            <img
              key={id}
              className={`shadow is-${item.state}`}
              src={picture('shadow', id)}
              alt=""
              style={{ ...percent(sprite.shadow), '--x': x, '--y': y, '--order': order } as CSSProperties}
            />
          ))}
          {layers.map(({ id, item, sprite, x, y, order, front }) => (
            <div
              key={`${id}${front ? '-front' : ''}`}
              className={`part is-${item.state}${NO_OFFER_YET.includes(item.state) ? ' is-blank' : ''}${id === pointed ? ' is-pointed' : ''}${front ? ' is-front' : ''}`}
              style={
                {
                  ...percent(sprite.box),
                  clipPath: front ? `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${polygon([...sprite.mouth!, sprite.mouth![0]])}, 0% 0%)` : undefined,
                  '--x': x,
                  '--y': y,
                  '--order': order,
                } as CSSProperties
              }
            >
              <img className="part-blank" src={picture('blank', id)} alt="" />
              <img className="part-color" src={picture('part', id)} alt="" decoding="async" />
              {!front && (
                <span
                  className="part-hit"
                  style={{ clipPath: `polygon(${polygon(sprite.outline)})` }}
                  onPointerEnter={(event) => event.pointerType === 'mouse' && setPointed(id)}
                  onPointerLeave={() => setPointed(null)}
                  onClick={() => showRow(id)}
                />
              )}
            </div>
          ))}
          {active && (
            <p
              className="tip"
              style={
                {
                  left: `${active.sprite.box[0] + active.sprite.box[2] / 2}%`,
                  top: `${active.sprite.box[1]}%`,
                  '--x': active.x,
                  '--y': active.y,
                } as CSSProperties
              }
            >
              <b>{keepUnits(active.item.clientName)}</b>
              {active.item.quantity}&nbsp;{active.item.unit}
              {active.item.offer && <> на {formatMoney(active.item.offer.lineTotal)}</>}
            </p>
          )}
        </div>
        {notes.length > 0 && (
          <ul className="notes" aria-label="Позиции, на которые стоит посмотреть" key={stage}>
            {notes.map(({ item, note, part }) => (
              <li
                key={item.id}
                className={`note${part ? ` note-${item.id}` : ''}${note.quiet ? ' is-quiet' : ''}`}
                style={
                  part &&
                  ({
                    '--left': part.sprite.box[0] + (part.sprite.box[2] * pinOf(item.id)[0]) / 100,
                    '--top': part.sprite.box[1] + (part.sprite.box[3] * pinOf(item.id)[1]) / 100,
                    '--x': part.x,
                    '--y': part.y,
                    '--order': part.order,
                  } as CSSProperties)
                }
              >
                <button type="button" onClick={() => showRow(item.id)}>
                  <b>
                    {keepUnits(item.clientName)}, {item.quantity}&nbsp;{item.unit}
                  </b>
                  <span>{note.text}</span>
                  <span className="note-more">Показать строку {item.id}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
