import { NextResponse } from "next/server";
import { requireCustomerAuth } from "@/lib/auth/guards";
import { d1All, d1Run } from "@/lib/db/d1";
import { getIstDateString } from "@/lib/time/ist";

export async function GET() {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  const isManagerOrAbove = session.role !== "employee";
  const reports = await d1All(
    isManagerOrAbove
      ? `SELECT wr.id, wr.employee_id, e.employee_code, e.full_name, wr.shift_date,
                wr.summary, wr.tasks, wr.status, wr.manager_comment, wr.submitted_at
         FROM work_reports wr
         JOIN employees e ON e.id = wr.employee_id
         WHERE e.tenant_id = ?
         ORDER BY wr.shift_date DESC LIMIT 50`
      : `SELECT id, employee_id, shift_date, summary, tasks, status, manager_comment, submitted_at
         FROM work_reports
         WHERE employee_id = ?
         ORDER BY shift_date DESC LIMIT 30`,
    isManagerOrAbove ? [session.tenantId] : [session.id]
  );

  return NextResponse.json({ reports, report: reports[0] ?? null });
}

export async function POST(request: Request) {
  const auth = await requireCustomerAuth();
  if ("error" in auth) return auth.error;
  const { session } = auth;

  let body: { shiftDate?: string; summary?: string; tasks?: unknown[]; status?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const shiftDate = body.shiftDate || getIstDateString();
  const status = body.status === "submitted" ? "submitted" : "draft";

  await d1Run(
    `INSERT INTO work_reports (employee_id, shift_date, summary, tasks, status, submitted_at)
     VALUES (?, ?, ?, ?, ?, CASE WHEN ? = 'submitted' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END)
     ON CONFLICT(employee_id, shift_date) DO UPDATE SET
       summary = excluded.summary,
       tasks = excluded.tasks,
       status = excluded.status,
       submitted_at = COALESCE(excluded.submitted_at, work_reports.submitted_at),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    [
      session.id,
      shiftDate,
      body.summary ?? "",
      JSON.stringify(body.tasks ?? []),
      status,
      status,
    ]
  );

  return NextResponse.json({ ok: true, shiftDate, status });
}
