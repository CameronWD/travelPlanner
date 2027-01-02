"use client";

import { useEffect, useRef, useState } from "react";
import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { PhotoTile } from "../parts";

const MIN_COLUMNS = 6;
const GAP = 6;
const GRID_TOP = 20;
const LEGEND_TOP = 16;
const MIN_TILE = 28;

export function gridColumns(count: number, width: number, height: number, gap: number): number {
  let columns = MIN_COLUMNS;
  if (width <= 0) return columns;
  while (columns < count) {
    const tile = (width - (columns - 1) * gap) / columns;
    const rows = Math.ceil(count / columns);
    if (rows * tile + (rows - 1) * gap <= height) break;
    columns += 1;
  }
  return columns;
}

export function gridLayout(count: number, width: number, height: number, gap: number): { columns: number; shown: number } {
  const columns = gridColumns(count, width, height, gap);
  const most = Math.max(MIN_COLUMNS, Math.floor((width + gap) / (MIN_TILE + gap)));
  if (width <= 0 || columns <= most) return { columns, shown: count };
  const tile = (width - (most - 1) * gap) / most;
  const rows = Math.max(1, Math.floor((height + gap) / (tile + gap)));
  return { columns: most, shown: Math.min(count, most * rows) };
}

export function JournalCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "journal" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const count = card.photos.length;
  const [{ columns, shown }, setLayout] = useState({ columns: MIN_COLUMNS, shown: count });
  const sampled = shown < count;
  const photos = sampled ? Array.from({ length: shown }, (_, i) => card.photos[Math.floor((i * count) / shown)]) : card.photos;

  useEffect(() => {
    const area = areaRef.current;
    const legend = legendRef.current;
    if (!area || !legend) return;
    const observer = new ResizeObserver(() => {
      const free = area.clientHeight - GRID_TOP - LEGEND_TOP - legend.offsetHeight;
      setLayout(gridLayout(count, area.clientWidth, free, GAP));
    });
    observer.observe(area);
    observer.observe(legend);
    return () => observer.disconnect();
  }, [count]);

  return (
    <CardShell tone={card.tone} label={COPY.journal.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.journal.kicker}</p>
      <h2 className="tw-h tw-h--xl" style={{ marginTop: 10 }}>{sampled ? COPY.journal.headlineSampled : COPY.journal.headline}</h2>
      {/* The area's height comes from the card, never from the grid, so adding columns cannot feed back into the measurement. */}
      <div ref={areaRef} style={{ flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column" }}>
        <div className="tw-photos" style={{ marginTop: GRID_TOP, gap: GAP, gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}>
          {photos.map((photo, i) => (
            <span key={i} style={{ "--edge": `var(--${photo.tone ?? "coral"})`, overflow: "hidden" } as React.CSSProperties}>
              <PhotoTile polaroid={photo} className="block size-full object-cover" />
            </span>
          ))}
        </div>
        <div ref={legendRef} style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px", marginTop: LEGEND_TOP }}>
          {card.legend.map((stop, i) => (
            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
              <span className="tw-dot" style={{ "--c": `var(--${stop.tone})`, width: 12, height: 12 } as React.CSSProperties} />
              {stop.name}
            </span>
          ))}
        </div>
      </div>
      <p className="tw-foot" style={{ fontSize: 13 }}>{card.foot}</p>
    </CardShell>
  );
}
