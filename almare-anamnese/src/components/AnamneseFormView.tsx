import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Sparkles,
  Scissors,
  HeartPulse,
  ShieldCheck,
  CalendarClock,
} from 'lucide-react';
import {
  AnamneseRecord,
  AppointmentItem,
  BarberAnamneseSection,
  BeautyAnamneseSection,
  GeneralHealthSection,
  RGPD_CONSENT_TEXT,
  SalonBranch,
  ServiceItem,
  StaffMember,
  YesNoDetail,
} from '../types';
import { SignaturePad } from './SignaturePad';

interface AnamneseFormViewProps {
  initialBranch: SalonBranch;
  defaultStaffName: string;
  staffList: StaffMember[];
  servicesList: ServiceItem[];
  appointments: AppointmentItem[];
  createdByRole: string;
  onSubmitRecord: (record: AnamneseRecord) => Promise<void>;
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
  createdByRole,
  onSubmitRecord,
  onRequestExitWithPin,
}) => {
  const [branch, setBranch] = useState<SalonBranch>(initialBranch);
  const [clientModeLocked, setClientModeLocked] = useState(false);

  // 1. Identificação & Serviço de Hoje
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [staffName, setStaffName] = useState(defaultStaffName);
  const [serviceName, setServiceName] = useState('');
  const [selectedAppointmentId, setSelectedAppointmentId] = useState('');

  // 2. Saúde Geral (Sim/Não + detalhe se Sim)
  const [allergies, setAllergies] = useState<YesNoDetail>({ answer: false, detail: '' });
  const [skinDiseases, setSkinDiseases] = useState<YesNoDetail>({ answer: false, detail: '' });
  const [chronicConditions, setChronicConditions] = useState<YesNoDetail>({
    answer: false,
    detail: '',
  });
  const [currentMedication, setCurrentMedication] = useState<YesNoDetail>({
    answer: false,
    detail: '',
  });
  const [recentSurgeries, setRecentSurgeries] = useState<YesNoDetail>({
    answer: false,
    detail: '',
  });
  const [pregnantOrBreastfeeding, setPregnantOrBreastfeeding] = useState<YesNoDetail>({
    answer: false,
    detail: '',
  });

  // 3. Barbearia
  const [sensitiveSkinRazor, setSensitiveSkinRazor] = useState(false);
  const [ingrownHairsFolliculitis, setIngrownHairsFolliculitis] = useState(false);
  const [dandruffSensitiveScalp, setDandruffSensitiveScalp] = useState(false);
  const [homeProducts, setHomeProducts] = useState('');
  const [usualStyleLastCut, setUsualStyleLastCut] = useState('');

  // 4. Estética / Head Spa
  const [recentFacialLaserPeeling, setRecentFacialLaserPeeling] = useState<YesNoDetail>({
    answer: false,
    detail: '',
  });
  const [usesAcidsOrRetinol, setUsesAcidsOrRetinol] = useState(false);
  const [essentialOilsSensitivity, setEssentialOilsSensitivity] = useState(false);
  const [neckBackMigraineIssues, setNeckBackMigraineIssues] = useState(false);
  const [usesContactLenses, setUsesContactLenses] = useState(false);

  // Notas & 5. Consentimento RGPD
  const [notes, setNotes] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedDone, setSubmittedDone] = useState(false);

  const isBeauty = branch === 'beauty';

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
    return new Date().toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }, []);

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
      setErrorMsg('Selecione ou indique o Serviço a realizar hoje.');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('É obrigatório aceitar a caixa de Consentimento RGPD antes de assinar.');
      return;
    }
    if (!signatureDataUrl) {
      setErrorMsg('Por favor, assine no quadro de Assinatura Digital no final da ficha.');
      return;
    }

    const nowIso = new Date().toISOString();
    const recordId = `ANM-${Date.now().toString(36).toUpperCase()}`;

    const generalHealth: GeneralHealthSection = {
      allergies: {
        answer: allergies.answer,
        ...(allergies.answer && allergies.detail ? { detail: allergies.detail.trim() } : {}),
      },
      skinDiseases: {
        answer: skinDiseases.answer,
        ...(skinDiseases.answer && skinDiseases.detail
          ? { detail: skinDiseases.detail.trim() }
          : {}),
      },
      chronicConditions: {
        answer: chronicConditions.answer,
        ...(chronicConditions.answer && chronicConditions.detail
          ? { detail: chronicConditions.detail.trim() }
          : {}),
      },
      currentMedication: {
        answer: currentMedication.answer,
        ...(currentMedication.answer && currentMedication.detail
          ? { detail: currentMedication.detail.trim() }
          : {}),
      },
      recentSurgeries: {
        answer: recentSurgeries.answer,
        ...(recentSurgeries.answer && recentSurgeries.detail
          ? { detail: recentSurgeries.detail.trim() }
          : {}),
      },
      ...(isBeauty
        ? {
            pregnantOrBreastfeeding: {
              answer: pregnantOrBreastfeeding.answer,
              ...(pregnantOrBreastfeeding.answer && pregnantOrBreastfeeding.detail
                ? { detail: pregnantOrBreastfeeding.detail.trim() }
                : {}),
            },
          }
        : {}),
    };

    const barberAnswers: BarberAnamneseSection | undefined = !isBeauty
      ? {
          sensitiveSkinRazor,
          ingrownHairsFolliculitis,
          dandruffSensitiveScalp,
          homeProducts: homeProducts.trim(),
          usualStyleLastCut: usualStyleLastCut.trim(),
        }
      : undefined;

    const beautyAnswers: BeautyAnamneseSection | undefined = isBeauty
      ? {
          recentFacialLaserPeeling: {
            answer: recentFacialLaserPeeling.answer,
            ...(recentFacialLaserPeeling.answer && recentFacialLaserPeeling.detail
              ? { detail: recentFacialLaserPeeling.detail.trim() }
              : {}),
          },
          usesAcidsOrRetinol,
          essentialOilsSensitivity,
          neckBackMigraineIssues,
          usesContactLenses,
        }
      : undefined;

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
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      consentAccepted: true,
      consentText: RGPD_CONSENT_TEXT,
      consentAt: nowIso,
      signatureDataUrl,
      createdAt: nowIso,
      createdByRole,
    };

    setSaving(true);
    try {
      await onSubmitRecord(record);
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
          </span>
          <h1 className="form-main-title">Ficha de Anamnese &amp; Autorização</h1>
        </div>

        <div className="topbar-actions">
          {!clientModeLocked ? (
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

            {recentAppointments.length > 0 && (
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
              <h2>Identificação &amp; Serviço de Hoje</h2>
              <p>Dados do cliente, profissional responsável e serviço a realizar</p>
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

        {/* 2. SAÚDE GERAL */}
        <section className="form-section">
          <div className="section-header">
            <span className="section-num">2</span>
            <div>
              <h2>
                <HeartPulse size={18} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Saúde Geral
              </h2>
              <p>Responda Sim ou Não (se responder Sim, indique qual por favor)</p>
            </div>
          </div>

          <div className="questions-list">
            <YesNoQuestion
              label="Alergias a cosméticos, látex, metais ou fragrâncias?"
              value={allergies.answer}
              onChange={(ans) => setAllergies((p) => ({ ...p, answer: ans }))}
              withDetail
              detailPlaceholder="Quais alergias?"
              detailValue={allergies.detail}
              onDetailChange={(det) => setAllergies((p) => ({ ...p, detail: det }))}
            />

            <YesNoQuestion
              label="Doenças de pele: eczema, psoríase, rosácea, acne?"
              value={skinDiseases.answer}
              onChange={(ans) => setSkinDiseases((p) => ({ ...p, answer: ans }))}
              withDetail
              detailPlaceholder="Qual condição ou zona?"
              detailValue={skinDiseases.detail}
              onDetailChange={(det) => setSkinDiseases((p) => ({ ...p, detail: det }))}
            />

            <YesNoQuestion
              label="Diabetes, hipertensão ou problemas de circulação?"
              value={chronicConditions.answer}
              onChange={(ans) => setChronicConditions((p) => ({ ...p, answer: ans }))}
              withDetail
              detailPlaceholder="Indique qual condição..."
              detailValue={chronicConditions.detail}
              onDetailChange={(det) => setChronicConditions((p) => ({ ...p, detail: det }))}
            />

            <YesNoQuestion
              label="Medicação atual? (ex.: anticoagulantes, isotretinoína)"
              value={currentMedication.answer}
              onChange={(ans) => setCurrentMedication((p) => ({ ...p, answer: ans }))}
              withDetail
              detailPlaceholder="Qual medicação?"
              detailValue={currentMedication.detail}
              onDetailChange={(det) => setCurrentMedication((p) => ({ ...p, detail: det }))}
            />

            <YesNoQuestion
              label="Cirurgias ou procedimentos recentes?"
              value={recentSurgeries.answer}
              onChange={(ans) => setRecentSurgeries((p) => ({ ...p, answer: ans }))}
              withDetail
              detailPlaceholder="Qual procedimento e há quanto tempo?"
              detailValue={recentSurgeries.detail}
              onDetailChange={(det) => setRecentSurgeries((p) => ({ ...p, detail: det }))}
            />

            {isBeauty && (
              <YesNoQuestion
                label="Grávida ou a amamentar?"
                value={pregnantOrBreastfeeding.answer}
                onChange={(ans) =>
                  setPregnantOrBreastfeeding((p) => ({ ...p, answer: ans }))
                }
                withDetail
                detailPlaceholder="Semanas de gestação / detalhe (opcional)"
                detailValue={pregnantOrBreastfeeding.detail}
                onDetailChange={(det) =>
                  setPregnantOrBreastfeeding((p) => ({ ...p, detail: det }))
                }
              />
            )}
          </div>
        </section>

        {/* 3. BARBEARIA (Apenas em Barber) */}
        {!isBeauty && (
          <section className="form-section">
            <div className="section-header">
              <span className="section-num">3</span>
              <div>
                <h2>Barbearia</h2>
                <p>Cuidados específicos de pele, barba e couro cabeludo</p>
              </div>
            </div>

            <div className="questions-list">
              <YesNoQuestion
                label="Pele sensível / irrita com navalha?"
                value={sensitiveSkinRazor}
                onChange={setSensitiveSkinRazor}
              />
              <YesNoQuestion
                label="Pelos encravados / foliculite?"
                value={ingrownHairsFolliculitis}
                onChange={setIngrownHairsFolliculitis}
              />
              <YesNoQuestion
                label="Caspa / couro cabeludo sensível?"
                value={dandruffSensitiveScalp}
                onChange={setDandruffSensitiveScalp}
              />
            </div>

            <div className="grid-2" style={{ marginTop: 14 }}>
              <div className="field">
                <label>Produtos que usa em casa (opcional)</label>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder="Ex: Champô antiqueda, óleo de barba, cera mate..."
                  value={homeProducts}
                  onChange={(e) => setHomeProducts(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Estilo habitual / última vez que cortou (opcional)</label>
                <textarea
                  className="form-input"
                  rows={2}
                  placeholder="Ex: Fade médio há 3 semanas, barba alinhada..."
                  value={usualStyleLastCut}
                  onChange={(e) => setUsualStyleLastCut(e.target.value)}
                />
              </div>
            </div>
          </section>
        )}

        {/* 4. ESTÉTICA / HEAD SPA (Apenas em Beauty) */}
        {isBeauty && (
          <section className="form-section">
            <div className="section-header">
              <span className="section-num">3</span>
              <div>
                <h2>Estética / Head Spa</h2>
                <p>Cuidados faciais, aromaterapia e conforto terapêutico</p>
              </div>
            </div>

            <div className="questions-list">
              <YesNoQuestion
                label="Laser, peeling ou tratamento facial recente?"
                value={recentFacialLaserPeeling.answer}
                onChange={(ans) =>
                  setRecentFacialLaserPeeling((p) => ({ ...p, answer: ans }))
                }
                withDetail
                detailPlaceholder="Quando realizou e qual tratamento?"
                detailValue={recentFacialLaserPeeling.detail}
                onDetailChange={(det) =>
                  setRecentFacialLaserPeeling((p) => ({ ...p, detail: det }))
                }
              />

              <YesNoQuestion
                label="Usa ácidos ou retinol?"
                value={usesAcidsOrRetinol}
                onChange={setUsesAcidsOrRetinol}
              />

              <YesNoQuestion
                label="Sensibilidade a óleos essenciais / aromas?"
                value={essentialOilsSensitivity}
                onChange={setEssentialOilsSensitivity}
              />

              <YesNoQuestion
                label="Problemas de pescoço, costas ou enxaqueca?"
                value={neckBackMigraineIssues}
                onChange={setNeckBackMigraineIssues}
              />

              <YesNoQuestion
                label="Usa lentes de contacto?"
                value={usesContactLenses}
                onChange={setUsesContactLenses}
              />
            </div>
          </section>
        )}

        {/* Observações opcionais */}
        <section className="form-section">
          <div className="field">
            <label>Observações adicionais ou cuidados especiais (opcional)</label>
            <textarea
              className="form-input"
              rows={2}
              placeholder="Alguma informação adicional que queira partilhar com o profissional..."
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
            <span className="consent-legal-text">{RGPD_CONSENT_TEXT}</span>
          </label>

          <SignaturePad isBeauty={isBeauty} onChange={setSignatureDataUrl} />
        </section>

        {errorMsg && <div className="form-error-banner">⚠️ {errorMsg}</div>}

        <div className="submit-bar">
          <button type="submit" className="primary-gold-btn large" disabled={saving}>
            {saving
              ? 'A guardar ficha assinada de forma encriptada...'
              : '✓ Confirmar Autorização & Guardar Ficha Assinada'}
          </button>
        </div>
      </form>
    </div>
  );
};
