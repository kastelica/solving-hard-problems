import { listSubscribers, subscribersCsv } from "@/lib/subscribers";
import { requireAdminApi } from "../../guard";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const listed = await listSubscribers(query, 5000);
  if (!listed.configured) return Response.json({ error: "Supabase is not configured." }, { status: 503 });
  if (listed.error) return Response.json({ error: "Could not export subscribers." }, { status: 500 });
  return new Response(subscribersCsv(listed.rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=subscribers.csv",
    },
  });
}
