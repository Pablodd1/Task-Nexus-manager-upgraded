import { useState, useMemo } from 'react';
import { Lead, User, Notification, BackupRecord, LeadStatus } from '../types';
import { formatCurrency, cn } from '../utils';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  Filter,
  Globe,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  Wrench,
  ExternalLink
} from 'lucide-react';

interface SystemDiagnosticsPanelProps {
  leads: Lead[];
  deletedLeads: Lead[];
  users: User[];
  notifications: Notification[];
  backups: BackupRecord[];
  currentUser: User;
  onSaveLead: (lead: Lead) => Promise<void>;
  onOpenLead?: (lead: Lead) => void;
}

interface SystemEventItem {
  id: string;
  timestamp: string;
  type: 'note_proforma' | 'status_change' | 'lead_created' | 'lead_deleted' | 'backup' | 'notification';
  typeLabel: string;
  actor: string;
  leadId?: string;
  leadName?: string;
  leadCompany?: string;
  country?: string;
  assignedToName?: string;
  description: string;
}

const VALID_STATUSES: LeadStatus[] = ['no_contactado', 'contactado', 'cotizacion', 'cerrado', 'perdido'];

const STATUS_LABELS: Record<string, string> = {
  no_contactado: 'No Contactado',
  contactado: 'Contactado',
  cotizacion: 'En Cotización',
  cerrado: 'Venta Cerrada',
  perdido: 'Perdido'
};

export function SystemDiagnosticsPanel({
  leads,
  deletedLeads,
  users,
  notifications,
  backups,
  currentUser,
  onSaveLead,
  onOpenLead
}: SystemDiagnosticsPanelProps) {
  const [isFixing, setIsFixing] = useState(false);
  const [fixResultMessage, setFixResultMessage] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<'all' | 'note_proforma' | 'status_change' | 'lead_deleted' | 'lead_created'>('all');
  const [searchModified, setSearchModified] = useState('');

  // Helper to infer country from phone prefix or details if missing
  const inferLeadCountry = (lead: Lead, ownerUser?: User): string => {
    const current = (lead.pais || '').trim();
    if (current && current.toLowerCase() !== 'sin país' && current.toLowerCase() !== 'sin pais') {
      return current;
    }
    const phone = (lead.telefono || '').replace(/\s+/g, '');
    const details = `${lead.detalles || ''} ${lead.empresa || ''}`.toLowerCase();

    if (phone.startsWith('+54') || phone.startsWith('54') || details.includes('rosario') || details.includes('buenos aires') || details.includes('argentina')) {
      return 'Argentina';
    }
    if (phone.startsWith('+595') || phone.startsWith('595') || details.includes('ciudad del este') || details.includes('asuncion') || details.includes('paraguay')) {
      return 'Paraguay';
    }
    if (phone.startsWith('+593') || phone.startsWith('593') || details.includes('guayaquil') || details.includes('quito') || details.includes('cuenca') || details.includes('ecuador')) {
      return 'Ecuador';
    }
    if (phone.startsWith('+591') || phone.startsWith('591') || details.includes('santa cruz') || details.includes('bolivia')) {
      return 'Bolivia';
    }
    if (ownerUser?.country && ownerUser.country !== 'Global') {
      return ownerUser.country;
    }
    return 'Ecuador';
  };

  // 1. Validation Check on all active leads (country, assignedTo, status)
  const diagnosticSummary = useMemo(() => {
    const missingCountry: Lead[] = [];
    const missingAssignedTo: Lead[] = [];
    const missingStatus: Lead[] = [];
    const flaggedLeadsMap = new Map<string, { lead: Lead; issues: string[] }>();

    leads.forEach(lead => {
      const issues: string[] = [];
      const trimmedCountry = (lead.pais || '').trim();
      if (!trimmedCountry || trimmedCountry.toLowerCase() === 'sin país' || trimmedCountry.toLowerCase() === 'sin pais') {
        missingCountry.push(lead);
        issues.push('Falta País (country)');
      }

      const assignedUserExists = Boolean(lead.assignedTo && users.some(u => u.id === lead.assignedTo));
      if (!lead.assignedTo || !assignedUserExists) {
        missingAssignedTo.push(lead);
        issues.push('Falta Asesor Asignado (assignedTo)');
      }

      if (!lead.estado || !VALID_STATUSES.includes(lead.estado)) {
        missingStatus.push(lead);
        issues.push('Estado inválido o vacío (status)');
      }

      if (issues.length > 0) {
        flaggedLeadsMap.set(lead.id, { lead, issues });
      }
    });

    const byCountry = leads.reduce((acc, l) => {
      const c = (l.pais || '').trim() || 'Sin país';
      acc[c] = (acc[c] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const byStatus = leads.reduce((acc, l) => {
      const s = l.estado || 'sin_estado';
      acc[s] = (acc[s] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return {
      totalActive: leads.length,
      totalDeleted: deletedLeads.length,
      missingCountry,
      missingAssignedTo,
      missingStatus,
      flaggedLeads: Array.from(flaggedLeadsMap.values()),
      byCountry,
      byStatus
    };
  }, [leads, deletedLeads, users]);

  // Fix Missing Data handler
  const handleFixMissingData = async () => {
    setIsFixing(true);
    setFixResultMessage(null);
    try {
      const defaultSalesAdvisor =
        users.find(u => u.id === 'u6' || u.name.toLowerCase().includes('alexander')) ||
        users.find(u => u.role === 'sales') ||
        currentUser;

      let fixedCount = 0;

      for (const { lead } of diagnosticSummary.flaggedLeads) {
        const ownerId =
          (lead.assignedTo && users.some(u => u.id === lead.assignedTo) ? lead.assignedTo : '') ||
          (lead.createdBy && users.some(u => u.id === lead.createdBy) ? lead.createdBy : '') ||
          defaultSalesAdvisor.id;

        const ownerUser = users.find(u => u.id === ownerId) || defaultSalesAdvisor;
        const resolvedCountry = inferLeadCountry(lead, ownerUser);
        const resolvedStatus: LeadStatus = VALID_STATUSES.includes(lead.estado)
          ? lead.estado
          : lead.valorEstimado > 0
          ? 'cotizacion'
          : 'no_contactado';

        const updatedLead: Lead = {
          ...lead,
          pais: resolvedCountry,
          assignedTo: ownerUser.id,
          createdBy: lead.createdBy || ownerUser.id,
          createdByName: lead.createdByName || ownerUser.name,
          estado: resolvedStatus,
          historial: [
            {
              id: Date.now().toString() + '-' + Math.random().toString(36).slice(2, 6),
              action: `Diagnóstico Automático: País (${resolvedCountry}), Asesor (${ownerUser.name}), Estado (${STATUS_LABELS[resolvedStatus]}) verificados`,
              timestamp: new Date().toISOString(),
              user: currentUser.name
            },
            ...(lead.historial || [])
          ]
        };

        await onSaveLead(updatedLead);
        fixedCount++;
      }

      setFixResultMessage(
        fixedCount > 0
          ? `Se corrigieron y sincronizaron exitosamente ${fixedCount} leads con campos faltantes.`
          : 'Todos los leads activos ya cuentan con País (country), Asesor (assignedTo) y Estado (status) válidos.'
      );
    } catch (err: any) {
      setFixResultMessage(`Error al reparar datos: ${err?.message || 'Error desconocido'}`);
    } finally {
      setIsFixing(false);
    }
  };

  // 2. Last Modified Timestamps table to verify recent persistence
  const leadsWithTimestamps = useMemo(() => {
    return leads
      .map(lead => {
        const timestamps: { time: number; iso: string; label: string }[] = [];

        if (lead.notas && lead.notas.length > 0) {
          lead.notas.forEach(n => {
            const t = new Date(n.timestamp).getTime();
            if (!isNaN(t)) {
              timestamps.push({
                time: t,
                iso: n.timestamp,
                label: `Nota: ${n.content.slice(0, 70)}${n.content.length > 70 ? '...' : ''}`
              });
            }
          });
        }

        if (lead.historial && lead.historial.length > 0) {
          lead.historial.forEach(h => {
            const t = new Date(h.timestamp).getTime();
            if (!isNaN(t)) {
              timestamps.push({
                time: t,
                iso: h.timestamp,
                label: `${h.action} (${h.user})`
              });
            }
          });
        }

        if (lead.lastContacted) {
          const t = new Date(lead.lastContacted).getTime();
          if (!isNaN(t)) {
            timestamps.push({
              time: t,
              iso: lead.lastContacted,
              label: 'Último contacto registrado'
            });
          }
        }

        timestamps.sort((a, b) => b.time - a.time);
        const latest = timestamps[0] || {
          time: 0,
          iso: '',
          label: lead.detalles ? lead.detalles.slice(0, 70) : 'Registro inicial'
        };

        const latestNote = lead.notas && lead.notas.length > 0 ? lead.notas[0].content : lead.detalles || 'Sin comentarios';
        const advisor = users.find(u => u.id === lead.assignedTo)?.name || lead.createdByName || 'Alexander';

        return {
          lead,
          lastModifiedTime: latest.time,
          lastModifiedIso: latest.iso,
          lastActionLabel: latest.label,
          latestNote,
          advisor
        };
      })
      .filter(item => {
        const q = searchModified.toLowerCase().trim();
        if (!q) return true;
        return (
          (item.lead.nombre || '').toLowerCase().includes(q) ||
          (item.lead.apellido || '').toLowerCase().includes(q) ||
          (item.lead.empresa || '').toLowerCase().includes(q) ||
          (item.lead.pais || '').toLowerCase().includes(q) ||
          (item.latestNote || '').toLowerCase().includes(q) ||
          (item.advisor || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.lastModifiedTime - a.lastModifiedTime);
  }, [leads, users, searchModified]);

  // 3. Last 50 System Events Log (Log de Eventos para Administradores)
  const systemEvents = useMemo(() => {
    const events: SystemEventItem[] = [];

    // Events from active & deleted leads (history & notes)
    const allCombined = [...leads, ...deletedLeads];
    allCombined.forEach(lead => {
      const advisorName = users.find(u => u.id === lead.assignedTo)?.name || lead.createdByName || 'Alexander';
      const fullName = `${lead.nombre || ''} ${lead.apellido || ''}`.trim() || lead.empresa;

      // Notes & Proformas
      (lead.notas || []).forEach(note => {
        events.push({
          id: `note-${lead.id}-${note.id}`,
          timestamp: note.timestamp,
          type: 'note_proforma',
          typeLabel: lead.valorEstimado > 0 ? `Nota / Proforma (${formatCurrency(lead.valorEstimado)})` : 'Nota Comercial',
          actor: advisorName,
          leadId: lead.id,
          leadName: fullName,
          leadCompany: lead.empresa,
          country: lead.pais || 'Sin país',
          assignedToName: advisorName,
          description: note.content
        });
      });

      // History events
      (lead.historial || []).forEach(hist => {
        const isCreation = hist.action.toLowerCase().includes('registrado') || hist.action.toLowerCase().includes('creado');
        events.push({
          id: `hist-${lead.id}-${hist.id}`,
          timestamp: hist.timestamp,
          type: isCreation ? 'lead_created' : 'status_change',
          typeLabel: isCreation ? 'Registro de Lead' : 'Actualización / Estado',
          actor: hist.user || advisorName,
          leadId: lead.id,
          leadName: fullName,
          leadCompany: lead.empresa,
          country: lead.pais || 'Sin país',
          assignedToName: advisorName,
          description: `${hist.action} — Estado actual: ${STATUS_LABELS[lead.estado] || lead.estado}`
        });
      });

      // Soft-delete events
      if (lead.deleted && lead.deletedAt) {
        events.push({
          id: `del-${lead.id}`,
          timestamp: lead.deletedAt,
          type: 'lead_deleted',
          typeLabel: 'Borrado Lógico (Papelera)',
          actor: lead.deletedBy || 'Sistema',
          leadId: lead.id,
          leadName: fullName,
          leadCompany: lead.empresa,
          country: lead.pais || 'Sin país',
          assignedToName: advisorName,
          description: `Contacto ocultado del Pipeline activo (${lead.empresa} - ${lead.pais || 'S/P'}). Disponible en Papelera.`
        });
      }
    });

    // Backup events
    backups.slice(0, 5).forEach(b => {
      events.push({
        id: `backup-${b.id}`,
        timestamp: b.createdAt || `${b.date}T00:00:00.000Z`,
        type: 'backup',
        typeLabel: 'Respaldo Cloud',
        actor: b.createdBy || 'Sistema',
        description: `Snapshot "${b.id}" sincronizado con ${b.leadsCount} leads y ${b.tasksCount} tareas.`
      });
    });

    // Sort descending by timestamp and take latest 50
    return events
      .filter(ev => {
        if (eventFilter === 'all') return true;
        return ev.type === eventFilter;
      })
      .sort((a, b) => {
        const tA = new Date(a.timestamp).getTime() || 0;
        const tB = new Date(b.timestamp).getTime() || 0;
        return tB - tA;
      })
      .slice(0, 50);
  }, [leads, deletedLeads, users, backups, eventFilter]);

  return (
    <div className="space-y-8">
      {/* 1. PANEL DE DIAGNÓSTICO Y VALIDACIÓN DE DATOS (DATA DIAGNOSTIC PANEL & REPORT) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Wrench size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base md:text-lg font-bold text-slate-900">
                  Panel de Diagnóstico e Integridad de Leads
                </h2>
                <span
                  className={cn(
                    "text-[11px] font-bold px-2.5 py-0.5 rounded-full",
                    diagnosticSummary.flaggedLeads.length === 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  )}
                >
                  {diagnosticSummary.flaggedLeads.length === 0
                    ? '100% Validado sin errores'
                    : `${diagnosticSummary.flaggedLeads.length} registros por corregir`}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifica que todos los leads activos tengan <strong>País (country)</strong>, <strong>Asesor Asignado (assignedTo)</strong> y <strong>Estado (status)</strong> válidos, y audita las fechas de última modificación en Firestore.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isFixing}
            onClick={handleFixMissingData}
            className="inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
          >
            {isFixing ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            Fix Missing Data (Corregir Datos Faltantes)
          </button>
        </div>

        {fixResultMessage && (
          <div className="mx-6 mt-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              {fixResultMessage}
            </span>
            <button
              type="button"
              onClick={() => setFixResultMessage(null)}
              className="text-emerald-700 hover:underline font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Diagnostic Metrics Cards */}
        <div className="p-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Leads Activos</span>
              <Database size={14} className="text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {diagnosticSummary.totalActive}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              En Pipeline y Dashboard
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Sin País (country)</span>
              <Globe size={14} className={diagnosticSummary.missingCountry.length === 0 ? "text-emerald-600" : "text-rose-600"} />
            </div>
            <div className={cn("text-2xl font-extrabold mt-1 tabular-nums", diagnosticSummary.missingCountry.length === 0 ? "text-emerald-600" : "text-rose-600")}>
              {diagnosticSummary.missingCountry.length}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              {diagnosticSummary.missingCountry.length === 0 ? 'Todos tienen país' : 'Requieren asignación'}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Sin Asesor (assignedTo)</span>
              <UserCheck size={14} className={diagnosticSummary.missingAssignedTo.length === 0 ? "text-emerald-600" : "text-amber-600"} />
            </div>
            <div className={cn("text-2xl font-extrabold mt-1 tabular-nums", diagnosticSummary.missingAssignedTo.length === 0 ? "text-emerald-600" : "text-amber-600")}>
              {diagnosticSummary.missingAssignedTo.length}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              {diagnosticSummary.missingAssignedTo.length === 0 ? '100% asignados a perfil' : 'Requieren propietario'}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Sin Estado (status)</span>
              <Activity size={14} className={diagnosticSummary.missingStatus.length === 0 ? "text-emerald-600" : "text-rose-600"} />
            </div>
            <div className={cn("text-2xl font-extrabold mt-1 tabular-nums", diagnosticSummary.missingStatus.length === 0 ? "text-emerald-600" : "text-rose-600")}>
              {diagnosticSummary.missingStatus.length}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              {diagnosticSummary.missingStatus.length === 0 ? 'Etapas válidas' : 'Estado por normalizar'}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Contactos Depurados</span>
              <Trash2 size={14} className="text-slate-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-800 mt-1 tabular-nums">
              {diagnosticSummary.totalDeleted}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              Ocultos en Papelera (Demo/Otros)
            </div>
          </div>
        </div>

        {/* Breakdown by Country & Status */}
        <div className="px-6 pb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Globe size={13} className="text-indigo-600" />
              Distribución Real por País Activo
            </h3>
            <div className="flex flex-wrap gap-2 pt-1">
              {Object.entries(diagnosticSummary.byCountry).map(([country, count]) => (
                <span
                  key={country}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs"
                >
                  <span>{country}:</span>
                  <strong className="text-indigo-600 font-mono">{count}</strong>
                </span>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Activity size={13} className="text-emerald-600" />
              Distribución por Etapa del Embudo (Status)
            </h3>
            <div className="flex flex-wrap gap-2 pt-1">
              {Object.entries(diagnosticSummary.byStatus).map(([status, count]) => (
                <span
                  key={status}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs"
                >
                  <span>{STATUS_LABELS[status] || status}:</span>
                  <strong className="text-emerald-700 font-mono">{count}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Flagged Leads List (if any) */}
        {diagnosticSummary.flaggedLeads.length > 0 && (
          <div className="px-6 pb-6">
            <div className="border border-amber-200 bg-amber-50/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                <AlertTriangle size={15} className="text-amber-600" />
                <span>Leads con campos pendientes de normalización ({diagnosticSummary.flaggedLeads.length}):</span>
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-amber-200/60 text-xs">
                {diagnosticSummary.flaggedLeads.map(({ lead, issues }) => (
                  <div key={lead.id} className="py-2 flex items-center justify-between gap-4">
                    <div>
                      <span className="font-bold text-slate-900">{lead.nombre} {lead.apellido}</span>
                      <span className="text-slate-500"> — {lead.empresa} (Tel: {lead.telefono || 'N/A'})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-amber-800 font-semibold bg-amber-100 px-2 py-0.5 rounded">
                        {issues.join(' • ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Last Modified Timestamps Table */}
        <div className="border-t border-slate-200 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock size={16} className="text-indigo-600" />
                Verificación de Persistencia y Última Modificación ({leadsWithTimestamps.length} leads)
              </h3>
              <p className="text-xs text-slate-500">
                Listado auditado de leads con fecha de última actividad, proforma y comentario asertivo registrado en Firestore.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar Deko House, Soldini, país..."
                value={searchModified}
                onChange={e => setSearchModified(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Cliente / Empresa</th>
                  <th className="px-3 py-2.5">País</th>
                  <th className="px-3 py-2.5">Asesor</th>
                  <th className="px-3 py-2.5">Estado / Proforma</th>
                  <th className="px-4 py-2.5">Último Comentario / Nota</th>
                  <th className="px-4 py-2.5 text-right">Última Modificación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leadsWithTimestamps.slice(0, 50).map(({ lead, lastModifiedIso, latestNote, advisor }) => (
                  <tr
                    key={lead.id}
                    onClick={() => onOpenLead && onOpenLead(lead)}
                    className="hover:bg-indigo-50/40 transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-900 flex items-center gap-1">
                        <span>{lead.nombre} {lead.apellido}</span>
                        <ExternalLink size={11} className="text-slate-400" />
                      </div>
                      <div className="text-[11px] text-slate-500">{lead.empresa}</div>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-700">
                      {lead.pais || 'Sin país'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {advisor}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">
                        {STATUS_LABELS[lead.estado] || lead.estado}
                      </span>
                      <div className="font-mono font-bold text-emerald-700 mt-0.5">
                        {formatCurrency(lead.valorEstimado || 0)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 max-w-xs">
                      <p className="text-slate-700 line-clamp-2" title={latestNote}>
                        {latestNote}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {lastModifiedIso
                        ? new Date(lastModifiedIso).toLocaleString('es-CO', {
                            dateStyle: 'short',
                            timeStyle: 'short'
                          })
                        : 'Sincronizado'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 2. LOG DE EVENTOS DEL SISTEMA (ÚLTIMOS 50 EVENTOS - SOLO ADMINISTRADORES) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileText size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base md:text-lg font-bold text-slate-900">
                  Log de Eventos del Sistema (Últimos 50 Eventos)
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                  Solo Administradores
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Registro cronológico de notas, proformas, cambios de etapa, creaciones y borrados lógicos para diagnosticar cualquier filtro o movimiento.
              </p>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEventFilter('all')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                eventFilter === 'all' ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              )}
            >
              Todos (50)
            </button>
            <button
              type="button"
              onClick={() => setEventFilter('note_proforma')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                eventFilter === 'note_proforma' ? "bg-indigo-600 text-white" : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              )}
            >
              Notas y Proformas
            </button>
            <button
              type="button"
              onClick={() => setEventFilter('status_change')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                eventFilter === 'status_change' ? "bg-amber-600 text-white" : "bg-amber-50 text-amber-800 hover:bg-amber-100"
              )}
            >
              Cambios de Estado
            </button>
            <button
              type="button"
              onClick={() => setEventFilter('lead_deleted')}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                eventFilter === 'lead_deleted' ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-700 hover:bg-rose-100"
              )}
            >
              Papelera / Eliminados ({deletedLeads.length})
            </button>
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
          {systemEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No hay eventos registrados para este filtro.
            </div>
          ) : (
            systemEvents.map((ev, index) => (
              <div key={ev.id} className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-slate-400">
                      #{index + 1}
                    </span>
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold",
                        ev.type === 'note_proforma'
                          ? "bg-emerald-100 text-emerald-800"
                          : ev.type === 'lead_deleted'
                          ? "bg-rose-100 text-rose-800"
                          : ev.type === 'status_change'
                          ? "bg-amber-100 text-amber-800"
                          : ev.type === 'backup'
                          ? "bg-sky-100 text-sky-800"
                          : "bg-blue-100 text-blue-800"
                      )}
                    >
                      {ev.typeLabel}
                    </span>
                    {ev.leadName && (
                      <span className="font-bold text-slate-900">
                        {ev.leadName} {ev.leadCompany ? `— ${ev.leadCompany}` : ''}
                      </span>
                    )}
                    {ev.country && (
                      <span className="text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                        {ev.country}
                      </span>
                    )}
                    {ev.assignedToName && (
                      <span className="text-[11px] text-indigo-600 font-semibold">
                        Asesor: {ev.assignedToName}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 leading-relaxed">{ev.description}</p>
                </div>
                <div className="text-right shrink-0 font-mono text-[11px] text-slate-400">
                  <div>
                    {ev.timestamp
                      ? new Date(ev.timestamp).toLocaleString('es-CO', {
                          dateStyle: 'short',
                          timeStyle: 'short'
                        })
                      : 'Reciente'}
                  </div>
                  <div className="text-[10px] text-slate-500 font-sans">Por: {ev.actor}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
