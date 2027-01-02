import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { Avatar, PhotoTile } from "../parts";

export function SnackTopCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "snack-top" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  return (
    <CardShell tone={card.tone} label={card.kicker} tripName={tripName} people={people}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {/* The first person's avatar is coral, which would vanish into a coral card. */}
        <span style={{ display: "flex", "--coral": "var(--white)" } as React.CSSProperties}>
          <Avatar person={card.person} index={card.personIndex} size="lg" />
        </span>
        <p className="tw-kicker">{card.kicker}</p>
      </div>
      <h2 className="tw-h tw-h--l" style={{ marginTop: 14 }}>
        {card.headline}
      </h2>
      <ol className="tw-rows" style={{ margin: "18px 0 0", padding: 0, listStyle: "none" }}>
        {card.rows.map((row, i) => (
          <li key={i} className="tw-row">
            <span className="tw-row__rank">{i + 1}</span>
            <PhotoTile polaroid={row.thumb} className="tw-thumb" />
            <span className="tw-row__main">
              <span className="tw-row__name tw-name">{row.name}</span>
              {row.stopName !== null && <span className="tw-row__sub">{row.stopName}</span>}
              {row.otherLine !== null && (
                <span className="tw-row__sub" style={{ fontWeight: 700, opacity: 0.8 }}>
                  {row.otherLine}
                </span>
              )}
            </span>
            <span className="tw-row__score">{row.score}</span>
          </li>
        ))}
      </ol>
      <p className="tw-foot">{card.foot}</p>
    </CardShell>
  );
}
