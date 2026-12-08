import * as React from "react";

export function FormError({
  children,
  id,
}: {
  children?: React.ReactNode;
  id?: string;
}): React.ReactNode | null {
  if (!children) {
    return null;
  }

  return (
    <p role="alert" id={id} className="text-body font-semibold text-destructive">
      {children}
    </p>
  );
}
