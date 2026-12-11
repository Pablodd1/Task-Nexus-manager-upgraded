import React, { useState, useMemo } from 'react';
import { 
  Mail, 
  Phone, 
  MessageSquare, 
  Settings2, 
  Bell, 
  Plus, 
  Trash2, 
  Edit2, 
  Check, 
  X, 
  Clock, 
  Calendar, 
  Send, 
  Play, 
  Users, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Search, 
  Filter, 
  Sparkles,
  Zap
} from 'lucide-react';
import { Lead, MessageTemplate, User, ScheduledMessage, AutomationRule, Task, Note, HistoryEvent } from '../types';
import { formatDate, cn, findUserByCanonicalId, getEffectiveLeadOwnerId } from '../utils';

interface AutomationsProps {
  leads: Lead[];
  users?: User[];
  templates: MessageTemplate[];
  currentUser: User;
  automationRules: AutomationRule[];
  onSaveRule: (rule: AutomationRule) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
  scheduledMessages: ScheduledMessage[];
  onSaveScheduledMessage: (msg: ScheduledMessage) => Promise<void>;
  onDeleteScheduledMessage: (id: string) => Promise<void>;
  onSaveLead: (lead: Lead) => Promise<void>;
  onSaveTask: (task: Task) => Promise<void>;
}

export function Automations({
  leads,
  users = [],
  templates,
  currentUser,
  automationRules,
  onSaveRule,
  onDeleteRule,
  scheduledMessages,
  onSaveScheduledMessage,
  onDeleteScheduledMessage,
  onSaveLead,
  onSaveTask
}: AutomationsProps) {
  const [activeTab, setActiveTab] = useState<'flow' | 'rules' | 'queue'>('flow');
  const [ruleToDelete, setRuleToDelete] = useState<AutomationRule | null>(null);
  const [msgToCancel, setMsgToCancel] = useState<ScheduledMessage | null>(null);
  
  // Filter & Selected Leads for Flow
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [leadSearchQuery, setLeadSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');

  // Message composer for selected clients
  const [channel, setChannel] = useState<'email' | 'sms'>('sms');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [subject, setSubject] = useState('Información importante sobre tu propuesta');
  const [messageBody, setMessageBody] = useState('Hola {{nombre}}, te escribe {{vendedor}} de Saleinnovation. Queríamos darte seguimiento con respecto a {{empresa}}.');
  const [sendMode, setSendMode] = useState<'now' | 'schedule'>('now');
  const [scheduledDate, setScheduledDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [scheduledTime, setScheduledTime] = useState('10:00');
  const [recurrence, setRecurrence] = useState<'once' | 'daily' | 'weekly' | 'monthly'>('once');

  // Execution state
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionLogs, setExecutionLogs] = useState<Array<{ leadName: string; status: 'pending' | 'success' | 'error'; message: string }>>([]);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // New Rule Modal
  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [ruleFormData, setRuleFormData] = useState<Partial<AutomationRule>>({
    name: '',
    triggerEvent: 'stage_changed_cotizacion',
    channel: 'email',
    active: true,
    scheduledTime: '10:00',
    occurrence: 'once'
  });

  // Filtered Leads
  const filteredLeads = useMemo(() => {
    return leads.filter(l => {
      const matchesSearch = `${l.nombre} ${l.apellido || ''} ${l.empresa || ''} ${l.email || ''} ${l.telefono || ''}`
        .toLowerCase()
        .includes(leadSearchQuery.toLowerCase());
      const matchesStage = stageFilter === 'all' || l.estado === stageFilter;
      return matchesSearch && matchesStage;
    });
  }, [leads, leadSearchQuery, stageFilter]);

  const handleSelectAllFiltered = () => {
    const filteredIds = filteredLeads.map(l => l.id);
    const allSelected = filteredIds.every(id => selectedLeadIds.includes(id));
    if (allSelected) {
      setSelectedLeadIds(prev => prev.filter(id => !filteredIds.includes(id)));
    } else {
      setSelectedLeadIds(prev => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const handleToggleLead = (id: string) => {
    setSelectedLeadIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Handle template selection change
  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const tmpl = templates.find(t => t.id === templateId);
    if (tmpl) {
      setChannel(tmpl.type);
      if (tmpl.subject) setSubject(tmpl.subject);
      setMessageBody(tmpl.content);
      if (tmpl.scheduledTime) setScheduledTime(tmpl.scheduledTime);
      if (tmpl.occurrence) setRecurrence(tmpl.occurrence);
    }
  };

  const handleInsertTag = (tag: string) => {
    setMessageBody(prev => prev + ' ' + tag);
  };

  // Execute Flow for Selected Clients
  const handleExecuteFlow = async () => {
    if (selectedLeadIds.length === 0) {
      setStatusFeedback("Selecciona al menos un cliente para ejecutar el flujo.");
      return;
    }
    if (!messageBody.trim()) {
      setStatusFeedback("Escribe el contenido del mensaje a enviar.");
      return;
    }

    setIsExecuting(true);
    setStatusFeedback(null);
    const targetLeads = leads.filter(l => selectedLeadIds.includes(l.id));
    const logs: typeof executionLogs = [];

    const recurrenceLabels = {
      once: 'Una sola vez',
      daily: 'Diariamente',
      weekly: 'Semanalmente',
      monthly: 'Mensualmente'
    };

    if (sendMode === 'now') {
      // Direct Live API Send to Twilio SMS or SendGrid Email
      for (const lead of targetLeads) {
        const to = channel === 'email' ? lead.email : lead.telefono;
        const leadFullName = `${lead.nombre} ${lead.apellido || ''}`.trim();

        if (!to) {
          logs.push({
            leadName: leadFullName,
            status: 'error',
            message: `Sin ${channel === 'email' ? 'correo' : 'teléfono'} registrado.`
          });
          setExecutionLogs([...logs]);
          continue;
        }

        const leadOwnerId = getEffectiveLeadOwnerId(lead, users) || currentUser.id;
        const leadOwnerUser = findUserByCanonicalId(leadOwnerId, users);
        const sellerDisplayName = leadOwnerUser?.name || currentUser.name;

        const personalizedContent = messageBody
          .replace(/\{\{nombre\}\}/g, lead.nombre || 'Cliente')
          .replace(/\{\{apellido\}\}/g, lead.apellido || '')
          .replace(/\{\{empresa\}\}/g, lead.empresa || 'su empresa')
          .replace(/\{\{telefono\}\}/g, lead.telefono || '')
          .replace(/\{\{vendedor\}\}/g, sellerDisplayName);

        const personalizedSubject = subject.replace(/\{\{nombre\}\}/g, lead.nombre || 'Cliente');

        try {
          const endpoint = channel === 'email' ? '/api/send-email' : '/api/send-sms';
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to,
              subject: personalizedSubject,
              body: personalizedContent
            })
          });

          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Error al enviar');

          // Log in lead's notes and history
          const newNote: Note = {
            id: 'note-auto-' + Date.now() + Math.random(),
            type: 'text',
            content: `[Flujo Automático ${channel.toUpperCase()}] Enviado a ${to}:\n\n${personalizedContent}`,
            timestamp: new Date().toISOString()
          };

          const newHist: HistoryEvent = {
            id: 'hist-auto-' + Date.now() + Math.random(),
            action: `Flujo ${channel.toUpperCase()} enviado con éxito`,
            timestamp: new Date().toISOString(),
            user: currentUser.name
          };

          await onSaveLead({
            ...lead,
            notas: [newNote, ...(lead.notas || [])],
            historial: [newHist, ...(lead.historial || [])],
            lastContacted: new Date().toISOString()
          });

          logs.push({
            leadName: leadFullName,
            status: 'success',
            message: `Enviado a ${to}`
          });
        } catch (err: any) {
          logs.push({
            leadName: leadFullName,
            status: 'error',
            message: err.message || 'Fallo de envío'
          });
        }
        setExecutionLogs([...logs]);
      }
      setStatusFeedback(`Flujo inmediato completado: ${logs.filter(l => l.status === 'success').length} de ${targetLeads.length} mensajes enviados.`);
    } else {
      // Schedule Queue
      for (const lead of targetLeads) {
        const to = channel === 'email' ? lead.email : lead.telefono;
        const leadFullName = `${lead.nombre} ${lead.apellido || ''}`.trim();

        if (!to) {
          logs.push({
            leadName: leadFullName,
            status: 'error',
            message: `Sin ${channel === 'email' ? 'correo' : 'teléfono'}`
          });
          setExecutionLogs([...logs]);
          continue;
        }

        const leadOwnerId = getEffectiveLeadOwnerId(lead, users) || currentUser.id;
        const leadOwnerUser = findUserByCanonicalId(leadOwnerId, users);
        const sellerDisplayName = leadOwnerUser?.name || currentUser.name;

        const personalizedContent = messageBody
          .replace(/\{\{nombre\}\}/g, lead.nombre || 'Cliente')
          .replace(/\{\{apellido\}\}/g, lead.apellido || '')
          .replace(/\{\{empresa\}\}/g, lead.empresa || 'su empresa')
          .replace(/\{\{telefono\}\}/g, lead.telefono || '')
          .replace(/\{\{vendedor\}\}/g, sellerDisplayName);

        const scheduledItem: ScheduledMessage = {
          id: 'sch-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          leadId: lead.id,
          leadNombre: leadFullName,
          leadEmpresa: lead.empresa,
          type: channel,
          to,
          subject,
          content: personalizedContent,
          scheduledDate,
          scheduledTime,
          recurrence,
          status: 'pending',
          assignedTo: leadOwnerId,
          createdAt: new Date().toISOString()
        };

        await onSaveScheduledMessage(scheduledItem);

        // Create Task strictly assigned to the linked lead's advisor
        const followUpTask: Task = {
          id: 'task-flow-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          leadId: lead.id,
          leadNombre: leadFullName,
          leadEmpresa: lead.empresa,
          title: `[Flujo Automático ${channel.toUpperCase()}] ${subject || 'Contacto'} (${recurrenceLabels[recurrence]})`,
          description: `Mensaje programado a ${to}:\n"${personalizedContent.slice(0, 100)}..."`,
          dueDate: scheduledDate,
          dueTime: scheduledTime,
          priority: 'medium',
          completed: false,
          assignedTo: leadOwnerId,
          assignedToName: sellerDisplayName,
          createdAt: new Date().toISOString()
        };
        await onSaveTask(followUpTask);

        logs.push({
          leadName: leadFullName,
          status: 'success',
          message: `Programado para ${scheduledDate} ${scheduledTime} (${recurrenceLabels[recurrence]})`
        });
        setExecutionLogs([...logs]);
      }
      setStatusFeedback(`Se programaron exitosamente ${logs.filter(l => l.status === 'success').length} envíos para el ${scheduledDate} a las ${scheduledTime}.`);
    }

    setIsExecuting(false);
  };

  // Rule Save
  const handleSaveRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleFormData.name || !ruleFormData.triggerEvent) return;

    const rule: AutomationRule = {
      id: editingRule ? editingRule.id : 'rule-' + Date.now(),
      name: ruleFormData.name,
      triggerEvent: ruleFormData.triggerEvent as any,
      channel: ruleFormData.channel || 'email',
      templateId: ruleFormData.templateId,
      customSubject: ruleFormData.customSubject,
      customContent: ruleFormData.customContent,
      scheduledTime: ruleFormData.scheduledTime || '10:00',
      occurrence: ruleFormData.occurrence || 'once',
      active: ruleFormData.active !== undefined ? ruleFormData.active : true,
      createdAt: editingRule?.createdAt || new Date().toISOString()
    };

    await onSaveRule(rule);
    setIsRuleModalOpen(false);
    setEditingRule(null);
  };

  const handleToggleRuleActive = async (rule: AutomationRule) => {
    await onSaveRule({
      ...rule,
      active: !rule.active
    });
  };

  const triggerLabels: Record<string, string> = {
    lead_created: 'Al registrar un nuevo Lead',
    stage_changed_cotizacion: 'Al mover lead a "En Cotización"',
    stage_changed_cerrado: 'Al marcar lead como "Cerrado / Ganado"',
    lead_inactive_3days: 'Lead sin contacto por 3+ días'
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      
      {/* Header & Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Zap className="text-indigo-600" size={26} /> Centro de Automatizaciones & Twilio
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Configura secuencias automáticas para clientes seleccionados, disparadores de pipeline y cola de envíos.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex bg-slate-200/80 p-1 rounded-xl text-xs font-semibold self-start md:self-auto">
          <button
            onClick={() => setActiveTab('flow')}
            className={cn(
              "px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer",
              activeTab === 'flow' ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Users size={14} /> Flujo a Clientes Seleccionados
          </button>
          <button
            onClick={() => setActiveTab('rules')}
            className={cn(
              "px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer",
              activeTab === 'rules' ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Settings2 size={14} /> Reglas por Etapa ({automationRules.length})
          </button>
          <button
            onClick={() => setActiveTab('queue')}
            className={cn(
              "px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer",
              activeTab === 'queue' ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
            )}
          >
            <Clock size={14} /> Mensajes Programados ({scheduledMessages.length})
          </button>
        </div>
      </div>

      {/* TAB 1: BULK AUTO-FLOW TO SELECTED CLIENTS */}
      {activeTab === 'flow' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Column: Client Selection & Filtering (5 Cols) */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col h-[680px]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div>
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Users size={16} className="text-indigo-600" /> Seleccionar Clientes ({selectedLeadIds.length}/{leads.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Elige los destinatarios para la campaña de contacto
                </span>
              </div>

              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold hover:underline cursor-pointer"
              >
                {filteredLeads.every(l => selectedLeadIds.includes(l.id)) && filteredLeads.length > 0
                  ? 'Deseleccionar'
                  : 'Seleccionar Visibles'}
              </button>
            </div>

            {/* Filter Controls */}
            <div className="space-y-2 mb-3">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar por nombre, empresa o teléfono..."
                  value={leadSearchQuery}
                  onChange={e => setLeadSearchQuery(e.target.value)}
                  className="w-full text-xs pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:border-indigo-500 bg-slate-50"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
                <span className="text-slate-400 text-[10px] uppercase font-bold">Etapa:</span>
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'no_contactado', label: 'No Contactado' },
                  { id: 'contactado', label: 'Contactado' },
                  { id: 'en_cotizacion', label: 'Cotización' },
                  { id: 'cerrado', label: 'Cerrado' }
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStageFilter(tab.id)}
                    className={cn(
                      "px-2 py-0.5 rounded-md whitespace-nowrap cursor-pointer transition-colors",
                      stageFilter === tab.id
                        ? "bg-indigo-600 text-white font-bold"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Client List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {filteredLeads.map(lead => {
                const isSelected = selectedLeadIds.includes(lead.id);
                const hasPhone = !!lead.telefono;
                const hasEmail = !!lead.email;

                return (
                  <div
                    key={lead.id}
                    onClick={() => handleToggleLead(lead.id)}
                    className={cn(
                      "p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-all",
                      isSelected
                        ? "border-indigo-500 bg-indigo-50/50 shadow-2xs"
                        : "border-slate-100 hover:border-slate-300 hover:bg-slate-50"
                    )}
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // Controlled by wrapper div
                        className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800 truncate">
                            {lead.nombre} {lead.apellido || ''}
                          </span>
                          {lead.empresa && (
                            <span className="text-[10px] text-slate-500 truncate bg-slate-100 px-1.5 py-0.2 rounded">
                              {lead.empresa}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className={cn(hasPhone ? "text-emerald-600" : "text-slate-400 line-through")}>
                            {lead.telefono || 'Sin tel'}
                          </span>
                          <span>•</span>
                          <span className={cn(hasEmail ? "text-indigo-600 truncate" : "text-slate-400 line-through")}>
                            {lead.email || 'Sin email'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider ml-2">
                      {lead.estado.replace('_', ' ')}
                    </span>
                  </div>
                );
              })}

              {filteredLeads.length === 0 && (
                <div className="py-12 text-center text-slate-400 text-xs">
                  No se encontraron leads con los filtros seleccionados.
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 mt-2 flex items-center justify-between text-xs text-slate-500">
              <span>{selectedLeadIds.length} clientes seleccionados</span>
              {selectedLeadIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedLeadIds([])}
                  className="text-rose-600 hover:underline cursor-pointer"
                >
                  Limpiar selección
                </button>
              )}
            </div>
          </div>

          {/* Right Column: Message Composer, Template, and Execution (7 Cols) */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                    <Sparkles size={18} className="text-indigo-600" /> Configuración del Mensaje & Automatización
                  </h3>
                  <p className="text-xs text-slate-500">
                    Diseña el contenido a enviar a los {selectedLeadIds.length} clientes seleccionados.
                  </p>
                </div>

                {/* Channel Selector */}
                <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setChannel('sms')}
                    className={cn(
                      "px-3 py-1 rounded-md flex items-center gap-1.5 transition-all cursor-pointer",
                      channel === 'sms' ? "bg-white text-emerald-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Phone size={13} /> SMS (Twilio)
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('email')}
                    className={cn(
                      "px-3 py-1 rounded-md flex items-center gap-1.5 transition-all cursor-pointer",
                      channel === 'email' ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Mail size={13} /> Email (SendGrid)
                  </button>
                </div>
              </div>

              {/* Template Dropdown */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Cargar Plantilla Previa (Opcional):
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={e => handleTemplateChange(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 outline-none focus:border-indigo-500"
                >
                  <option value="">-- Redactar mensaje personalizado desde cero --</option>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.type === 'email' ? 'Email SendGrid' : 'SMS Twilio'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Subject (if email) */}
              {channel === 'email' && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Asunto del Correo
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    placeholder="Ej: Información de tu propuesta con Saleinnovation"
                    className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              {/* Message Body & Dynamic Tags */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    Cuerpo del Mensaje (Editable):
                  </label>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-slate-400">Etiquetas:</span>
                    {['{{nombre}}', '{{apellido}}', '{{empresa}}', '{{vendedor}}', '{{telefono}}'].map(tag => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleInsertTag(tag)}
                        className="text-[10px] bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 px-1.5 py-0.5 rounded cursor-pointer border border-slate-200"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={messageBody}
                  onChange={e => setMessageBody(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-3 outline-none focus:border-indigo-500 bg-slate-50 resize-none font-sans"
                  placeholder="Escribe el texto del mensaje..."
                />
              </div>

              {/* Send Mode & Scheduling (Date, Time, Occurrence) */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Modo de Ejecución
                  </span>
                  <div className="flex bg-slate-200/70 p-0.5 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setSendMode('now')}
                      className={cn(
                        "px-3 py-1 rounded-md font-medium transition-all cursor-pointer",
                        sendMode === 'now' ? "bg-white text-indigo-700 font-bold shadow-xs" : "text-slate-600"
                      )}
                    >
                      🚀 Enviar Ahora
                    </button>
                    <button
                      type="button"
                      onClick={() => setSendMode('schedule')}
                      className={cn(
                        "px-3 py-1 rounded-md font-medium transition-all cursor-pointer",
                        sendMode === 'schedule' ? "bg-white text-indigo-700 font-bold shadow-xs" : "text-slate-600"
                      )}
                    >
                      🕒 Programar con Ocurrencia
                    </button>
                  </div>
                </div>

                {sendMode === 'schedule' && (
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200 animate-in fade-in duration-150">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                        Fecha Inicial
                      </label>
                      <input
                        type="date"
                        value={scheduledDate}
                        onChange={e => setScheduledDate(e.target.value)}
                        className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                        Hora
                      </label>
                      <input
                        type="time"
                        value={scheduledTime}
                        onChange={e => setScheduledTime(e.target.value)}
                        className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                        Ocurrencia
                      </label>
                      <select
                        value={recurrence}
                        onChange={e => setRecurrence(e.target.value as any)}
                        className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white outline-none focus:border-indigo-500"
                      >
                        <option value="once">Una sola vez</option>
                        <option value="daily">Diario</option>
                        <option value="weekly">Semanal</option>
                        <option value="monthly">Mensual</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Status Message */}
              {statusFeedback && (
                <div className="p-3 bg-indigo-50 text-indigo-800 text-xs rounded-xl border border-indigo-200 flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-indigo-600 shrink-0" />
                  <span>{statusFeedback}</span>
                </div>
              )}

              {/* Execution Progress & Logs */}
              {executionLogs.length > 0 && (
                <div className="max-h-32 overflow-y-auto bg-slate-900 text-slate-200 p-3 rounded-xl text-xs space-y-1 font-mono">
                  {executionLogs.map((log, idx) => (
                    <div key={idx} className="flex items-center justify-between">
                      <span>{log.leadName}</span>
                      <span className={log.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                        {log.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Action Trigger Button */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-500">
                <span>Canal: <strong>{channel.toUpperCase()} (Twilio)</strong></span> • 
                <span className="ml-1">Destinatarios: <strong>{selectedLeadIds.length} clientes</strong></span>
              </div>

              <button
                type="button"
                onClick={handleExecuteFlow}
                disabled={isExecuting || selectedLeadIds.length === 0}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isExecuting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" /> Procesando flujo...
                  </>
                ) : sendMode === 'now' ? (
                  <>
                    <Send size={15} /> Enviar Automático a ({selectedLeadIds.length}) Clientes
                  </>
                ) : (
                  <>
                    <Calendar size={15} /> Programar Secuencia ({selectedLeadIds.length} Clientes)
                  </>
                )}
              </button>
            </div>
          </div>

        </div>
      )}

      {/* TAB 2: TRIGGER RULES BY PIPELINE STAGE */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center bg-white p-5 rounded-2xl border border-slate-200">
            <div>
              <h3 className="font-bold text-slate-800 text-base">Reglas de Automatización de Pipeline</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Envía mensajes de Twilio de forma 100% autónoma cuando los leads cambian de estado o se registran.
              </p>
            </div>

            <button
              onClick={() => {
                setEditingRule(null);
                setRuleFormData({
                  name: '',
                  triggerEvent: 'stage_changed_cotizacion',
                  channel: 'email',
                  active: true,
                  scheduledTime: '10:00',
                  occurrence: 'once'
                });
                setIsRuleModalOpen(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Plus size={16} /> Nueva Regla de Disparo
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {automationRules.map(rule => (
              <div key={rule.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className={cn(
                        "p-2.5 rounded-xl border",
                        rule.channel === 'email' ? "bg-indigo-50 text-indigo-600 border-indigo-100" : "bg-emerald-50 text-emerald-600 border-emerald-100"
                      )}>
                        {rule.channel === 'email' ? <Mail size={18} /> : <Phone size={18} />}
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-800 text-sm">{rule.name}</h4>
                        <span className="text-[11px] text-slate-500">
                          {rule.channel === 'email' ? 'Twilio SendGrid Email' : 'Twilio SMS'}
                        </span>
                      </div>
                    </div>

                    {/* Toggle Switch */}
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={rule.active} 
                        onChange={() => handleToggleRuleActive(rule)}
                        className="sr-only peer" 
                      />
                      <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="font-semibold">Disparador:</span>
                      <span className="font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                        {triggerLabels[rule.triggerEvent] || rule.triggerEvent}
                      </span>
                    </div>

                    {rule.scheduledTime && (
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="font-semibold">Horario sugerido:</span>
                        <span>{rule.scheduledTime} ({rule.occurrence || 'una vez'})</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className={cn(
                    "text-[11px] font-bold px-2 py-0.5 rounded-full",
                    rule.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                  )}>
                    {rule.active ? 'Activa y Monitoreando' : 'Pausada'}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingRule(rule);
                        setRuleFormData({ ...rule });
                        setIsRuleModalOpen(true);
                      }}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-50 rounded-lg cursor-pointer"
                      title="Editar"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => setRuleToDelete(rule)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-50 rounded-lg cursor-pointer"
                      title="Eliminar"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {automationRules.length === 0 && (
              <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-dashed border-slate-300">
                <Settings2 size={32} className="mx-auto text-slate-400 mb-2" />
                <h4 className="font-bold text-slate-800 text-sm">Sin reglas de pipeline activas</h4>
                <p className="text-xs text-slate-500 mt-1">Crea reglas para que el sistema envíe mensajes automáticos al mover leads.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SCHEDULED MESSAGES QUEUE */}
      {activeTab === 'queue' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                <Clock size={18} className="text-indigo-600" /> Cola de Mensajes Programados
              </h3>
              <p className="text-xs text-slate-500">
                Mensajes agendados con fecha, hora y ocurrencia pendientes de envío.
              </p>
            </div>
            <span className="text-xs bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full font-bold">
              {scheduledMessages.length} en cola
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold text-[10px]">
                <tr>
                  <th className="py-2.5 px-3 rounded-l-lg">Cliente / Destinatario</th>
                  <th className="py-2.5 px-3">Canal</th>
                  <th className="py-2.5 px-3">Fecha & Hora</th>
                  <th className="py-2.5 px-3">Ocurrencia</th>
                  <th className="py-2.5 px-3">Contenido</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3 text-right rounded-r-lg">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scheduledMessages.map(msg => (
                  <tr key={msg.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 font-semibold text-slate-800">
                      <div>{msg.leadNombre || 'Cliente'}</div>
                      <div className="text-[10px] text-slate-400 font-normal">{msg.to}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                        msg.type === 'email' ? "bg-indigo-100 text-indigo-700" : "bg-emerald-100 text-emerald-700"
                      )}>
                        {msg.type}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-700 font-medium">
                      {msg.scheduledDate} {msg.scheduledTime}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px]">
                        {msg.recurrence === 'once' ? '1 vez' : msg.recurrence}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-xs truncate text-slate-600">
                      {msg.content}
                    </td>
                    <td className="py-3 px-3">
                      <span className="text-amber-600 font-semibold flex items-center gap-1">
                        <Clock size={11} /> Pendiente
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => setMsgToCancel(msg)}
                        className="text-rose-500 hover:text-rose-700 p-1 hover:bg-rose-50 rounded cursor-pointer"
                        title="Cancelar"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}

                {scheduledMessages.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No hay mensajes en cola de programación. Usa la pestaña "Flujo a Clientes Seleccionados" o el modal de un lead para programar envíos.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT RULE */}
      {isRuleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setIsRuleModalOpen(false)} />
          <form onSubmit={handleSaveRuleSubmit} className="relative bg-white w-full max-w-lg rounded-2xl shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-800">
                {editingRule ? 'Editar Regla de Automatización' : 'Nueva Regla de Automatización'}
              </h3>
              <button type="button" onClick={() => setIsRuleModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nombre de la Regla</label>
              <input
                type="text"
                required
                value={ruleFormData.name || ''}
                onChange={e => setRuleFormData({ ...ruleFormData, name: e.target.value })}
                placeholder="Ej: Enviar cotización automática"
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Disparador (Trigger)</label>
                <select
                  value={ruleFormData.triggerEvent || 'stage_changed_cotizacion'}
                  onChange={e => setRuleFormData({ ...ruleFormData, triggerEvent: e.target.value as any })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-slate-50 outline-none focus:border-indigo-500"
                >
                  <option value="lead_created">Al registrar nuevo Lead</option>
                  <option value="stage_changed_cotizacion">Al mover a 'Cotización'</option>
                  <option value="stage_changed_cerrado">Al marcar 'Cerrado'</option>
                  <option value="lead_inactive_3days">Lead sin contacto (3 días)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Canal de Envío</label>
                <select
                  value={ruleFormData.channel || 'email'}
                  onChange={e => setRuleFormData({ ...ruleFormData, channel: e.target.value as any })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-slate-50 outline-none focus:border-indigo-500"
                >
                  <option value="sms">SMS (Twilio)</option>
                  <option value="email">Email (SendGrid)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Plantilla Vinculada</label>
              <select
                value={ruleFormData.templateId || ''}
                onChange={e => setRuleFormData({ ...ruleFormData, templateId: e.target.value })}
                className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 outline-none focus:border-indigo-500"
              >
                <option value="">-- Usar plantilla por defecto --</option>
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.name} ({t.type})</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Hora de Envío</label>
                <input
                  type="time"
                  value={ruleFormData.scheduledTime || '10:00'}
                  onChange={e => setRuleFormData({ ...ruleFormData, scheduledTime: e.target.value })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ocurrencia</label>
                <select
                  value={ruleFormData.occurrence || 'once'}
                  onChange={e => setRuleFormData({ ...ruleFormData, occurrence: e.target.value as any })}
                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                >
                  <option value="once">Una sola vez</option>
                  <option value="daily">Diario</option>
                  <option value="weekly">Semanal</option>
                  <option value="monthly">Mensual</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsRuleModalOpen(false)}
                className="px-4 py-2 text-slate-600 text-xs font-medium hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 rounded-lg cursor-pointer shadow-xs"
              >
                {editingRule ? 'Actualizar Regla' : 'Guardar Regla'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Rule Modal */}
      {ruleToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" 
            onClick={() => setRuleToDelete(null)} 
          />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Eliminar Regla</h3>
                <p className="text-xs text-slate-600 mt-1">
                  ¿Deseas eliminar permanentemente la regla <span className="font-semibold text-slate-900">"{ruleToDelete.name}"</span>?
                </p>
                <p className="text-[11px] text-rose-600 mt-1">Esta acción no se puede deshacer.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRuleToDelete(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteRule(ruleToDelete.id);
                  setRuleToDelete(null);
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 size={13} />
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Scheduled Message Modal */}
      {msgToCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" 
            onClick={() => setMsgToCancel(null)} 
          />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Cancelar Envío Programado</h3>
                <p className="text-xs text-slate-600 mt-1">
                  ¿Deseas cancelar el envío programado para <span className="font-semibold text-slate-900">{msgToCancel.leadNombre}</span>?
                </p>
                <p className="text-[11px] text-slate-400 mt-1">El mensaje no se enviará.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMsgToCancel(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteScheduledMessage(msgToCancel.id);
                  setMsgToCancel(null);
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 size={13} />
                Sí, cancelar envío
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
