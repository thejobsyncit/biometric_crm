import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CustomerPortalShell } from "@/components/layout/CustomerPortalShell";
import { getCustomerSession } from "@/lib/auth/guards";

async function EmployeeGate({ children }: { children: React.ReactNode }) {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  return <CustomerPortalShell session={session}>{children}</CustomerPortalShell>;
}

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <EmployeeGate>{children}</EmployeeGate>
    </Suspense>
  );
}
