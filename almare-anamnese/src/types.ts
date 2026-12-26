export type SalonBranch = 'barber' | 'beauty';

export type StaffRole = 'admin' | 'gestor_barber' | 'gestor_beauty' | 'staff';

export interface AuthSession {
  role: StaffRole;
  branch: SalonBranch | null;
  staffId: string | null;
  displayName: string;
}

export interface StaffMember {
  id: string;
  branch: SalonBranch;
  name: string;
  roleTitle: string;
  status?: string;
}

export interface ServiceItem {
  id: string;
  branch: SalonBranch;
  category: string;
  name: string;
  price: number;
  durationMinutes: number;
}

export interface AppointmentItem {
  id: string;
  branch: SalonBranch;
  clientName: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  staffId: string;
  staffName: string;
  date: string;
  timeSlot: string;
  status: string;
}

export interface YesNoDetail {
  answer: boolean;
  detail?: string;
}

export type QuestionSectionKey = 'general' | 'barber' | 'beauty';

export type QuestionType = 'yes_no' | 'yes_no_detail' | 'text';

export type QuestionScope = 'both' | 'barber' | 'beauty';

export interface AnamneseQuestionConfig {
  id: string;
  section: QuestionSectionKey;
  scope: QuestionScope;
  type: QuestionType;
  label: string;
  detailPlaceholder?: string;
  enabled: boolean;
}

export interface AnamneseTemplate {
  questions: AnamneseQuestionConfig[];
  consentText: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface DynamicAnswerValue {
  answer?: boolean;
  detail?: string;
  text?: string;
}

export interface GeneralHealthSection {
  allergies?: YesNoDetail;
  skinDiseases?: YesNoDetail;
  chronicConditions?: YesNoDetail;
  currentMedication?: YesNoDetail;
  recentSurgeries?: YesNoDetail;
  pregnantOrBreastfeeding?: YesNoDetail;
}

export interface BarberAnamneseSection {
  sensitiveSkinRazor?: boolean;
  ingrownHairsFolliculitis?: boolean;
  dandruffSensitiveScalp?: boolean;
  homeProducts?: string;
  usualStyleLastCut?: string;
}

export interface BeautyAnamneseSection {
  recentFacialLaserPeeling?: YesNoDetail;
  usesAcidsOrRetinol?: boolean;
  essentialOilsSensitivity?: boolean;
  neckBackMigraineIssues?: boolean;
  usesContactLenses?: boolean;
}

export interface AnamneseRecord {
  id: string;
  branch: SalonBranch;
  clientName: string;
  clientPhone: string;
  staffId?: string;
  staffName: string;
  serviceName: string;
  appointmentId?: string;
  generalHealth: GeneralHealthSection;
  barberAnswers?: BarberAnamneseSection;
  beautyAnswers?: BeautyAnamneseSection;
  customAnswers?: Record<string, DynamicAnswerValue>;
  questionSnapshot?: AnamneseQuestionConfig[];
  notes?: string;
  consentAccepted: boolean;
  consentText: string;
  consentAt: string;
  signatureDataUrl: string;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
  createdByRole?: string;
}

export const RGPD_CONSENT_TEXT =
  'Autorizo o tratamento dos meus dados de saúde apenas para segurança dos serviços ALMARE, guardados de forma confidencial, podendo retirar este consentimento a qualquer momento. Confirmo que as informações são verdadeiras e comprometo-me a avisar alterações.';

export const DEFAULT_ANAMNESE_QUESTIONS: AnamneseQuestionConfig[] = [
  // 2. Saúde Geral
  {
    id: 'gh_allergies',
    section: 'general',
    scope: 'both',
    type: 'yes_no_detail',
    label: 'Alergias a cosméticos, látex, metais ou fragrâncias?',
    detailPlaceholder: 'Quais alergias?',
    enabled: true,
  },
  {
    id: 'gh_skin_diseases',
    section: 'general',
    scope: 'both',
    type: 'yes_no_detail',
    label: 'Doenças de pele: eczema, psoríase, rosácea, acne?',
    detailPlaceholder: 'Qual condição ou zona?',
    enabled: true,
  },
  {
    id: 'gh_chronic',
    section: 'general',
    scope: 'both',
    type: 'yes_no_detail',
    label: 'Diabetes, hipertensão ou problemas de circulação?',
    detailPlaceholder: 'Indique qual condição...',
    enabled: true,
  },
  {
    id: 'gh_medication',
    section: 'general',
    scope: 'both',
    type: 'yes_no_detail',
    label: 'Medicação atual? (ex.: anticoagulantes, isotretinoína)',
    detailPlaceholder: 'Qual medicação?',
    enabled: true,
  },
  {
    id: 'gh_surgeries',
    section: 'general',
    scope: 'both',
    type: 'yes_no_detail',
    label: 'Cirurgias ou procedimentos recentes?',
    detailPlaceholder: 'Qual procedimento e há quanto tempo?',
    enabled: true,
  },
  {
    id: 'gh_pregnant',
    section: 'general',
    scope: 'beauty',
    type: 'yes_no_detail',
    label: 'Grávida ou a amamentar?',
    detailPlaceholder: 'Semanas de gestação / detalhe (opcional)',
    enabled: true,
  },

  // 3. Barbearia
  {
    id: 'b_razor',
    section: 'barber',
    scope: 'barber',
    type: 'yes_no',
    label: 'Pele sensível / irrita com navalha?',
    enabled: true,
  },
  {
    id: 'b_folliculitis',
    section: 'barber',
    scope: 'barber',
    type: 'yes_no',
    label: 'Pelos encravados / foliculite?',
    enabled: true,
  },
  {
    id: 'b_scalp',
    section: 'barber',
    scope: 'barber',
    type: 'yes_no',
    label: 'Caspa / couro cabeludo sensível?',
    enabled: true,
  },
  {
    id: 'b_products',
    section: 'barber',
    scope: 'barber',
    type: 'text',
    label: 'Produtos que usa em casa',
    detailPlaceholder: 'Ex: Champô antiqueda, óleo de barba, cera mate...',
    enabled: true,
  },
  {
    id: 'b_style',
    section: 'barber',
    scope: 'barber',
    type: 'text',
    label: 'Estilo habitual / última vez que cortou',
    detailPlaceholder: 'Ex: Fade médio há 3 semanas, barba alinhada...',
    enabled: true,
  },

  // 4. Estética / Head Spa
  {
    id: 'be_laser',
    section: 'beauty',
    scope: 'beauty',
    type: 'yes_no_detail',
    label: 'Laser, peeling ou tratamento facial recente?',
    detailPlaceholder: 'Quando realizou e qual tratamento?',
    enabled: true,
  },
  {
    id: 'be_acids',
    section: 'beauty',
    scope: 'beauty',
    type: 'yes_no',
    label: 'Usa ácidos ou retinol?',
    enabled: true,
  },
  {
    id: 'be_oils',
    section: 'beauty',
    scope: 'beauty',
    type: 'yes_no',
    label: 'Sensibilidade a óleos essenciais / aromas?',
    enabled: true,
  },
  {
    id: 'be_neck',
    section: 'beauty',
    scope: 'beauty',
    type: 'yes_no',
    label: 'Problemas de pescoço, costas ou enxaqueca?',
    enabled: true,
  },
  {
    id: 'be_lenses',
    section: 'beauty',
    scope: 'beauty',
    type: 'yes_no',
    label: 'Usa lentes de contacto?',
    enabled: true,
  },
];

export const DEFAULT_ANAMNESE_TEMPLATE: AnamneseTemplate = {
  questions: DEFAULT_ANAMNESE_QUESTIONS,
  consentText: RGPD_CONSENT_TEXT,
  updatedAt: new Date(0).toISOString(),
};

/**
 * Lê as respostas de uma ficha (seja nova com customAnswers ou antiga com generalHealth/barberAnswers/beautyAnswers)
 * para um mapa unificado por ID de questão.
 */
export function extractAnswersFromRecord(
  record: AnamneseRecord
): Record<string, DynamicAnswerValue> {
  const base: Record<string, DynamicAnswerValue> = {};
  const gh = record.generalHealth || {};
  if (gh.allergies) base.gh_allergies = { answer: gh.allergies.answer, detail: gh.allergies.detail };
  if (gh.skinDiseases)
    base.gh_skin_diseases = { answer: gh.skinDiseases.answer, detail: gh.skinDiseases.detail };
  if (gh.chronicConditions)
    base.gh_chronic = { answer: gh.chronicConditions.answer, detail: gh.chronicConditions.detail };
  if (gh.currentMedication)
    base.gh_medication = {
      answer: gh.currentMedication.answer,
      detail: gh.currentMedication.detail,
    };
  if (gh.recentSurgeries)
    base.gh_surgeries = { answer: gh.recentSurgeries.answer, detail: gh.recentSurgeries.detail };
  if (gh.pregnantOrBreastfeeding)
    base.gh_pregnant = {
      answer: gh.pregnantOrBreastfeeding.answer,
      detail: gh.pregnantOrBreastfeeding.detail,
    };

  if (record.barberAnswers) {
    base.b_razor = { answer: Boolean(record.barberAnswers.sensitiveSkinRazor) };
    base.b_folliculitis = { answer: Boolean(record.barberAnswers.ingrownHairsFolliculitis) };
    base.b_scalp = { answer: Boolean(record.barberAnswers.dandruffSensitiveScalp) };
    base.b_products = { text: record.barberAnswers.homeProducts || '' };
    base.b_style = { text: record.barberAnswers.usualStyleLastCut || '' };
  }

  if (record.beautyAnswers) {
    if (record.beautyAnswers.recentFacialLaserPeeling) {
      base.be_laser = {
        answer: record.beautyAnswers.recentFacialLaserPeeling.answer,
        detail: record.beautyAnswers.recentFacialLaserPeeling.detail,
      };
    }
    base.be_acids = { answer: Boolean(record.beautyAnswers.usesAcidsOrRetinol) };
    base.be_oils = { answer: Boolean(record.beautyAnswers.essentialOilsSensitivity) };
    base.be_neck = { answer: Boolean(record.beautyAnswers.neckBackMigraineIssues) };
    base.be_lenses = { answer: Boolean(record.beautyAnswers.usesContactLenses) };
  }

  if (record.customAnswers) {
    Object.entries(record.customAnswers).forEach(([k, v]) => {
      base[k] = v;
    });
  }

  return base;
}

export function resolveQuestionsForRecord(
  record: AnamneseRecord,
  liveTemplate: AnamneseTemplate
): AnamneseQuestionConfig[] {
  const source =
    record.questionSnapshot && record.questionSnapshot.length > 0
      ? record.questionSnapshot
      : liveTemplate.questions;
  return source.filter(
    (q) => q.enabled !== false && (q.scope === 'both' || q.scope === record.branch)
  );
}
