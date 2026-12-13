"use client";

import { ReactNode, useState } from "react";
import { SlidersHorizontal } from "lucide-react";

export function PageFrame({
  title,
  action,
  activeCount,
  children,
  controls,
}: {
  title: string;
  action?: ReactNode;
  activeCount: number;
  controls: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="pageHead">
        <div className="pageHeadBar">
          <h1>{title}</h1>
          {action}
        </div>
        <button type="button" className="filtersToggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <span><SlidersHorizontal aria-hidden /> Filters & controls</span>
          {activeCount > 0 ? <span className="filterCount">{activeCount}</span> : <span className="filterHint">Show</span>}
        </button>
        <div className={open ? "filtersPanel open" : "filtersPanel"}>{controls}</div>
      </div>
      {children}
    </>
  );
}
