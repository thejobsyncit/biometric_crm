// src/lib/mock-data.ts
import type {
  AttendanceDaily,
  AttendanceRegularization,
  LeaveRequest,
  LeaveType,
  WorkReport,
} from "@/lib/db-types";

export const MOCK_TODAY = "2026-12-15";

// Direct reports of the demo manager (emp-0020). Self-contained until the real data layer exists.
export const MOCK_TEAM = [
  { id: "emp-0014", employeeCode: "EMP-0014", fullName: "Rohit Sharma", designation: "Line Operator" },
  { id: "emp-0019", employeeCode: "EMP-0019", fullName: "Karthik Rajan", designation: "QA Trainee" },
];

// Today's attendance for the manager's direct reports (emp-0014, emp-0019)
export const MOCK_TEAM_ATTENDANCE: (AttendanceDaily & { onBreak: boolean })[] = [
  {
    id: "att-1",
    employeeId: "emp-0014",
    shiftId: null,
    workDate: MOCK_TODAY,
    checkInAt: "2026-12-15T09:02:00",
    checkOutAt: null,
    checkInSource: "biometric",
    checkOutSource: null,
    checkInVerifyMode: "face",
    grossMins: 190,
    breakMins: 15,
    netMins: 175,
    lateByMins: 0,
    status: "present",
    isRegularized: false,
    leaveConflict: false,
    onBreak: true,
  },
  {
    id: "att-2",
    employeeId: "emp-0019",
    shiftId: null,
    workDate: MOCK_TODAY,
    checkInAt: "2026-12-15T09:41:00",
    checkOutAt: null,
    checkInSource: "biometric",
    checkOutSource: null,
    checkInVerifyMode: "fingerprint",
    grossMins: 150,
    breakMins: 0,
    netMins: 150,
    lateByMins: 26,
    status: "present",
    isRegularized: false,
    leaveConflict: false,
    onBreak: false,
  },
];

export const MOCK_LEAVE_TYPES: LeaveType[] = [
  { id: "lt-cl", code: "CL", name: "Casual Leave", isPaid: true, annualQuota: 12 },
  { id: "lt-sl", code: "SL", name: "Sick Leave", isPaid: true, annualQuota: 8 },
  { id: "lt-el", code: "EL", name: "Earned Leave", isPaid: true, annualQuota: 15 },
  { id: "lt-lop", code: "LOP", name: "Loss of Pay", isPaid: false, annualQuota: 0 },
];

export const MOCK_REGULARIZATIONS: AttendanceRegularization[] = [
  {
    id: "reg-1",
    employeeId: "emp-0014",
    workDate: "2026-12-12",
    requestedCheckIn: "2026-12-12T08:58:00",
    requestedCheckOut: "2026-12-12T18:05:00",
    reason: "Gate terminal 01 was offline during shift exit; security register signed.",
    status: "pending",
    reviewerId: null,
    reviewerNote: null,
    createdAt: "2026-12-13T09:15:00",
    reviewedAt: null,
  },
  {
    id: "reg-2",
    employeeId: "emp-0019",
    workDate: "2026-12-14",
    requestedCheckIn: "2026-12-14T09:00:00",
    requestedCheckOut: null,
    reason: "RFID card not recognized at morning entry; punched via supervisor.",
    status: "pending",
    reviewerId: null,
    reviewerNote: null,
    createdAt: "2026-12-14T11:20:00",
    reviewedAt: null,
  },
];

export const MOCK_LEAVE_REQUESTS: LeaveRequest[] = [
  {
    id: "lv-1",
    employeeId: "emp-0014",
    leaveTypeId: "lt-cl",
    fromDate: "2026-12-15",
    toDate: "2026-12-15",
    reason: "Personal errand (punched in at gate instead)",
    status: "approved",
    conflictFlagged: true,
    reviewerId: "emp-0020",
    reviewerNote: "Auto-flagged: employee punched in on approved leave date.",
    createdAt: "2026-12-10T10:00:00",
  },
  {
    id: "lv-2",
    employeeId: "emp-0014",
    leaveTypeId: "lt-el",
    fromDate: "2026-12-24",
    toDate: "2026-12-26",
    reason: "Year-end family travel",
    status: "pending",
    conflictFlagged: false,
    reviewerId: null,
    reviewerNote: null,
    createdAt: "2026-12-14T16:30:00",
  },
  {
    id: "lv-3",
    employeeId: "emp-0019",
    leaveTypeId: "lt-sl",
    fromDate: "2026-12-18",
    toDate: "2026-12-18",
    reason: "Dental appointment in the morning",
    status: "pending",
    conflictFlagged: false,
    reviewerId: null,
    reviewerNote: null,
    createdAt: "2026-12-15T08:10:00",
  },
];

export const MOCK_WORK_REPORTS: WorkReport[] = [
  {
    id: "wr-1",
    employeeId: "emp-0014",
    attendanceId: "att-1",
    reportDate: MOCK_TODAY,
    tasks: [
      { title: "Line A conveyor calibration & morning safety check", hours: 2.5, status: "done" },
      { title: "Batch #408 assembly & QC logging", hours: 3.5, status: "in_progress" },
      { title: "End-of-shift scrap tally", hours: 1.0, status: "planned" },
    ],
    status: "submitted",
    managerComment: null,
    reviewedBy: null,
    submittedAt: "2026-12-15T17:10:00",
  },
  {
    id: "wr-2",
    employeeId: "emp-0019",
    attendanceId: "att-2",
    reportDate: MOCK_TODAY,
    tasks: [
      { title: "Incoming material dimension inspection (Lot 19)", hours: 3.0, status: "done" },
      { title: "Defect sheet entry in CRM", hours: 1.5, status: "done" },
    ],
    status: "pending_after_checkout",
    managerComment: null,
    reviewedBy: null,
    submittedAt: null,
  },
  {
    id: "wr-3",
    employeeId: "emp-0014",
    attendanceId: null,
    reportDate: "2026-12-14",
    tasks: [
      { title: "Completed Batch #407 packing verification", hours: 5.0, status: "done" },
      { title: "Preventive maintenance handover notes", hours: 2.5, status: "done" },
    ],
    status: "reviewed",
    managerComment: "Good turnaround on Batch #407.",
    reviewedBy: "emp-0020",
    submittedAt: "2026-12-14T18:05:00",
  },
];