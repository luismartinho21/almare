import React, { useEffect, useState } from 'react';
import {
  AnamneseRecord,
  AppointmentItem,
  AuthSession,
  SalonBranch,
  ServiceItem,
  StaffMember,
} from './types';
import {
  deleteAnamneseRecord,
  fetchSalonContext,
  logoutSession,
  saveAnamneseRecord,
  subscribeToAnamneses,
} from './services/firebaseService';
import { PinGate } from './components/PinGate';
import { RecordsDashboard } from './components/RecordsDashboard';
import { AnamneseFormView } from './components/AnamneseFormView';

export const App: React.FC = () => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [view, setView] = useState<'dashboard' | 'form'>('dashboard');
  const [formBranch, setFormBranch] = useState<SalonBranch>('beauty');
  const [showExitPinModal, setShowExitPinModal] = useState(false);

  const [records, setRecords] = useState<AnamneseRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [servicesList, setServicesList] = useState<ServiceItem[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);

  useEffect(() => {
    if (!session) return;

    fetchSalonContext().then((ctx) => {
      setStaffList(ctx.staff);
      setServicesList(ctx.services);
      setAppointments(ctx.appointments);
    });

    const unsub = subscribeToAnamneses((list) => {
      setRecords(list);
    });

    return () => {
      unsub();
    };
  }, [session]);

  const handleOpenNewForm = (branch: SalonBranch) => {
    setFormBranch(branch);
    setView('form');
  };

  const handleSaveRecord = async (record: AnamneseRecord) => {
    await saveAnamneseRecord(record);
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteAnamneseRecord(id);
  };

  const handleLogout = async () => {
    await logoutSession();
    setSession(null);
    setRecords([]);
    setView('dashboard');
  };

  if (!session) {
    return (
      <PinGate
        mode="login"
        onLoginSuccess={(authSession) => {
          setSession(authSession);
          setView('dashboard');
        }}
      />
    );
  }

  return (
    <>
      {view === 'dashboard' ? (
        <RecordsDashboard
          session={session}
          records={records}
          onNewForm={handleOpenNewForm}
          onDeleteRecord={handleDeleteRecord}
          onLogout={handleLogout}
        />
      ) : (
        <AnamneseFormView
          initialBranch={formBranch}
          defaultStaffName={
            session.role === 'staff' ? session.displayName : ''
          }
          staffList={staffList}
          servicesList={servicesList}
          appointments={appointments}
          createdByRole={session.role}
          onSubmitRecord={handleSaveRecord}
          onRequestExitWithPin={() => setShowExitPinModal(true)}
        />
      )}

      {showExitPinModal && (
        <PinGate
          mode="unlock_exit"
          onUnlockSuccess={() => {
            setShowExitPinModal(false);
            setView('dashboard');
          }}
          onCancelUnlock={() => setShowExitPinModal(false)}
        />
      )}
    </>
  );
};

export default App;
