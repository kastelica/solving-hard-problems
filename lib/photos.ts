export function isHttpsPhoto(value: string | null | undefined): value is string {
  if (!value || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Mirrors the configured optimizer hosts. Other validated HTTPS photos render directly. */
export function canOptimizePhoto(value: string) {
  try {
    const host = new URL(value).hostname;
    return ["wikimedia.org", "staticflickr.com"].some(domain => host.endsWith(`.${domain}`) && !host.slice(0, -domain.length - 1).includes("."));
  } catch { return false; }
}
