"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

// eslint-disable-next-line no-restricted-syntax -- micro size outside the scale
const CHIP_TEXT = "text-[9px]";

export interface CoverRouteSnapshotProps {
  src: string;
  wideSrc?: string;
  midSrc?: string;
  fit?: "cover" | "contain";
  chip: string | null;
  size: "hero" | "small";
  fallback: React.ReactNode;
}

export function CoverRouteSnapshot({ src, wideSrc, midSrc, fit = "cover", chip, fallback }: CoverRouteSnapshotProps) {
  const [failed, setFailed] = React.useState(false);
  const sources = `${src} ${wideSrc ?? ""} ${midSrc ?? ""}`;
  const [prevSources, setPrevSources] = React.useState(sources);
  if (sources !== prevSources) {
    setPrevSources(sources);
    setFailed(false);
  }

  // An error that fired before hydration never reaches onError; the element is already complete and empty.
  const markIfBroken = React.useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) return <>{fallback}</>;

  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={markIfBroken}
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className={cn("absolute inset-0 size-full", fit === "contain" ? "object-contain" : "object-cover")}
    />
  );

  return (
    <div className={cn("relative size-full", fit === "contain" ? "bg-map-sea" : "bg-map-fill")}>
      {wideSrc || midSrc ? (
        <picture>
          {wideSrc ? <source media="(min-width: 640px)" srcSet={wideSrc} /> : null}
          {midSrc ? <source media="(min-width: 480px)" srcSet={midSrc} /> : null}
          {img}
        </picture>
      ) : (
        img
      )}
      {chip ? (
        <span className={`absolute top-1 left-1 whitespace-nowrap shrink-0 rounded-full border-[1.5px] border-border bg-card px-1.5 py-px ${CHIP_TEXT} font-extrabold text-foreground`}>
          {chip}
        </span>
      ) : null}
    </div>
  );
}
