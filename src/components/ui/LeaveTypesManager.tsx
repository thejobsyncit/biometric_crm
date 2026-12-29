"use client";

import { useEffect, useState } from "react";
import { useActionLock } from "@/lib/hooks/useActionLock";

interface LeaveTypeItem {
  id: string;
  code: string;
  name: string;
  annual_quota: number;
  is_paid: number;
}

export function LeaveTypesManager({ onSaved }: { onSaved?: (msg: string) => void }) {
  const [items, setItems] = useState<LeaveTypeItem[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [quota, setQuota] = useState("12");
  const [isPaid, setIsPaid] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const { isBusy, runLocked } = useActionLock();

  async function load() {
    const res = await fetch("/api/crm/leave-types", {
      cache: "no-store",
      credentials: "include",
    });
    if (res.ok) {
      const json = (await res.json()) as { leaveTypes: LeaveTypeItem[] };
      setItems(json.leaveTypes ?? []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function addLeaveType(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    await runLocked("add-leave-type", async () => {
      const res = await fetch("/api/crm/leave-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          annualQuota: Number(quota || 0),
          isPaid,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) {
        setCode("");
        setName("");
        setQuota("12");
        setIsPaid(true);
        const m = "Company leave type added & employee balances initialized.";
        setMsg(m);
        onSaved?.(m);
        load();
      } else {
        setMsg(json.error ?? "Unable to add leave type.");
      }
    });
  }

  async function saveRow(item: LeaveTypeItem) {
    await runLocked(`save-${item.id}`, async () => {
      const res = await fetch("/api/crm/leave-types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          code: item.code,
          name: item.name,
          annualQuota: item.annual_quota,
          isPaid: item.is_paid === 1,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) {
        const m = `Updated ${item.code} (${item.annual_quota} days/year).`;
        setMsg(m);
        onSaved?.(m);
        load();
      } else {
        setMsg(json.error ?? "Unable to update leave type.");
      }
    });
  }

  async function deleteRow(id: string) {
    await runLocked(`del-${id}`, async () => {
      const res = await fetch(`/api/crm/leave-types?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { error?: string };
      if (res.ok) {
        const m = "Leave type deleted.";
        setMsg(m);
        onSaved?.(m);
        load();
      } else {
        setMsg(json.error ?? "Unable to delete leave type.");
      }
    });
  }

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4">
      <div>
        <h2 className="font-bold text-[15px]">Company Leave Types &amp; Annual Quotas</h2>
        <p className="text-xs text-[#64748B]">
          Customize leave types and annual day limits for your company. Changes sync to employee balances.
        </p>
      </div>

      {msg && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-[#071F45]">
          {msg}
        </div>
      )}

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-[#E2E8F0] p-2.5 text-xs"
          >
            <input
              value={item.code}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((x) => (x.id === item.id ? { ...x, code: e.target.value.toUpperCase() } : x))
                )
              }
              className="sm:col-span-2 h-8 rounded-lg border border-[#E2E8F0] px-2 font-mono font-semibold"
            />
            <input
              value={item.name}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x))
                )
              }
              className="sm:col-span-4 h-8 rounded-lg border border-[#E2E8F0] px-2.5"
            />
            <div className="sm:col-span-2 flex items-center gap-1">
              <input
                type="number"
                min={0}
                step="0.5"
                value={item.annual_quota}
                onChange={(e) =>
                  setItems((prev) =>
                    prev.map((x) =>
                      x.id === item.id ? { ...x, annual_quota: Number(e.target.value || 0) } : x
                    )
                  )
                }
                className="w-full h-8 rounded-lg border border-[#E2E8F0] px-2"
              />
              <span className="text-[#64748B]">d</span>
            </div>
            <label className="sm:col-span-2 flex items-center gap-1.5 font-medium text-[#475569]">
              <input
                type="checkbox"
                checked={item.is_paid === 1}
                onChange={(e) =>
                  setItems((prev) =>
                    prev.map((x) => (x.id === item.id ? { ...x, is_paid: e.target.checked ? 1 : 0 } : x))
                  )
                }
              />
              Paid
            </label>
            <div className="sm:col-span-2 flex gap-1.5 justify-end">
              <button
                type="button"
                disabled={isBusy(`save-${item.id}`)}
                onClick={() => saveRow(item)}
                className="px-2.5 h-8 rounded-lg bg-[#057B95] text-white font-semibold disabled:opacity-50"
              >
                {isBusy(`save-${item.id}`) ? "..." : "Save"}
              </button>
              <button
                type="button"
                disabled={isBusy(`del-${item.id}`)}
                onClick={() => deleteRow(item.id)}
                className="px-2.5 h-8 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold disabled:opacity-50"
              >
                Del
              </button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={addLeaveType} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[#E2E8F0] items-center">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Code (e.g. ML)"
          required
          className="sm:col-span-2 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs font-mono"
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Leave Name (e.g. Maternity Leave)"
          required
          className="sm:col-span-4 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs"
        />
        <input
          type="number"
          min={0}
          step="0.5"
          value={quota}
          onChange={(e) => setQuota(e.target.value)}
          placeholder="Days/yr"
          required
          className="sm:col-span-2 h-9 rounded-lg border border-[#E2E8F0] px-2.5 text-xs"
        />
        <label className="sm:col-span-2 flex items-center gap-1.5 text-xs font-medium text-[#475569]">
          <input type="checkbox" checked={isPaid} onChange={(e) => setIsPaid(e.target.checked)} />
          Paid Leave
        </label>
        <button
          type="submit"
          disabled={isBusy("add-leave-type")}
          className="sm:col-span-2 h-9 rounded-lg bg-[#071F45] text-white text-xs font-semibold disabled:opacity-50"
        >
          {isBusy("add-leave-type") ? "Adding..." : "Add Type"}
        </button>
      </form>
    </div>
  );
}
