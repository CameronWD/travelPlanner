"use client";

import { useEffect, useRef, useState } from "react";
import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { PolaroidFigure } from "../parts";

const REFERENCE_WIDTH = 354;
const HEIGHT_FOR = [0, 170, 190, 390, 400, 560, 560];

const SPOTS = [
  { x: -6, y: 0, width: 178, tilt: -6, ratio: "4/3" },
  { x: 188, y: 10, width: 162, tilt: 5, ratio: "1/1" },
  { x: 8, y: 158, width: 150, tilt: 3, ratio: "3/4" },
  { x: 168, y: 196, width: 182, tilt: -4, ratio: "4/3" },
  { x: -2, y: 368, width: 158, tilt: -3, ratio: "1/1" },
  { x: 204, y: 346, width: 140, tilt: 7, ratio: "3/4" },
];

export function AteBestCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "ate-best" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  const scatter = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(REFERENCE_WIDTH);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = scatter.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setWidth(el.clientWidth || REFERENCE_WIDTH);
      setHeight(el.clientHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const shown = Math.min(card.polaroids.length, SPOTS.length);
  const scale = Math.min(width / REFERENCE_WIDTH, height > 0 ? height / HEIGHT_FOR[shown] : Infinity);
  const inset = (width - REFERENCE_WIDTH * scale) / 2;
  const longestWord = Math.max(...card.stopName.split(/\s+/).map((word) => word.length));

  return (
    <CardShell tone={card.tone} label={COPY.ateBest.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.ateBest.kicker}</p>
      <p className="tw-num" style={{ fontSize: Math.min(72, Math.floor(600 / longestWord)), marginTop: 10 }}>
        {card.stopName}
      </p>
      <p style={{ fontSize: 16, fontWeight: 700, marginTop: 8 }}>{card.line}</p>
      <div ref={scatter} className="tw-scatter" style={{ marginTop: 14 }}>
        {card.polaroids.slice(0, SPOTS.length).map((polaroid, i) => {
          const spot = SPOTS[i];
          return (
            <PolaroidFigure
              key={i}
              polaroid={polaroid}
              width={spot.width * scale}
              tilt={spot.tilt}
              ratio={spot.ratio}
              style={{ margin: 0, "--x": `${inset + spot.x * scale}px`, "--y": `${spot.y * scale}px` } as React.CSSProperties}
            />
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {card.tags.map((tag, i) => (
          <span key={i} className="tw-tag">
            {tag}
          </span>
        ))}
      </div>
    </CardShell>
  );
}
