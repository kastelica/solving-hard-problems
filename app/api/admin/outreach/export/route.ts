import { outreachCsv, listOutreach } from "@/lib/desk";
import { requireAdminApi } from "../../guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const csv = outreachCsv(await listOutreach());
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=outreach-targets.csv",
    },
  });
}
