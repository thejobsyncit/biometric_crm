import { NextResponse } from "next/server";
import { getProviderSession } from "@/lib/auth/guards";

export async function GET() {
  const user = await getProviderSession();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user });
}
