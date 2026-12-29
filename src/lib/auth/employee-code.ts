import { d1All } from "@/lib/db/d1";

async function nextGlobalPrefixedCode(prefix: "CD" | "HR"): Promise<string> {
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
  tenantId: string,
  tenantCode: string
): Promise<string> {
  if (role === "super_admin") {
    return nextGlobalPrefixedCode("CD");
  }
  if (role === "hr_admin") {
    return nextGlobalPrefixedCode("HR");
  }
  const existingCodes = await d1All<{ employee_code: string }>(
    `SELECT employee_code FROM employees WHERE tenant_id = ?`,
    [tenantId]
  );
  const prefix = tenantCode.slice(0, 3).toUpperCase() || "EMP";
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${escaped}-(\\d+)$`, "i");
  let maxNum = 100;
  for (const emp of existingCodes) {
    const match = re.exec(emp.employee_code.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}
