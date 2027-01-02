"use client";

import type { WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { AteBestCard } from "./cards/ate-best-card";
import { BusiestCard } from "./cards/busiest-card";
import { ClosingCard, type ClosingActions } from "./cards/closing-card";
import { JournalCard } from "./cards/journal-card";
import { NumbersCard } from "./cards/numbers-card";
import { OpeningCard } from "./cards/opening-card";
import { RouteCard } from "./cards/route-card";
import { SameDayCard } from "./cards/same-day-card";
import { SnackBottomCard } from "./cards/snack-bottom-card";
import { SnackJointCard } from "./cards/snack-joint-card";
import { SnackTopCard } from "./cards/snack-top-card";
import { SplitCard } from "./cards/split-card";

// shareUrl() gives only a path on the server, and a copied path opens nothing.
function withOrigin(actions: ClosingActions): ClosingActions {
  if (actions.kind !== "traveller" || typeof window === "undefined") return actions;
  return {
    ...actions,
    links: actions.links.map(({ label, url }) => ({ label, url: new URL(url, window.location.origin).href })),
  };
}

export function CardView({
  card,
  tripName,
  people,
  closing,
}: {
  card: WrappedCard;
  tripName: string;
  people: WrappedPerson[];
  closing: ClosingActions;
}) {
  const shared = { tripName, people };
  switch (card.key) {
    case "opening":
      return <OpeningCard card={card} {...shared} />;
    case "route":
      return <RouteCard card={card} {...shared} />;
    case "numbers":
      return <NumbersCard card={card} {...shared} />;
    case "journal":
      return <JournalCard card={card} {...shared} />;
    case "same-day":
      return <SameDayCard card={card} {...shared} />;
    case "snack-joint":
      return <SnackJointCard card={card} {...shared} />;
    case "snack-top":
      return <SnackTopCard card={card} {...shared} />;
    case "snack-bottom":
      return <SnackBottomCard card={card} {...shared} />;
    case "split":
      return <SplitCard card={card} {...shared} />;
    case "ate-best":
      return <AteBestCard card={card} {...shared} />;
    case "busiest":
      return <BusiestCard card={card} {...shared} />;
    case "closing":
      return <ClosingCard card={card} {...shared} actions={withOrigin(closing)} />;
  }
}
