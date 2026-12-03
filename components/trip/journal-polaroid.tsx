import type * as React from "react";
import { AttachmentLink } from "@/components/trip/attachment-link";

export function JournalPolaroid({
  src,
  alt,
  href,
  mime,
  linkLabel,
  cap,
  tilt,
  strip,
  corner,
  className,
}: {
  src: string;
  alt: string;
  href: string;
  mime: string;
  linkLabel: string;
  cap: number;
  tilt: "left" | "right";
  strip: React.ReactNode;
  corner?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 max-w-full p-2 ${className ?? ""}`}>
      <div
        data-slot="journal-polaroid"
        style={{ transform: `rotate(${tilt === "right" ? 1.5 : -1.5}deg)` }}
        className="relative inline-block max-w-full rounded-[6px] border-2 border-border bg-white p-2 shadow-hard-2"
      >
        <AttachmentLink
          href={href}
          mime={mime}
          label={linkLabel}
          className="block rounded-[3px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            style={{ maxHeight: cap }}
            className="block h-auto w-auto max-w-full rounded-[3px] border-2 border-border"
          />
        </AttachmentLink>
        {corner ? <div className="absolute right-3 top-3">{corner}</div> : null}
        <div className="flex min-h-10 items-center gap-2 pt-2 text-xs font-semibold text-muted-foreground">
          {strip}
        </div>
      </div>
    </div>
  );
}
