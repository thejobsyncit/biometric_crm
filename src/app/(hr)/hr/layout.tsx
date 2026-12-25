import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CustomerPortalShell } from "@/components/layout/CustomerPortalShell";
import { getCustomerSession } from "@/lib/auth/guards";

async function HrGate({ children }: { children: React.ReactNode }) {
  const session = await getCustomerSession();
  if (!session || (session.role !== "hr_admin" && session.role !== "super_admin")) {
    redirect("/login");
  }
  return <CustomerPortalShell session={session}>{children}</CustomerPortalShell>;
}

export default function HrLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <HrGate>{children}</HrGate>
    </Suspense>
  );
}
