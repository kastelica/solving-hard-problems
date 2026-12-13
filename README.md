# Solving Hard Problems

Community desk for local problems, ideas, meetings, and chat. Next.js App Router, TypeScript, styled as a warm editorial paper. Data lives in the Supabase `shp` schema when configured, and falls back to a small starter set in the browser when it is not.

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

Add `shp` under Supabase → Project Settings → API → Exposed schemas so the service-role client can call `.schema('shp')`. The schema stays closed to `anon` and `authenticated`.

## Problems CSV

`shp.issues` stores the master-CSV columns (scope, site scope, narrative fields, place, coordinates, tags, related slugs, sources, and a `metadata` jsonb bag).

When `problems-master.csv` is ready:

```bash
npm run import:problems -- problems-master.csv --replace
```

`--replace` deletes existing issues (and rows that cascade from them) before loading. Related slugs become `shp.edges`. Place labels with coordinates become `shp.locations`.
