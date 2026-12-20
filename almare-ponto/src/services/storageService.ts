import { AttendanceRecord, PunchType, StaffMember } from '../types';

const RECORDS_KEY = 'almare_ponto_records_v1';
const PINS_KEY = 'almare_ponto_staff_pins_v1';
const EXTRA_STAFF_KEY = 'almare_ponto_extra_staff_v1';

export function loadAttendanceRecords(): AttendanceRecord[] {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAttendanceRecords(records: AttendanceRecord[]): void {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

export function loadStaffPinOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PINS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function saveStaffPinOverrides(pins: Record<string, string>): void {
  localStorage.setItem(PINS_KEY, JSON.stringify(pins));
}

export function loadExtraStaff(): StaffMember[] {
  try {
    const raw = localStorage.getItem(EXTRA_STAFF_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveExtraStaff(staff: StaffMember[]): void {
  localStorage.setItem(EXTRA_STAFF_KEY, JSON.stringify(staff));
}

export function getTodayDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTimeStr(date = new Date()): string {
  return date.toTimeString().slice(0, 8);
}

/**
 * Determina se o próximo registo do funcionário hoje é Entrada ('in') ou Saída ('out').
 */
export function getNextPunchType(staffId: string, records: AttendanceRecord[], dateStr = getTodayDateStr()): PunchType {
  const todayStaffRecords = records
    .filter((r) => r.staffId === staffId && r.date === dateStr)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  if (todayStaffRecords.length === 0) return 'in';
  const last = todayStaffRecords[todayStaffRecords.length - 1];
  return last.type === 'in' ? 'out' : 'in';
}

export function createPunchRecord(staff: StaffMember, records: AttendanceRecord[]): AttendanceRecord {
  const now = new Date();
  const date = getTodayDateStr(now);
  const time = getTimeStr(now);
  const type = getNextPunchType(staff.id, records, date);

  return {
    id: `ponto_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    staffId: staff.id,
    staffName: staff.name,
    branch: staff.branch,
    type,
    timestamp: now.toISOString(),
    date,
    time,
  };
}

export interface DailyStaffSummary {
  staffId: string;
  staffName: string;
  branch: 'barber' | 'beauty';
  date: string;
  firstIn: string;
  lastOut: string;
  punchCount: number;
  totalMinutes: number;
  formattedHours: string;
  isCurrentlyIn: boolean;
}

export function computeDailySummaries(records: AttendanceRecord[]): DailyStaffSummary[] {
  const grouped = new Map<string, AttendanceRecord[]>();

  for (const r of records) {
    const key = `${r.date}__${r.staffId}`;
    const list = grouped.get(key) || [];
    list.push(r);
    grouped.set(key, list);
  }

  const summaries: DailyStaffSummary[] = [];

  for (const [, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const sample = sorted[0];

    let totalMs = 0;
    let openIn: Date | null = null;
    let firstIn = '';
    let lastOut = '';

    for (const rec of sorted) {
      if (rec.type === 'in') {
        if (!firstIn) firstIn = rec.time.slice(0, 5);
        openIn = new Date(rec.timestamp);
      } else if (rec.type === 'out') {
        lastOut = rec.time.slice(0, 5);
        if (openIn) {
          totalMs += Math.max(0, new Date(rec.timestamp).getTime() - openIn.getTime());
          openIn = null;
        }
      }
    }

    const totalMinutes = Math.round(totalMs / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;

    summaries.push({
      staffId: sample.staffId,
      staffName: sample.staffName,
      branch: sample.branch,
      date: sample.date,
      firstIn: firstIn || '—',
      lastOut: lastOut || (openIn ? 'Em curso' : '—'),
      punchCount: sorted.length,
      totalMinutes,
      formattedHours: `${h}h ${String(m).padStart(2, '0')}m`,
      isCurrentlyIn: openIn !== null,
    });
  }

  return summaries.sort((a, b) => b.date.localeCompare(a.date) || a.staffName.localeCompare(b.staffName));
}
