import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { inferGeo } from "../lib/geo";

const COLUMNS = [
  "slug", "status", "scope", "site_scope", "region_detail", "category", "tags", "title", "subtitle", "question",
  "urgency", "severity", "impact", "summary", "why_now", "root_causes", "key_facts_and_metrics", "who_is_affected",
  "key_stakeholders", "existing_efforts", "tradeoffs_and_obstacles", "open_questions", "solution_directions",
  "pilot_idea", "success_metric", "risk_note", "connection_note", "place_label", "latitude", "longitude",
  "related_slugs", "source_urls", "curation_notes", "last_reviewed",
] as const;

function parseCsv(text: string) {
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((values) => Object.fromEntries(header.map((key, index) => [key.trim(), values[index]?.trim() ?? ""])));
}

function list(value: string) {
  if (!value) return [];
  return value.split(/[|;]/).map((item) => item.trim()).filter(Boolean);
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const replace = args.includes("--replace");
  const path = args.find((arg) => !arg.startsWith("--"));
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!path) {
    console.error("Usage: npm run import:problems -- <problems-master.csv> [--replace]");
    process.exit(1);
  }
  if (!url || !key) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before importing.");
    process.exit(1);
  }
  const records = parseCsv(readFileSync(path, "utf8"));
  const client = createClient(url, key, { auth: { persistSession: false } });
  const db = client.schema("shp");
  if (replace) {
    const wiped = await db.from("issues").delete().neq("id", 0);
    if (wiped.error) throw wiped.error;
    await db.from("locations").delete().eq("kind", "problem");
  }
  const idBySlug = new Map<string, number>();
  for (const record of records) {
    const row: Record<string, unknown> = { status: record.status || "published" };
    for (const column of COLUMNS) row[column] = record[column] || null;
    row.tags = list(record.tags);
    row.related_slugs = list(record.related_slugs);
    row.source_urls = list(record.source_urls);
    row.urgency = Number(record.urgency || 3);
    row.severity = Number(record.severity || 3);
    row.impact = Number(record.impact || 3);
    row.latitude = record.latitude ? Number(record.latitude) : null;
    row.longitude = record.longitude ? Number(record.longitude) : null;
    row.question = record.question || record.title;
    row.category = record.category || "Society";
    row.scope = record.scope || record.site_scope || "Local";
    const geo = inferGeo({
      scope: String(row.scope),
      siteScope: record.site_scope,
      placeLabel: record.place_label,
      regionDetail: record.region_detail,
    });
    row.geo_level = geo.geoLevel;
    row.city = geo.city;
    row.state = geo.state;
    row.country = geo.country;
    const saved = await db.from("issues").upsert(row, { onConflict: "slug" }).select("id, slug").single();
    if (saved.error || !saved.data) throw saved.error ?? new Error(`Could not save ${record.slug}`);
    idBySlug.set(String(saved.data.slug), Number(saved.data.id));
    if (row.latitude != null && row.longitude != null) {
      await db.from("locations").upsert({
        id: `p${saved.data.id}`,
        label: record.place_label || record.title,
        lat: row.latitude,
        lng: row.longitude,
        kind: "problem",
      });
    }
  }
  if (replace) await db.from("edges").delete().neq("id", 0);
  for (const record of records) {
    const from = idBySlug.get(record.slug);
    if (!from) continue;
    for (const slug of list(record.related_slugs)) {
      const to = idBySlug.get(slug);
      if (!to || to === from) continue;
      await db.from("edges").upsert({ from_issue: from, to_issue: to, reason: record.connection_note || "Related problem" }, { onConflict: "from_issue,to_issue" });
    }
  }
  console.log(`Imported ${records.length} problems${replace ? " after replacing previous issues" : ""}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
