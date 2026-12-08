import type { Route } from "next";
import * as React from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { OnThisPage } from "@/components/ui/on-this-page";

// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const TITLE_MD = "md:text-[3.5rem]";

/**
 * Server Component. Shared shell for /privacy and /terms (public, unauthenticated — the OAuth
 * consent screen links here). Pages keep their copy; wrap it:
 *   <LegalPage title="Terms" intro="…" other={{ href: "/privacy", label: "Privacy" }}>
 *     <LegalSection title="What this is">…</LegalSection>
 *   </LegalPage>
 * Reading measure 38em (max-w-reading, on LegalSection's own 15px prose div — fix round 1: an
 * em cap only tracks the text it's measured against, so it has to sit on the same element as
 * the font-size, not a 14px-inheriting wrapper above it), body 15px/1.6 at full foreground (not
 * muted — this is the content). On desktop the text runs beside a sticky "On this page" contents
 * column (components/ui/on-this-page.tsx) built from the section titles (legalToc).
 */
export function LegalPage({
  title,
  intro,
  updated,
  other,
  children,
}: {
  title: string;
  intro?: ReactNode;
  updated?: string;
  other?: { href: Route; label: string };
  children: ReactNode;
}) {
  const toc = legalToc(children);
  return (
    <div data-legal-page className="min-h-screen bg-background">
      <header className="border-b-2 border-border">
        <div className="mx-auto flex h-16 max-w-page-wide items-center justify-between px-5">
          <Link
            href="/"
            aria-label="Teepee home"
            className="inline-flex min-h-11 items-center"
          >
            <Logo size={22} />
          </Link>
          {other ? (
            <Link
              href={other.href}
              className="inline-flex min-h-11 min-w-11 items-center justify-center text-meta font-extrabold"
            >
              {other.label}
            </Link>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-page-wide px-5 pb-12 pt-10 md:pt-14 lg:grid lg:grid-cols-[minmax(0,38rem)_16rem] lg:justify-center lg:gap-16">
        <div>
          <div className="flex flex-col gap-3 pb-8">
            {updated ? (
              <p className="text-label text-muted-foreground">Updated {updated}</p>
            ) : null}
            <h1 className={`text-display ${TITLE_MD}`}>{title}</h1>
            {intro ? (
              <p className="max-w-[56ch] text-body font-semibold text-muted-foreground text-pretty">
                {intro}
              </p>
            ) : null}
          </div>
          {/* No max-w-reading here (fix round 1): this wrapper inherits the
              body's 14px, not the 15px each LegalSection's prose actually
              renders at, so an em-based cap needs to live on the text
              itself — see LegalSection below. */}
          <div className="flex flex-col gap-9 border-t-2 border-dashed border-border-soft pt-8">
            {children}
          </div>
        </div>
        <OnThisPage groups={[{ entries: toc }]} />
      </main>
      <footer className="border-t-2 border-border">
        <nav aria-label="More from Teepee" className="mx-auto flex max-w-page-wide flex-wrap items-center gap-x-6 gap-y-2 px-5 py-6 text-meta font-extrabold">
          <Link href="/" className="inline-flex min-h-11 items-center">Back to Teepee home</Link>
          {other ? <Link href={other.href} className="inline-flex min-h-11 items-center">{other.label}</Link> : null}
        </nav>
      </footer>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section id={slugify(title)} className="flex scroll-mt-8 flex-col gap-2.5">
      <h2 className="text-section">{title}</h2>
      <div className="flex max-w-reading flex-col gap-3 text-body font-semibold leading-relaxed text-foreground [&_a]:font-bold [&_a]:underline [&_li]:ml-5 [&_ul]:list-disc [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  );
}

/** Lowercases a title and replaces runs of non-alphanumerics with a single "-", trimmed. */
function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Pure: collects every `LegalSection` child's `title` into a table of contents, in document
 * order. Recurses through Fragments so `<>…</>` grouping in a page's JSX doesn't hide sections
 * from the contents column. Ignores anything else (conditionals that render null, etc).
 */
export function legalToc(children: ReactNode): { id: string; title: string }[] {
  const toc: { id: string; title: string }[] = [];
  const walk = (node: ReactNode): void => {
    React.Children.forEach(node, (child) => {
      if (!React.isValidElement(child)) return;
      if (child.type === LegalSection) {
        // React.isValidElement narrows child.props to `unknown`; the cast is
        // safe here because the `child.type === LegalSection` check above it
        // already confirms the element is a LegalSection, whose only prop
        // shape is { title, children }.
        const { title } = child.props as { title: string };
        toc.push({ id: slugify(title), title });
      } else if (child.type === React.Fragment) {
        walk((child.props as { children?: ReactNode }).children);
      }
    });
  };
  walk(children);
  return toc;
}
