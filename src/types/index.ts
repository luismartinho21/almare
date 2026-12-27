export type SalonBranch = 'barber' | 'beauty';

export type UserRole = 'client' | 'gestor_barber' | 'gestor_beauty' | 'staff' | 'admin';

export interface ExperienceMenuItem {
  id: string;
  name: string;
  description: string;
  priceSupplement?: number;
}

export interface ExperienceRestaurant {
  id: string;
  name: string;
  cuisine: string;
  location: string;
  description: string;
  image?: string;
  menus: ExperienceMenuItem[];
}

export interface ServiceExperienceConfig {
  enabled: boolean;
  title: string; // Ex: "Experiência Romântica com Jantar"
  instruction?: string;
  restaurants: ExperienceRestaurant[];
}

export interface BookingExperienceSelection {
  serviceId: string;
  restaurantId: string;
  restaurantName: string;
  menuId: string;
  menuName: string;
  priceSupplement?: number;
  notes?: string;
}

export interface ServiceScheduleConfig {
  enabled: boolean;
  mode: 'weekly' | 'monthly' | 'specific_dates';
  weekdays?: number[]; // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
  monthDays?: number[]; // 1..31
  specificDates?: string[]; // YYYY-MM-DD
  allowedSlots?: string[]; // HH:MM; se vazio/omitido, todos os horários do salão
}

export interface ServiceZoneOption {
  id: string;
  name: string;
  priceSupplement?: number;
  durationSupplement?: number;
}

export interface ServiceZoneConfig {
  enabled: boolean;
  title?: string;
  instruction?: string;
  allowMultiple?: boolean;
  zones: ServiceZoneOption[];
}

export interface Service {
  id: string;
  branch: SalonBranch;
  category: string;
  name: string;
  description: string; // Descrição curta que aparece no cartão principal
  longDescription?: string; // Descrição completa que aparece ao clicar em "Saber mais"
  price: number;
  durationMinutes: number;
  iconName: string;
  compatibleExtraIds?: string[]; // IDs dos extras específicos que podem ser associados a este serviço
  experienceConfig?: ServiceExperienceConfig; // Configuração especial de experiência (ex: restaurante e menu)
  zoneConfig?: ServiceZoneConfig; // Configuração de zonas / mini-zonas selecionáveis pelo cliente
  scheduleConfig?: ServiceScheduleConfig; // Horários personalizados do serviço (semanal, mensal ou datas específicas)
  defaultStaffId?: string; // ID do especialista pré-selecionado ou 'no_preference' (omitido = cliente escolhe)
  allowedStaffIds?: string[]; // Lista de IDs de colaboradores autorizados (vazio/omitido = qualquer especialista da área)
  blocksOppositeBranch?: boolean; // Bloqueia o mesmo horário no outro ramo (ex: Head Spa Dual, Grand Romance Experience)
  requiresAllBranchStaff?: boolean; // Ocupa todos os colaboradores ativos do ramo neste horário (ex: Gentleman & Junior)
  additionalBlockedStaffIds?: string[]; // IDs de colaboradores adicionais (mesmo ramo ou ramo oposto) que também ficam bloqueados neste horário
  blockedServiceIds?: string[]; // IDs de outros serviços que NÃO podem ser marcados enquanto este serviço/experiência estiver a decorrer
  sharedResource?: string; // Recurso/gabinete partilhado (ex: 'gabinete_beauty' para Pedicure e Estética Facial)
}

export interface StaffMember {
  id: string;
  branch: SalonBranch;
  name: string;
  roleTitle: string;
  avatar: string;
  phone: string;
  rating: number;
  specialties: string[];
  workingHours: {
    start: string; // e.g. "09:00"
    end: string;   // e.g. "19:00"
    lunchStart?: string; // e.g. "12:00"
    lunchEnd?: string;   // e.g. "14:00"
  };
  workDays?: string; // e.g. "Terça a Sábado"
  status?: 'active' | 'leave' | 'vacation' | 'inactive'; // e.g. ativo, de baixa, férias, inativo
  absenceNote?: string; // e.g. "Baixa médica por 3 dias", "Férias"
  unavailableDates?: string[]; // Datas específicas de ausência (YYYY-MM-DD)
  pin?: string; // Código de acesso pessoal único do colaborador (4 dígitos)
}

export type AppointmentStatus = 'confirmed' | 'completed' | 'cancelled';

export type StripePaymentStatus = 'pending' | 'deposit_paid' | 'paid' | 'refunded';

/**
 * Representação pública e anónima de uma vaga ocupada (coleção `bookedSlots`).
 * Não contém NENHUM dado pessoal (sem nome, sem telemóvel, sem notas).
 */
export interface BookedSlot {
  id: string;
  branch: SalonBranch;
  staffId: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM
  serviceDuration: number;
  status: AppointmentStatus;
}

export interface Appointment {
  id: string;
  branch: SalonBranch;
  clientName: string;
  clientPhone: string;
  serviceId: string;       // Primary service ID (or joined)
  serviceName: string;     // Joined names of all selected services
  servicePrice: number;    // Grand total price (€)
  serviceDuration: number; // Grand total duration (min)
  servicesList?: Service[]; // Full array of selected services
  selectedZonesMap?: Record<string, ServiceZoneOption[]>; // Zonas selecionadas por serviço (suplementos de preço/duração)
  experienceSelection?: BookingExperienceSelection; // Detalhes do restaurante e menu escolhidos
  experiencePaymentStatus?: 'pending' | 'client_reported_paid' | 'paid'; // Estado do pagamento NIB/IBAN ou Entidade/Referência
  paymentReportedAt?: string; // Data/hora em que o cliente indicou que pagou
  linkedAppointmentId?: string; // ID da marcação espelho no ramo oposto (Experiência a 2)
  isExperiencePartnerSlot?: boolean; // Bloqueio automático do acompanhante no outro ramo
  staffId: string;
  staffName: string;
  additionalBlockedStaffIds?: string[]; // Colaboradores adicionais bloqueados automaticamente neste horário
  blockedServiceIds?: string[]; // IDs de serviços bloqueados enquanto esta marcação estiver a decorrer
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM
  status: AppointmentStatus;
  createdAt: string;
  completedAt?: string; // ISO timestamp de quando foi marcada como concluída
  notes?: string;
  reminderEnabled?: boolean;
  reminderNotified?: boolean;
  // Pré-pagamento Stripe (retrocompatível)
  amountPaid?: number;
  depositPercent?: 50 | 100;
  paymentStatus?: StripePaymentStatus;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  paidAt?: string;
  // Ifthenpay MB WAY (escritos pelo servidor)
  paymentProvider?: 'stripe' | 'ifthenpay';
  ifthenpayOrderId?: string;
  ifthenpayRequestId?: string;
  // Remarcação (histórico e controlo de limite do cliente)
  rescheduleCount?: number;
  rescheduledAt?: string;
  rescheduledBy?: 'client' | 'gestor';
  rescheduledFrom?: {
    date: string;
    timeSlot: string;
    staffId?: string;
    staffName?: string;
  };
}

export interface ClientHistoryNote {
  id: string;
  clientName: string;
  clientPhone: string;
  staffId: string;
  staffName: string;
  branch: SalonBranch;
  date: string; // YYYY-MM-DD
  serviceName: string;
  details: string; // Details of haircut / hair color / treatment
  createdAt: string;
}

export interface RolePinsConfig {
  adminPin: string;         // Default: '9999'
  gestorBarberPin: string;  // Default: '1111'
  gestorBeautyPin: string;  // Default: '2222'
  staffPin: string;         // Default: '3333'
}

export interface GestorProfile {
  name: string;
  roleTitle: string;
  phone: string;
  email?: string;
}

export interface BusinessConfig {
  barberShopName: string;
  barberAddress: string;
  barberPhone: string;
  barberOpenDays: string;
  beautyShopName: string;
  beautyAddress: string;
  beautyPhone: string;
  beautyOpenDays: string;
  slotIntervalMinutes: number;
  pins: RolePinsConfig;
  gestorBarberProfile?: GestorProfile;
  gestorBeautyProfile?: GestorProfile;
  mbwayPhone?: string;
  mbwayPhoneBeauty?: string;
  ibanNumber?: string;
  nibNumber?: string;
  multibancoEntity?: string;
  multibancoReference?: string;
  paymentHolder?: string;
  financialResetAtAll?: string;
  financialResetAtBarber?: string;
  financialResetAtBeauty?: string;
  // Integração Stripe Checkout (chaves secretas vivem apenas no servidor)
  paymentApiBaseUrl?: string;
  stripeEnabled?: boolean;
  // Ifthenpay MB WAY (as chaves vivem apenas no servidor)
  ifthenpayEnabled?: boolean;
  ifthenpayApiBaseUrl?: string;
}
