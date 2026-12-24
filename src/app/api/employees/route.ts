import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/server-auth';
import { EmployeeRecord, UserRole } from '@/lib/crm-types';
import { readCrmStore, updateCrmStore } from '@/lib/db/crm-store';

export async function GET() {
  const store = readCrmStore();
  return NextResponse.json({ employees: store.employees });
}

export async function POST(request: Request) {
  const session = await getCurrentSessionUser();
  let body: {
    employeeCode?: string;
    fullName?: string;
    email?: string;
    department?: string;
    role?: UserRole;
    deviceUserId?: string | null;
    tempPassword?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const fullName = (body.fullName ?? '').trim();
  const email = (body.email ?? '').trim();
  if (!fullName || !email) {
    return NextResponse.json({ error: 'Full name and work email are required.' }, { status: 400 });
  }

  const tempPassword = (body.tempPassword ?? '').trim() || 'Welcome@123';

  const result = updateCrmStore((store) => {
    const nextAutoCode = `EMP-${String(store.employees.length + 20).padStart(4, '0')}`;
    const employeeCode = (body.employeeCode ?? '').trim() || nextAutoCode;

    if (store.employees.some((e) => e.employeeCode.toLowerCase() === employeeCode.toLowerCase())) {
      return { error: `Employee ID ${employeeCode} already exists.` };
    }

    const created: EmployeeRecord = {
      id: `emp-${Date.now()}`,
      employeeCode,
      fullName,
      email,
      department: (body.department ?? '').trim() || 'Production Line A',
      role: body.role ?? 'employee',
      shiftName: 'General Shift (09:00 - 18:00)',
      deviceUserId: body.deviceUserId?.trim() || null,
      isActive: true,
      mustChangePassword: true,
      createdBy: session?.employeeCode ?? 'EMP-0001',
    };

    store.employees = [created, ...store.employees];
    store.passwords[employeeCode] = tempPassword;
    return { employee: created, tempPassword, employees: store.employees };
  });

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: 409 });
  }

  return NextResponse.json(result, { status: 201 });
}

export async function PATCH(request: Request) {
  let body: { id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: 'Employee id is required.' }, { status: 400 });
  }

  const updated = updateCrmStore((store) => {
    store.employees = store.employees.map((emp) =>
      emp.id === body.id
        ? {
            ...emp,
            isActive: !emp.isActive,
            deviceUserId: emp.isActive ? null : emp.deviceUserId,
          }
        : emp
    );
    return store.employees;
  });

  return NextResponse.json({ employees: updated });
}
