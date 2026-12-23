import type { CSSProperties } from 'react';
import { ASPECT, picture, spriteOf } from '../scene/layout';

/** Картинка детали в списке. Название стоит рядом, поэтому для программ чтения с экрана она скрыта. */
export function PartPicture({ id, blank }: { id: number; blank: boolean }) {
  const sprite = spriteOf(id);
  if (!sprite) return <span className="thumb" aria-hidden="true" />;
  const [, , width, height] = sprite.box;
  return (
    <span className="thumb" aria-hidden="true" style={{ '--ratio': (width * ASPECT) / height } as CSSProperties}>
      <img src={picture(blank ? 'blank' : 'part', id)} alt="" decoding="async" />
    </span>
  );
}
