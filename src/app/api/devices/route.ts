import { NextResponse } from 'next/server';
import { BreakPolicy } from '@/lib/crm-types';
import { readCrmStore, updateCrmStore } from '@/lib/db/crm-store';

export async function GET() {
  const store = readCrmStore();
  const punchedInCount = Object.values(store.attendanceByEmployee).filter((rows) =>
    rows.some((r) => r.shiftDate === '2026-12-15' && Boolean(r.checkInAt))
  ).length;
  const leaveConflicts = Object.values(store.leavesByEmployee)
    .flat()
    .filter((l) => l.conflictFlagged).length;

  return NextResponse.json({
    unmappedPunches: store.unmappedPunches,
    terminals: store.terminals,
    shifts: store.shifts,
    employees: store.employees,
    summary: {
      activeEmployees: store.employees.filter((e) => e.isActive).length,
      punchedInToday: Math.max(2, punchedInCount),
      unmappedCount: store.unmappedPunches.length,
      leaveConflicts,
    },
  });
}

export async function POST(request: Request) {
  let body: {
    action?: 'link_punch' | 'toggle_terminal' | 'update_shift_policy';
    punchId?: string;
    employeeId?: string;
    terminalId?: string;
    shiftId?: string;
    breakPolicy?: BreakPolicy;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (body.action === 'link_punch') {
    if (!body.punchId || !body.employeeId) {
      return NextResponse.json({ error: 'punchId and employeeId are required.' }, { status: 400 });
    }

    const result = updateCrmStore((store) => {
      const punch = store.unmappedPunches.find((p) => p.id === body.punchId);
      const emp = store.employees.find((e) => e.id === body.employeeId);
      if (!punch || !emp) return { error: 'Punch or employee not found.' };

      emp.deviceUserId = punch.deviceUserId;
      store.unmappedPunches = store.unmappedPunches.filter((p) => p.id !== punch.id);

      const list = store.attendanceByEmployee[emp.employeeCode] ?? [];
      const todayRow = list.find((r) => r.shiftDate === '2026-12-15');
      if (!todayRow) {
        list.unshift({
          id: `att-${Date.now()}`,
          shiftDate: '2026-12-15',
          checkInAt: punch.capturedAt.split(' ')[1]?.slice(0, 5) ?? '09:00',
          checkOutAt: null,
          verifyMode: punch.verifyMode,
          grossWorkMins: 120,
          totalBreakMins: 0,
          netWorkMins: 120,
          status: 'present',
          breaks: [],
        });
        store.attendanceByEmployee[emp.employeeCode] = list;
      }

      return {
        linked: {
          deviceUserId: punch.deviceUserId,
          deviceName: punch.deviceName,
          employeeLabel: `${emp.employeeCode} — ${emp.fullName}`,
        },
        unmappedPunches: store.unmappedPunches,
      };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }
    return NextResponse.json(result);
  }

  if (body.action === 'toggle_terminal') {
    if (!body.terminalId) {
      return NextResponse.json({ error: 'terminalId is required.' }, { status: 400 });
    }
    const terminals = updateCrmStore((store) => {
      store.terminals = store.terminals.map((t) =>
        t.id === body.terminalId ? { ...t, online: !t.online, lastSync: 'Just now' } : t
      );
      return store.terminals;
    });
    return NextResponse.json({ terminals });
  }

  if (body.action === 'update_shift_policy') {
    if (!body.shiftId || !body.breakPolicy) {
      return NextResponse.json({ error: 'shiftId and breakPolicy are required.' }, { status: 400 });
    }
    const shifts = updateCrmStore((store) => {
      store.shifts = store.shifts.map((s) =>
        s.id === body.shiftId ? { ...s, breakPolicy: body.breakPolicy! } : s
      );
      return store.shifts;
    });
    return NextResponse.json({ shifts });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
