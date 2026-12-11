import Link from "next/link";
import type { Route } from "next";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";

export function NeedsDatesEmpty({
  firmable,
  planHref,
  icon,
  tone,
  fallback,
}: {
  firmable: boolean;
  planHref: Route;
  icon: LucideIcon;
  tone: "sun" | "teal";
  fallback: React.ReactNode;
}) {
  if (!firmable) return fallback;
  return (
    <EmptyState
      icon={icon}
      tone={tone}
      title="Give your stops dates"
      description="Firm up your stops on Plan and this page fills in."
      action={
        <Button asChild>
          <Link prefetch={false} href={planHref}>Firm up on Plan</Link>
        </Button>
      }
    />
  );
}
