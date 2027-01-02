import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { COPY } from "@/lib/wrapped/copy";

export function WrappedWayIn({ href, nights, stops }: { href: string; nights: number; stops: number }) {
  return (
    <Card tone="coral" shadow={3} radius="xl" className="flex flex-col p-gutter lg:p-5">
      <h2 className="font-display text-page font-extrabold leading-none tracking-[-0.04em]">{COPY.wayIn.title}</h2>
      <p className="mt-2 text-body font-semibold">{COPY.wayIn.line(nights, stops)}</p>
      <div className="mt-4">
        <Button asChild>
          <Link prefetch={false} href={href as Route}>{COPY.wayIn.button}</Link>
        </Button>
      </div>
    </Card>
  );
}
