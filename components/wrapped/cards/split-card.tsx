import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { Avatar, PolaroidFigure } from "../parts";

export function SplitCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "split" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  return (
    <CardShell tone={card.tone} label={COPY.split.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.split.kicker}</p>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 16 }}>
        <PolaroidFigure polaroid={card.polaroid} width={190} tilt={-3} ratio="4/3" style={{ margin: 0 }} />
      </div>
      <h2 className="tw-h tw-h--l tw-clamp2" style={{ marginTop: 22, paddingBottom: "0.12em" }}>
        {card.name}
      </h2>
      <div className="tw-boxes" style={{ marginTop: 18 }}>
        {card.sides.map(({ person, score, comment }) => (
          <div key={person.id} className="tw-box" style={{ minWidth: 0 }}>
            <div className="tw-box__who">
              <Avatar person={person} index={people.findIndex((p) => p.id === person.id)} size="sm" />
              <span className="tw-name">{person.name}</span>
            </div>
            <div className="tw-box__num" style={{ fontSize: 84 }}>
              {score}
            </div>
            {comment && <p className="tw-box__quote tw-clamp3">“{comment}”</p>}
          </div>
        ))}
      </div>
      <p className="tw-foot">{card.foot}</p>
    </CardShell>
  );
}
