import { NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/auth/guards";

export async function GET() {
  const user = await getCustomerSession();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user });
}
