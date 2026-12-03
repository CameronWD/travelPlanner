import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { insideSurpriseEntityIds, type SurpriseRoot } from "@/lib/surprise-guard";

export type SurpriseStamp = { tripId: string; entityIds: string[]; root: SurpriseRoot };

export async function stampSurpriseActivity(
  { tripId, entityIds, root }: SurpriseStamp,
  client: Pick<Prisma.TransactionClient, "activity"> = db,
): Promise<void> {
  await client.activity.updateMany({
    where: { tripId, entityId: { in: entityIds }, surpriseOfId: null },
    data: { surpriseOfType: root.type, surpriseOfId: root.id },
  });
}

// A move into a Surprise and the hiding of its earlier lines land together: never moved-but-still-named.
export async function withSurpriseStamp<T>(
  stamp: SurpriseStamp | null,
  write: (client: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!stamp) return write(db);
  return db.$transaction(async (tx) => {
    const result = await write(tx);
    await stampSurpriseActivity(stamp, tx);
    return result;
  });
}

export async function stampForMoveInto(
  kind: "ITEM" | "ACCOMMODATION",
  row: { id: string; tripId: string; forkId: string | null },
  root: SurpriseRoot | null,
): Promise<SurpriseStamp | null> {
  if (!root || row.forkId !== null) return null;
  return { tripId: row.tripId, entityIds: await insideSurpriseEntityIds(kind, row.id), root };
}
