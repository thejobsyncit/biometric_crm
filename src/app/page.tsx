import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-md p-8 space-y-6">
        <div>
          <p className="text-xs uppercase tracking-wider font-bold text-[#057B95]">
            Industrial Attendance & CRM
          </p>
          <h1 className="text-2xl font-bold text-[#071F45] mt-1">
            Select Role Workspace
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Employee IDs are issued exclusively by HR/Super Admin.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            href="/employee"
            className="border border-slate-200 hover:border-[#057B95] rounded-md p-4 transition block"
          >
            <p className="font-bold text-[#071F45]">Employee Portal</p>
            <p className="text-xs text-slate-500 mt-1">
              Live punch status, optional break toggle, leave conflicts & work report.
            </p>
          </Link>

          <Link
            href="/hr"
            className="border border-slate-200 hover:border-[#057B95] rounded-md p-4 transition block"
          >
            <p className="font-bold text-[#071F45]">HR Admin Portal</p>
            <p className="text-xs text-slate-500 mt-1">
              Issue Employee IDs, link unmapped device scans, policies & payroll CSV.
            </p>
          </Link>
        </div>

        <div className="pt-2 border-t border-slate-100 text-center">
          <Link
            href="/login"
            className="text-xs font-semibold text-[#057B95] hover:underline"
          >
            Go to Sign In page →
          </Link>
        </div>
      </div>
    </main>
  );
}