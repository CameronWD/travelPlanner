import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { Avatar, PolaroidFigure } from "../parts";

export function SnackJointCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "snack-joint" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  return (
    <CardShell tone={card.tone} label={COPY.joint.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.joint.kicker}</p>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 16 }}>
        <PolaroidFigure polaroid={card.polaroid} width={290} tilt={-2} ratio="4/5" style={{ margin: 0, "--w": "min(290px, 34cqh)" } as React.CSSProperties} />
      </div>
      <h2 className="tw-h tw-h--xl tw-clamp2" style={{ marginTop: 22, paddingBottom: "0.12em" }}>
        {card.name}
      </h2>
      <div className="tw-boxes" style={{ marginTop: 16 }}>
        {card.scores.map(({ person, score }) => (
          <div key={person.id} className="tw-box" style={{ minWidth: 0 }}>
            <div className="tw-box__who">
              <Avatar person={person} index={people.findIndex((p) => p.id === person.id)} size="sm" />
              <span className="tw-name">{person.name}</span>
            </div>
            <div className="tw-box__num" style={card.scores.length >= 3 ? { fontSize: 40 } : undefined}>
              {score ?? "–"}
            </div>
          </div>
        ))}
      </div>
      <p className="tw-foot">{card.foot}</p>
    </CardShell>
  );
}
