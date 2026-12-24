import fs from 'node:fs';
import path from 'node:path';
import {
  DailyAttendanceRecord,
  EmployeeRecord,
  INITIAL_ATTENDANCE,
  INITIAL_EMPLOYEES,
  INITIAL_LEAVES,
  INITIAL_SHIFTS,
  INITIAL_UNMAPPED_PUNCHES,
  LeaveItem,
  ShiftPolicy,
  UnmappedPunch,
} from '@/lib/crm-types';

export interface BiometricTerminal {
  id: string;
  name: string;
  location: string;
  ipAddress: string;
  mode: 'Face + Fingerprint' | 'RFID + Fingerprint';
  online: boolean;
  lastSync: string;
}

export interface WorkReportTask {
  id: string;
  title: string;
  hours: number;
  status: 'Completed' | 'In Progress';
}

export interface StoredWorkReport {
  shiftDate: string;
  status: 'Draft' | 'Submitted';
  summary: string;
  tasks: WorkReportTask[];
}

export interface RegularizationRequest {
  id: string;
  employeeCode: string;
  shiftDate: string;
  requestedOut: string;
  reason: string;
  status: 'pending' | 'approved';
  createdAt: string;
}

export interface CrmStoreData {
  employees: EmployeeRecord[];
  passwords: Record<string, string>;
  attendanceByEmployee: Record<string, DailyAttendanceRecord[]>;
  unmappedPunches: UnmappedPunch[];
  leavesByEmployee: Record<string, LeaveItem[]>;
  shifts: ShiftPolicy[];
  workReportsByEmployee: Record<string, StoredWorkReport>;
  regularizations: RegularizationRequest[];
  terminals: BiometricTerminal[];
}

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'crm-store.json');

function createSeedData(): CrmStoreData {
  return {
    employees: structuredClone(INITIAL_EMPLOYEES),
    passwords: {
      'EMP-0001': 'testhr@123',
      'EMP-0014': 'emp@123',
      'EMP-0019': 'temp@123',
      'EMP-0020': 'manager@123',
      'EMP-0021': 'admin@123',
    },
    attendanceByEmployee: {
      'EMP-0014': structuredClone(INITIAL_ATTENDANCE),
    },
    unmappedPunches: structuredClone(INITIAL_UNMAPPED_PUNCHES),
    leavesByEmployee: {
      'EMP-0014': structuredClone(INITIAL_LEAVES),
    },
    shifts: structuredClone(INITIAL_SHIFTS),
    workReportsByEmployee: {
      'EMP-0014': {
        shiftDate: '2026-12-15',
        status: 'Draft',
        summary: '',
        tasks: [
          { id: 't-1', title: 'Assembly Line A sensor calibration', hours: 3.5, status: 'Completed' },
          { id: 't-2', title: 'Batch #42 quality inspection log', hours: 2.0, status: 'In Progress' },
        ],
      },
    },
    regularizations: [],
    terminals: [
      {
        id: 'term-01',
        name: 'Main Gate Terminal 01',
        location: 'Plant Entrance A',
        ipAddress: '192.168.10.21',
        mode: 'Face + Fingerprint',
        online: true,
        lastSync: '2 mins ago',
      },
      {
        id: 'term-02',
        name: 'Shop Floor A Reader',
        location: 'Production Line A',
        ipAddress: '192.168.10.24',
        mode: 'RFID + Fingerprint',
        online: true,
        lastSync: '1 min ago',
      },
    ],
  };
}

let memoryStore: CrmStoreData | null = null;

export function readCrmStore(): CrmStoreData {
  // In Vitest, keep an isolated in-memory store so tests never mutate .data/crm-store.json
  if (process.env.VITEST) {
    if (!memoryStore) {
      memoryStore = createSeedData();
    }
    return memoryStore;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      return JSON.parse(raw) as CrmStoreData;
    }
  } catch {
    // Fall back to fresh seed if file is corrupted
  }

  const seed = createSeedData();
  writeCrmStore(seed);
  return seed;
}

export function writeCrmStore(data: CrmStoreData): void {
  if (process.env.VITEST) {
    memoryStore = data;
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

export function updateCrmStore<T>(updater: (store: CrmStoreData) => T): T {
  const store = readCrmStore();
  const result = updater(store);
  writeCrmStore(store);
  return result;
}
