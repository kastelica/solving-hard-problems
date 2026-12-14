# Solving Hard Problems

Central SHP AI observation, news ingestion, content research and meeting promotion are documented in [docs/content-automation.md](docs/content-automation.md). The admin console is at `/admin/ai` and member coverage requests are at `/coverage`. Automated publishing starts paused until migration and connection setup are complete.

Community site for local problems, ideas, meetings, and chat. Next.js App Router, TypeScript, styled as a warm editorial paper. Data lives in the Supabase `shp` schema when configured, and falls back to a small starter set in the browser when it is not.

## Scripts

```bash
npm install
npm run dev
npm run build
```

## Environment

Copy `.env.example` to `.env.local`.

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose it to the browser)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (falls back to `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
- `ADMIN_EMAILS` (comma-separated; these accounts can open `/admin`)
- `AI_GATEWAY_API_KEY` for local AI sourcing (Vercel deployments use `VERCEL_OIDC_TOKEN`)
- `AI_GATEWAY_MODEL` optional override; default is a live Gateway model id
- `PROMO_WEBHOOK_URL` optional Zapier, n8n, or Make endpoint

Add `shp` under Supabase → Project Settings → API → Exposed schemas so the service-role client can call `.schema('shp')`. The schema stays closed to `anon` and `authenticated`.

Apply `supabase/migrations/002_profiles_and_admin.sql` after the initial schema. It adds `shp.profiles`, `shp.outreach_targets`, and `shp.promo_posts`.

Sign-in lives at `/login` and `/register`. Admins use `/admin` for AI sourcing and promotion. Public member pages are `/u/[handle]`.

## Problems CSV

`shp.issues` stores the master-CSV columns (scope, site scope, narrative fields, place, coordinates, tags, related slugs, sources, and a `metadata` jsonb bag).

When `problems-master.csv` is ready:

```bash
npm run import:problems -- problems-master.csv --replace
```

`--replace` deletes existing issues (and rows that cascade from them) before loading. Related slugs become `shp.edges`. Place labels with coordinates become `shp.locations`.
