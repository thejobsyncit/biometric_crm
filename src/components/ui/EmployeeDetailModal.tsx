"use client";

export interface EmployeeCardDetails {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  designation?: string | null;
  role: string;
  shiftName?: string;
  deviceUserId?: string | null;
  isActive: boolean;
  createdBy?: string;
  joinedOn?: string | null;
  exitedOn?: string | null;
  exitReason?: string | null;
  exitRemarks?: string | null;
}

export function EmployeeDetailModal({
  employee,
  onClose,
}: {
  employee: EmployeeCardDetails;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#071F45] text-white">
                {employee.employeeCode}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  employee.isActive
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {employee.isActive ? "Active" : "Exited / Terminated"}
              </span>
            </div>
            <h3 className="text-lg font-bold text-[#071F45] mt-2">{employee.fullName}</h3>
            <p className="text-xs text-[#64748B]">{employee.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#64748B] hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <Info label="Department" value={employee.department || "—"} />
          <Info label="Designation" value={employee.designation || "—"} />
          <Info label="CRM Role" value={employee.role.toUpperCase()} />
          <Info label="Biometric Device ID" value={employee.deviceUserId ? `#${employee.deviceUserId}` : "Unassigned"} />
          <Info label="Assigned Shift" value={employee.shiftName || "General Shift"} />
          <Info label="Joined On" value={employee.joinedOn || "—"} />
          <Info label="Created By" value={employee.createdBy || "SYSTEM_BOOTSTRAP"} />
        </div>

        {!employee.isActive && (
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-1.5 text-xs">
            <p className="font-bold text-rose-800 uppercase tracking-wider text-[11px]">
              Exit / Termination Record
            </p>
            <p className="text-[#1E293B]">
              <strong>Exit Type:</strong> {employee.exitReason || "Exited"} ·{" "}
              <strong>Exit Date:</strong> {employee.exitedOn || "—"}
            </p>
            <p className="text-[#334155]">
              <strong>Remarks:</strong> {employee.exitRemarks || "No exit remarks recorded."}
            </p>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-5 h-9 rounded-lg bg-[#057B95] text-white text-xs font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">{label}</p>
      <p className="mt-0.5 font-semibold text-[#071F45] break-words">{value}</p>
    </div>
  );
}
