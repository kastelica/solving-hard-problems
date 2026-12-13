"use client";

import { useEffect, useState } from "react";
import { isHttpsPhoto } from "@/lib/photos";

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

export function BriefPhoto({ src, alt, credit }: { src?: string | null; alt?: string | null; credit?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!isHttpsPhoto(src)) return null;
  return (
    <figure className="briefHero">
      <div className="briefBanner">
        {failed ? (
          <div className="photoFallback" aria-hidden="true" />
        ) : (
          <img src={src} alt={alt?.trim() || ""} loading="lazy" decoding="async" onError={() => setFailed(true)} />
        )}
      </div>
      {!failed && credit?.trim() ? <figcaption>{credit.trim()}</figcaption> : null}
    </figure>
  );
}
