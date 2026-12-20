export type SalonBranch = 'barber' | 'beauty';

export interface StaffMember {
  id: string;
  branch: SalonBranch;
  name: string;
  roleTitle: string;
  phone?: string;
  status?: 'active' | 'leave' | 'vacation' | 'inactive';
  pin?: string;
}

export type AppointmentStatus = 'confirmed' | 'completed' | 'cancelled';

export interface Appointment {
  id: string;
  branch: SalonBranch;
  clientName: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  serviceDuration: number;
  staffId: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM
  status: AppointmentStatus;
  notes?: string;
}

export type PunchType = 'in' | 'out';

export interface AttendanceRecord {
  id: string;
  staffId: string;
  staffName: string;
  branch: SalonBranch;
  type: PunchType;
  timestamp: string; // ISO string
  date: string; // YYYY-MM-DD
  time: string; // HH:MM:SS
  note?: string;
}

export interface ManagerPins {
  adminPin: string;
  gestorBarberPin: string;
  gestorBeautyPin: string;
}

export type ManagerScope = 'admin' | 'barber' | 'beauty';
