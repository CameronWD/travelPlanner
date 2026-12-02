"use client";

import { useState } from "react";
import { ShareRows, type ShareRowModel } from "./share-rows";

export function RightNowRows({ rows, limit }: { rows: ShareRowModel[]; limit: number }) {
  const [open, setOpen] = useState(false);
  const extra = rows.length - limit;
  return (
    <>
      <ShareRows rows={open ? rows : rows.slice(0, limit)} dense />
      {extra > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? "Show fewer for today" : `Show ${extra} more for today`}
          onClick={() => setOpen((o) => !o)}
          className="tap-target pressable rounded-md text-[13px] font-bold text-muted-foreground"
        >
          {open ? "Show less" : `+${extra} more`}
        </button>
      )}
    </>
  );
}
