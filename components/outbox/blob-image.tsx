"use client";

import * as React from "react";

export function BlobImage({ blob, alt = "", ...props }: { blob: Blob } & Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src">) {
  const ref = React.useRef<HTMLImageElement>(null);
  // Set on the element rather than held in state: the revoke in cleanup would
  // otherwise kill the URL a StrictMode re-run of the effect still renders.
  React.useEffect(() => {
    const img = ref.current;
    if (!img) return;
    const url = URL.createObjectURL(blob);
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element -- a local blob kept on the phone
  return <img ref={ref} alt={alt} {...props} />;
}

export function useObjectUrl(blob: Blob): string | null {
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    const next = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- made and revoked in this one effect, so a StrictMode re-run never renders a revoked URL
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
