import { spawnSync } from "node:child_process";

console.log("Starter problems ship with the app for local preview.");
console.log("When problems-master.csv is ready, replace them with:");
console.log("  npm run import:problems -- problems-master.csv --replace");
const child = spawnSync("npx", ["tsx", "scripts/import-problems-csv.ts", "--help"], { stdio: "inherit" });
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set, so nothing was written.");
  process.exit(0);
}
process.exit(child.status ?? 0);
