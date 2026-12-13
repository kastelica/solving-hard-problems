import { NextResponse } from "next/server";
import { deleteOutreach, listOutreach, saveOutreach, type OutreachStatus } from "@/lib/desk";
import { requireAdminApi } from "../guard";

export const dynamic = "force-dynamic";

const STATUSES: OutreachStatus[] = ["researching", "drafted", "contacted", "replied", "partnered"];

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  return NextResponse.json({ targets: await listOutreach() });
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Missing request." }, { status: 400 });
  const status = STATUSES.includes(body.status) ? body.status : "researching";
  const result = await saveOutreach({
    id: body.id ? Number(body.id) : undefined,
    name: String(body.name || ""),
    category: String(body.category || "local community"),
    scope: body.scope ? String(body.scope) : null,
    contact: body.contact ? String(body.contact) : null,
    status,
    notes: body.notes ? String(body.notes) : null,
    issueId: body.issueId ? Number(body.issueId) : null,
  });
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}

export async function DELETE(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => null);
  const result = await deleteOutreach(Number(body?.id));
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}
