import * as XLSX from 'xlsx';
import { BackupRecord, Lead, Task, User } from '../types';
import { formatDate, getLeadOriginCategory } from '../utils';

const STATUS_LABELS: Record<string, string> = {
  no_contactado: 'No Contactado',
  contactado: 'Contactado',
  cotizacion: 'En Cotización',
  cerrado: 'Venta Cerrada',
  perdido: 'Perdido'
};

const PRIORITY_LABELS: Record<string, string> = {
  high: 'Alta',
  medium: 'Media',
  low: 'Baja'
};

function sanitizeCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\r\n/g, ' | ').replace(/\n/g, ' | ').trim();
}

function escapeCSV(val: unknown): string {
  if (val === null || val === undefined) return '""';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  const cleaned = sanitizeCell(val).replace(/"/g, '""');
  return `"${cleaned}"`;
}

function redactUsersForExport(users: User[]): Omit<User, 'password'>[] {
  return (users || []).map(u => {
    const { password: _password, ...safeUser } = u;
    return safeUser;
  });
}

function buildAdvisorLookup(users: User[]): Map<string, User> {
  const map = new Map<string, User>();
  (users || []).forEach(u => {
    if (u && u.id) map.set(String(u.id), u);
  });
  return map;
}

function formatLeadNotes(lead: Lead): string {
  if (!Array.isArray(lead.notas) || lead.notas.length === 0) return '';
  return lead.notas
    .map((n, i) => `Nota ${i + 1} (${formatDate(n.timestamp)} - ${n.type === 'voice' ? 'Voz' : 'Texto'}): ${sanitizeCell(n.content)}`)
    .join(' ;; ');
}

function formatLeadHistory(lead: Lead): string {
  if (!Array.isArray(lead.historial) || lead.historial.length === 0) return '';
  return lead.historial
    .slice(0, 30)
    .map(h => `[${formatDate(h.timestamp)} | ${sanitizeCell(h.user)}] ${sanitizeCell(h.action)}`)
    .join(' ;; ');
}

function buildLeadFlatRows(backup: BackupRecord) {
  const leads = Array.isArray(backup.leads) ? backup.leads : [];
  const users = Array.isArray(backup.users) ? backup.users : [];
  const tasks = Array.isArray(backup.tasks) ? backup.tasks : [];
  const userMap = buildAdvisorLookup(users);

  const tasksByLead = new Map<string, Task[]>();
  tasks.forEach(t => {
    const lid = t.leadId ? String(t.leadId) : '';
    if (!lid) return;
    const arr = tasksByLead.get(lid) || [];
    arr.push(t);
    tasksByLead.set(lid, arr);
  });

  return leads.map(lead => {
    const advisor = lead.assignedTo ? userMap.get(String(lead.assignedTo)) : undefined;
    const leadTasks = tasksByLead.get(String(lead.id)) || [];
    const pendingTasks = leadTasks.filter(t => !t.completed);
    const completedTasks = leadTasks.filter(t => t.completed);

    return {
      'ID Cliente': sanitizeCell(lead.id),
      'NIT / Cédula': sanitizeCell(lead.nit),
      'Nombre': sanitizeCell(lead.nombre),
      'Apellido': sanitizeCell(lead.apellido),
      'Empresa / Razón Social': sanitizeCell(lead.empresa),
      'Nombre Comercial': sanitizeCell(lead.nombreComercial),
      'Estado Registro': lead.deleted ? 'En Papelera (Borrado Lógico)' : 'Activo',
      'Etapa Pipeline': STATUS_LABELS[lead.estado] || sanitizeCell(lead.estado),
      'Prioridad': PRIORITY_LABELS[lead.priority] || sanitizeCell(lead.priority),
      'Asesor Asignado': advisor?.name || sanitizeCell(lead.createdByName) || 'Sin Asignar',
      'ID Asesor': sanitizeCell(lead.assignedTo),
      'Email Asesor': sanitizeCell(advisor?.email),
      'País': sanitizeCell(lead.pais),
      'Ciudad': sanitizeCell(lead.ciudad),
      'Dirección': sanitizeCell(lead.direccion),
      'Email Cliente': sanitizeCell(lead.email),
      'Teléfono / WhatsApp': sanitizeCell(lead.telefono),
      'Celular': sanitizeCell(lead.celular),
      'Fuente / Categoría': getLeadOriginCategory(lead),
      'Estado Cliente UNITEC': sanitizeCell(lead.estadoClienteLabel),
      'Verificado': lead.verificado ? 'Sí' : 'Pendiente',
      'Resultado Revisión': sanitizeCell(lead.verificadoResultado),
      'Valor Estimado': Number(lead.valorEstimado) || 0,
      'Última Compra': sanitizeCell(lead.ultimaCompra),
      'Días Sin Comprar': lead.diasSinComprar ?? '',
      'N° Facturas': lead.numFacturas ?? '',
      'Venta Neta Histórica': Number(lead.ventaNetaHistorica) || 0,
      'Venta Últimos 90 Días': Number(lead.ventaUltimos90Dias) || 0,
      'Saldo Cartera': Number(lead.saldoCartera) || 0,
      'Cartera Vencida': Number(lead.carteraVencida) || 0,
      'Cupo Crédito': Number(lead.cupoCredito) || 0,
      'Plazo Crédito': sanitizeCell(lead.plazoCredito),
      'Último Contacto': lead.lastContacted ? formatDate(lead.lastContacted) : '',
      'Próximo Seguimiento': sanitizeCell(lead.nextFollowUp),
      'Tareas Pendientes': pendingTasks.length,
      'Tareas Completadas': completedTasks.length,
      'Cantidad Notas': Array.isArray(lead.notas) ? lead.notas.length : 0,
      'Última Nota': lead.notas?.[0]?.content ? sanitizeCell(lead.notas[0].content) : '',
      'Detalles Comerciales': sanitizeCell(lead.detalles),
      'Historial Completo de Notas': formatLeadNotes(lead),
      'Bitácora de Cambios': formatLeadHistory(lead)
    };
  });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports a full multi-sheet Excel (.xlsx) backup covering ALL leads (active & trash),
 * ALL users (existing & new, passwords redacted), ALL tasks, flattened commercial history, and summary.
 */
export function exportBackupToExcel(backup: BackupRecord): void {
  const leads = Array.isArray(backup.leads) ? backup.leads : [];
  const users = Array.isArray(backup.users) ? backup.users : [];
  const tasks = Array.isArray(backup.tasks) ? backup.tasks : [];
  const userMap = buildAdvisorLookup(users);

  const wb = XLSX.utils.book_new();

  // Sheet 1: Clientes_Leads
  const leadRows = buildLeadFlatRows(backup);
  const wsLeads = XLSX.utils.json_to_sheet(leadRows.length > 0 ? leadRows : [{ Mensaje: 'Sin clientes en este respaldo' }]);
  XLSX.utils.book_append_sheet(wb, wsLeads, 'Clientes_Leads');

  // Sheet 2: Asesores_Usuarios (sin contraseñas)
  const userRows = users.map(u => {
    const ownedLeads = leads.filter(l => !l.deleted && String(l.assignedTo) === String(u.id));
    const pendingTasks = tasks.filter(t => !t.completed && String(t.assignedTo) === String(u.id));
    return {
      'ID Usuario': sanitizeCell(u.id),
      'Nombre Completo': sanitizeCell(u.name),
      'Usuario Login': sanitizeCell(u.username),
      'Email': sanitizeCell(u.email),
      'Teléfono': sanitizeCell(u.phone),
      'Rol': u.role === 'admin' ? 'Administrador' : 'Asesor Comercial',
      'País': sanitizeCell(u.country),
      'Clientes Activos Asignados': ownedLeads.length,
      'Tareas Pendientes': pendingTasks.length,
      'Fecha Registro': sanitizeCell(u.createdAt)
    };
  });
  const wsUsers = XLSX.utils.json_to_sheet(userRows.length > 0 ? userRows : [{ Mensaje: 'Sin usuarios' }]);
  XLSX.utils.book_append_sheet(wb, wsUsers, 'Asesores_Usuarios');

  // Sheet 3: Tareas_Seguimiento
  const taskRows = tasks.map(t => {
    const advisor = t.assignedTo ? userMap.get(String(t.assignedTo)) : undefined;
    return {
      'ID Tarea': sanitizeCell(t.id),
      'ID Cliente': sanitizeCell(t.leadId),
      'Cliente': sanitizeCell(t.leadNombre),
      'Empresa': sanitizeCell(t.leadEmpresa),
      'Título / Compromiso': sanitizeCell(t.title),
      'Descripción': sanitizeCell(t.description),
      'Fecha Vencimiento': sanitizeCell(t.dueDate),
      'Hora': sanitizeCell(t.dueTime),
      'Prioridad': PRIORITY_LABELS[t.priority] || sanitizeCell(t.priority),
      'Estado': t.completed ? 'Completada' : 'Pendiente',
      'Asesor Asignado': advisor?.name || sanitizeCell(t.assignedToName) || sanitizeCell(t.assignedTo),
      'Creada': t.createdAt ? formatDate(t.createdAt) : '',
      'Completada En': t.completedAt ? formatDate(t.completedAt) : ''
    };
  });
  const wsTasks = XLSX.utils.json_to_sheet(taskRows.length > 0 ? taskRows : [{ Mensaje: 'Sin tareas en este respaldo' }]);
  XLSX.utils.book_append_sheet(wb, wsTasks, 'Tareas_Seguimiento');

  // Sheet 4: Historial_Comercial (notas + cambios relevantes por cliente)
  const historyRows: Record<string, string>[] = [];
  leads.forEach(l => {
    const advisorName = (l.assignedTo && userMap.get(String(l.assignedTo))?.name) || l.createdByName || 'Sin Asignar';
    const fullName = `${l.nombre || ''} ${l.apellido || ''}`.trim() || l.empresa;
    (l.notas || []).forEach(n => {
      historyRows.push({
        'Tipo Registro': n.type === 'voice' ? 'Nota de Voz' : 'Nota Comercial',
        'Fecha': formatDate(n.timestamp),
        'ID Cliente': sanitizeCell(l.id),
        'Cliente': sanitizeCell(fullName),
        'Empresa': sanitizeCell(l.empresa),
        'Asesor': sanitizeCell(advisorName),
        'Detalle / Gestión': sanitizeCell(n.content)
      });
    });
    (l.historial || []).slice(0, 15).forEach(h => {
      historyRows.push({
        'Tipo Registro': 'Bitácora / Cambio',
        'Fecha': formatDate(h.timestamp),
        'ID Cliente': sanitizeCell(l.id),
        'Cliente': sanitizeCell(fullName),
        'Empresa': sanitizeCell(l.empresa),
        'Asesor': sanitizeCell(h.user || advisorName),
        'Detalle / Gestión': sanitizeCell(h.action)
      });
    });
  });
  const wsHistory = XLSX.utils.json_to_sheet(
    historyRows.length > 0 ? historyRows : [{ Mensaje: 'Sin notas ni eventos registrados' }]
  );
  XLSX.utils.book_append_sheet(wb, wsHistory, 'Historial_Comercial');

  // Sheet 5: Resumen_Respaldo
  const activeCount = leads.filter(l => !l.deleted).length;
  const trashCount = leads.filter(l => l.deleted).length;
  const summaryRows = [
    { Campo: 'ID Respaldo', Valor: backup.id },
    { Campo: 'Fecha Respaldo', Valor: backup.date },
    { Campo: 'Creado / Actualizado', Valor: formatDate(backup.updatedAt || backup.createdAt) },
    { Campo: 'Tipo de Respaldo', Valor: backup.type === 'auto_daily' ? 'Automático Diario' : 'Manual / Bajo Demanda' },
    { Campo: 'Generado Por', Valor: backup.createdBy },
    { Campo: 'Total Clientes en Respaldo', Valor: String(leads.length) },
    { Campo: 'Clientes Activos', Valor: String(activeCount) },
    { Campo: 'Clientes en Papelera (Borrado Lógico)', Valor: String(trashCount) },
    { Campo: 'Total Usuarios / Asesores', Valor: String(users.length) },
    { Campo: 'Total Tareas', Valor: String(tasks.length) },
    { Campo: 'Total Plantillas', Valor: String((backup.templates || []).length) },
    { Campo: 'Total Automatizaciones', Valor: String((backup.automations || []).length) }
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen_Respaldo');

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  triggerDownload(blob, `respaldo_crm_nexus_${backup.date}_${backup.id}.xlsx`);
}

/**
 * Exports a flat UTF-8 BOM CSV file of all clients, advisors, financial data, and commercial history.
 */
export function exportBackupToCSV(backup: BackupRecord): void {
  const rows = buildLeadFlatRows(backup);
  if (rows.length === 0) {
    const emptyBlob = new Blob(['\uFEFF"Sin registros en este respaldo"'], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(emptyBlob, `respaldo_crm_nexus_${backup.date}.csv`);
    return;
  }

  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.map(h => escapeCSV(h)).join(','),
    ...rows.map(r => headers.map(h => escapeCSV((r as Record<string, unknown>)[h])).join(','))
  ];
  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `respaldo_crm_nexus_${backup.date}_${backup.id}.csv`);
}

/**
 * Exports a complete hydrated JSON backup (all chunks reassembled, user passwords redacted).
 */
export function exportBackupToJSON(backup: BackupRecord): void {
  const safePayload = {
    ...backup,
    users: redactUsersForExport(backup.users || [])
  };
  const blob = new Blob([JSON.stringify(safePayload, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerDownload(blob, `respaldo_crm_nexus_${backup.date}_${backup.id}.json`);
}
