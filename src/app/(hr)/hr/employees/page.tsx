'use client';

import React, { useEffect, useState } from 'react';
import { EmployeeRecord, getNextEmployeeCode, INITIAL_EMPLOYEES, UserRole } from '@/lib/crm-types';

export default function HrEmployeesProvisioningPage() {
  const [employees, setEmployees] = useState<EmployeeRecord[]>(INITIAL_EMPLOYEES);
  const [serverNextCode, setServerNextCode] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Production Line A');
  const [role, setRole] = useState<UserRole>('employee');
  const [payType, setPayType] = useState<'full_time' | 'intern'>('full_time');
  const [monthlySalary, setMonthlySalary] = useState('25000');
  const [deviceUserId, setDeviceUserId] = useState('');
  const [tempPassword, setTempPassword] = useState('Welcome@123');
  const [createdNotice, setCreatedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/employees')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.employees)) setEmployees(data.employees);
        if (typeof data?.nextAutoCode === 'string') setServerNextCode(data.nextAutoCode);
      })
      .catch(() => {});
  }, []);

  const nextAutoCode = serverNextCode ?? getNextEmployeeCode(employees);

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) return;
    setCreatedNotice(null);
    setErrorMsg(null);

    const res = await fetch('/api/employees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: fullName.trim(),
        email: email.trim(),
        department,
        role,
        payType,
        monthlySalary: Number(monthlySalary || (payType === 'intern' ? 7000 : 25000)),
        deviceUserId: deviceUserId.trim() || null,
        tempPassword: tempPassword.trim() || 'Welcome@123',
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error ?? 'Unable to create employee.');
      return;
    }

    if (Array.isArray(data.employees)) {
      setEmployees(data.employees);
      const refreshRes = await fetch('/api/employees');
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        if (typeof refreshData?.nextAutoCode === 'string') {
          setServerNextCode(refreshData.nextAutoCode);
        }
      }
    }
    setCreatedNotice(
      `Issued ${data.employee.employeeCode} (${data.employee.fullName}) • Temp password: ${data.tempPassword}`
    );
    setFullName('');
    setEmail('');
    setDeviceUserId('');
    setTempPassword('Welcome@123');
  };

  const toggleActiveStatus = async (id: string) => {
    const res = await fetch('/api/employees', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.employees)) {
      setEmployees(data.employees);
    }
  };

  const inputClass =
    'w-full h-11 px-3.5 rounded-lg bg-[#F3F4F6] border border-transparent text-[14px] font-medium text-[#1E293B] placeholder:text-[#64748B] focus:bg-white focus:border-[#057B95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95]/20 transition-colors';

  return (
    <div className="space-y-6">
      <div>
        <h2
          className="text-[26px] leading-tight font-bold tracking-tight text-[#071F45]"
          style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
        >
          Employee ID &amp; Biometric Badge Provisioning
        </h2>
        <p className="text-[14px] text-[#64748B] mt-1">
          Public registration is disabled. Only HR/Super Admins can issue Employee IDs and bind hardware slots.
        </p>
      </div>

      {/* Create Employee ID Form */}
      <form
        onSubmit={handleCreateEmployee}
        className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
          <h3
            className="text-[15px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Issue New Employee ID
          </h3>
          <span className="px-2.5 py-1 rounded-full bg-[#F3F4F6] text-[12px] font-semibold font-mono text-[#006D7D] tabular-nums">
            Next Auto ID: {nextAutoCode}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Employee ID (System Generated)
            </label>
            <input
              type="text"
              value={nextAutoCode}
              readOnly
              aria-readonly="true"
              className={`${inputClass} font-mono text-[#006D7D] cursor-not-allowed`}
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Vikram Menon"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Work Email *
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vikram.m@plantcrm.in"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Department
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              CRM Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className={inputClass}
            >
              <option value="employee">Employee</option>
              <option value="manager">Manager / Shift Supervisor</option>
              <option value="hr_admin">HR Admin</option>
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Employment Type
            </label>
            <select
              value={payType}
              onChange={(e) => {
                const next = e.target.value as 'full_time' | 'intern';
                setPayType(next);
                setMonthlySalary(next === 'intern' ? '7000' : '25000');
              }}
              className={inputClass}
            >
              <option value="full_time">Full-Time (CTC + PF/ESI/PT)</option>
              <option value="intern">Intern (Stipend, ₹0 Statutory)</option>
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              {payType === 'intern' ? 'Monthly Stipend (₹)' : 'Monthly CTC (₹)'}
            </label>
            <input
              type="number"
              min={0}
              value={monthlySalary}
              onChange={(e) => setMonthlySalary(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Biometric Machine User ID
            </label>
            <input
              type="text"
              value={deviceUserId}
              onChange={(e) => setDeviceUserId(e.target.value)}
              placeholder="e.g., 125"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div>
            <label className="block text-[13px] font-semibold text-[#071F45] mb-1.5">
              Temporary Password *
            </label>
            <input
              type="text"
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="Welcome@123"
              className={`${inputClass} font-mono`}
              required
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        {createdNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-medium text-[#047857]">
            {createdNotice}
          </div>
        )}

        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-[#64748B]">
            Temporary passwords require reset on first login.
          </p>
          <button
            type="submit"
            className="h-11 px-5 rounded-lg bg-[#057B95] hover:bg-[#04667C] text-white text-[13px] font-semibold tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-[#057B95] focus-visible:ring-offset-2 transition-colors"
          >
            Create Employee ID &amp; Issue Temp Credentials
          </button>
        </div>
      </form>

      {/* Employee Directory */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3
            className="text-[15px] font-bold text-[#071F45]"
            style={{ fontFamily: 'var(--font-plus-jakarta), "Plus Jakarta Sans", sans-serif' }}
          >
            Issued Employee Directory
          </h3>
          <span className="text-[12px] font-semibold text-[#64748B] tabular-nums">
            {employees.length} total
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-3 font-semibold">Employee ID</th>
                <th className="px-5 py-3 font-semibold">Name &amp; Email</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Device ID</th>
                <th className="px-5 py-3 font-semibold">Created By</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-[#F8FAFC]/60 transition-colors">
                  <td className="px-5 py-3.5 font-mono font-bold text-[#071F45] tabular-nums">
                    {emp.employeeCode}
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-[#1E293B]">{emp.fullName}</p>
                    <p className="text-[12px] text-[#64748B]">{emp.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                      {emp.role}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[#006D7D] tabular-nums">
                    {emp.deviceUserId ? `#${emp.deviceUserId}` : 'Unassigned'}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[12px] text-[#64748B] tabular-nums">
                    {emp.createdBy}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        emp.isActive
                          ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                          : 'bg-[#F3F4F6] text-[#64748B] border border-[#E2E8F0]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          emp.isActive ? 'bg-[#047857]' : 'bg-[#64748B]'
                        }`}
                      />
                      {emp.isActive ? 'Active' : 'Exited'}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      onClick={() => toggleActiveStatus(emp.id)}
                      className={`text-[12px] font-semibold hover:underline ${
                        emp.isActive ? 'text-rose-600' : 'text-[#057B95]'
                      }`}
                    >
                      {emp.isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
