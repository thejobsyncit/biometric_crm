import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/server-auth';
import { BreakInterval, DailyAttendanceRecord, VerifyMode } from '@/lib/crm-types';
import { readCrmStore, updateCrmStore } from '@/lib/db/crm-store';

function ensureEmployeeAttendance(
  map: Record<string, DailyAttendanceRecord[]>,
  employeeCode: string
): DailyAttendanceRecord[] {
  if (!map[employeeCode] || map[employeeCode].length === 0) {
    map[employeeCode] = [
      {
        id: `att-${employeeCode}-today`,
        shiftDate: '2026-12-15',
        checkInAt: '09:00 AM',
        checkOutAt: null,
        verifyMode: 'web_crm',
        grossWorkMins: 240,
        totalBreakMins: 0,
        netWorkMins: 240,
        status: 'present',
        breaks: [],
      },
    ];
  }
  return map[employeeCode];
}

export async function GET() {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';
  const store = readCrmStore();
  const records = store.attendanceByEmployee[employeeCode] ?? [
    {
      id: `att-${employeeCode}-today`,
      shiftDate: '2026-12-15',
      checkInAt: '09:00 AM',
      checkOutAt: null,
      verifyMode: 'web_crm' as VerifyMode,
      grossWorkMins: 240,
      totalBreakMins: 0,
      netWorkMins: 240,
      status: 'present' as const,
      breaks: [],
    },
  ];
  const regularizations = store.regularizations.filter((r) => r.employeeCode === employeeCode);

  return NextResponse.json({ employeeCode, records, regularizations });
}

export async function POST(request: Request) {
  const session = await getCurrentSessionUser();
  const employeeCode = session?.employeeCode ?? 'EMP-0014';

  let body: {
    action?: 'toggle_break' | 'biometric_punch' | 'regularize';
    shiftDate?: string;
    requestedOut?: string;
    reason?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (body.action === 'toggle_break') {
    const result = updateCrmStore((store) => {
      const list = ensureEmployeeAttendance(store.attendanceByEmployee, employeeCode);
      const today = list[0];
      const lastBreak = today.breaks[today.breaks.length - 1];
      const currentlyOnBreak = Boolean(lastBreak && lastBreak.endAt === null);

      if (!currentlyOnBreak) {
        const newBreak: BreakInterval = {
          id: `brk-${Date.now()}`,
          startAt: nowTime,
          endAt: null,
          durationMins: 0,
          source: 'web_crm',
        };
        today.breaks.push(newBreak);
      } else {
        lastBreak.endAt = nowTime;
        lastBreak.durationMins = 15;
        today.totalBreakMins = today.breaks.reduce((sum, b) => sum + b.durationMins, 0);
        today.netWorkMins = Math.max(0, today.grossWorkMins - today.totalBreakMins);
      }

      return { today, onBreak: !currentlyOnBreak };
    });

    return NextResponse.json(result);
  }

  if (body.action === 'biometric_punch') {
    const today = updateCrmStore((store) => {
      const list = ensureEmployeeAttendance(store.attendanceByEmployee, employeeCode);
      list[0].checkInAt = nowTime;
      list[0].verifyMode = 'fingerprint';
      list[0].status = 'present';
      return list[0];
    });
    return NextResponse.json({ today, punchedAt: nowTime });
  }

  if (body.action === 'regularize') {
    if (!body.shiftDate || !body.reason?.trim()) {
      return NextResponse.json({ error: 'shiftDate and reason are required.' }, { status: 400 });
    }

    const regularizations = updateCrmStore((store) => {
      store.regularizations.unshift({
        id: `reg-${Date.now()}`,
        employeeCode,
        shiftDate: body.shiftDate!,
        requestedOut: body.requestedOut ?? '18:00',
        reason: body.reason!.trim(),
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      return store.regularizations.filter((r) => r.employeeCode === employeeCode);
    });

    return NextResponse.json({ regularizations }, { status: 201 });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
