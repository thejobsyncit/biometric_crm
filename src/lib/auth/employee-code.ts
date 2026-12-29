import { d1All } from "@/lib/db/d1";

async function nextGlobalPrefixedCode(prefix: "CD" | "HR" | "EM"): Promise<string> {
  const rows = await d1All<{ employee_code: string }>(
    `SELECT employee_code FROM employees WHERE UPPER(employee_code) LIKE ?`,
    [`${prefix}%`]
  );
  let maxSeq = 0;
  const rx = new RegExp(`^${prefix}(\\d+)$`, "i");
  for (const r of rows) {
    const m = rx.exec(r.employee_code.trim());
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function generateRoleEmployeeCode(
  role: string,
  _tenantId: string,
  _tenantCode: string
): Promise<string> {
  if (role === "super_admin") {
    return nextGlobalPrefixedCode("CD");
  }
  if (role === "hr_admin") {
    return nextGlobalPrefixedCode("HR");
  }
  return nextGlobalPrefixedCode("EM");
}
