"use client";

import { useEffect, useRef, useState } from "react";
import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { PhotoTile } from "../parts";

const TILTS = [-3, 2, -2, 3, -1, 2];

function stopsBelowFold(list: HTMLUListElement) {
  const fold = list.scrollTop + list.clientHeight + 1;
  return [...list.querySelectorAll<HTMLElement>(".tw-stop")].filter(
    (row) => row.offsetTop - list.offsetTop + row.offsetHeight > fold,
  ).length;
}

export function RouteCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "route" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [below, setBelow] = useState(0);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => setBelow(stopsBelowFold(list)));
    observer.observe(list);
    return () => observer.disconnect();
  }, [card.rows]);

  const stops = card.rows.filter((row) => row.kind === "stop");

  return (
    <CardShell tone={card.tone} label={COPY.route.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.route.kicker}</p>
      <h2 className="tw-h tw-h--m" style={{ marginTop: 8 }}>{COPY.route.headline}</h2>
      <div className="tw-route">
        <ul
          className="tw-route__list"
          data-wrapped-scroll
          ref={listRef}
          onScroll={(e) => setBelow(stopsBelowFold(e.currentTarget))}
        >
          {card.rows.map((row, i) => {
            if (row.kind === "leg") return <li key={i} className="tw-leg">{row.label}</li>;
            const tilt = TILTS[stops.indexOf(row) % TILTS.length];
            return (
              <li key={i} className="tw-stop">
                <span className="tw-stop__pol" style={{ "--r": `${tilt}deg` } as React.CSSProperties}>
                  <PhotoTile polaroid={{ photo: row.photo, tone: row.tone, caption: null, alt: row.name }} />
                </span>
                <span className="tw-stop__name tw-name">{row.name}</span>
                <span className="tw-stop__nights">
                  <span className="tw-dot" style={{ "--c": `var(--${row.tone})` } as React.CSSProperties} />
                  {COPY.count(row.nights, "night")}
                </span>
              </li>
            );
          })}
        </ul>
        {below > 0 && <span className="tw-tag tw-route__more">{COPY.route.more(below)}</span>}
      </div>
      {card.modeLine && <p style={{ fontSize: 14, fontWeight: 800, marginTop: 12 }}>{card.modeLine}</p>}
    </CardShell>
  );
}
