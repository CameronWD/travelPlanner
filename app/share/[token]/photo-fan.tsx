"use client";

import { useState, type CSSProperties } from "react";
import styles from "./trip-card.module.css";

export interface FanPhoto {
  key: string;
  src: string;
  alt: string;
}

type Settled = Record<string, "loaded" | "failed">;

export function PhotoFan({ photos, href }: { photos: FanPhoto[]; href: string }) {
  const [settled, setSettled] = useState<Settled>({});

  const settle = (key: string, state: "loaded" | "failed") =>
    setSettled((prev) => (prev[key] === state ? prev : { ...prev, [key]: state }));

  const shown = photos.filter((p) => settled[p.key] !== "failed").slice(0, 5);
  if (shown.length === 0) return null;

  return (
    <a
      href={href}
      aria-label="Latest Journal photos. Open the Journal"
      className={styles.fan}
      style={{ "--count": shown.length } as CSSProperties}
    >
      {shown.map((p, i) => (
        <div key={p.key} className={styles.polaroid}>
          <div className={styles.photo} data-state={settled[p.key] === "loaded" ? "loaded" : "loading"}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the same ?size=sm URL as the Journal section, fetched once (D4) */}
            <img
              ref={(img) => {
                if (img?.complete) settle(p.key, img.naturalWidth > 0 ? "loaded" : "failed");
              }}
              src={p.src}
              alt={p.alt}
              className={styles.img}
              onLoad={() => settle(p.key, "loaded")}
              onError={() => settle(p.key, "failed")}
              {...(i === 0 ? {} : { loading: "lazy" as const, decoding: "async" as const })}
            />
          </div>
        </div>
      ))}
    </a>
  );
}
