import { redirect } from "next/navigation";
import { AdminRates } from "@/app/admin/rates/admin-rates";
import { getAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function AdminRatesPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");

  return <AdminRates />;
}
