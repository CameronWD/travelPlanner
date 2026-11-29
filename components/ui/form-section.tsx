"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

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
  // Latched at mount: a live `open` prop would re-close the section whenever its inputs flip back.
  const [openAtMount] = React.useState(() => Boolean(forceOpen || defaultOpen) || undefined);

  React.useEffect(() => {
    if (forceOpen && ref.current) ref.current.open = true;
  }, [forceOpen]);

  return (
    <details ref={ref} data-slot="form-section" open={openAtMount} aria-labelledby={titleId} className={cn("group/section", className)}>
      <summary className="tap-target flex cursor-pointer list-none items-center gap-1.5 text-sm font-bold [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 transition-transform group-open/section:rotate-90" aria-hidden="true" />
        <span id={titleId}>{title}</span>
        {summary && <span className="ml-1 font-medium text-muted-foreground group-open/section:hidden">{summary}</span>}
      </summary>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </details>
  );
}
