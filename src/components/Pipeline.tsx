import { useState, useMemo, useRef, useEffect } from 'react';
import { Lead, LeadStatus, LeadVerificationStatus, Priority, User, MessageTemplate, Task } from '../types';
import {
  formatCurrency,
  formatShortDate,
  cn,
  isLinkedInLead,
  isChatbotIagoLead,
  CHATBOT_IAGO_ORIGIN,
  getLeadOriginCategory,
  COMMON_COUNTRIES,
  LEAD_ORIGIN_CATEGORIES,
  MONTH_OPTIONS,
  DAY_OPTIONS,
  getLeadDateSummary,
  matchesLeadDateFilter,
  matchesLeadSearch,
  doesLeadBelongToAdvisor as checkLeadBelongsToAdvisor,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId
} from '../utils';
import { isLeadChecked, getLeadVerificationStatus, VERIFICATION_LABELS } from '../utils/leadEqualDistribution';
import { exportElaboratedLeadsCSV } from '../utils/csvExporter';
import {
  Plus,
  MoreVertical,
  MapPin,
  DollarSign,
  Phone,
  Filter,
  Search,
  Download,
  Globe,
  Tag,
  X,
  Send,
  Trash2,
  Loader2,
  Linkedin,
  UserCheck,
  ListTodo,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  Calendar,
  Clock,
  FileSpreadsheet,
  LayoutGrid,
  Table2,
  ArrowUpDown,
  Scale,
  Bot
} from 'lucide-react';

interface PipelineProps {
  leads: Lead[];
  tasks?: Task[];
  users?: User[];
  onOpenLead: (lead: Lead | null) => void;
  onUpdateStatus: (leadId: string, newStatus: LeadStatus) => void;
  currentUser: User;
  templates: MessageTemplate[];
  onUpdateLead: (lead: Lead) => Promise<void>;
  onDeleteLead?: (id: string) => Promise<void> | void;
  onDeleteMultipleLeads?: (ids: string[]) => Promise<void> | void;
  onOpenUnitecImporter?: () => void;
  onVerifyLeads?: (leadIds: string[], resultado: LeadVerificationStatus, nota?: string) => Promise<void> | void;
  onOpenEqualDistribution?: () => void;
}

const COLUMNS: { id: LeadStatus; label: string; color: string }[] = [
  { id: 'no_contactado', label: 'No Contactado', color: 'bg-slate-200 text-slate-700 border-slate-300' },
  { id: 'contactado', label: 'Contactado', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  { id: 'cotizacion', label: 'En Cotización', color: 'bg-orange-100 text-orange-700 border-orange-200' },
  { id: 'cerrado', label: 'Venta Cerrada', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
];

const PRIORITY_CONFIG: Record<Priority, { label: string; color: string }> = {
  low: { label: 'Baja', color: 'bg-slate-100 text-slate-600' },
  medium: { label: 'Media', color: 'bg-amber-100 text-amber-700' },
  high: { label: 'Alta', color: 'bg-rose-100 text-rose-700' }
};

export function Pipeline({ 
  leads, 
  tasks = [],
  users = [],
  onOpenLead, 
  onUpdateStatus, 
  currentUser, 
  templates, 
  onUpdateLead,
  onDeleteLead,
  onDeleteMultipleLeads,
  onOpenUnitecImporter,
  onVerifyLeads,
  onOpenEqualDistribution
}: PipelineProps) {
  const isAdmin =
    currentUser.role === 'admin' ||
    ['u0', 'u1', 'u5', 'u-1793901035519'].includes(currentUser.id) ||
    [
      'jasmelacosta@gmail.com',
      'lidermarketingonline@espaciosimportados.com.co',
      'lidermarketingunitec@gmail.com',
      'juandavid@espaciosimportados.com.co'
    ].includes((currentUser.email || '').toLowerCase());

  const normalizeLeadCountry = (pais?: string): string => {
    const trimmed = (pais || '').trim();
    return trimmed ? trimmed : 'Sin país';
  };
  const [selectedAdvisorId, setSelectedAdvisorId] = useState<string>('all');
  const [originFilter, setOriginFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'all'>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [segmentFilter, setSegmentFilter] = useState<string>('all');
  const [unitecQuickFilter, setUnitecQuickFilter] = useState<
    | 'all'
    | 'pendiente_check'
    | 'revisado_check'
    | 'en_riesgo'
    | 'inactivo'
    | 'activo'
    | 'sin_compras'
    | 'una_compra'
    | 'cartera_vencida'
    | 'sin_vendedor'
  >('all');
  const [sortBy, setSortBy] = useState<'call_priority' | 'active_first' | 'sales_desc' | 'recent'>('call_priority');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [kanbanColLimits, setKanbanColLimits] = useState<Record<string, number>>({});
  const [tablePage, setTablePage] = useState<number>(1);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dragOverCol, setDragOverCol] = useState<LeadStatus | null>(null);
  const draggedLeadIdRef = useRef<string | null>(null);

  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set());
  const [isBulkMessageModalOpen, setIsBulkMessageModalOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [isSendingBulk, setIsSendingBulk] = useState(false);

  // In-app delete & export feedback states
  const [leadToDelete, setLeadToDelete] = useState<Lead | null>(null);
  const [isDeletingLead, setIsDeletingLead] = useState(false);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);

  useEffect(() => {
    const handleVoicePipeline = (evt: Event) => {
      const customEvt = evt as CustomEvent<{
        action: string;
        value?: string;
        search?: string;
        country?: string;
        origin?: string;
        priority?: Priority | 'all';
        advisorId?: string;
        month?: string;
        day?: string;
        clear?: boolean;
      }>;
      const detail = customEvt.detail;
      if (!detail) return;
      if (detail.clear || detail.action === 'clear') {
        setSelectedAdvisorId('all');
        setOriginFilter('all');
        setPriorityFilter('all');
        setCountryFilter('all');
        setSegmentFilter('all');
        setMonthFilter('all');
        setDayFilter('all');
        setSearchQuery('');
        return;
      }
      if (detail.action === 'export_csv') {
        const exportBtn = document.getElementById('btn-pipeline-export-csv');
        exportBtn?.click();
        return;
      }
      if (detail.action === 'multi_filter') {
        if (detail.search !== undefined) setSearchQuery(detail.search);
        if (detail.country !== undefined) setCountryFilter(detail.country || 'all');
        if (detail.origin !== undefined) setOriginFilter(detail.origin || 'all');
        if (detail.priority !== undefined) setPriorityFilter(detail.priority || 'all');
        if (detail.month !== undefined) setMonthFilter(detail.month || 'all');
        if (detail.day !== undefined) setDayFilter(detail.day || 'all');
        if (detail.advisorId !== undefined && isAdmin) setSelectedAdvisorId(detail.advisorId || 'all');
        return;
      }
      if (detail.action === 'search') {
        setSearchQuery(detail.value || '');
      } else if (detail.action === 'country') {
        setCountryFilter(detail.value || 'all');
      } else if (detail.action === 'origin') {
        setOriginFilter(detail.value || 'all');
      } else if (detail.action === 'priority') {
        setPriorityFilter((detail.value as Priority | 'all') || 'all');
      } else if (detail.action === 'month') {
        setMonthFilter(detail.value || 'all');
      } else if (detail.action === 'day') {
        setDayFilter(detail.value || 'all');
      } else if (detail.action === 'advisor' && isAdmin) {
        setSelectedAdvisorId(detail.value || 'all');
      }
    };
    window.addEventListener('nexus-voice-pipeline-action', handleVoicePipeline);
    return () => window.removeEventListener('nexus-voice-pipeline-action', handleVoicePipeline);
  }, [isAdmin]);

  // Strict single-owner rule: a lead belongs exclusively to its assigned advisor
  const doesLeadBelongToAdvisor = (lead: Lead, advisorId: string): boolean =>
    checkLeadBelongsToAdvisor(lead, advisorId, users);

  const unassignedLeadsCount = useMemo(
    () => leads.filter(l => !getEffectiveLeadOwnerId(l, users)).length,
    [leads, users]
  );

  // 1. Role-based base leads: Sales advisors ONLY see leads created by or assigned to them
  const roleScopedLeads = useMemo(() => {
    if (isAdmin) {
      if (selectedAdvisorId === 'all') return leads;
      if (selectedAdvisorId === '__unassigned__') {
        return leads.filter(l => !getEffectiveLeadOwnerId(l, users));
      }
      return leads.filter(l => doesLeadBelongToAdvisor(l, selectedAdvisorId));
    }
    return leads.filter(l => doesLeadBelongToAdvisor(l, currentUser.id));
  }, [leads, tasks, isAdmin, selectedAdvisorId, currentUser.id, users]);

  // LinkedIn leads and country breakdown within current advisor scope
  const linkedInScopedLeads = useMemo(() => {
    return roleScopedLeads.filter(l => isLinkedInLead(l));
  }, [roleScopedLeads]);

  const linkedInLeadsCount = linkedInScopedLeads.length;

  const chatbotLeadsCount = useMemo(() => {
    return roleScopedLeads.filter(l => isChatbotIagoLead(l)).length;
  }, [roleScopedLeads]);

  const linkedInCountryBreakdown = useMemo(() => {
    const counts: Record<string, { count: number; value: number }> = {
      'Colombia': { count: 0, value: 0 },
      'Estados Unidos': { count: 0, value: 0 },
    };
    linkedInScopedLeads.forEach(l => {
      const c = normalizeLeadCountry(l.pais);
      if (!counts[c]) counts[c] = { count: 0, value: 0 };
      counts[c].count += 1;
      counts[c].value += l.valorEstimado || 0;
    });
    return Object.entries(counts).sort((a, b) => b[1].count - a[1].count);
  }, [linkedInScopedLeads]);

  // Extract list of unique countries from active leads in scope
  const uniqueCountries = useMemo(() => {
    const set = new Set<string>();
    roleScopedLeads.forEach(l => {
      set.add(normalizeLeadCountry(l.pais));
    });
    return Array.from(set).sort();
  }, [roleScopedLeads]);

  // Country counts for the active origin filter (especially useful when "Cliente LinkedIn" or "Sin país" is selected)
  const countryBreakdownForOrigin = useMemo(() => {
    const base = roleScopedLeads.filter(l => {
      if (originFilter === 'all') return true;
      if (originFilter === 'Cliente LinkedIn') return isLinkedInLead(l);
      if (originFilter === CHATBOT_IAGO_ORIGIN) return isChatbotIagoLead(l);
      return getLeadOriginCategory(l).toLowerCase() === originFilter.toLowerCase();
    });
    const counts: Record<string, number> = {};
    base.forEach(l => {
      const c = normalizeLeadCountry(l.pais);
      counts[c] = (counts[c] || 0) + 1;
    });
    // Ensure Colombia and Estados Unidos are always shown as quick segmentation options when filtering LinkedIn
    if (originFilter === 'Cliente LinkedIn') {
      if (!(counts['Colombia'])) counts['Colombia'] = 0;
      if (!(counts['Estados Unidos'])) counts['Estados Unidos'] = 0;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [roleScopedLeads, originFilter]);

  // Extract list of unique segments/objectives from leads details
  const uniqueSegments = useMemo(() => {
    const set = new Set<string>();
    roleScopedLeads.forEach(l => {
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
  }, [roleScopedLeads]);

  // Month and Day counts in current scope
  const monthCountsInScope = useMemo(() => {
    const counts: Record<string, number> = {};
    roleScopedLeads.forEach(l => {
      const summary = getLeadDateSummary(l);
      summary.allMonths.forEach(m => {
        counts[m] = (counts[m] || 0) + 1;
      });
    });
    return counts;
  }, [roleScopedLeads]);

  const dayCountsInScope = useMemo(() => {
    const counts: Record<string, number> = {};
    roleScopedLeads.forEach(l => {
      if (monthFilter !== 'all' && !matchesLeadDateFilter(l, monthFilter, 'all')) return;
      const summary = getLeadDateSummary(l);
      summary.allDays.forEach(d => {
        counts[d] = (counts[d] || 0) + 1;
      });
    });
    return counts;
  }, [roleScopedLeads, monthFilter]);

  const unitecCounts = useMemo(() => {
    let enRiesgo = 0;
    let inactivo = 0;
    let activo = 0;
    let sinCompras = 0;
    let unaCompra = 0;
    let carteraVencida = 0;
    let sinVendedor = 0;
    let revisados = 0;
    let pendientesCheck = 0;

    for (const l of roleScopedLeads) {
      if (l.segmentoCliente === 'en_riesgo') enRiesgo += 1;
      else if (l.segmentoCliente === 'inactivo') inactivo += 1;
      else if (l.segmentoCliente === 'activo') activo += 1;
      else if (l.segmentoCliente === 'sin_compras') sinCompras += 1;

      if (l.numFacturas === 1) unaCompra += 1;
      if ((l.carteraVencida || 0) > 0) carteraVencida += 1;
      if (!getEffectiveLeadOwnerId(l, users)) sinVendedor += 1;
      if (isLeadChecked(l)) revisados += 1;
      else pendientesCheck += 1;
    }

    return {
      enRiesgo,
      inactivo,
      activo,
      sinCompras,
      unaCompra,
      carteraVencida,
      sinVendedor,
      revisados,
      pendientesCheck,
      hasUnitecData: enRiesgo + inactivo + activo + sinCompras + unaCompra > 0
    };
  }, [roleScopedLeads, users]);

  // Combined origin (Cliente LinkedIn), country, month, day, segment, UNITEC quick filter, priority & search
  const filteredLeads = useMemo(() => {
    const base = roleScopedLeads.filter(l => {
      const matchesOrigin =
        originFilter === 'all' ||
        (originFilter === 'Cliente LinkedIn'
          ? isLinkedInLead(l)
          : originFilter === CHATBOT_IAGO_ORIGIN
          ? isChatbotIagoLead(l)
          : getLeadOriginCategory(l).toLowerCase() === originFilter.toLowerCase());
      const matchesPriority = priorityFilter === 'all' || l.priority === priorityFilter;
      const leadCountry = normalizeLeadCountry(l.pais);
      const matchesCountry =
        countryFilter === 'all' ||
        leadCountry.toLowerCase() === countryFilter.trim().toLowerCase();
      const detStr = typeof l.detalles === 'string' ? l.detalles : '';
      const matchesSegment =
        segmentFilter === 'all' || (detStr && detStr.toLowerCase().includes(segmentFilter.toLowerCase()));

      if (!matchesOrigin || !matchesPriority || !matchesCountry || !matchesSegment) return false;

      if (unitecQuickFilter !== 'all') {
        if (unitecQuickFilter === 'pendiente_check' && isLeadChecked(l)) return false;
        if (unitecQuickFilter === 'revisado_check' && !isLeadChecked(l)) return false;
        if (unitecQuickFilter === 'en_riesgo' && l.segmentoCliente !== 'en_riesgo') return false;
        if (unitecQuickFilter === 'inactivo' && l.segmentoCliente !== 'inactivo') return false;
        if (unitecQuickFilter === 'activo' && l.segmentoCliente !== 'activo') return false;
        if (unitecQuickFilter === 'sin_compras' && l.segmentoCliente !== 'sin_compras') return false;
        if (unitecQuickFilter === 'una_compra' && l.numFacturas !== 1) return false;
        if (unitecQuickFilter === 'cartera_vencida' && !((l.carteraVencida || 0) > 0)) return false;
        if (unitecQuickFilter === 'sin_vendedor' && Boolean(getEffectiveLeadOwnerId(l, users))) return false;
      }

      if (!matchesLeadDateFilter(l, monthFilter, dayFilter)) return false;

      return matchesLeadSearch(l, searchQuery, users, tasks);
    });

    const getHistoricalSale = (l: Lead) => Number(l.ventaNetaHistorica ?? l.valorEstimado ?? 0);

    return [...base].sort((a, b) => {
      if (sortBy === 'call_priority') {
        // Call priority recommended by UNITEC: En riesgo & Inactivos with highest historical sales first, then Activos, then Sin compras
        const rank = (l: Lead): number => {
          if (l.segmentoCliente === 'en_riesgo') return 0;
          if (l.segmentoCliente === 'inactivo' && getHistoricalSale(l) > 0) return 1;
          if (l.segmentoCliente === 'inactivo') return 2;
          if (l.segmentoCliente === 'activo') return 3;
          if (!l.segmentoCliente) return 4;
          return 5; // sin_compras
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        return getHistoricalSale(b) - getHistoricalSale(a);
      }

      if (sortBy === 'active_first') {
        const rank = (l: Lead): number => {
          if (l.segmentoCliente === 'activo') return 0;
          if (l.segmentoCliente === 'en_riesgo') return 1;
          if (l.segmentoCliente === 'inactivo') return 2;
          return 3;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        return getHistoricalSale(b) - getHistoricalSale(a);
      }

      if (sortBy === 'sales_desc') {
        return getHistoricalSale(b) - getHistoricalSale(a);
      }

      return String(b.lastContacted || '').localeCompare(String(a.lastContacted || ''));
    });
  }, [
    roleScopedLeads,
    originFilter,
    priorityFilter,
    countryFilter,
    segmentFilter,
    unitecQuickFilter,
    monthFilter,
    dayFilter,
    searchQuery,
    users,
    tasks,
    sortBy
  ]);

  useEffect(() => {
    setTablePage(1);
  }, [
    selectedAdvisorId,
    originFilter,
    priorityFilter,
    countryFilter,
    segmentFilter,
    unitecQuickFilter,
    monthFilter,
    dayFilter,
    searchQuery,
    sortBy
  ]);

  const hasActiveFilters =
    (isAdmin && selectedAdvisorId !== 'all') ||
    originFilter !== 'all' ||
    priorityFilter !== 'all' ||
    countryFilter !== 'all' ||
    segmentFilter !== 'all' ||
    unitecQuickFilter !== 'all' ||
    monthFilter !== 'all' ||
    dayFilter !== 'all' ||
    searchQuery.trim() !== '';

  const clearFilters = () => {
    setSelectedAdvisorId('all');
    setOriginFilter('all');
    setPriorityFilter('all');
    setCountryFilter('all');
    setSegmentFilter('all');
    setUnitecQuickFilter('all');
    setMonthFilter('all');
    setDayFilter('all');
    setSearchQuery('');
  };

  const toggleLeadSelection = (leadId: string) => {
    const newSet = new Set(selectedLeads);
    if (newSet.has(leadId)) {
      newSet.delete(leadId);
    } else {
      newSet.add(leadId);
    }
    setSelectedLeads(newSet);
  };

  const selectAllColumn = (columnLeads: Lead[]) => {
    const newSet = new Set(selectedLeads);
    let allSelected = true;
    for (const l of columnLeads) {
      if (!newSet.has(l.id)) allSelected = false;
    }
    if (allSelected) {
      for (const l of columnLeads) newSet.delete(l.id);
    } else {
      for (const l of columnLeads) newSet.add(l.id);
    }
    setSelectedLeads(newSet);
  };

  const handleSendBulkMessage = async () => {
    if (!selectedTemplateId) return;
    const tmpl = templates.find(t => t.id === selectedTemplateId);
    if (!tmpl) return;

    setIsSendingBulk(true);
    const leadsToProcess = filteredLeads.filter(l => selectedLeads.has(l.id));

    let successCount = 0;
    let errorCount = 0;

    for (const lead of leadsToProcess) {
      try {
        const endpoint = tmpl.type === 'email' ? '/api/send-email' : '/api/send-sms';
        const to = tmpl.type === 'email' ? lead.email : lead.telefono;
        
        if (!to) {
          errorCount++;
          continue;
        }

        const content = tmpl.content.replace(/\{\{nombre\}\}/g, lead.nombre || 'Cliente');

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to,
            subject: tmpl.subject,
            body: content
          })
        });

        if (!response.ok) {
          errorCount++;
          continue;
        }

        // Update lead notes
        const noteContent = `[Enviado ${tmpl.type.toUpperCase()} Masivo] ${tmpl.name}:\n\n${content}`;
        const note = {
          id: Date.now().toString() + Math.random().toString(),
          type: 'text' as const,
          content: noteContent,
          timestamp: new Date().toISOString()
        };

        await onUpdateLead({
          ...lead,
          notas: [note, ...(lead.notas || [])],
          historial: [
            {
              id: Date.now().toString() + Math.random().toString(),
              action: `Mensaje de ${tmpl.type.toUpperCase()} masivo enviado`,
              timestamp: new Date().toISOString(),
              user: currentUser.name
            },
            ...(lead.historial || [])
          ]
        });
        
        successCount++;
      } catch (err) {
        errorCount++;
      }
    }

    setIsSendingBulk(false);
    setIsBulkMessageModalOpen(false);
    setSelectedLeads(new Set());
    setSelectedTemplateId('');
    console.log(`Envío completado.\nExitosos: ${successCount}\nErrores/Sin contacto válido: ${errorCount}`);
  };

  const handleExportCSV = () => {
    const activeFilterParts: string[] = [];
    if (isAdmin && selectedAdvisorId !== 'all') {
      const adv = users.find(u => u.id === selectedAdvisorId);
      activeFilterParts.push(`Asesor: ${adv?.name || selectedAdvisorId}`);
    } else if (!isAdmin) {
      activeFilterParts.push(`Asesor: ${currentUser.name}`);
    }
    if (originFilter !== 'all') activeFilterParts.push(`Origen: ${originFilter}`);
    if (countryFilter !== 'all') activeFilterParts.push(`País: ${countryFilter}`);
    if (monthFilter !== 'all') {
      const mLabel = MONTH_OPTIONS.find(m => m.value === monthFilter)?.label || monthFilter;
      activeFilterParts.push(`Mes: ${mLabel}`);
    }
    if (dayFilter !== 'all') activeFilterParts.push(`Día: ${dayFilter}`);
    if (segmentFilter !== 'all') activeFilterParts.push(`Segmento: ${segmentFilter}`);
    if (priorityFilter !== 'all') activeFilterParts.push(`Prioridad: ${priorityFilter}`);
    if (searchQuery.trim()) activeFilterParts.push(`Búsqueda: "${searchQuery.trim()}"`);

    const summaryStr =
      activeFilterParts.length > 0 ? activeFilterParts.join(' | ') : 'Todos los leads visibles en Pipeline';

    exportElaboratedLeadsCSV({
      leads: filteredLeads,
      tasks,
      users,
      currentUser,
      sourceView: 'Pipeline',
      activeFiltersSummary: summaryStr,
      filenamePrefix: `pipeline_leads_detallado_${(currentUser.name || 'asesor').toLowerCase().replace(/\s+/g, '_')}`
    });

    setExportToast(
      `CSV detallado exportado (${filteredLeads.length} leads con notas, tareas, historial y métricas del Dashboard).`
    );
    setTimeout(() => setExportToast(null), 4500);
  };

  return (
    <div className="min-h-full flex flex-col bg-slate-50/50">
      
      {/* Header and Controls Area */}
      <div className="p-4 md:p-6 border-b border-slate-200 bg-white shrink-0 space-y-3">
        {exportToast && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              {exportToast}
            </span>
            <button
              type="button"
              onClick={() => setExportToast(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {isAdmin ? 'Pipeline Global de Ventas' : `Mi Pipeline Comercial (${currentUser.name})`}
              </h1>
              <span className="text-xs font-semibold text-blue-700 font-mono tabular-nums">
                · {filteredLeads.length} clientes
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {isAdmin
                ? 'Visualización y gestión integral de clientes registrados por todos los asesores.'
                : 'Visualizas únicamente los clientes y prospectos registrados por ti o asignados a tu perfil.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle: Kanban vs Tabla de Cartera */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={cn(
                  'px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0',
                  viewMode === 'kanban'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <LayoutGrid size={13} />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={cn(
                  'px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0',
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <Table2 size={13} />
                <span>Tabla de Cartera</span>
              </button>
            </div>

            {/* Admin Equal Distribution Button */}
            {isAdmin && onOpenEqualDistribution && (
              <button
                type="button"
                onClick={onOpenEqualDistribution}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Distribuir clientes en partes iguales entre el equipo comercial"
              >
                <Scale size={14} />
                <span>Equilibrar Cartera</span>
              </button>
            )}

            {/* Import UNITEC Excel Button */}
            {onOpenUnitecImporter && (
              <button
                type="button"
                onClick={onOpenUnitecImporter}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Cargar archivos Excel (.xlsx) de la base de clientes desde tu computador"
              >
                <FileSpreadsheet size={14} />
                <span>Importar Excel (.xlsx)</span>
              </button>
            )}

            {/* Quick Toggle: Cliente LinkedIn */}
            <button
              type="button"
              onClick={() => setOriginFilter(originFilter === 'Cliente LinkedIn' ? 'all' : 'Cliente LinkedIn')}
              className={cn(
                "px-3 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer border shadow-2xs whitespace-nowrap shrink-0",
                originFilter === 'Cliente LinkedIn'
                  ? "bg-[#0A66C2] text-white border-[#0A66C2]"
                  : "bg-sky-50 hover:bg-sky-100 text-[#0A66C2] border-sky-200"
              )}
              title="Filtrar prospectos captados por LinkedIn"
            >
              <Linkedin size={14} />
              <span>Cliente LinkedIn ({linkedInLeadsCount})</span>
            </button>

            {/* Quick Toggle: Chatbot IAgo UNITEC */}
            <button
              type="button"
              onClick={() => setOriginFilter(originFilter === CHATBOT_IAGO_ORIGIN ? 'all' : CHATBOT_IAGO_ORIGIN)}
              className={cn(
                "px-3 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer border shadow-2xs whitespace-nowrap shrink-0",
                originFilter === CHATBOT_IAGO_ORIGIN
                  ? "bg-violet-600 text-white border-violet-600"
                  : "bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200"
              )}
              title="Filtrar prospectos registrados automáticamente por el Chatbot IAgo UNITEC"
            >
              <Bot size={14} />
              <span>Chatbot IAgo ({chatbotLeadsCount})</span>
            </button>

            {/* Elaborated Export CSV Button */}
            <button
              id="btn-pipeline-export-csv"
              type="button"
              onClick={handleExportCSV}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0 tabular-nums"
              title="Descargar CSV detallado con toda la información elaborada de los leads filtrados y métricas del Dashboard"
            >
              <Download size={14} />
              <span>Exportar CSV ({filteredLeads.length})</span>
            </button>

            {/* Add Lead Button */}
            <button
              type="button"
              onClick={() => onOpenLead(null)}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus size={16} />
              <span>Nuevo Lead</span>
            </button>
          </div>
        </div>
        
        {/* Controls Container */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          
          {/* Admin Advisor Filter */}
          {isAdmin && users.length > 0 && (
            <div className="flex items-center gap-1.5 bg-blue-50/70 px-2.5 py-1.5 rounded-lg border border-blue-200">
              <UserCheck size={14} className="text-blue-600 shrink-0" />
              <select
                className="bg-transparent text-xs font-bold text-blue-900 outline-none cursor-pointer max-w-[185px] truncate"
                value={selectedAdvisorId}
                onChange={e => setSelectedAdvisorId(e.target.value)}
              >
                <option value="all">Todos los Asesores ({leads.length})</option>
                {unassignedLeadsCount > 0 && (
                  <option value="__unassigned__">
                    Sin Vendedor Asignado ({unassignedLeadsCount})
                  </option>
                )}
                {users.map(u => {
                  const count = leads.filter(l => doesLeadBelongToAdvisor(l, u.id)).length;
                  return (
                    <option key={u.id} value={u.id}>
                      {u.name} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          )}
          
          {/* Search bar */}
          <div className="relative w-full sm:w-60">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
              <Search size={15} />
            </span>
            <input
              type="text"
              placeholder="Buscar cliente, empresa, país, nota..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 focus:border-blue-500 text-xs rounded-lg pl-8 pr-7 py-2 outline-none transition-all"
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

          {/* Month Filter (Mes) */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Calendar size={14} className="text-blue-600 shrink-0" />
            <select
              aria-label="Filtrar por mes"
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              value={monthFilter}
              onChange={e => setMonthFilter(e.target.value)}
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

          {/* Day Filter (Día) */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Clock size={14} className="text-blue-500 shrink-0" />
            <select
              aria-label="Filtrar por día"
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              value={dayFilter}
              onChange={e => setDayFilter(e.target.value)}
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

          {/* Origin / Category Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Linkedin size={14} className="text-[#0A66C2] shrink-0" />
            <select
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[160px] truncate"
              value={originFilter}
              onChange={e => setOriginFilter(e.target.value)}
            >
              <option value="all">Todos los Orígenes</option>
              {LEAD_ORIGIN_CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {/* Country Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Globe size={14} className="text-indigo-500 shrink-0" />
            <select 
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[140px] truncate"
              value={countryFilter}
              onChange={e => setCountryFilter(e.target.value)}
            >
              <option value="all">Todos los Países</option>
              {uniqueCountries.map(country => (
                <option key={country} value={country}>{country}</option>
              ))}
            </select>
          </div>

          {/* Segment/Objective Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Tag size={14} className="text-amber-500 shrink-0" />
            <select 
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer max-w-[150px] truncate"
              value={segmentFilter}
              onChange={e => setSegmentFilter(e.target.value)}
            >
              <option value="all">Todos los Segmentos</option>
              {uniqueSegments.map(segment => (
                <option key={segment} value={segment}>{segment}</option>
              ))}
            </select>
          </div>

          {/* Priority Filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
            <Filter size={14} className="text-slate-400 shrink-0" />
            <select 
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              value={priorityFilter}
              onChange={e => setPriorityFilter(e.target.value as Priority | 'all')}
            >
              <option value="all">Todas las prioridades</option>
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Baja</option>
            </select>
          </div>

          {/* Clear filters button */}
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="bg-rose-50 hover:bg-rose-100 text-rose-600 px-2.5 py-1.5 rounded-lg font-medium text-xs flex items-center gap-1 border border-rose-200 transition-colors cursor-pointer"
              title="Limpiar todos los filtros"
            >
              <X size={13} />
              Limpiar
            </button>
          )}

          {/* Bulk Actions Button */}
          {selectedLeads.size > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => setSelectedLeads(new Set())}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-2 rounded-lg font-semibold text-xs transition-colors cursor-pointer"
              >
                Deseleccionar ({selectedLeads.size})
              </button>
              {onVerifyLeads && (
                <button
                  type="button"
                  onClick={async () => {
                    const ids: string[] = Array.from(selectedLeads, id => String(id));
                    await onVerifyLeads(ids, 'verificado_activo');
                    setSelectedLeads(new Set());
                    setExportToast(`${ids.length} clientes marcados como Revisados y Verificados ✓.`);
                    setTimeout(() => setExportToast(null), 4000);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Marcar todos los clientes seleccionados como revisados/contactados"
                >
                  <CheckCircle2 size={14} />
                  Marcar Revisados ({selectedLeads.size})
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsBulkMessageModalOpen(true)}
                className="bg-indigo-100 hover:bg-indigo-200 text-indigo-700 px-3 py-2 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-indigo-200"
              >
                <Send size={14} />
                Mensaje Masivo ({selectedLeads.size})
              </button>
              {onDeleteMultipleLeads && (
                <button
                  type="button"
                  onClick={() => setIsBulkDeleteModalOpen(true)}
                  className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Depurar / eliminar clientes seleccionados de la cartera"
                >
                  <Trash2 size={14} />
                  Depurar / Eliminar ({selectedLeads.size})
                </button>
              )}
            </div>
          )}
        </div>

        {/* Barra de Segmentos de Cartera UNITEC, Control de Revisión (Check) y Depuración */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-700 mr-1 whitespace-nowrap shrink-0">
              Segmentos y Revisión:
            </span>

            {[
              { id: 'all' as const, label: `Todos (${roleScopedLeads.length})`, activeCls: 'bg-slate-900 text-white border-slate-900' },
              {
                id: 'pendiente_check' as const,
                label: `Pendientes Check (${unitecCounts.pendientesCheck})`,
                activeCls: 'bg-indigo-600 text-white border-indigo-600'
              },
              {
                id: 'revisado_check' as const,
                label: `Revisados ✓ (${unitecCounts.revisados})`,
                activeCls: 'bg-emerald-700 text-white border-emerald-700'
              },
              {
                id: 'en_riesgo' as const,
                label: `En riesgo 61-120d (${unitecCounts.enRiesgo})`,
                activeCls: 'bg-amber-600 text-white border-amber-600'
              },
              {
                id: 'inactivo' as const,
                label: `Inactivos +120d (${unitecCounts.inactivo})`,
                activeCls: 'bg-rose-600 text-white border-rose-600'
              },
              {
                id: 'activo' as const,
                label: `Activos ≤60d (${unitecCounts.activo})`,
                activeCls: 'bg-emerald-600 text-white border-emerald-600'
              },
              {
                id: 'sin_compras' as const,
                label: `Sin compras oct-2025 (${unitecCounts.sinCompras})`,
                activeCls: 'bg-slate-700 text-white border-slate-700'
              },
              {
                id: 'una_compra' as const,
                label: `1 sola compra (${unitecCounts.unaCompra})`,
                activeCls: 'bg-blue-600 text-white border-blue-600'
              },
              ...(unitecCounts.carteraVencida > 0
                ? [
                    {
                      id: 'cartera_vencida' as const,
                      label: `Cartera vencida (${unitecCounts.carteraVencida})`,
                      activeCls: 'bg-rose-700 text-white border-rose-700'
                    }
                  ]
                : []),
              ...(isAdmin && unitecCounts.sinVendedor > 0
                ? [
                    {
                      id: 'sin_vendedor' as const,
                      label: `Sin vendedor (${unitecCounts.sinVendedor})`,
                      activeCls: 'bg-slate-800 text-white border-slate-800'
                    }
                  ]
                : [])
            ].map(tab => {
              const isTabActive = unitecQuickFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUnitecQuickFilter(isTabActive && tab.id !== 'all' ? 'all' : tab.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 font-mono tabular-nums',
                    isTabActive
                      ? tab.activeCls
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  )}
                >
                  <span className="font-sans">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {filteredLeads.length > 0 && onDeleteMultipleLeads && (
              <button
                type="button"
                onClick={() => {
                  const targetSlice = filteredLeads.slice(0, 500);
                  const allChecked = targetSlice.every(l => selectedLeads.has(l.id));
                  const next = new Set(selectedLeads);
                  if (allChecked) {
                    targetSlice.forEach(l => next.delete(l.id));
                  } else {
                    targetSlice.forEach(l => next.add(l.id));
                  }
                  setSelectedLeads(next);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                title="Seleccionar clientes filtrados para envío masivo o depuración de cartera"
              >
                {filteredLeads.slice(0, 500).every(l => selectedLeads.has(l.id))
                  ? 'Quitar selección filtrada'
                  : `Seleccionar filtrados (${Math.min(filteredLeads.length, 500)})`}
              </button>
            )}

            <div className="flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
              <ArrowUpDown size={13} className="text-blue-600 shrink-0" />
              <select
                aria-label="Ordenar cartera"
                value={sortBy}
                onChange={e =>
                  setSortBy(e.target.value as 'call_priority' | 'active_first' | 'sales_desc' | 'recent')
                }
                className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              >
                <option value="call_priority">
                  Prioridad Llamadas (En riesgo / Inactivos + Mayor Venta)
                </option>
                <option value="active_first">Activos primero + Mayor Venta</option>
                <option value="sales_desc">Mayor Venta Histórica</option>
                <option value="recent">Actividad / Compra más reciente</option>
              </select>
            </div>
          </div>
        </div>

        {/* FILTRO AVANZADO: Mostrar únicamente 'Cliente LinkedIn' con Sub-opción de Segmentación por País */}
        <div
          className={cn(
            "rounded-xl border p-3.5 transition-all space-y-2.5",
            originFilter === 'Cliente LinkedIn'
              ? "bg-sky-50/70 border-[#0A66C2]/30"
              : "bg-slate-50/80 border-slate-200/90"
          )}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0">
                <Linkedin size={14} className="text-[#0A66C2] shrink-0" />
                Filtro Avanzado LinkedIn:
              </span>

              {/* Mode Switch: Todos vs Solo Cliente LinkedIn */}
              <div className="inline-flex items-center p-0.5 bg-white rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setOriginFilter('all')}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums",
                    originFilter === 'all'
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Todos ({roleScopedLeads.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOriginFilter(originFilter === 'Cliente LinkedIn' ? 'all' : 'Cliente LinkedIn')}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums",
                    originFilter === 'Cliente LinkedIn'
                      ? "bg-[#0A66C2] text-white shadow-2xs"
                      : "text-[#0A66C2] hover:bg-sky-50"
                  )}
                >
                  <Linkedin size={12} />
                  Solo &apos;Cliente LinkedIn&apos; ({linkedInLeadsCount})
                </button>
              </div>

              {/* Sub-opción directa: Selector de País para Cliente LinkedIn */}
              <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-sky-200">
                <Globe size={13} className="text-[#0A66C2] shrink-0" />
                <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap shrink-0">
                  Sub-opción País (LinkedIn):
                </span>
                <select
                  className="bg-transparent text-xs font-bold text-[#0A66C2] outline-none cursor-pointer tabular-nums"
                  value={originFilter === 'Cliente LinkedIn' ? countryFilter : 'all'}
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    setOriginFilter('Cliente LinkedIn');
                    setCountryFilter(nextCountry);
                  }}
                >
                  <option value="all">Todos los países ({linkedInLeadsCount})</option>
                  {linkedInCountryBreakdown.map(([paisName, stats]) => (
                    <option key={paisName} value={paisName}>
                      {paisName} ({stats.count})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Resumen en vivo del segmento filtrado */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
              <span>
                Mostrando: <strong className="text-slate-900">{filteredLeads.length}</strong> leads
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Nuevo: <strong className="text-slate-800">{filteredLeads.filter(l => l.estado === 'no_contactado').length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                En Proceso: <strong className="text-amber-700">{filteredLeads.filter(l => l.estado === 'contactado' || l.estado === 'cotizacion').length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Cerrado: <strong className="text-emerald-700">{filteredLeads.filter(l => l.estado === 'cerrado').length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Valor: <strong className="text-indigo-700">{formatCurrency(filteredLeads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0))}</strong>
              </span>
            </div>
          </div>

          {/* Botones de Sub-segmentación por País */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-200/70 custom-scrollbar">
            <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1 whitespace-nowrap shrink-0 mr-1">
              <MapPin size={12} className={originFilter === 'Cliente LinkedIn' ? "text-[#0A66C2]" : "text-indigo-600"} />
              {originFilter === 'Cliente LinkedIn'
                ? "Sub-segmentación de 'Cliente LinkedIn' por País:"
                : "Segmentación rápida por País:"}
            </span>
            <button
              type="button"
              onClick={() => setCountryFilter('all')}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 border tabular-nums",
                countryFilter === 'all'
                  ? originFilter === 'Cliente LinkedIn'
                    ? "bg-[#0A66C2] text-white border-[#0A66C2]"
                    : "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
              )}
            >
              Todos los Países ({originFilter === 'Cliente LinkedIn' ? linkedInLeadsCount : roleScopedLeads.length})
            </button>
            {(originFilter === 'Cliente LinkedIn'
              ? linkedInCountryBreakdown.map(([p, s]) => [p, s.count] as [string, number])
              : countryBreakdownForOrigin
            ).map(([paisName, count]) => {
              const isCountryActive = countryFilter.toLowerCase() === paisName.toLowerCase();
              return (
                <button
                  key={paisName}
                  type="button"
                  onClick={() => setCountryFilter(isCountryActive ? 'all' : paisName)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 border flex items-center gap-1.5 tabular-nums",
                    isCountryActive
                      ? originFilter === 'Cliente LinkedIn'
                        ? "bg-[#0A66C2] text-white border-[#0A66C2] shadow-2xs"
                        : "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40"
                  )}
                >
                  <span>{paisName}</span>
                  <span
                    className={cn(
                      "text-[10px] px-1.5 py-0.2 rounded font-bold font-mono tabular-nums",
                      isCountryActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Portfolio Table View OR Kanban Board Container */}
      {viewMode === 'table' ? (
        <div className="flex-1 p-4 md:p-6 pb-16 space-y-4">
          {(() => {
            const PAGE_SIZE = 100;
            const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
            const safePage = Math.min(tablePage, totalPages);
            const startIdx = (safePage - 1) * PAGE_SIZE;
            const pageLeads = filteredLeads.slice(startIdx, startIdx + PAGE_SIZE);
            const allPageSelected =
              pageLeads.length > 0 && pageLeads.every(l => selectedLeads.has(l.id));

            return (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    Mostrando{' '}
                    <strong className="text-slate-900">
                      {filteredLeads.length === 0 ? 0 : startIdx + 1}–
                      {Math.min(startIdx + PAGE_SIZE, filteredLeads.length)}
                    </strong>{' '}
                    de <strong className="text-slate-900">{filteredLeads.length}</strong> clientes
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setTablePage(p => Math.max(1, p - 1))}
                        className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        Anterior
                      </button>
                      <span className="text-slate-600">
                        Página {safePage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setTablePage(p => Math.min(totalPages, p + 1))}
                        className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        Siguiente
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 w-9">
                          <input
                            type="checkbox"
                            checked={allPageSelected}
                            onChange={() => selectAllColumn(pageLeads)}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 cursor-pointer"
                            title="Seleccionar página actual"
                          />
                        </th>
                        <th className="px-3 py-2.5 font-semibold">Check / Revisión</th>
                        <th className="px-3 py-2.5 font-semibold">Razón Social / Contacto</th>
                        <th className="px-3 py-2.5 font-semibold">NIT / Ciudad</th>
                        <th className="px-3 py-2.5 font-semibold">Estado Cliente</th>
                        <th className="px-3 py-2.5 font-semibold">Etapa CRM</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Últ. Compra</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Facturas</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Venta Oct-2025</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Cartera Vencida</th>
                        <th className="px-3 py-2.5 font-semibold">Asesor</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pageLeads.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="px-4 py-12 text-center text-slate-400">
                            No hay clientes que coincidan con los filtros seleccionados.
                          </td>
                        </tr>
                      ) : (
                        pageLeads.map(lead => {
                          const ownerId = getEffectiveLeadOwnerId(lead, users);
                          const ownerUser = findUserByCanonicalId(ownerId, users);
                          const segColor =
                            lead.segmentoCliente === 'activo'
                              ? 'text-emerald-700'
                              : lead.segmentoCliente === 'en_riesgo'
                              ? 'text-amber-700'
                              : lead.segmentoCliente === 'inactivo'
                              ? 'text-rose-700'
                              : 'text-slate-500';
                          const saleVal = Number(lead.ventaNetaHistorica ?? lead.valorEstimado ?? 0);

                          return (
                            <tr
                              key={lead.id}
                              onClick={() => onOpenLead(lead)}
                              className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                            >
                              <td
                                className="px-3 py-2.5"
                                onClick={e => {
                                  e.stopPropagation();
                                  toggleLeadSelection(lead.id);
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedLeads.has(lead.id)}
                                  onChange={() => {}}
                                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 cursor-pointer"
                                />
                              </td>
                              <td className="px-3 py-2.5" onClick={e => e.stopPropagation()}>
                                {(() => {
                                  const checked = isLeadChecked(lead);
                                  const vStatus = getLeadVerificationStatus(lead);
                                  return (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (onVerifyLeads) {
                                            void onVerifyLeads(
                                              [String(lead.id)],
                                              checked ? 'pendiente' : 'verificado_activo'
                                            );
                                          }
                                        }}
                                        className={cn(
                                          'p-1 rounded-md border transition-colors cursor-pointer shrink-0',
                                          checked
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                                            : 'bg-white border-slate-200 text-slate-400 hover:text-emerald-600 hover:border-emerald-300'
                                        )}
                                        title={checked ? 'Revisado ✓ (clic para revertir a pendiente)' : 'Marcar como Revisado / Contactado ✓'}
                                      >
                                        {checked ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                                      </button>
                                      <select
                                        aria-label="Resultado de revisión"
                                        value={vStatus}
                                        onChange={e => {
                                          const nextVal = e.target.value as LeadVerificationStatus;
                                          if (onVerifyLeads) {
                                            void onVerifyLeads([String(lead.id)], nextVal);
                                          }
                                        }}
                                        className={cn(
                                          'border rounded-md px-1.5 py-1 text-[11px] font-semibold outline-none cursor-pointer max-w-[138px]',
                                          vStatus === 'verificado_activo'
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                            : vStatus === 'contactado_seguimiento'
                                            ? 'bg-blue-50 border-blue-200 text-blue-800'
                                            : vStatus === 'no_contesta'
                                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                                            : vStatus === 'no_es_cliente'
                                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                                            : 'bg-white border-slate-200 text-slate-600'
                                        )}
                                      >
                                        <option value="pendiente">Pendiente</option>
                                        <option value="verificado_activo">✓ Verificado</option>
                                        <option value="contactado_seguimiento">✓ Seguimiento</option>
                                        <option value="no_contesta">No contesta</option>
                                        <option value="no_es_cliente">No es cliente</option>
                                      </select>
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="px-3 py-2.5 max-w-[240px]">
                                <div className="font-semibold text-slate-900 truncate">
                                  {lead.empresa || `${lead.nombre} ${lead.apellido}`.trim()}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {lead.nombre} {lead.apellido}
                                  {lead.telefono ? ` · ${lead.telefono}` : ''}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono tabular-nums">
                                <div className="text-slate-800">{lead.nit || '—'}</div>
                                <div className="font-sans text-[11px] text-slate-500 truncate max-w-[130px]">
                                  {lead.ciudad || normalizeLeadCountry(lead.pais)}
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <span className={cn('font-semibold', segColor)}>
                                  {lead.estadoClienteLabel || 'En gestión CRM'}
                                </span>
                                {lead.diasSinComprar !== null && lead.diasSinComprar !== undefined && (
                                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                    {lead.diasSinComprar} días sin comprar
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2.5" onClick={e => e.stopPropagation()}>
                                <select
                                  value={lead.estado}
                                  onChange={e =>
                                    onUpdateStatus(String(lead.id), e.target.value as LeadStatus)
                                  }
                                  className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-700 outline-none cursor-pointer"
                                >
                                  {COLUMNS.map(c => (
                                    <option key={c.id} value={c.id}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                                {lead.ultimaCompra || '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                                {lead.numFacturas !== null && lead.numFacturas !== undefined
                                  ? lead.numFacturas
                                  : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                                ${Math.round(saleVal).toLocaleString('es-CO')}
                              </td>
                              <td
                                className={cn(
                                  'px-3 py-2.5 text-right font-mono tabular-nums',
                                  (lead.carteraVencida || 0) > 0
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-slate-400'
                                )}
                              >
                                {(lead.carteraVencida || 0) > 0
                                  ? `$${Math.round(lead.carteraVencida || 0).toLocaleString('es-CO')}`
                                  : '$0'}
                              </td>
                              <td className="px-3 py-2.5" onClick={e => e.stopPropagation()}>
                                {isAdmin ? (
                                  <select
                                    value={ownerId || ''}
                                    onChange={e => {
                                      const nextId = e.target.value;
                                      const nextU = users.find(u => u.id === nextId);
                                      void onUpdateLead({
                                        ...lead,
                                        assignedTo: nextId,
                                        createdBy: nextId || '',
                                        createdByName: nextU?.name || 'Sin Vendedor Asignado'
                                      });
                                    }}
                                    className="bg-white border border-slate-200 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 max-w-[155px] truncate outline-none focus:border-blue-500 cursor-pointer"
                                  >
                                    <option value="">Sin asignar</option>
                                    {users.map(u => (
                                      <option key={u.id} value={u.id}>
                                        {u.name}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-slate-600 truncate block max-w-[140px]">
                                    {ownerUser?.name || currentUser.name}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right" onClick={e => e.stopPropagation()}>
                                {onDeleteLead && (
                                  <button
                                    type="button"
                                    onClick={() => setLeadToDelete(lead)}
                                    className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                                    title="Eliminar de mi cartera"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
      <div className="flex-1 overflow-x-auto p-4 md:p-6 pb-16">
        <div className="flex gap-4 md:gap-6 min-w-max items-start">
          {COLUMNS.map((column) => {
            const columnLeads = filteredLeads.filter((l) => l.estado === column.id);
            const columnTotal = columnLeads.reduce((acc, l) => acc + (l.valorEstimado || 0), 0);
            const isDraggedOver = dragOverCol === column.id;
            const visibleLimit = kanbanColLimits[column.id] || 60;
            const renderedColumnLeads = columnLeads.slice(0, visibleLimit);
            const remainingInColumn = Math.max(0, columnLeads.length - renderedColumnLeads.length);

            return (
              <div 
                key={column.id} 
                className={cn(
                  "w-72 md:w-80 flex flex-col max-h-[75vh] rounded-2xl border transition-all duration-200",
                  isDraggedOver 
                    ? "bg-blue-50/70 border-blue-300 shadow-inner ring-2 ring-blue-500/10 scale-[1.01]" 
                    : "bg-slate-100/60 border-slate-200/70"
                )}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverCol !== column.id) setDragOverCol(column.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragOverCol(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const rawId = e.dataTransfer.getData('text/plain') || draggedLeadIdRef.current;
                  draggedLeadIdRef.current = null;
                  if (rawId) {
                    onUpdateStatus(String(rawId), column.id);
                  }
                }}
              >
                {/* Column Header */}
                <div className="p-4 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <div 
                      className="cursor-pointer pt-0.5" 
                      onClick={(e) => {
                        e.stopPropagation();
                        selectAllColumn(columnLeads);
                      }}
                      title="Seleccionar todos los de esta columna"
                    >
                      <input 
                        type="checkbox" 
                        checked={columnLeads.length > 0 && columnLeads.every(l => selectedLeads.has(l.id))}
                        onChange={() => {}}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </div>
                    <h3 className="font-bold text-slate-800 text-sm md:text-base">{column.label}</h3>
                    <span className="bg-slate-200 text-slate-700 text-[11px] font-extrabold px-2 py-0.5 rounded-full font-mono tabular-nums">
                      {columnLeads.length}
                    </span>
                  </div>
                  <button className="text-slate-400 hover:text-slate-600 p-1">
                    <MoreVertical size={14} />
                  </button>
                </div>
                
                {/* Column Total Value */}
                <div className="px-4 pb-3 text-xs font-semibold text-slate-500 shrink-0 border-b border-slate-200/55 font-mono tabular-nums">
                  Total: <span className="text-slate-700 font-bold">{formatCurrency(columnTotal)}</span>
                </div>

                {/* Draggable Cards area */}
                <div className="p-3 md:p-4 overflow-y-auto flex-1 space-y-3 custom-scrollbar min-h-[300px]">
                  {renderedColumnLeads.map((lead) => (
                    <div
                      key={lead.id}
                      onClick={() => onOpenLead(lead)}
                      draggable
                      onDragStart={(e) => {
                        const idStr = String(lead.id);
                        draggedLeadIdRef.current = idStr;
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', idStr);
                        e.currentTarget.classList.add('opacity-40');
                      }}
                      onDragEnd={(e) => {
                        draggedLeadIdRef.current = null;
                        setDragOverCol(null);
                        e.currentTarget.classList.remove('opacity-40');
                      }}
                      className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all cursor-grab active:cursor-grabbing group select-none relative hover:border-indigo-200"
                    >
                      <div className="flex justify-between items-start gap-2 mb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div 
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLeadSelection(lead.id);
                            }}
                            className="shrink-0 pt-0.5"
                          >
                            <input 
                              type="checkbox" 
                              checked={selectedLeads.has(lead.id)}
                              onChange={() => {}}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                          </div>
                          {lead.fotoUrl ? (
                            <img 
                              src={lead.fotoUrl} 
                              alt={lead.nombre} 
                              draggable={false}
                              className="w-9 h-9 rounded-full object-cover border border-slate-100 shrink-0" 
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-xs shrink-0">
                              {(lead.nombre?.[0] || '').toUpperCase()}{(lead.apellido?.[0] || '').toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors truncate">
                              {lead.nombre} {lead.apellido}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">{lead.empresa}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {lead.priority && (
                            <span className={cn("text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase", PRIORITY_CONFIG[lead.priority].color)}>
                              {PRIORITY_CONFIG[lead.priority].label}
                            </span>
                          )}
                          {onDeleteLead && (
                            <button
                              type="button"
                              title="Eliminar lead"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLeadToDelete(lead);
                              }}
                              className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 transition-colors opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 mt-3.5">
                        {/* Categoría Cliente LinkedIn, Segmento UNITEC y Ubicación */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          {isLinkedInLead(lead) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[#0A66C2]/10 text-[#0A66C2] border border-[#0A66C2]/25 px-2 py-0.5 rounded-full">
                              <Linkedin size={10} />
                              Cliente LinkedIn
                            </span>
                          )}
                          {isChatbotIagoLead(lead) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200 px-2 py-0.5 rounded-full">
                              <Bot size={10} />
                              Chatbot IAgo
                            </span>
                          )}
                          {lead.estadoClienteLabel && (
                            <span
                              className={cn(
                                'font-semibold',
                                lead.segmentoCliente === 'activo'
                                  ? 'text-emerald-700'
                                  : lead.segmentoCliente === 'en_riesgo'
                                  ? 'text-amber-700'
                                  : lead.segmentoCliente === 'inactivo'
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                              )}
                            >
                              {lead.estadoClienteLabel}
                            </span>
                          )}
                          {lead.estadoClienteLabel && <span aria-hidden="true">·</span>}
                          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                            <MapPin size={11} className="text-indigo-500 shrink-0" />
                            {lead.ciudad ? `${lead.ciudad}, ${normalizeLeadCountry(lead.pais)}` : normalizeLeadCountry(lead.pais)}
                          </span>
                        </div>

                        {(lead.nit || lead.numFacturas !== undefined) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                            {lead.nit && <span>NIT {lead.nit}</span>}
                            {lead.nit && lead.numFacturas !== undefined && lead.numFacturas !== null && (
                              <span aria-hidden="true">·</span>
                            )}
                            {lead.numFacturas !== undefined && lead.numFacturas !== null && (
                              <span>
                                {lead.numFacturas} {lead.numFacturas === 1 ? 'factura' : 'facturas'}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-x-3 gap-y-1.5 font-mono tabular-nums">
                          <div className="flex items-center text-xs text-slate-600 gap-1.5 font-bold">
                            <DollarSign size={13} className="text-emerald-500 shrink-0" />
                            <span className="text-slate-800">{formatCurrency(lead.valorEstimado)}</span>
                          </div>
                          {lead.telefono && (
                            <div className="flex items-center text-[11px] text-slate-400 gap-1.5">
                              <Phone size={11} className="text-slate-400 shrink-0" />
                              <span className="truncate">{lead.telefono}</span>
                            </div>
                          )}
                        </div>

                        {/* Assertive Commercial Comment / Latest Note on Sales Funnel Card */}
                        {(() => {
                          const latestNoteText = lead.notas && lead.notas.length > 0 ? lead.notas[0].content : '';
                          const rawSummary = latestNoteText || lead.detalles || '';
                          if (!rawSummary.trim()) return null;

                          const lower = rawSummary.toLowerCase();
                          let assertiveTag = 'Gestión Comercial';
                          let tagColors = 'bg-slate-100 text-slate-700 border-slate-200';

                          if (lower.includes('aliado') || lower.includes('instrucciones') || lower.includes('jd')) {
                            assertiveTag = 'Aliado Estratégico / Pendiente JD';
                            tagColors = 'bg-blue-50 text-blue-800 border-blue-200';
                          } else if (lower.includes('divide') || lower.includes('dividida')) {
                            assertiveTag = 'Cotización Dividida';
                            tagColors = 'bg-sky-50 text-sky-800 border-sky-200';
                          } else if (lower.includes('proforma') || lower.includes('cotizaci')) {
                            assertiveTag = 'Proforma / Cotización';
                            tagColors = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                          } else if (lower.includes('acuerdo') || lower.includes('representacion')) {
                            assertiveTag = 'Acuerdo Representación';
                            tagColors = 'bg-sky-50 text-sky-800 border-sky-200';
                          } else if (lower.includes('precio') || lower.includes('forma de pago')) {
                            assertiveTag = 'Negociación / Precios';
                            tagColors = 'bg-amber-50 text-amber-800 border-amber-200';
                          }

                          return (
                            <div className="bg-slate-50/90 border border-slate-200/80 rounded-lg p-2 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className={cn("text-[9px] font-extrabold px-1.5 py-0.5 rounded border uppercase tracking-tight", tagColors)}>
                                  {assertiveTag}
                                </span>
                                {lead.notas && lead.notas.length > 0 && (
                                  <span className="text-[9px] text-slate-400 font-mono">
                                    {lead.notas.length} {lead.notas.length === 1 ? 'nota' : 'notas'}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-700 leading-snug line-clamp-2" title={rawSummary}>
                                {rawSummary}
                              </p>
                            </div>
                          );
                        })()}

                        {/* Pending Task Badge */}
                        {(() => {
                          const leadPendingTasks = tasks.filter(t => String(t.leadId) === String(lead.id) && !t.completed);
                          if (leadPendingTasks.length === 0) return null;
                          const topTask = leadPendingTasks[0];
                          return (
                            <div className="bg-amber-50/80 border border-amber-200 rounded-lg px-2 py-1 text-[10px] text-amber-900 flex items-start gap-1.5">
                              <ListTodo size={11} className="text-amber-600 shrink-0 mt-0.5" />
                              <span className="font-semibold line-clamp-2" title={topTask.title}>
                                {topTask.title}
                              </span>
                            </div>
                          );
                        })()}

                        {/* Advisor Traceability & 1-Click Check Verification Row */}
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 pt-1">
                          <span className="flex items-center gap-1 truncate" title="Asesor Comercial responsable">
                            <UserCheck size={11} className="text-indigo-500 shrink-0" />
                            <span className="font-medium truncate">
                              {findUserByCanonicalId(getEffectiveLeadOwnerId(lead, users), users)?.name || lead.createdByName || 'Sin asignar'}
                            </span>
                          </span>
                          {onVerifyLeads && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const checked = isLeadChecked(lead);
                                void onVerifyLeads(
                                  [String(lead.id)],
                                  checked ? 'pendiente' : 'verificado_activo'
                                );
                              }}
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer shrink-0',
                                isLeadChecked(lead)
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
                              )}
                              title={
                                isLeadChecked(lead)
                                  ? `${VERIFICATION_LABELS[getLeadVerificationStatus(lead)]} (clic para revertir)`
                                  : 'Hacer check de revisión / contactado'
                              }
                            >
                              {isLeadChecked(lead) ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                              <span>{isLeadChecked(lead) ? 'Revisado ✓' : 'Check'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Stage controls: Quick Prev/Next stage arrows + Dropdown column changer */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {(() => {
                          const colIdx = COLUMNS.findIndex(c => c.id === lead.estado);
                          const prevCol = colIdx > 0 ? COLUMNS[colIdx - 1] : null;
                          const nextCol = colIdx >= 0 && colIdx < COLUMNS.length - 1 ? COLUMNS[colIdx + 1] : null;
                          return (
                            <>
                              <button
                                type="button"
                                disabled={!prevCol}
                                title={prevCol ? `Mover a ${prevCol.label}` : 'Primera etapa'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (prevCol) onUpdateStatus(String(lead.id), prevCol.id);
                                }}
                                className="p-1 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-slate-600 hover:text-indigo-700 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors shrink-0"
                              >
                                <ChevronLeft size={13} />
                              </button>
                              <select 
                                value={lead.estado}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  onUpdateStatus(String(lead.id), e.target.value as LeadStatus);
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className={cn(
                                  "text-[10px] px-2 py-1 rounded border flex-1 font-bold appearance-none outline-none cursor-pointer text-center",
                                  column.color
                                )}
                              >
                                {COLUMNS.map(c => (
                                  <option key={c.id} value={c.id}>{c.label}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!nextCol}
                                title={nextCol ? `Avanzar a ${nextCol.label}` : 'Última etapa'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (nextCol) onUpdateStatus(String(lead.id), nextCol.id);
                                }}
                                className="p-1 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-slate-600 hover:text-indigo-700 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors shrink-0"
                              >
                                <ChevronRight size={13} />
                              </button>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                  {remainingInColumn > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setKanbanColLimits(prev => ({
                          ...prev,
                          [column.id]: (prev[column.id] || 60) + 80
                        }))
                      }
                      className="w-full py-2.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer font-mono tabular-nums"
                    >
                      Mostrar más ({remainingInColumn} restantes)
                    </button>
                  )}
                  {columnLeads.length === 0 && (
                    <div className="text-center py-10 text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl bg-white/40">
                      Sin leads en esta etapa
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {isBulkMessageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => !isSendingBulk && setIsBulkMessageModalOpen(false)} />
          <div className="relative bg-white w-full max-w-lg rounded-2xl shadow-xl p-6">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-lg font-bold text-slate-800">Envío de Mensaje Masivo</h2>
                <p className="text-sm text-slate-500">{selectedLeads.size} leads seleccionados.</p>
              </div>
              <button onClick={() => !isSendingBulk && setIsBulkMessageModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              {templates.length > 0 ? (
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Selecciona una Plantilla</label>
                  <select 
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500 bg-slate-50"
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    disabled={isSendingBulk}
                  >
                    <option value="">Seleccionar Plantilla...</option>
                    {templates.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.type})</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="bg-slate-100 p-4 rounded-xl border border-dashed border-slate-300 text-center text-sm text-slate-500">
                  No tienes plantillas creadas. Ve a "Mis Mensajes" en el menú principal para crear una.
                </div>
              )}

              {selectedTemplateId && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-700 whitespace-pre-wrap">
                  <p className="text-xs font-bold text-slate-500 uppercase mb-2">Vista Previa (El nombre variará por lead)</p>
                  {templates.find(t => t.id === selectedTemplateId)?.content}
                </div>
              )}
            </div>

            <div className="mt-8 flex justify-end gap-3">
              <button 
                onClick={() => setIsBulkMessageModalOpen(false)}
                className="px-4 py-2 text-slate-600 font-medium hover:bg-slate-100 rounded-lg transition-colors"
                disabled={isSendingBulk}
              >
                Cancelar
              </button>
              <button 
                onClick={handleSendBulkMessage}
                disabled={!selectedTemplateId || isSendingBulk || templates.length === 0}
                className="px-4 py-2 bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors shadow-sm flex items-center justify-center gap-2 min-w-[140px]"
              >
                {isSendingBulk ? (
                  <span className="animate-pulse">Enviando...</span>
                ) : (
                  <>
                    <Send size={16} /> Enviar a {selectedLeads.size} Leads
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Single Lead Delete Confirmation */}
      {leadToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" 
            onClick={() => !isDeletingLead && setLeadToDelete(null)} 
          />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Eliminar Lead</h3>
                <p className="text-xs text-slate-600 mt-1">
                  ¿Estás seguro de que deseas eliminar permanentemente a{' '}
                  <span className="font-semibold text-slate-900">{leadToDelete.nombre} {leadToDelete.apellido}</span>
                  {leadToDelete.empresa ? ` (${leadToDelete.empresa})` : ''}?
                </p>
                <p className="text-[11px] text-rose-600 mt-1 font-medium">Esta acción no se puede deshacer.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeletingLead}
                onClick={() => setLeadToDelete(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingLead}
                onClick={async () => {
                  if (!onDeleteLead) return;
                  setIsDeletingLead(true);
                  try {
                    await onDeleteLead(leadToDelete.id);
                    setLeadToDelete(null);
                  } catch (err) {
                    console.error("Error al eliminar lead:", err);
                  } finally {
                    setIsDeletingLead(false);
                  }
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isDeletingLead ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                {isDeletingLead ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bulk Lead Delete Confirmation */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" 
            onClick={() => !isDeletingBulk && setIsBulkDeleteModalOpen(false)} 
          />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Depurar / Eliminar de Cartera</h3>
                <p className="text-xs text-slate-600 mt-1">
                  ¿Confirmas retirar los{' '}
                  <span className="font-bold text-rose-600 font-mono tabular-nums">{selectedLeads.size}</span>{' '}
                  registros seleccionados de tu cartera activa?
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Quedarán ocultos del Pipeline comercial y respaldados en la Papelera de Administración.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeletingBulk}
                onClick={() => setIsBulkDeleteModalOpen(false)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingBulk}
                onClick={async () => {
                  if (!onDeleteMultipleLeads) return;
                  setIsDeletingBulk(true);
                  try {
                    await onDeleteMultipleLeads(Array.from(selectedLeads));
                    setSelectedLeads(new Set());
                    setIsBulkDeleteModalOpen(false);
                  } catch (err) {
                    console.error("Error en eliminación masiva:", err);
                  } finally {
                    setIsDeletingBulk(false);
                  }
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isDeletingBulk ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                {isDeletingBulk ? 'Eliminando...' : `Sí, eliminar (${selectedLeads.size})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
