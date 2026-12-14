/** Public feeds checked with the same HTTPS fetcher and RSS/Atom parser as the worker. */
export const newsPresets = [
  { name: "CNN (via Google News)", url: "https://news.google.com/rss/search?q=site%3Acnn.com%20when%3A14d&hl=en-US&gl=US&ceid=US%3Aen", description: "CNN headlines for discovery. Public contributions require a verified CNN article." },
  { name: "BBC — US and Canada", url: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml", description: "Public RSS feed; only reporting relevant to the United States is considered." },
  { name: "ABC News — US", url: "https://abcnews.com/abcnews/usheadlines", description: "US reporting from ABC News, delivered by RSS." },
  { name: "The Conversation — US", url: "https://theconversation.com/us/articles.atom", description: "Public Atom feed of research-informed reporting. Analysis remains attributed." },
] as const;
