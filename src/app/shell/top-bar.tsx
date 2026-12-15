import type { ReactNode } from "react";

export interface TopBarProps {
  title: string;
  actions?: ReactNode;
}

export function TopBar({ title, actions }: TopBarProps) {
  return (
    <header data-tauri-drag-region className="flex h-14 shrink-0 items-center gap-3 border-b border-rule px-7">
      <h1 data-tauri-drag-region className="mr-auto text-lg font-bold">{title}</h1>
      {actions}
    </header>
  );
}
