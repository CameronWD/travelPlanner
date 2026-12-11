import { existsSync } from "node:fs";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import { SURPRISE_GUARD_READERS, SURPRISE_VISIBILITY_READERS, SINGLE_FILE_BOUNDARY_PATHS } from "./eslint.config.mjs";

/**
 * The import boundaries (spec 2026-10-14 card 3.N, Q8, Q14) are lint rules in
 * eslint.config.mjs. This pins that each one fires through the real config —
 * ESLint lets a later block silently replace an earlier block's
 * no-restricted-imports/-syntax, so a zone that forgets a restriction would
 * otherwise pass unnoticed. It replaces the six walk-based guard tests
 * (enum-values, trip-links, surprise-readers, image-loader-boundary,
 * motion-lazy, acting-traveller-imports).
 */
let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: process.cwd() });
});

async function reports(filePath: string, code: string): Promise<boolean> {
  const [result] = await eslint.lintText(`${code}\n`, { filePath });
  return result.messages.some((m) => m.ruleId === "no-restricted-imports" || m.ruleId === "no-restricted-syntax");
}

const VIS = 'import { loadSurpriseVisibility } from "@/lib/surprise-visibility";\nexport const v = loadSurpriseVisibility;';
const GUARD = 'import { surpriseRootFor } from "@/lib/surprise-guard";\nexport const g = surpriseRootFor;';

// [what, file, code, reported?]
const CASES: [string, string, string, boolean][] = [
  // Q8: lib may not import server (types included; relative paths too)
  ["lib → server action", "lib/probe.ts", 'import { createStop } from "@/server/actions/stops";', true],
  ["lib → server, type only", "lib/probe.ts", 'import type { CostRow } from "@/server/actions/costs";', true],
  ["lib → server, relative", "lib/sub/probe.ts", 'import { x } from "../../server/actions/stops";', true],
  // Q14: the adapters may import server/actions/<file>, nothing else under server
  ["MCP tool → server action", "lib/mcp/tools/probe.ts", 'import { createStop } from "@/server/actions/stops";', false],
  ["MCP tool → elsewhere under server", "lib/mcp/tools/probe.ts", 'import { x } from "@/server/internal/thing";', true],
  ["booking confirm → server action", "lib/booking-import/confirm.ts", 'import "server-only";\nimport { createStop } from "@/server/actions/stops";', false],
  ["another booking-import file → server action", "lib/booking-import/build.ts", 'import { createStop } from "@/server/actions/stops";', true],
  // Q8: lib may not import components or app
  ["lib → components (type)", "lib/probe.ts", 'import type { AttachmentView } from "@/components/trip/attachment-list";', true],
  ["lib → app", "lib/probe.ts", 'import { x } from "@/app/(app)/trips/[tripId]/files/page";', true],
  // Q8: components may not import lib/db or app
  ["components → lib/db", "components/probe.tsx", 'import { db } from "@/lib/db";', true],
  ["components → lib/db, relative", "components/a/probe.tsx", 'import { db } from "../../lib/db";', true],
  // spec 2026-10-16 F3: the zone lookup table loads lazily in the client, never statically
  ["component → lib/tz-point statically", "components/probe.tsx", 'import { pointTimezone } from "@/lib/tz-point";\nexport const p = pointTimezone;', true],
  ["component → lib/tz-point, relative", "components/a/probe.tsx", 'import { pointTimezone } from "../../lib/tz-point";\nexport const p = pointTimezone;', true],
  ["component → lib/tz-point lazily is fine", "components/probe.tsx", 'export const load = () => import("@/lib/tz-point");', false],
  ["app → lib/tz-point statically", "app/probe.tsx", 'import { pointTimezone } from "@/lib/tz-point";\nexport const p = pointTimezone;', true],
  ["server → lib/tz-point is fine", "server/actions/probe.ts", 'import { resolveStopTimezone } from "@/lib/tz-point";\nexport const r = resolveStopTimezone;', false],
  ["MCP tool → lib/tz-point is fine", "lib/mcp/tools/probe.ts", 'import { resolveStopTimezone } from "@/lib/tz-point";\nexport const r = resolveStopTimezone;', false],
  ["components → app", "components/probe.tsx", 'import { x } from "@/app/(app)/trips/[tripId]/files/page";', true],
  ["components → server action is fine", "components/probe.tsx", 'import { createStop } from "@/server/actions/stops";', false],
  ["app → lib/db is fine", "app/probe.tsx", 'import { db } from "@/lib/db";', false],
  // spec 2026-10-06 §R: lib/enums only from server-side validation and lib/mcp; enum-values zod-free
  ["component → lib/enums", "components/probe.tsx", 'import { TRANSPORT_MODES } from "@/lib/enums";', true],
  ["validation → lib/enums", "lib/validations/probe.ts", 'import { TRANSPORT_MODES } from "@/lib/enums";', false],
  ["MCP → lib/enums", "lib/mcp/probe.ts", 'import { TRANSPORT_MODES } from "@/lib/enums";', false],
  ["enum-values → zod", "lib/enum-values.ts", 'import { z } from "zod";', true],
  // spec 2026-10-06 §Q: LazyMotion only
  ["m from motion/react", "components/probe.tsx", 'import { m } from "motion/react";', false],
  ["motion from motion/react", "components/probe.tsx", 'import { m, motion } from "motion/react";', true],
  // runAsTraveller / acting-traveller reachable only from the allowlist
  ["guards → acting-traveller", "lib/guards.ts", `import { getActingTraveller } from "@/lib/mcp/acting-traveller";\n${GUARD}`, false],
  ["guards → runAsTraveller", "lib/guards.ts", `import { runAsTraveller } from "@/lib/mcp/acting-traveller";\n${GUARD}`, true],
  ["an allowlisted acting-traveller importer is still a lib file", "lib/guards.ts", `import { x } from "@/components/ui/button";\n${GUARD}`, true],
  ["guards → dynamic runAsTraveller", "lib/guards.ts", `export const r = async () => (await import("@/lib/mcp/acting-traveller")).runAsTraveller;\n${GUARD}`, true],
  ["run-tool → dynamic runAsTraveller", "lib/mcp/run-tool.ts", 'export const r = async () => (await import("@/lib/mcp/acting-traveller")).runAsTraveller;', true],
  ["export * from acting-traveller, even in the MCP route", "app/api/mcp/route.ts", 'export * from "@/lib/mcp/acting-traveller";', true],
  ["MCP route → runAsTraveller", "app/api/mcp/route.ts", 'import { runAsTraveller } from "@/lib/mcp/acting-traveller";', false],
  ["an action → acting-traveller", "server/actions/probe.ts", 'import { getActingTraveller } from "@/lib/mcp/acting-traveller";', true],
  ["relative → acting-traveller", "lib/mcp/reads/probe.ts", 'import { getActingTraveller } from "../acting-traveller";', true],
  ["re-export of acting-traveller", "app/api/mcp/probe.ts", 'export { runAsTraveller } from "@/lib/mcp/acting-traveller";', true],
  ["dynamic import of acting-traveller", "scripts/probe.mjs", 'await import("../lib/mcp/acting-traveller.ts");', true],
  ["acting-traveller as use server", "lib/mcp/acting-traveller.ts", '"use server";\nexport async function f() {}', true],
  // ADR 0064: Trip links through tripPath
  ["hand-built /trips/${…}", "components/probe.tsx", "export const u = (id: string) => `/trips/${id}/plan`;", true],
  ['"/trips/" + id', "server/actions/probe.ts", 'export const u = (id: string) => "/trips/" + id;', true],
  ['base + "/trips/" + id', "components/probe.tsx", 'export const u = (base: string, id: string) => base + "/trips/" + id;', true],
  ['base + "/api/trips/" + id is an id route', "components/probe.tsx", 'export const u = (base: string, id: string) => base + "/api/trips/" + id;', false],
  ["/api/trips/${…} is an id route", "components/probe.tsx", "export const u = (id: string) => `/api/trips/${id}/cover`;", false],
  ["revalidatePath takes the id path", "server/actions/probe.ts", 'import { revalidatePath } from "next/cache";\nexport const r = (id: string) => revalidatePath(`/trips/${id}/plan`);', false],
  ["lib/trip-path.ts builds them", "lib/trip-path.ts", "export const u = (id: string) => `/trips/${id}`;", false],
  // next/image loader only from a "use client" module
  ["loader= in a Server Component", "components/probe.tsx", 'import Image from "next/image";\nconst l = () => "";\nexport const C = () => <Image src="a" alt="" loader={l} />;', true],
  ["loader= in a Client Component", "components/probe.tsx", '"use client";\nimport Image from "next/image";\nconst l = () => "";\nexport const C = () => <Image src="a" alt="" loader={l} />;', false],
  // ADR 0072: non-readPlan readers import the Surprise helpers
  ["a visibility reader without the import", "lib/day-reads.ts", "export const x = 1;", true],
  ["a visibility reader with it", "lib/day-reads.ts", VIS, false],
  ["a visibility reader is still a lib file", "lib/day-reads.ts", `${VIS}\nimport type { A } from "@/components/x";`, true],
  ["an app visibility reader without the import", "app/(app)/trips/[tripId]/layout.tsx", "export const x = 1;", true],
  ["an attachment-bytes reader without the guard", "app/api/attachments/[id]/route.ts", "export const x = 1;", true],
  ["real-plan without requireRowAccess", "lib/mcp/real-plan.ts", 'import { requireUser } from "@/lib/guards";\nexport const x = requireUser;', true],
  // spec 3.P: one spelling of a UTC calendar date
  ["toISOString().slice in lib", "lib/probe.ts", "export const d = (x: Date) => x.toISOString().slice(0, 10);", true],
  ["toISOString().slice in a narrow zone", "lib/guards.ts", `export const d = (x: Date) => x.toISOString().slice(0, 10);\n${GUARD}`, true],
  // spec 2026-10-17 R9: the unguarded plan and projection reads, only from the Review job's input
  ["lib → loadTripPlanView", "lib/probe.ts", 'import { loadTripPlanView } from "@/lib/mcp/reads/trip-plan";', true],
  ["MCP tool → loadTripPlanView, relative", "lib/mcp/tools/probe.ts", 'import { loadTripPlanView } from "../reads/trip-plan";', true],
  ["action → loadTripProjection", "server/actions/probe.ts", 'import { loadTripProjection } from "@/lib/trip-projection-reads";', true],
  ["page → loadTripProjection", "app/probe/page.tsx", 'import { loadTripProjection } from "@/lib/trip-projection-reads";', true],
  ["lib → the guarded wrappers", "lib/probe.ts", 'import { loadTripPlanForMcp } from "@/lib/mcp/reads/trip-plan";\nimport { getTripProjection } from "@/lib/trip-projection-reads";', false],
  ["review input → the unguarded reads", "lib/review/input.ts", 'import { loadTripPlanView } from "@/lib/mcp/reads/trip-plan";\nimport { loadTripProjection } from "@/lib/trip-projection-reads";', false],
  ["a test → the unguarded reads", "lib/review/probe.test.ts", 'import { loadTripPlanView } from "@/lib/mcp/reads/trip-plan";', false],
  // Tests sit outside every boundary
  ["a test reaches across layers", "lib/probe.test.ts", 'import { db } from "@/lib/db";\nimport { runAsTraveller } from "@/lib/mcp/acting-traveller";\nimport { createStop } from "@/server/actions/stops";', false],
];

const jsx = (cls: string) => `export const a = <div className=${cls} />;`;

// [what, file, code, reported?]
const DESIGN_CASES: [string, string, string, boolean][] = [
  ["an arbitrary text size", "components/probe.tsx", jsx('"text-[13px]"'), true],
  ["an arbitrary text size in app", "app/probe.tsx", jsx('"text-[13px]"'), true],
  ["rounded-2xl in a ternary", "components/probe.tsx", 'export const c = (open: boolean) => cn(open ? "rounded-2xl" : "");', true],
  ["an arbitrary shadow in a template literal", "components/probe.tsx", "export const a = <div className={`p-2 ${x} shadow-[1px_1px_0_red]`} />;", true],
  ["an arbitrary radius", "components/probe.tsx", jsx('"rounded-[7px]"'), true],
  ["an arbitrary z-index", "components/probe.tsx", jsx('"z-[60]"'), true],
  ["font-medium", "components/probe.tsx", jsx('"font-medium"'), true],
  ["font-light after a variant", "components/probe.tsx", jsx('"md:font-light"'), true],
  ["text-sm", "components/probe.tsx", jsx('"text-sm"'), true],
  ["text-3xl", "app/probe.tsx", jsx('"text-3xl"'), true],
  ["rounded-3xl", "components/probe.tsx", jsx('"rounded-3xl"'), true],
  ["a type token", "components/probe.tsx", jsx('"text-caption"'), false],
  ["rounded-full", "components/probe.tsx", jsx('"rounded-full"'), false],
  ["the focus-overlay idiom rounded-[inherit]", "components/probe.tsx", jsx('"rounded-[inherit]"'), false],
  ["arbitrary spacing", "components/probe.tsx", jsx('"pb-[env(safe-area-inset-bottom)]"'), false],
  ["font-semibold", "components/probe.tsx", jsx('"font-semibold"'), false],
  ["an exempt file", "app/landing/sample-cards.tsx", jsx('"text-[13px] rounded-2xl shadow-[1px_1px_0_red] font-medium"'), false],
  ["an exempt folder", "components/weather/probe.tsx", jsx('"text-[13px]"'), false],
  ["a test", "components/probe.test.tsx", jsx('"text-[13px]"'), false],
  ["app/global-error.tsx", "app/global-error.tsx", jsx('"text-sm"'), false],
  ["a ts file", "components/probe.ts", 'export const a = "text-[13px]";', true],
  ["a ts file in app", "app/probe.ts", 'export const a = "rounded-2xl";', true],
  ["the MCP route is still a design file", "app/api/mcp/route.ts", 'export const a = "text-[13px]";', true],
  ["a fractional text size", "components/probe.tsx", jsx('"text-[.8rem]"'), true],
  ["a text size by length:", "components/probe.tsx", jsx('"text-[length:var(--x)]"'), true],
  ["a text size by calc", "components/probe.tsx", jsx('"text-[calc(1rem+2px)]"'), true],
  ["a text size by clamp", "components/probe.tsx", jsx('"text-[clamp(1rem,2vw,2rem)]"'), true],
  ["a text colour by var is fine", "components/probe.tsx", jsx('"text-[var(--ink)]"'), false],
  ["an arbitrary side radius", "components/probe.tsx", jsx('"rounded-t-[10px]"'), true],
  ["an arbitrary side radius after a variant", "components/probe.tsx", jsx('"md:rounded-bl-[3px]"'), true],
  ["a bare rounded", "components/probe.tsx", jsx('"flex rounded border-2"'), true],
  ["a bare rounded after a variant", "components/probe.tsx", jsx('"md:rounded"'), true],
  ["a bare side rounded", "components/probe.tsx", jsx('"rounded-t"'), true],
  ["rounded-sm is a token", "components/probe.tsx", jsx('"rounded-sm rounded-t-lg"'), false],
  ["rounded-xs", "components/probe.tsx", jsx('"rounded-xs"'), true],
  ["rounded-4xl", "components/probe.tsx", jsx('"rounded-4xl"'), true],
  ["a side rounded-2xl", "components/probe.tsx", jsx('"rounded-t-2xl"'), true],
  ["shadow-md", "components/probe.tsx", jsx('"shadow-md"'), true],
  ["shadow-2xl after a variant", "components/probe.tsx", jsx('"hover:shadow-2xl"'), true],
  ["a bare shadow", "components/probe.tsx", jsx('"border-2 shadow"'), true],
  ["a hard shadow step", "components/probe.tsx", jsx('"shadow-hard-2 shadow-pop shadow-pop-coral shadow-none"'), false],
  ["duration-200", "components/probe.tsx", jsx('"transition duration-200"'), true],
  ["a duration token", "components/probe.tsx", jsx('"duration-base"'), false],
  ["a named constant with the disable comment", "components/probe.tsx", '// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale\nexport const HERO = "text-[88px]";', false],
  ["the design rule on a mustImport file", "app/(app)/trips/[tripId]/files/page.tsx", `${VIS}\n${jsx('"text-sm"')}`, true],
];

const LINK = 'import Link from "next/link";\n';
const bare = `${LINK}export const a = <Link href="/x">x</Link>;`;
const off = `${LINK}export const a = <Link href="/x" prefetch={false}>x</Link>;`;

// [what, file, code, reported?]
const PREFETCH_CASES: [string, string, string, boolean][] = [
  ["a bare Link in a trip component", "components/trip/probe.tsx", bare, true],
  ["a Link with prefetch={false}", "components/trip/probe.tsx", off, false],
  ["a bare Link in the shell", "components/shell/probe.tsx", bare, true],
  ["a bare Link in an app page", "app/(app)/trips/[tripId]/probe/page.tsx", bare, true],
  ["a bare as={Link}", "components/trip/probe.tsx", `${LINK}export const a = <Row as={Link} href="/x" />;`, true],
  ["as={Link} with prefetch={false}", "components/trip/probe.tsx", `${LINK}export const a = <Row as={Link} href="/x" prefetch={false} />;`, false],
  ["a Link that is not next/link", "components/trip/probe.tsx", 'import { Link } from "lucide-react";\nexport const a = <Link />;', false],
  ["a bare Link on a mustImport file", "app/(app)/trips/[tripId]/layout.tsx", `${VIS}\n${bare}`, true],
  ["a design rule still fires in the narrow zone", "components/trip/probe.tsx", jsx('"text-sm"'), true],
  ["an import boundary still fires in the narrow zone", "components/trip/probe.tsx", 'import { db } from "@/lib/db";', true],
  ["a share page", "app/share/[token]/probe.tsx", bare, false],
  ["an (app) error file", "app/(app)/trips/[tripId]/plan/error.tsx", bare, false],
  ["an (app) not-found file", "app/(app)/not-found.tsx", bare, false],
  ["a component outside the scope", "components/legal/probe.tsx", bare, false],
  ["a bare prefetch is a full prefetch", "components/trip/probe.tsx", `${LINK}export const a = <Link href="/x" prefetch>x</Link>;`, true],
  ["prefetch={true}", "components/trip/probe.tsx", `${LINK}export const a = <Link href="/x" prefetch={true}>x</Link>;`, true],
  ['prefetch="auto" on a plain Link', "components/trip/probe.tsx", `${LINK}export const a = <Link href="/x" prefetch="auto">x</Link>;`, true],
  ["prefetch={null}", "components/trip/probe.tsx", `${LINK}export const a = <Link href="/x" prefetch={null}>x</Link>;`, true],
  ["as={Link} with prefetch={true}", "components/trip/probe.tsx", `${LINK}export const a = <Row as={Link} href="/x" prefetch={true} />;`, true],
  ['<AppLink prefetch="auto"> in a trip component', "components/trip/probe.tsx", 'export const a = <AppLink href="/x" prefetch="auto">x</AppLink>;', true],
  ['<TabBar prefetch="auto"> elsewhere', "components/shell/probe.tsx", 'export const a = <TabBar items={[]} prefetch="auto" />;', true],
  ["<AppLink> with no prefetch", "components/trip/probe.tsx", 'export const a = <AppLink href="/x">x</AppLink>;', false],
  ["<AppLink prefetch={false}>", "components/trip/probe.tsx", 'export const a = <AppLink href="/x" prefetch={false}>x</AppLink>;', false],
  ['the trip tab bar passes "auto"', "components/trip/mobile-tab-bar.tsx", 'export const a = <TabBar items={[]} prefetch="auto" />;', false],
  ["the tab bar forwards its prop", "components/ui/tab-bar.tsx", "export const a = (prefetch: boolean) => <AppLink href=\"/x\" prefetch={prefetch}>x</AppLink>;", false],
  ["the trip tab bar still keeps a plain Link off", "components/trip/mobile-tab-bar.tsx", bare, true],
  ["the trip tab bar keeps its design rules", "components/trip/mobile-tab-bar.tsx", jsx('"text-sm"'), true],
  ["the tab bar keeps its import boundaries", "components/ui/tab-bar.tsx", 'import { db } from "@/lib/db";', true],
  ["AppLink forwards its computed value", "components/navigation/app-link.tsx", `${LINK}export const a = (prefetch: boolean) => <Link href="/x" prefetch={prefetch}>x</Link>;`, false],
  ["AppLink keeps its design rules", "components/navigation/app-link.tsx", jsx('"text-sm"'), true],
  ["a bare Link in What's new", "components/whats-new/probe.tsx", bare, true],
  ["a bare Link in account", "components/account/probe.tsx", bare, true],
  ["prefetch={false} in account", "components/account/probe.tsx", off, false],
  ["a design rule still fires in a newly covered folder", "components/whats-new/probe.tsx", jsx('"text-sm"'), true],
  ["an import boundary still fires in a newly covered folder", "components/account/probe.tsx", 'import { db } from "@/lib/db";', true],
  ["a design-exempt folder stays exempt", "components/weather/probe.tsx", `${LINK}export const a = <Link href="/x" prefetch={false} className="text-[13px]">x</Link>;`, false],
  ["the legal pages keep their design rules", "components/legal/probe.tsx", jsx('"text-sm"'), true],
  ["an aliased next/link default import", "components/trip/probe.tsx", 'import NextLink from "next/link";\nexport const a = <NextLink href="/x">x</NextLink>;', true],
  ["next/link as a namespace", "components/trip/probe.tsx", 'import * as L from "next/link";\nexport const a = <L.default href="/x">x</L.default>;', true],
  ["next/link default by name", "components/trip/probe.tsx", 'import { default as NL } from "next/link";\nexport const a = <NL href="/x">x</NL>;', true],
  ["an aliased import outside the scope", "components/legal/probe.tsx", 'import NextLink from "next/link";\nexport const a = <NextLink href="/x">x</NextLink>;', false],
];

describe("prefetch only where asked (eslint.config.mjs, perf batch 3)", { timeout: 30_000 }, () => {
  it.each(PREFETCH_CASES)("%s", async (_what, file, code, expected) => {
    expect(await reports(file, code)).toBe(expected);
  });
});

describe("design scales (eslint.config.mjs, design-foundations batch B)", { timeout: 30_000 }, () => {
  it.each(DESIGN_CASES)("%s", async (_what, file, code, expected) => {
    expect(await reports(file, code)).toBe(expected);
  });

  it("keeps the import boundaries on a file the design rule also covers", async () => {
    expect(await reports("components/probe.tsx", 'import { db } from "@/lib/db";')).toBe(true);
    expect(await reports("app/probe.tsx", 'import { TRANSPORT_MODES } from "@/lib/enums";')).toBe(true);
  });
});

describe("import boundaries (eslint.config.mjs, card 3.N)", { timeout: 30_000 }, () => {
  it.each(CASES)("%s", async (_what, file, code, expected) => {
    expect(await reports(file, code)).toBe(expected);
  });

  // SINGLE_FILE_BOUNDARY_PATHS (derived in eslint.config.mjs from the zone
  // definitions, lib/mcp/real-plan.ts included) covers every ZONES/mustImport
  // block whose `files` names one exact file rather than a glob — a rename
  // or move would silently stop that block matching anything.
  it.each([...SURPRISE_VISIBILITY_READERS, ...SURPRISE_GUARD_READERS, ...SINGLE_FILE_BOUNDARY_PATHS])(
    "%s exists (a lint files glob that matches nothing is silent)",
    (file) => {
      expect(existsSync(file)).toBe(true);
    },
  );
});
