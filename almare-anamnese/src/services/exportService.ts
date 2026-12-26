import { AnamneseRecord } from '../types';

export function exportAnamneseJson(record: AnamneseRecord): void {
  const blob = new Blob([JSON.stringify(record, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = record.clientName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  a.href = url;
  a.download = `Anamnese_Almare_${safeName}_${record.id}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const fmtYesNo = (val: boolean, detail?: string): string => {
  if (!val) return '<span class="badge-no">Não</span>';
  const det = detail && detail.trim() ? ` — <em>${escapeHtml(detail.trim())}</em>` : '';
  return `<span class="badge-yes">SIM</span>${det}`;
};

const escapeHtml = (str: string): string =>
  (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function printOrExportAnamnesePdf(record: AnamneseRecord): void {
  const win = window.open('', '_blank', 'width=860,height=980');
  if (!win) {
    alert('Permita pop-ups no navegador para exportar/imprimir o PDF da ficha.');
    return;
  }

  const isBeauty = record.branch === 'beauty';
  const branchTitle = isBeauty ? 'Almare Estética & Head Spa' : 'Almare Barbearia';
  const consentDate = new Date(record.consentAt).toLocaleString('pt-PT', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const gh = record.generalHealth;
  const b = record.barberAnswers;
  const be = record.beautyAnswers;

  const html = `<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8" />
  <title>Ficha de Anamnese — ${escapeHtml(record.clientName)} (${record.id})</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      color: #111827;
      background: #fff;
      margin: 0;
      padding: 28px 34px;
      font-size: 13px;
      line-height: 1.5;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #B8860B;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: 3px;
      color: #111827;
    }
    .sub {
      color: #6B7280;
      font-size: 12px;
      margin-top: 2px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 18px;
      background: #FAF7F2;
      border: 1px solid #E5DCBA;
      border-radius: 10px;
      padding: 12px 16px;
      margin-bottom: 16px;
    }
    .section {
      margin-bottom: 16px;
      border: 1px solid #E5E7EB;
      border-radius: 10px;
      padding: 12px 16px;
    }
    .section h3 {
      margin: 0 0 10px;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #92400E;
      border-bottom: 1px solid #F3F4F6;
      padding-bottom: 5px;
    }
    .q-row {
      padding: 5px 0;
      border-bottom: 1px dashed #F3F4F6;
    }
    .q-row:last-child { border-bottom: none; }
    .q-label { font-weight: 600; color: #1F2937; }
    .badge-yes {
      display: inline-block;
      background: #FEE2E2;
      color: #991B1B;
      font-weight: 800;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
    }
    .badge-no {
      display: inline-block;
      background: #ECFDF5;
      color: #065F46;
      font-weight: 700;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
    }
    .consent-box {
      background: #FFFBEB;
      border: 1px solid #FCD34D;
      border-radius: 10px;
      padding: 14px 16px;
      margin-top: 14px;
    }
    .sig-box {
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 20px;
    }
    .sig-img {
      max-height: 95px;
      max-width: 300px;
      border-bottom: 1.5px solid #111827;
      padding-bottom: 4px;
    }
    .footer {
      margin-top: 20px;
      font-size: 10.5px;
      color: #6B7280;
      text-align: center;
    }
    @media print {
      body { padding: 12px 16px; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px; text-align:right;">
    <button onclick="window.print()" style="background:#D4AF37;color:#111;border:none;padding:8px 16px;border-radius:8px;font-weight:800;cursor:pointer;">
      🖨️ Imprimir / Guardar PDF
    </button>
  </div>

  <div class="header">
    <div>
      <div class="brand">ALMARE</div>
      <div class="sub">Ficha Clínica de Anamnese &amp; Consentimento RGPD • ${branchTitle}</div>
    </div>
    <div style="text-align:right;">
      <div style="font-weight:800;color:#92400E;">Ref: ${escapeHtml(record.id)}</div>
      <div class="sub">${escapeHtml(consentDate)}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><strong>Cliente:</strong> ${escapeHtml(record.clientName)}</div>
    <div><strong>Telemóvel:</strong> ${escapeHtml(record.clientPhone)}</div>
    <div><strong>Profissional Responsável:</strong> ${escapeHtml(record.staffName)}</div>
    <div><strong>Serviço a Realizar:</strong> ${escapeHtml(record.serviceName)}</div>
  </div>

  <div class="section">
    <h3>2. Saúde Geral</h3>
    <div class="q-row"><span class="q-label">Alergias a cosméticos, látex, metais ou fragrâncias?</span> ${fmtYesNo(gh.allergies.answer, gh.allergies.detail)}</div>
    <div class="q-row"><span class="q-label">Doenças de pele (eczema, psoríase, rosácea, acne)?</span> ${fmtYesNo(gh.skinDiseases.answer, gh.skinDiseases.detail)}</div>
    <div class="q-row"><span class="q-label">Diabetes, hipertensão ou problemas de circulação?</span> ${fmtYesNo(gh.chronicConditions.answer, gh.chronicConditions.detail)}</div>
    <div class="q-row"><span class="q-label">Medicação atual (ex.: anticoagulantes, isotretinoína)?</span> ${fmtYesNo(gh.currentMedication.answer, gh.currentMedication.detail)}</div>
    <div class="q-row"><span class="q-label">Cirurgias ou procedimentos recentes?</span> ${fmtYesNo(gh.recentSurgeries.answer, gh.recentSurgeries.detail)}</div>
    ${
      isBeauty && gh.pregnantOrBreastfeeding
        ? `<div class="q-row"><span class="q-label">Grávida ou a amamentar?</span> ${fmtYesNo(gh.pregnantOrBreastfeeding.answer, gh.pregnantOrBreastfeeding.detail)}</div>`
        : ''
    }
  </div>

  ${
    !isBeauty && b
      ? `
  <div class="section">
    <h3>3. Barbearia</h3>
    <div class="q-row"><span class="q-label">Pele sensível / irrita com navalha?</span> ${fmtYesNo(b.sensitiveSkinRazor)}</div>
    <div class="q-row"><span class="q-label">Pelos encravados / foliculite?</span> ${fmtYesNo(b.ingrownHairsFolliculitis)}</div>
    <div class="q-row"><span class="q-label">Caspa / couro cabeludo sensível?</span> ${fmtYesNo(b.dandruffSensitiveScalp)}</div>
    <div class="q-row"><span class="q-label">Produtos que usa em casa:</span> ${escapeHtml(b.homeProducts || '—')}</div>
    <div class="q-row"><span class="q-label">Estilo habitual / última vez que cortou:</span> ${escapeHtml(b.usualStyleLastCut || '—')}</div>
  </div>`
      : ''
  }

  ${
    isBeauty && be
      ? `
  <div class="section">
    <h3>4. Estética / Head Spa</h3>
    <div class="q-row"><span class="q-label">Laser, peeling ou tratamento facial recente?</span> ${fmtYesNo(be.recentFacialLaserPeeling.answer, be.recentFacialLaserPeeling.detail)}</div>
    <div class="q-row"><span class="q-label">Usa ácidos ou retinol?</span> ${fmtYesNo(be.usesAcidsOrRetinol)}</div>
    <div class="q-row"><span class="q-label">Sensibilidade a óleos essenciais/aromas?</span> ${fmtYesNo(be.essentialOilsSensitivity)}</div>
    <div class="q-row"><span class="q-label">Problemas de pescoço, costas ou enxaqueca?</span> ${fmtYesNo(be.neckBackMigraineIssues)}</div>
    <div class="q-row"><span class="q-label">Usa lentes de contacto?</span> ${fmtYesNo(be.usesContactLenses)}</div>
  </div>`
      : ''
  }

  ${
    record.notes
      ? `<div class="section"><h3>Observações Adicionais</h3><div>${escapeHtml(record.notes)}</div></div>`
      : ''
  }

  <div class="consent-box">
    <div style="font-weight:800;color:#92400E;margin-bottom:6px;">5. Consentimento RGPD (Categoria Especial — Dados de Saúde)</div>
    <div style="font-size:12px;color:#374151;">☑ ${escapeHtml(record.consentText)}</div>
    <div class="sig-box">
      <div>
        <div style="font-size:11px;color:#6B7280;">Data e Hora do Consentimento:</div>
        <div style="font-weight:700;">${escapeHtml(consentDate)}</div>
      </div>
      <div style="text-align:center;">
        <img src="${record.signatureDataUrl}" alt="Assinatura do Cliente" class="sig-img" />
        <div style="font-size:11px;color:#374151;margin-top:4px;">Assinatura Digital: <strong>${escapeHtml(record.clientName)}</strong></div>
      </div>
    </div>
  </div>

  <div class="footer">
    Almare, Sociedade Unipessoal, Lda • NIF 514827246 • Rua do Couto Paredes 19, 4900-674 Viana do Castelo • Documento Confidencial RGPD
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
