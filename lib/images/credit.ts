import { isHttpsPhoto } from "@/lib/photos";

export const IMAGE_PROVIDERS = ["wikimedia", "openverse", "unsplash", "pexels", "url"] as const;
export type ImageProvider = (typeof IMAGE_PROVIDERS)[number];

export type StoredImage = {
  imageUrl: string;
  imageAlt: string;
  imageCredit: string;
  imageLicense: string;
  imageSourceUrl: string;
  imageProvider: string;
};

export const emptyStoredImage = (): StoredImage => ({
  imageUrl: "",
  imageAlt: "",
  imageCredit: "",
  imageLicense: "",
  imageSourceUrl: "",
  imageProvider: "",
});

const PROVIDER_LABEL: Record<string, string> = {
  wikimedia: "Wikimedia Commons",
  openverse: "Openverse",
  unsplash: "Unsplash",
  pexels: "Pexels",
};

export function providerLabel(provider: string | null | undefined) {
  const key = provider?.trim().toLowerCase() || "";
  return PROVIDER_LABEL[key] || "";
}

/** "Photo: Artist / License via Wikimedia Commons", or a legacy credit line as stored. */
export function formatPhotoCredit(photo: {
  imageCredit?: string | null;
  imageLicense?: string | null;
  imageProvider?: string | null;
}) {
  const credit = photo.imageCredit?.trim() || "";
  const license = photo.imageLicense?.trim() || "";
  const via = providerLabel(photo.imageProvider);
  if (!license && !via) return credit;
  const artist = credit.replace(/^photo:\s*/i, "").trim();
  const bits = [artist, license].filter(Boolean).join(" / ");
  const tail = via ? ` via ${via}` : "";
  if (!bits && !tail) return "";
  return `Photo: ${bits}${tail}`.replace(/\s+/g, " ").trim();
}

function clip(value: unknown, max: number) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.slice(0, max);
}

export function isImageProvider(value: string): value is ImageProvider {
  return (IMAGE_PROVIDERS as readonly string[]).includes(value);
}

/** Columns written to shp.issues, shp.posts, and shp.events. */
export function imageColumns(input: {
  imageUrl?: unknown;
  imageAlt?: unknown;
  imageCredit?: unknown;
  imageLicense?: unknown;
  imageSourceUrl?: unknown;
  imageProvider?: unknown;
}) {
  const url = typeof input.imageUrl === "string" ? input.imageUrl.trim() : "";
  const ok = Boolean(url && isHttpsPhoto(url));
  const source = typeof input.imageSourceUrl === "string" ? input.imageSourceUrl.trim() : "";
  const provider = typeof input.imageProvider === "string" ? input.imageProvider.trim().toLowerCase() : "";
  return {
    image_url: ok ? url : null,
    image_alt: clip(input.imageAlt, 300),
    image_credit: clip(input.imageCredit, 300),
    image_license: ok ? clip(input.imageLicense, 120) : null,
    image_source_url: ok && source && isHttpsPhoto(source) ? source.slice(0, 2000) : null,
    image_provider: ok && isImageProvider(provider) ? provider : null,
  };
}
