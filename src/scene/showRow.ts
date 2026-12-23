/** Плавно показывает строку в списке и переводит на неё фокус, не добавляя запись в историю. */
export function showRow(id: number): void {
  const row = document.getElementById(`item-${id}`);
  if (!row) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
}
