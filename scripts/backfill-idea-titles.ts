import { backfillIdeaShortTitles } from "../lib/idea-backfill";

async function main() {
  const result = await backfillIdeaShortTitles();
  console.log(JSON.stringify(result, null, 2));
  if (!result.configured) {
    console.error("Supabase is not configured. Apply supabase/migrations/007_idea_short_title.sql, then run this again.");
    process.exitCode = 1;
  }
}

void main();
