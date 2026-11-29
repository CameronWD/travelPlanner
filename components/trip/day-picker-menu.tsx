"use client";

import * as React from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuTrigger,
} from "@/components/ui/responsive-menu";
import { formatDayLabel } from "@/lib/dates";

export interface DayPickerMenuProps {
  days: string[];
  label: string;
  onPick: (dateISO: string) => void;
  currentDate?: string | null;
  disabled?: boolean;
  /** Custom trigger element (rendered via `asChild`) in place of the default icon button. The caller owns its accessible name. */
  trigger?: React.ReactNode;
}

/**
 * "Pick a day" dropdown for scheduling a thing-to-do onto (or moving a
 * scheduled Item between) a Stop's days. Pure UI — the caller performs the
 * server action (grilling 2026-09-13, Q2b: menu, no drag).
 */
export function DayPickerMenu({
  days,
  label,
  onPick,
  currentDate,
  disabled = false,
  trigger,
}: DayPickerMenuProps) {
  if (days.length === 0) return null;
  return (
    <ResponsiveMenu>
      <ResponsiveMenuTrigger asChild>
        {trigger ?? (
          <Button
            variant="ghost"
            size="icon"
            className="tap-target size-8 text-muted-foreground"
            disabled={disabled}
            aria-label={label}
            title={label}
          >
            <CalendarClock className="size-4" aria-hidden="true" />
          </Button>
        )}
      </ResponsiveMenuTrigger>
      <ResponsiveMenuContent align="end" title="Pick a day">
        {days.map((d) => (
          <ResponsiveMenuItem
            key={d}
            disabled={d === currentDate}
            onSelect={() => onPick(d)}
          >
            {formatDayLabel(d)}
          </ResponsiveMenuItem>
        ))}
      </ResponsiveMenuContent>
    </ResponsiveMenu>
  );
}
