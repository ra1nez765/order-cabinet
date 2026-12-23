import type { MouseEvent } from 'react';
import type { ItemView } from '../domain/types';
import { MAX_PIECES } from '../scene/assembly';
import { readPart } from '../scene/catalog';
import { showPart } from '../scene/flight';
import { partPicture } from '../scene/pictures';

/** Вид детали в списке. Нажатие показывает её место на схеме. */
export function PartPicture({ item, index, blank }: { item: ItemView; index: number; blank: boolean }) {
  const image = <img src={partPicture(readPart(item.id, item.clientName), blank)} alt="" decoding="async" />;
  if (index >= MAX_PIECES) return <span className="thumb" aria-hidden="true">{image}</span>;
  return (
    <button
      type="button"
      className="thumb"
      aria-label={`Показать на схеме позицию ${item.id}`}
      onClick={(event: MouseEvent<HTMLButtonElement>) => showPart(item.id, event.currentTarget.querySelector('img'))}
    >
      {image}
      <span className="thumb-more">На схеме</span>
    </button>
  );
}
