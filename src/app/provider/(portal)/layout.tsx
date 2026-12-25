import { redirect } from "next/navigation";
import { ProviderPortalShell } from "@/components/layout/ProviderPortalShell";
import { getProviderSession } from "@/lib/auth/guards";

export default async function ProviderPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getProviderSession();
  if (!session) {
    redirect("/provider/login");
  }
  return <ProviderPortalShell session={session}>{children}</ProviderPortalShell>;
}
