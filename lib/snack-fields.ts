import { db } from "@/lib/db";
import { canWriteJournal } from "@/lib/journal-window";
import { loadJournalWindow } from "@/lib/journal-window-loader";
import { REAL_PLAN } from "@/lib/plan-scope";
import { stopsCovering } from "@/lib/snacks";
import { snackSchema } from "@/lib/validations/snacks";
import { fail, validationResult } from "@/lib/action-result";

export interface SnackInput {
  date: string;
  name: string;
  where: string;
  stopId?: string | null;
}

interface StoredSnack {
  date: string;
  stopId: string | null;
}

export async function checkedSnackFields(tripId: string, input: SnackInput, stored?: StoredSnack) {
  const parsed = snackSchema.safeParse({ ...input, stopId: input.stopId ?? null });
  if (!parsed.success) return { failure: validationResult(parsed.error) };
  const { date, name, where, stopId } = parsed.data;
  const keptStored = stored?.date === date ? stored : null;

  // A rename must not be blocked by a day the Trip has since moved away from.
  if (!keptStored) {
    const window = await loadJournalWindow(tripId);
    if (!canWriteJournal({ ...window, date })) {
      return { failure: fail({ date: ["Snacks open on the day."] }) };
    }
  }

  // No stopId at all means the form left the Stop alone (a Surprise may hide it); it is still re-checked below.
  const wanted = input.stopId === undefined && keptStored ? keptStored.stopId : stopId;

  let keptStopId: string | null = null;
  if (wanted) {
    const stops = await db.stop.findMany({
      where: { tripId, ...REAL_PLAN, arriveDate: { not: null } },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, arriveDate: true, departDate: true, sortOrder: true },
    });
    const covering = stopsCovering(date, stops);
    if (covering.length > 1 && covering.some((s) => s.id === wanted)) keptStopId = wanted;
  }
  return { fields: { date, name, where, stopId: keptStopId } };
}
