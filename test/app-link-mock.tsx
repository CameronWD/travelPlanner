import * as React from "react";

type MockLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  onNavigate?: (e: { preventDefault: () => void }) => void;
  prefetch?: boolean | "auto" | null;
  scroll?: boolean;
  replace?: boolean;
  transitionTypes?: string[];
};

/**
 * A `next/link` stand-in for tests of components that render AppLink: a
 * plain left click runs onNavigate as a client navigation would, and the
 * prefetch prop shows as data-prefetch. Pair it with a spy on
 * useBeginNavigation to see a tap reported:
 *
 *   const begin = vi.hoisted(() => vi.fn());
 *   vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
 *   vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
 *     ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
 *     useBeginNavigation: () => begin,
 *   }));
 */
const MockLink = React.forwardRef<HTMLAnchorElement, MockLinkProps>(function MockLink(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Link-only props stripped before they reach the DOM
  { href, children, onNavigate, onClick, prefetch, scroll: _scroll, replace: _replace, transitionTypes: _transitionTypes, ...rest },
  ref,
) {
  return (
    <a
      ref={ref}
      href={href}
      data-prefetch={prefetch === undefined ? undefined : String(prefetch)}
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) onNavigate?.({ preventDefault() {} });
      }}
      {...rest}
    >
      {children}
    </a>
  );
});

export const nextLinkMock = {
  useLinkStatus: () => ({ pending: false }),
  default: MockLink,
};
