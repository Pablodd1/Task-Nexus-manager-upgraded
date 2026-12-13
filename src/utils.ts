import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Lead, Task, User } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
  const numeric = Number(amount);
  const safeAmount = Number.isFinite(numeric) ? numeric : 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  }).format(safeAmount);
}

export function normalizeFirestoreTimestampToIso(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? '' : value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }
  if (typeof value === 'object') {
    const obj = value as { toDate?: () => Date; seconds?: number; _seconds?: number; nanoseconds?: number; _nanoseconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        return d instanceof Date && !isNaN(d.getTime()) ? d.toISOString() : '';
      } catch {
        return '';
      }
    }
    const secs = typeof obj.seconds === 'number' ? obj.seconds : typeof obj._seconds === 'number' ? obj._seconds : null;
    if (secs !== null && Number.isFinite(secs)) {
      const nanos = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : typeof obj._nanoseconds === 'number' ? obj._nanoseconds : 0;
      const d = new Date(secs * 1000 + Math.floor(nanos / 1e6));
      return isNaN(d.getTime()) ? '' : d.toISOString();
    }
  }
  return '';
}

export function normalizeLeadTimestamps(lead: Lead): Lead {
  const normNotas = Array.isArray(lead.notas)
    ? lead.notas.map(n => {
        if (!n) return n;
        const ts = normalizeFirestoreTimestampToIso((n as unknown as { timestamp?: unknown }).timestamp);
        return ts && ts !== n.timestamp ? { ...n, timestamp: ts } : n;
      })
    : [];
  const normHistorial = Array.isArray(lead.historial)
    ? lead.historial.map(h => {
        if (!h) return h;
        const ts = normalizeFirestoreTimestampToIso((h as unknown as { timestamp?: unknown }).timestamp);
        return ts && ts !== h.timestamp ? { ...h, timestamp: ts } : h;
      })
    : [];
  const normLastContacted = normalizeFirestoreTimestampToIso((lead as unknown as { lastContacted?: unknown }).lastContacted);
  const normDeletedAt = normalizeFirestoreTimestampToIso((lead as unknown as { deletedAt?: unknown }).deletedAt);
  const normNextFollowUp = normalizeFirestoreTimestampToIso((lead as unknown as { nextFollowUp?: unknown }).nextFollowUp);

  return {
    ...lead,
    notas: normNotas,
    historial: normHistorial,
    ...(normLastContacted ? { lastContacted: normLastContacted } : {}),
    ...(normDeletedAt ? { deletedAt: normDeletedAt } : {}),
    ...(normNextFollowUp ? { nextFollowUp: normNextFollowUp } : {}),
  };
}

export function formatDate(isoString: unknown): string {
  const normalized = normalizeFirestoreTimestampToIso(isoString);
  if (!normalized) return 'Sin fecha';
  const date = new Date(normalized);
  if (isNaN(date.getTime())) return normalized;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatShortDate(isoString?: unknown): string {
  const normalized = normalizeFirestoreTimestampToIso(isoString);
  if (!normalized) return '';
  const date = new Date(normalized.length === 10 ? `${normalized}T12:00:00` : normalized);
  if (isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export const COMMON_COUNTRIES = [
  'Colombia',
  'Estados Unidos',
  'Ecuador',
  'México',
  'Perú',
  'Chile',
  'Panamá',
  'Argentina',
  'Costa Rica',
  'España',
  'Guatemala',
  'República Dominicana'
];

export const CHATBOT_IAGO_ORIGIN = 'Chatbot IAgo UNITEC';

export const LEAD_ORIGIN_CATEGORIES = [
  'Base Clientes UNITEC Colombia',
  CHATBOT_IAGO_ORIGIN,
  'Cliente LinkedIn',
  'Contacto Directo / Visita',
  'Feria / Evento',
  'Referido',
  'Inbound / Web',
  'Base de Datos / Otro'
];

export const MONTH_OPTIONS: { value: string; label: string }[] = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

export const DAY_OPTIONS: { value: string; label: string }[] = Array.from({ length: 31 }, (_, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  return { value: num, label: `Día ${num}` };
});

const MONTH_NAME_TO_NUM: Record<string, string> = {
  january: '01',
  enero: '01',
  ene: '01',
  february: '02',
  febrero: '02',
  feb: '02',
  march: '03',
  marzo: '03',
  mar: '03',
  april: '04',
  abril: '04',
  abr: '04',
  may: '05',
  mayo: '05',
  june: '06',
  junio: '06',
  jun: '06',
  july: '07',
  julio: '07',
  jul: '07',
  august: '08',
  agosto: '08',
  ago: '08',
  september: '09',
  septiembre: '09',
  setiembre: '09',
  sep: '09',
  october: '10',
  octubre: '10',
  oct: '10',
  november: '11',
  noviembre: '11',
  nov: '11',
  december: '12',
  diciembre: '12',
  dic: '12',
};

const STATUS_SEARCH_SYNONYMS: Record<string, string> = {
  no_contactado: 'no contactado nuevo sin contactar pendiente',
  contactado: 'contactado en proceso seguimiento visitado',
  cotizacion: 'cotizacion en cotizacion proforma propuesta en proceso',
  cerrado: 'cerrado venta cerrada ganado cliente activo',
  perdido: 'perdido descartado',
};

export function normalizeSearchText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'string' ? value : String(value);
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isLinkedInLead(lead: Lead | null | undefined): boolean {
  if (!lead) return false;
  if (Boolean(lead.esClienteLinkedin)) return true;
  const cat = typeof lead.categoriaOrigen === 'string' ? lead.categoriaOrigen : '';
  if (cat && cat.toLowerCase().includes('linkedin')) return true;
  const det = typeof lead.detalles === 'string' ? lead.detalles : '';
  if (det && det.toLowerCase().includes('linkedin')) return true;
  return false;
}

export function isChatbotIagoLead(lead: Lead | null | undefined): boolean {
  if (!lead) return false;
  const cat = typeof lead.categoriaOrigen === 'string' ? lead.categoriaOrigen.toLowerCase() : '';
  if (cat.includes('chatbot') || cat.includes('iago')) return true;
  const createdBy = typeof lead.createdBy === 'string' ? lead.createdBy.toLowerCase() : '';
  const createdByName = typeof lead.createdByName === 'string' ? lead.createdByName.toLowerCase() : '';
  return createdBy.includes('chatbot') || createdByName.includes('iago');
}

export function getLeadOriginCategory(lead: Lead | null | undefined): string {
  if (!lead) return 'Contacto Directo / Visita';
  if (isLinkedInLead(lead)) return 'Cliente LinkedIn';
  if (isChatbotIagoLead(lead)) return CHATBOT_IAGO_ORIGIN;
  const cat = typeof lead.categoriaOrigen === 'string' ? lead.categoriaOrigen.trim() : '';
  if (cat) return cat;
  return 'Contacto Directo / Visita';
}

export interface LeadDateParts {
  isoDate: string; // YYYY-MM-DD
  year: string;    // YYYY
  month: string;   // 01..12
  day: string;     // 01..31
}

function parseIsoToParts(raw?: unknown): LeadDateParts | null {
  const trimmed = normalizeFirestoreTimestampToIso(raw);
  if (!trimmed) return null;

  // Direct YYYY-MM-DD prefix check for timezone-consistent date extraction
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    const mNum = Number(month);
    const dNum = Number(day);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return {
        isoDate: `${year}-${month}-${day}`,
        year,
        month,
        day,
      };
    }
  }

  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;
  const year = String(parsed.getFullYear());
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return {
    isoDate: `${year}-${month}-${day}`,
    year,
    month,
    day,
  };
}

export interface LeadDateSummary {
  primaryDate: LeadDateParts | null;
  primaryMonth: string | null; // 01..12 (includes Mes: fallback)
  primaryLabel: string;        // Human readable label e.g. "15 jul 2026" or "Julio"
  allDates: LeadDateParts[];
  allMonths: Set<string>;
  allDays: Set<string>;
}

export function getLeadDateSummary(lead: Lead): LeadDateSummary {
  const allDates: LeadDateParts[] = [];
  const seenIso = new Set<string>();

  const pushCandidate = (raw?: unknown) => {
    const parts = parseIsoToParts(raw);
    if (parts && !seenIso.has(parts.isoDate)) {
      seenIso.add(parts.isoDate);
      allDates.push(parts);
    }
  };

  // 1. Primary contact date
  pushCandidate(lead.lastContacted);

  // 2. History timestamps (most recent first)
  if (Array.isArray(lead.historial)) {
    const sortedHist = [...lead.historial].sort((a, b) =>
      String(b?.timestamp || '').localeCompare(String(a?.timestamp || ''))
    );
    for (const h of sortedHist) {
      pushCandidate(h?.timestamp);
    }
  }

  // 3. Notes timestamps (most recent first)
  if (Array.isArray(lead.notas)) {
    const sortedNotas = [...lead.notas].sort((a, b) =>
      String(b?.timestamp || '').localeCompare(String(a?.timestamp || ''))
    );
    for (const n of sortedNotas) {
      pushCandidate(n?.timestamp);
    }
  }

  // 4. Follow-up date if present
  pushCandidate(lead.nextFollowUp);

  // Check explicit "Mes: <Month>" in detalles
  let detailMonth: string | null = null;
  const det = typeof lead.detalles === 'string' ? lead.detalles : '';
  if (det) {
    const mesMatch = det.match(/Mes:\s*([A-Za-zÁÉÍÓÚáéíóúñÑ]+)/i);
    if (mesMatch && mesMatch[1]) {
      const normalizedMonthWord = normalizeSearchText(mesMatch[1]);
      detailMonth = MONTH_NAME_TO_NUM[normalizedMonthWord] || null;
    }
  }

  const allMonths = new Set<string>();
  const allDays = new Set<string>();

  for (const d of allDates) {
    allMonths.add(d.month);
    allDays.add(d.day);
  }
  if (detailMonth) {
    allMonths.add(detailMonth);
  }

  const primaryDate = allDates[0] || null;
  const primaryMonth = detailMonth || primaryDate?.month || null;

  let primaryLabel = 'Sin fecha';
  if (primaryDate) {
    primaryLabel = formatShortDate(primaryDate.isoDate) || primaryDate.isoDate;
  } else if (primaryMonth) {
    const mOpt = MONTH_OPTIONS.find(m => m.value === primaryMonth);
    if (mOpt) primaryLabel = mOpt.label;
  }

  return {
    primaryDate,
    primaryMonth,
    primaryLabel,
    allDates,
    allMonths,
    allDays,
  };
}

export function matchesLeadDateFilter(
  lead: Lead,
  monthFilter: string,
  dayFilter: string,
  exactDateFilter = ''
): boolean {
  const hasMonth = Boolean(monthFilter && monthFilter !== 'all');
  const hasDay = Boolean(dayFilter && dayFilter !== 'all');
  const cleanExact = (exactDateFilter || '').trim();

  if (!hasMonth && !hasDay && !cleanExact) return true;

  const summary = getLeadDateSummary(lead);

  if (cleanExact) {
    return summary.allDates.some(d => d.isoDate === cleanExact);
  }

  if (hasMonth && hasDay) {
    // Match if any recorded date has both month and day, OR if explicit detailMonth matches and primaryDate has that day
    const exactPair = summary.allDates.some(d => d.month === monthFilter && d.day === dayFilter);
    if (exactPair) return true;
    return summary.allMonths.has(monthFilter) && summary.allDays.has(dayFilter);
  }

  if (hasMonth) {
    return summary.allMonths.has(monthFilter);
  }

  if (hasDay) {
    return summary.allDays.has(dayFilter);
  }

  return true;
}

export function matchesLeadSearch(
  lead: Lead,
  rawQuery: string,
  users: User[] = [],
  tasks: Task[] = []
): boolean {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) return true;

  const normalizedQuery = normalizeSearchText(trimmed);
  if (!normalizedQuery) return true;

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  const assignedAdvisor = Array.isArray(users)
    ? users.find(u => u.id === lead.assignedTo)
    : undefined;
  const creatorAdvisor = Array.isArray(users)
    ? users.find(u => u.id === lead.createdBy)
    : undefined;

  const dateSummary = getLeadDateSummary(lead);
  const monthLabels = Array.from(dateSummary.allMonths)
    .map(m => MONTH_OPTIONS.find(opt => opt.value === m)?.label || '')
    .join(' ');
  const isoDatesStr = dateSummary.allDates.map(d => d.isoDate).join(' ');

  const notesText = Array.isArray(lead.notas)
    ? lead.notas.map(n => n?.content || '').join(' ')
    : '';
  const historyText = Array.isArray(lead.historial)
    ? lead.historial.map(h => `${h?.action || ''} ${h?.user || ''}`).join(' ')
    : '';
  const leadTasksText = Array.isArray(tasks)
    ? tasks
        .filter(t => String(t?.leadId) === String(lead.id))
        .map(t => `${t?.title || ''} ${t?.description || ''} ${t?.dueDate || ''}`)
        .join(' ')
    : '';

  const phoneRaw = typeof lead.telefono === 'string' ? lead.telefono : String(lead.telefono ?? '');
  const celularRaw = typeof lead.celular === 'string' ? lead.celular : String(lead.celular ?? '');
  const nitRaw = typeof lead.nit === 'string' ? lead.nit : String(lead.nit ?? '');
  const phoneDigits = `${phoneRaw} ${celularRaw}`.replace(/\D+/g, '');
  const nitDigits = nitRaw.replace(/\D+/g, '');

  const searchableBlob = normalizeSearchText(
    [
      lead.id,
      lead.nit,
      nitDigits,
      lead.nombre,
      lead.apellido,
      `${lead.nombre || ''} ${lead.apellido || ''}`,
      lead.empresa,
      lead.nombreComercial,
      lead.pais || 'Sin país',
      lead.ciudad,
      lead.direccion,
      lead.email,
      phoneRaw,
      celularRaw,
      phoneDigits,
      getLeadOriginCategory(lead),
      lead.categoriaOrigen,
      isLinkedInLead(lead) ? 'cliente linkedin' : '',
      lead.estado,
      STATUS_SEARCH_SYNONYMS[lead.estado] || '',
      lead.segmentoCliente,
      lead.estadoClienteLabel,
      lead.codigoVendedor,
      lead.numFacturas === 1 ? 'una sola compra 1 factura unica compra' : '',
      lead.numFacturas === 0 ? 'sin compras sin facturas' : '',
      lead.detalles,
      assignedAdvisor?.name,
      assignedAdvisor?.username,
      assignedAdvisor?.email,
      creatorAdvisor?.name,
      lead.createdByName,
      notesText,
      historyText,
      leadTasksText,
      monthLabels,
      isoDatesStr,
      dateSummary.primaryLabel,
    ].join(' ')
  );

  return tokens.every(token => {
    if (searchableBlob.includes(token)) return true;
    const tokenDigits = token.replace(/\D+/g, '');
    if (tokenDigits.length >= 3 && (phoneDigits.includes(tokenDigits) || nitDigits.includes(tokenDigits))) {
      return true;
    }
    return false;
  });
}

export function extractIsoDateString(raw?: unknown): string {
  if (!raw) return '';

  // Support Firestore Timestamp or Date objects if present in legacy documents
  if (typeof raw === 'object' && raw !== null) {
    const anyObj = raw as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof anyObj.toDate === 'function') {
      try {
        const d = anyObj.toDate();
        if (d instanceof Date && !isNaN(d.getTime())) {
          return d.toISOString().split('T')[0];
        }
      } catch {}
    }
    const secs =
      typeof anyObj.seconds === 'number'
        ? anyObj.seconds
        : typeof anyObj._seconds === 'number'
        ? anyObj._seconds
        : null;
    if (secs !== null && Number.isFinite(secs)) {
      const d = new Date(secs * 1000);
      if (!isNaN(d.getTime())) {
        return d.toISOString().split('T')[0];
      }
    }
    return '';
  }

  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // YYYY-MM-DD or ISO timestamp
  const parts = parseIsoToParts(trimmed);
  if (parts) return parts.isoDate;

  // DD/MM/YYYY fallback
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  return '';
}

/**
 * Normalizes any raw Firestore or cached task record (including legacy synced tasks that stored
 * `date`/`time`/`notes`/`leadName` instead of `dueDate`/`dueTime`/`description`/`leadNombre`)
 * so `task.dueDate` and `task.priority` are guaranteed to be valid strings on every render.
 */
export function normalizeTaskRecord(raw: unknown): Task {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = r.id !== undefined && r.id !== null ? String(r.id).trim() : '';
  const title =
    typeof r.title === 'string' && r.title.trim()
      ? r.title.trim()
      : 'Seguimiento comercial';
  const description =
    typeof r.description === 'string' && r.description.trim()
      ? r.description.trim()
      : typeof r.notes === 'string' && r.notes.trim()
      ? r.notes.trim()
      : undefined;
  const leadId =
    r.leadId !== undefined && r.leadId !== null && String(r.leadId).trim() !== ''
      ? String(r.leadId).trim()
      : undefined;
  const leadNombre =
    typeof r.leadNombre === 'string' && r.leadNombre.trim()
      ? r.leadNombre.trim()
      : typeof r.leadName === 'string' && r.leadName.trim()
      ? r.leadName.trim()
      : undefined;
  const leadEmpresa =
    typeof r.leadEmpresa === 'string' && r.leadEmpresa.trim()
      ? r.leadEmpresa.trim()
      : undefined;
  const dueDate =
    extractIsoDateString(r.dueDate) ||
    extractIsoDateString(r.date) ||
    extractIsoDateString(r.createdAt) ||
    new Date().toISOString().split('T')[0];
  const dueTime =
    typeof r.dueTime === 'string' && r.dueTime.trim()
      ? r.dueTime.trim()
      : typeof r.time === 'string' && r.time.trim()
      ? r.time.trim()
      : undefined;
  const priority =
    r.priority === 'high' || r.priority === 'medium' || r.priority === 'low'
      ? r.priority
      : 'medium';
  const completed = Boolean(r.completed);
  const completedAt = normalizeFirestoreTimestampToIso(r.completedAt) || undefined;
  const assignedTo =
    r.assignedTo !== undefined && r.assignedTo !== null ? String(r.assignedTo).trim() : '';
  const assignedToName =
    typeof r.assignedToName === 'string' && r.assignedToName.trim()
      ? r.assignedToName.trim()
      : undefined;
  const createdAt =
    normalizeFirestoreTimestampToIso(r.createdAt) ||
    `${dueDate}T10:00:00.000Z`;
  const overdueNotifiedAt =
    typeof r.overdueNotifiedAt === 'string' && r.overdueNotifiedAt.trim()
      ? r.overdueNotifiedAt.trim()
      : undefined;
  const overdueNotifiedChannel =
    r.overdueNotifiedChannel === 'email' ||
    r.overdueNotifiedChannel === 'sms' ||
    r.overdueNotifiedChannel === 'both' ||
    r.overdueNotifiedChannel === 'in_app'
      ? r.overdueNotifiedChannel
      : undefined;
  const overdueNotifiedDueKey =
    typeof r.overdueNotifiedDueKey === 'string' && r.overdueNotifiedDueKey.trim()
      ? r.overdueNotifiedDueKey.trim()
      : undefined;

  return {
    id: id || `task-${Date.now()}`,
    title,
    ...(description ? { description } : {}),
    ...(leadId ? { leadId } : {}),
    ...(leadNombre ? { leadNombre } : {}),
    ...(leadEmpresa ? { leadEmpresa } : {}),
    dueDate,
    ...(dueTime ? { dueTime } : {}),
    priority,
    completed,
    ...(completedAt ? { completedAt } : {}),
    assignedTo,
    ...(assignedToName ? { assignedToName } : {}),
    createdAt,
    ...(overdueNotifiedAt ? { overdueNotifiedAt } : {}),
    ...(overdueNotifiedChannel ? { overdueNotifiedChannel } : {}),
    ...(overdueNotifiedDueKey ? { overdueNotifiedDueKey } : {}),
  };
}

export function getTaskDateParts(task: Task): LeadDateParts | null {
  const anyTask = task as unknown as Record<string, unknown>;
  return (
    parseIsoToParts(task?.dueDate) ||
    parseIsoToParts(anyTask?.date) ||
    parseIsoToParts(task?.createdAt)
  );
}

const LEGACY_USER_ID_ALIASES: Record<string, string> = {
  'u-1793901035519': 'u1',
  'lidermarketingunitec@gmail.com': 'u1',
  'alexandrer': 'u6',
};

const UNASSIGNED_SENTINELS = new Set([
  '',
  'all',
  'none',
  'null',
  'undefined',
  'unassigned',
  'sin_asignar',
  'sin asignar',
]);

/**
 * Normalizes any user identifier (ID, legacy alias, duplicate Firestore user doc, email, or username)
 * to a single canonical user ID so records can never split or leak across duplicate IDs.
 */
export function resolveCanonicalUserId(
  rawId?: string | null,
  users: User[] = []
): string {
  const trimmed = typeof rawId === 'string' ? rawId.trim() : '';
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (UNASSIGNED_SENTINELS.has(lower)) return '';

  const aliased = LEGACY_USER_ID_ALIASES[trimmed] || LEGACY_USER_ID_ALIASES[lower] || trimmed;
  if (!Array.isArray(users) || users.length === 0) {
    return aliased;
  }

  const normalizedInput = normalizeSearchText(aliased);
  const directMatch =
    users.find(u => u.id === aliased) ||
    users.find(u => u.id === trimmed) ||
    users.find(u => (u.email || '').trim().toLowerCase() === lower) ||
    users.find(u => Boolean(u.username) && (u.username || '').trim().toLowerCase() === lower) ||
    (normalizedInput
      ? users.find(u => normalizeSearchText(u.name) === normalizedInput)
      : undefined);

  if (!directMatch) {
    return aliased;
  }

  // Deduplicate onto standard canonical short IDs (u0..u99) if duplicate user docs exist in Firestore
  const emailLower = (directMatch.email || '').trim().toLowerCase();
  if (emailLower) {
    const canonicalByEmail = users.find(
      u => /^u\d+$/.test(u.id) && (u.email || '').trim().toLowerCase() === emailLower
    );
    if (canonicalByEmail) return canonicalByEmail.id;
  }

  const normalizedDirectName = normalizeSearchText(directMatch.name);
  if (normalizedDirectName) {
    const canonicalByName = users.find(
      u => /^u\d+$/.test(u.id) && normalizeSearchText(u.name) === normalizedDirectName
    );
    if (canonicalByName) return canonicalByName.id;
  }

  return directMatch.id;
}

export function areSameUserIds(
  idA?: string | null,
  idB?: string | null,
  users: User[] = []
): boolean {
  const canonA = resolveCanonicalUserId(idA, users);
  const canonB = resolveCanonicalUserId(idB, users);
  return Boolean(canonA && canonB && canonA === canonB);
}

export function findUserByCanonicalId(
  rawId?: string | null,
  users: User[] = []
): User | undefined {
  const canon = resolveCanonicalUserId(rawId, users);
  if (!canon || !Array.isArray(users)) return undefined;
  return (
    users.find(u => u.id === canon) ||
    users.find(u => resolveCanonicalUserId(u.id, users) === canon)
  );
}

/**
 * Deduplicates Firestore user records onto their canonical user ID (e.g. merging legacy
 * duplicate `u-1793901035519` into `u1`) so advisor selectors and summary cards never show duplicates.
 */
export function deduplicateUsersByCanonicalId(users: User[] = []): User[] {
  if (!Array.isArray(users) || users.length === 0) return [];
  const byCanonical = new Map<string, User>();

  // Sort canonical short IDs (u0..u99) first so they take precedence as primary records
  const sorted = [...users].sort((a, b) => {
    const aShort = /^u\d+$/.test(String(a?.id || '')) ? 0 : 1;
    const bShort = /^u\d+$/.test(String(b?.id || '')) ? 0 : 1;
    if (aShort !== bShort) return aShort - bShort;
    return String(a?.id || '').localeCompare(String(b?.id || ''));
  });

  for (const u of sorted) {
    if (!u || !u.id) continue;
    const canonId = resolveCanonicalUserId(u.id, sorted) || String(u.id);
    const existing = byCanonical.get(canonId);
    if (!existing) {
      byCanonical.set(canonId, {
        ...u,
        id: canonId,
        name: u.name || 'Usuario',
        email: u.email || '',
      });
    } else {
      byCanonical.set(canonId, {
        ...existing,
        username: existing.username || u.username,
        phone: existing.phone || u.phone,
        password: existing.password || u.password,
        avatarUrl: existing.avatarUrl || u.avatarUrl,
        country: existing.country || u.country,
      });
    }
  }

  return Array.from(byCanonical.values());
}

/**
 * Strict Single-Owner Rule for Leads:
 * - Soft-deleted leads have no active owner ('').
 * - When `lead.assignedTo` is non-empty, ONLY that assigned advisor owns the lead (`createdBy` is strictly ignored).
 * - If `lead.assignedTo` was explicitly cleared to '' ("Sin Asignar"), returns '' so unassigned leads never leak to an Admin creator.
 * - `lead.createdBy` is ONLY used when `lead.assignedTo` is undefined/null (legacy single-owner records created without assignedTo).
 */
export function getEffectiveLeadOwnerId(
  lead: Lead | null | undefined,
  users: User[] = []
): string {
  if (!lead || lead.deleted) return '';

  if (lead.assignedTo !== undefined && lead.assignedTo !== null) {
    const rawAssigned = String(lead.assignedTo).trim();
    if (!rawAssigned) return '';
    return resolveCanonicalUserId(rawAssigned, users);
  }

  const rawCreator = typeof lead.createdBy === 'string' ? lead.createdBy.trim() : '';
  if (rawCreator) {
    return resolveCanonicalUserId(rawCreator, users);
  }
  return '';
}

export function doesLeadBelongToAdvisor(
  lead: Lead | null | undefined,
  advisorId?: string | null,
  users: User[] = []
): boolean {
  if (!lead || lead.deleted || !advisorId) return false;
  const targetAdvisorId = resolveCanonicalUserId(advisorId, users);
  if (!targetAdvisorId) return false;

  const ownerId = getEffectiveLeadOwnerId(lead, users);
  return Boolean(ownerId && ownerId === targetAdvisorId);
}

/**
 * Strict Single-Owner Isolation for Tasks:
 * - If a task is linked to a lead (`task.leadId` is non-empty), its owner is EXCLUSIVELY
 *   `getEffectiveLeadOwnerId(linkedLead, users)`.
 *   - `task.assignedTo` NEVER overrides the linked lead's owner.
 *   - If `linkedLead` is missing, soft-deleted, or outside the provided `leads` scope, returns ''
 *     so orphaned or out-of-scope tasks can NEVER leak to another user.
 * - Only standalone tasks (with no `leadId`) use `task.assignedTo`.
 */
export function getEffectiveTaskOwnerId(
  task: Task | null | undefined,
  leads: Lead[] = [],
  users: User[] = []
): string {
  if (!task) return '';

  const rawLeadId =
    task.leadId !== undefined && task.leadId !== null ? String(task.leadId).trim() : '';

  if (rawLeadId) {
    if (!Array.isArray(leads) || leads.length === 0) {
      return '';
    }
    const linkedLead = leads.find(l => String(l.id).trim() === rawLeadId);
    if (!linkedLead || linkedLead.deleted) {
      return '';
    }
    return getEffectiveLeadOwnerId(linkedLead, users);
  }

  return resolveCanonicalUserId(task.assignedTo, users);
}

export function doesTaskBelongToAdvisor(
  task: Task | null | undefined,
  advisorId?: string | null,
  leads: Lead[] = [],
  users: User[] = []
): boolean {
  if (!task || !advisorId) return false;
  const targetAdvisorId = resolveCanonicalUserId(advisorId, users);
  if (!targetAdvisorId) return false;

  const effectiveOwnerId = getEffectiveTaskOwnerId(task, leads, users);
  return Boolean(effectiveOwnerId && effectiveOwnerId === targetAdvisorId);
}

export interface TaskLeadOwnershipMismatch {
  taskId: string;
  taskTitle: string;
  leadId: string;
  leadName: string;
  taskAssignedTo: string;
  taskAssignedToName?: string;
  leadAssignedTo: string;
  expectedOwnerId: string;
  expectedOwnerName: string;
  reason: 'owner_id_mismatch' | 'canonical_id_drift' | 'missing_or_deleted_lead';
}

/**
 * Validates all tasks against their linked lead records and returns every task
 * whose `assignedTo` ID does not strictly match the `assignedTo` / effective owner ID
 * of its linked lead record.
 */
export function validateTaskLeadOwnership(
  tasks: Task[] = [],
  leads: Lead[] = [],
  users: User[] = []
): TaskLeadOwnershipMismatch[] {
  const mismatches: TaskLeadOwnershipMismatch[] = [];
  if (!Array.isArray(tasks) || tasks.length === 0) return mismatches;

  for (const task of tasks) {
    if (!task) continue;
    const rawLeadId =
      task.leadId !== undefined && task.leadId !== null ? String(task.leadId).trim() : '';
    if (!rawLeadId) continue;

    const rawTaskAssignedTo = typeof task.assignedTo === 'string' ? task.assignedTo.trim() : '';
    const linkedLead = Array.isArray(leads)
      ? leads.find(l => String(l.id).trim() === rawLeadId)
      : undefined;

    if (!linkedLead || linkedLead.deleted) {
      mismatches.push({
        taskId: String(task.id),
        taskTitle: task.title || '',
        leadId: rawLeadId,
        leadName: task.leadNombre || 'Lead inexistente o eliminado',
        taskAssignedTo: rawTaskAssignedTo,
        taskAssignedToName: task.assignedToName,
        leadAssignedTo: linkedLead?.assignedTo ? String(linkedLead.assignedTo).trim() : '',
        expectedOwnerId: '',
        expectedOwnerName: '',
        reason: 'missing_or_deleted_lead',
      });
      continue;
    }

    const rawLeadAssignedTo =
      typeof linkedLead.assignedTo === 'string' ? linkedLead.assignedTo.trim() : '';
    const expectedOwnerId = getEffectiveLeadOwnerId(linkedLead, users);
    if (!expectedOwnerId) continue;

    const canonTaskOwner = resolveCanonicalUserId(rawTaskAssignedTo, users);
    const expectedOwnerUser = findUserByCanonicalId(expectedOwnerId, users);
    const expectedOwnerName = expectedOwnerUser?.name || task.assignedToName || '';
    const leadDisplayName =
      `${linkedLead.nombre || ''} ${linkedLead.apellido || ''}`.trim() ||
      linkedLead.empresa ||
      rawLeadId;

    if (canonTaskOwner !== expectedOwnerId) {
      mismatches.push({
        taskId: String(task.id),
        taskTitle: task.title || '',
        leadId: rawLeadId,
        leadName: leadDisplayName,
        taskAssignedTo: rawTaskAssignedTo,
        taskAssignedToName: task.assignedToName,
        leadAssignedTo: rawLeadAssignedTo || expectedOwnerId,
        expectedOwnerId,
        expectedOwnerName,
        reason: 'owner_id_mismatch',
      });
    } else if (rawTaskAssignedTo !== expectedOwnerId) {
      mismatches.push({
        taskId: String(task.id),
        taskTitle: task.title || '',
        leadId: rawLeadId,
        leadName: leadDisplayName,
        taskAssignedTo: rawTaskAssignedTo,
        taskAssignedToName: task.assignedToName,
        leadAssignedTo: rawLeadAssignedTo || expectedOwnerId,
        expectedOwnerId,
        expectedOwnerName,
        reason: 'canonical_id_drift',
      });
    }
  }

  return mismatches;
}

/**
 * Normalizes `lead.assignedTo` and `lead.createdBy` onto canonical user IDs so selectors
 * and task/lead comparisons never split across legacy duplicate user IDs.
 */
export function normalizeLeadsCanonicalOwners(
  leads: Lead[] = [],
  users: User[] = []
): Lead[] {
  if (!Array.isArray(leads) || leads.length === 0) return [];
  return leads.map(l => {
    if (!l) return l;
    const rawAssigned = typeof l.assignedTo === 'string' ? l.assignedTo.trim() : '';
    const canonAssigned = rawAssigned ? resolveCanonicalUserId(rawAssigned, users) || rawAssigned : rawAssigned;
    const rawCreated = typeof l.createdBy === 'string' ? l.createdBy.trim() : '';
    const canonCreated = rawCreated ? resolveCanonicalUserId(rawCreated, users) || rawCreated : rawCreated;
    if (l.assignedTo === canonAssigned && (!rawCreated || l.createdBy === canonCreated)) {
      return l;
    }
    return {
      ...l,
      ...(l.assignedTo !== undefined ? { assignedTo: canonAssigned } : {}),
      ...(rawCreated ? { createdBy: canonCreated } : {}),
    };
  });
}


