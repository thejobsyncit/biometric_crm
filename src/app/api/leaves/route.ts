import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/server-auth';
import { LeaveItem } from '@/lib/crm-types';
import { readCrmStore, updateCrmStore } from '@/lib/db/crm-store';

export async function GET() {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';
  const store = readCrmStore();
  const leaves = store.leavesByEmployee[employeeCode] ?? [];
  return NextResponse.json({ leaves });
}

export async function POST(request: Request) {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';

  let body: {
    leaveCode?: 'CL' | 'SL' | 'EL';
    startDate?: string;
    endDate?: string;
    reason?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!body.startDate || !body.endDate) {
    return NextResponse.json({ error: 'startDate and endDate are required.' }, { status: 400 });
  }

  const leaves = updateCrmStore((store) => {
    const existing = store.leavesByEmployee[employeeCode] ?? [];
    const newLeave: LeaveItem = {
      id: `lv-${Date.now()}`,
      leaveCode: body.leaveCode ?? 'CL',
      startDate: body.startDate!,
      endDate: body.endDate!,
      days: 1,
      reason: (body.reason ?? '').trim() || 'Leave request',
      status: 'pending',
      conflictFlagged: false,
    };
    const updated = [newLeave, ...existing];
    store.leavesByEmployee[employeeCode] = updated;
    return updated;
  });

  return NextResponse.json({ leaves }, { status: 201 });
}

export async function PATCH(request: Request) {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';

  let body: { id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: 'Leave id is required.' }, { status: 400 });
  }

  const leaves = updateCrmStore((store) => {
    const existing = store.leavesByEmployee[employeeCode] ?? [];
    const updated = existing.map((lv) =>
      lv.id === body.id ? { ...lv, status: 'cancelled_by_punch' as const, conflictFlagged: false } : lv
    );
    store.leavesByEmployee[employeeCode] = updated;
    return updated;
  });

  return NextResponse.json({ leaves });
}
