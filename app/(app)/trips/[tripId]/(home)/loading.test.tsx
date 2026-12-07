import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HomeSkeleton } from "@/components/trip/home/home-skeleton";
import Loading from "./loading";

const tripDir = join(process.cwd(), "app/(app)/trips/[tripId]");

describe("Trip home loading", () => {
  it("default-exports the Home skeleton", () => {
    expect(Loading).toBe(HomeSkeleton);
  });

  it("lives only in the (home) group so other trip pages don't show it", () => {
    expect(existsSync(join(tripDir, "loading.tsx"))).toBe(false);
    expect(existsSync(join(tripDir, "(home)/loading.tsx"))).toBe(true);
  });
});
