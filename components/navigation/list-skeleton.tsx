import { Card } from "@/components/ui/card";

export function ListSkeleton() {
  const bar = "tp-pulse rounded-full bg-canvas";
  return (
    <div data-list-skeleton aria-busy="true" aria-label="Loading" className="flex flex-col gap-3 lg:gap-5">
      {[0, 1, 2].map((i) => (
        <Card key={i} className="flex flex-col gap-2.5 p-3.5 lg:p-5">
          <span className={`${bar} h-5 w-36`} />
          <span className={`${bar} h-3.5 w-full`} />
          <span className={`${bar} h-3.5 w-2/3`} />
        </Card>
      ))}
    </div>
  );
}
