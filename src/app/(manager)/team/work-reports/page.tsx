"use client";

import { useState } from "react";
import type { WorkReport, WorkReportStatus } from "@/lib/db-types";
import { MOCK_TEAM, MOCK_TEAM_ATTENDANCE, MOCK_WORK_REPORTS } from "@/lib/mock-data";

const REPORT_STATUS_STYLE: Record<WorkReportStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border border-slate-200",
  submitted: "bg-sky-50 text-[#057B95] border border-sky-200",
  pending_after_checkout: "bg-amber-50 text-amber-800 border border-amber-200",
  reviewed: "bg-emerald-50 text-[#047857] border border-emerald-200",
};

const REPORT_STATUS_LABEL: Record<WorkReportStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  pending_after_checkout: "Pending After Checkout",
  reviewed: "Reviewed",
};

const TASK_STATUS_DOT: Record<"planned" | "in_progress" | "done", string> = {
  planned: "bg-slate-400",
  in_progress: "bg-amber-500",
  done: "bg-[#047857]",
};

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

function getNetHours(attendanceId: string | null) {
  if (!attendanceId) return null;
  const att = MOCK_TEAM_ATTENDANCE.find((a) => a.id === attendanceId);
  if (!att) return null;
  return (att.netMins / 60).toFixed(1);
}

export default function TeamWorkReportsPage() {
  const [reports, setReports] = useState<WorkReport[]>(MOCK_WORK_REPORTS);
  const [filter, setFilter] = useState<"all" | WorkReportStatus>("all");
  const [comments, setComments] = useState<Record<string, string>>({});

  const visibleReports =
    filter === "all" ? reports : reports.filter((r) => r.status === filter);

  const submittedCount = reports.filter((r) => r.status === "submitted").length;
  const pendingCount = reports.filter((r) => r.status === "pending_after_checkout").length;
  const reviewedCount = reports.filter((r) => r.status === "reviewed").length;

  function markReviewed(id: string) {
    const comment = (comments[id] ?? "").trim();
    setReports((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status: "reviewed",
              reviewedBy: "emp-0020",
              managerComment: comment || "Reviewed and verified.",
            }
          : r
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
          Output vs. Hours
        </h1>
        <p className="text-[14px] text-[#64748B] mt-1">
          Compare each direct report&apos;s daily task hours against verified biometric shift hours and sign off with feedback.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Ready to Review
          </p>
          <p className="mt-1 text-2xl font-bold text-[#057B95] tabular-nums">{submittedCount}</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Pending After Checkout
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{pendingCount}</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Reviewed
          </p>
          <p className="mt-1 text-2xl font-bold text-[#047857] tabular-nums">{reviewedCount}</p>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(["all", "submitted", "pending_after_checkout", "reviewed"] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors ${
              filter === status
                ? "bg-[#071F45] text-white"
                : "bg-[#F3F4F6] text-[#475569] hover:bg-[#E2E8F0]"
            }`}
          >
            {status === "all" ? "All Reports" : REPORT_STATUS_LABEL[status]}
          </button>
        ))}
      </div>

      {/* Reports List */}
      <div className="space-y-4">
        {visibleReports.length === 0 && (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-[13px] text-[#64748B]">
            No work reports match this filter.
          </div>
        )}

        {visibleReports.map((report) => {
          const emp = getEmployee(report.employeeId);
          const taskHours = report.tasks.reduce((sum, t) => sum + t.hours, 0);
          const biometricHours = getNetHours(report.attendanceId);
          const canReview = report.status === "submitted";

          return (
            <div
              key={report.id}
              className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[15px] text-[#071F45]">{emp.fullName}</span>
                    <span className="text-[12px] font-mono text-[#64748B]">{emp.employeeCode}</span>
                  </div>
                  <p className="text-[13px] text-[#475569] mt-1 tabular-nums">
                    Shift Date: <strong className="text-[#071F45]">{report.reportDate}</strong> ·
                    Logged Tasks: <strong>{taskHours.toFixed(1)}h</strong>
                    {biometricHours !== null && (
                      <>
                        {" "}
                        · Biometric Net: <strong className="text-[#057B95]">{biometricHours}h</strong>
                      </>
                    )}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${REPORT_STATUS_STYLE[report.status]}`}
                >
                  {REPORT_STATUS_LABEL[report.status]}
                </span>
              </div>

              {/* Tasks Table */}
              <div className="rounded-xl border border-[#E2E8F0] overflow-hidden">
                <table className="w-full text-[13px] text-left">
                  <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Task</th>
                      <th className="px-4 py-2 font-semibold w-28">Status</th>
                      <th className="px-4 py-2 font-semibold w-24 text-right">Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {report.tasks.map((task, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 text-[#1E293B]">{task.title}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-1.5 text-[12px] capitalize text-[#475569]">
                            <span className={`w-1.5 h-1.5 rounded-full ${TASK_STATUS_DOT[task.status]}`} />
                            {task.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-[#071F45] tabular-nums">
                          {task.hours.toFixed(1)}h
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Manager Review Action */}
              {canReview ? (
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                  <input
                    type="text"
                    value={comments[report.id] ?? ""}
                    onChange={(e) =>
                      setComments((prev) => ({ ...prev, [report.id]: e.target.value }))
                    }
                    placeholder="Add manager feedback (optional)..."
                    className="flex-1 h-10 rounded-lg border border-[#E2E8F0] px-3 text-[13px] text-[#1E293B] outline-none focus:border-[#057B95]"
                  />
                  <button
                    type="button"
                    onClick={() => markReviewed(report.id)}
                    className="h-10 px-4 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold transition-colors shrink-0"
                  >
                    Mark Reviewed
                  </button>
                </div>
              ) : report.managerComment ? (
                <p className="text-[12px] text-[#64748B]">
                  Manager comment:{" "}
                  <span className="text-[#1E293B] font-medium">{report.managerComment}</span>
                </p>
              ) : (
                <p className="text-[12px] text-amber-700">
                  Awaiting employee submission before manager review.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
