import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Appointment, AttendanceRecord, ManagerPins, ManagerScope, SalonBranch, StaffMember } from './types';
import { DEFAULT_MANAGER_PINS, fetchAlmareCloudData } from './services/firebaseService';
import {
  createPunchRecord,
  loadAttendanceRecords,
  loadExtraStaff,
  loadStaffPinOverrides,
  saveAttendanceRecords,
  saveExtraStaff,
  saveStaffPinOverrides,
} from './services/storageService';
import { KioskView } from './components/KioskView';
import { ManagerDashboard } from './components/ManagerDashboard';
import { ManagerPinModal } from './components/ManagerPinModal';

export const App: React.FC = () => {
  const [cloudStaff, setCloudStaff] = useState<StaffMember[]>([]);
  const [extraStaff, setExtraStaff] = useState<StaffMember[]>(() => loadExtraStaff());
  const [pinOverrides, setPinOverrides] = useState<Record<string, string>>(() =>
    loadStaffPinOverrides()
  );
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [managerPins, setManagerPins] = useState<ManagerPins>(DEFAULT_MANAGER_PINS);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [records, setRecords] = useState<AttendanceRecord[]>(() => loadAttendanceRecords());
  const [mode, setMode] = useState<'kiosk' | 'manager'>('kiosk');
  const [managerScope, setManagerScope] = useState<ManagerScope>('admin');
  const [showPinModal, setShowPinModal] = useState(false);

  const syncCloud = useCallback(async () => {
    setSyncing(true);
    const data = await fetchAlmareCloudData();
    setCloudStaff(data.staff);
    setAppointments(data.appointments);
    setManagerPins(data.managerPins);
    setCloudConnected(data.connected);
    setSyncing(false);
  }, []);

  useEffect(() => {
    syncCloud();
  }, [syncCloud]);

  const staffList = useMemo(() => {
    const merged = [...cloudStaff, ...extraStaff];
    return merged.map((s) => ({
      ...s,
      pin: pinOverrides[s.id] !== undefined ? pinOverrides[s.id] : s.pin,
    }));
  }, [cloudStaff, extraStaff, pinOverrides]);

  const handlePunch = (staff: StaffMember): AttendanceRecord => {
    const newRec = createPunchRecord(staff, records);
    const next = [newRec, ...records];
    setRecords(next);
    saveAttendanceRecords(next);
    return newRec;
  };

  const handleUpdateStaffPin = (staffId: string, newPin: string) => {
    const next = { ...pinOverrides, [staffId]: newPin };
    setPinOverrides(next);
    saveStaffPinOverrides(next);
  };

  const handleAddExtraStaff = (
    name: string,
    roleTitle: string,
    branch: SalonBranch,
    pin: string
  ) => {
    const member: StaffMember = {
      id: `local_staff_${Date.now()}`,
      name,
      roleTitle,
      branch,
      pin,
      status: 'active',
    };
    const next = [...extraStaff, member];
    setExtraStaff(next);
    saveExtraStaff(next);
  };

  const handleDeleteRecord = (recordId: string) => {
    const next = records.filter((r) => r.id !== recordId);
    setRecords(next);
    saveAttendanceRecords(next);
  };

  const handleClearRecords = (branch?: SalonBranch) => {
    const next = branch ? records.filter((r) => r.branch !== branch) : [];
    setRecords(next);
    saveAttendanceRecords(next);
  };

  return (
    <>
      {mode === 'kiosk' ? (
        <KioskView
          staffList={staffList}
          records={records}
          onPunch={handlePunch}
          onOpenManager={() => setShowPinModal(true)}
        />
      ) : (
        <ManagerDashboard
          managerScope={managerScope}
          staffList={staffList}
          appointments={appointments}
          records={records}
          cloudConnected={cloudConnected}
          syncing={syncing}
          onSyncCloud={syncCloud}
          onBackToKiosk={() => setMode('kiosk')}
          onUpdateStaffPin={handleUpdateStaffPin}
          onAddExtraStaff={handleAddExtraStaff}
          onDeleteRecord={handleDeleteRecord}
          onClearRecords={handleClearRecords}
        />
      )}

      {showPinModal && (
        <ManagerPinModal
          managerPins={managerPins}
          onSuccess={(scope) => {
            setManagerScope(scope);
            setShowPinModal(false);
            setMode('manager');
            syncCloud();
          }}
          onClose={() => setShowPinModal(false)}
        />
      )}
    </>
  );
};

export default App;
