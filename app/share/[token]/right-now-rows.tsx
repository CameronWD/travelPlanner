"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ShareRow } from "./share-rows";
import type { TransitRow } from "./transit-rows";

export function RightNowRows({ rows, limit, trailing }: { rows: TransitRow[]; limit: number; trailing?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const extra = rows.length - limit;
  return (
    <>
      {(open ? rows : rows.slice(0, limit)).map(({ day, ...row }) => (
        <Fragment key={row.key}>
          {day && <p className="pt-1 text-[12px] font-semibold text-muted-foreground">{day}</p>}
          <ShareRow row={row} dense />
        </Fragment>
      ))}
      {(extra > 0 || trailing) && (
        <div data-slot="right-now-foot" className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {extra > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? "Show less for today" : `+${extra} more for today`}
              onClick={() => setOpen((o) => !o)}
              className="tap-target pressable rounded-md text-[13px] font-bold text-muted-foreground"
            >
              {open ? "Show less" : `+${extra} more`}
            </button>
          )}
          {trailing}
        </div>
      )}
    </>
  );
}
