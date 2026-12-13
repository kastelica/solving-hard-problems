import { z } from "zod";
import { generateStructured } from "./ai/source";
import { deriveIdeaTitle, fitIdeaTitle, IDEA_TITLE_LIMIT } from "./idea-title";
import { supabaseAdmin } from "./repository";

const COUNT_SQL = `select count(*) as ideas
from shp.posts
where kind = 3
  and coalesce(btrim(short_title), '') = ''
  and char_length(btrim(body)) > ${IDEA_TITLE_LIMIT};`;

type IdeaRow = { id: number; body: string };

function chunks<T>(rows: T[], size: number) {
  const groups: T[][] = [];
  for (let index = 0; index < rows.length; index += size) groups.push(rows.slice(index, index + size));
  return groups;
}

async function titlesFromModel(rows: IdeaRow[]) {
  const schema = z.object({
    titles: z.array(z.object({ id: z.number(), shortTitle: z.string() })),
  });
  const list = rows.map((row) => `${row.id}. ${row.body.replace(/\s+/g, " ").trim()}`).join("\n");
  const output = await generateStructured(
    schema,
    `Write a short title for each community idea below.
Each shortTitle is a headline of at most ${IDEA_TITLE_LIMIT} characters. Do not copy the whole paragraph.
Return one titles entry for every id.
${list}`,
  );
  const titles = new Map<number, string>();
  for (const item of output.titles) {
    const source = rows.find((row) => row.id === Number(item.id));
    const title = fitIdeaTitle(item.shortTitle, source?.body ?? "");
    if (title) titles.set(Number(item.id), title);
  }
  return titles;
}

export async function backfillIdeaShortTitles() {
  const client = supabaseAdmin();
  if (!client) {
    return { configured: false as const, affected: 0, updated: 0, used: "none" as const, sql: COUNT_SQL };
  }
  const shp = client.schema("shp");
  const selected = await shp.from("posts").select("id, body, short_title").eq("kind", 3);
  if (selected.error && /short_title/i.test(selected.error.message)) {
    const plain = await shp.from("posts").select("id, body").eq("kind", 3);
    const affected = (plain.data ?? []).filter((row) => String(row.body ?? "").trim().length > IDEA_TITLE_LIMIT).length;
    return { configured: true as const, needsMigration: true, affected, updated: 0, used: "none" as const, sql: COUNT_SQL, error: selected.error.message };
  }
  if (selected.error) {
    return { configured: true as const, affected: 0, updated: 0, used: "none" as const, sql: COUNT_SQL, error: selected.error.message };
  }
  const rows: IdeaRow[] = (selected.data ?? [])
    .filter((row) => !String(row.short_title ?? "").trim() && String(row.body ?? "").trim().length > IDEA_TITLE_LIMIT)
    .map((row) => ({ id: Number(row.id), body: String(row.body ?? "") }));

  let updated = 0;
  let used: "ai" | "heuristic" | "mixed" = "heuristic";
  let sawModel = false;
  let sawFallback = false;
  for (const group of chunks(rows, 8)) {
    let generated: Map<number, string> | null = null;
    try {
      generated = await titlesFromModel(group);
      if (generated.size) sawModel = true;
    } catch {
      generated = null;
    }
    for (const row of group) {
      const fromModel = generated?.get(row.id);
      if (!fromModel) sawFallback = true;
      const title = fromModel || deriveIdeaTitle(row.body);
      const saved = await shp.from("posts").update({ short_title: title }).eq("id", row.id);
      if (!saved.error) updated += 1;
    }
  }
  if (sawModel && sawFallback) used = "mixed";
  else if (sawModel) used = "ai";
  return { configured: true as const, needsMigration: false, affected: rows.length, updated, used, sql: COUNT_SQL };
}
