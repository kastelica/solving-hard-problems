"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { ReactNode, Ref, RefObject, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { GeoLevel } from "@/lib/geo";

export const GEO_FILTER_LABEL: Record<GeoLevel, string> = {
  city: "City",
  state: "State",
  country: "Country",
  global: "Global",
};

export type FilterChip = {
  id: string;
  label: string;
  onRemove: () => void;
};

export function SheetField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="listSheetField">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function FiltersButton({
  count,
  expanded,
  controls,
  onClick,
  buttonRef,
}: {
  count: number;
  expanded: boolean;
  controls: string;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="listFiltersBtn"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={count ? `Filters, ${count} active` : "Filters"}
      onClick={onClick}
    >
      <SlidersHorizontal aria-hidden />
      Filters
      {count > 0 ? (
        <span className="filterCount" aria-hidden="true">
          {count}
        </span>
      ) : null}
    </button>
  );
}

export function FilterChips({ chips }: { chips: FilterChip[] }) {
  if (!chips.length) return null;
  return (
    <ul className="listChips">
      {chips.map((chip) => (
        <li key={chip.id}>
          <button type="button" className="listChip" aria-label={`Remove ${chip.label}`} onClick={chip.onRemove}>
            <span>{chip.label}</span>
            <span aria-hidden="true">×</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function FilterSheet({
  open,
  onClose,
  triggerRef,
  sheetId,
  showClear,
  onClear,
  children,
  extra,
}: {
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
  sheetId: string;
  showClear: boolean;
  onClear: () => void;
  children: ReactNode;
  extra?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const onChange = () => {
      if (media.matches) closeRef.current();
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    panel?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      triggerRef.current?.focus();
    };
  }, [open, triggerRef]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="listFilterRoot">
      <div className="listFilterBackdrop" onClick={() => closeRef.current()} />
      <div ref={panelRef} id={sheetId} className="filterSheet" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="filterSheetHead">
          <h2 id={titleId}>Filters</h2>
          <div className="listSheetActions">
            {showClear ? (
              <button type="button" className="listClear" onClick={onClear}>
                Clear
              </button>
            ) : null}
            <button type="button" onClick={() => closeRef.current()}>
              Close
            </button>
          </div>
        </div>
        <div className="listSheetFields">{children}</div>
        {extra ? <div className="listSheetExtra">{extra}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ListHeader({
  desktop,
  title,
  lede,
  actions,
  query,
  onQuery,
  searchLabel,
  chips,
  onClear,
  countLabel,
  views,
  view,
  onView,
  viewLabel = "Layout",
  filters,
  sheetExtra,
}: {
  desktop: ReactNode;
  title: string;
  lede?: ReactNode;
  actions: ReactNode;
  query: string;
  onQuery: (query: string) => void;
  searchLabel: string;
  chips: FilterChip[];
  onClear: () => void;
  countLabel: string;
  views: { id: string; label: string }[];
  view: string;
  onView: (id: string) => void;
  viewLabel?: string;
  filters: ReactNode;
  sheetExtra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sheetId = useId();
  const count = chips.length;

  return (
    <>
      <div className="listDesktop">{desktop}</div>
      <div className="listMobile">
        <div className="listMobileBar">
          <h1>{title}</h1>
          <div className="listMobileActions">{actions}</div>
        </div>
        {lede ? <p className="listLede">{lede}</p> : null}
        <div className="listSearchRow">
          <label className="listSearch">
            <Search aria-hidden />
            <span className="sr">{searchLabel}</span>
            <input value={query} placeholder={searchLabel} aria-label={searchLabel} onChange={(event) => onQuery(event.target.value)} />
          </label>
          <FiltersButton count={count} expanded={open} controls={sheetId} onClick={() => setOpen(true)} buttonRef={triggerRef} />
        </div>
        <FilterChips chips={chips} />
        <div className="listMeta">
          <strong className="listCount">{countLabel}</strong>
          <div className="segment" role="group" aria-label={viewLabel}>
            {views.map((item) => (
              <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => onView(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <FilterSheet open={open} onClose={() => setOpen(false)} triggerRef={triggerRef} sheetId={sheetId} showClear={count > 0} onClear={onClear} extra={sheetExtra}>
        {filters}
      </FilterSheet>
    </>
  );
}
