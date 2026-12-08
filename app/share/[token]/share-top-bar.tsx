import { Logo } from "@/components/ui/logo";

export function ShareTopBar() {
  return (
    <header
      data-slot="share-top-bar"
      className="flex h-14 items-center justify-between gap-3 bg-background px-4 sm:px-6 lg:h-[76px] lg:border-b-2 lg:border-border lg:bg-sun lg:px-12"
    >
      <Logo size={24} className="lg:hidden" />
      <Logo size={30} className="hidden lg:inline-flex" />
      <span className="hidden text-body font-semibold text-on-accent-muted lg:inline">
        You’re viewing a shared trip
      </span>
    </header>
  );
}
