import { Input } from "@base-ui/react/input";
import { useCallback, useRef, useState, type KeyboardEvent } from "react";

export interface InlineRenameProps {
  value: string;
  ariaLabel: string;
  onCommit(name: string): void;
  onCancel(): void;
  className?: string;
}

export function InlineRename({
  value,
  ariaLabel,
  onCommit,
  onCancel,
  className = "",
}: InlineRenameProps) {
  const [invalid, setInvalid] = useState(false);
  const finished = useRef(false);
  const focusAndSelect = useCallback((element: HTMLElement | null) => {
    if (element instanceof HTMLInputElement) {
      element.focus();
      element.select();
    }
  }, []);

  function finish(name: string) {
    if (finished.current) return;
    const trimmed = name.trim();
    if (trimmed === "") {
      setInvalid(true);
      return;
    }
    finished.current = true;
    if (trimmed === value) onCancel();
    else onCommit(trimmed);
  }

  function cancel() {
    if (finished.current) return;
    finished.current = true;
    onCancel();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      finish(event.currentTarget.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  }

  const state = invalid ? "border-2 border-dashed border-error" : "border border-accent";
  return (
    <Input
      ref={focusAndSelect}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      defaultValue={value}
      onChange={() => setInvalid(false)}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (event.currentTarget.value.trim() === "") cancel();
        else finish(event.currentTarget.value);
      }}
      className={`h-7 min-w-0 rounded-control bg-panel px-2 text-sm text-ink ${state} ${className}`}
    />
  );
}
