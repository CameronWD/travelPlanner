import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { PolaroidFigure } from "../parts";

export function BusiestCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "busiest" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  return (
    <CardShell tone={card.tone} label={COPY.busiest.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.busiest.kicker}</p>
      <h2 className="tw-h" style={{ fontSize: "min(36px, 4.3cqh)", marginTop: 8 }}>
        {card.heading}
      </h2>
      <div style={{ display: "flex", gap: 12, marginTop: 16, justifyContent: "center" }}>
        {card.polaroids.slice(0, 2).map((polaroid, i) => (
          <PolaroidFigure
            key={i}
            polaroid={polaroid}
            width={176}
            tilt={i === 0 ? -3 : 3}
            ratio={i === 0 ? "3/4" : "4/5"}
            style={{ margin: 0, marginTop: i === 0 ? 0 : 16, "--w": "min(176px, 20cqh)" } as React.CSSProperties}
          />
        ))}
      </div>
      <ol className="tw-rows" style={{ margin: "auto 0 0", padding: 0, listStyle: "none" }}>
        {card.rows.map((row, i) => (
          <li key={i} className="tw-row" style={{ padding: 0, height: "min(34px, 4cqh)" }}>
            <span style={{ fontSize: 13, fontWeight: 700, width: 44 }}>{row.time}</span>
            <span
              style={{ flex: 1, fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
            >
              {row.title}
            </span>
            <span className="tw-tag">{row.category}</span>
          </li>
        ))}
      </ol>
      {card.more !== null && (
        <p className="tw-small" style={{ marginTop: 8 }}>
          {card.more}
        </p>
      )}
    </CardShell>
  );
}
