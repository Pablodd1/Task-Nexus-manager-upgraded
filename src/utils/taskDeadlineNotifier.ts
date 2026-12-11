import { Lead, Notification, Task, User } from '../types';
import { findUserByCanonicalId, getEffectiveTaskOwnerId } from '../utils';

export type TaskReminderChannelPreference = 'auto' | 'email' | 'sms' | 'both';

export interface MessagingProviderStatus {
  twilioSms: boolean;
  twilioSendGrid: boolean;
  resendEmail: boolean;
  fromEmail?: string | null;
  fromPhone?: string | null;
}

export interface TaskDeadlineDispatchResult {
  taskId: string;
  taskTitle: string;
  recipientName: string;
  dueKey: string;
  channelUsed: 'email' | 'sms' | 'both' | 'in_app';
  emailSent: boolean;
  smsSent: boolean;
  errorDetail?: string;
}

const LOCAL_CACHE_KEY = 'nexus_overdue_task_dispatches_v1';
const CHANNEL_PREF_KEY = 'nexus_task_reminder_channel_v1';

export function getSavedReminderChannelPreference(): TaskReminderChannelPreference {
  try {
    const raw = localStorage.getItem(CHANNEL_PREF_KEY);
    if (raw === 'auto' || raw === 'email' || raw === 'sms' || raw === 'both') {
      return raw;
    }
  } catch {}
  return 'auto';
}

export function saveReminderChannelPreference(pref: TaskReminderChannelPreference): void {
  try {
    localStorage.setItem(CHANNEL_PREF_KEY, pref);
  } catch {}
}

export function loadLocalDispatchedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {}
  return new Set();
}

export function persistLocalDispatchedKey(cacheKey: string): void {
  try {
    const current = loadLocalDispatchedKeys();
    current.add(cacheKey);
    // Keep bounded to last 500 task deadlines
    const arr = Array.from(current).slice(-500);
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(arr));
  } catch {}
}

export function getTaskDeadlineKey(task: Task): string {
  const datePart = (task.dueDate || '').trim();
  const timePart = (task.dueTime || '').trim() || '18:00';
  return `${datePart}|${timePart}`;
}

export function getTaskCacheKey(task: Task): string {
  return `${String(task.id).trim()}::${getTaskDeadlineKey(task)}`;
}

/**
 * Parses a task's local due date & time into a Date object.
 * - When `dueTime` (HH:mm) is provided, triggers at that exact local minute.
 * - When `dueTime` is omitted, triggers at 18:00 local time on `dueDate` (or immediately if `dueDate` is before today).
 */
export function getTaskDeadlineDate(task: Task): Date | null {
  const rawDate = (task.dueDate || '').trim();
  const dateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;

  let hours = 18;
  let minutes = 0;
  const rawTime = (task.dueTime || '').trim();
  const timeMatch = rawTime.match(/^(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    const h = Number(timeMatch[1]);
    const m = Number(timeMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      hours = h;
      minutes = m;
    }
  }

  const dt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  return isNaN(dt.getTime()) ? null : dt;
}

export function isTaskPastDeadline(task: Task, now: Date = new Date()): boolean {
  if (!task || task.completed) return false;
  const deadline = getTaskDeadlineDate(task);
  if (!deadline) return false;
  return deadline.getTime() <= now.getTime();
}

const PRIORITY_WEIGHT: Record<string, number> = {
  high: 0,
  medium: 1,
  low: 2
};

/**
 * Returns uncompleted tasks that have reached or passed their deadline and have not yet
 * been notified for their current dueDate/dueTime key.
 */
export function findDueUnnotifiedTasks(params: {
  tasks: Task[];
  now?: Date;
  inMemoryDispatched?: Set<string>;
  maxBatch?: number;
  maxLookbackDays?: number;
}): Task[] {
  const {
    tasks,
    now = new Date(),
    inMemoryDispatched = new Set<string>(),
    maxBatch = 5,
    maxLookbackDays = 45
  } = params;

  const localDispatched = loadLocalDispatchedKeys();
  const oldestAllowedMs = now.getTime() - maxLookbackDays * 24 * 60 * 60 * 1000;

  const eligible = tasks.filter(task => {
    if (!task || task.completed) return false;
    const deadline = getTaskDeadlineDate(task);
    if (!deadline) return false;
    const deadlineMs = deadline.getTime();
    if (deadlineMs > now.getTime()) return false;
    if (deadlineMs < oldestAllowedMs) return false;

    const dueKey = getTaskDeadlineKey(task);
    if (task.overdueNotifiedDueKey === dueKey) return false;

    const cacheKey = getTaskCacheKey(task);
    if (inMemoryDispatched.has(cacheKey) || localDispatched.has(cacheKey)) return false;

    return true;
  });

  // Sort: highest priority first, then most recently due first
  eligible.sort((a, b) => {
    const pDiff = (PRIORITY_WEIGHT[a.priority] ?? 1) - (PRIORITY_WEIGHT[b.priority] ?? 1);
    if (pDiff !== 0) return pDiff;
    const aMs = getTaskDeadlineDate(a)?.getTime() ?? 0;
    const bMs = getTaskDeadlineDate(b)?.getTime() ?? 0;
    return bMs - aMs;
  });

  return eligible.slice(0, maxBatch);
}

export function normalizePhoneForSms(rawPhone?: string, country?: string): string {
  if (!rawPhone) return '';
  const trimmed = rawPhone.trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  if (trimmed.startsWith('+')) return `+${digits}`;
  const isColombia = (country || '').toLowerCase().includes('colombia');
  if (digits.length === 10 && digits.startsWith('3')) {
    return `+57${digits}`;
  }
  if (digits.length === 10 && !isColombia) {
    return `+1${digits}`;
  }
  return `+${digits}`;
}

export function buildOverdueTaskMessages(
  task: Task,
  recipient: User | null | undefined,
  linkedLead: Lead | null | undefined
): { subject: string; emailBody: string; smsBody: string } {
  const priorityEs =
    task.priority === 'high' ? 'Alta' : task.priority === 'low' ? 'Baja' : 'Media';
  const clientLabel = linkedLead
    ? `${linkedLead.nombre} ${linkedLead.apellido || ''}`.trim() +
      (linkedLead.empresa ? ` (${linkedLead.empresa})` : '')
    : task.leadNombre
    ? `${task.leadNombre}${task.leadEmpresa ? ` (${task.leadEmpresa})` : ''}`
    : 'Seguimiento interno';
  const dueLabel = task.dueTime ? `${task.dueDate} a las ${task.dueTime}` : task.dueDate;
  const sellerName = recipient?.name || task.assignedToName || 'Asesor Comercial';

  const subject = `Recordatorio: Tarea vencida — ${task.title}`;

  const emailLines = [
    `Hola ${sellerName},`,
    '',
    'La siguiente tarea comercial ha llegado a su fecha límite y aún no está marcada como completada:',
    '',
    `• Tarea: ${task.title}`,
    `• Cliente / Empresa: ${clientLabel}`,
    `• Fecha límite: ${dueLabel}`,
    `• Prioridad: ${priorityEs}`,
    task.description ? `• Detalles: ${task.description}` : '',
    linkedLead?.telefono ? `• Teléfono cliente: ${linkedLead.telefono}` : '',
    '',
    'Por favor ingresa al CRM para gestionar este seguimiento y marcar la tarea como completada.'
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  const smsBody = `CRM Alerta: Tarea vencida "${task.title}" (${clientLabel}) · Límite: ${dueLabel} · Prioridad: ${priorityEs}. Ingresa al CRM para completarla.`;

  return {
    subject,
    emailBody: emailLines.join('\n'),
    smsBody: smsBody.slice(0, 300)
  };
}

export async function fetchMessagingProviderStatus(): Promise<MessagingProviderStatus> {
  try {
    const res = await fetch('/api/config-status');
    if (!res.ok) {
      return { twilioSms: false, twilioSendGrid: false, resendEmail: false };
    }
    const data = await res.json();
    return {
      twilioSms: Boolean(data?.twilioSms),
      twilioSendGrid: Boolean(data?.twilioSendGrid),
      resendEmail: Boolean(data?.resendEmail),
      fromEmail: data?.fromEmail ?? null,
      fromPhone: data?.fromPhone ?? null
    };
  } catch {
    return { twilioSms: false, twilioSendGrid: false, resendEmail: false };
  }
}

export async function dispatchOverdueTaskReminder(params: {
  task: Task;
  users: User[];
  leads: Lead[];
  providers: MessagingProviderStatus;
  channelPreference: TaskReminderChannelPreference;
  saveNotification: (notif: Notification) => Promise<void>;
  saveTask: (task: Task) => Promise<void>;
}): Promise<TaskDeadlineDispatchResult> {
  const { task, users, leads, providers, channelPreference, saveNotification, saveTask } = params;

  const ownerId = getEffectiveTaskOwnerId(task, leads, users) || task.assignedTo || '';
  const recipient = findUserByCanonicalId(ownerId, users);
  const linkedLead = task.leadId
    ? leads.find(l => String(l.id).trim() === String(task.leadId).trim()) || null
    : null;

  const dueKey = getTaskDeadlineKey(task);
  const recipientName = recipient?.name || task.assignedToName || 'Asesor Comercial';
  const recipientEmail = (recipient?.email || '').trim();
  const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail);
  const normalizedPhone = normalizePhoneForSms(recipient?.phone, recipient?.country);
  const hasValidPhone = Boolean(normalizedPhone);

  const emailConfigured = providers.resendEmail || providers.twilioSendGrid;
  const smsConfigured = providers.twilioSms;

  const shouldTryEmail =
    hasValidEmail &&
    emailConfigured &&
    (channelPreference === 'email' ||
      channelPreference === 'both' ||
      channelPreference === 'auto');

  const shouldTrySms =
    hasValidPhone &&
    smsConfigured &&
    (channelPreference === 'sms' ||
      channelPreference === 'both' ||
      (channelPreference === 'auto' && !shouldTryEmail));

  const { subject, emailBody, smsBody } = buildOverdueTaskMessages(task, recipient, linkedLead);

  let emailSent = false;
  let smsSent = false;
  const errors: string[] = [];

  if (shouldTryEmail) {
    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: recipientEmail,
          subject,
          body: emailBody
        })
      });
      if (res.ok) {
        emailSent = true;
      } else {
        const errData = await res.json().catch(() => ({}));
        errors.push(errData?.error || `Email HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Error de red enviando email');
    }
  }

  // In 'auto' mode, if email failed and SMS is configured + phone exists, fall back to Twilio SMS
  const shouldFallbackToSms =
    channelPreference === 'auto' && !emailSent && hasValidPhone && smsConfigured && !shouldTrySms;

  if (shouldTrySms || shouldFallbackToSms) {
    try {
      const res = await fetch('/api/send-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: normalizedPhone,
          body: smsBody
        })
      });
      if (res.ok) {
        smsSent = true;
      } else {
        const errData = await res.json().catch(() => ({}));
        errors.push(errData?.error || `SMS HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Error de red enviando SMS');
    }
  }

  const channelUsed: 'email' | 'sms' | 'both' | 'in_app' =
    emailSent && smsSent
      ? 'both'
      : emailSent
      ? 'email'
      : smsSent
      ? 'sms'
      : 'in_app';

  const deliveryLabel =
    channelUsed === 'both'
      ? `Email (${recipientEmail}) + SMS (${normalizedPhone})`
      : channelUsed === 'email'
      ? `Email enviado a ${recipientEmail}`
      : channelUsed === 'sms'
      ? `SMS enviado a ${normalizedPhone}`
      : 'Alerta registrada en el CRM';

  const nowIso = new Date().toISOString();
  const notifId = `notif-overdue-${String(task.id).replace(/[^a-zA-Z0-9_-]/g, '')}-${dueKey.replace(/[^0-9]/g, '')}`;

  await saveNotification({
    id: notifId,
    leadId: task.leadId || '',
    title: 'Tarea vencida · Recordatorio automático',
    message: `"${task.title}" (${recipientName}, límite ${task.dueDate}${task.dueTime ? ` ${task.dueTime}` : ''}) — ${deliveryLabel}`,
    timestamp: nowIso,
    read: false,
    userId: ownerId
  }).catch(() => {});

  // Persist deduplication marker on the task record in Firestore
  await saveTask({
    ...task,
    overdueNotifiedAt: nowIso,
    overdueNotifiedChannel: channelUsed,
    overdueNotifiedDueKey: dueKey
  }).catch(() => {});

  persistLocalDispatchedKey(getTaskCacheKey(task));

  return {
    taskId: task.id,
    taskTitle: task.title,
    recipientName,
    dueKey,
    channelUsed,
    emailSent,
    smsSent,
    errorDetail: errors.length > 0 ? errors.join(' | ') : undefined
  };
}
