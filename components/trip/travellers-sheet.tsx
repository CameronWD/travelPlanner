"use client";

import * as React from "react";
import Link from "next/link";
import type { Route } from "next";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { travellerName, type TravellerLike } from "@/lib/traveller";

export interface TravellerContact extends TravellerLike {
  travellerDetails?: { mobile: string | null; emergencyName: string | null; emergencyPhone: string | null } | null;
}

const NOT_ADDED = "Not added yet";

export function TravellersSheet({
  members,
  settingsHref,
  label,
  className,
  children,
}: {
  members: TravellerContact[];
  settingsHref: Route;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={label} className={className}>
          {children}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Travellers</DialogTitle>
        </DialogHeader>
        <ul className="flex flex-col gap-4">
          {members.map((m) => {
            const d = m.travellerDetails;
            const emergency = [d?.emergencyName, d?.emergencyPhone].filter(Boolean).join(" ");
            return (
              <li key={m.id} className="flex gap-3">
                <TravellerAvatar traveller={m} size={32} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1 text-body">
                  <p className="font-bold text-foreground">{travellerName(m)}</p>
                  <p className="select-text break-words">{d?.mobile || NOT_ADDED}</p>
                  <p className="select-text break-words">Emergency: {emergency || NOT_ADDED}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <Link prefetch={false} href={settingsHref} className="text-body font-semibold underline underline-offset-2">
          Manage in Settings
        </Link>
      </DialogContent>
    </Dialog>
  );
}
