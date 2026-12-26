import React, { useMemo, useState } from 'react';
import {
  FilePlus2,
  Search,
  LogOut,
  FileDown,
  Printer,
  Trash2,
  Eye,
  AlertTriangle,
  Scissors,
  Sparkles,
  X,
  ShieldAlert,
} from 'lucide-react';
import { AnamneseRecord, AuthSession, SalonBranch } from '../types';
import {
  exportAnamneseJson,
  printOrExportAnamnesePdf,
} from '../services/exportService';

interface RecordsDashboardProps {
  session: AuthSession;
  records: AnamneseRecord[];
  onNewForm: (branch: SalonBranch) => void;
  onDeleteRecord: (id: string) => Promise<void>;
  onLogout: () => void;
}

const getMedicalAlerts = (r: AnamneseRecord): string[] => {
  const alerts: string[] = [];
  const gh = r.generalHealth;
  if (gh.allergies?.answer)
    alerts.push(`Alergias${gh.allergies.detail ? `: ${gh.allergies.detail}` : ''}`);
  if (gh.skinDiseases?.answer)
    alerts.push(
      `Pele${gh.skinDiseases.detail ? `: ${gh.skinDiseases.detail}` : ''}`
    );
  if (gh.chronicConditions?.answer)
    alerts.push(
      `Saúde/Circulação${
        gh.chronicConditions.detail ? `: ${gh.chronicConditions.detail}` : ''
      }`
    );
  if (gh.currentMedication?.answer)
    alerts.push(
      `Medicação${
        gh.currentMedication.detail ? `: ${gh.currentMedication.detail}` : ''
      }`
    );
  if (gh.recentSurgeries?.answer) alerts.push('Cirurgia recente');
  if (gh.pregnantOrBreastfeeding?.answer) alerts.push('Grávida / Amamentar');

  if (r.barberAnswers) {
    if (r.barberAnswers.sensitiveSkinRazor) alerts.push('Irrita c/ navalha');
    if (r.barberAnswers.ingrownHairsFolliculitis) alerts.push('Foliculite');
    if (r.barberAnswers.dandruffSensitiveScalp)
      alerts.push('Couro cabeludo sensível');
  }

  if (r.beautyAnswers) {
    if (r.beautyAnswers.recentFacialLaserPeeling?.answer)
      alerts.push('Laser/Peeling recente');
    if (r.beautyAnswers.usesAcidsOrRetinol) alerts.push('Usa Ácidos/Retinol');
    if (r.beautyAnswers.essentialOilsSensitivity)
      alerts.push('Sensível a óleos/aromas');
    if (r.beautyAnswers.neckBackMigraineIssues)
      alerts.push('Pescoço/Costas/Enxaqueca');
    if (r.beautyAnswers.usesContactLenses) alerts.push('Lentes de contacto');
  }

  return alerts;
};

export const RecordsDashboard: React.FC<RecordsDashboardProps> = ({
  session,
  records,
  onNewForm,
  onDeleteRecord,
  onLogout,
}) => {
  const lockedBranch =
    session.role === 'gestor_barber'
      ? 'barber'
      : session.role === 'gestor_beauty'
      ? 'beauty'
      : null;

  const [branchFilter, setBranchFilter] = useState<'all' | SalonBranch>(
    lockedBranch || session.branch || 'all'
  );
  const [search, setSearch] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<AnamneseRecord | null>(
    null
  );
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<AnamneseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return records.filter((r) => {
      const effectiveFilter = lockedBranch || branchFilter;
      if (effectiveFilter !== 'all' && r.branch !== effectiveFilter) return false;
      if (!q) return true;
      return (
        r.clientName.toLowerCase().includes(q) ||
        r.clientPhone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 &&
          r.clientPhone.replace(/\D/g, '').includes(qDigits)) ||
        r.staffName.toLowerCase().includes(q) ||
        r.serviceName.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [records, branchFilter, lockedBranch, search]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteItem) return;
    setDeleting(true);
    try {
      await onDeleteRecord(confirmDeleteItem.id);
      if (selectedRecord?.id === confirmDeleteItem.id) {
        setSelectedRecord(null);
      }
      setConfirmDeleteItem(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="dash-shell">
      {/* Header */}
      <header className="dash-header">
        <div>
          <span className="eyebrow">ALMARE INTERNO • RGPD CATEGORIA ESPECIAL</span>
          <h1 className="dash-title">Fichas de Anamnese &amp; Consentimento</h1>
          <p className="dash-user">
            Sessão ativa: <strong>{session.displayName}</strong>
          </p>
        </div>

        <div className="dash-header-actions">
          {lockedBranch !== 'beauty' && (
            <button
              type="button"
              className="new-btn barber"
              onClick={() => onNewForm('barber')}
            >
              <FilePlus2 size={17} /> Nova Ficha Barbearia
            </button>
          )}
          {lockedBranch !== 'barber' && (
            <button
              type="button"
              className="new-btn beauty"
              onClick={() => onNewForm('beauty')}
            >
              <FilePlus2 size={17} /> Nova Ficha Estética / Head Spa
            </button>
          )}
          <button type="button" className="logout-btn" onClick={onLogout}>
            <LogOut size={16} /> Bloquear / Sair
          </button>
        </div>
      </header>

      {/* Toolbar: Search + Branch Tabs */}
      <div className="dash-toolbar">
        <div className="search-box">
          <Search size={17} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Pesquisar cliente por nome, telemóvel, profissional ou serviço..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {!lockedBranch && (
          <div className="filter-pills">
            <button
              type="button"
              className={`filter-pill ${branchFilter === 'all' ? 'active' : ''}`}
              onClick={() => setBranchFilter('all')}
            >
              Todas ({records.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${branchFilter === 'barber' ? 'active' : ''}`}
              onClick={() => setBranchFilter('barber')}
            >
              <Scissors size={14} /> Barbearia (
              {records.filter((r) => r.branch === 'barber').length})
            </button>
            <button
              type="button"
              className={`filter-pill ${branchFilter === 'beauty' ? 'active' : ''}`}
              onClick={() => setBranchFilter('beauty')}
            >
              <Sparkles size={14} /> Estética / Head Spa (
              {records.filter((r) => r.branch === 'beauty').length})
            </button>
          </div>
        )}
      </div>

      {/* Records List */}
      <div className="records-list">
        {filteredRecords.length === 0 ? (
          <div className="empty-state">
            <p>
              {records.length === 0
                ? 'Ainda não existem fichas de anamnese registadas. Clique em "+ Nova Ficha" acima para entregar ao primeiro cliente.'
                : 'Nenhuma ficha encontrada para a pesquisa atual.'}
            </p>
          </div>
        ) : (
          filteredRecords.map((rec) => {
            const alerts = getMedicalAlerts(rec);
            const datePt = new Date(rec.consentAt).toLocaleString('pt-PT', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={rec.id}
                className={`record-card ${rec.branch}`}
                onClick={() => setSelectedRecord(rec)}
              >
                <div className="record-main">
                  <div className="record-top-row">
                    <span className={`branch-badge ${rec.branch}`}>
                      {rec.branch === 'beauty'
                        ? '✨ Estética / Head Spa'
                        : '💈 Barbearia'}
                    </span>
                    <span className="record-date">📅 {datePt}</span>
                    <span className="record-ref">{rec.id}</span>
                  </div>

                  <h3 className="record-client">{rec.clientName}</h3>
                  <div className="record-meta">
                    📞 {rec.clientPhone} • 👤 Profissional:{' '}
                    <strong>{rec.staffName}</strong> • Serviço:{' '}
                    <strong>{rec.serviceName}</strong>
                  </div>

                  {alerts.length > 0 ? (
                    <div className="alerts-row">
                      {alerts.map((al, idx) => (
                        <span key={idx} className="alert-chip">
                          <AlertTriangle size={12} /> {al}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="no-alerts-chip">
                      ✓ Sem alertas médicos assinalados
                    </div>
                  )}
                </div>

                <div
                  className="record-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="icon-btn"
                    title="Ver Ficha Completa & Assinatura"
                    onClick={() => setSelectedRecord(rec)}
                  >
                    <Eye size={16} /> Ver
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Exportar / Imprimir PDF"
                    onClick={() => printOrExportAnamnesePdf(rec)}
                  >
                    <Printer size={16} /> PDF
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Exportar JSON (Portabilidade RGPD)"
                    onClick={() => exportAnamneseJson(rec)}
                  >
                    <FileDown size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Apagar Ficha a Pedido do Cliente (Direito ao Esquecimento RGPD)"
                    onClick={() => setConfirmDeleteItem(rec)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal: Detalhe Completo da Ficha + Assinatura */}
      {selectedRecord && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="detail-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="detail-modal-header">
              <div>
                <span className="eyebrow">
                  {selectedRecord.id} •{' '}
                  {selectedRecord.branch === 'beauty'
                    ? 'ESTÉTICA / HEAD SPA'
                    : 'BARBEARIA'}
                </span>
                <h2>{selectedRecord.clientName}</h2>
                <p>
                  📞 {selectedRecord.clientPhone} • Atendido por{' '}
                  <strong>{selectedRecord.staffName}</strong> (
                  {selectedRecord.serviceName})
                </p>
              </div>
              <button
                type="button"
                className="close-x-btn"
                onClick={() => setSelectedRecord(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="detail-modal-body">
              <h4>2. Saúde Geral</h4>
              <ul className="detail-list">
                <li>
                  <span>Alergias a cosméticos, látex, metais ou fragrâncias:</span>{' '}
                  <strong
                    className={
                      selectedRecord.generalHealth.allergies.answer
                        ? 'txt-yes'
                        : 'txt-no'
                    }
                  >
                    {selectedRecord.generalHealth.allergies.answer
                      ? `SIM (${selectedRecord.generalHealth.allergies.detail || 'sem detalhe'})`
                      : 'Não'}
                  </strong>
                </li>
                <li>
                  <span>Doenças de pele (eczema, psoríase, rosácea, acne):</span>{' '}
                  <strong
                    className={
                      selectedRecord.generalHealth.skinDiseases.answer
                        ? 'txt-yes'
                        : 'txt-no'
                    }
                  >
                    {selectedRecord.generalHealth.skinDiseases.answer
                      ? `SIM (${selectedRecord.generalHealth.skinDiseases.detail || 'sem detalhe'})`
                      : 'Não'}
                  </strong>
                </li>
                <li>
                  <span>Diabetes, hipertensão ou problemas de circulação:</span>{' '}
                  <strong
                    className={
                      selectedRecord.generalHealth.chronicConditions.answer
                        ? 'txt-yes'
                        : 'txt-no'
                    }
                  >
                    {selectedRecord.generalHealth.chronicConditions.answer
                      ? `SIM (${selectedRecord.generalHealth.chronicConditions.detail || 'sem detalhe'})`
                      : 'Não'}
                  </strong>
                </li>
                <li>
                  <span>Medicação atual (anticoagulantes, isotretinoína):</span>{' '}
                  <strong
                    className={
                      selectedRecord.generalHealth.currentMedication.answer
                        ? 'txt-yes'
                        : 'txt-no'
                    }
                  >
                    {selectedRecord.generalHealth.currentMedication.answer
                      ? `SIM (${selectedRecord.generalHealth.currentMedication.detail || 'sem detalhe'})`
                      : 'Não'}
                  </strong>
                </li>
                <li>
                  <span>Cirurgias ou procedimentos recentes:</span>{' '}
                  <strong
                    className={
                      selectedRecord.generalHealth.recentSurgeries.answer
                        ? 'txt-yes'
                        : 'txt-no'
                    }
                  >
                    {selectedRecord.generalHealth.recentSurgeries.answer
                      ? `SIM (${selectedRecord.generalHealth.recentSurgeries.detail || 'sem detalhe'})`
                      : 'Não'}
                  </strong>
                </li>
                {selectedRecord.branch === 'beauty' &&
                  selectedRecord.generalHealth.pregnantOrBreastfeeding && (
                    <li>
                      <span>Grávida ou a amamentar:</span>{' '}
                      <strong
                        className={
                          selectedRecord.generalHealth.pregnantOrBreastfeeding
                            .answer
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.generalHealth.pregnantOrBreastfeeding
                          .answer
                          ? `SIM (${selectedRecord.generalHealth.pregnantOrBreastfeeding.detail || 'sem detalhe'})`
                          : 'Não'}
                      </strong>
                    </li>
                  )}
              </ul>

              {selectedRecord.barberAnswers && (
                <>
                  <h4>3. Barbearia</h4>
                  <ul className="detail-list">
                    <li>
                      <span>Pele sensível / irrita com navalha:</span>{' '}
                      <strong
                        className={
                          selectedRecord.barberAnswers.sensitiveSkinRazor
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.barberAnswers.sensitiveSkinRazor
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Pelos encravados / foliculite:</span>{' '}
                      <strong
                        className={
                          selectedRecord.barberAnswers.ingrownHairsFolliculitis
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.barberAnswers.ingrownHairsFolliculitis
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Caspa / couro cabeludo sensível:</span>{' '}
                      <strong
                        className={
                          selectedRecord.barberAnswers.dandruffSensitiveScalp
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.barberAnswers.dandruffSensitiveScalp
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Produtos que usa em casa:</span>{' '}
                      <strong>
                        {selectedRecord.barberAnswers.homeProducts || '—'}
                      </strong>
                    </li>
                    <li>
                      <span>Estilo habitual / última vez que cortou:</span>{' '}
                      <strong>
                        {selectedRecord.barberAnswers.usualStyleLastCut || '—'}
                      </strong>
                    </li>
                  </ul>
                </>
              )}

              {selectedRecord.beautyAnswers && (
                <>
                  <h4>4. Estética / Head Spa</h4>
                  <ul className="detail-list">
                    <li>
                      <span>Laser, peeling ou tratamento facial recente:</span>{' '}
                      <strong
                        className={
                          selectedRecord.beautyAnswers.recentFacialLaserPeeling
                            .answer
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.beautyAnswers.recentFacialLaserPeeling
                          .answer
                          ? `SIM (${selectedRecord.beautyAnswers.recentFacialLaserPeeling.detail || 'sem detalhe'})`
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Usa ácidos ou retinol:</span>{' '}
                      <strong
                        className={
                          selectedRecord.beautyAnswers.usesAcidsOrRetinol
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.beautyAnswers.usesAcidsOrRetinol
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Sensibilidade a óleos essenciais/aromas:</span>{' '}
                      <strong
                        className={
                          selectedRecord.beautyAnswers.essentialOilsSensitivity
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.beautyAnswers.essentialOilsSensitivity
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Problemas de pescoço, costas ou enxaqueca:</span>{' '}
                      <strong
                        className={
                          selectedRecord.beautyAnswers.neckBackMigraineIssues
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.beautyAnswers.neckBackMigraineIssues
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                    <li>
                      <span>Usa lentes de contacto:</span>{' '}
                      <strong
                        className={
                          selectedRecord.beautyAnswers.usesContactLenses
                            ? 'txt-yes'
                            : 'txt-no'
                        }
                      >
                        {selectedRecord.beautyAnswers.usesContactLenses
                          ? 'SIM'
                          : 'Não'}
                      </strong>
                    </li>
                  </ul>
                </>
              )}

              {selectedRecord.notes && (
                <>
                  <h4>Observações</h4>
                  <p className="detail-notes">{selectedRecord.notes}</p>
                </>
              )}

              <h4>5. Consentimento RGPD &amp; Assinatura</h4>
              <div className="detail-consent-box">
                <p>☑ {selectedRecord.consentText}</p>
                <div className="detail-sig-row">
                  <div>
                    <small>Assinado digitalmente em:</small>
                    <div>
                      <strong>
                        {new Date(selectedRecord.consentAt).toLocaleString(
                          'pt-PT'
                        )}
                      </strong>
                    </div>
                  </div>
                  <img
                    src={selectedRecord.signatureDataUrl}
                    alt="Assinatura digital do cliente"
                    className="detail-sig-img"
                  />
                </div>
              </div>
            </div>

            <div className="detail-modal-footer">
              <button
                type="button"
                className="icon-btn"
                onClick={() => printOrExportAnamnesePdf(selectedRecord)}
              >
                <Printer size={16} /> Imprimir / Guardar PDF
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => exportAnamneseJson(selectedRecord)}
              >
                <FileDown size={16} /> Exportar JSON (RGPD)
              </button>
              <button
                type="button"
                className="icon-btn danger"
                onClick={() => setConfirmDeleteItem(selectedRecord)}
              >
                <Trash2 size={16} /> Apagar a Pedido do Cliente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Eliminação Definitiva RGPD */}
      {confirmDeleteItem && (
        <div
          className="modal-backdrop"
          onClick={() => !deleting && setConfirmDeleteItem(null)}
        >
          <div
            className="confirm-delete-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <ShieldAlert size={36} color="#EF4444" />
            <h3>Apagar Ficha de Saúde (RGPD)?</h3>
            <p>
              Esta ação irá <strong>eliminar permanentemente</strong> a ficha de
              anamnese e assinatura de{' '}
              <strong>{confirmDeleteItem.clientName}</strong> (
              {confirmDeleteItem.id}) da base de dados Almare, em cumprimento do
              direito ao apagamento (RGPD).
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setConfirmDeleteItem(null)}
                disabled={deleting}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="icon-btn danger-solid"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting
                  ? 'A eliminar...'
                  : 'Sim, Apagar Permanentemente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
