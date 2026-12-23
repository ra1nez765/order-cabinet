import type { Box } from './callouts';

/** Связь списка со схемой: строка может показать свою деталь, не зная, как устроена сцена. */
export interface SceneLink {
  /** Где деталь на экране, в пикселях окна. null, если её нет на схеме. */
  boxOf(id: number): Box | null;
  /** Деталь ушла со схемы в строку или вернулась. */
  hide(id: number, hidden: boolean): void;
  /** Коротко выделить деталь. */
  flash(id: number): void;
}

let current: SceneLink | null = null;

export const sceneLink = (): SceneLink | null => current;

export function connectScene(link: SceneLink): () => void {
  current = link;
  return () => {
    if (current === link) current = null;
  };
}
