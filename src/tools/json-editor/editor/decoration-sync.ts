export type ClassFor = (path: string[]) => string | undefined;

/** The part of an engine instance that decoration refreshing needs. */
export interface DecorationTarget {
  isTree(): boolean;
  /** Whether this is still the live instance (it can be replaced or destroyed meanwhile). */
  isCurrent(): boolean;
  setClassName(onClassName: (path: (string | number)[]) => string | undefined): void;
  /** Resolves once the engine has drawn what it was last given. */
  settle(): Promise<void>;
  /** Rebuilds the view from the current text, with the current class function. */
  rebuild(): Promise<void>;
}

/**
 * Hands the engine a new class function and makes sure the tree actually draws with it.
 *
 * A tree mounted from inside a text-mode flush (typing, then a quick switch to tree) ignores
 * later `onClassName` updates and keeps its old highlights. A tree that took the update draws
 * at least its root with the new function, so one that did not is rebuilt. That costs
 * expansion, selection and undo history, only in this window.
 */
export async function syncDecorations(target: DecorationTarget, classFor: ClassFor): Promise<void> {
  let drawn = false;
  target.setClassName((path) => {
    drawn = true;
    return classFor(path.map(String));
  });
  if (!target.isTree()) return;
  await target.settle();
  if (drawn || !target.isCurrent()) return;
  await target.rebuild();
}
