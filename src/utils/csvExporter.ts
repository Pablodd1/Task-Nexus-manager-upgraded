import { Lead, Task, User } from '../types';
import {
  formatCurrency,
  formatDate,
  getLeadOriginCategory,
  isLinkedInLead,
  doesLeadBelongToAdvisor,
  doesTaskBelongToAdvisor,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId
} from '../utils';
import { getLeadVerificationStatus, isLeadChecked, VERIFICATION_LABELS } from './leadEqualDistribution';

export interface ElaboratedCSVExportOptions {
  leads: Lead[];
  tasks: Task[];
  users: User[];
  currentUser?: User;
  sourceView: 'Pipeline' | 'Dashboard';
  activeFiltersSummary?: string;
  filenamePrefix?: string;
}

const STATUS_LABELS: Record<string, string> = {
  no_contactado: 'No Contactado',
  contactado: 'Contactado',
  cotizacion: 'En Cotización',
  cerrado: 'Venta Cerrada',
  perdido: 'Perdido'
};

const PRIORITY_LABELS: Record<string, string> = {
  high: 'Alta (Urgente)',
  medium: 'Media',
  low: 'Baja'
};

function escapeCSVCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  const cleaned = String(value)
    .replace(/\r\n/g, ' | ')
    .replace(/\n/g, ' | ')
    .replace(/\r/g, ' | ')
    .replace(/"/g, '""')
    .trim();
  return `"${cleaned}"`;
}

function normalizeCountry(pais?: string): string {
  const trimmed = (pais || '').trim();
  return trimmed ? trimmed : 'Sin país';
}

function extractDetailField(detalles: string | undefined, key: string): string {
  if (!detalles) return '';
  const parts = detalles.split('|');
  for (const part of parts) {
    const cleaned = part.replace(/^\[.*?\]\s*/, '').trim();
    if (cleaned.toLowerCase().startsWith(key.toLowerCase() + ':')) {
      return cleaned.substring(key.length + 1).replace(/\]$/, '').trim();
    }
  }
  return '';
}

function getDashboardStateGroup(estado: string): string {
  if (estado === 'no_contactado') return 'Nuevo';
  if (estado === 'contactado' || estado === 'cotizacion') return 'En Proceso';
  if (estado === 'cerrado') return 'Cerrado';
  if (estado === 'perdido') return 'Perdido';
  return estado;
}

function getAssertiveCommercialCategory(lead: Lead): string {
  const latestNoteText = lead.notas && lead.notas.length > 0 ? lead.notas[0].content : '';
  const rawSummary = (latestNoteText || lead.detalles || '').toLowerCase();
  if (!rawSummary.trim()) return 'Sin gestión registrada';
  if (rawSummary.includes('aliado') || rawSummary.includes('instrucciones') || rawSummary.includes('jd')) {
    return 'Aliado Estratégico / Pendiente JD';
  }
  if (rawSummary.includes('divide') || rawSummary.includes('dividida')) {
    return 'Cotización Dividida';
  }
  if (rawSummary.includes('proforma') || rawSummary.includes('cotizaci')) {
    return 'Proforma / Cotización';
  }
  if (rawSummary.includes('acuerdo') || rawSummary.includes('representacion')) {
    return 'Acuerdo Representación';
  }
  if (rawSummary.includes('precio') || rawSummary.includes('forma de pago')) {
    return 'Negociación / Precios';
  }
  return 'Gestión Comercial Activa';
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  copy.setDate(diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function exportElaboratedLeadsCSV({
  leads,
  tasks,
  users,
  currentUser,
  sourceView,
  activeFiltersSummary = 'Sin filtros adicionales (Vista actual)',
  filenamePrefix = 'reporte_detallado_pipeline'
}: ElaboratedCSVExportOptions): void {
  const now = new Date();
  const dateStamp = now.toISOString().split('T')[0];
  const localTimestamp = now.toLocaleString('es-CO');

  // Precompute conversion rates by source (matching Dashboard's Recharts section)
  const sourceStats: Record<
    string,
    { total: number; inProcess: number; won: number; totalValue: number; wonValue: number; conversionRate: number }
  > = {};

  leads.forEach(lead => {
    const src = isLinkedInLead(lead) ? 'Cliente LinkedIn' : getLeadOriginCategory(lead);
    if (!sourceStats[src]) {
      sourceStats[src] = { total: 0, inProcess: 0, won: 0, totalValue: 0, wonValue: 0, conversionRate: 0 };
    }
    sourceStats[src].total += 1;
    sourceStats[src].totalValue += lead.valorEstimado || 0;
    if (lead.estado === 'contactado' || lead.estado === 'cotizacion') {
      sourceStats[src].inProcess += 1;
    } else if (lead.estado === 'cerrado') {
      sourceStats[src].won += 1;
      sourceStats[src].wonValue += lead.valorEstimado || 0;
    }
  });

  Object.values(sourceStats).forEach(s => {
    s.conversionRate = s.total > 0 ? Math.round((s.won / s.total) * 100) : 0;
  });

  // 1. ELABORATED LEAD ROWS (40 detailed columns matching all Lead + Dashboard data)
  const headers = [
    'ID Lead',
    'NIT / Cédula',
    'Nombre Completo / Contacto',
    'Nombre',
    'Apellido',
    'Razón Social / Empresa',
    'Nombre Comercial',
    'Estado Cliente UNITEC',
    '¿Revisado / Check?',
    'Resultado de Revisión',
    'Fecha de Revisión',
    'Revisado Por',
    'Categoría / Fuente de Origen',
    '¿Es Cliente LinkedIn?',
    'País / Mercado',
    'Ciudad',
    'Dirección',
    'Cargo del Contacto',
    'Etapa Actual (Pipeline)',
    'Grupo Estado (Dashboard)',
    'Clasificación Comercial Asertiva',
    'Prioridad',
    'Última Compra (UNITEC)',
    'Días sin Comprar',
    'N° Facturas (desde oct-2025)',
    'Venta Neta desde Oct-2025',
    'Venta Últimos 90 Días',
    'Saldo Cartera',
    'Cartera Vencida',
    'Cupo Crédito',
    'Plazo Crédito',
    'Valor Estimado Pipeline (USD/COP)',
    'Valor Estimado Formateado',
    'Valor Venta Cerrada',
    'Tasa Conversión de su Fuente (%)',
    'Email del Cliente',
    'Teléfono / WhatsApp',
    'Celular',
    'Asesor Comercial Asignado',
    'Email del Asesor',
    'Rol del Asesor',
    'Registrado / Creado Por',
    'Objetivo Comercial / Segmento',
    'Tipo de Oportunidad',
    'Tipo de Visita',
    'Mes de Gestión / Visita',
    'Fecha Última Gestión / Visita',
    'Próximo Seguimiento Programado',
    'Días en Ciclo Comercial',
    'Total Tareas Asociadas',
    'Tareas Pendientes',
    'Tareas Completadas',
    '% Cumplimiento Tareas del Lead',
    'Próxima Tarea Pendiente (Compromiso Activo)',
    'Detalle Completo de Tareas Pendientes',
    'Cantidad de Notas Comerciales',
    'Última Nota / Gestión Comercial',
    'Historial Completo de Notas (Elaborado)',
    'Detalles y Observaciones Generales',
    'Bitácora de Trazabilidad / Change Log Completo'
  ];

  const leadRows = leads.map(l => {
    const advisor = findUserByCanonicalId(getEffectiveLeadOwnerId(l, users), users);
    const advisorName = advisor?.name || 'Sin asignar';
    const advisorEmail = advisor?.email || '';
    const advisorRole = advisor ? (advisor.role === 'admin' ? 'Administrador' : 'Asesor Comercial') : 'Sin rol';
    const creatorName = findUserByCanonicalId(l.createdBy, users)?.name || l.createdByName || advisorName;

    const originCategory = isLinkedInLead(l) ? 'Cliente LinkedIn' : getLeadOriginCategory(l);
    const sourceRate = sourceStats[originCategory]?.conversionRate ?? 0;

    const ciudad = l.ciudad || extractDetailField(l.detalles, 'Ciudad');
    const direccion = l.direccion || extractDetailField(l.detalles, 'Dirección');
    const cargo = extractDetailField(l.detalles, 'Cargo');
    const objetivo = extractDetailField(l.detalles, 'Objetivo');
    const oportunidad = extractDetailField(l.detalles, 'Oportunidad');
    const tipoVisita = extractDetailField(l.detalles, 'Tipo de Visita');
    let mesVisita = extractDetailField(l.detalles, 'Mes');
    if (!mesVisita && l.lastContacted) {
      const dt = new Date(l.lastContacted);
      if (!isNaN(dt.getTime())) {
        const m = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(dt);
        mesVisita = m.charAt(0).toUpperCase() + m.slice(1);
      }
    }

    // Cycle days calculation
    let cycleDays = 0;
    if (l.historial && l.historial.length > 0) {
      const newestTime = new Date(l.historial[0].timestamp).getTime();
      const oldestTime = new Date(l.historial[l.historial.length - 1].timestamp).getTime();
      if (!isNaN(newestTime) && !isNaN(oldestTime) && newestTime >= oldestTime) {
        cycleDays = Math.max(0, Math.round((newestTime - oldestTime) / (1000 * 60 * 60 * 24)));
      }
    }

    // Lead tasks elaboration
    const leadTasks = tasks.filter(t => String(t.leadId) === String(l.id));
    const pendingTasks = leadTasks.filter(t => !t.completed);
    const completedTasks = leadTasks.filter(t => t.completed);
    const leadTaskRate = leadTasks.length > 0 ? Math.round((completedTasks.length / leadTasks.length) * 100) : 100;

    const sortedPending = [...pendingTasks].sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
    const nextTaskText = sortedPending[0]
      ? `${sortedPending[0].title || 'Seguimiento'} (Vence: ${sortedPending[0].dueDate || 'Sin fecha'}${sortedPending[0].dueTime ? ' ' + sortedPending[0].dueTime : ''})`
      : 'Al día (Sin tareas pendientes)';

    const allPendingTasksText =
      sortedPending.length > 0
        ? sortedPending
            .map(
              (t, idx) =>
                `#${idx + 1} [${t.dueDate || 'Sin fecha'}${t.dueTime ? ' ' + t.dueTime : ''} - Prioridad ${PRIORITY_LABELS[t.priority] || t.priority || 'Media'}]: ${t.title || 'Seguimiento'}`
            )
            .join(' ;; ')
        : 'Ninguna pendiente';

    // Notes elaboration
    const notasList = Array.isArray(l.notas) ? l.notas : [];
    const latestNote =
      notasList.length > 0
        ? `[${formatDate(notasList[0].timestamp)}] ${notasList[0].content}`
        : l.detalles || 'Sin notas registradas';

    const fullNotesHistory =
      notasList.length > 0
        ? notasList
            .map(
              (n, idx) =>
                `Nota ${idx + 1} (${formatDate(n.timestamp)} - ${n.type === 'voice' ? 'Dictado Voz' : 'Texto'}): ${n.content}`
            )
            .join(' ;; ')
        : 'Sin notas adicionales';

    // Full Change Log / Audit Trail elaboration
    const historialList = Array.isArray(l.historial) ? l.historial : [];
    const fullAuditTrail =
      historialList.length > 0
        ? historialList
            .map(h => {
              const transition =
                h.previousValue !== undefined || h.newValue !== undefined
                  ? ` (${h.previousValue || 'Vacío'} -> ${h.newValue || 'Actualizado'})`
                  : '';
              return `[${formatDate(h.timestamp)} | ${h.user || 'Sistema'}] ${h.action}${transition}`;
            })
            .join(' ;; ')
        : 'Sin eventos en historial';

    const estimatedVal = Number(l.valorEstimado) || 0;
    const closedVal = l.estado === 'cerrado' ? estimatedVal : 0;

    return [
      escapeCSVCell(l.id),
      escapeCSVCell(l.nit || ''),
      escapeCSVCell(`${l.nombre || ''} ${l.apellido || ''}`.trim()),
      escapeCSVCell(l.nombre || ''),
      escapeCSVCell(l.apellido || ''),
      escapeCSVCell(l.empresa || 'Particular'),
      escapeCSVCell(l.nombreComercial || ''),
      escapeCSVCell(l.estadoClienteLabel || ''),
      escapeCSVCell(isLeadChecked(l) ? 'Sí (Revisado)' : 'Pendiente'),
      escapeCSVCell(VERIFICATION_LABELS[getLeadVerificationStatus(l)]),
      escapeCSVCell(l.verificadoAt ? formatDate(l.verificadoAt) : ''),
      escapeCSVCell(l.verificadoBy || ''),
      escapeCSVCell(originCategory),
      escapeCSVCell(isLinkedInLead(l) ? 'Sí' : 'No'),
      escapeCSVCell(normalizeCountry(l.pais)),
      escapeCSVCell(ciudad || 'No especificada'),
      escapeCSVCell(direccion || ''),
      escapeCSVCell(cargo || 'No especificado'),
      escapeCSVCell(STATUS_LABELS[l.estado] || l.estado),
      escapeCSVCell(getDashboardStateGroup(l.estado)),
      escapeCSVCell(getAssertiveCommercialCategory(l)),
      escapeCSVCell(PRIORITY_LABELS[l.priority] || l.priority || 'Media'),
      escapeCSVCell(l.ultimaCompra || ''),
      l.diasSinComprar !== null && l.diasSinComprar !== undefined ? l.diasSinComprar : '""',
      l.numFacturas !== null && l.numFacturas !== undefined ? l.numFacturas : '""',
      l.ventaNetaHistorica ?? 0,
      l.ventaUltimos90Dias ?? 0,
      l.saldoCartera ?? 0,
      l.carteraVencida ?? 0,
      l.cupoCredito ?? 0,
      escapeCSVCell(l.plazoCredito || ''),
      estimatedVal,
      escapeCSVCell(formatCurrency(estimatedVal)),
      closedVal,
      `${sourceRate}%`,
      escapeCSVCell(l.email || ''),
      escapeCSVCell(l.telefono || ''),
      escapeCSVCell(l.celular || ''),
      escapeCSVCell(advisorName),
      escapeCSVCell(advisorEmail),
      escapeCSVCell(advisorRole),
      escapeCSVCell(creatorName),
      escapeCSVCell(objetivo || 'General'),
      escapeCSVCell(oportunidad || 'Por definir'),
      escapeCSVCell(tipoVisita || 'Contacto Comercial'),
      escapeCSVCell(mesVisita || ''),
      escapeCSVCell(l.lastContacted ? formatDate(l.lastContacted) : ''),
      escapeCSVCell(l.nextFollowUp || ''),
      cycleDays,
      leadTasks.length,
      pendingTasks.length,
      completedTasks.length,
      `${leadTaskRate}%`,
      escapeCSVCell(nextTaskText),
      escapeCSVCell(allPendingTasksText),
      notasList.length,
      escapeCSVCell(latestNote),
      escapeCSVCell(fullNotesHistory),
      escapeCSVCell(l.detalles || ''),
      escapeCSVCell(fullAuditTrail)
    ].join(',');
  });

  // 2. DASHBOARD EXECUTIVE METRICS & ELABORATED SUMMARIES
  const leadIdSet = new Set(leads.map(l => String(l.id)));
  const scopedTasks = tasks.filter(t => !t.leadId || leadIdSet.has(String(t.leadId)));

  const totalLeads = leads.length;
  const activeLeads = leads.filter(l => l.estado !== 'cerrado' && l.estado !== 'perdido').length;
  const newLeadsCount = leads.filter(l => l.estado === 'no_contactado').length;
  const inProcessCount = leads.filter(l => l.estado === 'contactado' || l.estado === 'cotizacion').length;
  const closedWonLeads = leads.filter(l => l.estado === 'cerrado');
  const linkedInCount = leads.filter(l => isLinkedInLead(l)).length;

  const totalPipelineUSD = leads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
  const closedWonUSD = closedWonLeads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
  const winRate = totalLeads > 0 ? Math.round((closedWonLeads.length / totalLeads) * 100) : 0;

  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const closedThisMonthUSD = closedWonLeads
    .filter(l => {
      if (!l.historial || l.historial.length === 0) return false;
      const d = new Date(l.historial[0].timestamp);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    })
    .reduce((acc, l) => acc + (l.valorEstimado || 0), 0);

  const activeQuotesUSD = leads
    .filter(l => l.estado === 'cotizacion')
    .reduce((acc, l) => acc + (l.valorEstimado || 0), 0);

  const monthlyRevenueEstimateUSD = Math.round(closedThisMonthUSD + activeQuotesUSD * (winRate / 100));

  const totalScopedTasks = scopedTasks.length;
  const completedScopedTasks = scopedTasks.filter(t => t.completed).length;
  const pendingScopedTasks = totalScopedTasks - completedScopedTasks;
  const globalTaskCompletionRate =
    totalScopedTasks > 0 ? Math.round((completedScopedTasks / totalScopedTasks) * 100) : 0;

  const summaryLines: string[] = [
    '',
    '',
    [
      escapeCSVCell('=== RESUMEN EJECUTIVO Y ANALÍTICA ELABORADA DEL DASHBOARD ==='),
      escapeCSVCell(`Generado desde: ${sourceView}`),
      escapeCSVCell(`Fecha: ${localTimestamp}`),
      escapeCSVCell(`Usuario: ${currentUser?.name || 'Sistema'} (${currentUser?.role === 'admin' ? 'Administrador' : 'Asesor Comercial'})`),
      escapeCSVCell(`Filtros Aplicados: ${activeFiltersSummary}`)
    ].join(','),
    '',
    [escapeCSVCell('1. INDICADORES CLAVE DE RENDIMIENTO (KPIs DEL DASHBOARD)'), escapeCSVCell('VALOR NUMÉRICO'), escapeCSVCell('DETALLE FORMATEADO')].join(','),
    [escapeCSVCell('Total Leads en este Reporte'), totalLeads, escapeCSVCell(`${totalLeads} clientes filtrados`)].join(','),
    [escapeCSVCell('Leads Activos en Gestión'), activeLeads, escapeCSVCell(`${newLeadsCount} Nuevos · ${inProcessCount} En Proceso`)].join(','),
    [escapeCSVCell('Clientes Captados por LinkedIn'), linkedInCount, escapeCSVCell(`${linkedInCount} prospectos LinkedIn`)].join(','),
    [escapeCSVCell('Pipeline Total Estimado (USD)'), totalPipelineUSD, escapeCSVCell(formatCurrency(totalPipelineUSD))].join(','),
    [escapeCSVCell('Ventas Cerradas Ganadas (USD)'), closedWonUSD, escapeCSVCell(`${formatCurrency(closedWonUSD)} (${closedWonLeads.length} cierres)`)].join(','),
    [escapeCSVCell('Ingreso Mensual Proyectado (USD)'), monthlyRevenueEstimateUSD, escapeCSVCell(formatCurrency(monthlyRevenueEstimateUSD))].join(','),
    [escapeCSVCell('Tasa de Conversión Global (%)'), winRate, escapeCSVCell(`${winRate}% de cierre efectivo`)].join(','),
    [escapeCSVCell('Cumplimiento Global de Tareas (%)'), globalTaskCompletionRate, escapeCSVCell(`${completedScopedTasks} completadas / ${pendingScopedTasks} pendientes (Total: ${totalScopedTasks})`)].join(','),
    ''
  ];

  // Advisor breakdown section
  summaryLines.push(
    [
      escapeCSVCell('2. RESUMEN POR ASESOR COMERCIAL'),
      escapeCSVCell('ROL / PAÍS'),
      escapeCSVCell('TOTAL LEADS'),
      escapeCSVCell('NUEVOS'),
      escapeCSVCell('EN PROCESO'),
      escapeCSVCell('CERRADOS'),
      escapeCSVCell('CLIENTES LINKEDIN'),
      escapeCSVCell('TAREAS PENDIENTES'),
      escapeCSVCell('TAREAS COMPLETADAS'),
      escapeCSVCell('PIPELINE ESTIMADO (USD)'),
      escapeCSVCell('VENTAS CERRADAS (USD)')
    ].join(',')
  );

  users.forEach(u => {
    const uLeads = leads.filter(l => doesLeadBelongToAdvisor(l, u.id, users));
    if (uLeads.length === 0) return;
    const uNew = uLeads.filter(l => l.estado === 'no_contactado').length;
    const uProc = uLeads.filter(l => l.estado === 'contactado' || l.estado === 'cotizacion').length;
    const uClosed = uLeads.filter(l => l.estado === 'cerrado');
    const uLi = uLeads.filter(l => isLinkedInLead(l)).length;
    const uTasks = scopedTasks.filter(t => doesTaskBelongToAdvisor(t, u.id, leads, users));
    const uPend = uTasks.filter(t => !t.completed).length;
    const uComp = uTasks.filter(t => t.completed).length;
    const uTotUSD = uLeads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
    const uClosedUSD = uClosed.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);

    summaryLines.push(
      [
        escapeCSVCell(u.name),
        escapeCSVCell(`${u.role === 'admin' ? 'Administrador' : 'Asesor'} (${u.country || 'Global'})`),
        uLeads.length,
        uNew,
        uProc,
        uClosed.length,
        uLi,
        uPend,
        uComp,
        uTotUSD,
        uClosedUSD
      ].join(',')
    );
  });

  // Conversion by Source section
  summaryLines.push('');
  summaryLines.push(
    [
      escapeCSVCell('3. TASA DE CONVERSIÓN POR FUENTE DE ORIGEN'),
      escapeCSVCell('TOTAL LEADS'),
      escapeCSVCell('EN PROCESO'),
      escapeCSVCell('VENTAS CERRADAS'),
      escapeCSVCell('TASA DE CONVERSIÓN (%)'),
      escapeCSVCell('PIPELINE ESTIMADO (USD)'),
      escapeCSVCell('VALOR CERRADO (USD)')
    ].join(',')
  );

  Object.entries(sourceStats)
    .sort((a, b) => b[1].total - a[1].total)
    .forEach(([srcName, st]) => {
      summaryLines.push(
        [
          escapeCSVCell(srcName),
          st.total,
          st.inProcess,
          st.won,
          `${st.conversionRate}%`,
          st.totalValue,
          st.wonValue
        ].join(',')
      );
    });

  // Country breakdown section
  summaryLines.push('');
  summaryLines.push(
    [
      escapeCSVCell('4. DISTRIBUCIÓN Y VALOR DE PIPELINE POR PAÍS'),
      escapeCSVCell('CANTIDAD DE LEADS'),
      escapeCSVCell('CLIENTES LINKEDIN'),
      escapeCSVCell('VENTAS CERRADAS'),
      escapeCSVCell('PIPELINE ESTIMADO (USD)'),
      escapeCSVCell('VALOR CERRADO (USD)')
    ].join(',')
  );

  const countryStats: Record<
    string,
    { count: number; linkedIn: number; won: number; totalUSD: number; wonUSD: number }
  > = {};
  leads.forEach(l => {
    const c = normalizeCountry(l.pais);
    if (!countryStats[c]) {
      countryStats[c] = { count: 0, linkedIn: 0, won: 0, totalUSD: 0, wonUSD: 0 };
    }
    countryStats[c].count += 1;
    if (isLinkedInLead(l)) countryStats[c].linkedIn += 1;
    countryStats[c].totalUSD += l.valorEstimado || 0;
    if (l.estado === 'cerrado') {
      countryStats[c].won += 1;
      countryStats[c].wonUSD += l.valorEstimado || 0;
    }
  });

  Object.entries(countryStats)
    .sort((a, b) => b[1].totalUSD - a[1].totalUSD || b[1].count - a[1].count)
    .forEach(([pais, st]) => {
      summaryLines.push(
        [escapeCSVCell(pais), st.count, st.linkedIn, st.won, st.totalUSD, st.wonUSD].join(',')
      );
    });

  // Weekly Task Performance section
  summaryLines.push('');
  summaryLines.push(
    [
      escapeCSVCell('5. RENDIMIENTO SEMANAL DE CUMPLIMIENTO DE TAREAS'),
      escapeCSVCell('TOTAL TAREAS'),
      escapeCSVCell('COMPLETADAS'),
      escapeCSVCell('PENDIENTES'),
      escapeCSVCell('% CUMPLIMIENTO SEMANAL')
    ].join(',')
  );

  const weekBuckets = new Map<string, { monday: Date; completed: number; pending: number }>();
  const todayMonday = getMondayOfWeek(now);
  for (let i = 5; i >= 0; i--) {
    const m = new Date(todayMonday);
    m.setDate(todayMonday.getDate() - i * 7);
    weekBuckets.set(m.toISOString().split('T')[0], { monday: m, completed: 0, pending: 0 });
  }
  scopedTasks.forEach(task => {
    const rawDateStr = task.dueDate || (task.createdAt ? task.createdAt.split('T')[0] : '');
    const parsed = rawDateStr ? new Date(rawDateStr + 'T12:00:00') : now;
    const valid = isNaN(parsed.getTime()) ? now : parsed;
    const m = getMondayOfWeek(valid);
    const key = m.toISOString().split('T')[0];
    if (!weekBuckets.has(key)) {
      weekBuckets.set(key, { monday: m, completed: 0, pending: 0 });
    }
    const b = weekBuckets.get(key)!;
    if (task.completed) b.completed += 1;
    else b.pending += 1;
  });

  Array.from(weekBuckets.values())
    .sort((a, b) => a.monday.getTime() - b.monday.getTime())
    .slice(-8)
    .forEach(w => {
      const sunday = new Date(w.monday);
      sunday.setDate(w.monday.getDate() + 6);
      const fmt = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
      const total = w.completed + w.pending;
      const rate = total > 0 ? Math.round((w.completed / total) * 100) : 0;
      summaryLines.push(
        [
          escapeCSVCell(`Semana ${fmt.format(w.monday)} al ${fmt.format(sunday)}`),
          total,
          w.completed,
          w.pending,
          `${rate}%`
        ].join(',')
      );
    });

  const csvContent = '\uFEFF' + [headers.join(','), ...leadRows, ...summaryLines].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filenamePrefix}_${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
