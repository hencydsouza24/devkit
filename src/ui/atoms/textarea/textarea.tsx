import type { ComponentProps } from "react";

/** A borderless, fill-the-pane text area for code and data. */
export function Textarea({ className = "", ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      spellCheck={false}
      className={`min-h-0 w-full flex-1 resize-none bg-panel p-4 font-mono text-sm leading-5 text-ink focus:outline-none ${className}`}
      {...props}
    />
  );
}
