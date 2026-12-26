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

export interface GeneralHealthSection {
  allergies: YesNoDetail; // Alergias a cosméticos, látex, metais ou fragrâncias? Quais?
  skinDiseases: YesNoDetail; // Doenças de pele: eczema, psoríase, rosácea, acne?
  chronicConditions: YesNoDetail; // Diabetes, hipertensão ou problemas de circulação?
  currentMedication: YesNoDetail; // Medicação atual? (ex.: anticoagulantes, isotretinoína)
  recentSurgeries: YesNoDetail; // Cirurgias ou procedimentos recentes?
  pregnantOrBreastfeeding?: YesNoDetail; // Grávida ou a amamentar? (mostrar só em estética)
}

export interface BarberAnamneseSection {
  sensitiveSkinRazor: boolean; // Pele sensível / irrita com navalha? Sim/Não
  ingrownHairsFolliculitis: boolean; // Pelos encravados / foliculite? Sim/Não
  dandruffSensitiveScalp: boolean; // Caspa / couro cabeludo sensível? Sim/Não
  homeProducts: string; // Produtos que usa em casa [texto livre]
  usualStyleLastCut: string; // Estilo habitual / última vez que cortou [texto livre]
}

export interface BeautyAnamneseSection {
  recentFacialLaserPeeling: YesNoDetail; // Laser, peeling ou tratamento facial recente? Quando?
  usesAcidsOrRetinol: boolean; // Usa ácidos ou retinol? Sim/Não
  essentialOilsSensitivity: boolean; // Sensibilidade a óleos essenciais/aromas? Sim/Não
  neckBackMigraineIssues: boolean; // Problemas de pescoço, costas ou enxaqueca? Sim/Não
  usesContactLenses: boolean; // Usa lentes de contacto? Sim/Não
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
  notes?: string;
  consentAccepted: boolean;
  consentText: string;
  consentAt: string;
  signatureDataUrl: string;
  createdAt: string;
  updatedAt?: string;
  createdByRole?: string;
}

export const RGPD_CONSENT_TEXT =
  'Autorizo o tratamento dos meus dados de saúde apenas para segurança dos serviços ALMARE, guardados de forma confidencial, podendo retirar este consentimento a qualquer momento. Confirmo que as informações são verdadeiras e comprometo-me a avisar alterações.';
