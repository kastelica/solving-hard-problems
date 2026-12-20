# Admin photo finder

The problem curation page searches missing photos in the currently filtered view. It considers the entire selection in two-problem requests, rather than silently stopping after twelve. A run can be stopped and resumed while the page stays open. Results are held in browser memory, not persisted across navigation or reloads.

Each problem keeps its own suggestions, searched terms, provider notes and status. Results can be filtered to suggestions, no match, retry needed or saved. A problem can be retried with a concrete visual subject. Earlier suggestions are excluded when finding more options. Photos are saved only through the explicit Use this photo button; the individual form finder merely fills the form until its parent is saved.

Search terms come from the problem's subject, with the city or neighborhood added to that subject. A word such as households does not turn a food or utility problem into a housing search. Photos that name a different city, state, or country are dropped, and a photo that only matches a generic scene word is not kept. If nothing matches the subject and place, the card says so instead of filling the list with unrelated photos. Suggestions already saved on another problem, idea, or meeting are excluded, and one search batch does not offer the same photo to two problems. Cards show a short caption; the photographer, license, and source stay on the credit line.

Provider results are interleaved so Wikimedia cannot crowd out the other sources. Successful public search responses are cached for ten minutes per request URL, and each read returns its own copy so one problem cannot receive another problem's result object. A photo is still assigned per problem after topic, place, and already-used checks. HTTP-200 API error envelopes are treated as failures. A busy or rate-limited source gets a short cooldown, and three consecutive failing bulk batches pause the queue with its earlier results preserved. Provider availability and rate limits still affect coverage; a search is not a guarantee of a suitable photo.

Problems that already share a saved cover are listed on the photos page. Find a different photo searches again and leaves the saved cover in place until a replacement is chosen.

Explicit AI rejections are never merged back into results. If AI relevance review is unavailable, only keyword-matched candidates remain and are clearly marked for manual review. Duplicate detection uses photo URLs, including Wikimedia thumbnail variants, rather than dropping distinct photos that share a caption. Preview failures try the original URL after a failed thumbnail and then disable selection of the unavailable image.

Saved covers retain the existing Wikimedia/Flickr optimizer allowlist. Validated images from other providers render directly, avoiding an optimizer error without adding a wildcard server proxy. Pasted/unfamiliar image checks pin public DNS and repeat validation on redirects; they inspect headers without downloading the full photo. Credits, licenses and source links remain attached to selected photos.

The image endpoint remains admin-only, checks same-origin requests and propagates cancellation to provider and model requests. Provider/model timeouts and failed saves release the UI controls and preserve earlier results. Searches do not alter AI publishing settings or create other content.

Validation uses `npx tsx --test lib/images/*.test.ts`, type checking and the production build. The queue tests cover 141 records, stop/resume, partial responses, authentication failure and provider outages. Search tests cover relevance rejection, fallback labeling, provider diversity, canonical duplicates, concrete subjects, safe image probes and direct delivery of non-optimizer hosts.
