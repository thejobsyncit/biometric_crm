"use client";

import { useEffect, useState } from "react";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: string;
  is_read: number;
  created_at: string;
}

export function NotificationBell({ scope }: { scope: "customer" | "provider" }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);

  async function load() {
    try {
      const res = await fetch(`/api/crm/notifications?scope=${scope}`);
      if (res.ok) {
        const json = (await res.json()) as { notifications: NotificationItem[] };
        setItems(json.notifications ?? []);
      }
    } catch {
      // ignore transient network issues
    }
  }

  useEffect(() => {
    load();
  }, [scope]);

  const unreadCount = items.filter((i) => i.is_read === 0).length;

  async function markAllRead() {
    await fetch("/api/crm/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope }),
    });
    setItems((prev) => prev.map((i) => ({ ...i, is_read: 1 })));
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#071F45] hover:bg-[#F8FAFC]"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#057B95] px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E2E8F0] bg-white p-3 shadow-lg z-40">
          <div className="flex items-center justify-between pb-2 border-b border-[#F1F5F9]">
            <span className="text-xs font-bold text-[#071F45]">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] font-semibold text-[#057B95] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F5F9]">
            {items.length === 0 && (
              <p className="py-5 text-center text-xs text-[#64748B]">No notifications yet.</p>
            )}
            {items.map((n) => (
              <div key={n.id} className={`py-2.5 text-xs ${n.is_read ? "opacity-70" : ""}`}>
                <p className="font-semibold text-[#071F45]">{n.title}</p>
                <p className="text-[#475569] mt-0.5">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
