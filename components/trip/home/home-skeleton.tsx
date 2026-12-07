import { HomeSectionSkeleton } from "./home-section-skeleton";

export function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading Home" className="flex flex-col gap-3 lg:gap-5">
      <div className="flex flex-col gap-2">
        <span className="tp-pulse h-4 w-40 rounded-full bg-canvas" />
        <span className="tp-pulse h-3.5 w-24 rounded-full bg-canvas" />
      </div>
      <HomeSectionSkeleton />
      <div className="grid grid-cols-2 gap-3 lg:gap-5">
        <HomeSectionSkeleton />
        <HomeSectionSkeleton />
      </div>
      <HomeSectionSkeleton />
    </div>
  );
}
