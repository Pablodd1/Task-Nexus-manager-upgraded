import { useState, useEffect, useRef, useMemo } from 'react';
import { collection, onSnapshot, doc, setDoc, deleteDoc, arrayUnion, arrayRemove, getDoc, writeBatch, query, where } from 'firebase/firestore';
import { db, buildFirestoreErrorInfo, OperationType } from './firebase';
import { Lead, LeadVerificationStatus, User, Notification, MessageTemplate, Task, ScheduledMessage, AutomationRule, BackupRecord } from './types';
import { normalizeLeadTimestamps, normalizeTaskRecord, resolveCanonicalUserId } from './utils';

function sanitizeFirestoreDocId(rawId: unknown, fallbackPrefix: string): string {
  const base = String(rawId ?? '')
    .trim()
    .replace(/\//g, '-')
    .replace(/[^a-zA-Z0-9_.-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 120);
  if (!base || base === '.' || base === '..' || /^__.*__$/.test(base)) {
    return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }
  return base;
}

function safeParseCachedObjects<T>(storageKey: string): T[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is T => Boolean(item && typeof item === 'object'));
  } catch {
    return [];
  }
}

function safeCacheLeads(activeOnly: Lead[]): void {
  try {
    if (activeOnly.length <= 600) {
      localStorage.setItem('nexus_cached_leads', JSON.stringify(activeOnly));
    } else {
      localStorage.removeItem('nexus_cached_leads');
    }
  } catch {
    try {
      localStorage.removeItem('nexus_cached_leads');
    } catch {}
  }
}

export interface FirebaseDataScopeOptions {
  isLoggedIn?: boolean;
  isAdmin?: boolean;
  advisorId?: string | null;
}

export function useFirebaseData(scopeOptions: FirebaseDataScopeOptions = {}) {
  const { isLoggedIn = true, isAdmin = true, advisorId = null } = scopeOptions;
  const [deletedLeadIds, setDeletedLeadIds] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem('nexus_deleted_lead_ids');
      const parsed = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });

  // Synchronous ref to always hold the complete set of soft-deleted lead IDs across snapshot callbacks
  const deletedIdsRef = useRef<Set<string>>(new Set(deletedLeadIds));
  const repairedLegacyTaskIdsRef = useRef<Set<string>>(new Set());

  const [users, setUsers] = useState<User[]>(() => safeParseCachedObjects<User>('nexus_cached_users'));

  const [allLeads, setAllLeads] = useState<Lead[]>(() => safeParseCachedObjects<Lead>('nexus_cached_leads'));

  const [backups, setBackups] = useState<BackupRecord[]>([]);

  const [tasks, setTasks] = useState<Task[]>(() =>
    safeParseCachedObjects<unknown>('nexus_cached_tasks').map(t => normalizeTaskRecord(t))
  );

  const [notifications, setNotifications] = useState<Notification[]>(() =>
    safeParseCachedObjects<Notification>('nexus_cached_notifications')
  );

  const [templates, setTemplates] = useState<MessageTemplate[]>(() =>
    safeParseCachedObjects<MessageTemplate>('nexus_cached_templates')
  );

  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>(() =>
    safeParseCachedObjects<ScheduledMessage>('nexus_cached_scheduled_messages')
  );

  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(() => {
    const cachedRules = safeParseCachedObjects<AutomationRule>('nexus_cached_automations');
    if (cachedRules.length > 0) return cachedRules;
    return [
        {
          id: 'rule-1',
          name: 'Bienvenida Automática por SMS',
          description: 'Enviar SMS al registrar un nuevo lead',
          active: true,
          triggerEvent: 'lead_created',
          channel: 'sms',
          actionType: 'sms',
          customBody: '¡Hola {{nombre}}! Gracias por tu interés en nuestros servicios. Un asesor se comunicará contigo en breve.'
        },
        {
          id: 'rule-2',
          name: 'Envío de Cotización por Email',
          description: 'Enviar correo al mover lead a etapa de Cotización',
          active: true,
          triggerEvent: 'status_changed',
          triggerStatus: 'cotizacion',
          channel: 'email',
          actionType: 'email',
          customSubject: 'Tu cotización personalizada - {{empresa}}',
          customBody: 'Hola {{nombre}},\n\nHemos preparado tu propuesta comercial y cotización personalizada. Por favor revísala y avísanos si tienes cualquier duda.\n\nSaludos cordiales.'
        },
        {
          id: 'rule-3',
          name: 'Mensaje de Cierre / Bienvenida',
          description: 'Enviar email de felicitación al cerrar negocio',
          active: true,
          triggerEvent: 'status_changed',
          triggerStatus: 'cerrado',
          channel: 'email',
          actionType: 'email',
          customSubject: '¡Bienvenido a nuestro equipo, {{nombre}}!',
          customBody: 'Estimado/a {{nombre}},\n\n¡Es un gusto comenzar a trabajar juntos! Nuestro equipo de operaciones coordinará los siguientes pasos contigo.'
        }
      ];
  });

  const [loading, setLoading] = useState(true);

  // 1. Always subscribe to 'users' (tiny collection) so authentication works immediately without reading all leads before login
  useEffect(() => {
    let unsubscribeUsers: (() => void) | undefined;
    try {
      unsubscribeUsers = onSnapshot(
        collection(db, 'users'),
        (snapshot) => {
          const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as User));
          setUsers(list);
          try { localStorage.setItem('nexus_cached_users', JSON.stringify(list)); } catch {}
          if (!isLoggedIn) {
            setLoading(false);
          }
        },
        (error) => {
          console.warn("Firestore 'users' subscription error:", error);
          if (!isLoggedIn) {
            setLoading(false);
          }
        }
      );
    } catch (e) {
      console.error("Firebase users connection error", e);
      if (!isLoggedIn) setLoading(false);
    }
    return () => {
      if (unsubscribeUsers) unsubscribeUsers();
    };
  }, [isLoggedIn]);

  // Compute canonical + alias IDs for scoped advisor queries so legacy IDs are never missed
  const advisorScopeKey = useMemo(() => {
    if (!isLoggedIn || isAdmin || !advisorId) return '';
    const canon = resolveCanonicalUserId(advisorId, users) || String(advisorId).trim();
    const idSet = new Set<string>([String(advisorId).trim(), canon]);
    for (const u of users) {
      if (!u?.id) continue;
      const uCanon = resolveCanonicalUserId(u.id, users);
      if (uCanon === canon) {
        idSet.add(String(u.id).trim());
      }
    }
    return Array.from(idSet).filter(Boolean).slice(0, 25).sort().join('|');
  }, [isLoggedIn, isAdmin, advisorId, users]);

  // 2. Attach operational listeners ONLY after login, scoped by role (Sales Advisors only read their own leads/tasks; Admins read global data + backups)
  useEffect(() => {
    if (!isLoggedIn) {
      setAllLeads([]);
      setTasks([]);
      setBackups([]);
      setLoading(false);
      return;
    }

    let unsubscribeLeads: (() => void) | undefined;
    let unsubscribeTasks: (() => void) | undefined;
    let unsubscribeNotifications: (() => void) | undefined;
    let unsubscribeTemplates: (() => void) | undefined;
    let unsubscribeScheduled: (() => void) | undefined;
    let unsubscribeAutomations: (() => void) | undefined;
    let unsubscribeDeleted: (() => void) | undefined;
    let unsubscribeBackups: (() => void) | undefined;

    const advisorIds = advisorScopeKey ? advisorScopeKey.split('|').filter(Boolean) : [];
    const useScopedAdvisorQuery = !isAdmin && advisorIds.length > 0;

    try {
      // Listen to soft-deleted records to ensure consistent logical deletion across all devices & sessions
      unsubscribeDeleted = onSnapshot(
        doc(db, 'system', 'deleted_records'),
        (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data();
            if (Array.isArray(data.deletedLeadIds)) {
              const remoteIds = data.deletedLeadIds.map(String);
              deletedIdsRef.current = new Set(remoteIds);
              const combined = Array.from(deletedIdsRef.current);

              setDeletedLeadIds(combined);
              try { localStorage.setItem('nexus_deleted_lead_ids', JSON.stringify(combined)); } catch {}

              setAllLeads(prev =>
                prev.map(l =>
                  deletedIdsRef.current.has(String(l.id))
                    ? { ...l, deleted: true, deletedAt: l.deletedAt || new Date().toISOString() }
                    : l
                )
              );
            }
          }
        },
        (error) => {
          console.warn("Firestore 'deleted_records' subscription error:", error);
        }
      );

      const leadsSource = useScopedAdvisorQuery
        ? query(collection(db, 'leads'), where('assignedTo', 'in', advisorIds))
        : collection(db, 'leads');

      unsubscribeLeads = onSnapshot(
        leadsSource,
        (snapshot) => {
          try {
            const cachedDel = localStorage.getItem('nexus_deleted_lead_ids');
            if (cachedDel) {
              const parsed: string[] = JSON.parse(cachedDel);
              parsed.forEach(id => deletedIdsRef.current.add(String(id)));
            }
          } catch {}

          const needsDeletedSync: { id: string; deletedAt: string }[] = [];
          const allDocs = snapshot.docs.map(d => {
            const rawLead = normalizeLeadTimestamps({ ...(d.data() as Lead), id: String(d.id) });
            const id = String(d.id);
            const rawDeleted = Boolean(rawLead.deleted);
            const isSoftDeleted = rawDeleted || deletedIdsRef.current.has(id);
            if (rawDeleted) {
              deletedIdsRef.current.add(id);
            } else if (isSoftDeleted) {
              needsDeletedSync.push({ id, deletedAt: rawLead.deletedAt || new Date().toISOString() });
            }
            return {
              ...rawLead,
              id,
              deleted: isSoftDeleted
            } as Lead;
          });

          // O(N) repair for any lead marked in deleted_records that lacks deleted: true in Firestore
          for (const item of needsDeletedSync) {
            setDoc(doc(db, 'leads', item.id), {
              deleted: true,
              deletedAt: item.deletedAt
            }, { merge: true }).catch(() => {});
          }

          setAllLeads(allDocs);
          const activeOnly = allDocs.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
          safeCacheLeads(activeOnly);
          setLoading(false);
        },
        (error) => {
          console.warn("Firestore 'leads' subscription error:", error);
          setLoading(false);
        }
      );

      const tasksSource = useScopedAdvisorQuery
        ? query(collection(db, 'tasks'), where('assignedTo', 'in', advisorIds))
        : collection(db, 'tasks');

      unsubscribeTasks = onSnapshot(
        tasksSource,
        (snapshot) => {
          const list = snapshot.docs.map(d => {
            const rawData = d.data() || {};
            const normalized = normalizeTaskRecord({ ...rawData, id: d.id });
            const hasValidDueDate =
              typeof rawData.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawData.dueDate.trim());
            const hasValidPriority =
              rawData.priority === 'high' || rawData.priority === 'medium' || rawData.priority === 'low';

            // Self-heal legacy synced task records missing dueDate or priority once per session
            if ((!hasValidDueDate || !hasValidPriority) && !repairedLegacyTaskIdsRef.current.has(d.id)) {
              repairedLegacyTaskIdsRef.current.add(d.id);
              setDoc(
                doc(db, 'tasks', d.id),
                JSON.parse(JSON.stringify(normalized)),
                { merge: true }
              ).catch(() => {});
            }

            return normalized;
          });
          setTasks(list);
          try { localStorage.setItem('nexus_cached_tasks', JSON.stringify(list)); } catch {}
        },
        (error) => {
          console.warn("Firestore 'tasks' subscription error:", error);
        }
      );

      unsubscribeNotifications = onSnapshot(
        collection(db, 'notifications'),
        (snapshot) => {
          const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Notification));
          setNotifications(list);
          try { localStorage.setItem('nexus_cached_notifications', JSON.stringify(list)); } catch {}
        },
        (error) => {
          console.warn("Firestore 'notifications' subscription error:", error);
        }
      );

      unsubscribeTemplates = onSnapshot(
        collection(db, 'templates'),
        (snapshot) => {
          const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as MessageTemplate));
          setTemplates(list);
          try { localStorage.setItem('nexus_cached_templates', JSON.stringify(list)); } catch {}
        },
        (error) => {
          console.warn("Firestore 'templates' subscription error:", error);
        }
      );

      unsubscribeScheduled = onSnapshot(
        collection(db, 'scheduled_messages'),
        (snapshot) => {
          const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ScheduledMessage));
          setScheduledMessages(list);
          try { localStorage.setItem('nexus_cached_scheduled_messages', JSON.stringify(list)); } catch {}
        },
        (error) => {
          console.warn("Firestore 'scheduled_messages' subscription error:", error);
        }
      );

      unsubscribeAutomations = onSnapshot(
        collection(db, 'automations'),
        (snapshot) => {
          if (!snapshot.empty) {
            const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AutomationRule));
            setAutomationRules(list);
            try { localStorage.setItem('nexus_cached_automations', JSON.stringify(list)); } catch {}
          }
        },
        (error) => {
          console.warn("Firestore 'automations' subscription error:", error);
        }
      );

      // Only Administrators access historical backups; skip this heavy subscription for sales advisors
      if (isAdmin) {
        unsubscribeBackups = onSnapshot(
          collection(db, 'backups'),
          (snapshot) => {
            const list = snapshot.docs
              .map(d => ({ id: d.id, ...d.data() } as BackupRecord))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setBackups(list);
          },
          (error) => {
            console.warn("Firestore 'backups' subscription error:", error);
          }
        );
      } else {
        setBackups([]);
      }
    } catch (e) {
      console.error("Firebase connection error", e);
      setLoading(false);
    }

    return () => {
      if (unsubscribeDeleted) unsubscribeDeleted();
      if (unsubscribeLeads) unsubscribeLeads();
      if (unsubscribeTasks) unsubscribeTasks();
      if (unsubscribeNotifications) unsubscribeNotifications();
      if (unsubscribeTemplates) unsubscribeTemplates();
      if (unsubscribeScheduled) unsubscribeScheduled();
      if (unsubscribeAutomations) unsubscribeAutomations();
      if (unsubscribeBackups) unsubscribeBackups();
    };
  }, [isLoggedIn, isAdmin, advisorScopeKey]);

  const sanitize = (obj: any) => {
    return JSON.parse(JSON.stringify(obj));
  };

  const dailyBackupCheckInFlightRef = useRef(false);

  const hydrateBackup = async (backup: BackupRecord): Promise<BackupRecord> => {
    let hydratedLeads: Lead[] = Array.isArray(backup.leads) ? backup.leads : [];
    if (backup.isChunked && backup.chunksCount && backup.chunksCount > 0 && hydratedLeads.length === 0) {
      const loaded: Lead[] = [];
      for (let c = 0; c < backup.chunksCount; c++) {
        try {
          const snap = await getDoc(doc(db, 'system', `backup_leads_${backup.id}_${c}`));
          if (snap.exists()) {
            const data = snap.data();
            if (Array.isArray(data?.leads)) {
              loaded.push(...(data.leads as Lead[]));
            }
          }
        } catch (err) {
          console.warn(`Could not load lead backup chunk ${c} for ${backup.id}:`, err);
        }
      }
      hydratedLeads = loaded;
    }

    let hydratedTasks: Task[] = Array.isArray(backup.tasks) ? backup.tasks : [];
    if (backup.tasksChunked && backup.tasksChunksCount && backup.tasksChunksCount > 0 && hydratedTasks.length === 0) {
      const loadedTasks: Task[] = [];
      for (let c = 0; c < backup.tasksChunksCount; c++) {
        try {
          const snap = await getDoc(doc(db, 'system', `backup_tasks_${backup.id}_${c}`));
          if (snap.exists()) {
            const data = snap.data();
            if (Array.isArray(data?.tasks)) {
              loadedTasks.push(...(data.tasks as Task[]));
            }
          }
        } catch (err) {
          console.warn(`Could not load task backup chunk ${c} for ${backup.id}:`, err);
        }
      }
      hydratedTasks = loadedTasks;
    }

    return {
      ...backup,
      leads: hydratedLeads,
      tasks: hydratedTasks,
      users: Array.isArray(backup.users) ? backup.users : [],
      templates: Array.isArray(backup.templates) ? backup.templates : [],
      automations: Array.isArray(backup.automations) ? backup.automations : [],
      scheduledMessages: Array.isArray(backup.scheduledMessages) ? backup.scheduledMessages : []
    };
  };

  const persistBackupDocument = async (
    id: string,
    dateStr: string,
    createdAtIso: string,
    createdBy: string,
    type: 'auto_daily' | 'manual'
  ): Promise<BackupRecord> => {
    const LEAD_CHUNK_SIZE = 200;
    const TASK_CHUNK_SIZE = 300;

    const leadsSnapshot = allLeads;
    const tasksSnapshot = tasks;
    const usersSnapshot = users;

    const isLargeLeads = leadsSnapshot.length > LEAD_CHUNK_SIZE;
    let chunksCount = 0;

    if (isLargeLeads) {
      const totalChunks = Math.ceil(leadsSnapshot.length / LEAD_CHUNK_SIZE);
      chunksCount = totalChunks;
      for (let c = 0; c < totalChunks; c++) {
        const slice = sanitize(leadsSnapshot.slice(c * LEAD_CHUNK_SIZE, (c + 1) * LEAD_CHUNK_SIZE));
        await setDoc(doc(db, 'system', `backup_leads_${id}_${c}`), {
          backupId: id,
          chunkIndex: c,
          leads: slice,
          updatedAt: createdAtIso
        });
      }
    }

    const isLargeTasks = tasksSnapshot.length > TASK_CHUNK_SIZE;
    let tasksChunksCount = 0;

    if (isLargeTasks) {
      const totalTaskChunks = Math.ceil(tasksSnapshot.length / TASK_CHUNK_SIZE);
      tasksChunksCount = totalTaskChunks;
      for (let c = 0; c < totalTaskChunks; c++) {
        const slice = sanitize(tasksSnapshot.slice(c * TASK_CHUNK_SIZE, (c + 1) * TASK_CHUNK_SIZE));
        await setDoc(doc(db, 'system', `backup_tasks_${id}_${c}`), {
          backupId: id,
          chunkIndex: c,
          tasks: slice,
          updatedAt: createdAtIso
        });
      }
    }

    const backupDoc: BackupRecord = sanitize({
      id,
      date: dateStr,
      createdAt: createdAtIso,
      updatedAt: createdAtIso,
      createdBy,
      type,
      leadsCount: leadsSnapshot.length,
      usersCount: usersSnapshot.length,
      tasksCount: tasksSnapshot.length,
      leads: isLargeLeads ? [] : leadsSnapshot,
      users: usersSnapshot,
      tasks: isLargeTasks ? [] : tasksSnapshot,
      templates: templates,
      automations: automationRules,
      scheduledMessages: scheduledMessages.slice(0, 500),
      isChunked: isLargeLeads,
      chunksCount,
      tasksChunked: isLargeTasks,
      tasksChunksCount
    });

    await setDoc(doc(db, 'backups', id), backupDoc);
    return {
      ...backupDoc,
      leads: leadsSnapshot,
      tasks: tasksSnapshot
    };
  };

  // Automatic Daily Cloud Backup (Respaldo Diario Automático + Actualización Inteligente del Día)
  // Strictly runs ONLY for logged-in Admin sessions (which have the full database loaded) so scoped advisor views can never overwrite full daily backups.
  useEffect(() => {
    if (!isLoggedIn || !isAdmin || loading || allLeads.length === 0) return;

    const runDailyBackupCheck = async () => {
      if (dailyBackupCheckInFlightRef.current) return;
      dailyBackupCheckInFlightRef.current = true;
      const todayStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
      const nowMs = Date.now();
      try {
        const throttleKey = 'nexus_last_daily_backup_check_ts';
        const lastCheckMs = Number(localStorage.getItem(throttleKey) || '0');
        if (lastCheckMs && nowMs - lastCheckMs < 15 * 60 * 1000) {
          return;
        }

        const backupRef = doc(db, 'backups', `daily-${todayStr}`);
        const existingSnap = await getDoc(backupRef);
        if (!existingSnap.exists()) {
          await persistBackupDocument(
            `daily-${todayStr}`,
            todayStr,
            new Date().toISOString(),
            'Respaldo Diario Automático',
            'auto_daily'
          );
        } else {
          const existing = existingSnap.data() as BackupRecord;
          const existingLeadsCount = Number(existing.leadsCount) || 0;
          const existingUsersCount = Number(existing.usersCount) || 0;
          const existingTasksCount = Number(existing.tasksCount) || 0;
          const lastUpdatedMs = new Date(existing.updatedAt || existing.createdAt || 0).getTime() || 0;
          const isStaleEnough = nowMs - lastUpdatedMs >= 30 * 60 * 1000;
          const isSafeCount = existingLeadsCount === 0 || allLeads.length >= Math.floor(existingLeadsCount * 0.9);
          const hasMeaningfulGrowth =
            allLeads.length !== existingLeadsCount ||
            users.length !== existingUsersCount ||
            tasks.length !== existingTasksCount;

          if (isStaleEnough && isSafeCount && hasMeaningfulGrowth) {
            await persistBackupDocument(
              `daily-${todayStr}`,
              todayStr,
              new Date().toISOString(),
              'Respaldo Diario Automático (Actualizado)',
              'auto_daily'
            );
          }
        }
        try {
          localStorage.setItem('nexus_last_daily_backup', todayStr);
          localStorage.setItem(throttleKey, String(nowMs));
        } catch {}
      } catch (err) {
        console.warn("Automatic daily backup check warning:", err);
      } finally {
        dailyBackupCheckInFlightRef.current = false;
      }
    };

    runDailyBackupCheck();
  }, [isLoggedIn, isAdmin, loading, allLeads.length, users.length, tasks.length]);

  const createBackup = async (createdBy: string = 'Administrador', type: 'auto_daily' | 'manual' = 'manual') => {
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const id = type === 'auto_daily' ? `daily-${todayStr}` : `backup-${todayStr}-${now.getTime()}`;
    return persistBackupDocument(id, todayStr, now.toISOString(), createdBy, type);
  };

  const restoreBackup = async (
    backup: BackupRecord,
    actorName: string = 'Administrador',
    onProgress?: (stage: string, completed: number, total: number) => void
  ): Promise<{ leadsRestored: number; usersRestored: number; tasksRestored: number }> => {
    if (!backup) return { leadsRestored: 0, usersRestored: 0, tasksRestored: 0 };

    // 1. Always take an automatic Pre-Restore safety snapshot before modifying live records
    if (allLeads.length > 0) {
      if (onProgress) onProgress('Creando copia de seguridad previa a la restauración...', 0, 1);
      try {
        await createBackup(`${actorName} (Pre-Restauración)`, 'manual');
      } catch (err) {
        console.warn('Could not create pre-restore safety backup:', err);
      }
    }

    // 2. Hydrate full backup (all lead & task chunks)
    if (onProgress) onProgress('Cargando respaldo histórico completo desde la nube...', 0, 1);
    const fullBackup = await hydrateBackup(backup);
    const leadsToRestore = fullBackup.leads || [];
    const usersToRestore = fullBackup.users || [];
    const tasksToRestore = fullBackup.tasks || [];
    const templatesToRestore = fullBackup.templates || [];
    const automationsToRestore = fullBackup.automations || [];

    const BATCH_LIMIT = 150;

    // 3. Restore users (merge-safe, enforcing valid role)
    if (usersToRestore.length > 0) {
      for (let i = 0; i < usersToRestore.length; i += BATCH_LIMIT) {
        const slice = usersToRestore.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const u of slice) {
          if (!u || !u.id) continue;
          const uid = sanitizeFirestoreDocId(u.id, 'u-restored');
          const safeRole = u.role === 'admin' || u.role === 'sales' ? u.role : 'sales';
          batch.set(doc(db, 'users', uid), sanitize({ ...u, id: uid, role: safeRole }), { merge: true });
        }
        await batch.commit();
      }
    }

    // 4. Restore leads & reconcile soft-delete registry so restored active leads reappear cleanly
    const reactivatedIds: string[] = [];
    for (let i = 0; i < leadsToRestore.length; i += BATCH_LIMIT) {
      const slice = leadsToRestore.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const l of slice) {
        if (!l || !l.id) continue;
        const lid = sanitizeFirestoreDocId(l.id, 'lead-restored');
        const clean = sanitize({ ...l, id: lid });
        batch.set(doc(db, 'leads', lid), clean, { merge: true });
        if (!clean.deleted && deletedIdsRef.current.has(lid)) {
          deletedIdsRef.current.delete(lid);
          reactivatedIds.push(lid);
        }
      }
      await batch.commit();
      if (onProgress) {
        onProgress(
          'Restaurando clientes e historial comercial...',
          Math.min(i + slice.length, leadsToRestore.length),
          leadsToRestore.length
        );
      }
    }

    if (reactivatedIds.length > 0) {
      const updatedDeleted = Array.from(deletedIdsRef.current);
      setDeletedLeadIds(updatedDeleted);
      try { localStorage.setItem('nexus_deleted_lead_ids', JSON.stringify(updatedDeleted)); } catch {}
      for (let i = 0; i < reactivatedIds.length; i += 400) {
        const slice = reactivatedIds.slice(i, i + 400);
        await setDoc(
          doc(db, 'system', 'deleted_records'),
          { deletedLeadIds: arrayRemove(...slice) },
          { merge: true }
        ).catch(() => {});
      }
    }

    // 5. Restore tasks
    if (tasksToRestore.length > 0) {
      for (let i = 0; i < tasksToRestore.length; i += BATCH_LIMIT) {
        const slice = tasksToRestore.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const t of slice) {
          if (!t || !t.id) continue;
          const tid = sanitizeFirestoreDocId(t.id, 'task-restored');
          batch.set(doc(db, 'tasks', tid), sanitize(normalizeTaskRecord({ ...t, id: tid })), { merge: true });
        }
        await batch.commit();
      }
    }

    // 6. Restore templates & automations if included
    if (templatesToRestore.length > 0) {
      for (let i = 0; i < templatesToRestore.length; i += BATCH_LIMIT) {
        const slice = templatesToRestore.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const tpl of slice) {
          if (!tpl || !tpl.id) continue;
          const tplId = sanitizeFirestoreDocId(tpl.id, 'tpl-restored');
          batch.set(doc(db, 'templates', tplId), sanitize({ ...tpl, id: tplId }), { merge: true });
        }
        await batch.commit();
      }
    }

    if (automationsToRestore.length > 0) {
      for (let i = 0; i < automationsToRestore.length; i += BATCH_LIMIT) {
        const slice = automationsToRestore.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const rule of slice) {
          if (!rule || !rule.id) continue;
          const rid = sanitizeFirestoreDocId(rule.id, 'rule-restored');
          batch.set(doc(db, 'automations', rid), sanitize({ ...rule, id: rid }), { merge: true });
        }
        await batch.commit();
      }
    }

    // 7. Record immutable audit trail entry for the restoration
    const restoreAuditId = `restore-${Date.now()}-${backup.id}`;
    await setDoc(
      doc(db, 'audit_logs', sanitizeFirestoreDocId(restoreAuditId, 'restore')),
      sanitize({
        id: restoreAuditId,
        eventType: 'restoration',
        field: 'Restauración de Respaldo Histórico',
        previousValue: `Estado previo (${allLeads.length} leads)`,
        newValue: `Respaldo ${backup.id} (${leadsToRestore.length} leads, ${usersToRestore.length} usuarios, ${tasksToRestore.length} tareas)`,
        action: `${actorName} restauró el respaldo del ${backup.date} (${leadsToRestore.length} leads, ${usersToRestore.length} usuarios, ${tasksToRestore.length} tareas)`,
        timestamp: new Date().toISOString(),
        user: actorName
      })
    ).catch(() => {});

    return {
      leadsRestored: leadsToRestore.length,
      usersRestored: usersToRestore.length,
      tasksRestored: tasksToRestore.length
    };
  };

  const STATUS_NAMES: Record<string, string> = {
    no_contactado: 'No Contactado',
    contactado: 'Contactado',
    cotizacion: 'En Cotización',
    cerrado: 'Venta Cerrada',
    perdido: 'Perdido'
  };

  const PRIORITY_NAMES: Record<string, string> = {
    low: 'Baja',
    medium: 'Media',
    high: 'Alta'
  };

  const getCurrentActorName = (override?: string, fallback?: string): string => {
    if (override && override.trim()) return override.trim();
    try {
      const raw = localStorage.getItem('nexus_current_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.name && String(parsed.name).trim()) return String(parsed.name).trim();
      }
    } catch {}
    if (advisorId) {
      const activeUser = users.find(u => u.id === advisorId);
      if (activeUser?.name && activeUser.name.trim()) return activeUser.name.trim();
    }
    if (fallback && fallback.trim()) return fallback.trim();
    return 'Usuario';
  };

  const saveLead = async (lead: Lead, actorOverride?: string) => {
    if (!lead.id) lead.id = 'lead-' + Date.now();
    const id = String(lead.id);

    // Never allow a soft-deleted lead to be overwritten as active unless explicitly restored
    if (deletedIdsRef.current.has(id) && !lead.deleted) {
      return;
    }

    const prevLead = allLeads.find(l => String(l.id) === id);
    const actor = getCurrentActorName(actorOverride, lead.createdByName);
    const nowIso = new Date().toISOString();

    // 1. Permanent Memory Merge: Combine existing notes & incoming notes without ever losing any note
    const mergedNotesMap = new Map<string, any>();
    (prevLead?.notas || []).forEach(n => {
      if (n && n.id) mergedNotesMap.set(String(n.id), n);
    });
    (lead.notas || []).forEach(n => {
      if (n && n.id) mergedNotesMap.set(String(n.id), n);
    });

    // If prevLead had commercial details that are being replaced with different details, preserve the old details in notas so memory is never lost
    if (prevLead?.detalles && prevLead.detalles.trim() && prevLead.detalles.trim() !== (lead.detalles || '').trim()) {
      const oldDet = prevLead.detalles.trim();
      const alreadySaved = Array.from(mergedNotesMap.values()).some(
        n => (n.content || '').toLowerCase().includes(oldDet.slice(0, 35).toLowerCase())
      );
      if (!alreadySaved) {
        const archiveNoteId = `note-prev-det-${Date.now()}`;
        mergedNotesMap.set(archiveNoteId, {
          id: archiveNoteId,
          type: 'text',
          content: `[Detalle Comercial Previo Conservado]: ${oldDet}`,
          timestamp: nowIso
        });
      }
    }

    const mergedNotas = Array.from(mergedNotesMap.values()).sort(
      (a, b) => (new Date(b.timestamp).getTime() || 0) - (new Date(a.timestamp).getTime() || 0)
    );

    // 2. Permanent Memory Merge: Combine existing historial & incoming historial
    const mergedHistMap = new Map<string, any>();
    (prevLead?.historial || []).forEach(h => {
      if (h && h.id) mergedHistMap.set(String(h.id), h);
    });
    (lead.historial || []).forEach(h => {
      if (h && h.id) mergedHistMap.set(String(h.id), h);
    });

    // 3. Automatic Granular Change Log Generation (Status transitions, Owner changes, Field edits)
    const autoChangeEvents: any[] = [];
    const makeEventId = (suffix: string) => `${Date.now()}-${suffix}-${Math.random().toString(36).slice(2, 6)}`;

    if (prevLead) {
      // Status transition
      if (prevLead.estado !== lead.estado && lead.estado) {
        const oldStatus = STATUS_NAMES[prevLead.estado] || prevLead.estado || 'Sin estado';
        const newStatus = STATUS_NAMES[lead.estado] || lead.estado;
        autoChangeEvents.push({
          id: makeEventId('status'),
          eventType: 'status_transition',
          field: 'Estado del Embudo',
          previousValue: oldStatus,
          newValue: newStatus,
          action: `Transición de Estado: "${oldStatus}" → "${newStatus}"`,
          timestamp: nowIso,
          user: actor
        });
      }

      // Owner change
      if ((prevLead.assignedTo || '') !== (lead.assignedTo || '') && lead.assignedTo) {
        const oldOwner = prevLead.assignedTo
          ? (users.find(u => u.id === prevLead.assignedTo)?.name || prevLead.assignedTo)
          : 'Sin asignar';
        const newOwner = users.find(u => u.id === lead.assignedTo)?.name || lead.assignedTo;
        if (oldOwner !== newOwner) {
          autoChangeEvents.push({
            id: makeEventId('owner'),
            eventType: 'owner_change',
            field: 'Asesor Asignado',
            previousValue: oldOwner,
            newValue: newOwner,
            action: `Cambio de Propietario / Asesor: "${oldOwner}" → "${newOwner}"`,
            timestamp: nowIso,
            user: actor
          });
        }
      }

      // Field edits: Valor Estimado / Proforma
      if (Number(prevLead.valorEstimado || 0) !== Number(lead.valorEstimado || 0)) {
        const oldVal = `US$ ${Number(prevLead.valorEstimado || 0).toLocaleString('en-US')}`;
        const newVal = `US$ ${Number(lead.valorEstimado || 0).toLocaleString('en-US')}`;
        autoChangeEvents.push({
          id: makeEventId('valor'),
          eventType: 'field_edit',
          field: 'Valor Proforma / Estimado',
          previousValue: oldVal,
          newValue: newVal,
          action: `Actualización de Proforma / Valor: ${oldVal} → ${newVal}`,
          timestamp: nowIso,
          user: actor
        });
      }

      // Field edits: País
      if ((prevLead.pais || '').trim() !== (lead.pais || '').trim()) {
        const oldPais = (prevLead.pais || '').trim() || 'Sin país';
        const newPais = (lead.pais || '').trim() || 'Sin país';
        autoChangeEvents.push({
          id: makeEventId('pais'),
          eventType: 'field_edit',
          field: 'País / Mercado',
          previousValue: oldPais,
          newValue: newPais,
          action: `Edición de País: "${oldPais}" → "${newPais}"`,
          timestamp: nowIso,
          user: actor
        });
      }

      // Field edits: Empresa, Nombre, Ciudad, Teléfono, Email, Prioridad, Categoría, Detalles
      const fieldChecks: { key: keyof Lead; label: string; format?: (v: any) => string }[] = [
        { key: 'empresa', label: 'Empresa' },
        { key: 'nombre', label: 'Nombre' },
        { key: 'apellido', label: 'Apellido' },
        { key: 'ciudad', label: 'Ciudad' },
        { key: 'telefono', label: 'Teléfono' },
        { key: 'email', label: 'Email' },
        { key: 'priority', label: 'Prioridad', format: v => PRIORITY_NAMES[v] || String(v || '') },
        { key: 'categoriaOrigen', label: 'Categoría / Origen' },
        { key: 'detalles', label: 'Detalles Comerciales' }
      ];

      for (const fc of fieldChecks) {
        const rawOld = prevLead[fc.key];
        const rawNew = lead[fc.key];
        const strOld = fc.format ? fc.format(rawOld) : String(rawOld || '').trim();
        const strNew = fc.format ? fc.format(rawNew) : String(rawNew || '').trim();
        if (strOld !== strNew && (strOld || strNew)) {
          autoChangeEvents.push({
            id: makeEventId(String(fc.key)),
            eventType: 'field_edit',
            field: fc.label,
            previousValue: strOld.slice(0, 120) || 'Vacío',
            newValue: strNew.slice(0, 120) || 'Vacío',
            action: `Edición de ${fc.label}: "${strOld.slice(0, 60) || 'Vacío'}" → "${strNew.slice(0, 60) || 'Vacío'}"`,
            timestamp: nowIso,
            user: actor
          });
        }
      }
    } else if (mergedHistMap.size === 0) {
      autoChangeEvents.push({
        id: makeEventId('create'),
        eventType: 'creation',
        field: 'Registro Inicial',
        previousValue: 'Nuevo',
        newValue: `${lead.nombre || ''} ${lead.apellido || ''}`.trim() || lead.empresa,
        action: `Lead registrado en el sistema (${lead.pais || 'Sin país'})`,
        timestamp: nowIso,
        user: actor
      });
    }

    autoChangeEvents.forEach(ev => mergedHistMap.set(ev.id, ev));
    const mergedHistorial = Array.from(mergedHistMap.values()).sort(
      (a, b) => (new Date(b.timestamp).getTime() || 0) - (new Date(a.timestamp).getTime() || 0)
    );

    // Ensure critical ownership & country fields are never accidentally blanked out if prevLead had them
    const finalLead = sanitize({
      ...prevLead,
      ...lead,
      id,
      pais: (lead.pais || '').trim() || (prevLead?.pais || '').trim() || 'Colombia',
      assignedTo: lead.assignedTo !== undefined ? lead.assignedTo : (prevLead?.assignedTo ?? 'u6'),
      createdBy: lead.createdBy !== undefined ? lead.createdBy : (prevLead?.createdBy ?? lead.assignedTo ?? 'u6'),
      createdByName: lead.createdByName || prevLead?.createdByName || actor,
      lastContacted: lead.lastContacted || nowIso,
      notas: mergedNotas,
      historial: mergedHistorial,
      deleted: Boolean(lead.deleted)
    });

    // Optimistic local state update
    setAllLeads(prev => {
      const idx = prev.findIndex(l => String(l.id) === id);
      const next = idx >= 0 ? prev.map(l => String(l.id) === id ? finalLead : l) : [finalLead, ...prev];
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });

    // Primary write to Firestore 'leads' collection
    await setDoc(doc(db, 'leads', id), finalLead, { merge: true });

    // Persist new change-log events into permanent 'audit_logs' collection in background
    if (autoChangeEvents.length > 0) {
      Promise.allSettled(
        autoChangeEvents.map(ev =>
          setDoc(doc(db, 'audit_logs', ev.id), sanitize({
            ...ev,
            leadId: id,
            leadName: `${finalLead.nombre || ''} ${finalLead.apellido || ''}`.trim(),
            leadEmpresa: finalLead.empresa || '',
            pais: finalLead.pais || ''
          }))
        )
      ).catch(() => {});
    }
  };

  // Borrado Lógico Permanente (Soft Delete + Permanent Archive): Marks the lead as deleted and archives a full copy
  const deleteLead = async (rawId: string, deletedBy: string = 'Usuario') => {
    const id = String(rawId);
    const deletedAt = new Date().toISOString();
    const existingLead = allLeads.find(l => String(l.id) === id);
    const delEvent = {
      id: `${Date.now()}-del-${id}`,
      eventType: 'deletion' as const,
      field: 'Estado de Registro',
      previousValue: 'Activo en Pipeline',
      newValue: 'En Papelera / Archivo Permanente',
      action: `Lead enviado a Papelera por ${deletedBy} (Memoria permanente conservada)`,
      timestamp: deletedAt,
      user: deletedBy
    };

    const updatedHistorial = [delEvent, ...(existingLead?.historial || [])];

    // 1. Synchronously record in deletedIdsRef, state, and localStorage
    deletedIdsRef.current.add(id);
    const updatedDeleted = Array.from(deletedIdsRef.current);
    setDeletedLeadIds(updatedDeleted);
    try { localStorage.setItem('nexus_deleted_lead_ids', JSON.stringify(updatedDeleted)); } catch {}

    // 2. Optimistic soft-delete state & cache update immediately
    setAllLeads(prev => {
      const next = prev.map(l =>
        String(l.id) === id ? { ...l, deleted: true, deletedAt, deletedBy, historial: updatedHistorial } : l
      );
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });

    // 3. Persist soft-delete flag on the lead document, in system/deleted_records, AND in deleted_leads_archive
    const archivePayload = sanitize({
      ...(existingLead || { id }),
      id,
      deleted: true,
      deletedAt,
      deletedBy,
      historial: updatedHistorial
    });

    await Promise.allSettled([
      setDoc(doc(db, 'leads', id), {
        deleted: true,
        deletedAt,
        deletedBy,
        historial: sanitize(updatedHistorial)
      }, { merge: true }),
      setDoc(doc(db, 'deleted_leads_archive', id), archivePayload, { merge: true }),
      setDoc(doc(db, 'audit_logs', delEvent.id), sanitize({
        ...delEvent,
        leadId: id,
        leadName: existingLead ? `${existingLead.nombre || ''} ${existingLead.apellido || ''}`.trim() : id,
        leadEmpresa: existingLead?.empresa || ''
      })),
      setDoc(doc(db, 'system', 'deleted_records'), {
        deletedLeadIds: arrayUnion(id)
      }, { merge: true })
    ]);
  };

  const deleteMultipleLeads = async (rawIds: string[], deletedBy: string = 'Usuario') => {
    if (!rawIds || rawIds.length === 0) return;
    const ids = Array.from(new Set(rawIds.map(String)));
    const idSet = new Set(ids);
    const deletedAt = new Date().toISOString();
    const existingById = new Map<string, Lead>(allLeads.map(l => [String(l.id), l]));

    // 1. Synchronously track soft-deleted IDs
    ids.forEach(id => deletedIdsRef.current.add(id));
    const updatedDeleted = Array.from(deletedIdsRef.current);
    setDeletedLeadIds(updatedDeleted);
    try { localStorage.setItem('nexus_deleted_lead_ids', JSON.stringify(updatedDeleted)); } catch {}

    // 2. Soft-delete leads in state & update active cache
    setAllLeads(prev => {
      const next = prev.map(l =>
        idSet.has(String(l.id))
          ? {
              ...l,
              deleted: true,
              deletedAt,
              deletedBy,
              historial: [
                {
                  id: `${Date.now()}-del-${l.id}`,
                  eventType: 'deletion' as const,
                  field: 'Estado de Registro',
                  previousValue: 'Activo',
                  newValue: 'En Papelera',
                  action: `Lead enviado a Papelera por ${deletedBy}`,
                  timestamp: deletedAt,
                  user: deletedBy
                },
                ...(l.historial || [])
              ]
            }
          : l
      );
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });

    // 3. Persist soft-delete and permanent archive in Firestore via writeBatch chunks (<= 360 ops/batch)
    const ID_ARRAY_CHUNK = 400;
    for (let i = 0; i < ids.length; i += ID_ARRAY_CHUNK) {
      const idSlice = ids.slice(i, i + ID_ARRAY_CHUNK);
      await setDoc(
        doc(db, 'system', 'deleted_records'),
        { deletedLeadIds: arrayUnion(...idSlice) },
        { merge: true }
      );
    }

    const LEAD_BATCH_CHUNK = 180; // 2 writes per lead = 360 writes (< 500 Firestore batch max)
    for (let i = 0; i < ids.length; i += LEAD_BATCH_CHUNK) {
      const slice = ids.slice(i, i + LEAD_BATCH_CHUNK);
      const batch = writeBatch(db);
      for (const id of slice) {
        const existing = existingById.get(id);
        const payload = sanitize({
          ...(existing || { id }),
          id,
          deleted: true,
          deletedAt,
          deletedBy
        });
        batch.set(doc(db, 'leads', id), { deleted: true, deletedAt, deletedBy }, { merge: true });
        batch.set(doc(db, 'deleted_leads_archive', id), payload, { merge: true });
      }
      await batch.commit();
    }
  };

  // High-throughput batch importer for multi-thousand Excel client databases (e.g. UNITEC 3,256 clients)
  const importLeadsBatch = async (
    leadsToImport: Lead[],
    usersToCreate: User[] = [],
    onProgress?: (completed: number, total: number) => void
  ): Promise<void> => {
    if (!leadsToImport || leadsToImport.length === 0) return;

    const commitWithRetry = async (
      commitFn: () => Promise<void>,
      collectionPath: string,
      stepLabel: string
    ) => {
      try {
        await commitFn();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const isRetryable =
          msg.includes('unavailable') ||
          msg.includes('deadline-exceeded') ||
          msg.includes('resource-exhausted') ||
          msg.includes('aborted');
        if (isRetryable) {
          await new Promise(resolve => setTimeout(resolve, 600));
          try {
            await commitFn();
            return;
          } catch (retryErr) {
            console.error(
              `[importLeadsBatch:${stepLabel}] Firestore error after retry:`,
              JSON.stringify(buildFirestoreErrorInfo(retryErr, OperationType.WRITE, collectionPath))
            );
            throw retryErr;
          }
        }
        console.error(
          `[importLeadsBatch:${stepLabel}] Firestore error:`,
          JSON.stringify(buildFirestoreErrorInfo(firstErr, OperationType.WRITE, collectionPath))
        );
        throw firstErr;
      }
    };

    // 1. Provision any new advisor user profiles first (chunked with strict doc ID & role validation)
    if (usersToCreate.length > 0) {
      const cleanedUsers: User[] = [];
      for (const u of usersToCreate) {
        if (!u || !u.id) continue;
        const safeUserId = sanitizeFirestoreDocId(u.id, 'u-unitec');
        const safeRole = u.role === 'admin' ? 'admin' : 'sales';
        const cleanU = sanitize({
          ...u,
          id: safeUserId,
          role: safeRole
        }) as User;
        cleanedUsers.push(cleanU);
      }

      const USER_BATCH_SIZE = 150;
      for (let i = 0; i < cleanedUsers.length; i += USER_BATCH_SIZE) {
        const userSlice = cleanedUsers.slice(i, i + USER_BATCH_SIZE);
        await commitWithRetry(
          async () => {
            const userBatch = writeBatch(db);
            for (const cu of userSlice) {
              userBatch.set(doc(db, 'users', cu.id), cu, { merge: true });
            }
            await userBatch.commit();
          },
          'users',
          `users-batch-${Math.floor(i / USER_BATCH_SIZE) + 1}`
        );
      }

      if (cleanedUsers.length > 0) {
        setUsers(prev => {
          const map = new Map<string, User>(prev.map(x => [x.id, x]));
          cleanedUsers.forEach(cu => map.set(cu.id, cu));
          const merged = Array.from(map.values());
          try { localStorage.setItem('nexus_cached_users', JSON.stringify(merged)); } catch {}
          return merged;
        });
      }
    }

    // 2. If any imported client IDs were previously in deletedIdsRef, reactivate them cleanly
    const reactivatedIds: string[] = [];
    for (const l of leadsToImport) {
      const id = sanitizeFirestoreDocId(l.id, 'unitec-co');
      if (deletedIdsRef.current.has(id)) {
        deletedIdsRef.current.delete(id);
        reactivatedIds.push(id);
      }
    }
    if (reactivatedIds.length > 0) {
      const updatedDeleted = Array.from(deletedIdsRef.current);
      setDeletedLeadIds(updatedDeleted);
      try { localStorage.setItem('nexus_deleted_lead_ids', JSON.stringify(updatedDeleted)); } catch {}
      for (let i = 0; i < reactivatedIds.length; i += 400) {
        const slice = reactivatedIds.slice(i, i + 400);
        await setDoc(
          doc(db, 'system', 'deleted_records'),
          { deletedLeadIds: arrayRemove(...slice) },
          { merge: true }
        ).catch(() => {});
      }
    }

    // 3. Preserve existing notes on re-import while updating UNITEC financial/owner fields
    const existingById = new Map<string, Lead>(allLeads.map(l => [String(l.id), l]));
    const preparedLeads: Lead[] = leadsToImport.map((incoming, idx) => {
      const id = sanitizeFirestoreDocId(incoming.id, `unitec-co-${idx}`);
      const prev = existingById.get(id);
      const mergedNotas = prev?.notas && prev.notas.length > 0 ? prev.notas : incoming.notas || [];
      const mergedHist =
        prev?.historial && prev.historial.length > 0
          ? [...(incoming.historial || []), ...prev.historial].slice(0, 30)
          : incoming.historial || [];
      return sanitize({
        ...prev,
        ...incoming,
        id,
        notas: mergedNotas,
        historial: mergedHist,
        deleted: false,
        deletedAt: '',
        deletedBy: ''
      }) as Lead;
    });

    // 4. Write to Firestore in resilient batches of 150 documents (< 500 Firestore limit)
    const total = preparedLeads.length;
    const BATCH_SIZE = 150;
    for (let i = 0; i < total; i += BATCH_SIZE) {
      const slice = preparedLeads.slice(i, i + BATCH_SIZE);
      const batchNum = Math.floor(i / BATCH_SIZE) + 1;
      await commitWithRetry(
        async () => {
          const batch = writeBatch(db);
          for (const item of slice) {
            batch.set(doc(db, 'leads', String(item.id)), item, { merge: true });
          }
          await batch.commit();
        },
        'leads',
        `leads-batch-${batchNum}`
      );
      if (onProgress) {
        onProgress(Math.min(i + slice.length, total), total);
      }
    }

    // 5. Update local memory state immediately
    setAllLeads(prev => {
      const map = new Map<string, Lead>(prev.map(l => [String(l.id), l]));
      for (const item of preparedLeads) {
        map.set(String(item.id), item);
      }
      const next = Array.from(map.values());
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });
  };

  // High-throughput batch reassignment for Excel Delegation Restore & Equal Staff Distribution (creates missing users + syncs linked tasks strictly!)
  const reassignLeadsBatch = async (
    assignments: { leadId: string; toOwnerId: string; toOwnerName: string }[],
    actorName: string = 'Administrador',
    onProgress?: (completed: number, total: number) => void,
    usersToCreate: User[] = []
  ): Promise<void> => {
    if ((!assignments || assignments.length === 0) && (!usersToCreate || usersToCreate.length === 0)) return;

    const nowIso = new Date().toISOString();

    // 0. Create any missing advisor/seller user profiles in Firestore first
    if (usersToCreate && usersToCreate.length > 0) {
      const userBatch = writeBatch(db);
      const cleanedUsers: User[] = [];
      for (const u of usersToCreate) {
        if (!u || !u.id) continue;
        const cleanU = sanitize(u) as User;
        cleanedUsers.push(cleanU);
        userBatch.set(doc(db, 'users', cleanU.id), cleanU, { merge: true });
      }
      if (cleanedUsers.length > 0) {
        await userBatch.commit();
        setUsers(prev => {
          const map = new Map<string, User>(prev.map(x => [x.id, x]));
          cleanedUsers.forEach(cu => map.set(cu.id, cu));
          const merged = Array.from(map.values());
          try { localStorage.setItem('nexus_cached_users', JSON.stringify(merged)); } catch {}
          return merged;
        });
      }
    }

    if (!assignments || assignments.length === 0) return;

    const assignmentMap = new Map<string, { toOwnerId: string; toOwnerName: string }>();
    for (const a of assignments) {
      assignmentMap.set(String(a.leadId), { toOwnerId: a.toOwnerId, toOwnerName: a.toOwnerName });
    }

    const existingById = new Map<string, Lead>(allLeads.map(l => [String(l.id), l]));

    // 1. Find any linked tasks that must move along with their reassigned leads
    const tasksToUpdate: Task[] = [];
    for (const t of tasks) {
      const lid = t.leadId ? String(t.leadId).trim() : '';
      if (!lid) continue;
      const target = assignmentMap.get(lid);
      if (target && (t.assignedTo !== target.toOwnerId || t.assignedToName !== target.toOwnerName)) {
        tasksToUpdate.push({
          ...t,
          assignedTo: target.toOwnerId,
          assignedToName: target.toOwnerName
        });
      }
    }

    const totalOps = assignments.length + tasksToUpdate.length;
    let completedOps = 0;

    // 2. Commit lead owner updates in fast batches of 350
    const BATCH_SIZE = 350;
    const updatedLeadsMap = new Map<string, Lead>();

    for (let i = 0; i < assignments.length; i += BATCH_SIZE) {
      const slice = assignments.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);

      for (const item of slice) {
        const lid = String(item.leadId);
        const prev = existingById.get(lid);
        const prevOwnerName =
          users.find(u => u.id === prev?.assignedTo)?.name || prev?.createdByName || 'Sin asignar';
        const changeEv = {
          id: `${Date.now()}-eq-${lid.slice(-8)}-${Math.random().toString(36).slice(2, 5)}`,
          eventType: 'owner_change' as const,
          field: 'Asesor Asignado',
          previousValue: prevOwnerName,
          newValue: item.toOwnerName,
          action: `Reasignación de cartera: "${prevOwnerName}" → "${item.toOwnerName}"`,
          timestamp: nowIso,
          user: actorName
        };
        const nextHistorial = [changeEv, ...(prev?.historial || [])].slice(0, 40);

        batch.set(
          doc(db, 'leads', lid),
          sanitize({
            assignedTo: item.toOwnerId,
            createdBy: item.toOwnerId,
            createdByName: item.toOwnerName,
            historial: nextHistorial
          }),
          { merge: true }
        );

        if (prev) {
          updatedLeadsMap.set(lid, {
            ...prev,
            assignedTo: item.toOwnerId,
            createdBy: item.toOwnerId,
            createdByName: item.toOwnerName,
            historial: nextHistorial
          });
        }
      }

      await batch.commit();
      completedOps += slice.length;
      if (onProgress) onProgress(Math.min(completedOps, totalOps), totalOps);
    }

    // 3. Commit synced task owner updates in batches of 350
    for (let i = 0; i < tasksToUpdate.length; i += BATCH_SIZE) {
      const slice = tasksToUpdate.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      for (const t of slice) {
        batch.set(
          doc(db, 'tasks', String(t.id)),
          sanitize({
            assignedTo: t.assignedTo,
            assignedToName: t.assignedToName
          }),
          { merge: true }
        );
      }
      await batch.commit();
      completedOps += slice.length;
      if (onProgress) onProgress(Math.min(completedOps, totalOps), totalOps);
    }

    // 4. Write a concise summary log to audit_logs
    setDoc(
      doc(db, 'audit_logs', `rebalance-${Date.now()}`),
      sanitize({
        id: `rebalance-${Date.now()}`,
        eventType: 'owner_change',
        field: usersToCreate.length > 0 ? 'Delegación Excel + Creación de Usuarios' : 'Distribución de Cartera',
        previousValue: 'Cartera pendiente de delegación',
        newValue: `${assignments.length} clientes reasignados + ${usersToCreate.length} usuarios creados + ${tasksToUpdate.length} tareas sincronizadas`,
        action: `Delegación / distribución ejecutada por ${actorName}: ${assignments.length} clientes actualizados, ${usersToCreate.length} usuarios creados`,
        timestamp: nowIso,
        user: actorName
      })
    ).catch(() => {});

    // 5. Update local React state immediately
    setAllLeads(prev => {
      const next = prev.map(l => updatedLeadsMap.get(String(l.id)) || l);
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });

    if (tasksToUpdate.length > 0) {
      const taskMap = new Map<string, Task>(tasksToUpdate.map(t => [String(t.id), t]));
      setTasks(prev => {
        const next = prev.map(t => taskMap.get(String(t.id)) || t);
        try { localStorage.setItem('nexus_cached_tasks', JSON.stringify(next)); } catch {}
        return next;
      });
    }
  };

  // Fast batch lead verification / contact check-off for advisors
  const verifyLeadsBatch = async (
    leadIds: string[],
    resultado: LeadVerificationStatus,
    actorName: string = 'Asesor',
    nota?: string
  ): Promise<void> => {
    if (!leadIds || leadIds.length === 0) return;
    const nowIso = new Date().toISOString();
    const isChecked = resultado !== 'pendiente';
    const shouldMarkContacted =
      resultado === 'verificado_activo' || resultado === 'contactado_seguimiento';
    const existingById = new Map<string, Lead>(allLeads.map(l => [String(l.id), l]));

    const RESULT_LABELS: Record<LeadVerificationStatus, string> = {
      pendiente: 'Pendiente por revisar',
      verificado_activo: 'Verificado · Cliente activo',
      contactado_seguimiento: 'Contactado · Seguimiento',
      no_contesta: 'No contesta / Datos erróneos',
      no_es_cliente: 'No es cliente / 1 sola compra'
    };

    const updatedMap = new Map<string, Lead>();
    const BATCH_SIZE = 350;

    for (let i = 0; i < leadIds.length; i += BATCH_SIZE) {
      const slice = leadIds.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);

      for (const rawId of slice) {
        const lid = String(rawId);
        const prev = existingById.get(lid);
        if (!prev) continue;

        const nextEstado =
          shouldMarkContacted && prev.estado === 'no_contactado' ? 'contactado' : prev.estado;
        const cleanNote = nota?.trim();
        const nextNotas =
          cleanNote
            ? [
                {
                  id: `note-chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  type: 'text' as const,
                  content: `[Check de Revisión — ${RESULT_LABELS[resultado]}]: ${cleanNote}`,
                  timestamp: nowIso
                },
                ...(prev.notas || [])
              ]
            : prev.notas || [];

        const histEvent = {
          id: `${Date.now()}-chk-${lid.slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
          eventType: 'field_edit' as const,
          field: 'Revisión / Check de Contacto',
          previousValue: prev.verificadoResultado ? RESULT_LABELS[prev.verificadoResultado] : 'Pendiente',
          newValue: RESULT_LABELS[resultado],
          action: `Check de cliente: ${RESULT_LABELS[resultado]}${cleanNote ? ` — "${cleanNote.slice(0, 80)}"` : ''}`,
          timestamp: nowIso,
          user: actorName
        };
        const nextHistorial = [histEvent, ...(prev.historial || [])].slice(0, 40);

        const patch: Partial<Lead> = {
          verificado: isChecked,
          verificadoResultado: resultado,
          verificadoAt: isChecked ? nowIso : '',
          verificadoBy: isChecked ? actorName : '',
          verificadoNota: cleanNote !== undefined ? cleanNote : prev.verificadoNota || '',
          estado: nextEstado,
          lastContacted: isChecked ? nowIso : prev.lastContacted,
          notas: nextNotas,
          historial: nextHistorial
        };

        batch.set(doc(db, 'leads', lid), sanitize(patch), { merge: true });
        updatedMap.set(lid, { ...prev, ...patch });
      }

      await batch.commit();
    }

    setAllLeads(prev => {
      const next = prev.map(l => updatedMap.get(String(l.id)) || l);
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });
  };

  // Restore a soft-deleted lead from Papelera
  const restoreLead = async (rawId: string) => {
    const id = String(rawId);
    const nowIso = new Date().toISOString();
    const actor = getCurrentActorName();
    const existing = allLeads.find(l => String(l.id) === id);
    const restoreEvent = {
      id: `${Date.now()}-rest-${id}`,
      eventType: 'restoration' as const,
      field: 'Estado de Registro',
      previousValue: 'En Papelera',
      newValue: 'Activo en Pipeline',
      action: `Lead restaurado al Pipeline activo desde Papelera por ${actor}`,
      timestamp: nowIso,
      user: actor
    };
    const updatedHistorial = [restoreEvent, ...(existing?.historial || [])];

    deletedIdsRef.current.delete(id);
    const updatedDeleted = Array.from(deletedIdsRef.current);
    setDeletedLeadIds(updatedDeleted);
    try { localStorage.setItem('nexus_deleted_lead_ids', JSON.stringify(updatedDeleted)); } catch {}

    setAllLeads(prev => {
      const next = prev.map(l =>
        String(l.id) === id
          ? { ...l, deleted: false, deletedAt: undefined, deletedBy: undefined, historial: updatedHistorial }
          : l
      );
      const activeOnly = next.filter(l => !l.deleted && !deletedIdsRef.current.has(String(l.id)));
      safeCacheLeads(activeOnly);
      return next;
    });

    await Promise.allSettled([
      setDoc(doc(db, 'leads', id), {
        deleted: false,
        deletedAt: '',
        deletedBy: '',
        historial: sanitize(updatedHistorial)
      }, { merge: true }),
      setDoc(doc(db, 'system', 'deleted_records'), {
        deletedLeadIds: arrayRemove(id)
      }, { merge: true })
    ]);
  };

  const saveTask = async (task: Task) => {
    const normalizedId = task.id ? String(task.id).trim() : 'task-' + Date.now();
    const cleanTask = sanitize(normalizeTaskRecord({ ...task, id: normalizedId }));

    setTasks(prev => {
      const idx = prev.findIndex(t => String(t.id) === normalizedId);
      const next = idx >= 0 ? prev.map(t => String(t.id) === normalizedId ? cleanTask : t) : [cleanTask, ...prev];
      try { localStorage.setItem('nexus_cached_tasks', JSON.stringify(next)); } catch {}
      return next;
    });

    await setDoc(doc(db, 'tasks', normalizedId), cleanTask);
  };

  const toggleTask = async (taskId: string) => {
    const targetId = String(taskId).trim();
    const target = tasks.find(t => String(t.id) === targetId);
    if (!target) return;
    const updated: Task = {
      ...target,
      id: targetId,
      completed: !target.completed,
      completedAt: !target.completed ? new Date().toISOString() : undefined
    };
    await saveTask(updated);
  };

  const deleteTask = async (id: string) => {
    const targetId = String(id).trim();
    const existingTask = tasks.find(t => String(t.id) === targetId);
    setTasks(prev => {
      const next = prev.filter(t => String(t.id) !== targetId);
      try { localStorage.setItem('nexus_cached_tasks', JSON.stringify(next)); } catch {}
      return next;
    });
    await Promise.allSettled([
      existingTask
        ? setDoc(doc(db, 'deleted_tasks_archive', targetId), sanitize({
            ...existingTask,
            deletedAt: new Date().toISOString(),
            deletedBy: getCurrentActorName()
          }))
        : Promise.resolve(),
      deleteDoc(doc(db, 'tasks', targetId))
    ]);
  };

  const saveNotification = async (notification: Notification) => {
    if (!notification.id) notification.id = 'notif-' + Date.now();
    const cleanNotif = sanitize(notification);
    
    setNotifications(prev => {
      const idx = prev.findIndex(n => n.id === cleanNotif.id);
      const next = idx >= 0 ? prev.map(n => n.id === cleanNotif.id ? cleanNotif : n) : [cleanNotif, ...prev];
      try { localStorage.setItem('nexus_cached_notifications', JSON.stringify(next)); } catch {}
      return next;
    });

    await setDoc(doc(db, 'notifications', cleanNotif.id), cleanNotif);
  };

  const clearNotifications = async (notifs: Notification[]) => {
    setNotifications([]);
    try { localStorage.removeItem('nexus_cached_notifications'); } catch {}
    for (const notif of notifs) {
      await deleteDoc(doc(db, 'notifications', notif.id));
    }
  };

  const saveUser = async (user: User) => {
    const cleanUser = sanitize(user);
    setUsers(prev => {
      const idx = prev.findIndex(u => u.id === cleanUser.id);
      const next = idx >= 0 ? prev.map(u => u.id === cleanUser.id ? cleanUser : u) : [...prev, cleanUser];
      try { localStorage.setItem('nexus_cached_users', JSON.stringify(next)); } catch {}
      return next;
    });
    await setDoc(doc(db, 'users', cleanUser.id), cleanUser);
  };

  const deleteUser = async (id: string) => {
    setUsers(prev => {
      const next = prev.filter(u => u.id !== id);
      try { localStorage.setItem('nexus_cached_users', JSON.stringify(next)); } catch {}
      return next;
    });
    await deleteDoc(doc(db, 'users', id));
  };

  const saveTemplate = async (template: MessageTemplate) => {
    if (!template.id) template.id = 'tmpl-' + Date.now();
    const cleanTmpl = sanitize(template);
    setTemplates(prev => {
      const idx = prev.findIndex(t => t.id === cleanTmpl.id);
      const next = idx >= 0 ? prev.map(t => t.id === cleanTmpl.id ? cleanTmpl : t) : [...prev, cleanTmpl];
      try { localStorage.setItem('nexus_cached_templates', JSON.stringify(next)); } catch {}
      return next;
    });
    await setDoc(doc(db, 'templates', cleanTmpl.id), cleanTmpl);
  };

  const deleteTemplate = async (id: string) => {
    setTemplates(prev => {
      const next = prev.filter(t => t.id !== id);
      try { localStorage.setItem('nexus_cached_templates', JSON.stringify(next)); } catch {}
      return next;
    });
    await deleteDoc(doc(db, 'templates', id));
  };

  const saveScheduledMessage = async (msg: ScheduledMessage) => {
    if (!msg.id) msg.id = 'sch-' + Date.now();
    const cleanMsg = sanitize(msg);
    setScheduledMessages(prev => {
      const idx = prev.findIndex(m => m.id === cleanMsg.id);
      const next = idx >= 0 ? prev.map(m => m.id === cleanMsg.id ? cleanMsg : m) : [cleanMsg, ...prev];
      try { localStorage.setItem('nexus_cached_scheduled_messages', JSON.stringify(next)); } catch {}
      return next;
    });
    await setDoc(doc(db, 'scheduled_messages', cleanMsg.id), cleanMsg);
  };

  const deleteScheduledMessage = async (id: string) => {
    setScheduledMessages(prev => {
      const next = prev.filter(m => m.id !== id);
      try { localStorage.setItem('nexus_cached_scheduled_messages', JSON.stringify(next)); } catch {}
      return next;
    });
    await deleteDoc(doc(db, 'scheduled_messages', id));
  };

  const saveAutomationRule = async (rule: AutomationRule) => {
    if (!rule.id) rule.id = 'rule-' + Date.now();
    const cleanRule = sanitize(rule);
    setAutomationRules(prev => {
      const idx = prev.findIndex(r => r.id === cleanRule.id);
      const next = idx >= 0 ? prev.map(r => r.id === cleanRule.id ? cleanRule : r) : [cleanRule, ...prev];
      try { localStorage.setItem('nexus_cached_automations', JSON.stringify(next)); } catch {}
      return next;
    });
    await setDoc(doc(db, 'automations', cleanRule.id), cleanRule);
  };

  const deleteAutomationRule = async (id: string) => {
    setAutomationRules(prev => {
      const next = prev.filter(r => r.id !== id);
      try { localStorage.setItem('nexus_cached_automations', JSON.stringify(next)); } catch {}
      return next;
    });
    await deleteDoc(doc(db, 'automations', id));
  };

  const activeLeads = useMemo(() => {
    const delSet = new Set(deletedLeadIds.map(String));
    return allLeads.filter(l => !l.deleted && !delSet.has(String(l.id)));
  }, [allLeads, deletedLeadIds]);

  const deletedLeads = useMemo(() => {
    const delSet = new Set(deletedLeadIds.map(String));
    return allLeads.filter(l => Boolean(l.deleted) || delSet.has(String(l.id)));
  }, [allLeads, deletedLeadIds]);

  return { 
    users, 
    leads: activeLeads, 
    deletedLeads,
    allLeads,
    backups,
    createBackup,
    hydrateBackup,
    restoreBackup,
    tasks,
    notifications, 
    templates, 
    scheduledMessages,
    automationRules,
    saveLead, 
    importLeadsBatch,
    reassignLeadsBatch,
    verifyLeadsBatch,
    deleteLead, 
    deleteMultipleLeads,
    restoreLead,
    deletedLeadIds,
    saveTask,
    toggleTask,
    deleteTask,
    saveNotification, 
    clearNotifications, 
    saveUser, 
    deleteUser, 
    saveTemplate, 
    deleteTemplate, 
    saveScheduledMessage,
    deleteScheduledMessage,
    saveAutomationRule,
    deleteAutomationRule,
    loading 
  };
}
