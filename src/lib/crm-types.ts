export type UserRole = 'super_admin' | 'hr_admin' | 'manager' | 'employee';
export type VerifyMode = 'rfid' | 'fingerprint' | 'face' | 'web_crm';
export type BreakPolicy = 'disabled' | 'optional' | 'mandatory';

export interface EmployeeRecord {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  role: UserRole;
  shiftName: string;
  deviceUserId: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  createdBy: string;
}

export interface BreakInterval {
  id: string;
  startAt: string;
  endAt: string | null;
  durationMins: number;
  source: 'biometric' | 'web_crm';
}

export interface DailyAttendanceRecord {
  id: string;
  shiftDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  verifyMode: VerifyMode;
  grossWorkMins: number;
  totalBreakMins: number;
  netWorkMins: number;
  status: 'present' | 'half_day' | 'absent' | 'incomplete_punch' | 'leave_conflict';
  breaks: BreakInterval[];
}

export interface UnmappedPunch {
  id: string;
  deviceName: string;
  deviceUserId: string;
  capturedAt: string;
  verifyMode: VerifyMode;
}

export interface LeaveItem {
  id: string;
  leaveCode: 'CL' | 'SL' | 'EL';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'pending' | 'approved' | 'cancelled_by_punch';
  conflictFlagged: boolean;
}

export interface ShiftPolicy {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMins: number;
  breakPolicy: BreakPolicy;
  maxBreakMins: number;
}

export const INITIAL_EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-1',
    employeeCode: 'EMP-0001',
    fullName: 'Ananya Nair',
    email: 'ananya.hr@plantcrm.in',
    department: 'Human Resources',
    role: 'hr_admin',
    shiftName: 'General Shift (09:00 - 18:00)',
    deviceUserId: '101',
    isActive: true,
    mustChangePassword: false,
    createdBy: 'SYSTEM_BOOTSTRAP',
  },
  {
    id: 'emp-2',
    employeeCode: 'EMP-0014',
    fullName: 'Rohit Sharma',
    email: 'rohit.s@plantcrm.in',
    department: 'Production Line A',
    role: 'employee',
    shiftName: 'General Shift (09:00 - 18:00)',
    deviceUserId: '114',
    isActive: true,
    mustChangePassword: false,
    createdBy: 'EMP-0001',
  },
  {
    id: 'emp-3',
    employeeCode: 'EMP-0019',
    fullName: 'Karthik Rajan',
    email: 'karthik.r@plantcrm.in',
    department: 'Quality Assurance',
    role: 'employee',
    shiftName: 'Shift B (14:00 - 22:00)',
    deviceUserId: null,
    isActive: true,
    mustChangePassword: true,
    createdBy: 'EMP-0001',
  },
    {
    id: 'emp-4',
    employeeCode: 'EMP-0020',
    fullName: 'Suresh Menon',
    email: 'suresh.m@plantcrm.in',
    department: 'Production Line A',
    role: 'manager',
    shiftName: 'General Shift (09:00 - 18:00)',
    deviceUserId: '120',
    isActive: true,
    mustChangePassword: false,
    createdBy: 'EMP-0001',
  },
  {
    id: 'emp-5',
    employeeCode: 'EMP-0021',
    fullName: 'Meera Iyer',
    email: 'meera.i@plantcrm.in',
    department: 'Administration',
    role: 'super_admin',
    shiftName: 'General Shift (09:00 - 18:00)',
    deviceUserId: '121',
    isActive: true,
    mustChangePassword: false,
    createdBy: 'SYSTEM_BOOTSTRAP',
  },
];

export const INITIAL_ATTENDANCE: DailyAttendanceRecord[] = [
  {
    id: 'att-today',
    shiftDate: '2026-12-15',
    checkInAt: '08:56 AM',
    checkOutAt: null,
    verifyMode: 'face',
    grossWorkMins: 349,
    totalBreakMins: 25,
    netWorkMins: 324,
    status: 'present',
    breaks: [
      { id: 'brk-1', startAt: '01:05 PM', endAt: '01:30 PM', durationMins: 25, source: 'web_crm' },
    ],
  },
  {
    id: 'att-prev-1',
    shiftDate: '2026-12-14',
    checkInAt: '09:02 AM',
    checkOutAt: '06:08 PM',
    verifyMode: 'rfid',
    grossWorkMins: 546,
    totalBreakMins: 40,
    netWorkMins: 506,
    status: 'present',
    breaks: [
      { id: 'brk-2', startAt: '01:00 PM', endAt: '01:40 PM', durationMins: 40, source: 'biometric' },
    ],
  },
  {
    id: 'att-prev-2',
    shiftDate: '2026-12-12',
    checkInAt: '08:58 AM',
    checkOutAt: null,
    verifyMode: 'fingerprint',
    grossWorkMins: 0,
    totalBreakMins: 0,
    netWorkMins: 0,
    status: 'incomplete_punch',
    breaks: [],
  },
];

export const INITIAL_UNMAPPED_PUNCHES: UnmappedPunch[] = [
  {
    id: 'raw-901',
    deviceName: 'Main Gate Terminal 01',
    deviceUserId: '119',
    capturedAt: '2026-12-15 08:59:12',
    verifyMode: 'fingerprint',
  },
  {
    id: 'raw-902',
    deviceName: 'Shop Floor A Reader',
    deviceUserId: '124',
    capturedAt: '2026-12-15 09:04:45',
    verifyMode: 'rfid',
  },
];

export const INITIAL_LEAVES: LeaveItem[] = [
  {
    id: 'lv-1',
    leaveCode: 'CL',
    startDate: '2026-12-15',
    endDate: '2026-12-15',
    days: 1,
    reason: 'Personal errand (punched in at gate instead)',
    status: 'approved',
    conflictFlagged: true,
  },
  {
    id: 'lv-2',
    leaveCode: 'EL',
    startDate: '2026-12-24',
    endDate: '2026-12-26',
    days: 3,
    reason: 'Year-end family travel',
    status: 'pending',
    conflictFlagged: false,
  },
];

export const INITIAL_SHIFTS: ShiftPolicy[] = [
  {
    id: 'sh-1',
    name: 'General Shift',
    startTime: '09:00',
    endTime: '18:00',
    graceMins: 15,
    breakPolicy: 'optional',
    maxBreakMins: 60,
  },
  {
    id: 'sh-2',
    name: 'Night Production Shift',
    startTime: '22:00',
    endTime: '06:00',
    graceMins: 10,
    breakPolicy: 'mandatory',
    maxBreakMins: 45,
  },
];

/**
 * Generates the next continuous Employee ID (e.g. EMP-0022) across all records
 * including exited/inactive employees so historical IDs are never reused.
 */
export function getNextEmployeeCode(employees: Pick<EmployeeRecord, 'employeeCode'>[]): string {
  let maxNum = 0;
  for (const emp of employees) {
    const match = /^EMP-(\d+)$/i.exec(emp.employeeCode.trim());
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `EMP-${String(maxNum + 1).padStart(4, '0')}`;
}