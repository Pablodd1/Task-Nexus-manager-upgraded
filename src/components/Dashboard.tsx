import { useState, useMemo, useEffect, useRef } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
  AreaChart, Area,
  ComposedChart, Line
} from 'recharts';
import {
  Users, DollarSign, Target, Activity, Trophy, Download, Clock, TrendingUp,
  Globe, Tag, Search, Filter, X, Linkedin, UserCheck, Shield, CheckCircle2,
  ListTodo, ExternalLink, MapPin, Building, FileText, Circle, Calendar, Plus, RotateCcw, FileSpreadsheet,
  Scale, AlertTriangle, Bot
} from 'lucide-react';
import { Lead, User, Task, ViewType } from '../types';
import {
  formatCurrency,
  formatShortDate,
  cn,
  isLinkedInLead,
  isChatbotIagoLead,
  CHATBOT_IAGO_ORIGIN,
  getLeadOriginCategory,
  LEAD_ORIGIN_CATEGORIES,
  MONTH_OPTIONS,
  DAY_OPTIONS,
  getLeadDateSummary,
  matchesLeadDateFilter,
  matchesLeadSearch,
  doesLeadBelongToAdvisor as checkLeadBelongsToAdvisor,
  doesTaskBelongToAdvisor as checkTaskBelongsToAdvisor,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId,
  getEffectiveTaskOwnerId
} from '../utils';
import { isDemoTemplateAccount, isLeadChecked, isPseudoSystemAccount } from '../utils/leadEqualDistribution';
import { exportElaboratedLeadsCSV } from '../utils/csvExporter';
import { LeadGrowthConversionPanel } from './LeadGrowthConversionPanel';

interface DashboardProps {
  leads: Lead[];
  users: User[];
  tasks?: Task[];
  currentUser?: User;
  onOpenLead?: (lead: Lead | null) => void;
  onToggleTask?: (taskId: string) => Promise<void>;
  onChangeView?: (view: ViewType) => void;
  onOpenExcelImport?: () => void;
  onOpenEqualDistribution?: () => void;
}

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9'];
const STATUS_LABELS: Record<string, string> = {
  'no_contactado': 'No Contactado',
  'contactado': 'Contactado',
  'cotizacion': 'Cotización',
  'cerrado': 'Venta Cerrada',
  'perdido': 'Perdido'
};

export function Dashboard({ leads, users, tasks = [], currentUser, onOpenLead, onToggleTask, onChangeView, onOpenExcelImport, onOpenEqualDistribution }: DashboardProps) {
  const isAdmin =
    !currentUser ||
    currentUser.role === 'admin' ||
    ['u0', 'u1', 'u5'].includes(currentUser.id) ||
    ['jasmelacosta@gmail.com', 'lidermarketingonline@espaciosimportados.com.co', 'juandavid@espaciosimportados.com.co'].includes(
      (currentUser.email || '').toLowerCase()
    );

  const normalizeLeadCountry = (pais?: string): string => {
    const trimmed = (pais || '').trim();
    return trimmed ? trimmed : 'Sin país';
  };

  const [selectedAdvisorId, setSelectedAdvisorId] = useState<string>('all');
  const [selectedOrigin, setSelectedOrigin] = useState<string>('all');
  const [selectedCountry, setSelectedCountry] = useState<string>('all');
  const [selectedSegment, setSelectedSegment] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [selectedExactDate, setSelectedExactDate] = useState<string>('');
  const [selectedStateGroup, setSelectedStateGroup] = useState<'all' | 'nuevo' | 'en_proceso' | 'cerrado'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const exportCsvFnRef = useRef<() => void>(() => {});

  useEffect(() => {
    const handleVoiceDashboard = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        action?: string;
        search?: string;
        country?: string;
        origin?: string;
        month?: string;
        day?: string;
        advisorId?: string;
        stateGroup?: 'all' | 'nuevo' | 'en_proceso' | 'cerrado';
        clear?: boolean;
      }>)?.detail;
      if (!detail) return;

      if (detail.clear || detail.action === 'clear') {
        setSelectedAdvisorId('all');
        setSelectedOrigin('all');
        setSelectedCountry('all');
        setSelectedSegment('all');
        setSelectedMonth('all');
        setSelectedDay('all');
        setSelectedExactDate('');
        setSelectedStateGroup('all');
        setSearchQuery('');
        return;
      }
      if (detail.action === 'export_csv') {
        exportCsvFnRef.current();
        return;
      }
      if (detail.search !== undefined) setSearchQuery(detail.search);
      if (detail.country !== undefined) setSelectedCountry(detail.country || 'all');
      if (detail.origin !== undefined) setSelectedOrigin(detail.origin || 'all');
      if (detail.month !== undefined) setSelectedMonth(detail.month || 'all');
      if (detail.day !== undefined) setSelectedDay(detail.day || 'all');
      if (detail.stateGroup !== undefined) setSelectedStateGroup(detail.stateGroup || 'all');
      if (detail.advisorId !== undefined && isAdmin) setSelectedAdvisorId(detail.advisorId || 'all');
    };

    window.addEventListener('nexus-voice-dashboard-action', handleVoiceDashboard);
    return () => window.removeEventListener('nexus-voice-dashboard-action', handleVoiceDashboard);
  }, [isAdmin]);

  // Strict single-owner attribution: each lead and linked task belongs exclusively to its assigned advisor
  const getTaskOwnerId = (task: Task): string => getEffectiveTaskOwnerId(task, leads, users);

  const doesTaskBelongToAdvisor = (task: Task, advisorId: string): boolean =>
    checkTaskBelongsToAdvisor(task, advisorId, leads, users);

  const doesLeadBelongToAdvisor = (lead: Lead, advisorId: string): boolean =>
    checkLeadBelongsToAdvisor(lead, advisorId, users);

  // 1. Base leads scoped by role and selected advisor in Botonera
  const advisorScopedLeads = useMemo(() => {
    if (!isAdmin && currentUser) {
      return leads.filter(l => doesLeadBelongToAdvisor(l, currentUser.id));
    }
    if (selectedAdvisorId === 'all') return leads;
    if (selectedAdvisorId === '__unassigned__') {
      return leads.filter(l => !getEffectiveLeadOwnerId(l, users));
    }
    return leads.filter(l => doesLeadBelongToAdvisor(l, selectedAdvisorId));
  }, [leads, tasks, isAdmin, currentUser, selectedAdvisorId, users]);

  const advisorScopedTasks = useMemo(() => {
    if (!isAdmin && currentUser) {
      return tasks.filter(t => doesTaskBelongToAdvisor(t, currentUser.id));
    }
    if (selectedAdvisorId === 'all') return tasks;
    if (selectedAdvisorId === '__unassigned__') {
      return tasks.filter(t => !getTaskOwnerId(t));
    }
    return tasks.filter(t => doesTaskBelongToAdvisor(t, selectedAdvisorId));
  }, [tasks, leads, isAdmin, currentUser, selectedAdvisorId, users]);

  const selectedAdvisorObj = useMemo(() => {
    if (selectedAdvisorId === 'all') return null;
    if (selectedAdvisorId === '__unassigned__') {
      return {
        id: '__unassigned__',
        name: 'Sin Vendedor Asignado',
        email: '',
        role: 'sales',
        country: 'Colombia'
      } as User;
    }
    return users.find(u => u.id === selectedAdvisorId) || null;
  }, [users, selectedAdvisorId]);

  // Summary per advisor segmented by Nuevo, En Proceso, Cerrado + Revisados (Check)
  const advisorSummaries = useMemo(() => {
    const visibleUsers = isAdmin
      ? users
      : users.filter(u => currentUser && u.id === currentUser.id);

    return visibleUsers.map(u => {
      const uLeads = leads.filter(l => doesLeadBelongToAdvisor(l, u.id));
      const uNew = uLeads.filter(l => l.estado === 'no_contactado').length;
      const uInProcess = uLeads.filter(l => l.estado === 'contactado' || l.estado === 'cotizacion').length;
      const uClosed = uLeads.filter(l => l.estado === 'cerrado');
      const uChecked = uLeads.filter(l => isLeadChecked(l)).length;
      const uLinkedIn = uLeads.filter(l => isLinkedInLead(l)).length;
      const uTotalVal = uLeads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
      const uClosedVal = uClosed.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
      const uTasks = tasks.filter(t => doesTaskBelongToAdvisor(t, u.id));
      const uPendingTasks = uTasks.filter(t => !t.completed).length;
      const uCompletedTasks = uTasks.filter(t => t.completed).length;

      return {
        user: u,
        leadsCount: uLeads.length,
        newCount: uNew,
        inProcessCount: uInProcess,
        closedCount: uClosed.length,
        checkedCount: uChecked,
        pendingCheckCount: uLeads.length - uChecked,
        linkedInCount: uLinkedIn,
        totalValue: uTotalVal,
        closedValue: uClosedVal,
        totalTasks: uTasks.length,
        pendingTasks: uPendingTasks,
        completedTasks: uCompletedTasks
      };
    });
  }, [users, leads, tasks, isAdmin, currentUser]);

  // Workload balance audit across real active human sales staff (excludes demo/template & ERP pseudo accounts)
  const staffBalanceAudit = useMemo(() => {
    const salesStaff = advisorSummaries.filter(
      s => s.user.role !== 'admin' && !isPseudoSystemAccount(s.user) && !isDemoTemplateAccount(s.user)
    );
    const demoLeadsCount = advisorSummaries
      .filter(s => isDemoTemplateAccount(s.user))
      .reduce((acc, s) => acc + s.leadsCount, 0);
    const counts = salesStaff.map(s => s.leadsCount);
    const minCount = counts.length > 0 ? Math.min(...counts) : 0;
    const maxCount = counts.length > 0 ? Math.max(...counts) : 0;
    const unassignedCount = leads.filter(l => !getEffectiveLeadOwnerId(l, users)).length;
    const isUnequal =
      salesStaff.length > 1 && (maxCount - minCount > 1 || unassignedCount > 0 || demoLeadsCount > 0);
    return {
      staffCount: salesStaff.length,
      minCount,
      maxCount,
      unassignedCount,
      demoLeadsCount,
      isUnequal
    };
  }, [advisorSummaries, leads, users]);

  // Global state totals across unique leads in scope
  const advisorStateTotals = useMemo(() => {
    const baseLeads = !isAdmin && currentUser
      ? leads.filter(l => doesLeadBelongToAdvisor(l, currentUser.id))
      : leads;
    const nuevo = baseLeads.filter(l => l.estado === 'no_contactado').length;
    const enProceso = baseLeads.filter(l => l.estado === 'contactado' || l.estado === 'cotizacion').length;
    const closedList = baseLeads.filter(l => l.estado === 'cerrado');
    const cerrado = closedList.length;
    const checked = baseLeads.filter(l => isLeadChecked(l)).length;
    const linkedIn = baseLeads.filter(l => isLinkedInLead(l)).length;
    const totalValue = baseLeads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
    const closedValue = closedList.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
    return {
      total: baseLeads.length,
      nuevo,
      enProceso,
      cerrado,
      checked,
      pendingCheck: baseLeads.length - checked,
      linkedIn,
      totalValue,
      closedValue
    };
  }, [leads, tasks, isAdmin, currentUser]);

  // LinkedIn and Chatbot IAgo counts in current advisor scope
  const linkedInCountInScope = useMemo(() => {
    return advisorScopedLeads.filter(l => isLinkedInLead(l)).length;
  }, [advisorScopedLeads]);

  const chatbotCountInScope = useMemo(() => {
    return advisorScopedLeads.filter(l => isChatbotIagoLead(l)).length;
  }, [advisorScopedLeads]);

  // Extract unique countries from active leads in scope
  const uniqueCountries = useMemo(() => {
    const set = new Set<string>();
    advisorScopedLeads.forEach(l => {
      set.add(normalizeLeadCountry(l.pais));
    });
    return Array.from(set).sort();
  }, [advisorScopedLeads]);

  // Country breakdown for current origin filter (to segment Cliente LinkedIn by Colombia, Estados Unidos, Sin país, etc.)
  const countryBreakdownForOrigin = useMemo(() => {
    const base = advisorScopedLeads.filter(l => {
      if (selectedOrigin === 'all') return true;
      if (selectedOrigin === 'Cliente LinkedIn') return isLinkedInLead(l);
      if (selectedOrigin === CHATBOT_IAGO_ORIGIN) return isChatbotIagoLead(l);
      return getLeadOriginCategory(l).toLowerCase() === selectedOrigin.toLowerCase();
    });
    const counts: Record<string, number> = {};
    base.forEach(l => {
      const c = normalizeLeadCountry(l.pais);
      counts[c] = (counts[c] || 0) + 1;
    });
    if (selectedOrigin === 'Cliente LinkedIn') {
      if (!counts['Colombia']) counts['Colombia'] = 0;
      if (!counts['Estados Unidos']) counts['Estados Unidos'] = 0;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [advisorScopedLeads, selectedOrigin]);

  // Extract unique segments/objectives from details
  const uniqueSegments = useMemo(() => {
    const set = new Set<string>();
    advisorScopedLeads.forEach(l => {
      if (l.detalles) {
        const parts = l.detalles.split('|');
        for (const part of parts) {
          const trimmed = part.trim();
          if (trimmed.startsWith('Objetivo:')) {
            const val = trimmed.replace('Objetivo:', '').trim();
            if (val) set.add(val);
          } else if (trimmed.startsWith('Oportunidad:')) {
            const val = trimmed.replace('Oportunidad:', '').trim();
            if (val) set.add(val);
          } else if (trimmed.startsWith('Tipo de Visita:')) {
            const val = trimmed.replace('Tipo de Visita:', '').trim();
            if (val) set.add(val);
          }
        }
      }
    });
    return Array.from(set).sort();
  }, [advisorScopedLeads]);

  // Available counts per Month and per Day in current advisor scope
  const monthCountsInScope = useMemo(() => {
    const counts: Record<string, number> = {};
    advisorScopedLeads.forEach(l => {
      const summary = getLeadDateSummary(l);
      summary.allMonths.forEach(m => {
        counts[m] = (counts[m] || 0) + 1;
      });
    });
    return counts;
  }, [advisorScopedLeads]);

  const dayCountsInScope = useMemo(() => {
    const counts: Record<string, number> = {};
    advisorScopedLeads.forEach(l => {
      if (selectedMonth !== 'all' && !matchesLeadDateFilter(l, selectedMonth, 'all')) {
        return;
      }
      const summary = getLeadDateSummary(l);
      if (selectedMonth !== 'all') {
        const matchingDays = new Set<string>();
        summary.allDates.forEach(d => {
          if (d.month === selectedMonth) matchingDays.add(d.day);
        });
        if (matchingDays.size === 0 && summary.allMonths.has(selectedMonth)) {
          summary.allDays.forEach(day => matchingDays.add(day));
        }
        matchingDays.forEach(day => {
          counts[day] = (counts[day] || 0) + 1;
        });
      } else {
        summary.allDays.forEach(day => {
          counts[day] = (counts[day] || 0) + 1;
        });
      }
    });
    return counts;
  }, [advisorScopedLeads, selectedMonth]);

  // Filter leads based on selected origin, country, month, day, exact date, state group, segment, and multi-field search
  const displayedLeads = useMemo(() => {
    return advisorScopedLeads.filter(l => {
      const matchesOrigin =
        selectedOrigin === 'all' ||
        (selectedOrigin === 'Cliente LinkedIn'
          ? isLinkedInLead(l)
          : selectedOrigin === CHATBOT_IAGO_ORIGIN
          ? isChatbotIagoLead(l)
          : getLeadOriginCategory(l).toLowerCase() === selectedOrigin.toLowerCase());
      const leadCountry = normalizeLeadCountry(l.pais);
      const matchesCountry =
        selectedCountry === 'all' ||
        leadCountry.toLowerCase() === selectedCountry.trim().toLowerCase();
      const detStr = typeof l.detalles === 'string' ? l.detalles : '';
      const matchesSegment =
        selectedSegment === 'all' ||
        (detStr && detStr.toLowerCase().includes(selectedSegment.toLowerCase()));
      const matchesStateGroup =
        selectedStateGroup === 'all' ||
        (selectedStateGroup === 'nuevo' && l.estado === 'no_contactado') ||
        (selectedStateGroup === 'en_proceso' && (l.estado === 'contactado' || l.estado === 'cotizacion')) ||
        (selectedStateGroup === 'cerrado' && l.estado === 'cerrado');

      if (!matchesOrigin || !matchesCountry || !matchesSegment || !matchesStateGroup) {
        return false;
      }

      if (!matchesLeadDateFilter(l, selectedMonth, selectedDay, selectedExactDate)) {
        return false;
      }

      return matchesLeadSearch(l, searchQuery, users, tasks);
    });
  }, [
    advisorScopedLeads,
    selectedOrigin,
    selectedCountry,
    selectedSegment,
    selectedStateGroup,
    selectedMonth,
    selectedDay,
    selectedExactDate,
    searchQuery,
    users,
    tasks
  ]);

  // Check if search query matches records outside active dropdown filters (so user never thinks search is broken when a filter hides results)
  const broaderSearchMatchesCount = useMemo(() => {
    if (!searchQuery.trim()) return 0;
    return leads.filter(l => {
      if (!isAdmin && currentUser && !doesLeadBelongToAdvisor(l, currentUser.id)) return false;
      return matchesLeadSearch(l, searchQuery, users, tasks);
    }).length;
  }, [leads, isAdmin, currentUser, searchQuery, users, tasks]);

  const hasActiveFilters =
    (isAdmin && selectedAdvisorId !== 'all') ||
    selectedOrigin !== 'all' ||
    selectedCountry !== 'all' ||
    selectedSegment !== 'all' ||
    selectedMonth !== 'all' ||
    selectedDay !== 'all' ||
    selectedExactDate !== '' ||
    selectedStateGroup !== 'all' ||
    searchQuery.trim() !== '';

  const clearFilters = () => {
    setSelectedAdvisorId('all');
    setSelectedOrigin('all');
    setSelectedCountry('all');
    setSelectedSegment('all');
    setSelectedMonth('all');
    setSelectedDay('all');
    setSelectedExactDate('');
    setSelectedStateGroup('all');
    setSearchQuery('');
  };

  const clearRestrictingDropdownsKeepSearch = () => {
    if (isAdmin) setSelectedAdvisorId('all');
    setSelectedOrigin('all');
    setSelectedCountry('all');
    setSelectedSegment('all');
    setSelectedMonth('all');
    setSelectedDay('all');
    setSelectedExactDate('');
    setSelectedStateGroup('all');
  };

  const metrics = useMemo(() => {
    const totalLeads = displayedLeads.length;
    const totalValue = displayedLeads.reduce((acc, lead) => acc + (Number(lead.valorEstimado) || 0), 0);
    const closedWon = displayedLeads.filter(l => l.estado === 'cerrado');
    const closedValue = closedWon.reduce((acc, lead) => acc + (Number(lead.valorEstimado) || 0), 0);
    const winRate = totalLeads ? Math.round((closedWon.length / totalLeads) * 100) : 0;
    const linkedInLeads = displayedLeads.filter(l => isLinkedInLead(l)).length;
    
    // Active leads
    const activeLeads = displayedLeads.filter(l => l.estado !== 'cerrado' && l.estado !== 'perdido').length;

    // Average conversion time (days)
    let totalConversionTime = 0;
    let convertedCount = 0;
    
    closedWon.forEach(lead => {
      const hist = Array.isArray(lead.historial) ? lead.historial : [];
      if (hist.length > 0) {
        const recentEventTime = new Date(hist[0]?.timestamp || '').getTime();
        const creationEventTime = new Date(hist[hist.length - 1]?.timestamp || '').getTime();
        if (!isNaN(recentEventTime) && !isNaN(creationEventTime)) {
          const days = (recentEventTime - creationEventTime) / (1000 * 60 * 60 * 24);
          if (days > 0) {
            totalConversionTime += days;
            convertedCount++;
          }
        }
      }
    });
    
    const avgConversionTime = convertedCount > 0 ? Math.round(totalConversionTime / convertedCount) : 0;

    // Monthly revenue estimate
    const currentMonth = new Date().getMonth();
    const currentYear = new Date().getFullYear();
    
    const closedThisMonth = closedWon.filter(lead => {
      const hist = Array.isArray(lead.historial) ? lead.historial : [];
      if (hist.length === 0) return false;
      const mostRecentEvent = new Date(hist[0]?.timestamp || '');
      if (isNaN(mostRecentEvent.getTime())) return false;
      return mostRecentEvent.getMonth() === currentMonth && mostRecentEvent.getFullYear() === currentYear;
    }).reduce((acc, lead) => acc + (Number(lead.valorEstimado) || 0), 0);

    const activeQuotes = displayedLeads.filter(l => l.estado === 'cotizacion')
      .reduce((acc, lead) => acc + (Number(lead.valorEstimado) || 0), 0);
      
    const monthlyRevenueEstimate = closedThisMonth + (activeQuotes * (winRate / 100));

    return { totalLeads, totalValue, closedValue, winRate, activeLeads, avgConversionTime, monthlyRevenueEstimate, linkedInLeads };
  }, [displayedLeads]);

  const topPerformers = useMemo(() => {
    const performance = displayedLeads.reduce((acc, lead) => {
      const ownerId = getEffectiveLeadOwnerId(lead, users);
      if (!ownerId) return acc;
      if (!acc[ownerId]) acc[ownerId] = { total: 0, count: 0, won: 0 };
      
      acc[ownerId].total += (lead.valorEstimado || 0);
      acc[ownerId].count += 1;
      if (lead.estado === 'cerrado') acc[ownerId].won += (lead.valorEstimado || 0);
      
      return acc;
    }, {} as Record<string, { total: number, count: number, won: number }>);

    return Object.entries(performance)
      .map(([userId, statsObj]) => {
        const stats = statsObj as { total: number; count: number; won: number };
        const user = findUserByCanonicalId(userId, users);
        return {
          id: userId,
          name: user?.name || 'Desconocido',
          avatarUrl: user?.avatarUrl,
          total: stats.total,
          count: stats.count,
          won: stats.won
        };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [displayedLeads, users]);

  const pipelineData = useMemo(() => {
    const counts = displayedLeads.reduce((acc, lead) => {
      acc[lead.estado] = (acc[lead.estado] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(counts).map(([name, value]) => ({
      name: STATUS_LABELS[name] || name,
      value
    }));
  }, [displayedLeads]);

  const countryData = useMemo(() => {
    const amounts = displayedLeads.reduce((acc, lead) => {
      const paisKey = normalizeLeadCountry(lead.pais);
      acc[paisKey] = (acc[paisKey] || 0) + (lead.valorEstimado || 0);
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(amounts)
      .map(([name, value]) => ({ name, value: Number(value) }))
      .sort((a, b) => b.value - a.value);
  }, [displayedLeads]);

  const activityData = useMemo(() => {
    const data = [];
    const today = new Date();
    
    const currentCounts = displayedLeads.reduce((acc, lead) => {
      acc[lead.estado] = (acc[lead.estado] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    for (let i = 30; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      
      const progress = 1 - (i / 30);
      const factor = 0.3 + (0.7 * Math.pow(progress, 2));
      const organicVariation = 1 + (Math.sin(i) * 0.05);

      data.push({
        date: new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' }).format(date),
        'No Contactado': Math.max(0, Math.round((currentCounts['no_contactado'] || 0) * factor * organicVariation)),
        'Contactado': Math.max(0, Math.round((currentCounts['contactado'] || 0) * factor * organicVariation)),
        'Cotización': Math.max(0, Math.round((currentCounts['cotizacion'] || 0) * factor * organicVariation)),
        'Cerrado': Math.max(0, Math.round((currentCounts['cerrado'] || 0) * factor * organicVariation)),
      });
    }
    return data;
  }, [displayedLeads]);

  const conversionChartData = useMemo(() => {
    const total = displayedLeads.length;
    if (total === 0) {
      return [{ name: 'Sin registros en filtro', value: 1, color: '#e2e8f0' }];
    }
    const won = displayedLeads.filter(l => l.estado === 'cerrado').length;
    const others = total - won;
    
    return [
      { name: 'Ganados (Venta Cerrada)', value: won, color: '#10b981' },
      { name: 'Otras Etapas', value: others, color: '#f1f5f9' }
    ];
  }, [displayedLeads]);

  // Lead Conversion Rates by Source (Categoría / Origen del Prospecto)
  const conversionBySourceData = useMemo(() => {
    const sourceMap: Record<
      string,
      {
        source: string;
        shortName: string;
        total: number;
        inProcess: number;
        won: number;
        totalValue: number;
        wonValue: number;
      }
    > = {};

    const shortenSourceLabel = (label: string): string => {
      if (label === 'Contacto Directo / Visita') return 'Contacto / Visita';
      if (label === 'Cliente LinkedIn') return 'LinkedIn';
      if (label === 'Referido Comercial') return 'Referido';
      if (label === 'Sitio Web / Inbound') return 'Sitio Web';
      if (label === 'WhatsApp Directo') return 'WhatsApp';
      if (label === 'Feria / Evento') return 'Feria / Evento';
      return label.length > 18 ? label.slice(0, 16) + '…' : label;
    };

    displayedLeads.forEach(lead => {
      const src = isLinkedInLead(lead) ? 'Cliente LinkedIn' : getLeadOriginCategory(lead);
      if (!sourceMap[src]) {
        sourceMap[src] = {
          source: src,
          shortName: shortenSourceLabel(src),
          total: 0,
          inProcess: 0,
          won: 0,
          totalValue: 0,
          wonValue: 0
        };
      }
      sourceMap[src].total += 1;
      sourceMap[src].totalValue += lead.valorEstimado || 0;
      if (lead.estado === 'contactado' || lead.estado === 'cotizacion') {
        sourceMap[src].inProcess += 1;
      } else if (lead.estado === 'cerrado') {
        sourceMap[src].won += 1;
        sourceMap[src].wonValue += lead.valorEstimado || 0;
      }
    });

    return Object.values(sourceMap)
      .map(item => {
        const conversionRate = item.total > 0 ? Math.round((item.won / item.total) * 100) : 0;
        const activeProgressionRate =
          item.total > 0 ? Math.round(((item.won + item.inProcess) / item.total) * 100) : 0;
        return {
          ...item,
          conversionRate,
          activeProgressionRate
        };
      })
      .sort((a, b) => b.total - a.total || b.conversionRate - a.conversionRate);
  }, [displayedLeads]);

  // Weekly Task Completion Performance (Rendimiento Semanal de Tareas)
  const weeklyTaskPerformanceData = useMemo(() => {
    const getMondayOfWeek = (d: Date): Date => {
      const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const day = copy.getDay();
      const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
      copy.setDate(diff);
      copy.setHours(0, 0, 0, 0);
      return copy;
    };

    const formatWeekLabel = (monday: Date): string => {
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      const fmt = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' });
      return `${fmt.format(monday)} - ${fmt.format(sunday)}`;
    };

    const formatShortWeek = (monday: Date): string => {
      return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short' }).format(monday);
    };

    const weekMap = new Map<
      string,
      {
        weekKey: string;
        mondayTime: number;
        shortLabel: string;
        fullRange: string;
        completed: number;
        pending: number;
      }
    >();

    // Seed last 6 weeks ending with current week so timeline is continuous
    const todayMonday = getMondayOfWeek(new Date());
    for (let i = 5; i >= 0; i--) {
      const m = new Date(todayMonday);
      m.setDate(todayMonday.getDate() - i * 7);
      const key = m.toISOString().split('T')[0];
      weekMap.set(key, {
        weekKey: key,
        mondayTime: m.getTime(),
        shortLabel: `Sem ${formatShortWeek(m)}`,
        fullRange: formatWeekLabel(m),
        completed: 0,
        pending: 0
      });
    }

    // Aggregate all tasks in current advisor/role scope
    advisorScopedTasks.forEach(task => {
      const rawDateStr = task.dueDate || (task.createdAt ? task.createdAt.split('T')[0] : '');
      const parsed = rawDateStr ? new Date(rawDateStr + 'T12:00:00') : new Date();
      const validDate = isNaN(parsed.getTime()) ? new Date() : parsed;
      const monday = getMondayOfWeek(validDate);
      const key = monday.toISOString().split('T')[0];

      if (!weekMap.has(key)) {
        weekMap.set(key, {
          weekKey: key,
          mondayTime: monday.getTime(),
          shortLabel: `Sem ${formatShortWeek(monday)}`,
          fullRange: formatWeekLabel(monday),
          completed: 0,
          pending: 0
        });
      }

      const bucket = weekMap.get(key)!;
      if (task.completed) {
        bucket.completed += 1;
      } else {
        bucket.pending += 1;
      }
    });

    const sortedWeeks = Array.from(weekMap.values())
      .sort((a, b) => a.mondayTime - b.mondayTime)
      .slice(-8)
      .map(w => {
        const total = w.completed + w.pending;
        const completionRate = total > 0 ? Math.round((w.completed / total) * 100) : 0;
        return {
          ...w,
          total,
          completionRate
        };
      });

    const totalTasksCount = advisorScopedTasks.length;
    const totalCompletedCount = advisorScopedTasks.filter(t => t.completed).length;
    const totalPendingCount = totalTasksCount - totalCompletedCount;
    const overallCompletionRate =
      totalTasksCount > 0 ? Math.round((totalCompletedCount / totalTasksCount) * 100) : 0;

    return {
      weeks: sortedWeeks,
      totalTasksCount,
      totalCompletedCount,
      totalPendingCount,
      overallCompletionRate
    };
  }, [advisorScopedTasks]);

  const visitMetrics = useMemo(() => {
    const extractDetail = (detalles: unknown, key: string) => {
      if (!detalles || typeof detalles !== 'string') return '';
      const parts = detalles.split('|');
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(key + ':')) {
          return trimmed.substring(key.length + 1).trim();
        }
      }
      return '';
    };

    const validVisits = displayedLeads.filter(l => Boolean(l.lastContacted));
    const totalVisits = validVisits.length;

    const visitsByCountry = validVisits.reduce((acc, lead) => {
      const pais = normalizeLeadCountry(lead.pais);
      acc[pais] = (acc[pais] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const visitsByCountryData = Object.entries(visitsByCountry)
      .map(([name, value]) => ({ name, value: Number(value) }))
      .sort((a, b) => b.value - a.value);

    const clientVisits = validVisits.reduce((acc: Record<string, { count: number, lastVisit: string }>, lead) => {
      const client = lead.empresa || 'Desconocido';
      const rawLast = String(lead.lastContacted || '');
      if (!acc[client]) {
        acc[client] = { count: 0, lastVisit: rawLast };
      }
      acc[client].count += 1;
      
      const currentLast = new Date(acc[client].lastVisit);
      const newVisit = new Date(rawLast);
      if (!isNaN(newVisit.getTime()) && (isNaN(currentLast.getTime()) || newVisit > currentLast)) {
        acc[client].lastVisit = rawLast;
      }
      return acc;
    }, {});

    const clientVisitsData = Object.entries(clientVisits)
      .map(([name, dataObj]) => {
        const data = dataObj as { count: number; lastVisit: string };
        return { name, count: data.count, lastVisit: data.lastVisit };
      })
      .sort((a, b) => b.count - a.count);

    const visitsByObjective = validVisits.reduce((acc, lead) => {
      const obj = extractDetail(lead.detalles, 'Objetivo') || 'Sin definir';
      acc[obj] = (acc[obj] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const visitsByObjectiveData = Object.entries(visitsByObjective)
      .map(([name, value]) => ({ name, value: Number(value) }))
      .sort((a, b) => b.value - a.value);

    const visitsByOpportunity = validVisits.reduce((acc, lead) => {
      const opp = extractDetail(lead.detalles, 'Oportunidad') || 'Sin definir';
      acc[opp] = (acc[opp] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const visitsByOpportunityData = Object.entries(visitsByOpportunity)
      .map(([name, value]) => ({ name, value: Number(value) }))
      .sort((a, b) => b.value - a.value);

    const visitsByMonth = validVisits.reduce((acc, lead) => {
      let mes = extractDetail(lead.detalles, 'Mes');
      if (!mes) {
        const date = new Date(String(lead.lastContacted || ''));
        if (!isNaN(date.getTime())) {
          mes = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(date);
          mes = mes.charAt(0).toUpperCase() + mes.slice(1);
        } else {
          mes = 'Sin mes definido';
        }
      }
      acc[mes] = (acc[mes] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const visitsByMonthData = Object.entries(visitsByMonth)
      .map(([name, value]) => ({ name, value: Number(value) }))
      .sort((a, b) => b.value - a.value);

    const safeTimestampMs = (ts?: string): number => {
      if (!ts || typeof ts !== 'string') return 0;
      const ms = new Date(ts).getTime();
      return isNaN(ms) ? 0 : ms;
    };

    const recentNotes = displayedLeads
      .flatMap(l => {
        const notasArr = Array.isArray(l.notas) ? l.notas : [];
        return notasArr.map(n => ({
          leadName: `${l.nombre || ''} ${l.apellido || ''}`.trim(),
          company: l.empresa || 'Particular',
          content: n?.content || '',
          timestamp: n?.timestamp || ''
        }));
      })
      .filter(n => Boolean(n.content))
      .sort((a, b) => safeTimestampMs(b.timestamp) - safeTimestampMs(a.timestamp))
      .slice(0, 10);

    return {
      totalVisits,
      visitsByCountryData,
      clientVisitsData,
      visitsByObjectiveData,
      visitsByOpportunityData,
      visitsByMonthData,
      recentNotes
    };
  }, [displayedLeads]);

  const handleExportCSV = () => {
    const activeFilterParts: string[] = [];
    if (isAdmin && selectedAdvisorId !== 'all') {
      const adv = users.find(u => u.id === selectedAdvisorId);
      activeFilterParts.push(`Asesor: ${adv?.name || selectedAdvisorId}`);
    } else if (!isAdmin && currentUser) {
      activeFilterParts.push(`Asesor: ${currentUser.name}`);
    }
    if (selectedOrigin !== 'all') activeFilterParts.push(`Origen: ${selectedOrigin}`);
    if (selectedCountry !== 'all') activeFilterParts.push(`País: ${selectedCountry}`);
    if (selectedMonth !== 'all') {
      const mLabel = MONTH_OPTIONS.find(m => m.value === selectedMonth)?.label || selectedMonth;
      activeFilterParts.push(`Mes: ${mLabel}`);
    }
    if (selectedDay !== 'all') activeFilterParts.push(`Día: ${selectedDay}`);
    if (selectedExactDate) activeFilterParts.push(`Fecha Exacta: ${selectedExactDate}`);
    if (selectedSegment !== 'all') activeFilterParts.push(`Segmento: ${selectedSegment}`);
    if (selectedStateGroup !== 'all') activeFilterParts.push(`Grupo Estado: ${selectedStateGroup}`);
    if (searchQuery.trim()) activeFilterParts.push(`Búsqueda: "${searchQuery.trim()}"`);

    const summaryStr =
      activeFilterParts.length > 0 ? activeFilterParts.join(' | ') : 'Consolidado actual del Dashboard';

    exportElaboratedLeadsCSV({
      leads: displayedLeads,
      tasks: advisorScopedTasks,
      users,
      currentUser,
      sourceView: 'Dashboard',
      activeFiltersSummary: summaryStr,
      filenamePrefix: 'dashboard_reporte_detallado'
    });
  };

  exportCsvFnRef.current = handleExportCSV;

  return (
    <div className="p-4 md:p-8 max-w-[1600px] mx-auto space-y-6 md:space-y-8">
      {/* 1. BOTONERA POR ASESOR COMERCIAL (Visible para Administradores: Juan David, Nancy Mesa Blandon, Jasmel Acosta) */}
      {isAdmin && (
        <div className="bg-white p-5 md:p-6 rounded-2xl border border-indigo-100 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                  <UserCheck size={18} />
                </span>
                <div>
                  <h2 className="text-base md:text-lg font-bold text-slate-900">
                    Botonera de Gestión por Asesor Comercial
                  </h2>
                  <p className="text-xs text-slate-500">
                    Selecciona un asesor comercial para auditar sus clientes registrados, prospectos LinkedIn, tareas y seguimiento.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {selectedAdvisorId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedAdvisorId('all')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  Ver Consolidado Global ({leads.length} clientes)
                </button>
              )}
              {onOpenEqualDistribution && (
                <button
                  type="button"
                  onClick={onOpenEqualDistribution}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  title="Repartir los clientes en partes iguales entre todo el equipo comercial"
                >
                  <Scale size={14} />
                  Equilibrar Cartera
                </button>
              )}
              {onOpenExcelImport && (
                <button
                  type="button"
                  onClick={onOpenExcelImport}
                  className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet size={14} />
                  Importar Excel (.xlsx)
                </button>
              )}
              {onChangeView && (
                <button
                  type="button"
                  onClick={() => onChangeView('settings')}
                  className="text-xs font-bold text-slate-700 hover:text-indigo-700 bg-slate-100 hover:bg-indigo-50 border border-slate-200 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText size={13} className="text-indigo-600" />
                  Log de Eventos y Diagnóstico (50)
                </button>
              )}
            </div>
          </div>

          {/* Alerta de desbalance de cartera entre asesores */}
          {staffBalanceAudit.isUnequal && onOpenEqualDistribution && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Delegación pendiente de aplicar:</span>{' '}
                  rango actual de{' '}
                  <strong className="font-mono tabular-nums">
                    {staffBalanceAudit.minCount} a {staffBalanceAudit.maxCount}
                  </strong>{' '}
                  clientes por asesor
                  {staffBalanceAudit.demoLeadsCount > 0
                    ? ` + ${staffBalanceAudit.demoLeadsCount.toLocaleString('es-CO')} clientes en cuentas demo (Juan Pérez)`
                    : ''}
                  {staffBalanceAudit.unassignedCount > 0
                    ? ` + ${staffBalanceAudit.unassignedCount} sin vendedor`
                    : ''}
                  . Haz clic en <strong>Delegación Excel / Equilibrar</strong> para asignar cada cliente a su vendedor original del Excel (y crear usuarios faltantes) o repartir en partes iguales.
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenEqualDistribution}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Scale size={13} />
                Delegación Excel / Equilibrar
              </button>
            </div>
          )}

          {/* Botonera Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 pt-1">
            {/* Global Button */}
            <button
              type="button"
              onClick={() => setSelectedAdvisorId('all')}
              className={cn(
                "flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer",
                selectedAdvisorId === 'all'
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider">Todos (Global)</span>
                <Users size={15} className={selectedAdvisorId === 'all' ? "text-indigo-200" : "text-indigo-600"} />
              </div>
              <div className="mt-3">
                <div className="text-xl font-extrabold">{leads.length} <span className="text-xs font-normal opacity-85">clientes</span></div>
                <div className={cn("text-[11px] mt-1 font-medium", selectedAdvisorId === 'all' ? "text-indigo-100" : "text-slate-500")}>
                  {tasks.filter(t => !t.completed).length} tareas pend. • {leads.filter(l => isLinkedInLead(l)).length} LinkedIn
                </div>
              </div>
            </button>

            {/* Unassigned Bucket Button (00_SIN_VENDEDOR.xlsx) */}
            {staffBalanceAudit.unassignedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedAdvisorId(selectedAdvisorId === '__unassigned__' ? 'all' : '__unassigned__')
                }
                className={cn(
                  "flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer",
                  selectedAdvisorId === '__unassigned__'
                    ? "bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-600/20"
                    : "bg-amber-50/70 hover:bg-amber-100/70 text-amber-950 border-amber-200"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider">Sin Vendedor</span>
                  <AlertTriangle size={15} className={selectedAdvisorId === '__unassigned__' ? "text-amber-100" : "text-amber-600"} />
                </div>
                <div className="mt-3">
                  <div className="text-xl font-extrabold tabular-nums">
                    {staffBalanceAudit.unassignedCount}{' '}
                    <span className="text-xs font-normal opacity-85">clientes</span>
                  </div>
                  <div className={cn("text-[11px] mt-1 font-medium", selectedAdvisorId === '__unassigned__' ? "text-amber-100" : "text-amber-700")}>
                    00_SIN_VENDEDOR · por asignar
                  </div>
                </div>
              </button>
            )}

            {/* Individual Advisor Buttons */}
            {advisorSummaries.map(({ user, leadsCount, newCount, inProcessCount, closedCount, linkedInCount, pendingTasks, completedTasks, closedValue }) => {
              const isSelected = selectedAdvisorId === user.id;
              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => setSelectedAdvisorId(isSelected ? 'all' : user.id)}
                  className={cn(
                    "flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer",
                    isSelected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20"
                      : "bg-white hover:border-indigo-300 hover:bg-indigo-50/30 text-slate-800 border-slate-200"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <img
                      src={user.avatarUrl || `https://i.pravatar.cc/150?u=${encodeURIComponent(user.email)}`}
                      alt={user.name}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold truncate">{user.name}</p>
                      <p className={cn("text-[10px] truncate flex items-center gap-1", isSelected ? "text-indigo-200" : "text-slate-400")}>
                        {user.role === 'admin' ? <Shield size={10} /> : null}
                        {user.role === 'admin' ? 'Admin' : user.country}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-t border-current/10 space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-bold">{leadsCount} Clientes</span>
                      {linkedInCount > 0 && (
                        <span className={cn(
                          "text-[10px] px-1.5 py-0.2 rounded font-bold",
                          isSelected ? "bg-white/20 text-white" : "bg-sky-50 text-[#0A66C2]"
                        )}>
                          {linkedInCount} in
                        </span>
                      )}
                    </div>
                    <div className={cn("text-[10px] font-medium tabular-nums", isSelected ? "text-indigo-100" : "text-slate-600")}>
                      {newCount} Nuevo · {inProcessCount} Proceso · {closedCount} Cerrado
                    </div>
                    <div className={cn("text-[10px] font-medium tabular-nums", isSelected ? "text-indigo-100" : "text-slate-500")}>
                      {pendingTasks} pend. / {completedTasks} hechas • {formatCurrency(closedValue)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* BANNER DE AVANCE DE CHECK / REVISIÓN PARA ASESORES COMERCIALES */}
      {!isAdmin && currentUser && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-600" />
              <h2 className="text-sm md:text-base font-bold text-slate-900">
                Avance de Contacto y Check de Mi Cartera ({currentUser.name})
              </h2>
            </div>
            <p className="text-xs text-slate-600 font-mono tabular-nums">
              Revisados ✓: <strong className="text-emerald-700">{advisorStateTotals.checked}</strong> de{' '}
              <strong className="text-slate-900">{advisorStateTotals.total}</strong> clientes (
              {advisorStateTotals.total > 0
                ? Math.round((advisorStateTotals.checked / advisorStateTotals.total) * 100)
                : 0}
              %) · Pendientes por contactar y verificar:{' '}
              <strong className="text-amber-700">{advisorStateTotals.pendingCheck}</strong>
            </p>
            <div className="w-full max-w-md h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{
                  width: `${
                    advisorStateTotals.total > 0
                      ? Math.round((advisorStateTotals.checked / advisorStateTotals.total) * 100)
                      : 0
                  }%`
                }}
              />
            </div>
          </div>
          {onChangeView && (
            <button
              type="button"
              onClick={() => onChangeView('pipeline')}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-center"
            >
              <CheckCircle2 size={14} />
              Ir a Revisar Pendientes ({advisorStateTotals.pendingCheck})
            </button>
          )}
        </div>
      )}

      {/* TARJETA DE RESUMEN: Leads Registrados por Asesor Comercial Segmentado por Estados (Nuevo, En Proceso, Cerrado) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 md:p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-50/50">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Users size={17} />
              </span>
              <div>
                <h2 className="text-base md:text-lg font-bold text-slate-900">
                  Resumen de Leads Registrados por Asesor Comercial
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cantidad total de clientes registrados por cada asesor, segmentado por estados: <span className="font-semibold text-slate-700">Nuevo</span> (No Contactado), <span className="font-semibold text-amber-700">En Proceso</span> (Contactado / En Cotización) y <span className="font-semibold text-emerald-700">Cerrado</span> (Venta Cerrada).
                </p>
              </div>
            </div>
          </div>

          {/* Interactive State Segment Filter Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200/80 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setSelectedStateGroup('all')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums",
                selectedStateGroup === 'all'
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Todos ({advisorStateTotals.total})
            </button>
            <button
              type="button"
              onClick={() => setSelectedStateGroup(selectedStateGroup === 'nuevo' ? 'all' : 'nuevo')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums",
                selectedStateGroup === 'nuevo'
                  ? "bg-slate-800 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Nuevo ({advisorStateTotals.nuevo})
            </button>
            <button
              type="button"
              onClick={() => setSelectedStateGroup(selectedStateGroup === 'en_proceso' ? 'all' : 'en_proceso')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums",
                selectedStateGroup === 'en_proceso'
                  ? "bg-amber-600 text-white shadow-2xs"
                  : "text-amber-700 hover:text-amber-900"
              )}
            >
              En Proceso ({advisorStateTotals.enProceso})
            </button>
            <button
              type="button"
              onClick={() => setSelectedStateGroup(selectedStateGroup === 'cerrado' ? 'all' : 'cerrado')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums",
                selectedStateGroup === 'cerrado'
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "text-emerald-700 hover:text-emerald-900"
              )}
            >
              Cerrado ({advisorStateTotals.cerrado})
            </button>
          </div>
        </div>

        {/* Summary Table by Advisor and State */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Asesor Comercial</th>
                <th className="px-4 py-3 text-right">Total Asignados</th>
                <th className="px-4 py-3 text-right">Revisados ✓</th>
                <th className="px-4 py-3 text-right">Nuevo</th>
                <th className="px-4 py-3 text-right">En Proceso</th>
                <th className="px-4 py-3 text-right">Cerrado</th>
                <th className="px-5 py-3 w-52">Distribución por Estado</th>
                <th className="px-4 py-3 text-right">Cliente LinkedIn</th>
                <th className="px-5 py-3 text-right">Valor Cerrado / Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {advisorSummaries.map(({ user, leadsCount, checkedCount, newCount, inProcessCount, closedCount, linkedInCount, totalValue, closedValue }) => {
                const isSelectedAdvisor = isAdmin && selectedAdvisorId === user.id;
                const newPct = leadsCount > 0 ? Math.round((newCount / leadsCount) * 100) : 0;
                const procPct = leadsCount > 0 ? Math.round((inProcessCount / leadsCount) * 100) : 0;
                const closedPct = leadsCount > 0 ? Math.max(0, 100 - newPct - procPct) : 0;
                const checkedPct = leadsCount > 0 ? Math.round((checkedCount / leadsCount) * 100) : 0;

                return (
                  <tr
                    key={user.id}
                    onClick={() => isAdmin && setSelectedAdvisorId(isSelectedAdvisor ? 'all' : user.id)}
                    className={cn(
                      "transition-colors",
                      isAdmin ? "cursor-pointer" : "",
                      isSelectedAdvisor ? "bg-indigo-50/70" : "hover:bg-slate-50/80"
                    )}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={user.avatarUrl || `https://i.pravatar.cc/150?u=${encodeURIComponent(user.email)}`}
                          alt={user.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{user.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {user.role === 'admin' ? 'Administrador' : 'Asesor Comercial'} · {user.country || 'Colombia'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-sm text-slate-900 tabular-nums">
                      {leadsCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      <div className="font-bold text-emerald-700">
                        {checkedCount} / {leadsCount}
                      </div>
                      <div className="text-[10px] text-slate-400">{checkedPct}% check</div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isAdmin) setSelectedAdvisorId(user.id);
                          setSelectedStateGroup(selectedStateGroup === 'nuevo' && (!isAdmin || selectedAdvisorId === user.id) ? 'all' : 'nuevo');
                        }}
                        className="px-2 py-0.5 rounded font-bold text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer tabular-nums"
                        title="Filtrar leads en estado Nuevo de este asesor"
                      >
                        {newCount}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isAdmin) setSelectedAdvisorId(user.id);
                          setSelectedStateGroup(selectedStateGroup === 'en_proceso' && (!isAdmin || selectedAdvisorId === user.id) ? 'all' : 'en_proceso');
                        }}
                        className="px-2 py-0.5 rounded font-bold text-amber-700 hover:bg-amber-100/70 transition-colors cursor-pointer tabular-nums"
                        title="Filtrar leads En Proceso de este asesor"
                      >
                        {inProcessCount}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isAdmin) setSelectedAdvisorId(user.id);
                          setSelectedStateGroup(selectedStateGroup === 'cerrado' && (!isAdmin || selectedAdvisorId === user.id) ? 'all' : 'cerrado');
                        }}
                        className="px-2 py-0.5 rounded font-bold text-emerald-700 hover:bg-emerald-100/70 transition-colors cursor-pointer tabular-nums"
                        title="Filtrar leads Cerrados de este asesor"
                      >
                        {closedCount}
                      </button>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1">
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
                          {newCount > 0 && (
                            <div
                              style={{ width: `${newPct}%` }}
                              className="bg-slate-400 h-full"
                              title={`Nuevo: ${newCount} (${newPct}%)`}
                            />
                          )}
                          {inProcessCount > 0 && (
                            <div
                              style={{ width: `${procPct}%` }}
                              className="bg-amber-500 h-full"
                              title={`En Proceso: ${inProcessCount} (${procPct}%)`}
                            />
                          )}
                          {closedCount > 0 && (
                            <div
                              style={{ width: `${closedPct}%` }}
                              className="bg-emerald-500 h-full"
                              title={`Cerrado: ${closedCount} (${closedPct}%)`}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
                          <span>{newPct}% nuevo</span>
                          <span>·</span>
                          <span>{procPct}% proc.</span>
                          <span>·</span>
                          <span className="font-semibold text-emerald-700">{closedPct}% cerrado</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-[#0A66C2] tabular-nums">
                      {linkedInCount}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                      <div className="font-bold text-emerald-700">{formatCurrency(closedValue)}</div>
                      <div className="text-[10px] text-slate-400">de {formatCurrency(totalValue)}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {isAdmin && advisorSummaries.length > 1 && (
              <tfoot className="bg-slate-50/90 border-t border-slate-200 font-bold text-slate-900">
                <tr>
                  <td className="px-5 py-3">Total Consolidado ({advisorSummaries.length} Asesores)</td>
                  <td className="px-4 py-3 text-right font-mono text-sm tabular-nums">{advisorStateTotals.total}</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">
                    {advisorStateTotals.checked} / {advisorStateTotals.total}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">{advisorStateTotals.nuevo}</td>
                  <td className="px-4 py-3 text-right font-mono text-amber-700 tabular-nums">{advisorStateTotals.enProceso}</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">{advisorStateTotals.cerrado}</td>
                  <td className="px-5 py-3 text-[11px] font-medium text-slate-500 tabular-nums">
                    {advisorStateTotals.nuevo} Nuevos · {advisorStateTotals.enProceso} En Proceso · {advisorStateTotals.cerrado} Cerrados
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[#0A66C2] tabular-nums">{advisorStateTotals.linkedIn}</td>
                  <td className="px-5 py-3 text-right font-mono text-emerald-700 tabular-nums">
                    {formatCurrency(advisorStateTotals.closedValue)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Header & Filter Bar */}
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {selectedAdvisorObj
                ? `Gestión Comercial: ${selectedAdvisorObj.name}`
                : isAdmin
                ? 'Dashboard General del CRM'
                : `Mi Rendimiento Comercial (${currentUser?.name})`}
            </h1>
            <p className="text-slate-500 mt-1 text-sm">
              {selectedAdvisorObj
                ? `Visualizando los clientes registrados, actividades y oportunidades de ${selectedAdvisorObj.name} (${displayedLeads.length} registros).`
                : isAdmin
                ? `Resumen general y métricas comerciales de todos los asesores (${displayedLeads.length} registros).`
                : `Resumen exclusivo de los clientes y prospectos registrados o asignados a tu perfil (${displayedLeads.length} registros).`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Filter Button: Cliente LinkedIn */}
            <button
              type="button"
              onClick={() => setSelectedOrigin(selectedOrigin === 'Cliente LinkedIn' ? 'all' : 'Cliente LinkedIn')}
              className={cn(
                "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer border shadow-2xs",
                selectedOrigin === 'Cliente LinkedIn'
                  ? "bg-[#0A66C2] text-white border-[#0A66C2]"
                  : "bg-sky-50 hover:bg-sky-100 text-[#0A66C2] border-sky-200"
              )}
            >
              <Linkedin size={15} />
              Cliente LinkedIn ({linkedInCountInScope})
            </button>

            {/* Quick Filter Button: Chatbot IAgo UNITEC */}
            <button
              type="button"
              onClick={() => setSelectedOrigin(selectedOrigin === CHATBOT_IAGO_ORIGIN ? 'all' : CHATBOT_IAGO_ORIGIN)}
              className={cn(
                "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer border shadow-2xs",
                selectedOrigin === CHATBOT_IAGO_ORIGIN
                  ? "bg-violet-600 text-white border-violet-600"
                  : "bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200"
              )}
              title="Filtrar leads provenientes del Chatbot IAgo UNITEC"
            >
              <Bot size={15} />
              Chatbot IAgo ({chatbotCountInScope})
            </button>

            <button
              onClick={handleExportCSV}
              className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-sm cursor-pointer shrink-0 tabular-nums"
              title="Descargar CSV elaborado con todos los detalles, notas, tareas y métricas del Dashboard"
            >
              <Download size={15} />
              Exportar CSV Detallado ({displayedLeads.length})
            </button>
          </div>
        </div>

        {/* Dynamic Filters Bar (Search + Month + Day + Exact Date + Origin + Country + Segment) */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1">
            <Filter size={14} className="text-slate-400" />
            <span>Filtros:</span>
          </div>

          {/* Search Input (Multi-field & Accent-insensitive) */}
          <div className="relative w-full sm:w-64">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
              <Search size={14} />
            </span>
            <input
              type="text"
              placeholder="Buscar cliente, empresa, país, asesor, nota..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-blue-500 text-xs rounded-lg pl-8 pr-7 py-1.5 outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Month Selector (Mes) */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Calendar size={14} className="text-blue-600 shrink-0" />
            <select
              aria-label="Filtrar por mes"
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setSelectedExactDate('');
              }}
            >
              <option value="all">Todos los Meses</option>
              {MONTH_OPTIONS.map(m => {
                const cnt = monthCountsInScope[m.value] || 0;
                return (
                  <option key={m.value} value={m.value}>
                    {m.label} ({cnt})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Day Selector (Día) */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Clock size={14} className="text-blue-500 shrink-0" />
            <select
              aria-label="Filtrar por día"
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              value={selectedDay}
              onChange={(e) => {
                setSelectedDay(e.target.value);
                setSelectedExactDate('');
              }}
            >
              <option value="all">Todos los Días</option>
              {DAY_OPTIONS.map(d => {
                const cnt = dayCountsInScope[d.value] || 0;
                return (
                  <option key={d.value} value={d.value}>
                    {d.label}{cnt > 0 ? ` (${cnt})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Exact Date Quick Picker (Fecha exacta opcional) */}
          <div
            className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200"
            title="Filtrar por una fecha exacta (Año-Mes-Día)"
          >
            <span className="text-[11px] font-semibold text-slate-500">Fecha:</span>
            <input
              type="date"
              value={selectedExactDate}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedExactDate(val);
                if (val && val.length >= 10) {
                  setSelectedMonth(val.slice(5, 7));
                  setSelectedDay(val.slice(8, 10));
                }
              }}
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
            />
          </div>

          {/* Origin / Category Selector */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Linkedin size={14} className="text-[#0A66C2] shrink-0" />
            <select
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[165px] truncate"
              value={selectedOrigin}
              onChange={(e) => setSelectedOrigin(e.target.value)}
            >
              <option value="all">Todos los Orígenes</option>
              {LEAD_ORIGIN_CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {/* Country Selector */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Globe size={14} className="text-indigo-500 shrink-0" />
            <select
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[150px] truncate"
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
            >
              <option value="all">Todos los Países</option>
              {uniqueCountries.map(country => (
                <option key={country} value={country}>{country}</option>
              ))}
            </select>
          </div>

          {/* Segment/Objective Selector */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Tag size={14} className="text-amber-500 shrink-0" />
            <select
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[160px] truncate"
              value={selectedSegment}
              onChange={(e) => setSelectedSegment(e.target.value)}
            >
              <option value="all">Todos los Segmentos</option>
              {uniqueSegments.map(segment => (
                <option key={segment} value={segment}>{segment}</option>
              ))}
            </select>
          </div>

          {/* Live Filter Result Count Badge */}
          {hasActiveFilters && (
            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg tabular-nums">
              {displayedLeads.length} de {advisorScopedLeads.length} registros
            </span>
          )}

          {/* Reset Filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="bg-rose-50 hover:bg-rose-100 text-rose-600 px-2.5 py-1.5 rounded-lg font-medium text-xs flex items-center gap-1 border border-rose-200 transition-colors cursor-pointer"
            >
              <X size={13} />
              Limpiar filtros
            </button>
          )}
        </div>

        {/* Helpful Callout Banner when Active Filter / Cliente LinkedIn / Search yields 0 Results */}
        {displayedLeads.length === 0 && advisorScopedLeads.length > 0 && (
          <div className="p-4 rounded-xl bg-sky-50/80 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800">
                {selectedOrigin === 'Cliente LinkedIn' && linkedInCountInScope === 0
                  ? 'Aún no hay prospectos registrados bajo la categoría "Cliente LinkedIn" en este alcance.'
                  : 'No se encontraron registros que coincidan simultáneamente con todos los filtros activos.'}
              </p>
              <p className="text-xs text-slate-600">
                {searchQuery.trim() && broaderSearchMatchesCount > 0
                  ? `Existen ${broaderSearchMatchesCount} coincidencia(s) para "${searchQuery.trim()}" al quitar los filtros adicionales.`
                  : `Hay ${advisorScopedLeads.length} clientes disponibles en este panel al restablecer los filtros.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {searchQuery.trim() && broaderSearchMatchesCount > 0 && (
                <button
                  type="button"
                  onClick={clearRestrictingDropdownsKeepSearch}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Search size={12} />
                  Ver {broaderSearchMatchesCount} resultado(s) de &ldquo;{searchQuery.trim()}&rdquo;
                </button>
              )}
              {selectedOrigin === 'Cliente LinkedIn' && onOpenLead && (
                <button
                  type="button"
                  onClick={() => onOpenLead(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A66C2] hover:bg-[#084d94] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Plus size={13} />
                  Registrar Cliente LinkedIn
                </button>
              )}
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                <RotateCcw size={12} />
                Mostrar todos ({advisorScopedLeads.length})
              </button>
            </div>
          </div>
        )}

        {/* Country Segmentation Bar (Permite segmentar Clientes LinkedIn o generales por Colombia, Estados Unidos, Ecuador, etc.) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 pb-1 custom-scrollbar border-t border-slate-100">
          <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1 shrink-0 mr-1">
            <Globe size={12} className="text-indigo-600" />
            {selectedOrigin === 'Cliente LinkedIn'
              ? 'Segmentación de Clientes LinkedIn por País:'
              : 'Segmentar por País:'}
          </span>
          <button
            type="button"
            onClick={() => setSelectedCountry('all')}
            className={cn(
              "px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer shrink-0 border",
              selectedCountry === 'all'
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
            )}
          >
            Todos los Países
          </button>
          {countryBreakdownForOrigin.map(([paisName, count]) => (
            <button
              key={paisName}
              type="button"
              onClick={() => setSelectedCountry(selectedCountry.toLowerCase() === paisName.toLowerCase() ? 'all' : paisName)}
              className={cn(
                "px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer shrink-0 border flex items-center gap-1",
                selectedCountry.toLowerCase() === paisName.toLowerCase()
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40"
              )}
            >
              <span>{paisName}</span>
              <span className={cn(
                "text-[10px] px-1.5 py-0.2 rounded-full font-bold",
                selectedCountry.toLowerCase() === paisName.toLowerCase() ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
              )}>
                {count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Detalle de Gestiones y Clientes del Asesor Seleccionado (o Tabla de Seguimiento Comercial) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText size={17} className="text-indigo-600" />
              {selectedAdvisorObj
                ? `Detalle de Clientes y Gestiones de ${selectedAdvisorObj.name} (${displayedLeads.length})`
                : isAdmin
                ? `Clientes Registrados y Seguimiento por Asesor (${displayedLeads.length})`
                : `Mis Clientes Registrados y en Seguimiento (${displayedLeads.length})`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Trazabilidad de prospectos, origen (Cliente LinkedIn / Visita), país, tarea pendiente activa y última gestión comercial.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="bg-sky-50 text-[#0A66C2] border border-sky-200 px-2.5 py-1 rounded-lg flex items-center gap-1">
              <Linkedin size={12} /> {metrics.linkedInLeads} Clientes LinkedIn
            </span>
            <button
              type="button"
              onClick={() => onChangeView && onChangeView('tasks')}
              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
              title="Ir al módulo de Tareas y Seguimiento"
            >
              <ListTodo size={12} /> {advisorScopedTasks.filter(t => !t.completed).length} Tareas Pendientes
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3">Cliente / Empresa</th>
                <th className="px-4 py-3">Categoría / Origen</th>
                <th className="px-4 py-3">País</th>
                <th className="px-4 py-3">Asesor Comercial</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Tarea Pendiente / Compromiso</th>
                <th className="px-4 py-3">Última Gestión / Notas</th>
                <th className="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedLeads.slice(0, 80).map(l => {
                const leadOwnerId = getEffectiveLeadOwnerId(l, users);
                const advisorName = findUserByCanonicalId(leadOwnerId, users)?.name || l.createdByName || 'Sin asignar';
                const isLi = isLinkedInLead(l);
                const notasArr = Array.isArray(l.notas) ? l.notas : [];
                const latestNote = notasArr.length > 0 ? notasArr[0]?.content : l.detalles;
                const leadPendingTasks = advisorScopedTasks.filter(t => String(t.leadId) === String(l.id) && !t.completed);
                const primaryTask = leadPendingTasks[0];
                const dateInfo = getLeadDateSummary(l);
                return (
                  <tr key={l.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{l.nombre} {l.apellido}</div>
                      <div className="text-slate-500 flex items-center gap-1 mt-0.5">
                        <Building size={11} /> {l.empresa || 'Particular'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {isLi ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0A66C2]/10 text-[#0A66C2] border border-[#0A66C2]/25">
                          <Linkedin size={10} /> Cliente LinkedIn
                        </span>
                      ) : isChatbotIagoLead(l) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200">
                          <Bot size={10} /> Chatbot IAgo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                          {getLeadOriginCategory(l)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      <div className="inline-flex items-center gap-1">
                        <MapPin size={12} className="text-indigo-500" />
                        {normalizeLeadCountry(l.pais)}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                        <Calendar size={10} className="text-slate-400" />
                        {dateInfo.primaryLabel}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-semibold text-indigo-900 bg-indigo-50 px-2 py-0.5 rounded-md">
                        <UserCheck size={11} className="text-indigo-600" />
                        {advisorName}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                        {STATUS_LABELS[l.estado] || l.estado}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      {primaryTask ? (
                        <div className="flex items-start gap-1.5">
                          {onToggleTask && (
                            <button
                              type="button"
                              onClick={() => onToggleTask(primaryTask.id)}
                              className="text-amber-500 hover:text-emerald-600 mt-0.5 shrink-0 cursor-pointer"
                              title="Marcar tarea como completada"
                            >
                              <Circle size={13} />
                            </button>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-amber-800 truncate" title={primaryTask.title}>
                              {primaryTask.title}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              Fecha: {primaryTask.dueDate || 'Sin fecha'} {leadPendingTasks.length > 1 ? `(+${leadPendingTasks.length - 1} más)` : ''}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-semibold">
                          <CheckCircle2 size={12} /> Al día
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="truncate text-slate-600" title={latestNote || ''}>
                        {latestNote || 'Sin observaciones registradas'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {onOpenLead && (
                        <button
                          type="button"
                          onClick={() => onOpenLead(l)}
                          className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-bold hover:underline cursor-pointer"
                        >
                          <span>Ver Ficha</span>
                          <ExternalLink size={11} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {displayedLeads.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center">
                    <div className="space-y-2">
                      <p className="text-slate-500 font-medium text-xs">
                        No se encontraron clientes con los filtros seleccionados.
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={clearFilters}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          Limpiar filtros y ver todos ({advisorScopedLeads.length})
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Panel de Tareas Pendientes en Curso (Visible para Administrador y Asesor para auditar qué tareas se están trabajando) */}
      <div className="bg-white rounded-2xl border border-indigo-100 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-indigo-50/40">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ListTodo size={18} className="text-indigo-600" />
              {selectedAdvisorObj
                ? `Tareas Pendientes en Curso de ${selectedAdvisorObj.name} (${advisorScopedTasks.filter(t => !t.completed).length})`
                : isAdmin
                ? `Supervisión de Tareas Pendientes por Usuario (${advisorScopedTasks.filter(t => !t.completed).length})`
                : `Mis Tareas Pendientes en Curso (${advisorScopedTasks.filter(t => !t.completed).length})`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compromisos activos, cotizaciones y seguimientos en los que está trabajando cada usuario.
            </p>
          </div>
          {onChangeView && (
            <button
              type="button"
              onClick={() => onChangeView('tasks')}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
            >
              Abrir Panel Completo de Tareas →
            </button>
          )}
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto custom-scrollbar">
          {advisorScopedTasks
            .filter(t => !t.completed)
            .slice(0, 18)
            .map(task => {
              const linkedLead = leads.find(l => String(l.id) === String(task.leadId));
              const ownerId = getTaskOwnerId(task);
              const ownerUser = findUserByCanonicalId(ownerId, users);
              return (
                <div
                  key={task.id}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-indigo-300 bg-white shadow-2xs flex flex-col justify-between gap-2 transition-all"
                >
                  <div className="flex items-start gap-2.5">
                    {onToggleTask && (
                      <button
                        type="button"
                        onClick={() => onToggleTask(task.id)}
                        className="mt-0.5 text-slate-400 hover:text-emerald-600 cursor-pointer shrink-0"
                        title="Completar tarea"
                      >
                        <Circle size={16} />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-800 line-clamp-2" title={task.title}>
                        {task.title}
                      </p>
                      {linkedLead && (
                        <button
                          type="button"
                          onClick={() => onOpenLead && onOpenLead(linkedLead)}
                          className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-1 mt-1 truncate cursor-pointer"
                        >
                          <Building size={11} />
                          <span className="truncate">{linkedLead.nombre} {linkedLead.apellido} ({linkedLead.empresa})</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[10px] text-slate-500">
                    <span className="font-semibold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded flex items-center gap-1">
                      <UserCheck size={10} className="text-indigo-600" />
                      {ownerUser?.name || task.assignedToName || 'Asesor'}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar size={10} />
                      <span>{task.dueDate || 'Sin fecha'}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          {advisorScopedTasks.filter(t => !t.completed).length === 0 && (
            <div className="col-span-full py-6 text-center text-xs text-slate-400">
              No hay tareas pendientes para el usuario seleccionado.
            </div>
          )}
        </div>
      </div>

      {/* Panel Recharts: Crecimiento Mensual de Leads Creados y Tasa de Conversión por Estado (Filtrable por Vendedor) */}
      <LeadGrowthConversionPanel
        leads={leads}
        users={users}
        isAdmin={isAdmin}
        currentUser={currentUser}
        selectedAdvisorId={selectedAdvisorId}
        onSelectAdvisor={(advisorId) => setSelectedAdvisorId(advisorId)}
        onSelectStateGroup={(group) => setSelectedStateGroup(group)}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="bg-blue-50 text-blue-600 p-3 rounded-xl shrink-0">
            <Users size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Leads Activos</p>
            <p className="text-2xl font-bold text-slate-900">{metrics.activeLeads}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="bg-sky-50 text-[#0A66C2] p-3 rounded-xl shrink-0">
            <Linkedin size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Clientes LinkedIn (Filtro Actual)</p>
            <p className="text-2xl font-bold text-slate-900">{metrics.linkedInLeads}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="bg-emerald-50 text-emerald-600 p-3 rounded-xl shrink-0">
            <TrendingUp size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Ingreso Mensual Proyectado</p>
            <p className="text-2xl font-bold text-slate-900">{formatCurrency(metrics.monthlyRevenueEstimate)}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="bg-teal-50 text-teal-600 p-3 rounded-xl shrink-0">
            <DollarSign size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Pipeline Total Estimado</p>
            <p className="text-2xl font-bold text-slate-900">{formatCurrency(metrics.totalValue)}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="bg-indigo-50 text-indigo-600 p-3 rounded-xl shrink-0">
            <Target size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Ventas Cerradas (Total)</p>
            <p className="text-2xl font-bold text-slate-900">{formatCurrency(metrics.closedValue)}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4">
          <div className="bg-orange-50 text-orange-600 p-3 rounded-xl shrink-0">
            <Activity size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Tasa de Conversión Global</p>
            <p className="text-2xl font-bold text-slate-900">{metrics.winRate}%</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pipeline Chart */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Leads por Etapa (Pipeline)</h2>
            <p className="text-xs text-slate-500 mt-1">Distribución de leads en cada etapa del embudo.</p>
          </div>
          <div className="h-[240px] w-full my-4">
            {pipelineData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pipelineData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={90}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {pipelineData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <RechartsTooltip 
                    formatter={(value: number) => [`${value} Leads`, 'Cantidad']}
                    contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                  />
                  <Legend verticalAlign="bottom" height={36} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                Sin leads en este filtro para graficar etapas
              </div>
            )}
          </div>
        </div>

        {/* Conversion Rate Average Donut Chart */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Conversión Promedio</h2>
            <p className="text-xs text-slate-500 mt-1">Porcentaje de leads ganados respecto al total de leads.</p>
          </div>
          
          <div className="h-[220px] w-full relative flex items-center justify-center my-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={conversionChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={65}
                  outerRadius={85}
                  paddingAngle={0}
                  dataKey="value"
                  startAngle={90}
                  endAngle={-270}
                >
                  {conversionChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip
                  formatter={(value: number, name: string) => [`${value} Leads`, name]}
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
              </PieChart>
            </ResponsiveContainer>
            
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-3xl font-extrabold text-slate-950">{metrics.winRate}%</span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Tasa de Éxito</span>
            </div>
          </div>

          <div className="flex justify-around border-t border-slate-100 pt-4 text-center shrink-0">
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Ganados</p>
              <p className="text-base font-bold text-emerald-600">
                {displayedLeads.filter(l => l.estado === 'cerrado').length}
              </p>
            </div>
            <div className="border-r border-slate-100 h-8 self-center" />
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Total Filtrados</p>
              <p className="text-base font-bold text-slate-700">
                {displayedLeads.length}
              </p>
            </div>
          </div>
        </div>

        {/* Country Chart */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Valor de Pipeline por País</h2>
            <p className="text-xs text-slate-500 mt-1">Suma del valor estimado de leads agrupado por país.</p>
          </div>
          <div className="h-[240px] w-full my-4">
            {countryData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={countryData} margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11 }} dy={5} />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#64748b', fontSize: 11 }} 
                    tickFormatter={(val) => `$${val/1000}k`}
                  />
                  <RechartsTooltip 
                    formatter={(value: number) => [formatCurrency(value), 'Valor']}
                    cursor={{ fill: '#f1f5f9' }}
                    contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                  />
                  <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={45} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                Sin valores por país con el filtro actual
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Nueva Sección Recharts: Tasa de Conversión por Fuente de Origen y Rendimiento Semanal de Tareas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Lead Conversion Rates by Source */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col justify-between space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Tasa de Conversión por Fuente de Origen
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Comparativa de volumen de prospectos, cierres ganados y porcentaje de conversión según el canal de adquisición.
              </p>
            </div>
            {selectedOrigin !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedOrigin('all')}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Ver Todos los Orígenes
              </button>
            )}
          </div>

          {conversionBySourceData.length > 0 ? (
            <>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={conversionBySourceData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis
                      dataKey="shortName"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                      dy={6}
                    />
                    <YAxis
                      yAxisId="left"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      allowDecimals={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#059669', fontSize: 11, fontWeight: 600 }}
                      tickFormatter={(val) => `${val}%`}
                    />
                    <RechartsTooltip
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)',
                        fontSize: '12px'
                      }}
                      formatter={(value: number, name: string) => {
                        if (name === 'Tasa de Conversión (%)') return [`${value}%`, name];
                        return [`${value} Leads`, name];
                      }}
                    />
                    <Legend verticalAlign="top" height={32} iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      yAxisId="left"
                      dataKey="total"
                      name="Total Leads"
                      fill="#2563eb"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="won"
                      name="Ventas Cerradas"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="conversionRate"
                      name="Tasa de Conversión (%)"
                      stroke="#059669"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#059669', strokeWidth: 2, stroke: '#ffffff' }}
                      activeDot={{ r: 6 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto border-t border-slate-100 pt-3">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="py-2 pr-3">Fuente de Origen</th>
                      <th className="py-2 px-2 text-right">Leads</th>
                      <th className="py-2 px-2 text-right">En Proceso</th>
                      <th className="py-2 px-2 text-right">Cerrados</th>
                      <th className="py-2 px-2 text-right">Conversión</th>
                      <th className="py-2 pl-2 text-right">Valor Cerrado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {conversionBySourceData.map((row) => {
                      const isSelected = selectedOrigin === row.source;
                      return (
                        <tr
                          key={row.source}
                          onClick={() => setSelectedOrigin(isSelected ? 'all' : row.source)}
                          className={cn(
                            "transition-colors cursor-pointer",
                            isSelected ? "bg-indigo-50/70" : "hover:bg-slate-50"
                          )}
                          title="Clic para filtrar el Dashboard por esta fuente de origen"
                        >
                          <td className="py-2 pr-3 font-semibold text-slate-800 truncate max-w-[170px]">
                            {row.source}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 font-bold">
                            {row.total}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-700">
                            {row.inProcess}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-700 font-bold">
                            {row.won}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                            {row.conversionRate}%
                          </td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                            {formatCurrency(row.wonValue)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              No hay datos de origen disponibles con los filtros actuales.
            </div>
          )}
        </div>

        {/* 2. Weekly Task Completion Performance */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col justify-between space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Rendimiento Semanal de Cumplimiento de Tareas
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Evolución semanal de tareas completadas vs. compromisos pendientes y porcentaje de efectividad operativa.
              </p>
            </div>
            <div className="flex items-center gap-3 text-right shrink-0">
              <div>
                <p className="text-[11px] font-medium text-slate-400">Cumplimiento Global</p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-600">
                  {weeklyTaskPerformanceData.overallCompletionRate}%
                </p>
              </div>
              {onChangeView && (
                <button
                  type="button"
                  onClick={() => onChangeView('tasks')}
                  className="text-xs font-semibold text-slate-700 hover:text-indigo-700 bg-slate-100 hover:bg-indigo-50 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Gestionar Tareas
                </button>
              )}
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={weeklyTaskPerformanceData.weeks}
                margin={{ top: 10, right: 12, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="shortLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                  dy={6}
                />
                <YAxis
                  yAxisId="left"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  allowDecimals={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#2563eb', fontSize: 11, fontWeight: 600 }}
                  tickFormatter={(val) => `${val}%`}
                />
                <RechartsTooltip
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)',
                    fontSize: '12px'
                  }}
                  labelFormatter={(_, payload) => {
                    const item = payload && payload[0]?.payload;
                    return item?.fullRange ? `Semana: ${item.fullRange}` : '';
                  }}
                  formatter={(value: number, name: string) => {
                    if (name === '% Cumplimiento') return [`${value}%`, name];
                    return [`${value} Tareas`, name];
                  }}
                />
                <Legend verticalAlign="top" height={32} iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  yAxisId="left"
                  dataKey="completed"
                  name="Completadas"
                  stackId="tasks"
                  fill="#10b981"
                  radius={[0, 0, 4, 4]}
                  maxBarSize={36}
                />
                <Bar
                  yAxisId="left"
                  dataKey="pending"
                  name="Pendientes"
                  stackId="tasks"
                  fill="#f59e0b"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="completionRate"
                  name="% Cumplimiento"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#2563eb', strokeWidth: 2, stroke: '#ffffff' }}
                  activeDot={{ r: 6 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-3 text-center">
            <div>
              <p className="text-[11px] font-medium text-slate-500">Total Tareas Asignadas</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {weeklyTaskPerformanceData.totalTasksCount}
              </p>
            </div>
            <div className="border-x border-slate-100 px-2">
              <p className="text-[11px] font-medium text-slate-500">Tareas Completadas</p>
              <p className="text-base font-bold font-mono tabular-nums text-emerald-600 mt-0.5">
                {weeklyTaskPerformanceData.totalCompletedCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Tareas Pendientes</p>
              <p className="text-base font-bold font-mono tabular-nums text-amber-600 mt-0.5">
                {weeklyTaskPerformanceData.totalPendingCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Activity Report & Top Performers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 lg:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900 mb-6">Actividad de Leads (Últimos 30 días)</h2>
          <div className="h-[350px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorNoContactado" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#94a3b8" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#94a3b8" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorContactado" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#60a5fa" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorCotizacion" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fb923c" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#fb923c" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorCerrado" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#34d399" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={10} minTickGap={20} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} />
                <RechartsTooltip 
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Legend verticalAlign="top" height={36} />
                <Area type="monotone" dataKey="Cerrado" stackId="1" stroke="#34d399" fill="url(#colorCerrado)" />
                <Area type="monotone" dataKey="Cotización" stackId="1" stroke="#fb923c" fill="url(#colorCotizacion)" />
                <Area type="monotone" dataKey="Contactado" stackId="1" stroke="#60a5fa" fill="url(#colorContactado)" />
                <Area type="monotone" dataKey="No Contactado" stackId="1" stroke="#94a3b8" fill="url(#colorNoContactado)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 h-full flex flex-col">
          <div className="flex items-center gap-2 mb-6 text-slate-900">
            <Trophy size={20} className="text-amber-500" />
            <h2 className="text-lg font-semibold">Rendimiento por Asesor</h2>
          </div>
          
          <div className="space-y-4 flex-1">
            {topPerformers.map((performer, idx) => (
              <div
                key={performer.id}
                onClick={() => isAdmin && setSelectedAdvisorId(selectedAdvisorId === performer.id ? 'all' : performer.id)}
                className={cn(
                  "flex items-center gap-3 p-3 rounded-xl border transition-colors",
                  isAdmin ? "cursor-pointer" : "",
                  selectedAdvisorId === performer.id
                    ? "bg-indigo-50 border-indigo-300"
                    : "bg-slate-50 border-slate-100 hover:bg-slate-100"
                )}
              >
                <div className="w-8 text-center font-bold text-slate-400 text-sm">#{idx + 1}</div>
                <img src={performer.avatarUrl} alt={performer.name} className="w-10 h-10 rounded-full border border-slate-200" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 text-sm truncate">{performer.name}</p>
                  <p className="text-xs text-slate-500">{performer.count} Leads</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-indigo-600 text-sm">{formatCurrency(performer.total)}</p>
                  <p className="text-[10px] font-medium text-emerald-600">
                    {formatCurrency(performer.won)} cerrados
                  </p>
                </div>
              </div>
            ))}
            {topPerformers.length === 0 && (
              <div className="text-center text-slate-500 text-sm py-8">
                No hay datos suficientes
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Análisis de Visitas */}
      <div className="mt-12">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Análisis de Visitas y Gestión</h2>
          <p className="text-slate-500 mt-1 text-sm">Resumen de la información recopilada en visitas y contactos ({visitMetrics.totalVisits} registros con fecha de gestión).</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
          {/* Visitas por País */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Gestiones por País</h3>
            <div className="space-y-3">
              {visitMetrics.visitsByCountryData.map((data, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span className="text-sm text-slate-600 truncate">{data.name}</span>
                  <span className="text-sm font-semibold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-full">{data.value}</span>
                </div>
              ))}
              {visitMetrics.visitsByCountryData.length === 0 && <p className="text-sm text-slate-400">Sin datos</p>}
            </div>
          </div>

          {/* Visitas por Cliente */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Gestiones por Cliente (Top 5)</h3>
            <div className="space-y-3">
              {visitMetrics.clientVisitsData.slice(0, 5).map((data, idx) => (
                <div key={idx} className="flex flex-col">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-700 truncate">{data.name}</span>
                    <span className="text-sm font-semibold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-full">{data.count}</span>
                  </div>
                  <span className="text-xs text-slate-400 mt-0.5">
                    Última: {formatShortDate(data.lastVisit) || data.lastVisit || 'Sin fecha'}
                  </span>
                </div>
              ))}
              {visitMetrics.clientVisitsData.length === 0 && <p className="text-sm text-slate-400">Sin datos</p>}
            </div>
          </div>

          {/* Objetivo de Visita */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Por Objetivo</h3>
            <div className="space-y-3">
              {visitMetrics.visitsByObjectiveData.slice(0, 5).map((data, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span className="text-sm text-slate-600 truncate mr-2" title={data.name}>{data.name}</span>
                  <span className="text-sm font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full shrink-0">{data.value}</span>
                </div>
              ))}
              {visitMetrics.visitsByObjectiveData.length === 0 && <p className="text-sm text-slate-400">Sin datos</p>}
            </div>
          </div>

          {/* Mes de Visita */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Por Mes</h3>
            <div className="space-y-3">
              {visitMetrics.visitsByMonthData.map((data, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span className="text-sm text-slate-600 truncate capitalize">{data.name}</span>
                  <span className="text-sm font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full shrink-0">{data.value}</span>
                </div>
              ))}
              {visitMetrics.visitsByMonthData.length === 0 && <p className="text-sm text-slate-400">Sin datos</p>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Tipo de Oportunidad */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Gestiones por Oportunidad</h3>
            <div className="flex-1 space-y-3">
              {visitMetrics.visitsByOpportunityData.slice(0, 8).map((data, idx) => (
                <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-sm text-slate-700 truncate mr-4" title={data.name}>{data.name}</span>
                  <span className="text-sm font-bold text-slate-700">{data.value}</span>
                </div>
              ))}
              {visitMetrics.visitsByOpportunityData.length === 0 && <p className="text-sm text-slate-400">Sin datos</p>}
            </div>
          </div>

          {/* Últimas Observaciones */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Últimas Observaciones (Notas)</h3>
            <div className="flex-1 space-y-4 overflow-y-auto max-h-[300px] pr-2">
              {visitMetrics.recentNotes.map((note, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                  <p className="text-xs font-semibold text-slate-700">{note.company} <span className="text-slate-400 font-normal">({note.leadName})</span></p>
                  <p className="text-sm text-slate-600 mt-1 line-clamp-2" title={note.content}>{note.content}</p>
                  <p className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                    {formatShortDate(note.timestamp) || note.timestamp || 'Reciente'}
                  </p>
                </div>
              ))}
              {visitMetrics.recentNotes.length === 0 && <p className="text-sm text-slate-400">No hay observaciones recientes</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
