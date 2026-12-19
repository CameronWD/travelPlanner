import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { db } from "@/lib/db";
import { purgeExpiredDeletedTrips } from "@/lib/trip-purge";

// The Prisma client no longer knows Review, Finding or AiUsage, but the tables
// and their rows stay. Deleting a Trip or a User must still succeed: the
// database's own foreign keys cascade or null the old rows.
const OWNER = "it-tdo-owner";
const STARTER = "it-tdo-starter";
const GONE_TRIP = "it-tdo-trip-gone";
const KEPT_TRIP = "it-tdo-trip-kept";

async function insertOldRows(tripId: string, tag: string, userId: string) {
  await db.$executeRaw`INSERT INTO "Review" ("id", "tripId", "startedById", "kind", "model") VALUES (${`${tag}-review`}, ${tripId}, ${userId}, 'STANDARD', 'claude-sonnet-5')`;
  await db.$executeRaw`INSERT INTO "Finding" ("id", "reviewId", "tripId", "stateById", "key", "severity", "category", "targetType", "title", "detail", "origin") VALUES (${`${tag}-finding`}, ${`${tag}-review`}, ${tripId}, ${userId}, 'k', 'info', 'PACKING', 'TRIP', 't', 'd', 'MODEL')`;
  await db.$executeRaw`INSERT INTO "AiUsage" ("id", "tripId", "userId", "model", "outcome") VALUES (${`${tag}-usage`}, ${tripId}, ${userId}, 'claude-sonnet-5', 'ok')`;
}

async function clean() {
  await db.$executeRaw`DELETE FROM "AiUsage" WHERE "id" LIKE 'it-tdo-%'`;
  await db.trip.deleteMany({ where: { id: { in: [GONE_TRIP, KEPT_TRIP] } } });
  await db.user.deleteMany({ where: { id: { in: [OWNER, STARTER] } } });
}

async function count(table: "Review" | "Finding", tripId: string) {
  const rows = table === "Review"
    ? await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Review" WHERE "tripId" = ${tripId}`
    : await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Finding" WHERE "tripId" = ${tripId}`;
  return Number(rows[0].n);
}

describe.skipIf(process.env.INTEGRATION !== "1")("deleting a Trip or a User with old Review, Finding and AiUsage rows (real Postgres)", () => {
  beforeAll(async () => {
    await clean();
    await db.user.createMany({
      data: [
        { id: OWNER, email: "it-tdo-owner@example.test", name: "IT TDO" },
        { id: STARTER, email: "it-tdo-starter@example.test", name: "IT TDO Starter" },
      ],
    });
    for (const id of [GONE_TRIP, KEPT_TRIP]) {
      await db.trip.create({
        data: {
          id, name: `IT ${id}`, homeCurrency: "AUD", createdById: OWNER,
          deletedAt: id === GONE_TRIP ? new Date(Date.now() - 60 * 86_400_000) : null,
          members: { create: { userId: OWNER, role: "owner" } },
        },
      });
    }
    await insertOldRows(GONE_TRIP, "it-tdo-a", STARTER);
    await insertOldRows(KEPT_TRIP, "it-tdo-b", STARTER);
  });

  afterAll(async () => {
    await clean();
  });

  it("purging a Trip takes its Reviews and Findings with it", async () => {
    expect(await count("Review", GONE_TRIP)).toBe(1);
    expect(await count("Finding", GONE_TRIP)).toBe(1);
    const { purged } = await purgeExpiredDeletedTrips();
    expect(purged).toContain(GONE_TRIP);
    expect(await count("Review", GONE_TRIP)).toBe(0);
    expect(await count("Finding", GONE_TRIP)).toBe(0);
    expect(await count("Review", KEPT_TRIP)).toBe(1);
  });

  it("deleting a User keeps the Review and Finding and clears who started or acted on them", async () => {
    await expect(db.user.delete({ where: { id: STARTER } })).resolves.toBeDefined();
    const review = await db.$queryRaw<{ startedById: string | null }[]>`SELECT "startedById" FROM "Review" WHERE "id" = 'it-tdo-b-review'`;
    const finding = await db.$queryRaw<{ stateById: string | null }[]>`SELECT "stateById" FROM "Finding" WHERE "id" = 'it-tdo-b-finding'`;
    expect(review).toEqual([{ startedById: null }]);
    expect(finding).toEqual([{ stateById: null }]);
  });
});
