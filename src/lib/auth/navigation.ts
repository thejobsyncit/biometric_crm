import { UserRole } from '@/lib/crm-types';

export interface SessionUser {
    id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    department: string;
    role: UserRole;
    mustChangePassword: boolean;
}

export interface NavItem {
    href: string;
    label: string;
    badge?: string;
    comingSoon?: boolean;
}

export const SESSION_COOKIE_NAME = 'gjs_session';

// Manager home (/team/live-board) exists now. Admin pages are not built yet.
const HAS_MANAGER_PAGES = true;
const HAS_ADMIN_PAGES = false;
// Flip these as each manager page gets built
const HAS_MANAGER_APPROVALS = true;
const HAS_MANAGER_WORK_REPORTS = true;

export function getRoleHomeRoute(role: UserRole): string {
    switch (role) {
        case 'employee':
            return '/employee';
        case 'hr_admin':
            return '/hr';
        case 'manager':
            return HAS_MANAGER_PAGES ? '/team/live-board' : '/hr';
        case 'super_admin':
            return HAS_ADMIN_PAGES ? '/admin/devices' : '/hr';
        default:
            return '/login';
    }
}

export function getPostLoginRoute(user: SessionUser): string {
    if (user.mustChangePassword) {
        return '/reset-password';
    }
    return getRoleHomeRoute(user.role);
}

export const ROLE_SIDEBAR_NAV: Record<UserRole, NavItem[]> = {
    employee: [
        { href: '/employee', label: 'Live Dashboard' },
        { href: '/employee/attendance', label: 'Attendance & Breaks' },
        { href: '/employee/leaves', label: 'Leaves & Conflicts' },
        { href: '/employee/work-reports', label: 'Daily Work Report' },
    ],
    hr_admin: [
        { href: '/hr', label: 'Attendance & Unmapped Queue' },
        { href: '/hr/employees', label: 'Employee IDs & Devices' },
        { href: '/hr/policies', label: 'Shifts & Break Policies' },
        { href: '/hr/payroll', label: 'Payroll & Muster Export' },
    ],
        manager: [
        { href: '/team/live-board', label: 'Live Floor Board' },
        { href: '/team/approvals', label: 'Approvals Queue', comingSoon: !HAS_MANAGER_APPROVALS },
        { href: '/team/work-reports', label: 'Output vs. Hours', comingSoon: !HAS_MANAGER_WORK_REPORTS },
    ],
    super_admin: [
        { href: '/hr', label: 'Attendance Master' },
        { href: '/hr/employees', label: 'Employee IDs & Devices' },
        { href: '/hr/policies', label: 'Shifts & Break Policies' },
        { href: '/hr/payroll', label: 'Payroll & Muster Export' },
        { href: '/admin/devices', label: 'Terminal Fleet', comingSoon: !HAS_ADMIN_PAGES },
    ],
};

// Defines which URL prefixes each role is permitted to visit
export const ROLE_ALLOWED_PREFIXES: Record<UserRole, string[]> = {
    employee: ['/employee'],
    hr_admin: ['/hr', '/employee'],
    manager: HAS_MANAGER_PAGES ? ['/team', '/employee'] : ['/hr', '/employee'],
    super_admin: ['/hr', '/employee', ...(HAS_ADMIN_PAGES ? ['/admin'] : []), ...(HAS_MANAGER_PAGES ? ['/team'] : [])],
};

export function isPathAllowedForRole(role: UserRole, pathname: string): boolean {
    const allowed = ROLE_ALLOWED_PREFIXES[role] || [];
    return allowed.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}