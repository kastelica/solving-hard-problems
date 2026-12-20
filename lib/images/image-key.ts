/** Canonical key for one photo, including Wikimedia thumbnails and Flickr or Unsplash size variants. */
export function imageKey(raw: string) {
  try {
    const url = new URL(raw);
    url.search = "";
    url.hash = "";
    const host = url.hostname.toLowerCase();
    if (host === "thumb.wikimedia.org") url.hostname = "upload.wikimedia.org";
    if (url.hostname === "upload.wikimedia.org" && url.pathname.includes("/thumb/")) {
      const parts = url.pathname.replace("/thumb/", "/").split("/");
      parts.pop();
      url.pathname = parts.join("/");
    }
    const flickr = url.pathname.match(/\/(\d{6,})_[a-z0-9]+(?:_[a-z])?\.(?:jpe?g|png|webp|gif)$/i);
    if (host.endsWith("staticflickr.com") && flickr) return `flickr:${flickr[1]}`;
    const unsplash = url.pathname.match(/photo-(\d+-[A-Za-z0-9]+)/);
    if (host.endsWith("unsplash.com") && unsplash) return `unsplash:${unsplash[1]}`;
    return url.href;
  } catch {
    return raw;
  }
}
