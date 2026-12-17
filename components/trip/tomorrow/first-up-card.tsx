import type { Route } from "next";
import { Map } from "lucide-react";
import { AppLink } from "@/components/navigation/app-link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { FirstUp } from "@/lib/tomorrow-first-up";

export function FirstUpCard({ firstUp, dayMapHref }: { firstUp: FirstUp; dayMapHref: Route }) {
  const headline =
    firstUp.kind === "item" ? `${firstUp.time} · ${firstUp.title}` : firstUp.kind === "departure" ? `${firstUp.time} · ${firstUp.label}` : null;
  return (
    <Card tone={headline ? "coral" : undefined} shadow={headline ? 4 : undefined} radius="xl" className="p-gutter" data-testid="first-up">
      <p className="text-label">First up tomorrow</p>
      {headline ? (
        <p className="mt-1.5 font-display text-section font-extrabold leading-[1.1] tracking-[-0.03em] text-balance">{headline}</p>
      ) : (
        <p className="mt-1.5 text-body font-bold text-muted-foreground">Nothing timed tomorrow</p>
      )}
      <div className="mt-3.5 grid grid-flow-col auto-cols-fr gap-2">
        <Button asChild variant="secondary" size="md" className="h-auto min-h-14 flex-col gap-1 whitespace-normal rounded-xl px-1 py-2 text-center text-meta font-bold leading-tight">
          <AppLink href={dayMapHref}>
            <Map aria-hidden="true" />
            Day map
          </AppLink>
        </Button>
      </div>
    </Card>
  );
}
