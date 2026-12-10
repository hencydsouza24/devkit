import type { Layout, PanelMode, TabLayout } from "@/tools/json-editor/store/layout";

export type PanelSide = "left" | "right";

export interface PanelRef {
  tabId: string;
  side: PanelSide;
}

function mapTab(layout: Layout, tabId: string, change: (tab: TabLayout) => TabLayout): Layout {
  const index = layout.tabs.findIndex((tab) => tab.id === tabId);
  const current = layout.tabs[index];
  if (!current) return layout;
  const next = change(current);
  if (next === current) return layout;
  return { ...layout, tabs: layout.tabs.map((tab, i) => (i === index ? next : tab)) };
}

export function panelDocumentId(layout: Layout, ref: PanelRef): string | null {
  const tab = layout.tabs.find((item) => item.id === ref.tabId);
  return (ref.side === "left" ? tab?.left : tab?.right)?.documentId ?? null;
}

export function tabDocumentIds(layout: Layout, tabId: string): string[] {
  const tab = layout.tabs.find((item) => item.id === tabId);
  if (!tab) return [];
  return [...new Set([tab.left.documentId, tab.right?.documentId].filter((id) => id !== undefined))];
}

export function setPanelMode(layout: Layout, ref: PanelRef, mode: PanelMode): Layout {
  return mapTab(layout, ref.tabId, (tab) => {
    if (ref.side === "left") return { ...tab, left: { ...tab.left, mode } };
    return tab.right ? { ...tab, right: { ...tab.right, mode } } : tab;
  });
}

/** Compare needs two panels. Turning it on puts both in tree mode, the only mode that can highlight. */
export function setCompare(layout: Layout, tabId: string, on: boolean): Layout {
  return mapTab(layout, tabId, (tab) => {
    if (!tab.right) return tab;
    if (!on) return tab.compare ? { ...tab, compare: false } : tab;
    return {
      ...tab,
      compare: true,
      left: { ...tab.left, mode: "tree" },
      right: { ...tab.right, mode: "tree" },
    };
  });
}

export function setPanelDocument(layout: Layout, ref: PanelRef, documentId: string): Layout {
  return mapTab(layout, ref.tabId, (tab) => {
    if (ref.side === "left") return { ...tab, left: { ...tab.left, documentId } };
    return tab.right ? { ...tab, right: { ...tab.right, documentId } } : tab;
  });
}

export function addRightPanel(
  layout: Layout,
  tabId: string,
  documentId: string,
  mode: PanelMode = "text",
): Layout {
  return mapTab(layout, tabId, (tab) =>
    tab.right ? tab : { ...tab, right: { documentId, mode } },
  );
}

export function removeRightPanel(layout: Layout, tabId: string): Layout {
  return mapTab(layout, tabId, (tab) =>
    tab.right ? { ...tab, right: null, compare: false } : tab,
  );
}

/** `ignoring` skips one panel, or a whole tab when no side is given. */
export function isDocumentReferenced(
  layout: Layout,
  documentId: string,
  ignoring?: { tabId: string; side?: PanelSide },
): boolean {
  return layout.tabs.some((tab) => {
    const skipped = ignoring?.tabId === tab.id ? ignoring.side : undefined;
    if (ignoring?.tabId === tab.id && ignoring.side === undefined) return false;
    return (
      (skipped !== "left" && tab.left.documentId === documentId) ||
      (skipped !== "right" && tab.right?.documentId === documentId)
    );
  });
}
