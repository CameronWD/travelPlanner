/** First-run Tally (TRIPS_PAGE.md §7): dashed, no fill, no toggle, four "—" cells. */
export function TallyEmpty() {
  const cells = ["countries", "places", "nights away", "km travelled"];
  return (
    <section aria-label="Tally" className="flex h-full min-h-0 flex-col rounded-xl border-2 border-dashed border-border px-5 py-5">
      <span className="whitespace-nowrap shrink-0 text-label text-muted-foreground">Tally</span>
      <p className="mt-2 font-display text-section font-extrabold leading-[1.1] text-foreground">Starts counting with your first trip</p>
      <dl className="mt-auto grid grid-cols-2 gap-x-4 border-t-2 border-border">
        {cells.map((l) => (
          <div key={l} className="border-b-2 border-border/20 py-2">
            <dd className="font-display text-section font-extrabold leading-[1.1] text-border-soft">—</dd>
            <dt className="text-meta font-semibold text-muted-foreground">{l}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
