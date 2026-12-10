export type PanelMode = "text" | "tree";

export interface PanelLayout {
  documentId: string;
  mode: PanelMode;
}

export interface TabLayout {
  id: string;
  left: PanelLayout;
  right: PanelLayout | null;
  compare: boolean;
}

export interface Layout {
  tabs: TabLayout[];
  activeTabId: string | null;
}

export const LAYOUT_KEY = "json.layout";

const EMPTY: Layout = { tabs: [], activeTabId: null };

export function serializeLayout(layout: Layout): string {
  return JSON.stringify(layout);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPanel(value: unknown): PanelLayout | null {
  if (!isRecord(value)) return null;
  const { documentId, mode } = value;
  if (typeof documentId !== "string" || documentId === "") return null;
  if (mode !== "text" && mode !== "tree") return null;
  return { documentId, mode };
}

function readTab(value: unknown): TabLayout | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id === "") return null;
  const left = readPanel(value.left);
  if (!left) return null;
  return {
    id: value.id,
    left,
    right: readPanel(value.right),
    compare: value.compare === true,
  };
}

/** Structural validation only: shape is checked, document existence is not. */
function readLayout(raw: string | null): Layout {
  if (raw === null) return EMPTY;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!isRecord(data) || !Array.isArray(data.tabs)) return EMPTY;
  const seen = new Set<string>();
  const tabs: TabLayout[] = [];
  for (const entry of data.tabs) {
    const tab = readTab(entry);
    if (!tab || seen.has(tab.id)) continue;
    seen.add(tab.id);
    tabs.push(tab);
  }
  const active = typeof data.activeTabId === "string" ? data.activeTabId : null;
  return { tabs, activeTabId: active };
}

function normalizeActive(layout: Layout): Layout {
  const active = layout.tabs.some((tab) => tab.id === layout.activeTabId)
    ? layout.activeTabId
    : (layout.tabs[0]?.id ?? null);
  return { tabs: layout.tabs, activeTabId: active };
}

/** Ids of every document a stored layout references, for loading before `parseLayout`. */
export function layoutDocumentIds(raw: string | null): string[] {
  const ids = new Set<string>();
  for (const tab of readLayout(raw).tabs) {
    ids.add(tab.left.documentId);
    if (tab.right) ids.add(tab.right.documentId);
  }
  return [...ids];
}

/** Never throws. Drops panels whose document is gone and tabs left without a left panel. */
export function parseLayout(
  raw: string | null,
  existingDocumentIds: ReadonlySet<string>,
): Layout {
  const stored = readLayout(raw);
  const tabs: TabLayout[] = [];
  for (const tab of stored.tabs) {
    if (!existingDocumentIds.has(tab.left.documentId)) continue;
    const right =
      tab.right && existingDocumentIds.has(tab.right.documentId) ? tab.right : null;
    tabs.push({ ...tab, right, compare: right ? tab.compare : false });
  }
  return normalizeActive({ tabs, activeTabId: stored.activeTabId });
}

export function moveTab(layout: Layout, from: number, to: number): Layout {
  const { tabs } = layout;
  if (!Number.isInteger(from) || from < 0 || from >= tabs.length) return layout;
  const target = Math.min(Math.max(Math.trunc(to) || 0, 0), tabs.length - 1);
  if (target === from) return layout;
  const next = [...tabs];
  const [moved] = next.splice(from, 1);
  if (!moved) return layout;
  next.splice(target, 0, moved);
  return { ...layout, tabs: next };
}
