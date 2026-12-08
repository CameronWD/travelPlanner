"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function RouteMapPreview({
  imageUrl,
  wideImageUrl,
  midImageUrl,
  alt,
  frameClassName,
  chip,
  chipShort,
  focusChip,
  children,
}: {
  imageUrl: string | null;
  wideImageUrl?: string | null;
  midImageUrl?: string | null;
  alt: string;
  frameClassName?: string;
  chip?: string | null;
  chipShort?: string | null;
  focusChip?: string | null;
  children: ReactNode;
}) {
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState(false);
  const liveRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (live) liveRef.current?.focus();
  }, [live]);
  if (imageUrl == null || failed) return <>{children}</>;
  if (live) {
    return (
      <div ref={liveRef} tabIndex={-1} role="group" aria-label="Route map" className="outline-none">
        {children}
      </div>
    );
  }
  const offFrameChipEl = chip ? (
    <span
      data-slot="map-off-frame"
      className={cn(
        "rounded-full border-2 border-border bg-card px-2.5 py-0.5 text-meta font-extrabold",
        focusChip ? "shrink-0" : "absolute top-3 left-3 max-w-[45%] truncate",
      )}
    >
      <span aria-hidden="true">{focusChip && chipShort ? chipShort : chip}</span>
      <span className="sr-only">Also on the route, not on this map: {chip.replace(/^\+ /, "")}</span>
    </span>
  ) : null;
  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imageUrl} alt={alt} loading="lazy" className="size-full bg-background object-contain md:object-cover" onError={() => setFailed(true)} />
  );
  return (
    <div className={cn("relative w-full overflow-hidden border-2 border-border", frameClassName)}>
      {wideImageUrl || midImageUrl ? (
        <picture>
          {wideImageUrl ? <source media="(min-width: 1024px)" srcSet={wideImageUrl} /> : null}
          {midImageUrl ? <source media="(min-width: 768px) and (max-width: 1023px)" srcSet={midImageUrl} /> : null}
          {image}
        </picture>
      ) : image}
      {focusChip ? (
        <div className="absolute top-3 right-32 left-3 flex items-center gap-1.5">
          <span
            data-slot="map-focus"
            className="min-w-0 truncate rounded-full border-2 border-border bg-foreground px-2.5 py-0.5 text-meta font-extrabold text-background"
          >
            {focusChip}
          </span>
          {offFrameChipEl}
        </div>
      ) : (
        offFrameChipEl
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="absolute top-3 right-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        onClick={() => setLive(true)}
      >
        Explore map
      </Button>
    </div>
  );
}
