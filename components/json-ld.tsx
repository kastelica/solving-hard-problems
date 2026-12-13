export function JsonLd({ data }: { data: unknown }) {
  const payload =
    data && typeof data === "object" && !Array.isArray(data) && "@context" in data
      ? data
      : Array.isArray(data)
        ? { "@context": "https://schema.org", "@graph": data.filter(Boolean) }
        : { "@context": "https://schema.org", ...(data as object) };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(payload).replace(/</g, "\\u003c") }}
    />
  );
}
