import { useState, useMemo, useEffect, FormEvent } from 'react';
import { Task, Lead, User, Priority } from '../types';
import {
  CheckCircle2,
  Circle,
  Plus,
  Calendar,
  Clock,
  AlertTriangle,
  UserCheck,
  Building,
  Phone,
  Mail,
  Trash2,
  Search,
  X,
  ExternalLink,
  ListTodo,
  CheckCircle,
  ChevronDown
} from 'lucide-react';
import {
  cn,
  MONTH_OPTIONS,
  DAY_OPTIONS,
  normalizeSearchText,
  normalizeTaskRecord,
  getTaskDateParts,
  areSameUserIds,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId,
  resolveCanonicalUserId
} from '../utils';

interface TasksViewProps {
  tasks: Task[];
  leads: Lead[];
  users: User[];
  currentUser: User;
  onSaveTask: (task: Task) => Promise<void>;
  onUpdateLead?: (lead: Lead) => Promise<void>;
  onToggleTask: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onOpenLead: (lead: Lead) => void;
}

export function TasksView({
  tasks,
  leads,
  users,
  currentUser,
  onSaveTask,
  onUpdateLead,
  onToggleTask,
  onDeleteTask,
  onOpenLead
}: TasksViewProps) {
  const safeUsers = useMemo(
    () => (Array.isArray(users) ? users.filter((u): u is User => Boolean(u && u.id)) : []),
    [users]
  );
  const safeLeads = useMemo(
    () => (Array.isArray(leads) ? leads.filter((l): l is Lead => Boolean(l && l.id !== undefined)) : []),
    [leads]
  );
  const safeTasks = useMemo(
    () => (Array.isArray(tasks) ? tasks.filter(Boolean).map(t => normalizeTaskRecord(t)) : []),
    [tasks]
  );

  const currentCanonicalUserId = useMemo(
    () => resolveCanonicalUserId(currentUser?.id, safeUsers) || String(currentUser?.id || ''),
    [currentUser?.id, safeUsers]
  );

  const isAdmin =
    currentUser?.role === 'admin' ||
    ['u0', 'u1', 'u5', 'u-1793901035519'].includes(String(currentUser?.id || '')) ||
    [
      'jasmelacosta@gmail.com',
      'lidermarketingonline@espaciosimportados.com.co',
      'lidermarketingunitec@gmail.com',
      'juandavid@espaciosimportados.com.co'
    ].includes((currentUser?.email || '').toLowerCase());

  const [activeTab, setActiveTab] = useState<'pending' | 'my' | 'today' | 'overdue' | 'completed' | 'all'>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSeller, setSelectedSeller] = useState<string>('all');
  const [selectedPriority, setSelectedPriority] = useState<Priority | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [isNewTaskModalOpen, setIsNewTaskModalOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [editingAssigneeTaskId, setEditingAssigneeTaskId] = useState<string | null>(null);

  // New task form state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskLeadId, setNewTaskLeadId] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newTaskDueTime, setNewTaskDueTime] = useState('10:00');
  const [newTaskPriority, setNewTaskPriority] = useState<Priority>('medium');
  const [newTaskAssignedTo, setNewTaskAssignedTo] = useState(currentCanonicalUserId);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [taskFeedback, setTaskFeedback] = useState<string | null>(null);

  const showTaskFeedback = (msg: string) => {
    setTaskFeedback(msg);
    window.setTimeout(() => {
      setTaskFeedback(prev => (prev === msg ? null : prev));
    }, 3500);
  };

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  useEffect(() => {
    const handleVoiceTasks = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        action?: string;
        tab?: 'pending' | 'my' | 'today' | 'overdue' | 'completed' | 'all';
        search?: string;
        seller?: string;
        priority?: Priority | 'all';
        month?: string;
        day?: string;
        clear?: boolean;
      }>)?.detail;
      if (!detail) return;

      if (detail.clear || detail.action === 'clear') {
        setActiveTab('pending');
        setSearchQuery('');
        setSelectedSeller('all');
        setSelectedPriority('all');
        setSelectedMonth('all');
        setSelectedDay('all');
        return;
      }
      if (detail.action === 'open_new_task') {
        setIsNewTaskModalOpen(true);
        return;
      }
      if (detail.tab) setActiveTab(detail.tab);
      if (detail.search !== undefined) setSearchQuery(detail.search);
      if (detail.priority !== undefined) setSelectedPriority(detail.priority || 'all');
      if (detail.month !== undefined) setSelectedMonth(detail.month || 'all');
      if (detail.day !== undefined) setSelectedDay(detail.day || 'all');
      if (detail.seller !== undefined && isAdmin) setSelectedSeller(detail.seller || 'all');
    };

    window.addEventListener('nexus-voice-tasks-action', handleVoiceTasks);
    return () => window.removeEventListener('nexus-voice-tasks-action', handleVoiceTasks);
  }, [isAdmin]);

  // O(1) lookup maps so rendering 150+ tasks across 17 advisors is instantaneous (<2ms)
  const leadById = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const l of safeLeads) {
      map.set(String(l.id).trim(), l);
    }
    return map;
  }, [safeLeads]);

  const userById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of safeUsers) {
      map.set(u.id, u);
      const canon = resolveCanonicalUserId(u.id, safeUsers);
      if (canon && !map.has(canon)) {
        map.set(canon, u);
      }
    }
    return map;
  }, [safeUsers]);

  const leadOwnerById = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of safeLeads) {
      map.set(String(l.id).trim(), getEffectiveLeadOwnerId(l, safeUsers));
    }
    return map;
  }, [safeLeads, safeUsers]);

  // Strict single-owner attribution precomputed per task ID
  const taskOwnerById = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of safeTasks) {
      const rawLeadId =
        task.leadId !== undefined && task.leadId !== null ? String(task.leadId).trim() : '';
      if (rawLeadId) {
        const linkedLead = leadById.get(rawLeadId);
        if (!linkedLead || linkedLead.deleted) {
          map.set(task.id, '');
        } else {
          map.set(task.id, leadOwnerById.get(rawLeadId) || '');
        }
      } else {
        map.set(task.id, resolveCanonicalUserId(task.assignedTo, safeUsers));
      }
    }
    return map;
  }, [safeTasks, leadById, leadOwnerById, safeUsers]);

  const getTaskOwnerId = (task: Task): string => taskOwnerById.get(task.id) || '';

  const selectedSellerCanonical = useMemo(
    () => (selectedSeller === 'all' ? 'all' : resolveCanonicalUserId(selectedSeller, safeUsers) || selectedSeller),
    [selectedSeller, safeUsers]
  );

  // Per-user task summary for Admin Botonera (single O(N) pass)
  const advisorTaskSummaries = useMemo(() => {
    const countsByOwner = new Map<string, { pending: number; completed: number }>();
    for (const t of safeTasks) {
      const ownerId = taskOwnerById.get(t.id);
      if (!ownerId) continue;
      const entry = countsByOwner.get(ownerId) || { pending: 0, completed: 0 };
      if (t.completed) entry.completed += 1;
      else entry.pending += 1;
      countsByOwner.set(ownerId, entry);
    }

    return safeUsers.map(u => {
      const canonId = resolveCanonicalUserId(u.id, safeUsers) || u.id;
      const entry = countsByOwner.get(canonId) || { pending: 0, completed: 0 };
      return {
        user: u,
        total: entry.pending + entry.completed,
        pending: entry.pending,
        completed: entry.completed
      };
    });
  }, [safeUsers, safeTasks, taskOwnerById]);

  const globalCounts = useMemo(() => {
    let pending = 0;
    let completed = 0;
    for (const t of safeTasks) {
      if (t.completed) completed += 1;
      else pending += 1;
    }
    return { pending, completed };
  }, [safeTasks]);

  const getSafeDueDate = (task: Task): string =>
    typeof task?.dueDate === 'string' ? task.dueDate.trim() : '';

  // Compute metrics for current scope (either all or selectedSeller)
  const metrics = useMemo(() => {
    const relevantTasks = isAdmin
      ? selectedSellerCanonical === 'all'
        ? safeTasks
        : safeTasks.filter(t => getTaskOwnerId(t) === selectedSellerCanonical)
      : safeTasks.filter(t => getTaskOwnerId(t) === currentCanonicalUserId);

    const myPending = safeTasks.filter(
      t => !t.completed && getTaskOwnerId(t) === currentCanonicalUserId
    ).length;
    const pending = relevantTasks.filter(t => !t.completed);
    const todayTasks = pending.filter(t => getSafeDueDate(t) === todayStr);
    const overdueTasks = pending.filter(t => {
      const d = getSafeDueDate(t);
      return Boolean(d) && d < todayStr;
    });
    const upcomingTasks = pending.filter(t => getSafeDueDate(t) > todayStr);
    const completedTasks = relevantTasks.filter(t => t.completed);

    return {
      total: relevantTasks.length,
      pending: pending.length,
      myPending,
      today: todayTasks.length,
      overdue: overdueTasks.length,
      upcoming: upcomingTasks.length,
      completed: completedTasks.length
    };
  }, [safeTasks, taskOwnerById, isAdmin, selectedSellerCanonical, currentCanonicalUserId, todayStr]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    const queryTokens = searchQuery.trim()
      ? normalizeSearchText(searchQuery).split(' ').filter(Boolean)
      : [];

    return safeTasks
      .filter(task => {
        const ownerId = getTaskOwnerId(task);
        const belongsToCurrent = Boolean(ownerId && ownerId === currentCanonicalUserId);
        const taskDue = getSafeDueDate(task);

        // Non-admin only sees own tasks
        if (!isAdmin && !belongsToCurrent) {
          return false;
        }

        // Seller filter (admin only)
        if (isAdmin && selectedSellerCanonical !== 'all' && ownerId !== selectedSellerCanonical) {
          return false;
        }

        // Tab filter
        if (activeTab === 'pending' && task.completed) return false;
        if (activeTab === 'my' && (task.completed || !belongsToCurrent)) return false;
        if (activeTab === 'today' && (task.completed || taskDue !== todayStr)) return false;
        if (activeTab === 'overdue' && (task.completed || !taskDue || taskDue >= todayStr)) return false;
        if (activeTab === 'completed' && !task.completed) return false;

        // Priority filter
        if (selectedPriority !== 'all' && task.priority !== selectedPriority) return false;

        // Month & Day filter
        if (selectedMonth !== 'all' || selectedDay !== 'all') {
          const parts = getTaskDateParts(task);
          if (!parts) return false;
          if (selectedMonth !== 'all' && parts.month !== selectedMonth) return false;
          if (selectedDay !== 'all' && parts.day !== selectedDay) return false;
        }

        // Accent-insensitive multi-token search query
        if (queryTokens.length > 0) {
          const linkedLead = task.leadId ? leadById.get(String(task.leadId).trim()) : undefined;
          const ownerUser = ownerId ? userById.get(ownerId) : undefined;
          const parts = getTaskDateParts(task);
          const monthLabel = parts
            ? MONTH_OPTIONS.find(m => m.value === parts.month)?.label || ''
            : '';
          const searchableBlob = normalizeSearchText(
            [
              task.title,
              task.description,
              task.leadNombre,
              linkedLead ? `${linkedLead.nombre || ''} ${linkedLead.apellido || ''}` : '',
              task.leadEmpresa,
              linkedLead?.empresa,
              linkedLead?.pais,
              linkedLead?.telefono,
              ownerUser?.name,
              task.assignedToName,
              taskDue,
              monthLabel,
              task.priority === 'high' ? 'alta urgente' : task.priority === 'medium' ? 'media' : 'baja'
            ].join(' ')
          );
          if (!queryTokens.every(tok => searchableBlob.includes(tok))) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const dueA = getSafeDueDate(a);
        const dueB = getSafeDueDate(b);
        if (dueA === todayStr && dueB !== todayStr) return -1;
        if (dueB === todayStr && dueA !== todayStr) return 1;
        return dueB.localeCompare(dueA);
      });
  }, [
    safeTasks,
    taskOwnerById,
    leadById,
    userById,
    activeTab,
    isAdmin,
    currentCanonicalUserId,
    selectedSellerCanonical,
    selectedPriority,
    selectedMonth,
    selectedDay,
    searchQuery,
    todayStr
  ]);

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!newTaskTitle.trim()) {
      setFormError('Por favor escribe el título o acción de la tarea.');
      return;
    }

    if (!newTaskDueDate) {
      setFormError('Por favor selecciona una fecha de vencimiento.');
      return;
    }

    setIsSubmitting(true);
    try {
      const linkedLead = newTaskLeadId
        ? leadById.get(String(newTaskLeadId).trim())
        : undefined;
      const leadOwnerId = linkedLead ? getEffectiveLeadOwnerId(linkedLead, safeUsers) : '';
      // Strict rule: if linked to a lead, assignedTo MUST match the linked lead's assignedTo advisor
      const chosenAssigneeId = leadOwnerId
        ? leadOwnerId
        : isAdmin
        ? resolveCanonicalUserId(newTaskAssignedTo, safeUsers) || currentCanonicalUserId
        : currentCanonicalUserId;
      const assignedUser = findUserByCanonicalId(chosenAssigneeId, safeUsers);

      const newTask: Task = {
        id: 'task-' + Date.now(),
        title: newTaskTitle.trim(),
        description: newTaskDesc.trim() || undefined,
        leadId: newTaskLeadId || undefined,
        leadNombre: linkedLead ? `${linkedLead.nombre || ''} ${linkedLead.apellido || ''}`.trim() : undefined,
        leadEmpresa: linkedLead?.empresa || undefined,
        dueDate: newTaskDueDate,
        dueTime: newTaskDueTime || undefined,
        priority: newTaskPriority,
        completed: false,
        assignedTo: chosenAssigneeId,
        assignedToName: assignedUser?.name || currentUser?.name || 'Asesor',
        createdAt: new Date().toISOString()
      };

      await onSaveTask(newTask);

      if (
        activeTab === 'completed' ||
        (activeTab === 'today' && newTaskDueDate !== todayStr) ||
        (activeTab === 'overdue' && newTaskDueDate >= todayStr)
      ) {
        setActiveTab('pending');
      }

      showTaskFeedback(`Tarea "${newTask.title}" creada correctamente.`);

      setNewTaskTitle('');
      setNewTaskDesc('');
      setNewTaskLeadId('');
      setIsNewTaskModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Error al guardar la tarea');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReassignTask = async (task: Task, newUserId: string) => {
    setEditingAssigneeTaskId(null);
    const targetUser = findUserByCanonicalId(newUserId, safeUsers);
    if (!targetUser) return;
    const linkedLead = task.leadId
      ? leadById.get(String(task.leadId).trim())
      : undefined;

    if (linkedLead && onUpdateLead && !areSameUserIds(linkedLead.assignedTo, targetUser.id, safeUsers)) {
      await onUpdateLead({
        ...linkedLead,
        assignedTo: targetUser.id
      });
    }

    await onSaveTask({
      ...task,
      assignedTo: targetUser.id,
      assignedToName: targetUser.name
    });
    showTaskFeedback(`Tarea asignada a ${targetUser.name}.`);
  };

  const handleRescheduleTaskToday = async (task: Task) => {
    await onSaveTask({
      ...task,
      dueDate: todayStr
    });
    showTaskFeedback(`Tarea "${task.title}" agendada para hoy.`);
  };

  const selectedSellerObj =
    selectedSellerCanonical === 'all' ? null : userById.get(selectedSellerCanonical) || null;

  return (
    <div className="min-h-full flex flex-col bg-slate-50/50">
      {/* Header */}
      <div className="p-4 md:p-6 border-b border-slate-200 bg-white shrink-0 space-y-4">
        {taskFeedback && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>{taskFeedback}</span>
            </span>
            <button
              type="button"
              onClick={() => setTaskFeedback(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer"
            >
              <span>✕</span>
            </button>
          </div>
        )}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                <span>
                  {selectedSellerObj
                    ? `Tareas y Seguimiento: ${selectedSellerObj.name}`
                    : isAdmin
                    ? 'Control Global de Tareas y Seguimiento'
                    : `Mis Tareas y Seguimiento (${currentUser?.name || 'Asesor'})`}
                </span>
              </h1>
              <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2.5 py-0.5 rounded-full">
                <span>{`${metrics.pending} pendientes`}</span>
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              <span>
                {isAdmin
                  ? 'Supervisión de tareas pendientes de Nancy, Alexander y todo el equipo comercial.'
                  : 'Control de tus compromisos, llamadas y actividades de seguimiento comercial.'}
              </span>
            </p>
          </div>

          <button
            id="btn-new-task"
            type="button"
            onClick={() => {
              setNewTaskAssignedTo(
                selectedSellerCanonical !== 'all' ? selectedSellerCanonical : currentCanonicalUserId
              );
              setIsNewTaskModalOpen(true);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold text-sm flex items-center gap-2 transition-colors shadow-sm cursor-pointer self-start md:self-auto"
          >
            <Plus size={16} />
            <span>Nueva Tarea</span>
          </button>
        </div>

        {/* Botonera de Tareas por Usuario / Asesor (Solo Administradores) */}
        {isAdmin && (
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <UserCheck size={14} className="text-blue-600" />
                <span>Filtrar Tareas por Usuario / Asesor Comercial:</span>
              </span>
              {selectedSeller !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedSeller('all')}
                  className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  <span>{`Ver Todas (${globalCounts.pending} pendientes)`}</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setSelectedSeller('all');
                  if (activeTab === 'my') setActiveTab('pending');
                }}
                className={cn(
                  "px-3 py-2 rounded-xl border text-left transition-all cursor-pointer shrink-0 flex items-center gap-2.5",
                  selectedSeller === 'all'
                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200"
                )}
              >
                <div>
                  <div className="text-xs font-extrabold">Todos (Global)</div>
                  <div className={cn("text-[10px] font-semibold", selectedSeller === 'all' ? "text-blue-100" : "text-slate-500")}>
                    <span>{`${globalCounts.pending} pend. • ${globalCounts.completed} hechas`}</span>
                  </div>
                </div>
              </button>

              {advisorTaskSummaries.map(({ user, pending, completed }) => {
                const isSelected = selectedSellerCanonical === user.id;
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      setSelectedSeller(isSelected ? 'all' : user.id);
                      if (activeTab === 'my') setActiveTab('pending');
                    }}
                    className={cn(
                      "px-3 py-2 rounded-xl border text-left transition-all cursor-pointer shrink-0 flex items-center gap-2.5",
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : pending > 0
                        ? "bg-white hover:border-blue-300 text-slate-800 border-slate-200"
                        : "bg-slate-50/70 hover:bg-slate-100 text-slate-600 border-slate-200"
                    )}
                  >
                    <img
                      src={user.avatarUrl || `https://i.pravatar.cc/150?u=${encodeURIComponent(user.email || user.id)}`}
                      alt={user.name || 'Asesor'}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                    <div>
                      <div className="text-xs font-bold truncate max-w-[140px]">
                        <span>{user.name || 'Asesor'}</span>
                      </div>
                      <div className={cn("text-[10px] font-semibold", isSelected ? "text-blue-100" : pending > 0 ? "text-amber-600" : "text-slate-400")}>
                        <span>{`${pending} pend. • ${completed} hechas`}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Metrics Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 md:px-6 md:py-4 bg-slate-100/70 border-b border-slate-200 shrink-0">
        <div
          onClick={() => setActiveTab('pending')}
          className={cn(
            "p-3 rounded-xl border bg-white shadow-xs cursor-pointer transition-all hover:border-blue-300",
            activeTab === 'pending' ? "border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30" : "border-slate-200"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Pendientes</span>
            <ListTodo size={16} className="text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{metrics.pending}</div>
        </div>

        <div
          onClick={() => setActiveTab('today')}
          className={cn(
            "p-3 rounded-xl border bg-white shadow-xs cursor-pointer transition-all hover:border-blue-300",
            activeTab === 'today' ? "border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30" : "border-slate-200"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Para Hoy</span>
            <Clock size={16} className="text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{metrics.today}</div>
        </div>

        <div
          onClick={() => setActiveTab('overdue')}
          className={cn(
            "p-3 rounded-xl border bg-white shadow-xs cursor-pointer transition-all hover:border-rose-300",
            activeTab === 'overdue' ? "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/30" : "border-slate-200"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-600">Seguimiento Activo / Antiguas</span>
            <AlertTriangle size={16} className="text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-rose-600 mt-1">{metrics.overdue}</div>
        </div>

        <div
          onClick={() => setActiveTab('completed')}
          className={cn(
            "p-3 rounded-xl border bg-white shadow-xs cursor-pointer transition-all hover:border-emerald-300",
            activeTab === 'completed' ? "border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30" : "border-slate-200"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Completadas</span>
            <CheckCircle size={16} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{metrics.completed}</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 md:px-6 bg-white border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
        {/* Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 custom-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
              activeTab === 'pending' ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            <span>{`Pendientes (${metrics.pending})`}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedSeller('all');
              setActiveTab('my');
            }}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
              activeTab === 'my' ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-700 hover:bg-blue-100"
            )}
          >
            <span>{`Mis Tareas (${metrics.myPending})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1",
              activeTab === 'today' ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            <span>{`Para Hoy (${metrics.today})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overdue')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1",
              activeTab === 'overdue' ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-700 hover:bg-rose-100"
            )}
          >
            <span>{`En Seguimiento (${metrics.overdue})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
              activeTab === 'completed' ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            <span>{`Completadas (${metrics.completed})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer",
              activeTab === 'all' ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            )}
          >
            <span>{`Todas (${metrics.total})`}</span>
          </button>
        </div>

        {/* Search & Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar tarea, cliente, asesor..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 text-xs rounded-lg pl-8 pr-7 py-1.5 outline-none focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            aria-label="Filtrar tareas por mes"
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-xs font-medium rounded-lg px-2.5 py-1.5 outline-none text-slate-700 cursor-pointer"
          >
            <option value="all">Todos los Meses</option>
            {MONTH_OPTIONS.map(m => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>

          <select
            aria-label="Filtrar tareas por día"
            value={selectedDay}
            onChange={e => setSelectedDay(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-xs font-medium rounded-lg px-2.5 py-1.5 outline-none text-slate-700 cursor-pointer"
          >
            <option value="all">Todos los Días</option>
            {DAY_OPTIONS.map(d => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </select>

          {isAdmin && (
            <select
              value={selectedSeller}
              onChange={e => setSelectedSeller(e.target.value)}
              className="bg-slate-50 border border-slate-200 text-xs font-medium rounded-lg px-2.5 py-1.5 outline-none text-slate-700 cursor-pointer"
            >
              <option value="all">{`Todos los Usuarios (${globalCounts.pending} pend.)`}</option>
              {advisorTaskSummaries.map(({ user, pending }) => (
                <option key={user.id} value={user.id}>
                  {`${user.name || 'Asesor'} (${pending} pend.)`}
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedPriority}
            onChange={e => setSelectedPriority(e.target.value as Priority | 'all')}
            className="bg-slate-50 border border-slate-200 text-xs font-medium rounded-lg px-2.5 py-1.5 outline-none text-slate-700 cursor-pointer"
          >
            <option value="all">Todas las prioridades</option>
            <option value="high">Alta</option>
            <option value="medium">Media</option>
            <option value="low">Baja</option>
          </select>

          {(searchQuery.trim() !== '' ||
            selectedMonth !== 'all' ||
            selectedDay !== 'all' ||
            selectedPriority !== 'all' ||
            (isAdmin && selectedSeller !== 'all')) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedMonth('all');
                setSelectedDay('all');
                setSelectedPriority('all');
                setSelectedSeller('all');
              }}
              className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <X size={12} />
              <span>Limpiar</span>
            </button>
          )}
        </div>
      </div>

      {/* Task List Content */}
      <div className="flex-1 p-4 md:p-6 pb-24 space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 max-w-md mx-auto my-8">
            <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 size={24} />
            </div>
            <h3 className="text-base font-bold text-slate-800">No hay tareas en este filtro</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              <span>
                {activeTab === 'today'
                  ? 'No hay tareas con fecha exacta de hoy. Haz clic en "Pendientes" para ver todas las tareas activas en seguimiento.'
                  : 'Crea tareas para agendar llamadas, cotizaciones o recordatorios de seguimiento con tus clientes.'}
              </span>
            </p>
            <div className="flex items-center justify-center gap-2">
              {activeTab !== 'pending' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('pending')}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  <span>{`Ver Todas las Pendientes (${metrics.pending})`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsNewTaskModalOpen(true)}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
              >
                <span>+ Crear Nueva Tarea</span>
              </button>
            </div>
          </div>
        ) : (
          filteredTasks.map(task => {
            const taskDue = getSafeDueDate(task);
            const isOverdue = !task.completed && Boolean(taskDue) && taskDue < todayStr;
            const isToday = !task.completed && Boolean(taskDue) && taskDue === todayStr;
            const linkedLead = task.leadId ? leadById.get(String(task.leadId).trim()) : undefined;
            const ownerId = getTaskOwnerId(task);
            const assignedUser = ownerId ? userById.get(ownerId) : undefined;
            const assigneeLabel = assignedUser?.name || task.assignedToName || currentUser?.name || 'Sin asignar';

            return (
              <div
                key={task.id}
                className={cn(
                  "bg-white rounded-xl border p-4 transition-all hover:shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 group",
                  task.completed
                    ? "border-slate-200 bg-slate-50/60 opacity-70"
                    : isToday
                    ? "border-amber-300 bg-amber-50/20"
                    : "border-slate-200"
                )}
              >
                {/* Left: Checkbox & Info */}
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await onToggleTask(task.id);
                      showTaskFeedback(
                        task.completed
                          ? `Tarea "${task.title}" marcada nuevamente como pendiente.`
                          : `Tarea "${task.title}" marcada como completada.`
                      );
                    }}
                    className="mt-0.5 text-slate-400 hover:text-blue-600 transition-colors cursor-pointer shrink-0"
                    title={task.completed ? "Marcar como pendiente" : "Marcar como completada"}
                  >
                    {task.completed ? (
                      <CheckCircle2 size={20} className="text-emerald-500 fill-emerald-100" />
                    ) : (
                      <Circle size={20} className="hover:text-blue-600" />
                    )}
                  </button>

                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          task.completed ? "line-through text-slate-400" : "text-slate-800"
                        )}
                      >
                        {task.title}
                      </span>

                      {/* Priority Tag */}
                      <span
                        className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase",
                          task.priority === 'high'
                            ? "bg-rose-100 text-rose-700"
                            : task.priority === 'medium'
                            ? "bg-amber-100 text-amber-700"
                            : "bg-slate-100 text-slate-600"
                        )}
                      >
                        <span>
                          {task.priority === 'high' ? 'Alta' : task.priority === 'medium' ? 'Media' : 'Baja'}
                        </span>
                      </span>

                      {/* Status indicator */}
                      {isToday && (
                        <span className="text-[10px] font-bold bg-amber-500 text-white px-2 py-0.5 rounded-full">
                          <span>Para Hoy</span>
                        </span>
                      )}
                      {isOverdue && (
                        <span className="text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Clock size={10} />
                          <span>En Seguimiento</span>
                        </span>
                      )}
                    </div>

                    {task.description && task.description !== task.title && (
                      <p className="text-xs text-slate-500 line-clamp-2">{task.description}</p>
                    )}

                    {/* Linked Client & Metadata Info */}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-600">
                      {linkedLead ? (
                        <button
                          type="button"
                          onClick={() => onOpenLead(linkedLead)}
                          className="flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                        >
                          <Building size={12} />
                          <span>
                            {`${linkedLead.nombre || ''} ${linkedLead.apellido || ''}`.trim()} (
                            {linkedLead.empresa || 'Particular'})
                          </span>
                          <ExternalLink size={10} />
                        </button>
                      ) : task.leadNombre ? (
                        <span className="flex items-center gap-1 font-medium text-slate-700">
                          <Building size={12} />
                          <span>
                            {task.leadNombre}
                            {task.leadEmpresa ? ` (${task.leadEmpresa})` : ''}
                          </span>
                        </span>
                      ) : null}

                      {/* Date and Time */}
                      <span className="flex items-center gap-1 text-slate-500">
                        <Calendar size={12} />
                        <span>
                          {taskDue || 'Sin fecha'}
                          {task.dueTime ? ` a las ${task.dueTime}` : ''}
                        </span>
                      </span>

                      {/* Assigned Seller (lightweight click-to-edit selector for Admins) */}
                      {isAdmin ? (
                        editingAssigneeTaskId === task.id ? (
                          <div className="inline-flex items-center gap-1 bg-blue-50 border border-blue-300 rounded-md px-2 py-0.5">
                            <UserCheck size={11} className="text-blue-600 shrink-0" />
                            <select
                              autoFocus
                              value={ownerId}
                              onBlur={() => setEditingAssigneeTaskId(null)}
                              onChange={e => handleReassignTask(task, e.target.value)}
                              className="bg-transparent text-[11px] font-bold text-blue-900 outline-none cursor-pointer"
                              title="Cambiar responsable de la tarea"
                            >
                              {safeUsers.map(u => (
                                <option key={u.id} value={u.id}>
                                  {u.name || 'Asesor'}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingAssigneeTaskId(task.id)}
                            className="inline-flex items-center gap-1 bg-blue-50/80 hover:bg-blue-100 border border-blue-200 rounded-md px-2 py-0.5 text-[11px] font-bold text-blue-900 cursor-pointer transition-colors"
                            title="Haz clic para reasignar responsable"
                          >
                            <UserCheck size={11} className="text-blue-600 shrink-0" />
                            <span>{assigneeLabel}</span>
                            <ChevronDown size={11} className="text-blue-500 shrink-0" />
                          </button>
                        )
                      ) : (
                        <span className="flex items-center gap-1 text-blue-700 font-semibold bg-blue-50 px-2 py-0.5 rounded-md">
                          <UserCheck size={12} />
                          <span>{assigneeLabel}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 self-end sm:self-center">
                  {!task.completed && taskDue !== todayStr && (
                    <button
                      type="button"
                      onClick={() => handleRescheduleTaskToday(task)}
                      className="px-2 py-1 text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
                      title="Agendar esta tarea para el día de hoy"
                    >
                      <span>Agendar Hoy</span>
                    </button>
                  )}

                  {linkedLead?.telefono && (
                    <a
                      href={`tel:${linkedLead.telefono}`}
                      className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                      title={`Llamar a ${linkedLead.telefono}`}
                    >
                      <Phone size={15} />
                    </a>
                  )}

                  {linkedLead?.email && (
                    <a
                      href={`mailto:${linkedLead.email}`}
                      className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      title={`Enviar email a ${linkedLead.email}`}
                    >
                      <Mail size={15} />
                    </a>
                  )}

                  {linkedLead && (
                    <button
                      type="button"
                      onClick={() => onOpenLead(linkedLead)}
                      className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <span>Ver Cliente</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setTaskToDelete(task)}
                    className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    title="Eliminar tarea"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* New Task Modal */}
      {isNewTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setIsNewTaskModalOpen(false)}
          />

          <form
            onSubmit={handleCreateTask}
            className="relative bg-white w-full max-w-lg rounded-2xl shadow-xl p-6 space-y-4"
          >
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">Nueva Tarea de Seguimiento</h2>
              <button
                type="button"
                onClick={() => setIsNewTaskModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg font-medium">
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Título / Acción *</label>
              <input
                id="task-input-title"
                type="text"
                required
                placeholder="Ej: Llamar para confirmar recepción de propuesta"
                value={newTaskTitle}
                onChange={e => setNewTaskTitle(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cliente / Lead Vinculado</label>
              <select
                id="task-select-lead"
                value={newTaskLeadId}
                onChange={e => {
                  const val = e.target.value;
                  setNewTaskLeadId(val);
                  if (val) {
                    const selLead = leadById.get(String(val).trim());
                    const leadOwner = getEffectiveLeadOwnerId(selLead, safeUsers);
                    if (leadOwner) {
                      setNewTaskAssignedTo(leadOwner);
                    }
                  }
                }}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
              >
                <option value="">Seleccionar un cliente o lead (opcional)...</option>
                {safeLeads.map(l => (
                  <option key={l.id} value={l.id}>
                    {`${l.nombre || ''} ${l.apellido || ''}`.trim()} - {l.empresa || 'Particular'} ({l.pais || 'S/P'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha de Vencimiento *</label>
                <input
                  id="task-input-date"
                  type="date"
                  required
                  value={newTaskDueDate}
                  onChange={e => setNewTaskDueDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Hora (Opcional)</label>
                <input
                  id="task-input-time"
                  type="time"
                  value={newTaskDueTime}
                  onChange={e => setNewTaskDueTime(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Prioridad</label>
                <select
                  id="task-select-priority"
                  value={newTaskPriority}
                  onChange={e => setNewTaskPriority(e.target.value as Priority)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
                >
                  <option value="high">Alta (Urgente)</option>
                  <option value="medium">Media</option>
                  <option value="low">Baja</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Asignar a Asesor Comercial</label>
                {newTaskLeadId ? (
                  <div
                    className="w-full border border-blue-200 bg-blue-50/70 rounded-lg px-3 py-2 text-sm font-semibold text-blue-900 truncate"
                    title="Las tareas vinculadas a un cliente se asignan automáticamente al asesor propietario de ese cliente"
                  >
                    <span>
                      {(() => {
                        const selLead = leadById.get(String(newTaskLeadId).trim());
                        const ownerId = getEffectiveLeadOwnerId(selLead, safeUsers);
                        return findUserByCanonicalId(ownerId, safeUsers)?.name || currentUser?.name || 'Asesor';
                      })()}
                    </span>
                  </div>
                ) : isAdmin ? (
                  <select
                    id="task-select-seller"
                    value={newTaskAssignedTo}
                    onChange={e => setNewTaskAssignedTo(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
                  >
                    {safeUsers.map(u => (
                      <option key={u.id} value={u.id}>
                        {`${u.name || 'Asesor'} (${u.role === 'admin' ? 'Admin' : 'Asesor'})`}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700">
                    <span>{currentUser?.name || 'Asesor'}</span>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notas / Instrucciones Adicionales</label>
              <textarea
                id="task-textarea-desc"
                rows={3}
                placeholder="Detalles sobre lo que se debe acordar o solicitar en este seguimiento..."
                value={newTaskDesc}
                onChange={e => setNewTaskDesc(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none resize-none focus:border-blue-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsNewTaskModalOpen(false)}
                className="px-4 py-2 text-slate-600 font-medium text-sm hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <span>Cancelar</span>
              </button>
              <button
                id="btn-submit-new-task"
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-blue-600 text-white font-medium text-sm hover:bg-blue-700 rounded-lg transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <span>{isSubmitting ? 'Guardando...' : 'Crear Tarea'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Task Modal */}
      {taskToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setTaskToDelete(null)}
          />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Eliminar Tarea</h3>
                <p className="text-xs text-slate-600 mt-1">
                  <span>¿Deseas eliminar permanentemente la tarea </span>
                  <span className="font-semibold text-slate-900">{`"${taskToDelete.title}"`}</span>
                  <span>?</span>
                </p>
                <p className="text-[11px] text-rose-600 mt-1">Esta acción no se puede deshacer.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setTaskToDelete(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span>Cancelar</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const deletedTitle = taskToDelete.title;
                  await onDeleteTask(taskToDelete.id);
                  setTaskToDelete(null);
                  showTaskFeedback(`Tarea "${deletedTitle}" eliminada.`);
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Sí, eliminar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
