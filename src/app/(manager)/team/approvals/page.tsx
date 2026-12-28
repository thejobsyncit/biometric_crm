"use client";

import { useState } from "react";
import type { ApprovalStatus, AttendanceRegularization, LeaveRequest } from "@/lib/db-types";
import {
  MOCK_LEAVE_REQUESTS,
  MOCK_LEAVE_TYPES,
  MOCK_REGULARIZATIONS,
  MOCK_TEAM,
} from "@/lib/mock-data";
import { formatIstTime } from "@/lib/time/ist";

type Tab = "regularizations" | "leaves";

const STATUS_BADGE: Record<ApprovalStatus, string> = {
  pending: "bg-amber-50 text-amber-800 border border-amber-200",
  approved: "bg-emerald-50 text-[#047857] border border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border border-rose-200",
  cancelled_by_punch: "bg-purple-50 text-purple-800 border border-purple-200",
};

const STATUS_LABEL: Record<ApprovalStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled_by_punch: "Cancelled by Punch",
};

function formatTime(iso: string | null) {
  return formatIstTime(iso);
}

function getEmployee(employeeId: string) {
  return (
    MOCK_TEAM.find((e) => e.id === employeeId) ?? {
      id: employeeId,
      employeeCode: employeeId,
      fullName: employeeId,
      designation: "",
    }
  );
}

function getLeaveType(leaveTypeId: string) {
  return MOCK_LEAVE_TYPES.find((lt) => lt.id === leaveTypeId);
}

export default function TeamApprovalsPage() {
  const [tab, setTab] = useState<Tab>("regularizations");
  const [regularizations, setRegularizations] =
    useState<AttendanceRegularization[]>(MOCK_REGULARIZATIONS);
  const [leaves, setLeaves] = useState<LeaveRequest[]>(MOCK_LEAVE_REQUESTS);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [errorId, setErrorId] = useState<string | null>(null);

  const pendingRegCount = regularizations.filter((r) => r.status === "pending").length;
  const pendingLeaveCount = leaves.filter((l) => l.status === "pending").length;
  const conflictCount = leaves.filter((l) => l.conflictFlagged && l.status === "approved").length;

  function decideRegularization(id: string, status: "approved" | "rejected") {
    const note = (notes[id] ?? "").trim();
    if (!note) {
      setErrorId(id);
      return;
    }
    setErrorId(null);
    setRegularizations((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status,
              reviewerId: "emp-0020",
              reviewerNote: note,
              reviewedAt: new Date().toISOString(),
            }
          : item
      )
    );
  }

  function decideLeave(id: string, status: "approved" | "rejected" | "cancelled_by_punch") {
    const note = (notes[id] ?? "").trim();
    if (!note) {
      setErrorId(id);
      return;
    }
    setErrorId(null);
    setLeaves((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status,
              conflictFlagged: status === "cancelled_by_punch" ? false : item.conflictFlagged,
              reviewerId: "emp-0020",
              reviewerNote: note,
            }
          : item
      )
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Approvals Queue
        </h1>
        <p className="text-[14px] text-[#64748B] mt-1">
          Review missed-punch regularizations, leave requests, and biometric leave conflicts. A reviewer note is required for audit trails.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Pending Regularizations
          </p>
          <p className="mt-1 text-2xl font-bold text-[#071F45] tabular-nums">{pendingRegCount}</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Pending Leave Requests
          </p>
          <p className="mt-1 text-2xl font-bold text-[#057B95] tabular-nums">{pendingLeaveCount}</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Leave-Punch Conflicts
          </p>
          <p className="mt-1 text-2xl font-bold text-purple-700 tabular-nums">{conflictCount}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setTab("regularizations")}
          className={`px-4 py-2.5 text-[13px] font-semibold border-b-2 transition-colors ${
            tab === "regularizations"
              ? "border-[#057B95] text-[#071F45]"
              : "border-transparent text-[#64748B] hover:text-[#071F45]"
          }`}
        >
          Attendance Regularizations ({pendingRegCount})
        </button>
        <button
          type="button"
          onClick={() => setTab("leaves")}
          className={`px-4 py-2.5 text-[13px] font-semibold border-b-2 transition-colors ${
            tab === "leaves"
              ? "border-[#057B95] text-[#071F45]"
              : "border-transparent text-[#64748B] hover:text-[#071F45]"
          }`}
        >
          Leave Requests ({pendingLeaveCount + conflictCount})
        </button>
      </div>

      {/* Tab 1: Regularizations */}
      {tab === "regularizations" && (
        <div className="space-y-4">
          {regularizations.map((item) => {
            const emp = getEmployee(item.employeeId);
            const isPending = item.status === "pending";
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[15px] text-[#071F45]">{emp.fullName}</span>
                      <span className="text-[12px] font-mono text-[#64748B]">
                        {emp.employeeCode}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#475569] mt-1 tabular-nums">
                      Shift Date: <strong className="text-[#071F45]">{item.workDate}</strong> ·
                      Requested In: <strong>{formatTime(item.requestedCheckIn)}</strong> ·
                      Requested Out: <strong>{formatTime(item.requestedCheckOut)}</strong>
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${STATUS_BADGE[item.status]}`}
                  >
                    {STATUS_LABEL[item.status]}
                  </span>
                </div>

                <p className="text-[13px] text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3.5 py-2.5">
                  {item.reason}
                </p>

                {isPending ? (
                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={notes[item.id] ?? ""}
                      onChange={(e) => {
                        setNotes((prev) => ({ ...prev, [item.id]: e.target.value }));
                        if (errorId === item.id) setErrorId(null);
                      }}
                      placeholder="Add mandatory reviewer note (e.g., Verified with gate log)..."
                      className={`flex-1 h-10 rounded-lg border px-3 text-[13px] text-[#1E293B] outline-none focus:border-[#057B95] ${
                        errorId === item.id ? "border-rose-400 bg-rose-50/40" : "border-[#E2E8F0]"
                      }`}
                    />
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => decideRegularization(item.id, "approved")}
                        className="h-10 px-4 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold transition-colors"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => decideRegularization(item.id, "rejected")}
                        className="h-10 px-4 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13px] font-semibold transition-colors"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[12px] text-[#64748B]">
                    Reviewer note: <span className="text-[#1E293B] font-medium">{item.reviewerNote}</span>
                  </p>
                )}

                {errorId === item.id && (
                  <p className="text-[12px] text-rose-600 font-medium">
                    Please enter a reviewer note before approving or rejecting.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Leave Requests */}
      {tab === "leaves" && (
        <div className="space-y-4">
          {leaves.map((item) => {
            const emp = getEmployee(item.employeeId);
            const lt = getLeaveType(item.leaveTypeId);
            const needsAction = item.status === "pending" || (item.conflictFlagged && item.status === "approved");

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[15px] text-[#071F45]">{emp.fullName}</span>
                      <span className="text-[12px] font-mono text-[#64748B]">
                        {emp.employeeCode}
                      </span>
                      {lt && (
                        <span className="px-2 py-0.5 rounded bg-[#F3F4F6] text-[11px] font-semibold text-[#071F45]">
                          {lt.code} · {lt.isPaid ? "Paid" : "Unpaid"}
                        </span>
                      )}
                      {item.conflictFlagged && (
                        <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[11px] font-semibold">
                          Biometric Punch Conflict
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#475569] mt-1 tabular-nums">
                      Dates: <strong className="text-[#071F45]">{item.fromDate}</strong> to{" "}
                      <strong className="text-[#071F45]">{item.toDate}</strong>
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${STATUS_BADGE[item.status]}`}
                  >
                    {STATUS_LABEL[item.status]}
                  </span>
                </div>

                {item.reason && (
                  <p className="text-[13px] text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3.5 py-2.5">
                    {item.reason}
                  </p>
                )}

                {needsAction ? (
                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={notes[item.id] ?? ""}
                      onChange={(e) => {
                        setNotes((prev) => ({ ...prev, [item.id]: e.target.value }));
                        if (errorId === item.id) setErrorId(null);
                      }}
                      placeholder={
                        item.conflictFlagged
                          ? "Note to cancel leave and credit punch..."
                          : "Add reviewer note..."
                      }
                      className={`flex-1 h-10 rounded-lg border px-3 text-[13px] text-[#1E293B] outline-none focus:border-[#057B95] ${
                        errorId === item.id ? "border-rose-400 bg-rose-50/40" : "border-[#E2E8F0]"
                      }`}
                    />
                    <div className="flex gap-2 shrink-0">
                      {item.conflictFlagged ? (
                        <button
                          type="button"
                          onClick={() => decideLeave(item.id, "cancelled_by_punch")}
                          className="h-10 px-4 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[13px] font-semibold transition-colors"
                        >
                          Cancel Leave (Keep Punch)
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => decideLeave(item.id, "approved")}
                            className="h-10 px-4 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold transition-colors"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => decideLeave(item.id, "rejected")}
                            className="h-10 px-4 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13px] font-semibold transition-colors"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  item.reviewerNote && (
                    <p className="text-[12px] text-[#64748B]">
                      Reviewer note:{" "}
                      <span className="text-[#1E293B] font-medium">{item.reviewerNote}</span>
                    </p>
                  )
                )}

                {errorId === item.id && (
                  <p className="text-[12px] text-rose-600 font-medium">
                    Please enter a reviewer note before taking action.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
