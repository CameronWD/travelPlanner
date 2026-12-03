import { db } from "@/lib/db";
import type { SurpriseRoot } from "@/lib/surprise-guard";

export async function stampSurpriseActivity(tripId: string, entityIds: string[], root: SurpriseRoot): Promise<void> {
  await db.activity.updateMany({
    where: { tripId, entityId: { in: entityIds }, surpriseOfId: null },
    data: { surpriseOfType: root.type, surpriseOfId: root.id },
  });
}
