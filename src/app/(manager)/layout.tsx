import { redirect } from "next/navigation";
import { CustomerPortalShell } from "@/components/layout/CustomerPortalShell";
import { getCustomerSession } from "@/lib/auth/guards";

export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const session = await getCustomerSession();
  if (!session || (session.role !== "manager" && session.role !== "super_admin")) {
    redirect("/login");
  }
  return <CustomerPortalShell session={session}>{children}</CustomerPortalShell>;
}
