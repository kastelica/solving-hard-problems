"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { ReactNode, useEffect, useId, useRef, useState } from "react";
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
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const sheetId = useId();
  const closeRef = useRef(() => setOpen(false));
  closeRef.current = () => setOpen(false);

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
  }, [open]);

  const count = chips.length;
  const sheet =
    open && typeof document !== "undefined"
      ? createPortal(
          <div className="listFilterRoot">
            <div className="listFilterBackdrop" onClick={() => closeRef.current()} />
            <div ref={panelRef} id={sheetId} className="filterSheet" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
              <div className="filterSheetHead">
                <h2 id={titleId}>Filters</h2>
                <div className="listSheetActions">
                  {count > 0 ? (
                    <button type="button" className="listClear" onClick={onClear}>
                      Clear
                    </button>
                  ) : null}
                  <button type="button" onClick={() => closeRef.current()}>
                    Close
                  </button>
                </div>
              </div>
              <div className="listSheetFields">{filters}</div>
              {sheetExtra ? <div className="listSheetExtra">{sheetExtra}</div> : null}
            </div>
          </div>,
          document.body,
        )
      : null;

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
          <button
            ref={triggerRef}
            type="button"
            className="listFiltersBtn"
            aria-expanded={open}
            aria-controls={sheetId}
            aria-label={count ? `Filters, ${count} active` : "Filters"}
            onClick={() => setOpen(true)}
          >
            <SlidersHorizontal aria-hidden />
            Filters
            {count > 0 ? (
              <span className="filterCount" aria-hidden="true">
                {count}
              </span>
            ) : null}
          </button>
        </div>
        {count > 0 ? (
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
        ) : null}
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
      {sheet}
    </>
  );
}
