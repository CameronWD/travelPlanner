"use client";

import { Button } from "@/components/ui/button";
import { updateApp } from "@/lib/stale-app";
import { cn } from "@/lib/cn";
import { useAppStale } from "@/components/stale-app/use-app-stale";

export function StaleAppNotice({ className }: { className?: string }) {
  const stale = useAppStale();
  if (!stale) return null;
  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      <p className="text-meta text-muted-foreground">This app is out of date, so nothing can send. Update it and they’ll go.</p>
      <Button size="sm" variant="secondary" onClick={() => void updateApp()}>
        Update the app
      </Button>
    </div>
  );
}
