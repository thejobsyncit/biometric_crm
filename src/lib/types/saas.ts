// src/lib/types/saas.ts
// Consolidated types for the Two-Application Multi-Tenant Biometric SaaS Platform.

export type CustomerRole = "super_admin" | "hr_admin" | "manager" | "employee";
export type ProviderRole =
  | "platform_admin"
  | "project_manager"
  | "support_engineer"
  | "device_manager";

export type CompanyStatus = "onboarding" | "active" | "inactive" | "suspended";
export type SubscriptionPlan = "starter" | "growth" | "enterprise";
export type SubscriptionStatus = "trial" | "active" | "past_due" | "expired" | "cancelled";
export type DeviceAuthStatus = "pending" | "authorized" | "revoked";
export type TicketStatus = "open" | "in_progress" | "pending" | "resolved" | "closed";
export type TicketPriority = "low" | "medium" | "high" | "critical";
export type TicketCategory =
  | "attendance"
  | "device"
  | "payroll"
  | "onboarding"
  | "technical"
  | "billing"
  | "general";

export interface CustomerSession {
  scope: "customer";
  id: string;
  tenantId: string;
  tenantCode: string;
  companyName: string;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  departmentId: string | null;
  role: CustomerRole;
  mustChangePassword: boolean;
  exp: number;
}

export interface ProviderSession {
  scope: "provider";
  id: string;
  staffCode: string;
  fullName: string;
  email: string;
  role: ProviderRole;
  permissions: Record<string, boolean>;
  exp: number;
}

export interface ManagerPermissions {
  canApproveLeave: boolean;
  canForwardLeaveToHr: boolean;
  canViewDeptReports: boolean;
  canManageEmployees: boolean;
  canManagePayroll: boolean;
  canRegisterBiometric: boolean;
}

export const CUSTOMER_ROLE_HOME: Record<CustomerRole, string> = {
  employee: "/employee",
  manager: "/manager",
  hr_admin: "/hr",
  super_admin: "/company-admin",
};

export const PROVIDER_ROLE_HOME: Record<ProviderRole, string> = {
  platform_admin: "/provider/platform",
  project_manager: "/provider/operations",
  support_engineer: "/provider/support",
  device_manager: "/provider/devices",
};

export const CUSTOMER_ROLE_LABELS: Record<CustomerRole, string> = {
  employee: "Employee",
  manager: "Department Manager",
  hr_admin: "HR Admin",
  super_admin: "Company Super Admin",
};

export const PROVIDER_ROLE_LABELS: Record<ProviderRole, string> = {
  platform_admin: "SaaS Platform Admin",
  project_manager: "CRM Project Manager",
  support_engineer: "Support & Maintenance",
  device_manager: "Device Management",
};
