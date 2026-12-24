import { NextResponse } from "next/server";
import { d1First, isD1Configured } from "@/lib/db/d1";

export async function GET() {
  if (!isD1Configured()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Cloudflare D1 env vars not configured. Add CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and CLOUDFLARE_API_TOKEN to .env.local.",
      },
      { status: 500 }
    );
  }

  try {
    const row = await d1First<{ count: number }>(
      "SELECT COUNT(*) AS count FROM employees"
    );
    return NextResponse.json({
      ok: true,
      database: "cloudflare-d1",
      employeesCount: row?.count ?? 0,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unknown D1 error",
      },
      { status: 500 }
    );
  }
}
