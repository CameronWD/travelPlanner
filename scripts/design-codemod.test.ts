import { describe, expect, it } from "vitest";
import { migrateClasses } from "./design-codemod";

const inClassName = (cls: string) => migrateClasses(`<div className="${cls}" />`);
const mapped = (cls: string) => {
  const { output } = inClassName(cls);
  return output.slice('<div className="'.length, -'" />'.length);
};

describe("migrateClasses: class tokens", () => {
  it.each([
    ["text-[10px]", "text-caption"],
    ["text-[12px]", "text-meta"],
    ["text-[14px]", "text-body"],
    ["text-[16px]", "text-body"],
    ["text-[17px]", "text-title"],
    ["text-[19px]", "text-title"],
    ["text-[20px]", "text-section"],
    ["text-[24px]", "text-section"],
    ["text-[26px]", "text-page"],
    ["text-[30px]", "text-page"],
    ["text-[32px]", "text-display"],
    ["text-[44px]", "text-display"],
    ["text-[47px]", "text-display"],
    ["text-[2.75rem]", "text-display"],
    ["text-[1.75rem]", "text-page"],
    ["text-[13px]/5", "text-meta/5"],
    ["text-[13px]/[1.3]", "text-meta/[1.3]"],
    ["text-xs", "text-meta"],
    ["text-sm", "text-body"],
    ["text-base", "text-body"],
    ["text-lg", "text-title"],
    ["text-xl", "text-section"],
    ["text-2xl", "text-section"],
    ["text-3xl", "text-page"],
    ["text-4xl", "text-display"],
    ["rounded", "rounded-full"],
    ["rounded-[3px]", "rounded-full"],
    ["rounded-[4px]", "rounded-full"],
    ["rounded-[8px]", "rounded-sm"],
    ["rounded-[12px]", "rounded-sm"],
    ["rounded-[14px]", "rounded-md"],
    ["rounded-[16px]", "rounded-md"],
    ["rounded-[18px]", "rounded-lg"],
    ["rounded-[22px]", "rounded-lg"],
    ["rounded-[24px]", "rounded-xl"],
    ["rounded-[28px]", "rounded-xl"],
    ["rounded-2xl", "rounded-xl"],
    ["rounded-3xl", "rounded-xl"],
    ["rounded-t-[28px]", "rounded-t-xl"],
    ["rounded-l-[12px]", "rounded-l-sm"],
    ["rounded-t", "rounded-t-full"],
    ["shadow-hard-5", "shadow-hard-4"],
    ["shadow-soft", "shadow-hard-2"],
    ["shadow-soft-lg", "shadow-hard-2"],
    ["shadow-cta", "shadow-pop shadow-pop-coral"],
    ["shadow-sm", "shadow-hard-1"],
    ["shadow", "shadow-hard-1"],
    ["hover:shadow", "hover:shadow-hard-1"],
    ["shadow-md", "shadow-hard-2"],
    ["shadow-lg", "shadow-hard-3"],
    ["shadow-xl", "shadow-hard-4"],
    ["shadow-2xl", "shadow-hard-4"],
    ["hover:shadow-cta", "hover:shadow-pop hover:shadow-pop-coral"],
    ["font-medium", "font-semibold"],
    ["duration-150", "duration-fast"],
    ["duration-200", "duration-base"],
    ["duration-300", "duration-slow"],
    ["duration-[90ms]", "duration-fast"],
    ["duration-[0.25s]", "duration-base"],
    ["duration-[var(--dur-fast)]", "duration-fast"],
    ["duration-[var(--dur-exit)]", "duration-exit"],
    ["z-[500]", "z-map-overlay"],
    ["z-[60]", "z-progress"],
    ["z-[1]", "z-sticky"],
    ["p-[18px]", "p-gutter"],
    ["-mx-[18px]", "-mx-gutter"],
    ["gap-[13px]", "gap-3"],
    ["p-[6px]", "p-1.5"],
    ["py-[3px]", "py-1"],
    ["p-[5px]", "p-1"],
    ["p-[7px]", "p-2"],
    ["p-[1px]", "p-px"],
    ["py-[22px]", "py-5"],
    ["top-[34px]", "top-8"],
    ["left-[-36px]", "-left-9"],
    ["md:text-[22px]", "md:text-section"],
    ["dark:group-hover:text-sm", "dark:group-hover:text-body"],
    ["!text-[13px]", "!text-meta"],
    ["text-[13px]!", "text-meta!"],
    ["[&>svg]:rounded", "[&>svg]:rounded-full"],
    ["hover:shadow-[5px_5px_0_hsl(var(--coral))]", "hover:shadow-pop hover:shadow-pop-coral"],
    ["shadow-[4px_4px_0_var(--color-coral)]", "shadow-pop shadow-pop-coral"],
    ["shadow-[4px_4px_0_hsl(var(--sun))]", "shadow-pop shadow-pop-sun"],
    ["shadow-[4px_4px_0_currentColor]", "shadow-pop shadow-pop-current"],
    ["shadow-[3px_3px_0_hsl(var(--shadow-ink))]", "shadow-hard-1"],
    ["shadow-[5px_5px_0_hsl(var(--border))]", "shadow-hard-3"],
    ["shadow-[1px_1px_0_hsl(var(--shadow-ink))]", "shadow-hard-1"],
    ["active:shadow-[1px_1px_0_hsl(var(--shadow-ink))]", "active:shadow-pressed"],
    ["shadow-[0_0_0_6px_hsl(var(--coral)/0.35)]", "ring-6 ring-coral/35"],
    ["shadow-[0_0_0_2px_var(--color-teal)]", "ring-2 ring-teal"],
  ])("%s → %s", (from, to) => {
    const { unresolved } = inClassName(from);
    expect(mapped(from)).toBe(to);
    expect(unresolved).toEqual([]);
  });

  it.each([
    "text-[48px]",
    "text-[64px]",
    "text-[3.5rem]",
    "text-[9px]",
    "text-5xl",
    "text-[clamp(1rem,2vw,2rem)]",
    "rounded-[6px]",
    "rounded-[40px]",
    "shadow-[3px_3px_0_hsl(var(--sun))]",
    "active:shadow-[1px_1px_0_hsl(var(--sun))]",
    "shadow-[2px_2px_0_hsl(var(--border))]",
    "shadow-[2px_2px_0_currentColor]",
    "shadow-[0_3px_0_hsl(var(--shadow-ink))]",
    "shadow-[0_1px_2px_rgba(0,0,0,.1)]",
    "shadow-[4px_4px_0_hsl(var(--coral)),0_0_0_2px_hsl(var(--ink))]",
    "shadow-[0_0_0_3px_#ff0000]",
    "duration-700",
    "duration-[600ms]",
    "duration-[var(--x)]",
    "z-[3]",
    "top-[418px]",
    "p-[20px_22px]",
    "pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
    "translate-y-[6.4%]",
  ])("%s is left alone and reported", (token) => {
    const { output, unresolved } = inClassName(token);
    expect(output).toBe(`<div className="${token}" />`);
    expect(unresolved).toEqual([{ line: 1, raw: token }]);
  });

  it.each([
    "rounded-full",
    "rounded-none",
    "text-caption",
    "text-meta",
    "text-display",
    "shadow-hard-2",
    "shadow-pop",
    "shadow-none",
    "shadow-inner",
    "font-semibold",
    "duration-fast",
    "duration-0",
    "z-50",
    "p-4",
    "w-[300px]",
    "rounded-[inherit]",
    "gap-[inherit]",
    "text-[hsl(var(--coral))]",
    "bg-[var(--x)]",
  ])("%s is already fine", (token) => {
    expect(inClassName(token)).toEqual({ output: `<div className="${token}" />`, unresolved: [] });
  });

  it("rewrites every token of a class list and keeps the spacing", () => {
    expect(mapped("flex  rounded text-sm\tp-[18px]")).toBe("flex  rounded-full text-body\tp-gutter");
  });

  it("reports the line of each unresolved token", () => {
    const src = ["const a = 1;", 'const b = <div className="p-4" />;', '<p className="text-[64px] text-sm" />'].join("\n");
    const { output, unresolved } = migrateClasses(src);
    expect(output.split("\n")[2]).toBe('<p className="text-[64px] text-body" />');
    expect(unresolved).toEqual([{ line: 3, raw: "text-[64px]" }]);
  });
});

describe("migrateClasses: template literals", () => {
  it("rewrites the static parts and never the expressions", () => {
    const src = "<div className={`a ${x} text-[13px]`} />";
    expect(migrateClasses(src).output).toBe("<div className={`a ${x} text-meta`} />");
  });

  it("does not touch a token glued to an expression", () => {
    const src = "<div className={`text-${size} rounded-${r}x rounded ${y}rounded text-[13px]${z}`} />";
    const { output, unresolved } = migrateClasses(src);
    expect(output).toBe("<div className={`text-${size} rounded-${r}x rounded-full ${y}rounded text-[13px]${z}`} />");
    expect(unresolved).toEqual([{ line: 1, raw: "rounded" }, { line: 1, raw: "text-[13px]" }]);
  });

  it("rewrites strings nested inside a template expression in a class context", () => {
    const src = '<div className={`p-2 ${on ? "rounded text-sm" : "font-medium"} text-lg`} />';
    expect(migrateClasses(src).output).toBe('<div className={`p-2 ${on ? "rounded-full text-body" : "font-semibold"} text-title`} />');
  });

  it("leaves the expression's own code alone", () => {
    const src = "const c = cn(`rounded ${sizes[\"text-sm\"]}`);";
    expect(migrateClasses(src, "x.ts").output).toBe("const c = cn(`rounded-full ${sizes[\"text-sm\"]}`);");
  });
});

describe("migrateClasses: class contexts", () => {
  it.each([
    ['cn("rounded", on && "text-sm", { "font-medium": bold })', 'cn("rounded-full", on && "text-body", { "font-semibold": bold })'],
    ['clsx(["rounded", cond ? "text-sm" : "text-lg"])', 'clsx(["rounded-full", cond ? "text-body" : "text-title"])'],
    ['cn(x ?? "text-sm", y || "rounded")', 'cn(x ?? "text-body", y || "rounded-full")'],
    ['cn(("rounded" as string))', 'cn(("rounded-full" as string))'],
    ['const ROW_CLASS = "rounded text-sm";', 'const ROW_CLASS = "rounded-full text-body";'],
    ['const classes = { a: "rounded" };', 'const classes = { a: "rounded-full" };'],
    ['const iconClassName = on ? "text-sm" : "text-lg";', 'const iconClassName = on ? "text-body" : "text-title";'],
    ['toast({ className: "rounded" })', 'toast({ className: "rounded-full" })'],
    ['f({ iconClass: "text-sm" })', 'f({ iconClass: "text-body" })'],
    ['const SIZE_CLASS = { sm: "text-sm" } as const;', 'const SIZE_CLASS = { sm: "text-body" } as const;'],
    ['const c = ["rounded", "text-sm"].join(" "); const CLASS = ["rounded"].join(" ");', 'const c = ["rounded", "text-sm"].join(" "); const CLASS = ["rounded-full"].join(" ");'],
  ])("%s", (from, to) => {
    expect(migrateClasses(from, "x.ts").output).toBe(to);
  });

  it("rewrites JSX *ClassName attributes and expression containers", () => {
    const src = '<X className={cn("text-sm")} contentClassName="rounded" class="font-medium" frameClassName={on ? "text-lg" : undefined} />';
    expect(migrateClasses(src).output).toBe(
      '<X className={cn("text-body")} contentClassName="rounded-full" class="font-semibold" frameClassName={on ? "text-title" : undefined} />',
    );
  });

  it("follows cva: base and variants are classes; defaultVariants and compound keys are not", () => {
    const src = [
      'const v = cva("rounded text-sm", {',
      '  variants: { size: { sm: "text-sm", lg: ["rounded", "text-lg"] }, shape: { rounded: "rounded-2xl" } },',
      '  compoundVariants: [{ shape: "rounded", size: "sm", class: "font-medium", className: "rounded" }],',
      '  defaultVariants: { shape: "rounded", size: "sm" },',
      "});",
    ].join("\n");
    const expected = [
      'const v = cva("rounded-full text-body", {',
      '  variants: { size: { sm: "text-body", lg: ["rounded-full", "text-title"] }, shape: { rounded: "rounded-xl" } },',
      '  compoundVariants: [{ shape: "rounded", size: "sm", class: "font-semibold", className: "rounded-full" }],',
      '  defaultVariants: { shape: "rounded", size: "sm" },',
      "});",
    ].join("\n");
    expect(migrateClasses(src, "x.ts").output).toBe(expected);
  });
});

describe("migrateClasses: must not change", () => {
  it.each([
    ["a bracketed token inside a comment", '// text-[13px] is the old size\n/* rounded-[12px] */\nconst a = 1;'],
    ["a JSX comment", '<div>{/* text-[13px] */}</div>'],
    ["a non-class attribute", '<Avatar variant="rounded" size="text-sm" />'],
    ["an object outside cn/cva", 'const opts = { shape: "rounded", size: "text-sm", weight: "font-medium" };'],
    ["a comparison inside cn", 'cn(shape === "rounded" && "p-2", "text-sm" !== x && "p-1")'],
    ["the condition of a ternary", 'cn(mode === "text-sm" ? "p-2" : "p-1")'],
    ["cn object values", 'cn({ "p-2": mode === "rounded" })'],
    ["an import path", 'import x from "./rounded";\nimport "text-sm";\nexport * from "rounded";'],
    ["a non-class call argument", 'track("rounded", "text-sm", "font-medium")'],
    ["bare shadow outside a class context", 'const opts = { effect: "shadow", size: "shadow-lg" };'],
    ["already-scaled tokens", '<div className="rounded-full text-caption shadow-pop shadow-pop-coral" />'],
    ["JSX text", "<p>rounded text-sm font-medium</p>"],
  ])("%s", (_, src) => {
    expect(migrateClasses(src).output).toBe(src);
  });

  it("does rewrite bracketed tokens in any string literal", () => {
    expect(migrateClasses('const s = "text-[13px] z-[500]";', "x.ts").output).toBe('const s = "text-meta z-map-overlay";');
  });

  it("parses .ts files as TypeScript so generic casts survive", () => {
    const src = 'const n = <number>x; const c = cn("rounded");';
    expect(migrateClasses(src, "x.ts").output).toBe('const n = <number>x; const c = cn("rounded-full");');
  });
});
