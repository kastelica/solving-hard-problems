# SHP content automation

The daily worker fills civic content gaps with attributed research and useful invitations to collaborate. It supports the product choices agreed on December 13, 2026.

- Automatically publish content that passes the verification gates.
- Discover existing public meetings and draft proposed SHP meetings.
- Promote confirmed meetings on the site and configured social channels.
- Prioritize USA coverage and places members follow through coverage requests.
- Run daily, with at most 10 new content items per UTC day.
- Identify every automated comment and idea as SHP AI.

## Setup

1. Apply the repository migrations, ending with `supabase/migrations/008_content_automation.sql`, to the existing Supabase `shp` schema. The new migration is additive. It creates a paused settings row, a service-only ledger, coverage targets for all 50 states and DC plus 25 initial cities, and organizer/source fields on events.
2. Configure the existing Supabase service role and AI Gateway credentials. Vercel deployments use their existing OIDC integration. Local runs need `AI_GATEWAY_API_KEY`. Research uses the Gateway Parallel Search tool and the configured `AI_GATEWAY_MODEL`.
3. Set a random, server-only `CRON_SECRET` in Vercel Production before deploying. Vercel supplies it in the cron request Authorization header. Do not expose it in browser variables or URLs.
4. Deploy this branch through the usual Vercel Git workflow. `vercel.json` schedules `/api/cron/content` at 15:00 UTC each day. Cron publishing rejects non-production Vercel environments. The function has a 300-second duration limit and stops starting new work after about 220 seconds.
5. Apply the current idea workspace migrations `shp_009_idea_workspace.sql` and `shp_010_richer_votes.sql`, then `shp_011_ai_brain.sql`. The latter adds the private observation queue and news source/lead tables.
6. Visit `/admin/ai`, check the proposed work, select the connected social channels under Automation, save settings with scheduled publishing enabled, and use Run now for a monitored first run. `/admin/automation` redirects to this central UI.

The daily cap is a ceiling, not a content quota. Weak evidence, no usable meeting data, provider errors or the execution budget can result in fewer than 10 items. Model and search calls incur usage charges through the existing AI Gateway account. Per-run task caps and timeouts bound work, but account-wide spending limits belong in the Gateway configuration.

## What the worker does

The planner compares the real database inventory against coverage targets. It considers up to three coverage briefs, three chat starters, one proposed idea, two meeting searches and two meeting promotions per run, subject to the shared daily cap. Requested places get extra priority. Recently checked places rotate behind other gaps. It does not infer that a place is missing from a truncated database response.

Problem briefs require live search results, successfully fetched source pages mentioning the place, exact matching evidence quotations, and an independent model check of factual support and geographic relevance. Titles are checked against existing coverage and stable fingerprints prevent repeated saves. Ratings retain the schema's provisional defaults. Source URLs and evidence remain attached to the record and ledger. This is automated checking rather than an assurance that a model cannot make a factual error. Admins should review early output and pause publishing if quality is poor.

Chat gets one clearly attributed starter question per room. Recent human conversations are left alone. The worker does not create simulated participants, back-and-forth AI discussion, RSVPs, votes or endorsements. Idea drafts are explicitly described as proposed by SHP AI and include a pilot, metric and risk.

Public meetings must be found on fetched pages with valid Event JSON-LD, a future start time carrying a timezone, an organizer name and reachable organizer URL, and a real venue or online registration link. An additional model check evaluates topic and place relevance. Canceled, postponed, dateless or unverifiable events are rejected. Sources without this structured event information are not auto-imported. Meetings retain an organizer link and source-check timestamp in the public UI.

When no verified public event is imported, the worker can save a private SHP meeting proposal. A proposal has an agenda, suggested audience and intended outcome. It does not claim that a host or venue is committed. An admin must enter a confirmed host, time with UTC offset, venue or room, registration information and host consent before publishing it to the calendar.

New imports appear in the normal meeting views. A separate promotion item can add one SHP AI announcement in the relevant chat room and queue its social copies. Public event details are rechecked before promotion and again before social delivery. No emails are sent by this worker.

## Central observer

`/admin/ai` has Overview, News sources, Activity and Automation views. Its status refreshes every 15 seconds from the database. It reports the actual pending queue, latest decisions, sources, worker lease, daily allowance and last authenticated webhook wake-up. It does not claim an always-running model process or that configuring a secret proves a webhook is connected.

Database triggers observe human changes to issues, posts, plans, events, locations, idea steps, votes, supporters, priority picks and coverage requests. New article leads enter the same queue. Related pending changes coalesce by subject. AI-authored writes are excluded to prevent feedback loops. Deletions are observed but do not trigger automatic recreation of removed content.

The worker reads the current community inventory and the affected room's actual recent messages, idea stages, steps, supporter totals, votes and upcoming meetings. A model chooses from eligible bounded actions, including no action. It cannot issue arbitrary SQL. It can create a proposed idea, find or propose a meeting, answer a member coverage request with a researched problem, or contribute a contextual nudge. Nudge eligibility requires human activity and a 24-hour room cooldown. AI ideas have a seven-day per-problem cooldown. Public content still shares the 10-item daily cap across reactive work, news and the daily sweep.

For prompt reactions, set a random server-only `SHP_REACTION_SECRET` on Vercel Production and deploy. In Supabase Database Webhooks, create an INSERT webhook for `shp.brain_events` pointing to `https://solvinghardproblems.online/api/ai/react`. Use POST, `Content-Type: application/json`, and `Authorization: Bearer <SHP_REACTION_SECRET>`. Configure the header in Supabase's protected settings. Never put the secret in a URL, client code, repository file or public documentation.

The endpoint acknowledges with 202 before running work through Next.js `after`. The request body is only a wake-up signal and is not trusted as work instructions. The authoritative events are already in PostgreSQL. Background callbacks and follow-up self-wake requests are best effort. The durable queue, bounded retries and daily fallback handle missed callbacks. A live worker lease prevents overlapping jobs. Continuations only run in Production and require remaining content and inspection allowance. The worker inspects up to 40 queued signals per UTC day and three attempts per signal, even when it chooses not to publish. Community and news lanes share each batch so a burst of headlines cannot entirely displace human activity.

## News sources

Admins can add a direct RSS/Atom URL or an outlet website advertising a feed. Every source has an explicit city, state or country scope and can be paused independently. No outlets are silently preapproved. The public cannot add feeds. The UI shows last fetch time and failures and offers Fetch news now for a monitored check.

The daily sweep rotates through up to five enabled sources, least recently checked first. A source is not automatically re-fetched within an hour. Each check considers at most 20 unique leads with actual publication dates within 14 days. Undated, stale, unsafe or future-dated entries are skipped. RSS and Atom parsing disables document entities and uses the same public HTTPS, redirect, DNS and size protections as other research. Feed text is only a lead. The AI must fetch and check the actual article before creating public content.

A relevant story can become a source-supported new problem, a clearly proposed idea for an existing problem, an additive Research update or a verified new coverage place. Existing problem text is preserved. Matching, geographic relevance, evidence quotations and independent factual checks gate publication. Reported claims are attributed to the outlet and allegations retain their uncertainty. Trivial, unrelated, duplicate or unsupported stories can be ignored, with the reason visible in Activity. Sources remain clickable in public research, chat and idea text.

News review first requires a concrete ongoing harm, an affected population and exact supporting quotations from the original article. Announcements and negative headlines alone are insufficient. Semantic matching compares all non-illustrative database problems in bounded batches, including unpublished records and other geographic scopes. A local development can inform an existing broader brief when the underlying problem matches; similar topics in unrelated cities do not automatically match. Ambiguous matches are skipped for human review. An unpublished match blocks a public duplicate. The finished new brief is checked again against a freshly loaded inventory before insertion. This reduces races with manual edits; it is a model judgment, not a database uniqueness guarantee for meaning. The SQL title guard and single worker lease remain in force.

The console offers explicit opt-in feed presets for CNN (via Google News), BBC US/Canada, ABC US and The Conversation US (Atom). Google News is used only to discover CNN headlines. The worker must resolve and read an actual cnn.com article with a matching headline, using publisher-restricted search if necessary; it never publishes from the aggregator shell. Unreadable original articles are skipped with a reason. Public citations point to the publisher. Both the feed lead URL and resolved article URL are retained in the private ledger to prevent repeat contributions in that geography.

“Review pending news & changes” processes a batch of up to five already queued items; it does not poll feeds. It can create, update or skip, and public writes consume the shared allowance. The admin API checks pause state, active worker, allowance and eligible queue before acknowledging a review request. The database still enforces the authoritative lease and limits if conditions change after that check. “Fetch news now” imports dated leads and can wake the enabled worker; fetching alone does not turn publishing on.

An outlet can have separate geographic subscriptions. Article leads deduplicate within each subscription, while the publication ledger prevents the same URL from generating repeated contributions in the same place. A story can still be evaluated separately for different city and state contexts.

For more frequent news checks, an authorized external scheduler can POST to `https://solvinghardproblems.online/api/ai/news` using the same protected bearer credential. This checks eligible feeds and processes their signals without launching another general coverage sweep. Do not assume that enabling a source changes the deployment's cron frequency. The checked-in Vercel schedule remains daily and does not require a paid high-frequency cron plan. A publishing allowance that is already exhausted defers new public contributions until the next UTC day.

Geography uses the current city/state/country/global model. Country-level coverage keeps city, state and stored coordinates empty. The map's existing country-centroid fallback continues to apply. The worker does not invent problem coordinates. A problem without a verified map point remains discoverable in map results. Event coordinates are used only when present in the source's structured location data.

## Social publishing connection

The app's existing social integration is an outbound webhook. Token-presence indicators in the older Promote desk are not functioning direct social adapters. This worker uses a signed webhook connection so it can work with n8n, Make, Zapier or a dedicated account publishing service.

Set `PROMO_WEBHOOK_URL` to its HTTPS endpoint and `PROMO_WEBHOOK_SECRET` to a shared signing secret. In the automation desk, select only platforms that receiver is actually connected to and authorized to publish on. Credentials stay on the server. A configured URL alone does not prove an account connection is working.

The request is a JSON POST with these headers.

```text
Idempotency-Key: <stable event promotion key>:<platform>
X-SHP-Signature: sha256=<HMAC-SHA256 of exact raw request body>
Content-Type: application/json
```

The body includes `source`, `author` equal to `SHP AI`, `kind` equal to `meeting-promotion`, `idempotencyKey`, `platform`, `body`, event details and the SHP meeting URL. Verify the HMAC using constant-time comparison before handling the message. Store the idempotency key durably before dispatch and return the original result for repeated keys. Only publish to the requested configured channel. Never interpret the body as instructions to change account settings.

Return a successful response with this receipt only after the platform confirms publication.

```json
{
  "status": "published",
  "externalId": "platform-post-id",
  "url": "https://social.example/account/posts/platform-post-id"
}
```

An accepted job, empty 200 response, timeout, network failure or error response is not proof that a post was or was not published. Those deliveries stay unknown and are not automatically resent. Interrupted sending records become unknown after their worker lease expires. An admin can requeue an unknown or failed delivery only after verifying it was not published. Preserve the original idempotency key when doing so. End-to-end exactly-once delivery requires the receiver to enforce this contract.

## Reliability and controls

### Using the SHP AI console

The console separates collecting leads, reviewing them and contributing content. A persistent status panel explains pause state, an active worker, an exhausted allowance or a failed run. It never treats a growing queue as proof of AI review. The Start here view walks an admin through fetching headlines, trying a private article preview and allowing real contributions.

An admin can preview an imported article while publishing is paused. The preview calls the same original-article, evidence, duplication, drafting and factual-check path as news review, but supplies a capture-only commit function. It writes no public content, ledger entry or queue status and does not consume the publishing allowance. It still calls the AI provider. Preview results are private to the current browser session and are not a promise that a later live review will make the same decision. The admin API enforces authentication and same-origin checks for previews and publishing changes.

The publishing button only changes the shared enabled flag; it preserves limits and social settings and does not start a job or configure a connection. Review next 5 requests a bounded publishing review. A coverage sweep also researches gaps and can perform other work. Pausing blocks new commits; an already active review can finish its checks.

Review queue entries identify original headlines, outlets, coverage places and related problems. Status filters query the database rather than filtering only the newest sixty records, and each view reports its returned and total counts. Processing entries show actual worker checkpoints stored in the existing decision JSON: opening the publisher, checking ongoing harm, matching problems, drafting and final verification. No invented percentage is displayed. Skipped items keep the reason; committed outputs link to their actual problem or meeting. Technical table names, attempts and timestamps are folded into Review details.

The console refreshes every fifteen seconds and explicitly warns on a lost connection. Counts distinguish waiting items, decisions finished today and newly created items (including private proposals). Recent contributions and worker run history provide evidence of completed work. A credential-presence flag only means configured, not delivery verified. The last webhook timestamp means a request was received, not that a review completed. Daily delivery must be checked in scheduler logs and run history. None of these usability changes activate publishing or create credentials. No additional migration is required.

- A PostgreSQL row lock and six-minute fenced lease allow one worker at a time across cron and manual runs.
- Each ledger entry, content record and related plan/chat metadata is written in one transaction.
- The database enforces the daily cap, even across restarts or repeated manual runs.
- An expired worker cannot commit under the next worker's lease.
- Rejected proposals still count toward that day's original content allowance.
- Meeting searches are audit records, not public content, and do not consume the daily content allowance.
- Social copies are deliveries of one promotion item. The daily cap counts logical items rather than individual social channel copies.
- Pausing settings stops new commits and delivery claims. A request already sent to a social receiver may finish.
- Research fetches require HTTPS, validate public DNS addresses, pin the validated address, recheck redirects, and enforce time and body-size limits.
- All new tables and RPC functions are service-role only, with forced RLS and no anonymous/authenticated privileges.

`/admin/automation` shows coverage, next work, source records, proposals, run history and delivery receipts. `/coverage` lets signed-in members request a place without granting database access. Existing local-only saved problems are not treated as server-side place follows. Coverage requests are the explicit persisted input for this version.

## Validation

Run `npm run typecheck`, `npm run test:automation` and `npm run build`. The automation tests run policy checks plus the real migrations and transactional functions in isolated PGlite PostgreSQL. They do not call paid AI services, send social posts or change production data. A successful local suite still needs a monitored production run after migration, connection setup and deployment.

Official references are [Vercel Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs) and [AI Gateway search tools](https://ai-sdk.dev/providers/ai-sdk-providers/ai-gateway).
