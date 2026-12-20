export type ImageCandidate = {
  id: string;
  url: string;
  thumb: string;
  width: number;
  height: number;
  credit: string;
  license: string;
  sourceUrl: string;
  provider: "wikimedia" | "openverse" | "unsplash" | "pexels" | "url";
  alt: string;
  photoId?: string;
  title?: string;
  /** Short label for the card. The credit line carries the photographer and license. */
  caption?: string;
  review?: "ai-reviewed" | "metadata-only";
};
