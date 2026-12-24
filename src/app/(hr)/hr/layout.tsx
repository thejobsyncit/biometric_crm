import { redirect } from "next/navigation";
import { CustomerPortalShell } from "@/components/layout/CustomerPortalShell";
import { getCustomerSession } from "@/lib/auth/guards";

export default async function HrLayout({ children }: { children: React.ReactNode }) {
  const session = await getCustomerSession();
  if (!session || (session.role !== "hr_admin" && session.role !== "super_admin")) {
    redirect("/login");
  }
  return <CustomerPortalShell session={session}>{children}</CustomerPortalShell>;
}
