"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { PolaroidFigure } from "../parts";
import { useWrappedPlayer } from "../player-context";
import { SendSheet, shareLink } from "../send-sheet";

const LABEL = "Closing";

const FAN = [
  { tilt: -4, ratio: "3/4", style: undefined },
  { tilt: 5, ratio: "1/1", style: { marginTop: 40, marginLeft: -24 } },
  { tilt: -3, ratio: "3/4", style: { marginLeft: -24 } },
];

export type ClosingActions =
  | { kind: "traveller"; links: { label: string; url: string }[]; settingsHref: string }
  | { kind: "share"; journalHref: string; homeHref: string };

export function ClosingCard({
  card,
  tripName,
  people,
  actions,
}: {
  card: Extract<WrappedCard, { key: "closing" }>;
  tripName: string;
  people: WrappedPerson[];
  actions: ClosingActions;
}) {
  const { goTo } = useWrappedPlayer();
  const [sheetOpen, setSheetOpen] = useState(false);
  const width = card.polaroids.length > 2 ? 130 : 160;

  function send() {
    if (actions.kind !== "traveller") return;
    if (actions.links.length === 1) void shareLink(actions.links[0].url, tripName);
    else setSheetOpen(true);
  }

  return (
    <CardShell tone={card.tone} label={LABEL} tripName={tripName} people={people}>
      <h2 className="tw-h" style={{ fontSize: 62, marginTop: 30 }}>{COPY.closing.title}</h2>
      {card.line && <p style={{ fontSize: 17, fontWeight: 600, marginTop: 14, lineHeight: 1.4 }}>{card.line}</p>}
      <div className="tw-fan" style={{ "--w": `${width}px` } as React.CSSProperties}>
        {card.polaroids.map((polaroid, i) => (
          <PolaroidFigure key={i} polaroid={polaroid} width={width} {...FAN[i]} />
        ))}
      </div>
      {actions.kind === "traveller" ? (
        <>
          <button className="tw-btn tw-btn--primary" type="button" style={{ flex: "none" }} onClick={send}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
              <path d="m16 6-4-4-4 4" />
              <path d="M12 2v13" />
            </svg>
            {COPY.closing.send}
          </button>
          <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
            <button className="tw-btn" type="button" onClick={() => goTo(0)}>{COPY.closing.again}</button>
          </div>
          <SendSheet
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            links={actions.links}
            settingsHref={actions.settingsHref}
          />
        </>
      ) : (
        <>
          {card.photoCount > 0 && (
            <Link prefetch={false} className="tw-btn tw-btn--primary" style={{ flex: "none" }} href={actions.journalHref as Route}>
              {COPY.closing.seeAll(card.photoCount)}
            </Link>
          )}
          <Link prefetch={false} className="tw-btn" style={{ flex: "none", marginTop: 12 }} href={actions.homeHref as Route}>
            {COPY.closing.madeWith}
          </Link>
          <p className="tw-small" style={{ flex: "none", marginTop: 12, textAlign: "center" }}>
            {COPY.closing.counted}{" "}
            <Link prefetch={false} className="text-inherit underline underline-offset-2" href="/privacy">
              {COPY.closing.privacy}
            </Link>
          </p>
        </>
      )}
    </CardShell>
  );
}
