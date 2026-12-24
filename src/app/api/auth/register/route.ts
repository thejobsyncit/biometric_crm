import { NextResponse } from "next/server";

// Public self-registration is intentionally disabled in the Multi-Tenant Biometric SaaS Platform.
// Companies are onboarded by the SaaS Platform Admin; employees are provisioned by Company HR / Super Admin.
export async function POST() {
  return NextResponse.json(
    {
      error:
        "Public self-registration is disabled. Employees are created by Company HR/Super Admin; new companies are registered by the SaaS Platform Admin.",
    },
    { status: 403 }
  );
}
