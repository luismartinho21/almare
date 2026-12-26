import React, { useEffect, useState } from 'react';
import {
  AnamneseRecord,
  AnamneseTemplate,
  AppointmentItem,
  AuthSession,
  DEFAULT_ANAMNESE_TEMPLATE,
  SalonBranch,
  ServiceItem,
  StaffMember,
} from './types';
import {
  deleteAnamneseRecord,
  fetchSalonContext,
  logoutSession,
  saveAnamneseRecord,
  saveAnamneseTemplate,
  subscribeToAnamneses,
  subscribeToAnamneseTemplate,
} from './services/firebaseService';
import { PinGate } from './components/PinGate';
import { RecordsDashboard } from './components/RecordsDashboard';
import { AnamneseFormView } from './components/AnamneseFormView';
import { QuestionTemplateEditorModal } from './components/QuestionTemplateEditorModal';

export const App: React.FC = () => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [view, setView] = useState<'dashboard' | 'form'>('dashboard');
  const [formBranch, setFormBranch] = useState<SalonBranch>('beauty');
  const [editingRecord, setEditingRecord] = useState<AnamneseRecord | null>(null);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [showExitPinModal, setShowExitPinModal] = useState(false);

  const [template, setTemplate] = useState<AnamneseTemplate>(
    DEFAULT_ANAMNESE_TEMPLATE
  );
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

    const unsubRecords = subscribeToAnamneses((list) => {
      setRecords(list);
    });

    const unsubTemplate = subscribeToAnamneseTemplate((tpl) => {
      setTemplate(tpl);
    });

    return () => {
      unsubRecords();
      unsubTemplate();
    };
  }, [session]);

  const handleOpenNewForm = (branch: SalonBranch) => {
    setEditingRecord(null);
    setFormBranch(branch);
    setView('form');
  };

  const handleEditRecord = (record: AnamneseRecord) => {
    setEditingRecord(record);
    setFormBranch(record.branch);
    setView('form');
  };

  const handleSaveRecord = async (record: AnamneseRecord) => {
    await saveAnamneseRecord(record);
  };

  const handleSaveTemplate = async (updated: AnamneseTemplate) => {
    await saveAnamneseTemplate(updated);
    setTemplate(updated);
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteAnamneseRecord(id);
  };

  const handleLogout = async () => {
    await logoutSession();
    setSession(null);
    setRecords([]);
    setEditingRecord(null);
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
          template={template}
          onNewForm={handleOpenNewForm}
          onEditRecord={handleEditRecord}
          onOpenTemplateEditor={() => setShowTemplateEditor(true)}
          onDeleteRecord={handleDeleteRecord}
          onLogout={handleLogout}
        />
      ) : (
        <AnamneseFormView
          key={editingRecord ? `edit-${editingRecord.id}` : `new-${formBranch}`}
          initialBranch={formBranch}
          defaultStaffName={
            session.role === 'staff' ? session.displayName : ''
          }
          staffList={staffList}
          servicesList={servicesList}
          appointments={appointments}
          template={template}
          editingRecord={editingRecord}
          editorDisplayName={session.displayName}
          createdByRole={session.role}
          onSubmitRecord={handleSaveRecord}
          onCancelEdit={
            editingRecord
              ? () => {
                  setEditingRecord(null);
                  setView('dashboard');
                }
              : undefined
          }
          onRequestExitWithPin={() => setShowExitPinModal(true)}
        />
      )}

      {showTemplateEditor && (
        <QuestionTemplateEditorModal
          session={session}
          template={template}
          onSave={handleSaveTemplate}
          onClose={() => setShowTemplateEditor(false)}
        />
      )}

      {showExitPinModal && (
        <PinGate
          mode="unlock_exit"
          onUnlockSuccess={() => {
            setShowExitPinModal(false);
            setEditingRecord(null);
            setView('dashboard');
          }}
          onCancelUnlock={() => setShowExitPinModal(false)}
        />
      )}
    </>
  );
};

export default App;
