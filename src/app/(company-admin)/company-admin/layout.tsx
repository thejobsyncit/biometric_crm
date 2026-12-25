import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CustomerPortalShell } from "@/components/layout/CustomerPortalShell";
import { getCustomerSession } from "@/lib/auth/guards";

async function CompanyAdminGate({ children }: { children: React.ReactNode }) {
  const session = await getCustomerSession();
  if (!session || session.role !== "super_admin") {
    redirect("/login");
  }
  return <CustomerPortalShell session={session}>{children}</CustomerPortalShell>;
}

export default function CompanyAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <CompanyAdminGate>{children}</CompanyAdminGate>
    </Suspense>
  );
}
