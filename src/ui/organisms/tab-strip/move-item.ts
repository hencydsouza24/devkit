export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || from < 0 || from >= items.length) return items;
  const target = Math.min(Math.max(Math.trunc(to) || 0, 0), items.length - 1);
  if (target === from) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved as T);
  return next;
}
