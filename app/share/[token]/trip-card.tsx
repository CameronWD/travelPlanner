import type { CSSProperties } from "react";
import { ArrowRight, House } from "lucide-react";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { avatarInput, type ShareTraveller } from "@/lib/share/share-traveller";
import { travellersLabel } from "@/lib/share/view";
import type { CardHere, CardPip, CardSlot, TripCardView } from "@/lib/share/trip-card-view";
import { cn } from "@/lib/cn";
import { MODE_ICONS, MODE_LABELS } from "./share-rows";
import styles from "./trip-card.module.css";

export interface TripCardProps {
  view: TripCardView;
  name: string;
  dates: string;
  travellers: ShareTraveller[];
  photos: { key: string; src: string; alt: string }[];
  journalHref: string;
}

const hueVar = (hue: string) => `hsl(var(--hue-${hue}))`;

const PIP_CLASS: Record<CardPip, string> = {
  slept: styles.pipSlept,
  tonight: styles.pipTonight,
  ahead: styles.pipAhead,
};

function pipsLabel(pips: CardPip[]): string {
  const tonight = pips.indexOf("tonight");
  if (tonight >= 0) return `Night ${tonight + 1} of ${pips.length}`;
  return `${pips.filter((p) => p === "slept").length} of ${pips.length} nights slept`;
}

function SlotNode({ slot, side }: { slot: CardSlot; side: "before" | "next" }) {
  const place = side === "before" ? styles.nodeBefore : styles.nodeNext;
  if (slot.kind === "home") {
    return (
      <div className={cn(styles.node, styles.home, place)}>
        <House aria-hidden="true" className={styles.homeIcon} />
      </div>
    );
  }
  return (
    <div
      className={cn(styles.node, place)}
      style={{ "--node-bg": slot.hue ? hueVar(slot.hue) : "hsl(var(--background))" } as CSSProperties}
    />
  );
}

function SlotText({ slot, side }: { slot: CardSlot | null; side: "before" | "next" }) {
  if (!slot) return <div />;
  return (
    <div className={cn(styles.side, side === "next" && styles.sideNext)}>
      <span className={styles.label}>{slot.label}</span>
      <span className={styles.slotName}>{slot.name}</span>
      <span className={styles.small}>{slot.line}</span>
    </div>
  );
}

function HereMark({ here }: { here: CardHere }) {
  if (here.kind === "pin") {
    return (
      <svg role="img" aria-label="You are here" viewBox="0 0 30 38" className={styles.pin}>
        <path className={styles.pinBody} d="M15 37C15 37 2 23.5 2 14.5a13 13 0 0 1 26 0C28 23.5 15 37 15 37Z" />
        <circle className={styles.pinDot} cx="15" cy="14.5" r="5" />
      </svg>
    );
  }
  const Icon = here.mode ? MODE_ICONS[here.mode] : ArrowRight;
  return (
    <div role="img" aria-label={here.mode ? MODE_LABELS[here.mode] : "Travelling"} className={styles.badge}>
      <Icon aria-hidden="true" className={styles.badgeIcon} />
    </div>
  );
}

function HereText({ here }: { here: CardHere }) {
  if (here.kind === "badge") return <div className={styles.transitText}>{here.text}</div>;
  return (
    <div className={styles.here}>
      <span className={styles.hereName}>{here.name}</span>
      <span className={styles.small}>{here.line}</span>
      {here.pips ? (
        <div role="img" aria-label={pipsLabel(here.pips)} className={styles.pips}>
          {here.pips.map((p, i) => (
            <span key={i} data-pip={p} className={cn(styles.pip, PIP_CLASS[p])} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function JourneyLine({ view }: { view: TripCardView }) {
  return (
    <div
      role="group"
      aria-label="Where we are on the trip"
      data-line-start={view.lineStart}
      data-line-end={view.lineEnd}
      className={cn(styles.line, view.here.kind === "pin" ? styles.lineAtPin : styles.lineAtBadge)}
    >
      <div className={styles.track}>
        {view.lineStart !== "here" ? (
          <div className={cn(styles.solid, view.lineStart === "slot" && styles.solidFromSlot)} />
        ) : null}
        {view.lineEnd !== "here" ? (
          <div className={cn(styles.dashed, view.lineEnd === "slot" && styles.dashedToSlot)} />
        ) : null}
        {view.before ? <SlotNode slot={view.before} side="before" /> : null}
        {view.next ? <SlotNode slot={view.next} side="next" /> : null}
        <HereMark here={view.here} />
      </div>
      <div className={styles.slots}>
        <SlotText slot={view.before} side="before" />
        <HereText here={view.here} />
        <SlotText slot={view.next} side="next" />
      </div>
    </div>
  );
}

export function TripCard({ view, name, dates, travellers, photos, journalHref }: TripCardProps) {
  const [range, ...counts] = dates.split(" · ");
  const contacts = travellers.filter((t) => t.mobile || t.travelNumber);

  return (
    <section
      data-slot="share-hero"
      data-stage={view.state === "stop" || view.state === "transit" ? "during" : view.state}
      data-state={view.state}
      aria-labelledby="share-title"
      className={cn(styles.card, "tp-share-hero-in")}
      style={{ "--tc-bg": hueVar(view.hue) } as CSSProperties}
    >
      <div className={cn(styles.in, photos.length === 0 && styles.noFan, contacts.length > 0 && styles.hasContacts)}>
        <div className={styles.pill}>
          <span aria-hidden="true" className={styles.dot} />
          <span>{view.pill}</span>
        </div>
        <span className={styles.togo}>{view.footerRight}</span>
        <h1 id="share-title" className={styles.title}>
          {name}
        </h1>
        <div className={styles.meta}>
          <div className={styles.dates}>
            <span>{range}</span>
            {counts.length > 0 ? (
              <span className={styles.counts}>
                <span aria-hidden="true" className={styles.sep}>
                  ·
                </span>
                {counts.join(" · ")}
              </span>
            ) : null}
          </div>
          {travellers.length > 0 ? (
            <div data-slot="share-travellers" className={styles.who}>
              <span aria-hidden="true" className={styles.avatars}>
                {travellers.slice(0, 4).map((t) => (
                  <TravellerAvatar key={t.id} traveller={avatarInput(t)} size={36} className={styles.avatar} />
                ))}
              </span>
              <span>{travellersLabel(travellers.map((t) => t.firstName))}</span>
            </div>
          ) : null}
        </div>
        {photos.length > 0 ? (
          <a
            href={journalHref}
            aria-label="Latest Journal photos. Open the Journal"
            className={styles.fan}
            style={{ "--count": Math.min(photos.length, 5) } as CSSProperties}
          >
            {photos.slice(0, 5).map((p, i) => (
              <div key={p.key} className={styles.polaroid}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the same ?size=sm URL as the Journal section, fetched once (D4) */}
                <img
                  src={p.src}
                  alt={p.alt}
                  className={styles.photo}
                  {...(i === 0 ? {} : { loading: "lazy" as const, decoding: "async" as const })}
                />
              </div>
            ))}
          </a>
        ) : null}
        <JourneyLine view={view} />
        {contacts.length > 0 ? (
          <ul aria-label="Contact details" data-slot="share-contacts" className={styles.contacts}>
            {contacts.map((t) => (
              <li key={t.id} className={styles.contact}>
                <span className={styles.contactName}>{t.firstName}</span>
                {t.mobile ? <span>Mobile {t.mobile}</span> : null}
                {t.travelNumber ? <span>Travel number {t.travelNumber}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
