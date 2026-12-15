"use client";

import { X } from "lucide-react";
import { ReactNode, useEffect, useId, useRef } from "react";

export function Modal({
  eyebrow,
  title,
  badge,
  onClose,
  children,
  footer,
  wide,
  compact,
  sheet,
  className,
  focusTitle,
}: {
  eyebrow?: string;
  title: string;
  badge?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  compact?: boolean;
  sheet?: boolean;
  className?: string;
  focusTitle?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (!node.open) node.showModal();
    const onCancel = (event: Event) => {
      event.preventDefault();
      closeRef.current();
    };
    node.addEventListener("cancel", onCancel);
    const field = node.querySelector<HTMLElement>("input, textarea, select, [data-autofocus]");
    field?.focus();
    return () => node.removeEventListener("cancel", onCancel);
  }, []);

  return (
    <dialog
      ref={ref}
      className={["dossier", wide ? "wide" : "", compact ? "compact" : "", sheet ? "ideaSheet" : "", className ?? ""].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
      onMouseDown={(event) => {
        if (event.target === ref.current) closeRef.current();
      }}
    >
      <header className="dossierHead">
        <button type="button" className="close" aria-label="Close" onClick={() => closeRef.current()}>
          <X aria-hidden />
        </button>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <div className="dossierTitle">
          <h2 id={titleId} tabIndex={focusTitle ? -1 : undefined} data-autofocus={focusTitle ? "" : undefined}>{title}</h2>
          {badge ? <span className="scopeBadge">{badge}</span> : null}
        </div>
      </header>
      <div className="dossierBody">{children}</div>
      {footer ? <footer className="actionBar">{footer}</footer> : null}
    </dialog>
  );
}

export function Section({ index, title, hint, children }: { index?: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="dossierSection">
      <header>
        {index ? <span>{index}</span> : null}
        <h3>{title}</h3>
      </header>
      {hint ? <p className="hint">{hint}</p> : null}
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | number;
  options: { value: string | number; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="segmented">
      <span>{label}</span>
      <div role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={String(value) === String(option.value)} onClick={() => onChange(String(option.value))}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
