import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/server-auth';
import { readCrmStore, StoredWorkReport, updateCrmStore } from '@/lib/db/crm-store';

function defaultReport(): StoredWorkReport {
  return {
    shiftDate: '2026-12-15',
    status: 'Draft',
    summary: '',
    tasks: [],
  };
}

export async function GET() {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';
  const store = readCrmStore();
  const report = store.workReportsByEmployee[employeeCode] ?? defaultReport();
  return NextResponse.json({ report });
}

export async function POST(request: Request) {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';

  let body: {
    action?: 'add_task' | 'submit_report';
    title?: string;
    hours?: number;
    summary?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const report = updateCrmStore((store) => {
    const current = store.workReportsByEmployee[employeeCode] ?? defaultReport();

    if (body.action === 'add_task' && body.title?.trim()) {
      current.tasks.push({
        id: `t-${Date.now()}`,
        title: body.title.trim(),
        hours: Number(body.hours) || 1,
        status: 'Completed',
      });
    } else if (body.action === 'submit_report') {
      if (typeof body.summary === 'string') {
        current.summary = body.summary;
      }
      current.status = 'Submitted';
    }

    store.workReportsByEmployee[employeeCode] = current;
    return current;
  });

  return NextResponse.json({ report });
}
