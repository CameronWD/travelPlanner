"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import styles from "./polaroid-photo.module.css";

type State = "loading" | "loaded" | "failed";

export function PolaroidPhoto({
  src,
  alt,
  eager,
  className,
  imgClassName,
}: {
  src: string;
  alt: string;
  eager: boolean;
  className?: string;
  imgClassName?: string;
}) {
  const [state, setState] = useState<State>("loading");

  const settle = (next: "loaded" | "failed") => setState((prev) => (prev === next ? prev : next));

  return (
    <div
      data-slot="polaroid-photo"
      data-state={state}
      className={cn("w-full overflow-hidden rounded-[5px] border-2 border-border bg-muted", styles.frame, className)}
    >
      {state !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={(img) => {
            if (img?.complete) settle(img.naturalWidth > 0 ? "loaded" : "failed");
          }}
          src={src}
          alt={alt}
          loading={eager ? undefined : "lazy"}
          decoding="async"
          width={400}
          height={400}
          className={cn("block object-cover", imgClassName ? null : "size-full", styles.img, imgClassName)}
          onLoad={() => settle("loaded")}
          onError={() => settle("failed")}
        />
      )}
    </div>
  );
}
