'use client';

import React, { useEffect, useState } from 'react';

interface TaskRow {
  id: string;
  title: string;
  hours: number;
  status: 'Completed' | 'In Progress';
}

export default function EmployeeWorkReportsPage() {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newHours, setNewHours] = useState('1.5');
  const [summary, setSummary] = useState('');
  const [reportStatus, setReportStatus] = useState<'Draft' | 'Submitted'>('Draft');

  useEffect(() => {
    fetch('/api/work-reports')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.report) {
          setTasks(data.report.tasks ?? []);
          setSummary(data.report.summary ?? '');
          setReportStatus(data.report.status ?? 'Draft');
        }
      })
      .catch(() => {});
  }, []);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch('/api/work-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_task',
        title: newTitle,
        hours: Number(newHours) || 1,
      }),
    });
    const data = await res.json();
    if (res.ok && data.report) {
      setTasks(data.report.tasks ?? []);
      setNewTitle('');
    }
  };

  const submitReport = async () => {
    const res = await fetch('/api/work-reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submit_report', summary }),
    });
    const data = await res.json();
    if (res.ok && data.report) {
      setReportStatus(data.report.status);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Daily Work Report (2026-12-15)
          </h2>
          <p className="text-[14px] text-[#64748B] mt-1">
            Auto-unlocked by biometric check-in at <span className="tabular-nums">08:56 AM</span> • Verified Net Shift: <span className="tabular-nums font-semibold text-[#1E293B]">5h 24m</span>
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border ${
            reportStatus === 'Submitted'
              ? 'bg-emerald-50 text-[#047857] border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              reportStatus === 'Submitted' ? 'bg-[#047857]' : 'bg-amber-500'
            }`}
          />
          Status: {reportStatus}
        </span>
      </div>

      {/* Add Task Bar */}
      <form
        onSubmit={addTask}
        className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-wrap gap-3 shadow-xs"
      >
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Task or production milestone completed..."
          className="flex-1 min-w-[240px] h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] placeholder:text-[#64748B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
        />
        <input
          type="number"
          step="0.5"
          value={newHours}
          onChange={(e) => setNewHours(e.target.value)}
          className="w-24 h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] tabular-nums focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
        />
        <button
          type="submit"
          className="h-11 px-5 rounded-lg bg-[#071F45] hover:bg-[#0c2d63] text-white text-[13px] font-semibold transition-colors"
        >
          + Add Task
        </button>
      </form>

      {/* Task List & Summary */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
          <h3
            className="text-[15px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Logged Shift Tasks
          </h3>
          <span className="text-[12px] font-semibold text-[#64748B] tabular-nums">
            {tasks.length} items
          </span>
        </div>

        <ul className="divide-y divide-[#E2E8F0]">
          {tasks.map((task) => (
            <li key={task.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="font-semibold text-[#1E293B]">{task.title}</span>
              <div className="flex items-center gap-2.5">
                <span className="font-mono font-semibold text-[#006D7D] tabular-nums">
                  {task.hours} hrs
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    task.status === 'Completed'
                      ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                      : 'bg-[#F3F4F6] text-[#475569] border border-[#E2E8F0]'
                  }`}
                >
                  {task.status}
                </span>
              </div>
            </li>
          ))}
        </ul>

        <div>
          <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
            Shift Handover Notes
          </label>
          <textarea
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Summarize blockers, machine status, or next-shift notes..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] placeholder:text-[#64748B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors"
          />
        </div>

        <button
          onClick={submitReport}
          className="h-11 px-6 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
        >
          Submit Daily Work Report
        </button>
      </div>
    </div>
  );
}
