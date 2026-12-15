// src/lib/crm-types.ts
// 1:1 with the PostgreSQL schema (7 enums, 13 tables, 4 roles). camelCase of DB columns.

/* ───────────── ENUMS ───────────── */
export type UserRole = "super_admin" | "hr_admin" | "manager" | "employee";
export type BreakPolicy = "disabled" | "optional" | "mandatory";
export type VerifyMode = "rfid" | "fingerprint" | "face" | "palm" | "pin" | "web_crm" | "unknown";
export type PunchSource = "biometric" | "web_crm" | "manual_regularization";
export type AttendanceStatus =
  | "present" | "half_day" | "absent" | "on_leave"
  | "incomplete_punch" | "leave_conflict" | "weekly_off" | "holiday";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "cancelled_by_punch";
export type WorkReportStatus = "draft" | "submitted" | "pending_after_checkout" | "reviewed";

/** Hardware status codes from the terminal: 0=In, 1=Out, 2=BreakOut, 3=BreakIn */
export type HardwareStatusCode = 0 | 1 | 2 | 3;

/* ───────────── IDENTITY & ADMIN ───────────── */
export interface Shift {
  id: string;
  name: string;
  startTime: string; // "HH:mm"
  endTime: string;
  isOvernight: boolean;
  gracePeriodMins: number;
  fullDayMins: number; // default 480
  halfDayMins: number; // default 240
  breakPolicy: BreakPolicy;
  maxBreakMins: number;
}

export interface Employee {
  id: string;
  employeeCode: string; // EMP-0001
  fullName: string;
  email: string;
  phone: string | null;
  department: string | null;
  designation: string | null;
  role: UserRole;
  managerId: string | null;
  shiftId: string | null;
  mustChangePassword: boolean;
  isActive: boolean;
  createdBy: string | null;
  joinedOn: string; // YYYY-MM-DD
  exitedOn: string | null;
}

/* ───────────── BIOMETRIC HARDWARE ───────────── */
export interface BiometricDevice {
  id: string;
  serialNumber: string;
  deviceName: string;
  locationLabel: string;
  timezone: string;
  allowedIp: string | null;
  commKey: string; // never render in full in the UI
  lastHeartbeatAt: string | null; // ISO
  isActive: boolean;
}

export interface EmployeeDeviceMapping {
  id: string;
  employeeId: string;
  deviceId: string | null; // null = all terminals / global
  deviceUserId: string;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo: string | null; // set when employee exits / slot is reused
}

export interface RawBiometricPunch {
  id: string;
  deviceId: string;
  deviceUserId: string;
  employeeId: string | null; // null = Unmapped Punches Queue
  punchedAt: string; // ISO
  verifyMode: VerifyMode;
  hardwareStatusCode: HardwareStatusCode | null;
  isIgnoredDebounce: boolean;
  rawPayload: Record<string, unknown> | null;
}

/* ───────────── ATTENDANCE & BREAKS ───────────── */
export interface AttendanceDaily {
  id: string;
  employeeId: string;
  shiftId: string | null;
  workDate: string; // YYYY-MM-DD
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInSource: PunchSource | null;
  checkOutSource: PunchSource | null;
  checkInVerifyMode: VerifyMode | null;
  grossMins: number;
  breakMins: number;
  netMins: number;
  lateByMins: number;
  status: AttendanceStatus;
  isRegularized: boolean;
  leaveConflict: boolean;
}

export interface AttendanceBreak {
  id: string;
  attendanceId: string;
  employeeId: string;
  breakStart: string;
  breakEnd: string | null;
  source: PunchSource;
}

export interface AttendanceRegularization {
  id: string;
  employeeId: string;
  workDate: string;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  reason: string;
  status: ApprovalStatus;
  reviewerId: string | null;
  reviewerNote: string | null; // mandatory on approve/reject
  createdAt: string;
  reviewedAt: string | null;
}

/* ───────────── LEAVE & WORK REPORTS ───────────── */
export interface LeaveType {
  id: string;
  code: "CL" | "SL" | "EL" | "LOP" | (string & {});
  name: string;
  isPaid: boolean; // LOP = false
  annualQuota: number;
}

export interface LeaveBalance {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  allocatedDays: number;
  usedDays: number;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  reason: string | null;
  status: ApprovalStatus;
  conflictFlagged: boolean; // punch happened on an approved leave date
  reviewerId: string | null;
  reviewerNote: string | null;
  createdAt: string;
}

export interface WorkReportTask {
  title: string;
  hours: number;
  status: "planned" | "in_progress" | "done";
}

export interface WorkReport {
  id: string;
  employeeId: string;
  attendanceId: string | null;
  reportDate: string;
  tasks: WorkReportTask[];
  status: WorkReportStatus;
  managerComment: string | null;
  reviewedBy: string | null;
  submittedAt: string | null;
}

/* ───────────── GOVERNANCE ───────────── */
export type AuditAction =
  | "CREATE_EMPLOYEE_ID"
  | "OVERRIDE_ATTENDANCE"
  | "LINK_HARDWARE_ID"
  | "ROLE_CHANGE"
  | "FORCE_PASSWORD_RESET"
  | "DEVICE_REGISTER"
  | "DEVICE_DISABLE"
  | (string & {});

export interface AuditLog {
  id: string;
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  createdAt: string;
}

/* ───────────── UI HELPERS ───────────── */
export const ATTENDANCE_STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: "Present",
  half_day: "Half Day",
  absent: "Absent",
  on_leave: "On Leave",
  incomplete_punch: "Incomplete Punch",
  leave_conflict: "Leave Conflict",
  weekly_off: "Weekly Off",
  holiday: "Holiday",
};

export const ATTENDANCE_STATUS_STYLE: Record<AttendanceStatus, string> = {
  present: "bg-green-100 text-green-800",
  half_day: "bg-yellow-100 text-yellow-800",
  absent: "bg-red-100 text-red-800",
  on_leave: "bg-blue-100 text-blue-800",
  incomplete_punch: "bg-orange-100 text-orange-800",
  leave_conflict: "bg-purple-100 text-purple-800",
  weekly_off: "bg-zinc-100 text-zinc-700",
  holiday: "bg-teal-100 text-teal-800",
};

export const HARDWARE_STATUS_LABEL: Record<HardwareStatusCode, string> = {
  0: "Check In",
  1: "Check Out",
  2: "Break Out",
  3: "Break In",
};

/* ───────────── DEMO DATA (replace with DB later) ───────────── */
// Passwords for these accounts live in DEMO_PASSWORDS in src/lib/auth/session.ts
export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: "emp-0001", employeeCode: "EMP-0001", fullName: "Demo HR Admin",
    email: "hr@demo.local", phone: null, department: "Human Resources", designation: "HR Manager",
    role: "hr_admin", managerId: null, shiftId: null,
    mustChangePassword: false, isActive: true, createdBy: null,
    joinedOn: "2025-01-01", exitedOn: null,
  },
  {
    id: "emp-0014", employeeCode: "EMP-0014", fullName: "Demo Employee",
    email: "employee@demo.local", phone: null, department: "Operations", designation: "Executive",
    role: "employee", managerId: "emp-0020", shiftId: null,
    mustChangePassword: false, isActive: true, createdBy: "emp-0001",
    joinedOn: "2025-03-01", exitedOn: null,
  },
  {
    id: "emp-0019", employeeCode: "EMP-0019", fullName: "Demo New Joiner",
    email: "newjoiner@demo.local", phone: null, department: "Operations", designation: "Trainee",
    role: "employee", managerId: "emp-0020", shiftId: null,
    mustChangePassword: true, isActive: true, createdBy: "emp-0001",
    joinedOn: "2025-06-01", exitedOn: null,
  },
  {
    id: "emp-0020", employeeCode: "EMP-0020", fullName: "Demo Manager",
    email: "manager@demo.local", phone: null, department: "Operations", designation: "Team Lead",
    role: "manager", managerId: null, shiftId: null,
    mustChangePassword: false, isActive: true, createdBy: "emp-0001",
    joinedOn: "2025-01-15", exitedOn: null,
  },
  {
    id: "emp-0021", employeeCode: "EMP-0021", fullName: "Demo Super Admin",
    email: "admin@demo.local", phone: null, department: "Administration", designation: "Administrator",
    role: "super_admin", managerId: null, shiftId: null,
    mustChangePassword: false, isActive: true, createdBy: null,
    joinedOn: "2025-01-01", exitedOn: null,
  },
];