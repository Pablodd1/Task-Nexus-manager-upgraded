/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useMemo } from 'react';
import { Lead, LeadStatus, ViewType, User, Task, BackupRecord } from './types';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { Pipeline } from './components/Pipeline';
import { TasksView } from './components/TasksView';
import { LeadModal } from './components/LeadModal';
import { Automations } from './components/Automations';
import { UsersView } from './components/UsersView';
import { TemplatesView } from './components/TemplatesView';
import { SystemDiagnosticsPanel } from './components/SystemDiagnosticsPanel';
import { Login } from './components/Login';
import { VoiceCommandWidget } from './components/VoiceCommandWidget';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import { UnitecExcelImportModal } from './components/UnitecExcelImportModal';
import { EqualDistributionModal } from './components/EqualDistributionModal';
import {
  Menu,
  X,
  Loader2,
  Cloud,
  UserPlus,
  Database,
  RotateCcw,
  Download,
  FileSpreadsheet,
  Shield,
  Trash2,
  CheckCircle2,
  ChevronRight,
  LayoutDashboard,
  KanbanSquare,
  ListTodo,
  Users as UsersIcon,
  Zap,
  Settings,
  Pin,
  Sparkles,
  Scale,
  Bell,
  Mail,
  MessageSquare
} from 'lucide-react';
import {
  dispatchOverdueTaskReminder,
  fetchMessagingProviderStatus,
  findDueUnnotifiedTasks,
  getSavedReminderChannelPreference,
  getTaskCacheKey,
  MessagingProviderStatus,
  saveReminderChannelPreference,
  TaskDeadlineDispatchResult,
  TaskReminderChannelPreference
} from './utils/taskDeadlineNotifier';
import { useFirebaseData } from './useFirebaseData';
import {
  exportBackupToExcel,
  exportBackupToCSV,
  exportBackupToJSON
} from './utils/backupExporter';
import { initialUsers, initialLeads } from './data';
import { auth, testConnection } from './firebase';
import { signOut } from 'firebase/auth';
import {
  cn,
  areSameUserIds,
  deduplicateUsersByCanonicalId,
  doesLeadBelongToAdvisor,
  doesTaskBelongToAdvisor,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId,
  normalizeLeadsCanonicalOwners,
  normalizeTaskRecord,
  resolveCanonicalUserId,
  validateTaskLeadOwnership
} from './utils';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      if (localStorage.getItem('nexus_strict_auth_v1') !== 'true') {
        localStorage.removeItem('nexus_current_user');
        localStorage.setItem('nexus_is_logged_in', 'false');
        return null;
      }
      const isLogged = localStorage.getItem('nexus_is_logged_in') === 'true';
      if (!isLogged) return null;
      const saved = localStorage.getItem('nexus_current_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      return (
        localStorage.getItem('nexus_strict_auth_v1') === 'true' &&
        localStorage.getItem('nexus_is_logged_in') === 'true' &&
        Boolean(localStorage.getItem('nexus_current_user'))
      );
    } catch {
      return false;
    }
  });

  const isCurrentUserAdmin = Boolean(
    currentUser &&
      (currentUser.role === 'admin' ||
        ['u0', 'u1', 'u5', 'u-1793901035519'].includes(currentUser.id) ||
        [
          'jasmelacosta@gmail.com',
          'lidermarketingonline@espaciosimportados.com.co',
          'lidermarketingunitec@gmail.com',
          'juandavid@espaciosimportados.com.co'
        ].includes((currentUser.email || '').toLowerCase()))
  );

  const { 
    users, 
    leads, 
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
    deleteLead: fbDeleteLead, 
    deleteMultipleLeads: fbDeleteMultipleLeads,
    restoreLead,
    deletedLeadIds,
    saveTask,
    toggleTask,
    deleteTask,
    saveNotification, 
    clearNotifications, 
    saveUser, 
    deleteUser: fbDeleteUser, 
    saveTemplate, 
    deleteTemplate, 
    saveScheduledMessage,
    deleteScheduledMessage,
    saveAutomationRule,
    deleteAutomationRule,
    loading 
  } = useFirebaseData({
    isLoggedIn,
    isAdmin: isCurrentUserAdmin,
    advisorId: currentUser?.id || null
  });
  const [currentView, setCurrentView] = useState<ViewType>('dashboard');
  
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);

  // Settings / Backup / Import states
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [exportingBackupKey, setExportingBackupKey] = useState<string | null>(null);
  const [backupPendingRestore, setBackupPendingRestore] = useState<BackupRecord | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<{ stage: string; completed: number; total: number } | null>(null);
  const [backupDateFilter, setBackupDateFilter] = useState('');
  const [isUnitecImportOpen, setIsUnitecImportOpen] = useState(false);
  const [isEqualDistOpen, setIsEqualDistOpen] = useState(false);
  const [messagingProviders, setMessagingProviders] = useState<MessagingProviderStatus>({
    twilioSms: false,
    twilioSendGrid: false,
    resendEmail: false
  });
  const [reminderChannelPref, setReminderChannelPref] = useState<TaskReminderChannelPreference>(() =>
    getSavedReminderChannelPreference()
  );
  const [isCheckingOverdueTasks, setIsCheckingOverdueTasks] = useState(false);
  const [lastOverdueCheckResults, setLastOverdueCheckResults] = useState<TaskDeadlineDispatchResult[]>([]);
  const [lastOverdueCheckNotice, setLastOverdueCheckNotice] = useState<string | null>(null);

  const loggedMismatchKeysRef = useRef<Set<string>>(new Set());
  const reconciledTaskKeysRef = useRef<Set<string>>(new Set());
  const dispatchedOverdueKeysRef = useRef<Set<string>>(new Set());
  const overdueSweepInFlightRef = useRef<boolean>(false);
  const hasSyncedInitialUsersRef = useRef<boolean>(false);
  const [isSyncingInitialUsers, setIsSyncingInitialUsers] = useState<boolean>(false);
  const [seedError, setSeedError] = useState<string | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const canonicalUsers = useMemo(() => deduplicateUsersByCanonicalId(users), [users]);

  const openHoverSidebar = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    if (!sidebarPinned) {
      setSidebarHovered(true);
    }
  };

  const scheduleCloseHoverSidebar = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setSidebarHovered(false);
      hoverCloseTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    testConnection();
    return () => {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  // Validation Step: Detect, log, and repair any task whose assignedTo ID does not match the assignedTo ID of its linked lead record
  useEffect(() => {
    if (loading || allLeads.length === 0 || tasks.length === 0 || users.length === 0) return;

    const mismatches = validateTaskLeadOwnership(tasks, allLeads, users);
    if (mismatches.length === 0) return;

    const freshToLog = mismatches.filter(m => {
      const logKey = `${m.taskId}:${m.taskAssignedTo}->${m.expectedOwnerId}:${m.reason}`;
      if (loggedMismatchKeysRef.current.has(logKey)) return false;
      loggedMismatchKeysRef.current.add(logKey);
      return true;
    });

    if (freshToLog.length > 0) {
      console.warn(
        `[CRM Ownership Validation] Detected ${freshToLog.length} task(s) where task.assignedTo does not match linked lead.assignedTo:`,
        freshToLog
      );
      for (const m of freshToLog) {
        console.warn(
          `[CRM Ownership Validation] Task "${m.taskTitle}" (id=${m.taskId}) has assignedTo="${m.taskAssignedTo}" (${m.taskAssignedToName || 'sin nombre'}), ` +
            `which does not match linked lead "${m.leadName}" (id=${m.leadId}) assignedTo="${m.leadAssignedTo}" -> expected owner="${m.expectedOwnerId}" (${m.expectedOwnerName || 'sin nombre'}) [reason=${m.reason}].`
        );
      }
    }

    const reconcileMismatchedTasks = async () => {
      for (const m of mismatches) {
        if (m.reason === 'missing_or_deleted_lead' || !m.expectedOwnerId) continue;
        const originalTask = tasks.find(t => String(t.id) === m.taskId);
        if (!originalTask) continue;

        const dedupeKey = `${m.taskId}:${m.expectedOwnerId}:${m.expectedOwnerName}`;
        if (reconciledTaskKeysRef.current.has(dedupeKey)) continue;
        reconciledTaskKeysRef.current.add(dedupeKey);

        try {
          await saveTask({
            ...originalTask,
            assignedTo: m.expectedOwnerId,
            assignedToName: m.expectedOwnerName || originalTask.assignedToName
          });
        } catch (err) {
          console.warn('[CRM Ownership Validation] Task owner reconciliation error:', err);
        }
      }
    };

    void reconcileMismatchedTasks();
  }, [loading, allLeads, tasks, users, saveTask]);

  // Ensure standard users and Admin privileges exist in Firestore (runs once cleanly after initial load)
  useEffect(() => {
    if (loading || hasSyncedInitialUsersRef.current) return;
    hasSyncedInitialUsersRef.current = true;

    const syncUsersAsync = async () => {
      if (users.length === 0) {
        setIsSyncingInitialUsers(true);
      }
      setSeedError(null);
      try {
        for (const iu of initialUsers) {
          const existing = users.find(
            u => u.id === iu.id || (u.email || '').toLowerCase() === (iu.email || '').toLowerCase()
          );
          if (!existing) {
            await saveUser(iu);
          } else if (
            (!existing.username && iu.username) ||
            (!existing.phone && iu.phone) ||
            (!existing.password && iu.password)
          ) {
            await saveUser({
              ...existing,
              username: existing.username || iu.username,
              phone: existing.phone || iu.phone,
              password: existing.password || iu.password
            });
          }
        }

        const jasmel = users.find(u => u.id === 'u0' || (u.email || '').toLowerCase() === 'jasmelacosta@gmail.com');
        if (!jasmel) {
          await saveUser({
            id: 'u0',
            username: 'jacosta',
            name: 'Jasmel Acosta',
            email: 'jasmelacosta@gmail.com',
            password: 'admin123',
            role: 'admin',
            country: 'Global',
            avatarUrl: 'https://i.pravatar.cc/150?u=jasmel'
          });
        } else if (jasmel.role !== 'admin') {
          await saveUser({ ...jasmel, role: 'admin', password: jasmel.password || 'admin123' });
        }

        const nancyMaster = users.find(
          u => u.id === 'u1' || (u.email || '').toLowerCase() === 'lidermarketingonline@espaciosimportados.com.co'
        );
        if (!nancyMaster) {
          await saveUser({
            id: 'u1',
            username: 'nmesa',
            name: 'NANCY MESA BLANDON',
            email: 'Lidermarketingonline@espaciosimportados.com.co',
            phone: '3202174861',
            password: '3202174861',
            role: 'admin',
            country: 'Colombia',
            avatarUrl: 'https://i.pravatar.cc/150?u=nancymesa'
          });
        } else if (
          nancyMaster.role !== 'admin' ||
          (nancyMaster.email || '').toLowerCase() !== 'lidermarketingonline@espaciosimportados.com.co' ||
          nancyMaster.name !== 'NANCY MESA BLANDON'
        ) {
          await saveUser({
            ...nancyMaster,
            name: 'NANCY MESA BLANDON',
            email: 'Lidermarketingonline@espaciosimportados.com.co',
            phone: nancyMaster.phone || '3202174861',
            password: nancyMaster.password || '3202174861',
            role: 'admin',
            country: nancyMaster.country === 'Global' ? 'Colombia' : (nancyMaster.country || 'Colombia'),
            avatarUrl: nancyMaster.avatarUrl || 'https://i.pravatar.cc/150?u=nancymesa'
          });
        }

        const juanDavid = users.find(
          u =>
            u.id === 'u5' ||
            (u.email || '').toLowerCase() === 'juandavid@espaciosimportados.com.co' ||
            (u.name || '').toLowerCase().includes('juan david')
        );
        if (!juanDavid) {
          await saveUser({
            id: 'u5',
            username: 'juandavid',
            name: 'Juan David',
            email: 'juandavid@espaciosimportados.com.co',
            password: 'admin123',
            role: 'admin',
            country: 'Colombia',
            avatarUrl: 'https://i.pravatar.cc/150?u=juandavid'
          });
        } else if (juanDavid.role !== 'admin') {
          await saveUser({
            ...juanDavid,
            role: 'admin',
            password: juanDavid.password || 'admin123'
          });
        }

        const alexander = users.find(
          u =>
            u.id === 'u6' ||
            (u.email || '').toLowerCase() === 'alexander@espaciosimportados.com.co' ||
            (u.name || '').toLowerCase() === 'alexander' ||
            (u.name || '').toLowerCase() === 'alexandrer'
        );
        if (!alexander) {
          await saveUser({
            id: 'u6',
            username: 'alexander',
            name: 'Alexander',
            email: 'alexander@espaciosimportados.com.co',
            password: 'ventas123',
            role: 'sales',
            country: 'Colombia',
            avatarUrl: 'https://i.pravatar.cc/150?u=alexander'
          });
        } else if (alexander.role !== 'sales') {
          await saveUser({
            ...alexander,
            role: 'sales',
            password: alexander.password || 'ventas123'
          });
        }
      } catch (err) {
        console.error('Error sincronizando usuarios iniciales en Firestore:', err);
        setSeedError(
          err instanceof Error
            ? err.message
            : 'No se pudo conectar con la base de datos de usuarios.'
        );
      } finally {
        setIsSyncingInitialUsers(false);
      }
    };
    void syncUsersAsync();
  }, [loading]);

  // Keep currentUser in sync with latest canonical user data (Mandatory Login: never auto-login if not logged in)
  useEffect(() => {
    if (canonicalUsers.length > 0 && currentUser && isLoggedIn) {
      const updated =
        findUserByCanonicalId(currentUser.id, canonicalUsers) ||
        canonicalUsers.find(
          u =>
            u.id === currentUser.id ||
            (Boolean(currentUser.email) && (u.email || '').toLowerCase() === (currentUser.email || '').toLowerCase())
        );
      if (
        updated &&
        (updated.id !== currentUser.id ||
          updated.role !== currentUser.role ||
          updated.name !== currentUser.name ||
          updated.email !== currentUser.email ||
          updated.username !== currentUser.username ||
          updated.phone !== currentUser.phone ||
          updated.password !== currentUser.password ||
          updated.avatarUrl !== currentUser.avatarUrl)
      ) {
        setCurrentUser(updated);
        try {
          localStorage.setItem('nexus_current_user', JSON.stringify(updated));
        } catch {}
      }
    }
  }, [canonicalUsers, currentUser, isLoggedIn]);

  // Load backend Email (Resend/SendGrid) & SMS (Twilio) provider status once logged in
  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;
    fetchMessagingProviderStatus().then(status => {
      if (active) setMessagingProviders(status);
    });
    return () => {
      active = false;
    };
  }, [isLoggedIn]);

  // Automated Overdue Task Deadline Notification Service (Email via Resend/SendGrid or SMS via Twilio)
  const runOverdueTaskDeadlineCheck = async (manualTrigger: boolean = false) => {
    if (overdueSweepInFlightRef.current || loading || !isLoggedIn || !currentUser) return;
    overdueSweepInFlightRef.current = true;
    if (manualTrigger) {
      setIsCheckingOverdueTasks(true);
      setLastOverdueCheckNotice(null);
    }

    try {
      const providers = manualTrigger
        ? await fetchMessagingProviderStatus()
        : messagingProviders;
      if (manualTrigger) setMessagingProviders(providers);

      const currentIsAdmin =
        currentUser.role === 'admin' ||
        ['u0', 'u1', 'u5', 'u-1793901035519'].includes(currentUser.id) ||
        [
          'jasmelacosta@gmail.com',
          'lidermarketingonline@espaciosimportados.com.co',
          'lidermarketingunitec@gmail.com',
          'juandavid@espaciosimportados.com.co'
        ].includes((currentUser.email || '').toLowerCase());

      const normalizedLeadsSnap = normalizeLeadsCanonicalOwners(leads, canonicalUsers);
      const deletedSet = new Set(deletedLeadIds.map(String));
      const activeLeadIds = new Set(normalizedLeadsSnap.map(l => String(l.id).trim()));

      const scopedTasksForCheck = (Array.isArray(tasks) ? tasks : [])
        .filter(Boolean)
        .map(raw => normalizeTaskRecord(raw))
        .filter(t => {
          const lid = t.leadId ? String(t.leadId).trim() : '';
          if (lid && (deletedSet.has(lid) || !activeLeadIds.has(lid))) return false;
          if (currentIsAdmin) return true;
          return doesTaskBelongToAdvisor(t, currentUser.id, normalizedLeadsSnap, canonicalUsers);
        });

      const dueTasks = findDueUnnotifiedTasks({
        tasks: scopedTasksForCheck,
        now: new Date(),
        inMemoryDispatched: dispatchedOverdueKeysRef.current,
        maxBatch: manualTrigger ? 10 : 5,
        maxLookbackDays: 45
      });

      if (dueTasks.length === 0) {
        if (manualTrigger) {
          setLastOverdueCheckNotice('No se encontraron tareas vencidas pendientes de notificar.');
        }
        return;
      }

      const results: TaskDeadlineDispatchResult[] = [];
      for (const task of dueTasks) {
        const cacheKey = getTaskCacheKey(task);
        dispatchedOverdueKeysRef.current.add(cacheKey);
        const res = await dispatchOverdueTaskReminder({
          task,
          users: canonicalUsers,
          leads: normalizedLeadsSnap,
          providers,
          channelPreference: reminderChannelPref,
          saveNotification,
          saveTask
        });
        results.push(res);
      }

      setLastOverdueCheckResults(prev => [...results, ...prev].slice(0, 20));
      if (manualTrigger) {
        const emailCount = results.filter(r => r.emailSent).length;
        const smsCount = results.filter(r => r.smsSent).length;
        setLastOverdueCheckNotice(
          `Se procesaron ${results.length} tarea(s) vencida(s): ${emailCount} email(s) y ${smsCount} SMS enviados.`
        );
      }
    } catch (err) {
      console.warn('[TaskDeadlineNotifier] Sweep error:', err);
      if (manualTrigger) {
        setLastOverdueCheckNotice('No se pudo completar la verificación automática de tareas.');
      }
    } finally {
      overdueSweepInFlightRef.current = false;
      if (manualTrigger) setIsCheckingOverdueTasks(false);
    }
  };

  const overdueCheckFnRef = useRef(runOverdueTaskDeadlineCheck);
  overdueCheckFnRef.current = runOverdueTaskDeadlineCheck;

  useEffect(() => {
    if (loading || !isLoggedIn || !currentUser || tasks.length === 0 || canonicalUsers.length === 0) {
      return;
    }

    // Initial check 4 seconds after workspace settles, then every 60 seconds
    const initialTimer = window.setTimeout(() => {
      void overdueCheckFnRef.current(false);
    }, 4000);
    const intervalId = window.setInterval(() => {
      void overdueCheckFnRef.current(false);
    }, 60000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [loading, isLoggedIn, currentUser?.id, tasks.length, canonicalUsers.length]);

  const handleLogin = (user: User) => {
    try {
      localStorage.removeItem('nexus_logged_out');
      localStorage.setItem('nexus_strict_auth_v1', 'true');
      localStorage.setItem('nexus_current_user', JSON.stringify(user));
      localStorage.setItem('nexus_is_logged_in', 'true');
    } catch {}
    setCurrentUser(user);
    setIsLoggedIn(true);
    const adminOnlyViews: ViewType[] = ['automations', 'settings'];
    if (user.role !== 'admin' && adminOnlyViews.includes(currentView)) {
      setCurrentView('dashboard');
    }
  };

  const handleLogout = async () => {
    try {
      localStorage.setItem('nexus_logged_out', 'true');
      localStorage.setItem('nexus_is_logged_in', 'false');
      localStorage.removeItem('nexus_current_user');
    } catch {}
    setSidebarOpen(false);
    setIsModalOpen(false);
    setSelectedLead(null);
    setIsLoggedIn(false);
    setCurrentUser(null);
    try {
      await signOut(auth);
    } catch {}
  };

  const handleOpenLead = (lead: Lead | null) => {
    setSelectedLead(lead);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setSelectedLead(null);
    setIsModalOpen(false);
  };

  const syncLeadTasksToAdvisor = async (leadDoc: Lead, prevLead?: Lead) => {
    const nextOwnerId = getEffectiveLeadOwnerId(leadDoc, users);
    if (!nextOwnerId) return;
    const prevOwnerId = prevLead ? getEffectiveLeadOwnerId(prevLead, users) : '';
    const ownerChanged = Boolean(prevOwnerId && !areSameUserIds(prevOwnerId, nextOwnerId, users));
    const nextOwnerUser = findUserByCanonicalId(nextOwnerId, users);

    const linkedTasksToSync = tasks.filter(
      t => String(t.leadId).trim() === String(leadDoc.id).trim() && (!t.completed || ownerChanged)
    );

    for (const t of linkedTasksToSync) {
      if (
        !areSameUserIds(t.assignedTo, nextOwnerId, users) ||
        t.assignedTo !== nextOwnerId ||
        (nextOwnerUser?.name && t.assignedToName !== nextOwnerUser.name)
      ) {
        try {
          await saveTask({
            ...t,
            assignedTo: nextOwnerId,
            assignedToName: nextOwnerUser?.name || t.assignedToName
          });
        } catch (err) {
          console.warn('Could not transfer task to lead advisor:', err);
        }
      }
    }
  };

  const handleUpdateLeadAndSyncTasks = async (updatedLead: Lead) => {
    const prevLead = leads.find(l => String(l.id) === String(updatedLead.id));
    await saveLead(updatedLead);
    if (prevLead) {
      await syncLeadTasksToAdvisor(updatedLead, prevLead);
    }
  };

  const handleSaveLead = async (savedLead: Lead, initialTask?: Partial<Task>) => {
    try {
      const exists = leads.find(l => String(l.id) === String(savedLead.id));
      if (savedLead.assignedTo === undefined) {
        savedLead.assignedTo = exists?.assignedTo ?? currentUser?.id;
      } else if (!exists && !isCurrentUserAdmin && !savedLead.assignedTo) {
        savedLead.assignedTo = currentUser?.id;
      }

      if (savedLead.assignedTo) {
        savedLead.assignedTo = resolveCanonicalUserId(savedLead.assignedTo, users) || savedLead.assignedTo;
      }

      if (!exists) {
        savedLead.createdBy = savedLead.createdBy !== undefined ? savedLead.createdBy : currentUser?.id;
        savedLead.createdByName = savedLead.createdByName || currentUser?.name;
      } else {
        savedLead.createdBy =
          savedLead.createdBy !== undefined
            ? savedLead.createdBy
            : exists.createdBy !== undefined
            ? exists.createdBy
            : currentUser?.id;
        savedLead.createdByName = savedLead.createdByName || exists.createdByName || currentUser?.name;
      }

      // 1. Save Lead immediately so UI and Firestore update first
      await saveLead(savedLead);

      // 1b. Ensure any linked tasks stay strictly assigned to the lead's assigned advisor
      if (exists) {
        await syncLeadTasksToAdvisor(savedLead, exists);
      }

      // 2. Non-blocking initial task creation if requested (always assigned to the lead's advisor)
      if (initialTask && initialTask.title) {
        try {
          const taskOwnerId =
            getEffectiveLeadOwnerId(savedLead, users) ||
            resolveCanonicalUserId(initialTask.assignedTo, users) ||
            currentUser?.id ||
            '';
          const assignedSeller = findUserByCanonicalId(taskOwnerId, users);
          await saveTask({
            id: 'task-' + Date.now(),
            leadId: savedLead.id,
            leadNombre: `${savedLead.nombre} ${savedLead.apellido || ''}`.trim(),
            leadEmpresa: savedLead.empresa || undefined,
            title: initialTask.title,
            dueDate: initialTask.dueDate || new Date().toISOString().split('T')[0],
            dueTime: initialTask.dueTime,
            priority: initialTask.priority || 'medium',
            completed: false,
            assignedTo: taskOwnerId,
            assignedToName: assignedSeller?.name || currentUser?.name,
            createdAt: new Date().toISOString()
          });
        } catch (taskErr) {
          console.warn("Could not save initial task:", taskErr);
        }
      }

      // 3. Non-blocking notification
      if (exists) {
        if (exists.estado !== savedLead.estado) {
          saveNotification({
            id: 'notif-' + Date.now(),
            leadId: savedLead.id,
            title: 'Estado Actualizado',
            message: `Lead "${savedLead.nombre} ${savedLead.apellido || ''}" cambió a ${savedLead.estado.replace('_', ' ')}`,
            timestamp: new Date().toISOString(),
            read: false,
            userId: savedLead.assignedTo || ''
          }).catch(() => {});
        }
      } else {
        saveNotification({
          id: 'notif-' + Date.now(),
          leadId: savedLead.id,
          title: 'Nuevo Lead Creado',
          message: `Se registró a "${savedLead.nombre} ${savedLead.apellido || ''}" de ${savedLead.empresa || 'Particular'}`,
          timestamp: new Date().toISOString(),
          read: false,
          userId: savedLead.assignedTo || ''
        }).catch(() => {});
      }

      handleCloseModal();
    } catch (error) {
      console.error("Error al guardar lead:", error);
      throw error;
    }
  };

  // Borrado Lógico (Soft Delete)
  const handleDeleteLead = async (id: string) => {
    try {
      const deletePromise = fbDeleteLead(id, currentUser?.name || 'Usuario');
      handleCloseModal();
      await deletePromise;
    } catch (err) {
      console.error("Error al eliminar lead:", err);
    }
  };

  const handleDeleteMultipleLeads = async (ids: string[]) => {
    try {
      await fbDeleteMultipleLeads(ids, currentUser?.name || 'Usuario');
    } catch (err) {
      console.error("Error al eliminar múltiples leads:", err);
    }
  };

  const handleUpdateStatus = async (leadId: string, newStatus: LeadStatus) => {
    const l = leads.find(lead => String(lead.id) === String(leadId));
    if (l && l.estado !== newStatus) {
      const prevHistorial = Array.isArray(l.historial) ? l.historial : [];
      await saveLead({
        ...l,
        estado: newStatus,
        lastContacted: new Date().toISOString(),
        historial: [
          {
            id: Date.now().toString(),
            eventType: 'status_transition',
            field: 'Estado del Embudo',
            previousValue: l.estado,
            newValue: newStatus,
            action: `Estado cambiado a ${newStatus.replace('_', ' ')}`,
            timestamp: new Date().toISOString(),
            user: currentUser?.name || 'Sistema'
          },
          ...prevHistorial
        ]
      });

      saveNotification({
        id: 'notif-' + Date.now(),
        leadId: l.id,
        title: 'Estado Actualizado',
        message: `El lead "${l.nombre} ${l.apellido || ''}" pasó a ${newStatus.replace('_', ' ')}`,
        timestamp: new Date().toISOString(),
        read: false,
        userId: l.assignedTo || ''
      }).catch(() => {});
    }
  };

  const handleAddUser = async (user: User) => {
    if (!user.id) user.id = 'u-' + Date.now();
    await saveUser(user);
  };
  const handleUpdateUser = async (user: User) => {
    await saveUser(user);
    if (currentUser && user.id === currentUser.id) {
      setCurrentUser(user);
      try {
        localStorage.setItem('nexus_current_user', JSON.stringify(user));
      } catch {}
    }
  };
  
  const handleDeleteUser = async (id: string) => {
    await fbDeleteUser(id);
  };

  const handleMarkAllNotificationsRead = async () => {
    const unread = notifications.filter(n => !n.read);
    for (const n of unread) {
      await saveNotification({ ...n, read: true });
    }
  };

  const handleExportBackup = async (format: 'xlsx' | 'csv' | 'json', backupData?: BackupRecord) => {
    const key = `${backupData ? backupData.id : 'live'}-${format}`;
    setExportingBackupKey(key);
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const payload: BackupRecord = backupData
        ? await hydrateBackup(backupData)
        : {
            id: `live-${todayStr}`,
            date: todayStr,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            createdBy: currentUser?.name || 'Administrador',
            type: 'manual',
            leadsCount: allLeads.length,
            usersCount: users.length,
            tasksCount: tasks.length,
            leads: allLeads,
            users,
            tasks,
            templates,
            automations: automationRules,
            scheduledMessages
          };

      if (format === 'xlsx') {
        exportBackupToExcel(payload);
        setBackupNotice(`Respaldo Excel (.xlsx) descargado con ${payload.leads.length.toLocaleString('es-CO')} clientes, ${payload.users.length} usuarios y ${payload.tasks.length} tareas.`);
      } else if (format === 'csv') {
        exportBackupToCSV(payload);
        setBackupNotice(`Respaldo CSV descargado con ${payload.leads.length.toLocaleString('es-CO')} clientes e historial comercial.`);
      } else {
        exportBackupToJSON(payload);
        setBackupNotice(`Respaldo JSON completo descargado (${payload.leads.length.toLocaleString('es-CO')} clientes, contraseñas protegidas).`);
      }
    } catch (err) {
      console.error('Error al exportar respaldo:', err);
      setBackupNotice('No se pudo generar el archivo de respaldo. Intenta de nuevo.');
    } finally {
      setExportingBackupKey(null);
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!backupPendingRestore || !currentUser) return;
    const target = backupPendingRestore;
    setBackupPendingRestore(null);
    setRestoreProgress({ stage: 'Iniciando restauración segura...', completed: 0, total: 1 });
    try {
      const summary = await restoreBackup(target, currentUser.name, (stage, completed, total) => {
        setRestoreProgress({ stage, completed, total });
      });
      setBackupNotice(
        `Respaldo del ${target.date} restaurado exitosamente (${summary.leadsRestored.toLocaleString('es-CO')} clientes, ${summary.usersRestored} usuarios y ${summary.tasksRestored} tareas). Se creó una copia automática previa por seguridad.`
      );
    } catch (err) {
      console.error('Error al restaurar respaldo:', err);
      setBackupNotice('Ocurrió un error durante la restauración del respaldo.');
    } finally {
      setRestoreProgress(null);
    }
  };

  const seedData = async () => {
    setIsSyncingInitialUsers(true);
    setSeedError(null);
    try {
      for (const u of initialUsers) await saveUser(u);
      for (const l of initialLeads) {
        if (!deletedLeadIds.includes(String(l.id))) {
          await saveLead(l);
        }
      }
    } catch (err) {
      console.error('Error al cargar datos iniciales:', err);
      setSeedError(err instanceof Error ? err.message : 'No se pudieron guardar los datos iniciales.');
    } finally {
      setIsSyncingInitialUsers(false);
    }
  };

  if (loading || (users.length === 0 && isSyncingInitialUsers)) {
    return <div className="flex h-screen w-full items-center justify-center bg-slate-50"><Loader2 className="animate-spin text-blue-600" size={48} /></div>;
  }

  const normalizedLeads = normalizeLeadsCanonicalOwners(leads, canonicalUsers);

  // Synchronously filter out tasks tied to soft-deleted/missing leads AND enforce that every
  // lead-linked task's assignedTo strictly matches its linked lead's assigned advisor in memory.
  const activeLeadById = new Map<string, Lead>(normalizedLeads.map(l => [String(l.id).trim(), l]));
  const activeTasks: Task[] = (Array.isArray(tasks) ? tasks : [])
    .filter(Boolean)
    .map(rawTask => normalizeTaskRecord(rawTask))
    .filter(t => {
      const rawLeadId = t.leadId !== undefined && t.leadId !== null ? String(t.leadId).trim() : '';
      if (!rawLeadId) return true;
      if (deletedLeadIds.includes(rawLeadId)) return false;
      return activeLeadById.has(rawLeadId);
    })
    .map(t => {
      const rawLeadId = t.leadId !== undefined && t.leadId !== null ? String(t.leadId).trim() : '';
      if (!rawLeadId) {
        const canonStandalone = resolveCanonicalUserId(t.assignedTo, canonicalUsers);
        const standaloneUser = findUserByCanonicalId(canonStandalone, canonicalUsers);
        if (canonStandalone && (t.assignedTo !== canonStandalone || (standaloneUser?.name && t.assignedToName !== standaloneUser.name))) {
          return {
            ...t,
            assignedTo: canonStandalone,
            assignedToName: standaloneUser?.name || t.assignedToName
          };
        }
        return t;
      }

      const linkedLead = activeLeadById.get(rawLeadId);
      if (!linkedLead) return t;
      const expectedOwnerId = getEffectiveLeadOwnerId(linkedLead, canonicalUsers);
      if (!expectedOwnerId) return t;
      const expectedUser = findUserByCanonicalId(expectedOwnerId, canonicalUsers);
      const expectedName = expectedUser?.name || t.assignedToName;
      if (t.assignedTo !== expectedOwnerId || t.assignedToName !== expectedName) {
        return {
          ...t,
          assignedTo: expectedOwnerId,
          assignedToName: expectedName
        };
      }
      return t;
    });

  const visibleLeads = isCurrentUserAdmin
    ? normalizedLeads
    : normalizedLeads.filter(l => doesLeadBelongToAdvisor(l, currentUser?.id, canonicalUsers));

  const visibleTasks = isCurrentUserAdmin
    ? activeTasks
    : activeTasks.filter(t => doesTaskBelongToAdvisor(t, currentUser?.id, normalizedLeads, canonicalUsers));

  const pendingTasksCount = visibleTasks.filter(t => !t.completed).length;

  const unreadCount = notifications.filter(
    n => !n.read && (isCurrentUserAdmin || !n.userId || areSameUserIds(n.userId, currentUser?.id, users))
  ).length;

  if (users.length === 0) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 flex-col gap-4 px-4 text-center">
        <h2 className="text-xl font-bold text-slate-800">Base de datos inicializando</h2>
        {seedError && (
          <p className="max-w-md text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {seedError}
          </p>
        )}
        <button
          type="button"
          onClick={() => void seedData()}
          className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
        >
          Cargar Datos Iniciales
        </button>
      </div>
    );
  }

  // 1. Mandatory Login or Account Creation
  if (!isLoggedIn || !currentUser) {
    return <Login users={canonicalUsers} onLogin={handleLogin} onRegister={handleAddUser} />;
  }

  const isDrawerVisible = sidebarOpen || (!sidebarPinned && sidebarHovered);

  const quickNavItems: { id: ViewType; label: string; shortLabel: string; icon: typeof LayoutDashboard; show: boolean; badge?: number }[] = [
    { id: 'dashboard', label: isCurrentUserAdmin ? 'Dashboard' : 'Mi Rendimiento', shortLabel: 'Dashboard', icon: LayoutDashboard, show: true },
    { id: 'pipeline', label: 'Pipeline', shortLabel: 'Pipeline', icon: KanbanSquare, show: true },
    { id: 'tasks', label: 'Tareas y Seguimiento', shortLabel: 'Tareas', icon: ListTodo, show: true, badge: pendingTasksCount },
    { id: 'users', label: isCurrentUserAdmin ? 'Usuarios' : 'Mi Perfil', shortLabel: 'Usuarios', icon: UsersIcon, show: true },
    { id: 'templates', label: 'Mensajes', shortLabel: 'Mensajes', icon: Zap, show: true },
    { id: 'automations', label: 'Automatizaciones', shortLabel: 'Auto', icon: Zap, show: isCurrentUserAdmin },
    { id: 'settings', label: 'Configuración', shortLabel: 'Config', icon: Settings, show: isCurrentUserAdmin },
  ];

  return (
    <div className="flex h-screen w-full bg-slate-50 font-sans text-slate-900 overflow-hidden relative">
      {/* Desktop Left-Edge Auto-Hide Sensor & Compact Handle (Visible when not pinned and hidden) */}
      {!sidebarPinned && !isDrawerVisible && (
        <>
          <div
            onMouseEnter={openHoverSidebar}
            className="hidden md:block fixed top-14 bottom-0 left-0 w-2.5 z-30 cursor-e-resize"
            title="Pasa el cursor para desplegar el menú lateral"
          />
          <button
            type="button"
            onMouseEnter={openHoverSidebar}
            onClick={() => setSidebarOpen(true)}
            className="hidden md:flex fixed left-0 top-24 z-30 w-5 h-14 bg-slate-900/95 hover:bg-blue-600 text-white rounded-r-xl shadow-md border border-l-0 border-slate-700 items-center justify-center cursor-pointer transition-colors"
            title="Abrir menú lateral"
          >
            <ChevronRight size={15} />
          </button>
        </>
      )}

      {/* Docked Left Sidebar on Desktop when Pinned */}
      {sidebarPinned ? (
        <div className="hidden md:block relative z-30 shrink-0">
          <Sidebar
            currentView={currentView}
            onChangeView={(view) => {
              setCurrentView(view);
            }}
            currentUser={currentUser}
            onUpdateUser={handleUpdateUser}
            onLogout={handleLogout}
            notificationsCount={unreadCount}
            onClearNotifications={handleMarkAllNotificationsRead}
            pendingTasksCount={pendingTasksCount}
            onQuickNewLead={() => handleOpenLead(null)}
            onOpenExcelImport={() => setIsUnitecImportOpen(true)}
            isPinned={true}
            onTogglePin={() => {
              setSidebarPinned(false);
              setSidebarHovered(false);
              setSidebarOpen(false);
            }}
          />
        </div>
      ) : null}

      {/* Overlay Drawer for Mobile AND Desktop Auto-Hide Mode */}
      <div
        className={`fixed inset-0 z-40 transition-opacity duration-200 ${
          isDrawerVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        } ${sidebarOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
      >
        {/* Click-outside backdrop whenever opened via button click (Mobile & Desktop) */}
        <div
          className={`absolute inset-0 bg-slate-950/45 backdrop-blur-[1px] transition-opacity ${
            sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
          onClick={() => {
            setSidebarOpen(false);
            setSidebarHovered(false);
          }}
        />

        <div
          onMouseEnter={openHoverSidebar}
          onMouseLeave={() => {
            if (!sidebarPinned && !sidebarOpen) {
              scheduleCloseHoverSidebar();
            }
          }}
          className={`absolute top-0 bottom-0 left-0 w-64 transform transition-transform duration-200 ease-out pointer-events-auto ${
            isDrawerVisible ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setSidebarHovered(false);
            }}
            className="absolute top-4 right-3 md:hidden text-slate-400 hover:text-white cursor-pointer z-10 p-1 rounded-lg hover:bg-slate-800"
            title="Cerrar menú"
          >
            <X size={20} />
          </button>

          <Sidebar
            currentView={currentView}
            onChangeView={(view) => {
              setCurrentView(view);
              setSidebarOpen(false);
              setSidebarHovered(false);
            }}
            currentUser={currentUser}
            onUpdateUser={handleUpdateUser}
            onLogout={handleLogout}
            notificationsCount={unreadCount}
            onClearNotifications={handleMarkAllNotificationsRead}
            pendingTasksCount={pendingTasksCount}
            onQuickNewLead={() => {
              handleOpenLead(null);
              setSidebarOpen(false);
              setSidebarHovered(false);
            }}
            onOpenExcelImport={() => {
              setIsUnitecImportOpen(true);
              setSidebarOpen(false);
              setSidebarHovered(false);
            }}
            isPinned={sidebarPinned}
            onTogglePin={() => {
              setSidebarPinned(prev => !prev);
              setSidebarOpen(false);
              setSidebarHovered(false);
            }}
            onHide={() => {
              setSidebarOpen(false);
              setSidebarHovered(false);
            }}
          />
        </div>
      </div>

      {/* Right Column: Persistent Top Navigation Bar (when Sidebar is Auto-Hidden or on Mobile) + Main Scrollable Viewport */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header
          className={cn(
            "h-14 bg-slate-900 border-b border-slate-800 flex items-center justify-between px-3 md:px-5 gap-2 shrink-0 z-30",
            sidebarPinned && "md:hidden"
          )}
        >
          {/* Left: Menu Trigger + Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              id="btn-toggle-menu"
              type="button"
              onClick={() => setSidebarOpen(prev => !prev)}
              onMouseEnter={() => {
                if (window.innerWidth >= 768 && !sidebarPinned) openHoverSidebar();
              }}
              className="bg-slate-800 hover:bg-blue-600 text-white px-2.5 py-1.5 rounded-lg border border-slate-700 flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
              title="Abrir menú principal"
            >
              <Menu size={17} />
              <span>Menú</span>
            </button>

            <div className="flex items-center gap-1.5">
              <span className="text-white font-bold text-sm sm:text-base tracking-tight">Saleinnovation</span>
              <div
                className="hidden sm:flex items-center gap-1 bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded text-[10px] font-medium border border-emerald-500/20"
                title="Sincronizado en tiempo real"
              >
                <Cloud size={11} />
              </div>
            </div>
          </div>

          {/* Center: Direct 1-Click Module Navigation (Always accessible even when left sidebar is hidden) */}
          <nav
            aria-label="Navegación rápida"
            className="hidden sm:flex items-center gap-1 overflow-x-auto custom-scrollbar py-1"
          >
            {quickNavItems
              .filter(item => item.show)
              .map(item => {
                const ActiveIcon = item.icon;
                const isActive = currentView === item.id;
                return (
                  <button
                    key={item.id}
                    id={`top-nav-${item.id}`}
                    type="button"
                    onClick={() => {
                      setCurrentView(item.id);
                      setSidebarOpen(false);
                      setSidebarHovered(false);
                    }}
                    className={cn(
                      "px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0",
                      isActive
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-300 hover:text-white hover:bg-slate-800"
                    )}
                  >
                    <ActiveIcon size={14} className={isActive ? "text-white" : "text-slate-400"} />
                    <span className="hidden lg:inline">{item.label}</span>
                    <span className="lg:hidden">{item.shortLabel}</span>
                    {item.badge && item.badge > 0 ? (
                      <span
                        className={cn(
                          "text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums",
                          isActive ? "bg-white text-blue-700" : "bg-blue-600 text-white"
                        )}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
          </nav>

          {/* Right: Voice Trigger, Pin Sidebar Toggle, New Client & Profile */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent('nexus-voice-ui-control', { detail: { action: 'toggle_mic' } }))
              }
              className="hidden md:inline-flex items-center gap-1 bg-slate-800 hover:bg-blue-600 text-blue-300 hover:text-white border border-slate-700 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              title="Activar comando de voz en español (Alt+V)"
            >
              <Sparkles size={13} />
              <span className="hidden xl:inline">Voz</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSidebarPinned(true);
                setSidebarOpen(false);
                setSidebarHovered(false);
              }}
              className="hidden md:inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              title="Fijar menú lateral izquierdo"
            >
              <Pin size={13} />
              <span className="hidden xl:inline">Fijar</span>
            </button>

            {isCurrentUserAdmin && (
              <button
                id="btn-top-equal-distribution"
                type="button"
                onClick={() => setIsEqualDistOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
                title="Equilibrar y repartir clientes en partes iguales entre todo el equipo"
              >
                <Scale size={14} />
                <span className="hidden lg:inline">Equilibrar</span>
              </button>
            )}

            <button
              id="btn-top-import-excel"
              type="button"
              onClick={() => setIsUnitecImportOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold shadow-xs cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title="Importar archivos Excel (.xlsx) desde tu computador"
            >
              <FileSpreadsheet size={14} />
              <span>Importar Excel</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenLead(null)}
              className="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-semibold shadow-xs cursor-pointer transition-colors"
              title="Registrar Nuevo Cliente / Lead"
            >
              <UserPlus size={14} />
              <span className="hidden md:inline">Nuevo</span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentView('users')}
              className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 overflow-hidden flex items-center justify-center text-xs font-bold text-blue-400 cursor-pointer shrink-0"
              title={`Mi Perfil (${currentUser.name})`}
            >
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                (currentUser.name || 'US').substring(0, 2).toUpperCase()
              )}
            </button>
          </div>
        </header>

        {/* Main content wrapper */}
        <main className="flex-1 w-full min-w-0 overflow-y-auto">
          <ViewErrorBoundary viewKey={currentView} onResetView={() => setCurrentView('dashboard')}>
          {currentView === 'dashboard' && (
            <Dashboard 
              leads={visibleLeads} 
              users={canonicalUsers} 
              tasks={visibleTasks}
              currentUser={currentUser}
              onOpenLead={handleOpenLead}
              onToggleTask={toggleTask}
              onChangeView={setCurrentView}
              onOpenExcelImport={() => setIsUnitecImportOpen(true)}
              onOpenEqualDistribution={isCurrentUserAdmin ? () => setIsEqualDistOpen(true) : undefined}
            />
          )}
          
          {currentView === 'pipeline' && (
            <Pipeline 
              leads={visibleLeads} 
              tasks={visibleTasks}
              onOpenLead={handleOpenLead} 
              onUpdateStatus={handleUpdateStatus} 
              currentUser={currentUser}
              users={canonicalUsers}
              templates={templates}
              onUpdateLead={handleUpdateLeadAndSyncTasks}
              onDeleteLead={handleDeleteLead}
              onDeleteMultipleLeads={handleDeleteMultipleLeads}
              onOpenUnitecImporter={() => setIsUnitecImportOpen(true)}
              onVerifyLeads={(leadIds, resultado, nota) =>
                verifyLeadsBatch(leadIds, resultado, currentUser?.name || 'Asesor', nota)
              }
              onOpenEqualDistribution={isCurrentUserAdmin ? () => setIsEqualDistOpen(true) : undefined}
            />
          )}

          {currentView === 'tasks' && (
            <TasksView 
              tasks={visibleTasks}
              leads={visibleLeads}
              users={canonicalUsers}
              currentUser={currentUser}
              onSaveTask={saveTask}
              onUpdateLead={handleUpdateLeadAndSyncTasks}
              onToggleTask={toggleTask}
              onDeleteTask={deleteTask}
              onOpenLead={(lead) => handleOpenLead(lead)}
            />
          )}
          
          {currentView === 'users' && (
            <UsersView 
              users={canonicalUsers} 
              leads={visibleLeads}
              tasks={visibleTasks}
              currentUser={currentUser}
              onAddUser={handleAddUser}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
              onOpenLead={handleOpenLead}
              onUpdateStatus={handleUpdateStatus}
            />
          )}
          
          {currentView === 'automations' && isCurrentUserAdmin && (
            <Automations 
              leads={leads}
              users={canonicalUsers}
              templates={templates}
              currentUser={currentUser}
              automationRules={automationRules}
              onSaveRule={saveAutomationRule}
              onDeleteRule={deleteAutomationRule}
              scheduledMessages={scheduledMessages}
              onSaveScheduledMessage={saveScheduledMessage}
              onDeleteScheduledMessage={deleteScheduledMessage}
              onSaveLead={handleUpdateLeadAndSyncTasks}
              onSaveTask={saveTask}
            />
          )}

          {currentView === 'templates' && (
            <TemplatesView 
              templates={templates}
              currentUser={currentUser}
              onSaveTemplate={saveTemplate}
              onDeleteTemplate={deleteTemplate}
            />
          )}
          
          {currentView === 'settings' && isCurrentUserAdmin && (
            <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Configuración, Respaldos y Seguridad</h1>
                  <p className="text-slate-500 mt-1">Gestión de carga masiva Excel UNITEC, respaldo diario automático, borrado lógico (papelera) y reglas por rol.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsUnitecImportOpen(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-lg flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <FileSpreadsheet size={16} />
                  Importar Excel UNITEC (.xlsx)
                </button>
              </div>

              {backupNotice && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-sm font-medium flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 size={18} className="text-emerald-600" />
                    {backupNotice}
                  </span>
                  <button onClick={() => setBackupNotice(null)} className="text-emerald-600 hover:text-emerald-800 text-xs font-bold cursor-pointer">Cerrar</button>
                </div>
              )}

              {/* 0. Panel de Diagnóstico de Datos, Verificación de Persistencia y Log de 50 Eventos */}
              <SystemDiagnosticsPanel
                leads={leads}
                deletedLeads={deletedLeads}
                users={canonicalUsers}
                notifications={notifications}
                backups={backups}
                currentUser={currentUser}
                onSaveLead={saveLead}
                onOpenLead={handleOpenLead}
              />

            {/* 1. Respaldo Diario Automático y Exportación Plana (Excel / CSV / JSON) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Database size={20} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Respaldo Diario Automático y Recuperación Histórica (Solo Administradores)</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Respaldo diario automático en la nube (<code className="bg-slate-100 px-1.5 py-0.5 rounded">backups/daily-YYYY-MM-DD</code>) con actualización automática ante cambios nuevos, cobertura de todos los usuarios actuales y nuevos, historial comercial y bloqueo contra borrado físico.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isCreatingBackup || Boolean(restoreProgress)}
                    onClick={async () => {
                      setIsCreatingBackup(true);
                      try {
                        await createBackup(currentUser.name, 'manual');
                        setBackupNotice(`Respaldo completo creado en la nube (${allLeads.length.toLocaleString('es-CO')} clientes, ${users.length} usuarios, ${tasks.length} tareas).`);
                      } finally {
                        setIsCreatingBackup(false);
                      }
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3.5 py-2.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingBackup ? <Loader2 size={14} className="animate-spin" /> : <Cloud size={14} />}
                    Crear Respaldo Ahora
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exportingBackupKey)}
                    onClick={() => void handleExportBackup('xlsx')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    title="Descargar libro Excel completo con clientes, usuarios, tareas e historial comercial"
                  >
                    {exportingBackupKey === 'live-xlsx' ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exportingBackupKey)}
                    onClick={() => void handleExportBackup('csv')}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-3.5 py-2.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    title="Descargar archivo plano CSV compatible con Excel"
                  >
                    {exportingBackupKey === 'live-csv' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    CSV Plano
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exportingBackupKey)}
                    onClick={() => void handleExportBackup('json')}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-3 py-2.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    title="Descargar respaldo técnico JSON completo (contraseñas protegidas)"
                  >
                    {exportingBackupKey === 'live-json' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    JSON
                  </button>
                </div>
              </div>

              {/* Resumen de Garantías de Seguridad e Integridad */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">Frecuencia Automática</div>
                  <div className="text-slate-500 mt-0.5">Diaria automática + refresco inteligente ante nuevos registros del día.</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">Cobertura Global</div>
                  <div className="text-slate-500 mt-0.5">Todos los usuarios ({users.length}), clientes activos y papelera ({allLeads.length.toLocaleString('es-CO')}), tareas, notas y bitácora.</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">Recuperación Segura</div>
                  <div className="text-slate-500 mt-0.5">Copia automática previa antes de restaurar clientes, usuarios, tareas y registros eliminados.</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-bold text-slate-800">Acceso y Protección</div>
                  <div className="text-slate-500 mt-0.5">Restringido a Administradores; respaldos protegidos contra borrado y contraseñas omitidas al exportar.</div>
                </div>
              </div>

              {restoreProgress && (
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs space-y-2">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin text-blue-600" />
                      {restoreProgress.stage}
                    </span>
                    <span className="font-mono tabular-nums">
                      {restoreProgress.completed} / {restoreProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-150"
                      style={{
                        width: `${restoreProgress.total > 0 ? Math.min(100, Math.round((restoreProgress.completed / restoreProgress.total) * 100)) : 20}%`
                      }}
                    />
                  </div>
                </div>
              )}

              {backupPendingRestore && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-bold">
                      ¿Confirmas restaurar el respaldo del {backupPendingRestore.date} ({backupPendingRestore.leadsCount.toLocaleString('es-CO')} clientes, {backupPendingRestore.usersCount} usuarios, {backupPendingRestore.tasksCount} tareas)?
                    </div>
                    <div className="text-amber-800">
                      Antes de aplicar la restauración se guardará automáticamente una copia de seguridad del estado actual para evitar cualquier pérdida.
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setBackupPendingRestore(null)}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmRestoreBackup()}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      Confirmar Restauración
                    </button>
                  </div>
                </div>
              )}

              {backups.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600">
                      Historial conservado: {backups.length} respaldos en la nube
                    </p>
                    <input
                      type="text"
                      value={backupDateFilter}
                      onChange={e => setBackupDateFilter(e.target.value)}
                      placeholder="Filtrar por fecha (ej. 2026-12) o tipo..."
                      className="w-full sm:w-64 px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-200 sticky top-0 z-10">
                        <tr>
                          <th className="px-4 py-3">Fecha / Hora</th>
                          <th className="px-4 py-3">Tipo / Origen</th>
                          <th className="px-4 py-3">Registros Respaldados</th>
                          <th className="px-4 py-3 text-right">Exportar / Recuperar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {backups
                          .filter(b => {
                            const q = backupDateFilter.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              (b.date || '').toLowerCase().includes(q) ||
                              (b.id || '').toLowerCase().includes(q) ||
                              (b.createdBy || '').toLowerCase().includes(q) ||
                              (b.type === 'auto_daily' ? 'automático diario' : 'manual').includes(q)
                            );
                          })
                          .map((b) => (
                            <tr key={b.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                                {b.date}{' '}
                                <span className="text-slate-400 font-normal">
                                  ({new Date(b.updatedAt || b.createdAt).toLocaleTimeString()})
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  b.type === 'auto_daily' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                                }`}>
                                  {b.type === 'auto_daily' ? 'Automático Diario' : 'Manual'}
                                </span>
                                <span className="ml-2 text-[11px] text-slate-400 hidden md:inline">{b.createdBy}</span>
                              </td>
                              <td className="px-4 py-3 text-slate-600 font-mono tabular-nums">
                                {b.leadsCount.toLocaleString('es-CO')} clientes • {b.usersCount} usuarios • {b.tasksCount} tareas
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap space-x-2.5">
                                <button
                                  type="button"
                                  disabled={Boolean(exportingBackupKey)}
                                  onClick={() => void handleExportBackup('xlsx', b)}
                                  className="text-emerald-700 hover:underline font-semibold cursor-pointer disabled:opacity-40"
                                >
                                  {exportingBackupKey === `${b.id}-xlsx` ? 'Generando...' : 'Excel'}
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(exportingBackupKey)}
                                  onClick={() => void handleExportBackup('csv', b)}
                                  className="text-blue-600 hover:underline font-semibold cursor-pointer disabled:opacity-40"
                                >
                                  {exportingBackupKey === `${b.id}-csv` ? 'Generando...' : 'CSV'}
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(exportingBackupKey)}
                                  onClick={() => void handleExportBackup('json', b)}
                                  className="text-slate-600 hover:underline font-semibold cursor-pointer disabled:opacity-40"
                                >
                                  JSON
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(restoreProgress)}
                                  onClick={() => setBackupPendingRestore(b)}
                                  className="text-amber-700 hover:underline font-semibold cursor-pointer disabled:opacity-40"
                                >
                                  Restaurar
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Generando primer respaldo automático del día...</p>
              )}
            </div>

            {/* 2. Papelera de Borrado Lógico (Soft Delete) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Papelera de Leads — Borrado Lógico ({deletedLeads.length})</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Los leads eliminados se ocultan del Pipeline mediante borrado lógico (<code className="bg-slate-100 px-1 py-0.5 rounded">deleted: true</code>) para que nunca se pierda información y puedan restaurarse en cualquier momento.
                  </p>
                </div>
              </div>

              {deletedLeads.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                  No hay leads en la papelera en este momento.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Lead / Cliente</th>
                        <th className="px-4 py-3">Empresa / País</th>
                        <th className="px-4 py-3">Eliminado por</th>
                        <th className="px-4 py-3 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {deletedLeads.map((dl) => (
                        <tr key={dl.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {dl.nombre} {dl.apellido}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {dl.empresa} ({dl.pais})
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {dl.deletedBy || 'Usuario'} {dl.deletedAt ? `• ${new Date(dl.deletedAt).toLocaleDateString()}` : ''}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                await restoreLead(dl.id);
                                setBackupNotice(`Lead "${dl.nombre} ${dl.apellido}" restaurado al Pipeline.`);
                              }}
                              className="inline-flex items-center gap-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold px-3 py-1 rounded-lg transition-colors cursor-pointer"
                            >
                              <RotateCcw size={12} />
                              Restaurar Lead
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 3. Servicio Automático de Alertas de Tareas Vencidas (Email Resend/SendGrid y SMS Twilio) */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Bell size={20} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Notificaciones Automáticas de Tareas Vencidas (Email / SMS)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Supervisa cada minuto las tareas pendientes que llegan a su fecha límite y envía automáticamente un recordatorio por correo electrónico (Resend / SendGrid) o SMS (Twilio) al asesor asignado, registrando además una alerta en el CRM sin duplicados.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isCheckingOverdueTasks}
                  onClick={() => void runOverdueTaskDeadlineCheck(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isCheckingOverdueTasks ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Bell size={14} />
                  )}
                  <span>Verificar Tareas Vencidas Ahora</span>
                </button>
              </div>

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail size={14} className={messagingProviders.resendEmail || messagingProviders.twilioSendGrid ? 'text-emerald-600' : 'text-slate-400'} />
                    <span>
                      Email ({messagingProviders.resendEmail ? 'Resend activo' : messagingProviders.twilioSendGrid ? 'SendGrid activo' : 'Pendiente configurar API key'})
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare size={14} className={messagingProviders.twilioSms ? 'text-emerald-600' : 'text-slate-400'} />
                    <span>
                      SMS ({messagingProviders.twilioSms ? 'Twilio activo' : 'Pendiente configurar credenciales'})
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor="reminder-channel-pref" className="text-xs font-medium text-slate-600">
                    Canal preferido:
                  </label>
                  <select
                    id="reminder-channel-pref"
                    value={reminderChannelPref}
                    onChange={e => {
                      const next = e.target.value as TaskReminderChannelPreference;
                      setReminderChannelPref(next);
                      saveReminderChannelPreference(next);
                    }}
                    className="text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 cursor-pointer"
                  >
                    <option value="auto">Automático (Email o SMS disponible)</option>
                    <option value="email">Solo Email (Resend / SendGrid)</option>
                    <option value="sms">Solo SMS (Twilio)</option>
                    <option value="both">Ambos (Email + SMS)</option>
                  </select>
                </div>
              </div>

              {lastOverdueCheckNotice && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700">
                  {lastOverdueCheckNotice}
                </div>
              )}

              {lastOverdueCheckResults.length > 0 && (
                <div className="border-t border-slate-100 pt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 font-semibold border-b border-slate-100">
                      <tr>
                        <th className="py-1.5 pr-3">Tarea Vencida</th>
                        <th className="py-1.5 px-2">Asesor</th>
                        <th className="py-1.5 px-2">Fecha Límite</th>
                        <th className="py-1.5 pl-2 text-right">Canal Enviado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lastOverdueCheckResults.slice(0, 8).map(item => (
                        <tr key={`${item.taskId}-${item.dueKey}`}>
                          <td className="py-1.5 pr-3 font-medium text-slate-800 truncate max-w-[260px]">
                            {item.taskTitle}
                          </td>
                          <td className="py-1.5 px-2 text-slate-600">{item.recipientName}</td>
                          <td className="py-1.5 px-2 font-mono tabular-nums text-slate-500">
                            {item.dueKey.replace('|', ' ')}
                          </td>
                          <td className="py-1.5 pl-2 text-right font-semibold text-slate-700">
                            {item.channelUsed === 'both'
                              ? 'Email + SMS'
                              : item.channelUsed === 'email'
                              ? 'Email'
                              : item.channelUsed === 'sms'
                              ? 'SMS'
                              : 'Alerta CRM'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 4. Reglas de Firestore por Rol */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-3">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Shield size={18} className="text-blue-600" />
                <span>Control de Acceso y Reglas de Firestore por Rol Activas</span>
              </div>
              <p className="text-xs text-slate-600">
                • <strong>Rol Administrador (<code className="bg-slate-100 px-1 rounded">admin</code>):</strong> Acceso total a leads globales, gestión de usuarios, automatizaciones, respaldos diarios y restauración de borrado lógico.<br />
                • <strong>Rol Ventas (<code className="bg-slate-100 px-1 rounded">sales</code>):</strong> Gestión de leads asignados, tareas de seguimiento y plantillas; borrado únicamente lógico (sin destrucción física de documentos).
              </p>
            </div>
          </div>
        )}
          </ViewErrorBoundary>
        </main>
      </div>

      {isModalOpen && (
        <LeadModal 
          lead={selectedLead} 
          onClose={handleCloseModal} 
          onSave={handleSaveLead} 
          onAutoSaveLead={async (updatedLead) => {
            const prevLead = leads.find(l => String(l.id) === String(updatedLead.id));
            await saveLead(updatedLead);
            if (prevLead) {
              await syncLeadTasksToAdvisor(updatedLead, prevLead);
            }
            setSelectedLead(updatedLead);
          }}
          onDelete={handleDeleteLead}
          currentUser={currentUser}
          users={canonicalUsers}
          templates={templates}
          onSaveTemplate={saveTemplate}
          tasks={activeTasks}
          onSaveTask={saveTask}
          onToggleTask={toggleTask}
          onDeleteTask={deleteTask}
          scheduledMessages={scheduledMessages}
          onSaveScheduledMessage={saveScheduledMessage}
          onDeleteScheduledMessage={deleteScheduledMessage}
        />
      )}

      {isUnitecImportOpen && (
        <UnitecExcelImportModal
          isOpen={isUnitecImportOpen}
          onClose={() => setIsUnitecImportOpen(false)}
          existingUsers={canonicalUsers}
          currentUser={currentUser}
          isAdmin={isCurrentUserAdmin}
          onConfirmImport={importLeadsBatch}
          onOpenEqualDistribution={
            isCurrentUserAdmin
              ? () => {
                  setIsUnitecImportOpen(false);
                  setIsEqualDistOpen(true);
                }
              : undefined
          }
        />
      )}

      {isEqualDistOpen && isCurrentUserAdmin && (
        <EqualDistributionModal
          isOpen={isEqualDistOpen}
          onClose={() => setIsEqualDistOpen(false)}
          leads={normalizedLeads}
          users={canonicalUsers}
          currentUser={currentUser}
          onApplyReassignment={reassignLeadsBatch}
          onCreateSafetyBackup={async () => {
            await createBackup(`${currentUser.name} (Pre-Equilibrio)`, 'manual');
          }}
        />
      )}

      {/* Global Voice Command Widget + Manual & Visual Legend */}
      <VoiceCommandWidget
        currentView={currentView}
        onChangeView={(view) => {
          setCurrentView(view);
          setSidebarOpen(false);
          setSidebarHovered(false);
        }}
        leads={visibleLeads}
        tasks={visibleTasks}
        users={canonicalUsers}
        currentUser={currentUser}
        isModalOpen={isModalOpen}
        selectedLead={selectedLead}
        onOpenLead={handleOpenLead}
        onCloseModal={handleCloseModal}
        onUpdateStatus={handleUpdateStatus}
        onSaveLead={async (updatedLead) => {
          const prevLead = leads.find(l => String(l.id) === String(updatedLead.id));
          await saveLead(updatedLead);
          if (prevLead) {
            await syncLeadTasksToAdvisor(updatedLead, prevLead);
          }
          if (selectedLead && String(selectedLead.id) === String(updatedLead.id)) {
            setSelectedLead(updatedLead);
          }
        }}
        onSaveTask={saveTask}
        onToggleTask={toggleTask}
        onClearNotifications={handleMarkAllNotificationsRead}
        onCreateBackup={async () => {
          await createBackup(currentUser.name, 'manual');
        }}
        onLogout={handleLogout}
      />
    </div>
  );
}
