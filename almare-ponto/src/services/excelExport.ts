import * as XLSX from 'xlsx';
import { Appointment, AttendanceRecord } from '../types';
import { computeDailySummaries } from './storageService';

export function exportAttendanceToExcel(
  records: AttendanceRecord[],
  appointments: Appointment[],
  periodLabel: string
): void {
  const wb = XLSX.utils.book_new();

  // 1. Registos detalhados de Ponto
  const sortedRecords = [...records].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const pontoRows = sortedRecords.map((r) => ({
    Data: r.date,
    Hora: r.time,
    Funcionário: r.staffName,
    Área: r.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty',
    Tipo: r.type === 'in' ? 'Entrada' : 'Saída',
    Observações: r.note || '',
  }));

  const wsPonto = XLSX.utils.json_to_sheet(
    pontoRows.length
      ? pontoRows
      : [{ Data: 'Sem registos', Hora: '', Funcionário: '', Área: '', Tipo: '', Observações: '' }]
  );
  wsPonto['!cols'] = [
    { wch: 13 },
    { wch: 11 },
    { wch: 24 },
    { wch: 16 },
    { wch: 12 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsPonto, 'Registos de Ponto');

  // 2. Resumo diário de horas por funcionário
  const summaries = computeDailySummaries(records);
  const summaryRows = summaries.map((s) => ({
    Data: s.date,
    Funcionário: s.staffName,
    Área: s.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty',
    'Primeira Entrada': s.firstIn,
    'Última Saída': s.lastOut,
    'Nº Registos': s.punchCount,
    'Total Horas': s.formattedHours,
    'Total Minutos': s.totalMinutes,
  }));

  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length
      ? summaryRows
      : [{ Data: 'Sem registos', Funcionário: '', Área: '', 'Primeira Entrada': '', 'Última Saída': '', 'Nº Registos': 0, 'Total Horas': '0h 00m', 'Total Minutos': 0 }]
  );
  wsSummary['!cols'] = [
    { wch: 13 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 15 },
    { wch: 13 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo de Horas');

  // 3. Marcações dos Funcionários
  const apptRows = appointments.map((a) => ({
    Data: a.date,
    Hora: a.timeSlot,
    Funcionário: a.staffName,
    Área: a.branch === 'barber' ? 'Almare Barber' : 'Almare Beauty',
    Cliente: a.clientName,
    Telemóvel: a.clientPhone,
    Serviço: a.serviceName,
    'Duração (min)': a.serviceDuration,
    'Preço (€)': a.servicePrice,
    Estado:
      a.status === 'confirmed'
        ? 'Confirmada'
        : a.status === 'completed'
        ? 'Concluída'
        : 'Cancelada',
  }));

  const wsAppts = XLSX.utils.json_to_sheet(
    apptRows.length
      ? apptRows
      : [{ Data: 'Sem marcações', Hora: '', Funcionário: '', Área: '', Cliente: '', Telemóvel: '', Serviço: '', 'Duração (min)': 0, 'Preço (€)': 0, Estado: '' }]
  );
  wsAppts['!cols'] = [
    { wch: 13 },
    { wch: 9 },
    { wch: 22 },
    { wch: 15 },
    { wch: 22 },
    { wch: 16 },
    { wch: 30 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAppts, 'Marcações');

  const safeLabel = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Almare_Ponto_Marcacoes_${safeLabel}.xlsx`);
}
