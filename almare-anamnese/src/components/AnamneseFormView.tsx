import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Sparkles,
  Scissors,
  HeartPulse,
  ShieldCheck,
  CalendarClock,
  RefreshCw,
} from 'lucide-react';
import {
  AnamneseQuestionConfig,
  AnamneseRecord,
  AnamneseTemplate,
  AppointmentItem,
  BarberAnamneseSection,
  BeautyAnamneseSection,
  DynamicAnswerValue,
  extractAnswersFromRecord,
  GeneralHealthSection,
  SalonBranch,
  ServiceItem,
  StaffMember,
} from '../types';
import { SignaturePad } from './SignaturePad';

interface AnamneseFormViewProps {
  initialBranch: SalonBranch;
  defaultStaffName: string;
  staffList: StaffMember[];
  servicesList: ServiceItem[];
  appointments: AppointmentItem[];
  template: AnamneseTemplate;
  editingRecord?: AnamneseRecord | null;
  editorDisplayName?: string;
  createdByRole: string;
  onSubmitRecord: (record: AnamneseRecord) => Promise<void>;
  onCancelEdit?: () => void;
  onRequestExitWithPin: () => void;
}

interface YesNoRowProps {
  label: string;
  value: boolean;
  onChange: (val: boolean) => void;
  withDetail?: boolean;
  detailPlaceholder?: string;
  detailValue?: string;
  onDetailChange?: (text: string) => void;
}

const YesNoQuestion: React.FC<YesNoRowProps> = ({
  label,
  value,
  onChange,
  withDetail = false,
  detailPlaceholder = 'Especifique por favor...',
  detailValue = '',
  onDetailChange,
}) => {
  return (
    <div className={`q-card ${value ? 'yes-active' : ''}`}>
      <div className="q-top">
        <span className="q-text">{label}</span>
        <div className="yn-group">
          <button
            type="button"
            className={`yn-btn yes ${value ? 'selected' : ''}`}
            onClick={() => onChange(true)}
          >
            Sim
          </button>
          <button
            type="button"
            className={`yn-btn no ${!value ? 'selected' : ''}`}
            onClick={() => onChange(false)}
          >
            Não
          </button>
        </div>
      </div>

      {withDetail && value && (
        <div className="q-detail-wrap">
          <input
            type="text"
            className="form-input detail-input"
            placeholder={detailPlaceholder}
            value={detailValue}
            onChange={(e) => onDetailChange?.(e.target.value)}
          />
        </div>
      )}
    </div>
  );
};

export const AnamneseFormView: React.FC<AnamneseFormViewProps> = ({
  initialBranch,
  defaultStaffName,
  staffList,
  servicesList,
  appointments,
  template,
  editingRecord = null,
  editorDisplayName = '',
  createdByRole,
  onSubmitRecord,
  onCancelEdit,
  onRequestExitWithPin,
}) => {
  const isEditing = Boolean(editingRecord);

  const [branch, setBranch] = useState<SalonBranch>(
    editingRecord ? editingRecord.branch : initialBranch
  );
  const [clientModeLocked, setClientModeLocked] = useState(false);

  // 1. Identificação & Serviço
  const [clientName, setClientName] = useState(editingRecord?.clientName || '');
  const [clientPhone, setClientPhone] = useState(editingRecord?.clientPhone || '');
  const [staffName, setStaffName] = useState(
    editingRecord?.staffName || defaultStaffName
  );
  const [serviceName, setServiceName] = useState(editingRecord?.serviceName || '');
  const [selectedAppointmentId, setSelectedAppointmentId] = useState(
    editingRecord?.appointmentId || ''
  );

  // Respostas unificadas por ID de questão
  const [answersMap, setAnswersMap] = useState<Record<string, DynamicAnswerValue>>(
    () => (editingRecord ? extractAnswersFromRecord(editingRecord) : {})
  );

  const [notes, setNotes] = useState(editingRecord?.notes || '');
  const [consentAccepted, setConsentAccepted] = useState<boolean>(
    editingRecord ? Boolean(editingRecord.consentAccepted) : false
  );
  const [replaceSignature, setReplaceSignature] = useState<boolean>(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(
    editingRecord?.signatureDataUrl || null
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedDone, setSubmittedDone] = useState(false);

  const isBeauty = branch === 'beauty';

  // Questões ativas para esta ficha (se estiver a editar uma ficha existente, junta o snapshot dela + novas questões ativas)
  const activeQuestions = useMemo<AnamneseQuestionConfig[]>(() => {
    const baseList =
      editingRecord?.questionSnapshot && editingRecord.questionSnapshot.length > 0
        ? [
            ...editingRecord.questionSnapshot,
            ...template.questions.filter(
              (tq) =>
                tq.enabled &&
                !editingRecord.questionSnapshot!.some((sq) => sq.id === tq.id)
            ),
          ]
        : template.questions;

    return baseList.filter(
      (q) => q.enabled !== false && (q.scope === 'both' || q.scope === branch)
    );
  }, [editingRecord, template.questions, branch]);

  const generalQuestions = useMemo(
    () => activeQuestions.filter((q) => q.section === 'general'),
    [activeQuestions]
  );

  const branchSpecificQuestions = useMemo(
    () =>
      activeQuestions.filter((q) =>
        isBeauty ? q.section === 'beauty' : q.section === 'barber'
      ),
    [activeQuestions, isBeauty]
  );

  const setAnswerField = (qId: string, patch: Partial<DynamicAnswerValue>) => {
    setAnswersMap((prev) => ({
      ...prev,
      [qId]: { ...(prev[qId] || {}), ...patch },
    }));
  };

  const branchStaff = useMemo(
    () => staffList.filter((s) => s.branch === branch && s.status !== 'inactive'),
    [staffList, branch]
  );

  const branchServices = useMemo(
    () =>
      servicesList.filter(
        (s) => s.branch === branch && s.category.toLowerCase() !== 'extras'
      ),
    [servicesList, branch]
  );

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const recentAppointments = useMemo(() => {
    const sameBranch = appointments.filter((a) => a.branch === branch);
    const todayApps = sameBranch.filter((a) => a.date === todayStr);
    return (todayApps.length > 0 ? todayApps : sameBranch).slice(0, 20);
  }, [appointments, branch, todayStr]);

  const handlePickAppointment = (appId: string) => {
    setSelectedAppointmentId(appId);
    const found = appointments.find((a) => a.id === appId);
    if (!found) return;
    setClientName(found.clientName);
    setClientPhone(found.clientPhone);
    setStaffName(found.staffName);
    setServiceName(found.serviceName);
  };

  const todayDisplay = useMemo(() => {
    const d = editingRecord?.consentAt ? new Date(editingRecord.consentAt) : new Date();
    return d.toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }, [editingRecord]);

  const activeConsentText =
    (isEditing ? editingRecord?.consentText : template.consentText) ||
    template.consentText;

  const renderQuestionBlock = (q: AnamneseQuestionConfig) => {
    const val = answersMap[q.id] || {};
    if (q.type === 'text') {
      return (
        <div key={q.id} className="field" style={{ marginTop: 6 }}>
          <label>{q.label}</label>
          <textarea
            className="form-input"
            rows={2}
            placeholder={q.detailPlaceholder || 'Escreva aqui (opcional)...'}
            value={val.text || ''}
            onChange={(e) => setAnswerField(q.id, { text: e.target.value })}
          />
        </div>
      );
    }

    return (
      <YesNoQuestion
        key={q.id}
        label={q.label}
        value={Boolean(val.answer)}
        onChange={(ans) => setAnswerField(q.id, { answer: ans })}
        withDetail={q.type === 'yes_no_detail'}
        detailPlaceholder={q.detailPlaceholder || 'Especifique por favor...'}
        detailValue={val.detail || ''}
        onDetailChange={(det) => setAnswerField(q.id, { detail: det })}
      />
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!clientName.trim()) {
      setErrorMsg('Por favor, preencha o Nome do Cliente.');
      return;
    }
    if (!clientPhone.trim() || clientPhone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Por favor, indique um Número de Telemóvel válido.');
      return;
    }
    if (!staffName.trim()) {
      setErrorMsg('Selecione ou indique o Profissional Responsável.');
      return;
    }
    if (!serviceName.trim()) {
      setErrorMsg('Selecione ou indique o Serviço a realizar.');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('É obrigatório aceitar a caixa de Consentimento RGPD.');
      return;
    }
    if (!signatureDataUrl) {
      setErrorMsg('Por favor, assine no quadro de Assinatura Digital no final da ficha.');
      return;
    }

    const nowIso = new Date().toISOString();
    const recordId = editingRecord
      ? editingRecord.id
      : `ANM-${Date.now().toString(36).toUpperCase()}`;

    const yn = (id: string) => {
      const item = answersMap[id];
      const ans = Boolean(item?.answer);
      const det = item?.detail?.trim();
      return { answer: ans, ...(ans && det ? { detail: det } : {}) };
    };

    // Mantém retrocompatibilidade nos campos estruturados + grava todas as respostas em customAnswers
    const generalHealth: GeneralHealthSection = {
      allergies: yn('gh_allergies'),
      skinDiseases: yn('gh_skin_diseases'),
      chronicConditions: yn('gh_chronic'),
      currentMedication: yn('gh_medication'),
      recentSurgeries: yn('gh_surgeries'),
      ...(isBeauty ? { pregnantOrBreastfeeding: yn('gh_pregnant') } : {}),
    };

    const barberAnswers: BarberAnamneseSection | undefined = !isBeauty
      ? {
          sensitiveSkinRazor: Boolean(answersMap.b_razor?.answer),
          ingrownHairsFolliculitis: Boolean(answersMap.b_folliculitis?.answer),
          dandruffSensitiveScalp: Boolean(answersMap.b_scalp?.answer),
          homeProducts: (answersMap.b_products?.text || '').trim(),
          usualStyleLastCut: (answersMap.b_style?.text || '').trim(),
        }
      : undefined;

    const beautyAnswers: BeautyAnamneseSection | undefined = isBeauty
      ? {
          recentFacialLaserPeeling: yn('be_laser'),
          usesAcidsOrRetinol: Boolean(answersMap.be_acids?.answer),
          essentialOilsSensitivity: Boolean(answersMap.be_oils?.answer),
          neckBackMigraineIssues: Boolean(answersMap.be_neck?.answer),
          usesContactLenses: Boolean(answersMap.be_lenses?.answer),
        }
      : undefined;

    const cleanedCustomAnswers: Record<string, DynamicAnswerValue> = {};
    activeQuestions.forEach((q) => {
      const v = answersMap[q.id];
      if (q.type === 'text') {
        cleanedCustomAnswers[q.id] = { text: (v?.text || '').trim() };
      } else {
        const ans = Boolean(v?.answer);
        const det = v?.detail?.trim();
        cleanedCustomAnswers[q.id] = {
          answer: ans,
          ...(ans && det ? { detail: det } : {}),
        };
      }
    });

    const matchedStaff = branchStaff.find((s) => s.name === staffName.trim());

    const record: AnamneseRecord = {
      id: recordId,
      branch,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      ...(matchedStaff ? { staffId: matchedStaff.id } : {}),
      staffName: staffName.trim(),
      serviceName: serviceName.trim(),
      ...(selectedAppointmentId ? { appointmentId: selectedAppointmentId } : {}),
      generalHealth,
      ...(barberAnswers ? { barberAnswers } : {}),
      ...(beautyAnswers ? { beautyAnswers } : {}),
      customAnswers: cleanedCustomAnswers,
      questionSnapshot: activeQuestions,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      consentAccepted: true,
      consentText: activeConsentText,
      consentAt:
        editingRecord && !replaceSignature ? editingRecord.consentAt : nowIso,
      signatureDataUrl,
      createdAt: editingRecord ? editingRecord.createdAt : nowIso,
      ...(editingRecord
        ? {
            updatedAt: nowIso,
            updatedBy: editorDisplayName || createdByRole,
          }
        : {}),
      createdByRole: editingRecord?.createdByRole || createdByRole,
    };

    setSaving(true);
    try {
      await onSubmitRecord(record);
      if (isEditing && onCancelEdit) {
        onCancelEdit();
        return;
      }
      setSubmittedDone(true);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `Erro ao guardar ficha: ${err.message}`
          : 'Não foi possível guardar a ficha na nuvem. Verifique a ligação.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (submittedDone) {
    return (
      <div className={`form-shell ${isBeauty ? 'theme-beauty' : 'theme-barber'}`}>
        <div className="done-card">
          <CheckCircle2 size={56} className="done-icon" />
          <h2>Ficha de Anamnese Guardada!</h2>
          <p>
            Obrigado, <strong>{clientName}</strong>. Os seus dados e consentimento RGPD foram
            registados de forma confidencial para o seu atendimento na{' '}
            <strong>{isBeauty ? 'Almare Estética & Head Spa' : 'Almare Barbearia'}</strong>.
          </p>
          <p className="done-handback">
            Por favor, devolva o tablet/telemóvel ao seu profissional Almare.
          </p>
          <button
            type="button"
            className="primary-gold-btn"
            onClick={onRequestExitWithPin}
          >
            <Lock size={16} /> Desbloquear Painel da Equipa (PIN)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`form-shell ${isBeauty ? 'theme-beauty' : 'theme-barber'}`}>
      {/* Top Bar */}
      <header className="form-topbar">
        <div>
          <span className="eyebrow">
            ALMARE • {isBeauty ? 'ESTÉTICA & HEAD SPA' : 'BARBEARIA'}
            {isEditing ? ` • EDIÇÃO (${editingRecord?.id})` : ''}
          </span>
          <h1 className="form-main-title">
            {isEditing
              ? `Editar Ficha de ${editingRecord?.clientName}`
              : 'Ficha de Anamnese & Autorização'}
          </h1>
        </div>

        <div className="topbar-actions">
          {isEditing && onCancelEdit ? (
            <button
              type="button"
              className="back-list-btn"
              onClick={onCancelEdit}
            >
              ← Cancelar Edição
            </button>
          ) : !clientModeLocked ? (
            <>
              <button
                type="button"
                className="lock-tablet-btn"
                onClick={() => setClientModeLocked(true)}
                title="Bloqueia a saída para entregar o tablet ao cliente"
              >
                <Lock size={15} /> Modo Tablet Cliente
              </button>
              <button
                type="button"
                className="back-list-btn"
                onClick={onRequestExitWithPin}
              >
                ← Voltar às Fichas
              </button>
            </>
          ) : (
            <button
              type="button"
              className="back-list-btn locked"
              onClick={onRequestExitWithPin}
            >
              <Lock size={14} /> Equipa (PIN)
            </button>
          )}
        </div>
      </header>

      <form className="anamnese-form" onSubmit={handleSubmit}>
        {/* Seletor de Área (visível antes de bloquear Modo Cliente) */}
        {!clientModeLocked && (
          <div className="branch-switcher-box">
            <div className="branch-tabs">
              <button
                type="button"
                className={`branch-tab ${!isBeauty ? 'active' : ''}`}
                onClick={() => setBranch('barber')}
              >
                <Scissors size={16} /> Almare Barbearia
              </button>
              <button
                type="button"
                className={`branch-tab ${isBeauty ? 'active' : ''}`}
                onClick={() => setBranch('beauty')}
              >
                <Sparkles size={16} /> Almare Estética / Head Spa
              </button>
            </div>

            {!isEditing && recentAppointments.length > 0 && (
              <div className="quick-appt-picker">
                <label className="mini-label">
                  <CalendarClock size={14} /> Preencher rápido a partir de marcação na agenda:
                </label>
                <select
                  className="form-input"
                  value={selectedAppointmentId}
                  onChange={(e) => handlePickAppointment(e.target.value)}
                >
                  <option value="">— Selecionar cliente agendado (opcional) —</option>
                  {recentAppointments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.date} {a.timeSlot} • {a.clientName} ({a.serviceName} — {a.staffName})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* 1. IDENTIFICAÇÃO & ATENDIMENTO DE HOJE */}
        <section className="form-section">
          <div className="section-header">
            <span className="section-num">1</span>
            <div>
              <h2>Identificação &amp; Serviço</h2>
              <p>Dados do cliente, profissional responsável e serviço</p>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label>Nome Completo do Cliente *</label>
              <input
                type="text"
                className="form-input"
                placeholder="Ex: Maria Santos / João Silva"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Telemóvel *</label>
              <input
                type="tel"
                className="form-input"
                placeholder="Ex: 912 345 678"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Profissional Responsável *</label>
              {branchStaff.length > 0 ? (
                <select
                  className="form-input"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  disabled={clientModeLocked && Boolean(staffName)}
                >
                  <option value="">— Selecione o profissional —</option>
                  {branchStaff.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({s.roleTitle})
                    </option>
                  ))}
                  {staffName && !branchStaff.some((s) => s.name === staffName) && (
                    <option value={staffName}>{staffName}</option>
                  )}
                </select>
              ) : (
                <input
                  type="text"
                  className="form-input"
                  placeholder="Nome do profissional Almare"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  readOnly={clientModeLocked && Boolean(staffName)}
                />
              )}
            </div>

            <div className="field">
              <label>Serviço a Realizar Hoje *</label>
              <input
                type="text"
                list="almare-services-datalist"
                className="form-input"
                placeholder="Selecione ou escreva o serviço..."
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                readOnly={clientModeLocked && Boolean(serviceName)}
                required
              />
              <datalist id="almare-services-datalist">
                {branchServices.map((sv) => (
                  <option key={sv.id} value={sv.name} />
                ))}
              </datalist>
            </div>
          </div>
        </section>

        {/* 2. SAÚDE GERAL (Dinâmico a partir do modelo editável do Gestor) */}
        {generalQuestions.length > 0 && (
          <section className="form-section">
            <div className="section-header">
              <span className="section-num">2</span>
              <div>
                <h2>
                  <HeartPulse
                    size={18}
                    style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                  />
                  Saúde Geral
                </h2>
                <p>Responda Sim ou Não (se responder Sim, indique qual por favor)</p>
              </div>
            </div>

            <div className="questions-list">
              {generalQuestions.map(renderQuestionBlock)}
            </div>
          </section>
        )}

        {/* 3. BARBEARIA OU ESTÉTICA / HEAD SPA (Dinâmico) */}
        {branchSpecificQuestions.length > 0 && (
          <section className="form-section">
            <div className="section-header">
              <span className="section-num">3</span>
              <div>
                <h2>{isBeauty ? 'Estética / Head Spa' : 'Barbearia'}</h2>
                <p>
                  {isBeauty
                    ? 'Cuidados faciais, aromaterapia e conforto terapêutico'
                    : 'Cuidados específicos de pele, barba e couro cabeludo'}
                </p>
              </div>
            </div>

            <div className="questions-list">
              {branchSpecificQuestions.map(renderQuestionBlock)}
            </div>
          </section>
        )}

        {/* Observações opcionais */}
        <section className="form-section">
          <div className="field">
            <label>Observações adicionais ou notas do Gestor / Profissional (opcional)</label>
            <textarea
              className="form-input"
              rows={2}
              placeholder="Alguma informação adicional ou anotação técnica..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </section>

        {/* 5. CONSENTIMENTO RGPD + ASSINATURA DIGITAL + DATA */}
        <section className="form-section consent-section">
          <div className="section-header">
            <span className="section-num">
              <ShieldCheck size={16} />
            </span>
            <div>
              <h2>Consentimento RGPD &amp; Assinatura de Autorização</h2>
              <p>Data do registo: {todayDisplay}</p>
            </div>
          </div>

          <label className={`consent-checkbox-card ${consentAccepted ? 'checked' : ''}`}>
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
            />
            <span className="consent-legal-text">{activeConsentText}</span>
          </label>

          {isEditing && editingRecord?.signatureDataUrl && !replaceSignature ? (
            <div className="existing-sig-box">
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  Assinatura Digital Registada ({new Date(editingRecord.consentAt).toLocaleString('pt-PT')}):
                </div>
                <img
                  src={editingRecord.signatureDataUrl}
                  alt="Assinatura atual"
                  className="detail-sig-img"
                />
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setReplaceSignature(true);
                  setSignatureDataUrl(null);
                }}
              >
                <RefreshCw size={14} /> Recolher Nova Assinatura
              </button>
            </div>
          ) : (
            <SignaturePad isBeauty={isBeauty} onChange={setSignatureDataUrl} />
          )}
        </section>

        {errorMsg && <div className="form-error-banner">⚠️ {errorMsg}</div>}

        <div className="submit-bar">
          <button type="submit" className="primary-gold-btn large" disabled={saving}>
            {saving
              ? 'A guardar alterações na nuvem...'
              : isEditing
              ? '✓ Guardar Alterações na Ficha'
              : '✓ Confirmar Autorização & Guardar Ficha Assinada'}
          </button>
        </div>
      </form>
    </div>
  );
};
