"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapPin, X } from "lucide-react";
import { geoBadge } from "@/lib/geo";
import { isHttpsPhoto } from "@/lib/photos";
import type { Issue } from "@/lib/types";

export function CoverFrame({
  src,
  alt,
  className = "featuredCover",
}: {
  src?: string | null;
  alt?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const show = isHttpsPhoto(src) && !failed;
  return (
    <span className={className}>
      {show ? (
        <img src={src} alt={alt?.trim() || ""} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span className="photoFallback" aria-hidden="true" />
      )}
    </span>
  );
}

export function ProblemImage({
  src,
  alt,
  className,
  fallback = null,
}: {
  src?: string | null;
  alt?: string | null;
  className?: string;
  fallback?: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!isHttpsPhoto(src) || failed) return <>{fallback}</>;
  return <img className={className} src={src} alt={alt?.trim() || ""} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

export function BriefPhoto({
  src,
  alt,
  credit,
  onOpen,
}: {
  src?: string | null;
  alt?: string | null;
  credit?: string | null;
  onOpen?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!isHttpsPhoto(src) || failed) return null;
  return (
    <figure className="briefFigure">
      <button type="button" className="briefBanner" onClick={onOpen} aria-label={alt?.trim() ? `Expand photo: ${alt.trim()}` : "Expand photo"}>
        <img src={src} alt={alt?.trim() || ""} decoding="async" onError={() => setFailed(true)} />
      </button>
      {credit?.trim() ? <figcaption>{credit.trim()}</figcaption> : null}
    </figure>
  );
}

export function ProblemThumb({ issue, variant }: { issue: Issue; variant: "card" | "row" | "board" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [issue.imageUrl]);
  const show = isHttpsPhoto(issue.imageUrl) && !failed;
  const variantClass = variant === "card" ? "cardPhoto" : variant === "board" ? "boardPhoto" : "compactThumb";
  return (
    <span className={`problemThumb ${variantClass}`}>
      {show ? (
        <img src={issue.imageUrl!} alt={issue.imageAlt?.trim() || ""} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span className="photoPlaceholder">
          <MapPin aria-hidden />
          <small>{geoBadge(issue)}</small>
        </span>
      )}
    </span>
  );
}

export function PhotoLightbox({
  src,
  alt,
  credit,
  onClose,
}: {
  src: string;
  alt?: string | null;
  credit?: string | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={alt?.trim() || "Photo"}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <button ref={closeRef} type="button" className="lightboxClose" aria-label="Close" onClick={() => onCloseRef.current()}>
        <X aria-hidden />
      </button>
      <figure>
        <img src={src} alt={alt?.trim() || ""} />
        {alt?.trim() || credit?.trim() ? (
          <figcaption>
            {alt?.trim() ? <span>{alt.trim()}</span> : null}
            {credit?.trim() ? <small>{credit.trim()}</small> : null}
          </figcaption>
        ) : null}
      </figure>
    </div>,
    document.body,
  );
}
