import { recordActivity, type RecordActivityInput } from "@/lib/activity-record";
import { describeChanges, entityLabel, type ActivityEntityType } from "@/lib/activity";

export async function recordPlanActivity(input: RecordActivityInput): Promise<void> {
  await recordActivity(input);
}

/** The two Prisma delegate methods an audited update needs. */
export interface AuditedDelegate<Row, Data> {
  findUnique(args: { where: { id: string } }): PromiseLike<Row | null>;
  update(args: { where: { id: string }; data: Data }): PromiseLike<Row>;
}

/**
 * Read-before → update → record UPDATED. Returns
 * both rows. Activity is recorded only after the update succeeds: a thrown
 * update records nothing. An action that already holds the row (a PATCH
 * merge reads it first — ADR 0075) passes it as `held` and no second read
 * is made.
 */
export async function auditedUpdate<Row extends { tripId: string }, Data>(
  entityType: ActivityEntityType,
  delegate: AuditedDelegate<Row, Data>,
  id: string,
  data: Data,
  held?: { before: Row | null },
): Promise<{ before: Row | null; after: Row }> {
  const before = held ? held.before : await delegate.findUnique({ where: { id } });
  const after = await delegate.update({ where: { id }, data });
  await recordUpdate(entityType, { tripId: after.tripId, entityId: id, before, after });
  return { before, after };
}

/**
 * For writes inside a transaction or with a built `after`: record UPDATED
 * once the write has committed.
 *
 * `surpriseOf` stamps the entry with a Surprise root the caller already
 * knows — an edit that moves a row OUT of a Surprise must carry the BEFORE
 * state's root, or the surprised Traveller reads where it came from. Omitted
 * (or null), the root is resolved from the row as it now is.
 */
export async function recordUpdate(
  entityType: ActivityEntityType,
  args: {
    tripId: string;
    entityId: string;
    before: object | null;
    after: object;
    surpriseOf?: RecordActivityInput["surpriseOf"];
  },
): Promise<void> {
  const { tripId, entityId, before, after, surpriseOf } = args;
  await recordPlanActivity({
    tripId,
    verb: "UPDATED",
    entityType,
    entityId,
    entityLabel: entityLabel(entityType, after),
    changes: describeChanges(entityType, before ?? {}, after),
    ...(surpriseOf ? { surpriseOf } : {}),
  });
}
