import { Card } from "@/components/ui/card";

export function HomeSectionSkeleton() {
  const bar = "tp-pulse rounded-full bg-canvas";
  return (
    <Card role="status" aria-label="Loading" data-testid="home-section-skeleton" className="flex flex-col gap-2.5 p-3.5 lg:p-5">
      <span className={`${bar} h-5 w-36`} />
      <span className={`${bar} h-3.5 w-full`} />
      <span className={`${bar} h-3.5 w-2/3`} />
    </Card>
  );
}
