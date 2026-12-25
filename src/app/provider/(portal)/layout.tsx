import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProviderPortalShell } from "@/components/layout/ProviderPortalShell";
import { getProviderSession } from "@/lib/auth/guards";

async function ProviderPortalGate({ children }: { children: React.ReactNode }) {
  const session = await getProviderSession();
  if (!session) {
    redirect("/provider/login");
  }
  return <ProviderPortalShell session={session}>{children}</ProviderPortalShell>;
}

export default function ProviderPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <ProviderPortalGate>{children}</ProviderPortalGate>
    </Suspense>
  );
}
