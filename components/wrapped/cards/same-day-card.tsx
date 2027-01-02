import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { Avatar, PolaroidFigure } from "../parts";

const FAN_WIDTH = "min(214px, 25cqh)";
const FAN = [
  { tilt: -4, ratio: "3/4", style: { "--w": FAN_WIDTH } as React.CSSProperties },
  { tilt: 4, ratio: "4/5", style: { "--w": FAN_WIDTH, marginTop: "min(80px, 9.5cqh)", marginLeft: -50 } as React.CSSProperties },
];

export function SameDayCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "same-day" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  const tone = card.tone === "coral" ? null : card.tone;
  return (
    <CardShell tone={card.tone} label={COPY.sameDay.kicker} tripName={tripName} people={people}>
      <p className="tw-kicker">{COPY.sameDay.kicker}</p>
      <h2 className="tw-h tw-h--l" style={{ marginTop: 10 }}>{card.heading}</h2>
      <div className="tw-fan" style={{ "--w": FAN_WIDTH } as React.CSSProperties}>
        {card.views.map((view, i) => (
          <PolaroidFigure
            key={view.person.id}
            polaroid={{ photo: view.photo, tone, caption: null, alt: view.person.name }}
            width={214}
            tilt={FAN[i].tilt}
            ratio={FAN[i].ratio}
            style={FAN[i].style}
          />
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>
        {card.views
          .filter((view) => view.caption)
          .map((view) => (
            <p key={view.person.id} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <Avatar person={view.person} index={people.findIndex((p) => p.id === view.person.id)} size="sm" />
              <span className="tw-clamp3" style={{ flex: 1, minWidth: 0 }}>“{view.caption}”</span>
            </p>
          ))}
      </div>
      <p style={{ fontSize: 15, fontWeight: 700, marginTop: 14 }}>{card.foot}</p>
    </CardShell>
  );
}
