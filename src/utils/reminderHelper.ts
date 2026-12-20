import { Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { Appointment, SalonBranch } from '../types';
import AsyncStorage from '@react-native-async-storage/async-storage';

const REMINDERS_STORAGE_KEY = '@almare_scheduled_reminders';
const REMINDER_ANDROID_CHANNEL_ID = 'almare-reminders';

export interface ReminderLeadOption {
  minutes: number;
  label: string;
  shortLabel: string;
}

export const REMINDER_LEAD_OPTIONS: ReminderLeadOption[] = [
  { minutes: 15, label: '15 minutos antes', shortLabel: '15 min' },
  { minutes: 30, label: '30 minutos antes', shortLabel: '30 min' },
  { minutes: 60, label: '1 hora antes', shortLabel: '1h' },
  { minutes: 120, label: '2 horas antes', shortLabel: '2h' },
  { minutes: 1440, label: '24 horas antes', shortLabel: '24h' },
];

export interface ScheduledReminder {
  id: string;
  appointmentId: string;
  branch: SalonBranch;
  clientName: string;
  clientPhone: string;
  serviceName: string;
  staffName: string;
  date: string;
  timeSlot: string;
  notifyAt: string; // ISO string
  minutesBefore?: number;
  nativeNotificationId?: string;
  notified: boolean;
}

/**
 * Returns the Date object for the appointment
 */
export function getAppointmentDateTime(dateStr: string, timeSlotStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = timeSlotStr.split(':').map(Number);
  return new Date(year, (month || 1) - 1, day || 1, hours || 0, minutes || 0, 0);
}

/**
 * Calculates the reminder Date object for a configurable number of minutes before the appointment
 */
export function getReminderDateTime(
  dateStr: string,
  timeSlotStr: string,
  minutesBefore = 120
): Date {
  const appDate = getAppointmentDateTime(dateStr, timeSlotStr);
  return new Date(appDate.getTime() - minutesBefore * 60 * 1000);
}

/**
 * Calculates exactly 2 hours before the appointment (backward-compatible wrapper)
 */
export function getTwoHoursBeforeDateTime(dateStr: string, timeSlotStr: string): Date {
  return getReminderDateTime(dateStr, timeSlotStr, 120);
}

/**
 * Returns a human-readable Portuguese label for a reminder lead time in minutes
 */
export function formatLeadTimeLabel(minutesBefore: number): string {
  if (minutesBefore >= 1440 && minutesBefore % 1440 === 0) {
    const days = minutesBefore / 1440;
    return days === 1 ? '24 horas' : `${days} dias`;
  }
  if (minutesBefore >= 60 && minutesBefore % 60 === 0) {
    const hours = minutesBefore / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  return `${minutesBefore} minutos`;
}

/**
 * Returns the best default lead time (in minutes) that is still in the future, or null if < 15 min away
 */
export function getDefaultReminderMinutes(
  dateStr: string,
  timeSlotStr: string,
  now: Date = new Date()
): number | null {
  const appTime = getAppointmentDateTime(dateStr, timeSlotStr).getTime();
  const minutesUntil = Math.floor((appTime - now.getTime()) / 60000);

  if (minutesUntil > 120) return 120;
  if (minutesUntil > 60) return 60;
  if (minutesUntil > 30) return 30;
  if (minutesUntil > 15) return 15;
  return null;
}

/**
 * Formats the real remaining time until the appointment in natural Portuguese
 */
export function formatTimeUntilAppointment(
  dateStr: string,
  timeSlotStr: string,
  now: Date = new Date()
): string {
  const appTime = getAppointmentDateTime(dateStr, timeSlotStr).getTime();
  const diffMin = Math.round((appTime - now.getTime()) / 60000);

  if (diffMin <= 1) return 'agora mesmo';
  if (diffMin < 60) return `daqui a ${diffMin} minutos`;

  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;

  if (hours >= 24) {
    const days = Math.round(hours / 24);
    return days === 1 ? 'daqui a 24 horas' : `daqui a ${days} dias`;
  }

  if (mins <= 4) {
    return hours === 1 ? 'daqui a 1 hora' : `daqui a ${hours} horas`;
  }
  if (mins >= 56) {
    const roundedHours = hours + 1;
    return roundedHours === 1 ? 'daqui a 1 hora' : `daqui a ${roundedHours} horas`;
  }
  return `daqui a ${hours}h${String(mins).padStart(2, '0')}`;
}

/**
 * Builds an accurate notification message using the real remaining time to the appointment
 */
export function buildReminderNotificationBody(
  rem: {
    clientName: string;
    serviceName: string;
    staffName: string;
    date: string;
    timeSlot: string;
  },
  now: Date = new Date()
): string {
  const appDate = getAppointmentDateTime(rem.date, rem.timeSlot);
  const sameDay =
    appDate.getFullYear() === now.getFullYear() &&
    appDate.getMonth() === now.getMonth() &&
    appDate.getDate() === now.getDate();

  const whenDay = sameDay ? 'hoje' : `no dia ${formatDatePT(rem.date)}`;
  const remaining = formatTimeUntilAppointment(rem.date, rem.timeSlot, now);

  return `Olá ${rem.clientName}! A sua marcação para ${rem.serviceName} com ${rem.staffName} é ${whenDay} às ${rem.timeSlot} (${remaining}). Esperamos por si!`;
}

/**
 * Formats time as HH:MM
 */
export function formatTimeHHMM(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Formats date as DD/MM/YYYY
 */
export function formatDatePT(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

/**
 * Formats a Date to iCalendar local datetime format: YYYYMMDDTHHMMSS
 */
function toICSLocalDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());
  return `${year}${month}${day}T${hours}${minutes}${seconds}`;
}

/**
 * Formats a Date to Google Calendar UTC string: YYYYMMDDTHHMMSSZ
 */
function toGoogleCalendarUTC(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

/**
 * Builds the .ics file content with a configurable alarm before the appointment
 */
export function buildICSContent(
  appointment: Appointment,
  shopName: string,
  shopAddress: string,
  minutesBefore = 120
): string {
  const startDate = getAppointmentDateTime(appointment.date, appointment.timeSlot);
  const durationMin = appointment.serviceDuration || 30;
  const endDate = new Date(startDate.getTime() + durationMin * 60 * 1000);

  const startStr = toICSLocalDateTime(startDate);
  const endStr = toICSLocalDateTime(endDate);
  const nowStr = toICSLocalDateTime(new Date());

  const branchLabel = appointment.branch === 'barber' ? 'Barber' : 'Beauty';
  const title = `Almare ${branchLabel} - ${appointment.serviceName}`;
  const description = `Marcação Almare ${branchLabel}\\nCliente: ${appointment.clientName}\\nProfissional: ${appointment.staffName}\\nServiço: ${appointment.serviceName}\\nValor: ${appointment.servicePrice} €\\nData: ${formatDatePT(appointment.date)} às ${appointment.timeSlot}`;
  const leadLabel = formatLeadTimeLabel(minutesBefore);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Almare Salons//PT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:almare-${appointment.id}-${Date.now()}@almare.pt`,
    `DTSTAMP:${nowStr}`,
    `DTSTART:${startStr}`,
    `DTEND:${endStr}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${description}`,
    `LOCATION:${shopAddress}`,
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    `TRIGGER:-PT${minutesBefore}M`,
    'ACTION:DISPLAY',
    `DESCRIPTION:Lembrete: A sua marcação na Almare é daqui a ${leadLabel} (${appointment.timeSlot})!`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Downloads or opens the .ics file for Apple Calendar, Android Calendar, Outlook, etc.
 */
export function addToDeviceCalendar(
  appointment: Appointment,
  shopName: string,
  shopAddress: string,
  minutesBefore = 120
): boolean {
  try {
    const icsData = buildICSContent(appointment, shopName, shopAddress, minutesBefore);

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `marcacao-almare-${appointment.date}.ics`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      return true;
    } else {
      const uri = `data:text/calendar;charset=utf-8,${encodeURIComponent(icsData)}`;
      Linking.openURL(uri).catch(() => {
        // Fallback to Google Calendar if data: fails
        openGoogleCalendar(appointment, shopName, shopAddress, minutesBefore);
      });
      return true;
    }
  } catch (err) {
    console.error('Error downloading .ics calendar:', err);
    return false;
  }
}

/**
 * Opens Google Calendar event creation with configurable alert note
 */
export function openGoogleCalendar(
  appointment: Appointment,
  shopName: string,
  shopAddress: string,
  minutesBefore = 120
): void {
  const startDate = getAppointmentDateTime(appointment.date, appointment.timeSlot);
  const durationMin = appointment.serviceDuration || 30;
  const endDate = new Date(startDate.getTime() + durationMin * 60 * 1000);

  const startUTC = toGoogleCalendarUTC(startDate);
  const endUTC = toGoogleCalendarUTC(endDate);

  const branchLabel = appointment.branch === 'barber' ? 'Barber' : 'Beauty';
  const title = encodeURIComponent(`Almare ${branchLabel} - ${appointment.serviceName}`);
  const leadLabel = formatLeadTimeLabel(minutesBefore);
  const details = encodeURIComponent(
    `Marcação confirmada no ${shopName} para ${appointment.clientName} com ${appointment.staffName}.\nServiço: ${appointment.serviceName}\nValor: ${appointment.servicePrice} €\n⏰ Lembrete: ${leadLabel} antes!`
  );
  const location = encodeURIComponent(shopAddress);

  const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startUTC}/${endUTC}&details=${details}&location=${location}`;
  Linking.openURL(url);
}

/**
 * Ensures the Android notification channel exists (required on Android 8+)
 */
async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(REMINDER_ANDROID_CHANNEL_ID, {
      name: 'Lembretes de Marcação',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#D4AF37',
      sound: 'default',
    });
  } catch (err) {
    console.warn('Could not configure Android notification channel:', err);
  }
}

/**
 * Requests device/browser notification permission
 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'web') {
    try {
      await ensureAndroidNotificationChannel();
      const existing = await Notifications.getPermissionsAsync();
      if (existing.status === 'granted') {
        return true;
      }
      const requested = await Notifications.requestPermissionsAsync();
      return requested.status === 'granted';
    } catch (err) {
      console.warn('Error requesting native notification permission:', err);
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      return true;
    }
    if (Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      return permission === 'granted';
    }
  }
  return false;
}

/**
 * Removes any scheduled local/native reminder for a given appointment
 */
export async function cancelScheduledReminder(appointmentId: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return;
    const reminders: ScheduledReminder[] = JSON.parse(raw);

    if (Platform.OS !== 'web') {
      for (const rem of reminders) {
        if (rem.appointmentId === appointmentId && rem.nativeNotificationId) {
          try {
            await Notifications.cancelScheduledNotificationAsync(rem.nativeNotificationId);
          } catch {
            // ignore if already cancelled/fired
          }
        }
      }
    }

    const filtered = reminders.filter(r => r.appointmentId !== appointmentId);
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(filtered));
  } catch (err) {
    console.error('Error cancelling reminder:', err);
  }
}

/**
 * Schedules a native/browser reminder notification for a configurable lead time before the appointment
 */
export async function scheduleReminder(
  appointment: Appointment,
  shopName: string,
  minutesBefore = 120
): Promise<{ success: boolean; notifyAt: Date; message: string }> {
  const notifyAt = getReminderDateTime(appointment.date, appointment.timeSlot, minutesBefore);
  const now = new Date();
  const delayMs = notifyAt.getTime() - now.getTime();
  const branchLabel = appointment.branch === 'barber' ? 'Barber' : 'Beauty';
  const leadLabel = formatLeadTimeLabel(minutesBefore);

  // Cancel any previous native/stored reminder for this appointment first
  await cancelScheduledReminder(appointment.id);

  const raw = await AsyncStorage.getItem(REMINDERS_STORAGE_KEY);
  let reminders: ScheduledReminder[] = raw ? JSON.parse(raw) : [];
  reminders = reminders.filter(r => r.appointmentId !== appointment.id);

  // Never schedule a reminder whose trigger time is already in the past
  if (delayMs <= 0) {
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
    const remaining = formatTimeUntilAppointment(appointment.date, appointment.timeSlot, now);
    return {
      success: false,
      notifyAt,
      message: `A sua marcação é ${remaining} — escolha um intervalo menor.`,
    };
  }

  const permissionGranted = await requestNotificationPermission();
  let nativeNotificationId: string | undefined;

  if (Platform.OS !== 'web' && permissionGranted) {
    try {
      await ensureAndroidNotificationChannel();
      nativeNotificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: `⏰ Lembrete Almare ${branchLabel}`,
          body: buildReminderNotificationBody(appointment, notifyAt),
          sound: true,
          data: {
            appointmentId: appointment.id,
            branch: appointment.branch,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: notifyAt,
          channelId: REMINDER_ANDROID_CHANNEL_ID,
        },
      });
    } catch (err) {
      console.warn('Failed to schedule native notification:', err);
    }
  }

  const newReminder: ScheduledReminder = {
    id: `rem-${Date.now()}`,
    appointmentId: appointment.id,
    branch: appointment.branch,
    clientName: appointment.clientName,
    clientPhone: appointment.clientPhone,
    serviceName: appointment.serviceName,
    staffName: appointment.staffName,
    date: appointment.date,
    timeSlot: appointment.timeSlot,
    notifyAt: notifyAt.toISOString(),
    minutesBefore,
    nativeNotificationId,
    notified: false,
  };

  reminders.push(newReminder);
  await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));

  const timeStr = formatTimeHHMM(notifyAt);
  const dateStr = formatDatePT(
    `${notifyAt.getFullYear()}-${String(notifyAt.getMonth() + 1).padStart(2, '0')}-${String(notifyAt.getDate()).padStart(2, '0')}`
  );

  // If in web browser, schedule timeout if within reasonable range (e.g. next 24h)
  if (Platform.OS === 'web' && permissionGranted && delayMs > 0 && delayMs < 24 * 60 * 60 * 1000) {
    setTimeout(() => {
      try {
        new Notification(`Almare ${branchLabel} - Lembrete`, {
          body: buildReminderNotificationBody(appointment, new Date()),
          icon: '/assets/logo.jpg',
        });
      } catch (e) {
        console.error('Error firing timeout notification:', e);
      }
    }, delayMs);
  }

  if (Platform.OS !== 'web' && !permissionGranted) {
    return {
      success: false,
      notifyAt,
      message: `Permissão de notificações desativada no telemóvel. Ative nas definições para receber o aviso às ${timeStr}.`,
    };
  }

  const message = `Lembrete agendado para ${dateStr} às ${timeStr} (${leadLabel} antes).`;
  return { success: true, notifyAt, message };
}

/**
 * Backward-compatible wrapper: schedules using the smartest valid lead time (default 2h if still in the future)
 */
export async function scheduleTwoHourReminder(
  appointment: Appointment,
  shopName: string
): Promise<{ success: boolean; notifyAt: Date; message: string }> {
  const bestMinutes = getDefaultReminderMinutes(appointment.date, appointment.timeSlot);
  if (bestMinutes === null) {
    const appDate = getAppointmentDateTime(appointment.date, appointment.timeSlot);
    return {
      success: false,
      notifyAt: appDate,
      message: `A sua marcação é ${formatTimeUntilAppointment(appointment.date, appointment.timeSlot)}.`,
    };
  }
  return scheduleReminder(appointment, shopName, bestMinutes);
}

/**
 * Checks all stored scheduled reminders and triggers any that are due
 */
export async function checkAndTriggerDueReminders(
  onReminderTriggered?: (reminder: ScheduledReminder) => void
): Promise<ScheduledReminder[]> {
  try {
    const raw = await AsyncStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return [];

    const reminders: ScheduledReminder[] = JSON.parse(raw);
    const nowDate = new Date();
    const now = nowDate.getTime();
    let updated = false;
    const triggeredList: ScheduledReminder[] = [];

    for (const rem of reminders) {
      if (!rem.notified) {
        const notifyTime = new Date(rem.notifyAt).getTime();
        const appTime = getAppointmentDateTime(rem.date, rem.timeSlot).getTime();
        // Trigger only if notifyTime has arrived AND appointment hasn't already started
        if (now >= notifyTime && now <= appTime) {
          rem.notified = true;
          updated = true;
          triggeredList.push(rem);

          const branchLabel = rem.branch === 'barber' ? 'Barber' : 'Beauty';
          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification(`Almare ${branchLabel} - Lembrete de Marcação`, {
                body: buildReminderNotificationBody(rem, nowDate),
                icon: '/assets/logo.jpg',
              });
            } catch (e) {
              console.error('Error firing due notification:', e);
            }
          }

          if (onReminderTriggered) {
            onReminderTriggered(rem);
          }
        } else if (now > appTime) {
          // Appointment already started or passed — mark notified so it never fires late
          rem.notified = true;
          updated = true;
        }
      }
    }

    if (updated) {
      await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
    }

    return triggeredList;
  } catch (err) {
    console.error('Error in checkAndTriggerDueReminders:', err);
    return [];
  }
}

/**
 * Normalizes a phone number for wa.me URLs (digits only, with 351 prefix if 9 digits).
 */
export function formatWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '');
  if (!digits) return '';
  return digits.length === 9 ? `351${digits}` : digits.startsWith('351') ? digits : `351${digits}`;
}

/**
 * Generates the WhatsApp link for the gestor to notify the client 2 hours before
 */
export function getGestorNotifyClientWhatsAppUrl(
  appointment: Appointment,
  shopName: string
): string {
  const isBarber = appointment.branch === 'barber';
  const salonName = isBarber ? 'Almare Barber Shop' : 'Almare Beauty Salon';
  const text = encodeURIComponent(
    `Olá ${appointment.clientName}! Lembramos que tem marcação hoje às ${appointment.timeSlot} no ${salonName} para ${appointment.serviceName} com ${appointment.staffName}. Por favor compareça com alguns minutos de antecedência. Qualquer imprevisto, responda a esta mensagem. Até já!`
  );

  const fullPhone = formatWhatsAppPhone(appointment.clientPhone);
  return `https://wa.me/${fullPhone}?text=${text}`;
}

/**
 * Generates the luxury Concierge WhatsApp link for the gestor to request Experience payment validation (NIB/IBAN or Entidade & Referência)
 */
export function getGestorExperiencePaymentWhatsAppUrl(
  appointment: Appointment,
  paymentData?: {
    ibanNumber?: string;
    nibNumber?: string;
    multibancoEntity?: string;
    multibancoReference?: string;
    paymentHolder?: string;
  }
): string {
  const cleanName = appointment.clientName.replace(' (Acompanhante • Exp. a 2)', '');
  const restName = appointment.experienceSelection?.restaurantName || 'restaurante parceiro';
  const menuName = appointment.experienceSelection?.menuName || 'Menu Selecionado';
  const datePT = formatDatePT(appointment.date);
  const priceVal = appointment.servicePrice > 0 ? `${appointment.servicePrice.toFixed(2)} €` : '190.00 €';

  const detailsLines: string[] = [];
  if (paymentData?.ibanNumber?.trim()) {
    detailsLines.push(`• IBAN: ${paymentData.ibanNumber.trim()}`);
  }
  if (paymentData?.nibNumber?.trim()) {
    detailsLines.push(`• NIB: ${paymentData.nibNumber.trim()}`);
  }
  if (paymentData?.multibancoEntity?.trim() && paymentData?.multibancoReference?.trim()) {
    detailsLines.push(
      `• Multibanco — Entidade: ${paymentData.multibancoEntity.trim()} | Referência: ${paymentData.multibancoReference.trim()}`
    );
  }
  if (paymentData?.paymentHolder?.trim()) {
    detailsLines.push(`• Titular: ${paymentData.paymentHolder.trim()}`);
  }

  const paymentBlock =
    detailsLines.length > 0
      ? `\n\nDados de Pagamento (${priceVal}):\n${detailsLines.join('\n')}`
      : `\n\nValor da Experiência: ${priceVal} (por NIB/IBAN ou Entidade e Referência).`;

  const text = encodeURIComponent(
    `Olá ${cleanName}! ✨ Estamos a ultimar todos os preparativos para a vossa Grand Romance Experience no dia ${datePT} às ${appointment.timeSlot} na Almare e a confirmar a vossa mesa privada no restaurante ${restName} (${menuName}).\n\nA reserva requer um pré-pagamento mínimo de 50% no agendamento (cancelamento com reembolso até 24h antes; após esse prazo não será reembolsado).${paymentBlock}\n\nAssim que efetuar o pagamento, pode indicar na app ou enviar-nos o comprovativo por aqui. Muito obrigado e até breve!`
  );

  const fullPhone = formatWhatsAppPhone(appointment.clientPhone);
  return `https://wa.me/${fullPhone}?text=${text}`;
}

/**
 * Generates a quick WhatsApp link for the gestor to acknowledge/contact a client
 * right after a new booking arrives.
 */
export function getGestorNewBookingWhatsAppUrl(appointment: Appointment): string {
  const isBarber = appointment.branch === 'barber';
  const salonName = isBarber ? 'Almare Barber Shop' : 'Almare Beauty Salon';
  const cleanName = appointment.clientName.replace(' (Acompanhante • Exp. a 2)', '');
  const datePT = formatDatePT(appointment.date);

  const text = encodeURIComponent(
    `Olá ${cleanName}! Recebemos a sua nova marcação no ${salonName} para ${appointment.serviceName} com ${appointment.staffName} no dia ${datePT} às ${appointment.timeSlot}. Qualquer questão ou alteração, estamos ao dispor por aqui. Até breve!`
  );

  const fullPhone = formatWhatsAppPhone(appointment.clientPhone);
  return `https://wa.me/${fullPhone}?text=${text}`;
}
