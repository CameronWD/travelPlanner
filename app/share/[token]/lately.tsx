import { formatDayLabel } from "@/lib/dates";
import type { Lately as LatelyView } from "@/lib/share/lately";
import { MODE_ICONS, ShareRows, type ShareRowModel } from "./share-rows";

export function Lately({ lately: { yesterday, lastLeg }, dayLinks }: { lately: LatelyView<ShareRowModel>; dayLinks: boolean }) {
  const Icon = lastLeg ? (MODE_ICONS[lastLeg.mode] ?? MODE_ICONS.OTHER) : null;
  const dayHref = yesterday && dayLinks ? `#share-day-${yesterday.dateISO}` : null;
  return (
    <section aria-labelledby="lately-heading" data-testid="share-lately">
      <h2 id="lately-heading" className="font-display text-2xl font-extrabold tracking-[-0.03em] lg:text-[28px]">
        Lately
      </h2>
      <div className="mt-3 grid gap-3 lg:grid-cols-[7fr_5fr] lg:gap-6">
        {yesterday && (
          <div data-slot="lately-yesterday" className="rounded-2xl border-2 border-border bg-card p-4 shadow-hard-4">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.08em]">
              {`Yesterday · ${formatDayLabel(yesterday.dateISO)} · ${yesterday.stopName}`}
            </p>
            {yesterday.title && (
              <p className="mt-1.5 font-display text-lg font-extrabold leading-tight">
                {dayHref ? (
                  <a href={dayHref} className="underline-offset-2 hover:underline">
                    {yesterday.title}
                  </a>
                ) : (
                  yesterday.title
                )}
              </p>
            )}
            {yesterday.plans.length > 0 && (
              <div className="mt-1.5">
                <ShareRows rows={yesterday.plans} dense />
              </div>
            )}
            {dayHref && yesterday.more > 0 && (
              <a href={dayHref} className="mt-1 inline-flex items-center gap-0.5 text-[13px] font-bold underline-offset-2 hover:underline">
                All of yesterday
                <span aria-hidden>↓</span>
              </a>
            )}
          </div>
        )}
        {lastLeg && Icon && (
          <div data-slot="lately-leg" className="flex items-center gap-3 self-start rounded-2xl border-2 border-border bg-card p-4 shadow-hard-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-border bg-sun">
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.08em]">Last leg</p>
              <p className="text-[15px] font-extrabold">{lastLeg.label}</p>
              <p className="text-[13px] font-semibold text-muted-foreground">{lastLeg.when}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
