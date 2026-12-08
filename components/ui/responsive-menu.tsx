"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Slot } from "@radix-ui/react-slot";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { DragSheetContent } from "@/components/plan/drag-sheet-content";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/components/ui/use-media-query";
import { focusHomeOf, keepFocusOffBody, type FocusHome } from "@/components/ui/focus-fallback";
import { cn } from "@/lib/cn";

type SheetForm = {
  close(): void;
  pick(): void;
  hasPicked(): boolean;
  focusTakenByAnotherDialog(): boolean;
};

const SheetFormContext = React.createContext<SheetForm | null>(null);

type MenuFocus = {
  setTrigger(el: HTMLElement | null): void;
  afterClose(): void;
};

const MenuFocusContext = React.createContext<MenuFocus | null>(null);

export type ResponsiveMenuProps = React.ComponentProps<typeof DropdownMenuPrimitive.Root>;

export function ResponsiveMenu({ open: openProp, defaultOpen = false, onOpenChange, children, ...props }: ResponsiveMenuProps) {
  const wide = useMediaQuery("(min-width: 768px)");
  const [ownOpen, setOwnOpen] = React.useState(defaultOpen);
  const picked = React.useRef(false);
  const home = React.useRef<FocusHome | null>(null);
  const open = openProp ?? ownOpen;
  React.useEffect(() => {
    if (open) picked.current = false;
  }, [open]);
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOwnOpen(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange],
  );
  const sheetForm = React.useMemo<SheetForm>(
    () => ({
      close: () => setOpen(false),
      pick: () => {
        picked.current = true;
        setOpen(false);
      },
      hasPicked: () => picked.current,
      focusTakenByAnotherDialog: () => {
        if (!picked.current) return false;
        return !!document.activeElement?.closest('[role="dialog"], [role="alertdialog"]');
      },
    }),
    [setOpen],
  );
  const menuFocus = React.useMemo<MenuFocus>(
    () => ({
      setTrigger: (el) => {
        if (el) home.current = focusHomeOf(el);
      },
      afterClose: () => keepFocusOffBody(home.current),
    }),
    [],
  );

  if (wide !== false) {
    return (
      <MenuFocusContext.Provider value={menuFocus}>
        <DropdownMenu open={openProp} defaultOpen={defaultOpen} onOpenChange={onOpenChange} {...props}>
          {children}
        </DropdownMenu>
      </MenuFocusContext.Provider>
    );
  }
  return (
    <MenuFocusContext.Provider value={menuFocus}>
      <SheetFormContext.Provider value={sheetForm}>
        <Sheet open={open} onOpenChange={setOpen}>
          {children}
        </Sheet>
      </SheetFormContext.Provider>
    </MenuFocusContext.Provider>
  );
}

export type ResponsiveMenuTriggerProps = React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Trigger>;

export const ResponsiveMenuTrigger = React.forwardRef<HTMLButtonElement, ResponsiveMenuTriggerProps>((props, ref) => {
  const sheetForm = React.useContext(SheetFormContext);
  const menuFocus = React.useContext(MenuFocusContext);
  const setRef = React.useCallback(
    (el: HTMLButtonElement | null) => {
      menuFocus?.setTrigger(el);
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [menuFocus, ref],
  );
  return sheetForm ? <SheetTrigger ref={setRef} {...props} /> : <DropdownMenuTrigger ref={setRef} {...props} />;
});
ResponsiveMenuTrigger.displayName = "ResponsiveMenuTrigger";

// The ref reaches the desktop menu only: the phone form's DragSheetContent takes none.
export type ResponsiveMenuContentProps = React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content> & {
  title?: string;
};

export const ResponsiveMenuContent = React.forwardRef<HTMLDivElement, ResponsiveMenuContentProps>(({ title, ...props }, ref) => {
  const sheetForm = React.useContext(SheetFormContext);
  const menuFocus = React.useContext(MenuFocusContext);
  if (!sheetForm) {
    return (
      <DropdownMenuContent
        ref={ref}
        {...props}
        onCloseAutoFocus={(event) => {
          props.onCloseAutoFocus?.(event);
          menuFocus?.afterClose();
        }}
      />
    );
  }
  return <SheetMenuContent sheetForm={sheetForm} afterClose={menuFocus?.afterClose} title={title ?? "Menu"} {...props} />;
});
ResponsiveMenuContent.displayName = "ResponsiveMenuContent";

const THEME_CLASSES = new Set(["light", "dark"]);

const ANCHOR_ONLY_PROPS = [
  "align",
  "alignOffset",
  "side",
  "sideOffset",
  "avoidCollisions",
  "collisionBoundary",
  "collisionPadding",
  "arrowPadding",
  "sticky",
  "hideWhenDetached",
  "updatePositionStrategy",
  "loop",
] as const;

function omit<T extends object, K extends keyof T>(source: T, keys: readonly K[]): Omit<T, K> {
  const rest = { ...source };
  for (const key of keys) delete rest[key];
  return rest;
}

function SheetMenuContent({
  sheetForm,
  afterClose,
  title,
  className,
  children,
  onCloseAutoFocus,
  ...anchorAndSheetProps
}: Omit<ResponsiveMenuContentProps, "title"> & { sheetForm: SheetForm; afterClose?: () => void; title: string }) {
  const props = omit(anchorAndSheetProps, ANCHOR_ONLY_PROPS);
  const themeClass = className?.split(/\s+/).filter((c) => THEME_CLASSES.has(c)).join(" ");
  return (
    <DragSheetContent
      aria-describedby={undefined}
      {...props}
      hideCloseIcon
      compact
      onDismiss={sheetForm.close}
      className={themeClass || undefined}
      onCloseAutoFocus={(event) => {
        onCloseAutoFocus?.(event);
        if (sheetForm.focusTakenByAnotherDialog()) event.preventDefault();
        afterClose?.();
      }}
    >
      <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
      <div
        role="group"
        className="flex flex-col divide-y-2 divide-muted overflow-hidden rounded-md border-2 border-border bg-card"
      >
        {children}
      </div>
    </DragSheetContent>
  );
}

export type ResponsiveMenuItemProps = React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean;
};

export const ResponsiveMenuItem = React.forwardRef<HTMLElement, ResponsiveMenuItemProps>((props, ref) => {
  const sheetForm = React.useContext(SheetFormContext);
  if (!sheetForm) return <DropdownMenuItem ref={ref as React.Ref<HTMLDivElement>} {...props} />;
  return <SheetMenuItem ref={ref} sheetForm={sheetForm} {...props} />;
});
ResponsiveMenuItem.displayName = "ResponsiveMenuItem";

function SheetMenuItem({
  ref,
  sheetForm,
  onSelect,
  asChild,
  disabled,
  inset,
  className,
  onClick,
  ...itemProps
}: ResponsiveMenuItemProps & { ref: React.ForwardedRef<HTMLElement>; sheetForm: SheetForm }) {
  const props = omit(itemProps, ["textValue"]);
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      {...(props as React.HTMLAttributes<HTMLElement>)}
      ref={ref as React.Ref<HTMLButtonElement>}
      {...(asChild ? { "aria-disabled": disabled || undefined } : { type: "button" as const, disabled })}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        "flex min-h-11 w-full items-center gap-3 px-3.5 py-2 text-left text-body font-bold outline-none",
        "focus-visible:bg-accent focus-visible:text-accent-foreground",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        inset && "pl-8",
        className,
      )}
      onClick={(event: React.MouseEvent<HTMLElement>) => {
        if (disabled || sheetForm.hasPicked()) {
          event.preventDefault();
          return;
        }
        onClick?.(event as React.MouseEvent<HTMLDivElement>);
        const select = new Event("select", { cancelable: true });
        onSelect?.(select);
        if (select.defaultPrevented) return;
        sheetForm.pick();
      }}
    />
  );
}

export type ResponsiveMenuLabelProps = React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean;
};

export const ResponsiveMenuLabel = React.forwardRef<HTMLDivElement, ResponsiveMenuLabelProps>(
  ({ className, inset, asChild: _asChild, ...props }, ref) => {
    const sheetForm = React.useContext(SheetFormContext);
    if (!sheetForm) return <DropdownMenuLabel ref={ref} className={className} inset={inset} asChild={_asChild} {...props} />;
    return <div ref={ref} className={cn("px-3.5 py-2 text-meta font-semibold text-muted-foreground", inset && "pl-8", className)} {...props} />;
  },
);
ResponsiveMenuLabel.displayName = "ResponsiveMenuLabel";

export type ResponsiveMenuSeparatorProps = React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>;

export const ResponsiveMenuSeparator = React.forwardRef<HTMLDivElement, ResponsiveMenuSeparatorProps>(
  ({ className, asChild: _asChild, ...props }, ref) => {
    const sheetForm = React.useContext(SheetFormContext);
    if (!sheetForm) return <DropdownMenuSeparator ref={ref} className={className} asChild={_asChild} {...props} />;
    return <div ref={ref} role="separator" className={cn("h-0.5 bg-border", className)} {...props} />;
  },
);
ResponsiveMenuSeparator.displayName = "ResponsiveMenuSeparator";
