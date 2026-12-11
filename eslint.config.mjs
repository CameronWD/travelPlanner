import { createRequire } from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ── Import boundaries (spec 2026-10-14 card 3.N, Q8, Q14) ──────────────────
// ESLint never merges a rule's options across blocks: for each file the LAST
// matching block's `no-restricted-imports` / `no-restricted-syntax` wins
// outright. So every block below lists ALL the restrictions for its files,
// built from the shared pieces, and blocks run broad → narrow. Pinned by
// eslint.config.test.ts, which lints probe snippets through this file.

const DESIGN_EXEMPT = createRequire(import.meta.url)("./scripts/design-exempt.json");

const TESTS = ["**/*.test.ts", "**/*.test.tsx"];

/** `@/<dir>` or any `../`-relative path into the top-level `<dir>`. */
const into = (dir) => `^(?:@/|(?:\\.\\./)+)${dir}(?:/|$)`;
const ACTING = "(?:^|/)acting-traveller(?:\\.[cm]?[jt]s)?$";

const I = {
  server: { regex: into("server"), message: "lib may not import server (Q8): move the pure read to lib/*-reads.ts and let the action call it." },
  serverButActions: { regex: "^(?:@/|(?:\\.\\./)+)server(?:/(?!actions/[^/]+$)|$)", message: "lib/mcp/tools and lib/booking-import/confirm.ts adapt server/actions/* and import nothing else under server (Q14)." },
  components: { regex: into("components"), message: "lib may not import components (Q8): the view type lives in lib and the component imports it." },
  app: { regex: into("app"), message: "lib and components may not import app (Q8)." },
  libDb: { regex: "^(?:@/|(?:\\.\\./)+)lib/db$", message: "components may not import lib/db (Q8): read through a lib/*-reads.ts module." },
  tzPoint: { regex: "^(?:@/|(?:\\.\\./)+)lib/tz-point$", message: "lib/tz-point carries the zone lookup table: client code loads it with import() when a place is picked, never statically (spec 2026-10-16 F3)." },
  enums: { regex: "^(?:@/lib/|\\./)enums$", message: "lib/enums builds zod schemas at load: import the plain values from @/lib/enum-values (spec 2026-10-06 §R)." },
  motion: { group: ["motion/react"], importNames: ["motion"], message: "Render m.* inside LazyMotion, never the full motion bundle (spec 2026-10-06 §Q)." },
  acting: { regex: ACTING, message: "Only lib/guards.ts, lib/activity-record.ts, lib/mcp/run-tool.ts and app/api/mcp/route.ts may import lib/mcp/acting-traveller." },
  runAs: { regex: ACTING, importNames: ["runAsTraveller"], message: "runAsTraveller is reachable only from app/api/mcp/route.ts." },
  zod: { group: ["zod", "zod/*"], message: "lib/enum-values.ts stays zod-free (spec 2026-10-06 §R)." },
  // The unguarded reads behind loadTripPlanForMcp and getTripProjection: no access check, so only the Review job's input may call them (spec 2026-10-17 R9).
  planView: { regex: "(?:^|/)trip-plan$", importNames: ["loadTripPlanView"], message: "loadTripPlanView makes no access check: call loadTripPlanForMcp. Only lib/review/input.ts may import it." },
  projection: { regex: "(?:^|/)trip-projection-reads$", importNames: ["loadTripProjection"], message: "loadTripProjection makes no access check: call getTripProjection. Only lib/review/input.ts may import it." },
};

const TRIP_LINK = "Build internal Trip links with tripPath() from lib/trip-path.ts (ADR 0064).";
const ACTING_DYNAMIC = "lib/mcp/acting-traveller is reachable only from its four allowlisted importers.";
const classMatch = (re, message) => [
  { selector: `Literal[value=/${re}/]`, message },
  { selector: `TemplateElement[value.raw=/${re}/]`, message },
];
const SCALE_NOTE = "Hero sizes (48px and up) and micro sizes (under 10px) live in a named constant with `// eslint-disable-next-line no-restricted-syntax -- <hero|micro> size outside the scale`.";

const PREFETCH = "Write prefetch={false} on a next/link, or use AppLink (off by default): only the trip tab bar prefetches (perf batch 3).";
const PREFETCH_PROP = "Leave prefetch off here: only the trip tab bar's four tabs prefetch (perf batch 3).";
const NEXT_LINK = "Program:has(ImportDeclaration[source.value='next/link'] > ImportDefaultSpecifier[local.name='Link'])";
const PREFETCH_OFF = ":has(> JSXAttribute[name.name='prefetch'][value.expression.raw='false'])";

const S = {
  actingDynamic: [
    { selector: `ImportExpression[source.value=/${ACTING.replaceAll("/", "\\/")}/]`, message: ACTING_DYNAMIC },
    { selector: `CallExpression[callee.name='require'][arguments.0.value=/${ACTING.replaceAll("/", "\\/")}/]`, message: ACTING_DYNAMIC },
  ],
  tripLinks: [
    // `/trips/${…}` — but not `/api/trips/${…}` (ids) or inside revalidatePath(…) (takes the id path).
    { selector: "TemplateElement[tail=false][value.raw=/(?<!\\/api)\\/trips\\/$/]:not(CallExpression[callee.name='revalidatePath'] TemplateElement)", message: TRIP_LINK },
    { selector: "BinaryExpression[operator='+'] > Literal.left[value='/trips/']", message: TRIP_LINK },
    // `base + "/trips/" + id`: the literal is the right operand of the inner `+`.
    { selector: "BinaryExpression[operator='+'] > Literal.right[value='/trips/']", message: TRIP_LINK },
    { selector: "BinaryExpression[operator='+'] > TemplateLiteral.left[expressions.length=0][quasis.0.value.raw='/trips/']", message: TRIP_LINK },
  ],
  imageLoader: [
    { selector: "Program:not([body.0.directive='use client']):has(ImportDeclaration[source.value='next/image']) JSXAttribute[name.name='loader']", message: "A next/image loader function can only be handed over from a \"use client\" module (React error #441, 2026-09-28)." },
  ],
  mustImportVisibility: [
    { selector: "Program:not(:has(ImportDeclaration[source.value='@/lib/surprise-visibility']))", message: "This Item/Accommodation reader does not go through readPlan, so it must import lib/surprise-visibility (ADR 0072)." },
  ],
  mustImportGuard: [
    { selector: "Program:not(:has(ImportDeclaration[source.value='@/lib/surprise-guard']))", message: "An Attachment-bytes reader must import lib/surprise-guard (ADR 0072)." },
  ],
  mustUseRowAccess: [
    { selector: "Program:not(:has(ImportDeclaration[source.value='@/lib/guards'] > ImportSpecifier[imported.name='requireRowAccess']))", message: "lib/mcp/real-plan.ts delegates its Surprise check to requireRowAccess from lib/guards (ADR 0072)." },
  ],
  // Any mention of runAsTraveller (a dynamic import's property included) outside its module and the MCP route.
  runAsName: [
    { selector: "Identifier[name='runAsTraveller']", message: "runAsTraveller is reachable only from app/api/mcp/route.ts." },
  ],
  // `export * from` the module would re-publish runAsTraveller, from any file (the route included).
  exportAllActing: [
    { selector: `ExportAllDeclaration[source.value=/${ACTING.replaceAll("/", "\\/")}/]`, message: "Never `export *` from lib/mcp/acting-traveller: it would re-export runAsTraveller." },
  ],
  noUseServer: [
    { selector: "ExpressionStatement[directive='use server']", message: "lib/mcp/acting-traveller.ts must never be \"use server\": runAsTraveller would become a callable action." },
  ],
  // The aligned design scales (design-foundations batch B). The global coarse-pointer rule in app/globals.css handles iOS input zoom, so there is no input override.
  design: [
    ...classMatch("text-\\[(?:\\d|\\.\\d|length:|calc|clamp)", `Use a type token: text-caption, text-meta, text-body, text-title, text-section, text-page or text-display. ${SCALE_NOTE}`),
    ...classMatch("rounded(?:-[trblse]{1,2})?-\\[(?!inherit\\])", "Use a radius token: rounded-sm, rounded-md, rounded-lg, rounded-xl or rounded-full."),
    ...classMatch("(?<![\\w-])rounded(?:-[trblse]{1,2})?(?![\\w-])", "A bare rounded is Tailwind's 4px default: use rounded-sm, rounded-md, rounded-lg, rounded-xl or rounded-full."),
    ...classMatch("shadow-\\[", "Use shadow-hard-1 to shadow-hard-4, shadow-pressed, or shadow-pop with a hue (shadow-pop-coral, -sun, -teal, -ink, -current)."),
    ...classMatch("\\bshadow-(?:sm|md|lg|xl|2xl)\\b", "Use shadow-hard-1 to shadow-hard-4, shadow-pressed, or shadow-pop with a hue (shadow-pop-coral, -sun, -teal, -ink, -current)."),
    ...classMatch("(?<![\\w-])shadow(?![\\w-])", "A bare shadow is Tailwind's soft default: use shadow-hard-1 to shadow-hard-4, shadow-pressed, or shadow-pop with a hue."),
    ...classMatch("z-\\[\\d", "Use z-sticky, z-overlay, z-progress or z-map-overlay."),
    ...classMatch("\\bfont-(medium|light|thin|black)\\b", "Use font-semibold, font-bold or font-extrabold (font-normal only as a reset)."),
    ...classMatch("\\btext-(xs|sm|base|lg|xl|[234]xl)\\b", "Use a type token: text-caption, text-meta, text-body, text-title, text-section, text-page or text-display."),
    ...classMatch("\\brounded(?:-[trblse]{1,2})?-(?:xs|2xl|3xl|4xl)\\b", "Use rounded-xl (the largest radius token); rounded-xs is below the smallest step."),
    ...classMatch("\\bduration-\\d", "Use a duration token: duration-fast, duration-base, duration-slow or duration-exit."),
  ],
  // Each prefetch is a server function invocation: only the trip tab bar asks for one (perf batch 3).
  prefetchLink: [
    { selector: `${NEXT_LINK} JSXOpeningElement[name.name='Link']:not(${PREFETCH_OFF})`, message: PREFETCH },
    { selector: `${NEXT_LINK} JSXOpeningElement:has(> JSXAttribute[name.name='as'][value.expression.name='Link']):not(${PREFETCH_OFF})`, message: PREFETCH },
  ],
  // esquery cannot match "the local name of the default import", so the name itself is pinned.
  prefetchImport: [
    { selector: "ImportDeclaration[source.value='next/link'] > ImportDefaultSpecifier[local.name!='Link']", message: "Import next/link as Link (the prefetch rule matches that name)." },
    { selector: "ImportDeclaration[source.value='next/link'] > ImportNamespaceSpecifier", message: "Import next/link as Link (the prefetch rule matches that name)." },
    { selector: "ImportDeclaration[source.value='next/link'] > ImportSpecifier[imported.name='default']", message: "Import next/link as Link (the prefetch rule matches that name)." },
  ],
  prefetchProp: [
    { selector: "JSXOpeningElement[name.name=/^(AppLink|TabBar)$/] > JSXAttribute[name.name='prefetch']:not([value.expression.raw='false'])", message: PREFETCH_PROP },
  ],
  // A UTC calendar date is formatISODate (lib/dates.ts) — one spelling (spec 3.P).
  isoDay: [
    {
      selector:
        "CallExpression[callee.property.name=/^(slice|substring|substr|split)$/][callee.object.type='CallExpression'][callee.object.callee.property.name='toISOString']",
      message: "Use formatISODate from @/lib/dates for a YYYY-MM-DD UTC calendar date.",
    },
  ],
};

/** Readers of Item/Accommodation rows that do not go through readPlan (ADR 0072, amended 2026-10-15). */
// lib/nav-counts.ts is not listed: it reads through lib/flags-loader.ts's loadFlagRows (listed), which applies it. lib/day-view-loader.ts reads through lib/day-reads.ts's readDayRows (listed), and its own Cost read takes the fragment from readDayRows's context. lib/travelling-home-loader.ts also reads through readDayRows, but its own Cost read is whole by design (money stays in spend so far) and takes no fragment.
export const SURPRISE_VISIBILITY_READERS = [
  "lib/day-reads.ts",
  "lib/money/budget-loader.ts",
  "lib/money/due-count.ts",
  "lib/desktop-home-loader.ts",
  "lib/past-home-loader.ts",
  "lib/flags-loader.ts",
  // Reads every plan's Items to fetch the hops each Traveller's masked day needs (the Items' points never leave it).
  "lib/travel-times/refresh.ts",
  "lib/digest-dispatch.ts",
  "lib/activity-reads.ts",
  "lib/reminder-reads.ts",
  "lib/mcp/reads/trip-plan.ts",
  "lib/mcp/reads/costs.ts",
  "lib/mcp/reads/attachments.ts",
  "lib/mcp/reads/notes.ts",
  "lib/mcp/reads/entities.ts",
  "lib/mcp/reads/lists.ts",
  "lib/mcp/tools/reads.ts",
  "server/actions/search.ts",
  "server/actions/ai.ts",
  "server/actions/forks.ts",
  "app/(app)/trips/[tripId]/files/page.tsx",
  "app/(app)/trips/[tripId]/layout.tsx",
  "app/(app)/trips/[tripId]/activity/page.tsx",
];
/** Readers of an Attachment's bytes (ADR 0072). */
export const SURPRISE_GUARD_READERS = ["app/api/attachments/[id]/route.ts", "lib/mcp/reads/attachment-content.ts", "lib/guards.ts"];

const LIB_I = [I.acting, I.enums, I.motion, I.server, I.components, I.app];
const MCP_I = [I.acting, I.motion, I.server, I.components, I.app];
const ADAPTER_I = [I.acting, I.motion, I.serverButActions, I.components, I.app];
const LIB_S = [...S.actingDynamic, ...S.tripLinks];
const UI_S = [...S.actingDynamic, ...S.tripLinks, ...S.imageLoader];
const APP_I = [I.acting, I.enums, I.motion, I.tzPoint];
const COMPONENTS_I = [I.acting, I.enums, I.motion, I.libDb, I.app, I.tzPoint];
// The signed-in app, where every next/link says prefetch={false}. Error and not-found files and the legal pages are out of scope (perf batch 3).
const PREFETCH_EXEMPT = ["**/error.tsx", "**/not-found.tsx"];
const prefetchExempt = (f) => /(?:^|\/)(?:error|not-found)\.tsx$/.test(f);
const PREFETCH_S = [...S.prefetchLink, ...S.prefetchImport, ...S.prefetchProp];
const runAs = (imports) => imports.map((p) => (p === I.acting ? I.runAs : p));

/**
 * Broad → narrow. `match` mirrors `files` so a single-file block below can
 * start from its folder's zone instead of silently replacing it.
 */
const ZONE_DEFS = [
  { name: "everywhere", files: ["**/*.{js,mjs,cjs,ts,tsx}"], match: () => true, imports: [I.acting], syntax: S.actingDynamic },
  { name: "server", files: ["server/**"], match: (f) => f.startsWith("server/"), imports: [I.acting], syntax: LIB_S },
  { name: "app", files: ["app/**"], match: (f) => f.startsWith("app/"), imports: APP_I, syntax: UI_S },
  { name: "components", files: ["components/**"], match: (f) => f.startsWith("components/"), imports: COMPONENTS_I, syntax: UI_S },
  { name: "app-prefetch", files: ["app/(app)/**"], ignores: PREFETCH_EXEMPT, match: (f) => f.startsWith("app/(app)/") && !prefetchExempt(f), imports: APP_I, syntax: [...UI_S, ...PREFETCH_S] },
  { name: "components-prefetch", files: ["components/**"], ignores: ["components/legal/**"], match: (f) => f.startsWith("components/") && !f.startsWith("components/legal/"), imports: COMPONENTS_I, syntax: [...UI_S, ...PREFETCH_S] },
  { name: "lib", files: ["lib/**"], match: (f) => f.startsWith("lib/"), imports: LIB_I, syntax: LIB_S },
  // lib/mcp is reached only from app/api/mcp/route.ts (runtime nodejs), so @/lib/enums is fine there.
  { name: "lib-mcp", files: ["lib/mcp/**"], match: (f) => f.startsWith("lib/mcp/"), imports: MCP_I, syntax: LIB_S },
  // Q14: the adapters over the actions.
  { name: "lib-mcp-tools", files: ["lib/mcp/tools/**"], match: (f) => f.startsWith("lib/mcp/tools/"), imports: ADAPTER_I, syntax: LIB_S },
  { name: "booking-confirm", files: ["lib/booking-import/confirm.ts"], match: (f) => f === "lib/booking-import/confirm.ts", imports: [...ADAPTER_I, I.enums], syntax: LIB_S },
  { name: "validations", files: ["lib/validations/**", "lib/enums.ts"], match: (f) => f.startsWith("lib/validations/") || f === "lib/enums.ts", imports: MCP_I, syntax: LIB_S },
  { name: "enum-values", files: ["lib/enum-values.ts"], match: (f) => f === "lib/enum-values.ts", imports: [...LIB_I, I.zod], syntax: LIB_S },
  { name: "trip-path", files: ["lib/trip-path.ts", "lib/revalidate.ts"], match: (f) => f === "lib/trip-path.ts" || f === "lib/revalidate.ts", imports: LIB_I, syntax: S.actingDynamic },
  // The acting-traveller allowlist: may import the module and its dynamic forms, never runAsTraveller.
  { name: "acting-lib", files: ["lib/guards.ts", "lib/activity-record.ts"], match: (f) => f === "lib/guards.ts" || f === "lib/activity-record.ts", imports: runAs(LIB_I), syntax: S.tripLinks },
  { name: "acting-run-tool", files: ["lib/mcp/run-tool.ts"], match: (f) => f === "lib/mcp/run-tool.ts", imports: runAs(MCP_I), syntax: S.tripLinks },
  { name: "acting-module", files: ["lib/mcp/acting-traveller.ts"], match: (f) => f === "lib/mcp/acting-traveller.ts", imports: MCP_I.filter((p) => p !== I.acting), syntax: [...S.tripLinks, ...S.noUseServer] },
  { name: "mcp-route", files: ["app/api/mcp/route.ts"], match: (f) => f === "app/api/mcp/route.ts", imports: [I.enums, I.motion], syntax: [...S.tripLinks, ...S.imageLoader, ...S.design] },
  // The Review job reads with no session (spec 2026-10-17 R9): the one importer of the unguarded reads.
  { name: "review-input", files: ["lib/review/input.ts"], match: (f) => f === "lib/review/input.ts", imports: LIB_I, syntax: LIB_S },
];

/**
 * Every zone also bans `export * from` the module, and every zone but the module and the route bans the name runAsTraveller.
 * Every zone but review-input bans the unguarded plan and projection reads.
 */
const RUN_AS_OWNERS = new Set(["acting-module", "mcp-route"]);
const UNGUARDED_READERS = new Set(["review-input"]);
const ZONES = ZONE_DEFS.map((z) => ({
  ...z,
  imports: [...z.imports, ...(UNGUARDED_READERS.has(z.name) ? [] : [I.planView, I.projection])],
  syntax: [...z.syntax, ...S.exportAllActing, ...(RUN_AS_OWNERS.has(z.name) ? [] : S.runAsName)],
}));

const zoneOf = (file) => ZONES.findLast((z) => z.match(file));
const glob = (file) => file.replace(/[[\]]/g, "\\$&");
const rules = (imports, syntax) => ({
  "no-restricted-imports": imports.length ? ["error", { patterns: imports }] : "off",
  "no-restricted-syntax": ["error", ...syntax, ...S.isoDay],
});
/** One file that must import something: its folder's zone, plus the extra check. */
const mustImport = (name, file, extra) => {
  const z = zoneOf(file);
  const design = DESIGN_FILE.test(file) ? S.design : [];
  return { name: `boundaries/${name}:${file}`, files: [glob(file)], ignores: TESTS, rules: rules(z.imports, [...z.syntax, ...extra, ...design]) };
};

const DESIGN_FILE = /^(app|components)\/.*\.(ts|tsx)$/;
// app/global-error.tsx renders without globals.css and styles itself inline (ADR 0060).
// app/api/mcp/route.ts has its own zone block, which carries the design rules itself.
const DESIGN_IGNORES = [...TESTS, ...DESIGN_EXEMPT, "app/global-error.tsx", "app/api/mcp/route.ts"];
const designScales = ["app", "components", "app-prefetch", "components-prefetch"].map((name) => {
  const z = ZONES.find((zone) => zone.name === name);
  return { name: `design/scales:${name}`, files: z.files.map((f) => `${f}/*.{ts,tsx}`), ignores: [...DESIGN_IGNORES, ...(z.ignores ?? [])], rules: rules(z.imports, [...z.syntax, ...S.design]) };
});

const REAL_PLAN_FILE = "lib/mcp/real-plan.ts";

// TabBar forwards its own prefetch prop, MobileTabBar is the one caller that passes "auto", and AppLink hands its computed value to next/link.
const PREFETCH_FORWARDERS = [
  { file: "components/ui/tab-bar.tsx", keep: [...S.prefetchLink, ...S.prefetchImport] },
  { file: "components/trip/mobile-tab-bar.tsx", keep: [...S.prefetchLink, ...S.prefetchImport] },
  { file: "components/navigation/app-link.tsx", keep: S.prefetchImport },
];
const prefetchForwarders = PREFETCH_FORWARDERS.map(({ file, keep }) => {
  const z = zoneOf(file);
  const syntax = [...z.syntax.filter((s) => !PREFETCH_S.includes(s)), ...keep, ...S.design];
  return { name: `boundaries/prefetch-forwarder:${file}`, files: [file], rules: rules(z.imports, syntax) };
});

const boundaries = [
  ...ZONES.map((z) => ({ name: `boundaries/${z.name}`, files: z.files, ignores: [...TESTS, ...(z.ignores ?? [])], rules: rules(z.imports, z.syntax) })),
  ...designScales,
  ...prefetchForwarders,
  ...SURPRISE_VISIBILITY_READERS.map((f) => mustImport("surprise-visibility", f, S.mustImportVisibility)),
  ...SURPRISE_GUARD_READERS.map((f) => mustImport("surprise-guard", f, S.mustImportGuard)),
  mustImport("real-plan", REAL_PLAN_FILE, S.mustUseRowAccess),
];

/**
 * Every ZONE_DEFS `files` entry that names one exact file rather than a
 * glob (no `*`), plus `lib/mcp/real-plan.ts`'s own single-file `mustImport`
 * block and the prefetch forwarders above — derived here, not hand-typed again in
 * eslint.config.test.ts, so a path that moves without updating ZONE_DEFS
 * fails the "exists" check there instead of its zone silently matching
 * nothing.
 */
export const SINGLE_FILE_BOUNDARY_PATHS = [
  ...ZONE_DEFS.flatMap((z) => z.files).filter((f) => !f.includes("*")),
  REAL_PLAN_FILE,
  ...PREFETCH_FORWARDERS.map((f) => f.file),
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...boundaries,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Exported design-tool artefacts (mock HTML + its support bundle), not
    // app source — linting them reports on generated third-party output.
    "design_handoff/**",
    // One-off operator scripts kept for reference, unmaintained (scripts/archive/README.md).
    "scripts/archive/**",
  ]),
]);

export default eslintConfig;
