"use server";

import { requireAdmin } from "@/lib/guards";
import { readShareVisitsReport, type ShareVisitsReport } from "@/lib/share-visits/report";

export async function listShareVisits(timeZone: string): Promise<ShareVisitsReport> {
  await requireAdmin();
  return readShareVisitsReport(typeof timeZone === "string" ? timeZone : "UTC");
}
