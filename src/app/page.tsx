import { redirect } from "next/navigation";
import { getCustomerSession } from "@/lib/auth/guards";
import { CUSTOMER_ROLE_HOME } from "@/lib/types/saas";

export const instant = false;

export default async function HomePage() {
  const session = await getCustomerSession();
  if (session) {
    redirect(
      session.mustChangePassword ? "/reset-password" : CUSTOMER_ROLE_HOME[session.role]
    );
  }
  redirect("/login");
}
