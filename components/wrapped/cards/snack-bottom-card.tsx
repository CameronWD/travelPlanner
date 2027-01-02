import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { Avatar, PhotoTile } from "../parts";

export function SnackBottomCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "snack-bottom" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  return (
    <CardShell tone={card.tone} label={COPY.bottom.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.bottom.kicker}</p>
      <h2 className="tw-h tw-h--l" style={{ marginTop: 10 }}>
        {COPY.bottom.headline}
      </h2>
      <ol className="tw-rows" style={{ margin: "18px 0 0", padding: 0, listStyle: "none" }}>
        {card.rows.map((row, i) => (
          <li key={i} className="tw-row">
            <span className="tw-row__rank">{i + 1}</span>
            <PhotoTile polaroid={row.thumb} className="tw-thumb size-12!" />
            <span className="tw-row__main">
              <span className="tw-row__name tw-name">{row.name}</span>
              <span className="tw-row__sub tw-clamp3">{row.sub}</span>
            </span>
            <span className="tw-score">
              {row.scores.map(({ person, score }) => (
                <span key={person.id}>
                  <Avatar person={person} index={people.findIndex((p) => p.id === person.id)} size="sm" />
                  {score ?? "–"}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
      {card.foot !== null && <p className="tw-foot">{card.foot}</p>}
    </CardShell>
  );
}
