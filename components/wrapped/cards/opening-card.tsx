import { COPY } from "@/lib/wrapped/copy";
import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { CardShell } from "../card-shell";
import { PhotoTile } from "../parts";

const LABEL = "Opening";

export function OpeningCard({
  card,
  tripName,
  people,
}: {
  card: Extract<WrappedCard, { key: "opening" }>;
  tripName: string;
  people: WrappedPerson[];
}) {
  const tiles = card.photos.length
    ? card.photos
    : card.fallbackTones.slice(0, 12).map((tone) => ({ photo: null, tone, caption: null, alt: "" }));
  return (
    <CardShell tone={card.tone} label={LABEL} tripName={tripName} people={people}>
      {tiles.length > 0 && (
        <div
          className="tw-photos"
          aria-hidden={card.photos.length === 0 || undefined}
          style={{ gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 8, transform: "rotate(-2deg)", margin: "4px 4px 0" }}
        >
          {tiles.map((tile, i) => (
            <PhotoTile key={i} polaroid={tile} />
          ))}
        </div>
      )}
      <span className="tw-pill" style={{ marginTop: 26 }}>{COPY.pill}</span>
      {/* tw-name alone is one line, which cuts an ordinary Trip name at 60px. */}
      <h1
        className="tw-h tw-h--hero tw-name"
        style={{
          marginTop: 16,
          lineHeight: 1,
          paddingBottom: ".05em",
          whiteSpace: "normal",
          overflowWrap: "anywhere",
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: 2,
        }}
      >
        {card.title}
      </h1>
      <p style={{ fontSize: 16, fontWeight: 600, marginTop: 12 }}>{card.byline}</p>
      <p className="tw-line tw-clamp3" style={{ marginTop: "auto" }}>{card.line}</p>
      <p style={{ fontSize: 13, fontWeight: 700, marginTop: 14 }}>{COPY.tapToStart}</p>
    </CardShell>
  );
}
