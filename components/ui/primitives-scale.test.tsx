import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Button } from "./button";
import { Chip } from "./chip";
import { Badge } from "./badge";
import { Input } from "./input";
import { Textarea } from "./textarea";
import { Card } from "./card";
import { StatCard } from "./stat-card";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { Sheet, SheetContent, SheetTitle } from "./sheet";

const RAW = /text-\[|rounded-\[|shadow-\[|(^|[\s:])text-(xs|sm|base|lg|xl|2xl|3xl)(\s|$)|rounded-2xl|font-medium|shadow-hard-5|shadow-cta|shadow-soft/;

const FILES = ["button", "chip", "input", "textarea", "card", "dialog", "sheet", "stat-card", "badge", "segmented", "tab-bar", "select"];

describe("primitives carry no raw values", () => {
  for (const f of FILES) {
    it(`${f}.tsx source`, () => {
      const src = readFileSync(join(__dirname, `${f}.tsx`), "utf8");
      const hits = src.replace("text-[56px]", "").split(/["'`\s]+/).filter((t) => RAW.test(` ${t} `));
      expect(hits).toEqual([]);
    });
  }

  it("rendered className of the simple primitives", () => {
    const { container } = render(
      <div>
        <Button size="sm">a</Button>
        <Button size="lg" variant="secondary">b</Button>
        <Chip size="s">c</Chip>
        <Chip size="l">c</Chip>
        <Badge>d</Badge>
        <Input aria-label="i" inputSize="l" />
        <Textarea aria-label="t" autoGrow />
        <Card shadow={5} radius="2xl">e</Card>
        <StatCard label="l" value="1" />
      </div>,
    );
    const all = Array.from(container.querySelectorAll("[class]")).map((e) => e.getAttribute("class") ?? "").join(" ");
    expect(all.split(/\s+/).filter((t) => RAW.test(` ${t} `))).toEqual([]);
  });

  it("Dialog and Sheet overlays use bg-scrim", () => {
    render(
      <>
        <Dialog open><DialogContent><DialogTitle>x</DialogTitle></DialogContent></Dialog>
        <Sheet open><SheetContent><SheetTitle>y</SheetTitle></SheetContent></Sheet>
      </>,
    );
    expect(document.querySelectorAll(".bg-scrim").length).toBe(2);
    expect(document.querySelector(".bg-foreground\\/40")).toBeNull();
  });
});
