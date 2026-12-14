import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function AutomationPage() {
  redirect("/admin/ai");
}
