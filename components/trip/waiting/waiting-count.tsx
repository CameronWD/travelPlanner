"use client";

import Link from "next/link";
import { tripPath } from "@/lib/trip-path";
import { useWaiting } from "./waiting-context";

export function WaitingCount({ kind, className }: { kind: "journal" | "snacks"; className?: string }) {
  const { snacks, journalDays } = useWaiting();
  const count = kind === "journal" ? journalDays : snacks;
  if (count === 0) return null;
  return <span className={className}>{kind === "journal" ? `${count} to catch up` : `${count} waiting on you`}</span>;
}

export function JournalCatchUpLink({ slug }: { slug: string }) {
  const { journalDays } = useWaiting();
  if (journalDays === 0) return null;
  return (
    <Link
      prefetch={false}
      href={tripPath(slug, "/journal")}
      className="inline-flex min-h-11 items-center text-body font-bold text-foreground underline-offset-2 hover:underline"
    >
      {journalDays} {journalDays === 1 ? "day" : "days"} to catch up
    </Link>
  );
}
