import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";

export function NumbersCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "numbers" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  return (
    <CardShell tone={card.tone} label={COPY.numbers.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.numbers.kicker}</p>
      <p className="tw-num" style={{ fontSize: "min(64px, 7.6cqh)", marginTop: 12 }}>{card.total}</p>
      <p className="tw-line" style={{ fontSize: "min(26px, 3.1cqh)", marginTop: 10 }}>{card.earthLine}</p>
      <div
        className="tw-track"
        style={{ "--p": `${card.earthPct}%`, marginTop: "min(20px, 2.4cqh)" } as React.CSSProperties}
        role="img"
        aria-label={card.earthLine}
      >
        <span className="tw-track__fill" />
        {card.homeName !== null && (
          <span className="tw-close tw-track__pin">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
            </svg>
          </span>
        )}
      </div>
      <div style={{ display: "flex", gap: 12, fontSize: 12, fontWeight: 700, marginTop: 8 }}>
        {card.homeName !== null && <span className="tw-name">{card.homeName}</span>}
        <span style={{ flexShrink: 0, marginLeft: "auto" }}>{COPY.numbers.onceRound}</span>
      </div>
      <div className="tw-tiles" style={{ marginTop: "auto" }}>
        {card.tiles.map((tile, i) => (
          <div key={i} className="tw-tile" style={{ "--c": `var(--${tile.tone})`, minWidth: 0 } as React.CSSProperties}>
            <b>{tile.big}</b>
            <strong>{tile.label}</strong>
            <small style={{ overflowWrap: "anywhere" }}>{tile.small}</small>
          </div>
        ))}
      </div>
      {card.footnote && <p className="tw-small" style={{ marginTop: 10 }}>{card.footnote}</p>}
    </CardShell>
  );
}
