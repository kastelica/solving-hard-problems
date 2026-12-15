"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MapPin, X } from "lucide-react";
import { canOptimizePhoto, isHttpsPhoto } from "@/lib/photos";
import type { Issue } from "@/lib/types";

export function CoverFrame({
  src,
  alt,
  className = "featuredCover",
  sizes = "(max-width: 800px) 100vw, 33vw",
  priority = false,
}: {
  src?: string | null;
  alt?: string | null;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const show = isHttpsPhoto(src) && !failed;
  return (
    <span className={className} style={{ position: "relative" }}>
      {show ? (
        <Image src={src} alt={alt?.trim() || ""} fill sizes={sizes} priority={priority} unoptimized={!canOptimizePhoto(src)} onError={() => setFailed(true)} />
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

export function PhotoCredit({ credit, sourceUrl, className }: { credit?: string | null; sourceUrl?: string | null; className?: string }) {
  if (!credit?.trim()) return null;
  const text = credit.trim();
  return (
    <figcaption className={className}>
      {isHttpsPhoto(sourceUrl) ? (
        <a href={sourceUrl} target="_blank" rel="noreferrer">
          {text}
        </a>
      ) : (
        text
      )}
    </figcaption>
  );
}

export function BriefPhoto({
  src,
  alt,
  credit,
  sourceUrl,
  onOpen,
  priority = false,
}: {
  src?: string | null;
  alt?: string | null;
  credit?: string | null;
  sourceUrl?: string | null;
  onOpen?: () => void;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!isHttpsPhoto(src) || failed) return null;
  return (
    <figure className="briefFigure">
      <button type="button" className="briefBanner" style={{ position: "relative" }} onClick={onOpen} aria-label={alt?.trim() ? `Expand photo: ${alt.trim()}` : "Expand photo"}>
        <Image src={src} alt={alt?.trim() || ""} fill priority={priority} unoptimized={!canOptimizePhoto(src)} sizes="(max-width: 767px) 100vw, 420px" onError={() => setFailed(true)} />
      </button>
      <PhotoCredit credit={credit} sourceUrl={sourceUrl} />
    </figure>
  );
}

export function RecordPhoto({
  src,
  alt,
  credit,
  sourceUrl,
}: {
  src?: string | null;
  alt?: string | null;
  credit?: string | null;
  sourceUrl?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!isHttpsPhoto(src) || failed) return null;
  return (
    <figure className="recordPhoto">
      <img src={src} alt={alt?.trim() || ""} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      <PhotoCredit credit={credit} sourceUrl={sourceUrl} />
    </figure>
  );
}

export function ProblemThumb({ issue, variant }: { issue: Issue; variant: "card" | "row" | "board" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [issue.imageUrl]);
  const show = isHttpsPhoto(issue.imageUrl) && !failed;
  const variantClass = variant === "card" ? "cardPhoto" : variant === "board" ? "boardPhoto" : "compactThumb";
  return (
    <span className={`problemThumb ${variantClass}`} style={{ position: "relative" }}>
      {show ? (
        <Image
          src={issue.imageUrl!}
          unoptimized={!canOptimizePhoto(issue.imageUrl!)}
          alt={issue.imageAlt?.trim() || issue.title}
          fill
          sizes={variant === "row" ? "176px" : "(max-width: 800px) 100vw, 280px"}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="photoPlaceholder">
          <MapPin aria-hidden />
          <small>{issue.category}</small>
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
