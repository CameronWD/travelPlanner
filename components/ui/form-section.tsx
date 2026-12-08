"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { FieldErrors } from "@/lib/action-result";

export function hasErrorIn(errors: FieldErrors, keys: readonly string[]): boolean {
  return keys.some((k) => errors[k]?.length);
}

export function FormSection({
  title,
  summary,
  defaultOpen,
  forceOpen,
  className,
  children,
}: {
  title: string;
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDetailsElement>(null);
  const titleId = React.useId();
  // Follows the DOM through onToggle and is only ever set open from here, so a section never re-closes on its own.
  const [open, setOpen] = React.useState(() => Boolean(forceOpen || defaultOpen));

  const [forcedBefore, setForcedBefore] = React.useState(Boolean(forceOpen));
  if (Boolean(forceOpen) !== forcedBefore) {
    setForcedBefore(Boolean(forceOpen));
    if (forceOpen) setOpen(true);
  }

  // The state can still read open while a hand-close's toggle event is queued, so the DOM is opened directly too.
  React.useEffect(() => {
    if (forceOpen && ref.current) ref.current.open = true;
  }, [forceOpen]);

  function openNow() {
    if (ref.current) ref.current.open = true;
    setOpen(true);
  }

  return (
    <details
      ref={ref}
      data-slot="form-section"
      open={open || undefined}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      // A browser cannot focus a flagged field in a closed section, so Save would silently do nothing.
      onInvalidCapture={openNow}
      aria-labelledby={titleId}
      className={cn("group/section", className)}
    >
      <summary className="tap-target flex cursor-pointer list-none items-center gap-1.5 text-body font-bold [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 transition-transform group-open/section:rotate-90" aria-hidden="true" />
        <span id={titleId}>{title}</span>
        {summary && <span className="ml-1 font-semibold text-muted-foreground group-open/section:hidden">{summary}</span>}
      </summary>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </details>
  );
}
