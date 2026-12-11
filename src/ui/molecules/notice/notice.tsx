import type { ReactNode } from "react";
import { Button } from "@/ui/atoms/button/button";
import { StatusBadge, type Status } from "@/ui/atoms/status-badge/status-badge";

export interface NoticeProps {
  status: Status;
  message: string;
  /** Extra buttons, such as Accept and Revert. */
  actions?: ReactNode;
  onDismiss?: () => void;
}

export function Notice({ status, message, actions, onDismiss }: NoticeProps) {
  return (
    <div
      role={status === "error" ? "alert" : "status"}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule bg-paper px-3 py-2 text-sm"
    >
      <StatusBadge status={status} label={message} />
      {actions}
      {onDismiss ? (
        <Button variant="ghost" size="sm" onClick={onDismiss} className="ml-auto">
          Dismiss
        </Button>
      ) : null}
    </div>
  );
}
