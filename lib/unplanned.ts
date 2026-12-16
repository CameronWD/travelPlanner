import type { Prisma } from "@prisma/client";
import { tripTodayISO } from "@/lib/trip-today";

export function staysUnplanned(unplanned: boolean, date: string | null, today: string): boolean {
  return unplanned && date !== null && date <= today;
}

export async function tripToday(client: Pick<Prisma.TransactionClient, "trip">, tripId: string): Promise<string> {
  const trip = await client.trip.findUnique({
    where: { id: tripId },
    select: {
      homeTimezone: true,
      stops: { orderBy: { sortOrder: "asc" }, select: { id: true, sortOrder: true, arriveDate: true, departDate: true, timezone: true } },
    },
  });
  return tripTodayISO(trip!.stops, trip!.homeTimezone);
}

export async function unplannedAfterMove(
  client: Pick<Prisma.TransactionClient, "trip">,
  tripId: string,
  unplanned: boolean,
  date: string | null,
): Promise<boolean> {
  return unplanned && date !== null && staysUnplanned(true, date, await tripToday(client, tripId));
}
