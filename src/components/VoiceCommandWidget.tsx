import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Mic,
  MicOff,
  BookOpen,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  ChevronUp,
  ChevronDown,
  Search,
  Play,
  Eye,
  EyeOff,
  Compass,
  FileEdit,
  MousePointerClick,
  Layers,
  HelpCircle,
  Send,
  Volume2,
  VolumeX,
  ListTodo,
  Loader2
} from 'lucide-react';
import { Lead, LeadStatus, Priority, Task, ViewType, User } from '../types';
import {
  cn,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId
} from '../utils';
import {
  ensureMicrophoneAuthorized,
  queryMicrophonePermission,
  startLocalMediaRecorderFallback,
  MicPermissionState,
  LocalMediaRecorderSession
} from '../utils/microphoneManager';
import {
  parseSpanishVoiceCommand,
  fuzzyFindLead,
  fuzzyFindTask,
  normalizeSpanish,
  VoiceIntentAction,
  SpanishVoiceParseContext
} from '../utils/spanishVoiceNlu';

interface VoiceCommandWidgetProps {
  currentView: ViewType;
  onChangeView: (view: ViewType) => void;
  leads: Lead[];
  tasks?: Task[];
  users: User[];
  currentUser: User;
  isModalOpen: boolean;
  selectedLead: Lead | null;
  onOpenLead: (lead: Lead | null) => void;
  onCloseModal: () => void;
  onUpdateStatus: (leadId: string, newStatus: LeadStatus) => Promise<void> | void;
  onSaveLead?: (lead: Lead) => Promise<void>;
  onSaveTask?: (task: Task) => Promise<void>;
  onToggleTask?: (taskId: string) => Promise<void>;
  onClearNotifications: () => Promise<void> | void;
  onCreateBackup?: () => Promise<void> | void;
  onLogout: () => Promise<void> | void;
}

interface CommandManualItem {
  id: string;
  category:
    | 'navigation'
    | 'clients_notes'
    | 'tasks_agenda'
    | 'filters_reports'
    | 'lead_modal_fields'
    | 'universal_click';
  phrase: string;
  aliases: string[];
  description: string;
  exampleCommand: string;
  requiresAdmin?: boolean;
}

const VOICE_MANUAL_ITEMS: CommandManualItem[] = [
  // 1. NAVEGACIÓN NATURAL EN ESPAÑOL
  {
    id: 'nav-dashboard',
    category: 'navigation',
    phrase: 'Muéstrame el dashboard / ¿Cómo van mis métricas?',
    aliases: ['Ir a inicio', 'Ver resumen general', 'Abrir indicadores'],
    description: 'Abre el panel principal con embudo comercial, conversión por origen y cumplimiento semanal de tareas.',
    exampleCommand: 'Por favor muéstrame el dashboard'
  },
  {
    id: 'nav-pipeline',
    category: 'navigation',
    phrase: 'Llévame al embudo de ventas / Ver mis clientes',
    aliases: ['Ir a pipeline', 'Abrir prospectos', 'Ver oportunidades'],
    description: 'Abre el tablero Kanban comercial (No Contactado, Contactado, En Cotización, Venta Cerrada).',
    exampleCommand: 'Llévame al embudo de ventas'
  },
  {
    id: 'nav-tasks',
    category: 'navigation',
    phrase: '¿Qué tareas tengo para hoy? / Ver agenda',
    aliases: ['Ir a tareas', 'Tareas atrasadas', 'Ver mis pendientes'],
    description: 'Abre Tareas y Seguimiento filtrando automáticamente por hoy, vencidas o pendientes según lo que pidas.',
    exampleCommand: '¿Qué tareas tengo para hoy?'
  },
  {
    id: 'nav-users',
    category: 'navigation',
    phrase: 'Abrir perfiles / Mi perfil / Equipo comercial',
    aliases: ['Ir a usuarios', 'Cambiar foto de perfil', 'Ver asesores'],
    description: 'Abre el módulo de Usuarios, foto de perfil y gestión del equipo comercial.',
    exampleCommand: 'Ir a mi perfil'
  },
  {
    id: 'nav-templates',
    category: 'navigation',
    phrase: 'Abrir plantillas de mensajes',
    aliases: ['Ir a mensajes', 'Ver plantillas de correo'],
    description: 'Abre el gestor de plantillas comerciales para correo y WhatsApp/SMS.',
    exampleCommand: 'Abrir plantillas de mensajes'
  },
  {
    id: 'nav-automations',
    category: 'navigation',
    phrase: 'Abrir automatizaciones',
    aliases: ['Ver reglas automáticas', 'Cola de envío'],
    description: 'Abre el módulo de reglas y envíos programados (Solo Administradores).',
    exampleCommand: 'Abrir automatizaciones',
    requiresAdmin: true
  },
  {
    id: 'nav-settings',
    category: 'navigation',
    phrase: 'Ir a configuración y respaldos',
    aliases: ['Ver papelera', 'Crear respaldo ahora'],
    description: 'Abre Configuración, Respaldos en la Nube y Papelera (Solo Administradores).',
    exampleCommand: 'Ir a configuración',
    requiresAdmin: true
  },

  // 2. GESTIÓN DE CLIENTES, NOTAS Y CAMBIO DE ETAPA EN UN SOLO PASO
  {
    id: 'client-open',
    category: 'clients_notes',
    phrase: 'Ábreme el cliente [Nombre o Empresa]',
    aliases: ['Ver ficha de JG Decor', 'Revisar Importadora Colonial', 'Buscar cliente Sicon'],
    description: 'Localiza al cliente con búsqueda tolerante a acentos o nombres parciales y abre su ficha al instante.',
    exampleCommand: 'Ábreme la ficha de JG Decor'
  },
  {
    id: 'client-create-direct',
    category: 'clients_notes',
    phrase: 'Registrar cliente [Nombre] de la empresa [Empresa] en [País]',
    aliases: ['Nuevo cliente', 'Crear prospecto Andrés Gómez de Constructora Bolívar en Colombia por 25 mil dólares'],
    description: 'Crea un cliente nuevo directamente con los datos hablados o abre el formulario en blanco si dices solo "Nuevo cliente".',
    exampleCommand: 'Nuevo cliente'
  },
  {
    id: 'client-oneshot-note',
    category: 'clients_notes',
    phrase: 'Agrega una nota a [Cliente] que [Texto de la gestión]',
    aliases: [
      'Anótale a JG Decor que pidió muestras de piso SPC',
      'Deja una nota para Sicon que aprueba proforma el viernes'
    ],
    description: 'Guarda una nota comercial directamente en el historial permanente del cliente sin necesidad de abrir ni tocar botones.',
    exampleCommand: 'Agrega una nota a Sicon que solicitó actualizar la proforma'
  },
  {
    id: 'client-move-stage',
    category: 'clients_notes',
    phrase: 'Pasa a [Cliente] a [Etapa] / Cierra la venta de [Cliente]',
    aliases: [
      'Mover Sicon a en cotización',
      'Pasa a JG Decor a contactado',
      'Cierra la venta de Sicon por 28 mil dólares'
    ],
    description: 'Actualiza la etapa del embudo y opcionalmente el monto de proforma del cliente en Firestore.',
    exampleCommand: 'Mover Sicon a en cotización'
  },
  {
    id: 'client-update-amount',
    category: 'clients_notes',
    phrase: 'Actualiza la proforma de [Cliente] a [Monto]',
    aliases: ['Cambia el valor de Sicon a 35 mil dólares', 'Pon la cotización de JG Decor en 18500'],
    description: 'Interpreta montos hablados en español ("25 mil dólares", "18.500") y actualiza el valor estimado del cliente.',
    exampleCommand: 'Actualiza el valor de Sicon a 25 mil dólares'
  },

  // 3. TAREAS, RECORDATORIOS Y AGENDA POR VOZ
  {
    id: 'task-schedule',
    category: 'tasks_agenda',
    phrase: 'Agenda una tarea para [Cliente] [Fecha/Hora]: [Acción]',
    aliases: [
      'Recuérdame llamar a JG Decor mañana a las 10 de la mañana',
      'Programa seguimiento con Sicon el viernes con prioridad alta'
    ],
    description: 'Crea una tarea vinculada al cliente (respetando aislamiento por asesor) reconociendo fechas naturales ("hoy", "mañana", "el viernes", "15 de noviembre").',
    exampleCommand: 'Agenda una tarea para mañana a las 10 am llamar para confirmar cotización'
  },
  {
    id: 'task-complete',
    category: 'tasks_agenda',
    phrase: 'Completar la tarea de [Cliente o Título]',
    aliases: ['Marca como hecha la tarea de JG Decor', 'Terminar seguimiento de Sicon'],
    description: 'Busca la tarea pendiente correspondiente y la marca como completada en tiempo real.',
    exampleCommand: 'Tareas pendientes'
  },

  // 4. FILTROS DINÁMICOS Y EXPORTACIÓN CSV / EXCEL
  {
    id: 'filter-multi',
    category: 'filters_reports',
    phrase: 'Muéstrame los clientes de [País / Mes / Origen]',
    aliases: [
      'Filtra por Ecuador',
      'Clientes de Colombia en noviembre',
      'Muéstrame los prospectos de LinkedIn',
      'Ventas cerradas'
    ],
    description: 'Aplica filtros combinados por país, mes, día, LinkedIn o asesor tanto en el Dashboard como en el Pipeline.',
    exampleCommand: 'Muéstrame los clientes de Colombia'
  },
  {
    id: 'filter-export-csv',
    category: 'filters_reports',
    phrase: 'Descárgame el reporte en Excel / Exportar CSV',
    aliases: ['Bajar listado de clientes', 'Exportar CSV detallado', 'Generar reporte CSV'],
    description: 'Descarga inmediatamente el archivo CSV detallado con toda la trazabilidad de los clientes filtrados.',
    exampleCommand: 'Exportar CSV detallado'
  },
  {
    id: 'filter-clear',
    category: 'filters_reports',
    phrase: 'Limpiar todos los filtros / Mostrar todos los clientes',
    aliases: ['Quitar filtros', 'Restablecer búsqueda'],
    description: 'Limpia cualquier filtro activo de país, mes, día o texto en la vista actual.',
    exampleCommand: 'Limpiar filtros'
  },

  // 5. EDICIÓN Y CONTROL DENTRO DE LA FICHA ABIERTA
  {
    id: 'modal-dictate-note',
    category: 'lead_modal_fields',
    phrase: 'Escribir nota [Texto] y guardar',
    aliases: ['Anota que el cliente solicitó catálogo digital', 'Guardar nota', 'Guardar y cerrar'],
    description: 'Escribe en el cuadro de notas de la ficha abierta y guarda en un paso si añades "y guardar".',
    exampleCommand: 'Pestaña bitácora'
  },
  {
    id: 'modal-fields',
    category: 'lead_modal_fields',
    phrase: 'Cambiar [empresa / país / teléfono / correo / valor / prioridad] a [Valor]',
    aliases: ['Pon el valor en 20 mil dólares', 'Prioridad alta', 'Estado en cotización'],
    description: 'Modifica cualquier campo del formulario abierto usando lenguaje natural.',
    exampleCommand: 'Prioridad alta'
  },

  // 6. CLIC UNIVERSAL Y DICTADO EN CAMPO ACTIVO
  {
    id: 'univ-click',
    category: 'universal_click',
    phrase: 'Haz clic en [Texto de cualquier botón]',
    aliases: ['Presiona Nuevo Lead', 'Pulsa Crear Tarea', 'Bajar / Subir'],
    description: 'Busca cualquier botón o pestaña visible en pantalla, lo resalta en azul y ejecuta el clic.',
    exampleCommand: 'Bajar'
  },
  {
    id: 'univ-dictate-active',
    category: 'universal_click',
    phrase: 'Escribir aquí [Texto] / Modo "Dictar en Campo"',
    aliases: ['Seleccionar campo buscar', 'Dictar aquí Seguimiento urgente'],
    description: 'Transcribe tu voz directamente dentro del cuadro de texto donde tengas puesto el cursor.',
    exampleCommand: 'Seleccionar campo buscar'
  }
];

function setReactInputValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(element, value);
  } else {
    element.value = value;
  }
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

export function VoiceCommandWidget({
  currentView,
  onChangeView,
  leads,
  tasks = [],
  users,
  currentUser,
  isModalOpen,
  selectedLead,
  onOpenLead,
  onCloseModal,
  onUpdateStatus,
  onSaveLead,
  onSaveTask,
  onToggleTask,
  onClearNotifications,
  onCreateBackup,
  onLogout
}: VoiceCommandWidgetProps) {
  const [isListening, setIsListening] = useState(false);
  const [isProcessingAi, setIsProcessingAi] = useState(false);
  const [continuousMode] = useState(true);
  const [speakConfirmations, setSpeakConfirmations] = useState(false);
  const [isPanelExpanded, setIsPanelExpanded] = useState(false);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [showVisualLegend, setShowVisualLegend] = useState(false);
  const [manualCategoryFilter, setManualCategoryFilter] = useState<string>('all');
  const [manualSearch, setManualSearch] = useState('');
  const [manualTextCommand, setManualTextCommand] = useState('');

  const [liveTranscript, setLiveTranscript] = useState('');
  const [micPermissionState, setMicPermissionState] = useState<MicPermissionState>('prompt');
  const [dismissedFirstTimePrompt, setDismissedFirstTimePrompt] = useState(false);
  const [isAuthorizingMic, setIsAuthorizingMic] = useState(false);
  const [activeFieldLabel, setActiveFieldLabel] = useState<string | null>(null);
  const [transcribeToFieldMode, setTranscribeToFieldMode] = useState<boolean>(false);

  const [lastExecutedAction, setLastExecutedAction] = useState<{
    command: string;
    feedback: string;
    status: 'success' | 'warning' | 'info';
    timestamp: string;
  } | null>(null);

  const recognitionRef = useRef<any>(null);
  const shouldKeepListeningRef = useRef<boolean>(false);
  const executeVoiceCommandRef = useRef<(rawSpeech: string) => void>(() => {});
  const lastFocusedInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const mediaRecorderSessionRef = useRef<LocalMediaRecorderSession | null>(null);
  const speechProducedResultRef = useRef<boolean>(false);

  const isAdmin =
    currentUser.role === 'admin' ||
    ['u0', 'u1', 'u5', 'u-1793901035519'].includes(currentUser.id) ||
    [
      'jasmelacosta@gmail.com',
      'lidermarketingonline@espaciosimportados.com.co',
      'lidermarketingunitec@gmail.com',
      'juandavid@espaciosimportados.com.co'
    ].includes((currentUser.email || '').toLowerCase());

  const speakSpanishFeedback = (message: string) => {
    if (!speakConfirmations || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(message);
      utter.lang = 'es-CO';
      utter.rate = 1.06;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser TTS errors silently
    }
  };

  const recordFeedback = (
    command: string,
    feedback: string,
    status: 'success' | 'warning' | 'info' = 'success',
    shouldSpeak = status === 'success'
  ) => {
    const entry = {
      command,
      feedback,
      status,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };
    setLastExecutedAction(entry);
    if (shouldSpeak) {
      speakSpanishFeedback(feedback);
    }
  };

  const dispatchModalEvent = (detail: {
    action: string;
    field?: string;
    value?: string;
    tab?: 'tasks' | 'messages' | 'notes' | 'changelog' | 'ai';
  }) => {
    window.dispatchEvent(new CustomEvent('nexus-voice-modal-action', { detail }));
  };

  const dispatchPipelineEvent = (detail: Record<string, any>) => {
    window.dispatchEvent(new CustomEvent('nexus-voice-pipeline-action', { detail }));
  };

  const dispatchDashboardEvent = (detail: Record<string, any>) => {
    window.dispatchEvent(new CustomEvent('nexus-voice-dashboard-action', { detail }));
  };

  const dispatchTasksEvent = (detail: Record<string, any>) => {
    window.dispatchEvent(new CustomEvent('nexus-voice-tasks-action', { detail }));
  };

  const highlightAndClickElement = (el: HTMLElement) => {
    const prevOutline = el.style.outline;
    const prevTransition = el.style.transition;
    el.style.transition = 'outline 0.15s ease';
    el.style.outline = '3px solid #2563eb';
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      el.click();
      setTimeout(() => {
        el.style.outline = prevOutline;
        el.style.transition = prevTransition;
      }, 900);
    }, 100);
  };

  const tryClickDomElementByQuery = (queryText: string): string | null => {
    const targetButtonQuery = normalizeSpanish(queryText);
    if (!targetButtonQuery) return null;

    const clickableElements = Array.from(
      document.querySelectorAll<HTMLElement>('button, a, [role="button"], label')
    ).filter(el => {
      if (el.closest('#voice-manual-modal') || el.closest('#voice-console-widget')) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const bestElement =
      clickableElements.find(
        el => normalizeSpanish(el.innerText || el.getAttribute('title') || '') === targetButtonQuery
      ) ||
      clickableElements.find(el => {
        const text = normalizeSpanish(el.innerText || el.getAttribute('title') || '');
        return text && targetButtonQuery.length >= 3 && text.includes(targetButtonQuery);
      });

    if (!bestElement) return null;

    const labelShown = (bestElement.innerText || bestElement.getAttribute('title') || queryText)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
    highlightAndClickElement(bestElement);
    return labelShown;
  };

  const tryTranscribeIntoFocusedInput = (textToInsert: string): string | null => {
    const targetInput =
      (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement
        ? document.activeElement
        : null) || lastFocusedInputRef.current;

    if (
      targetInput &&
      document.body.contains(targetInput) &&
      !targetInput.closest('#voice-manual-modal') &&
      !targetInput.closest('#voice-console-widget') &&
      targetInput.type !== 'checkbox' &&
      targetInput.type !== 'radio' &&
      targetInput.type !== 'date' &&
      targetInput.type !== 'time'
    ) {
      const nextVal = targetInput.value ? `${targetInput.value} ${textToInsert}` : textToInsert;
      setReactInputValue(targetInput, nextVal);
      targetInput.focus();
      return activeFieldLabel || targetInput.placeholder || 'campo activo';
    }
    return null;
  };

  /**
   * Executes a single structured VoiceIntentAction (from Tier-1 local Spanish NLU or Tier-2 Gemini NLU).
   */
  const executeStructuredAction = async (
    action: VoiceIntentAction
  ): Promise<{ feedback: string; status: 'success' | 'warning' | 'info' }> => {
    const nowIso = new Date().toISOString();

    switch (action.type) {
      case 'navigate': {
        if ((action.requiresAdmin || action.view === 'automations' || action.view === 'settings') && !isAdmin) {
          return {
            feedback: 'Esa sección requiere permisos de Administrador.',
            status: 'warning'
          };
        }
        if (isModalOpen && (action.view === 'tasks' || action.view === 'templates')) {
          dispatchModalEvent({
            action: 'set_tab',
            tab: action.view === 'tasks' ? 'tasks' : 'messages'
          });
          return {
            feedback:
              action.view === 'tasks'
                ? 'Abriendo pestaña Tareas dentro de la ficha del cliente.'
                : 'Abriendo pestaña Mensajes dentro de la ficha del cliente.',
            status: 'success'
          };
        }
        onChangeView(action.view);
        return { feedback: action.feedback || `Navegando a ${action.view}.`, status: 'success' };
      }

      case 'open_new_lead_modal': {
        onOpenLead(null);
        return { feedback: action.feedback || 'Ficha de Nuevo Cliente abierta.', status: 'success' };
      }

      case 'create_lead': {
        const newLead: Lead = {
          id: `lead-${Date.now()}`,
          nombre: action.nombre || 'Nuevo Cliente',
          apellido: action.apellido || '',
          empresa: action.empresa || action.nombre || 'Particular',
          pais: action.pais || 'Colombia',
          telefono: action.telefono || '',
          email: action.email || '',
          valorEstimado: Number(action.valorEstimado || 0),
          detalles:
            action.detalles ||
            `Origen: ${action.esClienteLinkedin ? 'Cliente LinkedIn' : 'Contacto Directo / Visita'} | Registrado por comando de voz`,
          esClienteLinkedin: Boolean(action.esClienteLinkedin),
          estado: (action.estado as LeadStatus) || 'no_contactado',
          priority: (action.priority as Priority) || 'medium',
          assignedTo: currentUser.id,
          createdBy: currentUser.id,
          createdByName: currentUser.name,
          lastContacted: nowIso,
          notas: [],
          historial: [
            {
              id: `cl-${Date.now()}`,
              timestamp: nowIso,
              user: currentUser.name,
              eventType: 'creation',
              action: `Cliente creado mediante comando de voz en español (${action.pais || 'Colombia'}).`
            }
          ]
        };

        if (onSaveLead) {
          await onSaveLead(newLead);
          onOpenLead(newLead);
          return {
            feedback:
              action.feedback ||
              `Cliente creado y guardado: ${newLead.nombre} ${newLead.apellido || ''} (${newLead.empresa}).`,
            status: 'success'
          };
        }
        onOpenLead(null);
        return { feedback: 'Formulario de nuevo cliente abierto.', status: 'info' };
      }

      case 'open_lead': {
        const target =
          leads.find(l => String(l.id) === String(action.leadId)) ||
          (action.leadId ? fuzzyFindLead(action.leadId, leads) : null);
        if (!target) {
          return {
            feedback: 'No encontré ese cliente dentro de tus registros asignados.',
            status: 'warning'
          };
        }
        onOpenLead(target);
        return {
          feedback:
            action.feedback ||
            `Ficha abierta: ${target.nombre} ${target.apellido || ''} — ${target.empresa || 'Particular'}.`,
          status: 'success'
        };
      }

      case 'update_lead': {
        const target =
          (action.leadId
            ? leads.find(l => String(l.id) === String(action.leadId)) || fuzzyFindLead(action.leadId, leads)
            : null) || selectedLead;

        if (!target) {
          return {
            feedback: 'Indica el nombre del cliente o abre primero su ficha para actualizarlo.',
            status: 'warning'
          };
        }

        const updated: Lead = {
          ...target,
          ...(action.estado ? { estado: action.estado as LeadStatus } : {}),
          ...(action.priority ? { priority: action.priority as Priority } : {}),
          ...(action.valorEstimado !== undefined ? { valorEstimado: Number(action.valorEstimado) } : {}),
          ...(action.pais ? { pais: action.pais } : {}),
          ...(action.empresa ? { empresa: action.empresa } : {}),
          ...(action.telefono ? { telefono: action.telefono } : {}),
          ...(action.email ? { email: action.email } : {}),
          ...(action.esClienteLinkedin !== undefined ? { esClienteLinkedin: Boolean(action.esClienteLinkedin) } : {}),
          ...(action.detalles ? { detalles: action.detalles } : {}),
          lastContacted: nowIso,
          historial: [
            {
              id: `cl-${Date.now()}`,
              timestamp: nowIso,
              user: currentUser.name,
              eventType: 'field_edit',
              action: action.feedback || 'Actualización de campos/etapa por comando de voz.'
            },
            ...(Array.isArray(target.historial) ? target.historial : [])
          ]
        };

        if (isModalOpen && selectedLead && String(selectedLead.id) === String(target.id)) {
          if (action.estado) dispatchModalEvent({ action: 'set_field', field: 'estado', value: action.estado });
          if (action.priority) dispatchModalEvent({ action: 'set_field', field: 'priority', value: action.priority });
          if (action.valorEstimado !== undefined) {
            dispatchModalEvent({ action: 'set_field', field: 'valorEstimado', value: String(action.valorEstimado) });
          }
          if (action.pais) dispatchModalEvent({ action: 'set_field', field: 'pais', value: action.pais });
          if (action.empresa) dispatchModalEvent({ action: 'set_field', field: 'empresa', value: action.empresa });
        }

        if (onSaveLead) {
          await onSaveLead(updated);
        } else if (action.estado) {
          await onUpdateStatus(target.id, action.estado as LeadStatus);
        }

        return {
          feedback:
            action.feedback ||
            `Cliente ${target.nombre} (${target.empresa}) actualizado correctamente.`,
          status: 'success'
        };
      }

      case 'add_note': {
        const target =
          (action.leadId
            ? leads.find(l => String(l.id) === String(action.leadId)) || fuzzyFindLead(action.leadId, leads)
            : null) || selectedLead;

        const cleanNote = (action.content || '').trim();
        if (!cleanNote) {
          return { feedback: 'No se detectó el contenido de la nota.', status: 'warning' };
        }

        if (!target) {
          if (isModalOpen) {
            dispatchModalEvent({ action: 'set_field', field: 'newNote', value: cleanNote });
            return {
              feedback: `Nota redactada en la ficha: "${cleanNote}".`,
              status: 'success'
            };
          }
          return {
            feedback: 'Indica a qué cliente deseas agregarle la nota (ej: "Agrega una nota a Sicon que...").',
            status: 'warning'
          };
        }

        const noteObj = {
          id: `note-${Date.now()}`,
          type: 'voice' as const,
          content: cleanNote,
          timestamp: nowIso
        };

        const updatedLead: Lead = {
          ...target,
          lastContacted: nowIso,
          notas: [noteObj, ...(Array.isArray(target.notas) ? target.notas : [])],
          historial: [
            {
              id: `cl-${Date.now()}`,
              timestamp: nowIso,
              user: currentUser.name,
              eventType: 'note_added',
              action: `Nota por voz: ${cleanNote}`
            },
            ...(Array.isArray(target.historial) ? target.historial : [])
          ]
        };

        if (onSaveLead && action.autoSave !== false) {
          await onSaveLead(updatedLead);
          if (action.closeAfterSave && isModalOpen) {
            onCloseModal();
          }
          return {
            feedback:
              action.feedback ||
              `Nota guardada en ${target.nombre} (${target.empresa}): "${cleanNote}".`,
            status: 'success'
          };
        }

        dispatchModalEvent({ action: 'set_field', field: 'newNote', value: cleanNote });
        return {
          feedback: `Nota redactada: "${cleanNote}". Di "Guardar nota" para confirmar.`,
          status: 'success'
        };
      }

      case 'create_task': {
        if (!onSaveTask) {
          onChangeView('tasks');
          setTimeout(() => dispatchTasksEvent({ action: 'open_new_task' }), 100);
          return { feedback: 'Abriendo formulario de nueva tarea.', status: 'info' };
        }

        const linkedLead =
          (action.leadId
            ? leads.find(l => String(l.id) === String(action.leadId)) || fuzzyFindLead(action.leadId, leads)
            : null) || (isModalOpen ? selectedLead : null);

        // Enforce strict single-owner isolation: tasks linked to a lead MUST belong to the lead's canonical owner
        const ownerId = linkedLead
          ? getEffectiveLeadOwnerId(linkedLead, users) || currentUser.id
          : currentUser.id;
        const ownerUser = findUserByCanonicalId(ownerId, users);
        const ownerName = ownerUser?.name || currentUser.name;

        const dueDate =
          action.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(action.dueDate)
            ? action.dueDate
            : new Date(Date.now() + 86400000).toISOString().split('T')[0];

        const newTask: Task = {
          id: `task-${Date.now()}`,
          title: (action.title || 'Seguimiento comercial').trim(),
          description: 'Agendada mediante comando de voz en español',
          dueDate,
          dueTime: action.dueTime || '10:00',
          priority: (action.priority as Priority) || 'medium',
          completed: false,
          leadId: linkedLead ? linkedLead.id : undefined,
          leadNombre: linkedLead ? `${linkedLead.nombre} ${linkedLead.apellido || ''}`.trim() : undefined,
          leadEmpresa: linkedLead ? linkedLead.empresa : undefined,
          assignedTo: ownerId,
          assignedToName: ownerName,
          createdAt: nowIso
        };

        await onSaveTask(newTask);
        return {
          feedback:
            action.feedback ||
            `Tarea agendada para ${dueDate}${newTask.dueTime ? ` (${newTask.dueTime})` : ''}: "${newTask.title}".`,
          status: 'success'
        };
      }

      case 'complete_task': {
        if (!onToggleTask) {
          onChangeView('tasks');
          return { feedback: 'Abriendo vista de Tareas.', status: 'info' };
        }
        const targetTask =
          (action.taskId ? tasks.find(t => String(t.id) === String(action.taskId)) : null) ||
          (action.query ? fuzzyFindTask(action.query, tasks, leads) : null);

        if (!targetTask) {
          return {
            feedback: 'No encontré una tarea pendiente que coincida con esa descripción.',
            status: 'warning'
          };
        }
        if (!targetTask.completed) {
          await onToggleTask(targetTask.id);
        }
        return {
          feedback:
            action.feedback ||
            `Tarea completada: "${targetTask.title}"${targetTask.leadNombre ? ` (${targetTask.leadNombre})` : ''}.`,
          status: 'success'
        };
      }

      case 'filter_crm': {
        const destView: 'dashboard' | 'pipeline' | 'tasks' =
          action.targetView ||
          (currentView === 'dashboard' || currentView === 'tasks' ? currentView : 'pipeline');

        if (currentView !== destView) {
          onChangeView(destView);
        }

        setTimeout(() => {
          if (destView === 'tasks') {
            dispatchTasksEvent({
              clear: action.clear,
              tab: action.taskTab,
              search: action.search,
              seller: action.advisorId,
              priority: action.priority,
              month: action.month,
              day: action.day
            });
          } else if (destView === 'dashboard') {
            dispatchDashboardEvent({
              clear: action.clear,
              search: action.search,
              country: action.country,
              origin: action.origin,
              month: action.month,
              day: action.day,
              advisorId: action.advisorId,
              stateGroup: action.stateGroup
            });
          } else {
            dispatchPipelineEvent({
              action: action.clear ? 'clear' : 'multi_filter',
              clear: action.clear,
              search: action.search,
              country: action.country,
              origin: action.origin,
              priority: action.priority,
              month: action.month,
              day: action.day,
              advisorId: action.advisorId
            });
          }
        }, 80);

        return {
          feedback: action.feedback || 'Filtros actualizados.',
          status: 'success'
        };
      }

      case 'export_csv': {
        const destView = action.targetView || (currentView === 'dashboard' ? 'dashboard' : 'pipeline');
        if (currentView !== destView) {
          onChangeView(destView);
        }
        setTimeout(() => {
          if (destView === 'dashboard') {
            dispatchDashboardEvent({ action: 'export_csv' });
          } else {
            dispatchPipelineEvent({ action: 'export_csv' });
          }
        }, 120);
        return {
          feedback: action.feedback || 'Descargando reporte CSV detallado en tu dispositivo...',
          status: 'success'
        };
      }

      case 'modal_control': {
        if (!isModalOpen) {
          return {
            feedback: 'Primero abre la ficha de un cliente para usar esa acción.',
            status: 'warning'
          };
        }
        if (action.modalAction === 'close_modal') {
          onCloseModal();
        } else if (action.modalAction === 'clear_note') {
          dispatchModalEvent({ action: 'set_field', field: 'clearNote', value: '' });
        } else if (action.modalAction === 'set_tab' && action.tab) {
          dispatchModalEvent({ action: 'set_tab', tab: action.tab });
        } else if (action.modalAction === 'set_field' && action.field) {
          dispatchModalEvent({ action: 'set_field', field: action.field, value: action.value || '' });
        } else {
          dispatchModalEvent({ action: action.modalAction });
        }
        return { feedback: action.feedback || 'Acción aplicada en la ficha.', status: 'success' };
      }

      case 'system_action': {
        switch (action.systemAction) {
          case 'open_manual':
            setIsManualOpen(true);
            return { feedback: action.feedback, status: 'info' };
          case 'close_manual':
            setIsManualOpen(false);
            return { feedback: action.feedback, status: 'info' };
          case 'show_legend':
            setShowVisualLegend(true);
            return { feedback: action.feedback, status: 'info' };
          case 'hide_legend':
            setShowVisualLegend(false);
            return { feedback: action.feedback, status: 'info' };
          case 'stop_mic':
            await stopListening();
            return { feedback: action.feedback, status: 'info' };
          case 'clear_notifications':
            await onClearNotifications();
            return { feedback: action.feedback, status: 'success' };
          case 'create_backup':
            if (!isAdmin || !onCreateBackup) {
              return { feedback: 'Solo los administradores pueden generar respaldos manuales.', status: 'warning' };
            }
            await onCreateBackup();
            return { feedback: action.feedback, status: 'success' };
          case 'logout':
            await onLogout();
            return { feedback: action.feedback, status: 'info' };
          case 'scroll_down': {
            const scroller =
              (isModalOpen ? document.querySelector('#lead-modal-container .custom-scrollbar') : null) ||
              document.querySelector('main');
            scroller?.scrollBy({ top: 380, behavior: 'smooth' });
            return { feedback: action.feedback, status: 'info' };
          }
          case 'scroll_up': {
            const scroller =
              (isModalOpen ? document.querySelector('#lead-modal-container .custom-scrollbar') : null) ||
              document.querySelector('main');
            scroller?.scrollBy({ top: -380, behavior: 'smooth' });
            return { feedback: action.feedback, status: 'info' };
          }
        }
        return { feedback: action.feedback, status: 'info' };
      }

      case 'dom_focus': {
        const targetLabel = normalizeSpanish(action.targetField);
        const inputs = Array.from(
          document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]), textarea')
        ).filter(el => !el.closest('#voice-manual-modal') && !el.closest('#voice-console-widget'));

        const matchedInput = inputs.find(inp => {
          const placeholder = normalizeSpanish(inp.placeholder || '');
          const id = normalizeSpanish(inp.id || '');
          const parentText = normalizeSpanish(inp.parentElement?.parentElement?.textContent || '');
          return (
            placeholder.includes(targetLabel) ||
            id.includes(targetLabel) ||
            parentText.includes(targetLabel)
          );
        });

        if (matchedInput) {
          matchedInput.focus();
          matchedInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return { feedback: `Cursor colocado en el campo "${action.targetField}".`, status: 'success' };
        }
        return { feedback: `No se encontró el campo "${action.targetField}" en pantalla.`, status: 'warning' };
      }

      case 'dictate_active_field': {
        const fieldName = tryTranscribeIntoFocusedInput(action.text);
        if (fieldName) {
          return { feedback: `Texto escrito en ${fieldName}: "${action.text}".`, status: 'success' };
        }
        if (isModalOpen) {
          dispatchModalEvent({ action: 'set_field', field: 'newNote', value: action.text });
          return { feedback: `Texto escrito en Nueva Nota: "${action.text}".`, status: 'success' };
        }
        return {
          feedback: 'Haz clic primero en un cuadro de texto o abre la ficha de un cliente para dictar.',
          status: 'warning'
        };
      }

      case 'dom_click': {
        const clickedLabel = tryClickDomElementByQuery(action.targetText);
        if (clickedLabel) {
          return { feedback: `Clic ejecutado en: "${clickedLabel}".`, status: 'success' };
        }
        return { feedback: `No encontré un botón visible con "${action.targetText}".`, status: 'warning' };
      }
    }
  };

  /**
   * Main Voice Execution Pipeline:
   * 1. Explicit Field Dictation Mode -> writes straight to active field
   * 2. Tier-1 Instant Natural Spanish NLU (0ms latency, compound commands, fuzzy entities)
   * 3. Universal visible button label match
   * 4. Tier-2 Gemini Natural Spanish Intent Interpreter (/api/gemini/interpret-voice-command)
   * 5. Focused input dictation fallback
   */
  const executeVoiceCommand = async (rawSpeech: string) => {
    const cleanedRaw = rawSpeech.trim();
    if (!cleanedRaw) return;
    const norm = normalizeSpanish(cleanedRaw);

    // 1. If user explicitly enabled "Dictar en Campo" mode, transcribe everything except stop commands
    if (transcribeToFieldMode) {
      if (
        /^(?:apagar\s+microfono|detener\s+microfono|salir\s+de\s+dictado|modo\s+comandos|desactivar\s+dictado)$/.test(
          norm
        )
      ) {
        setTranscribeToFieldMode(false);
        recordFeedback(cleanedRaw, 'Modo Dictado en Campo desactivado. Escuchando comandos del CRM.', 'info');
        return;
      }
      const fieldUsed = tryTranscribeIntoFocusedInput(cleanedRaw);
      if (fieldUsed) {
        recordFeedback(cleanedRaw, `Dictado en ${fieldUsed}: "${cleanedRaw}".`, 'success', false);
        return;
      }
      if (isModalOpen) {
        dispatchModalEvent({ action: 'set_field', field: 'newNote', value: cleanedRaw });
        recordFeedback(cleanedRaw, `Dictado en nota del cliente: "${cleanedRaw}".`, 'success', false);
        return;
      }
    }

    // 2. Tier-1 Instant Natural Spanish NLU
    const parseCtx: SpanishVoiceParseContext = {
      currentView,
      isModalOpen,
      selectedLead,
      leads,
      tasks,
      users,
      currentUser,
      isAdmin,
      now: new Date()
    };

    const tier1 = parseSpanishVoiceCommand(cleanedRaw, parseCtx);
    if (tier1.actions.length > 0) {
      const feedbacks: string[] = [];
      let finalStatus: 'success' | 'warning' | 'info' = 'success';
      for (const act of tier1.actions) {
        const res = await executeStructuredAction(act);
        feedbacks.push(res.feedback);
        if (res.status === 'warning') finalStatus = 'warning';
      }
      recordFeedback(cleanedRaw, feedbacks.join(' · '), finalStatus);
      return;
    }

    // 3. Direct match against a visible button label on screen (for short button names)
    if (norm.split(' ').length <= 4) {
      const clickedLabel = tryClickDomElementByQuery(cleanedRaw);
      if (clickedLabel) {
        recordFeedback(cleanedRaw, `Clic ejecutado en: "${clickedLabel}".`, 'success');
        return;
      }
    }

    // 4. Tier-2 Flexible Natural Spanish NLU via server-side Gemini
    try {
      setIsProcessingAi(true);
      recordFeedback(cleanedRaw, 'Interpretando tu instrucción en español...', 'info', false);

      const response = await fetch('/api/gemini/interpret-voice-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: cleanedRaw,
          currentView,
          isModalOpen,
          selectedLead: selectedLead
            ? { id: selectedLead.id, nombre: selectedLead.nombre, empresa: selectedLead.empresa }
            : null,
          leads: leads.slice(0, 120).map(l => ({
            id: l.id,
            nombre: l.nombre,
            apellido: l.apellido,
            empresa: l.empresa,
            pais: l.pais,
            estado: l.estado
          })),
          tasks: tasks
            .filter(t => !t.completed)
            .slice(0, 60)
            .map(t => ({
              id: t.id,
              title: t.title,
              leadId: t.leadId,
              leadNombre: t.leadNombre,
              dueDate: t.dueDate
            })),
          users: isAdmin ? users.map(u => ({ id: u.id, name: u.name, role: u.role })) : [],
          isAdmin,
          todayIso: new Date().toISOString().split('T')[0]
        })
      });

      setIsProcessingAi(false);

      if (response.ok) {
        const aiData = await response.json();
        if (aiData?.understood && Array.isArray(aiData.actions) && aiData.actions.length > 0) {
          const feedbacks: string[] = [];
          let finalStatus: 'success' | 'warning' | 'info' = 'success';
          for (const act of aiData.actions as VoiceIntentAction[]) {
            const res = await executeStructuredAction(act);
            feedbacks.push(res.feedback);
            if (res.status === 'warning') finalStatus = 'warning';
          }
          const summaryMsg = aiData.spokenConfirmation || feedbacks.join(' · ');
          recordFeedback(cleanedRaw, summaryMsg, finalStatus);
          return;
        }
      }
    } catch {
      setIsProcessingAi(false);
    }

    // 5. Fallback: If user has an active input focused on screen, transcribe into that input
    const transcribedField = tryTranscribeIntoFocusedInput(cleanedRaw);
    if (transcribedField) {
      recordFeedback(
        cleanedRaw,
        `Texto transcrito en ${transcribedField}: "${cleanedRaw}".`,
        'success',
        false
      );
      return;
    }

    recordFeedback(
      cleanedRaw,
      `No logré identificar una acción para "${cleanedRaw}". Prueba decir por ejemplo: "Muéstrame los clientes de Colombia", "Agrega una nota a [cliente]..." o "¿Qué tareas tengo hoy?".`,
      'warning',
      false
    );
  };

  useEffect(() => {
    executeVoiceCommandRef.current = (speech: string) => {
      void executeVoiceCommand(speech);
    };
  });

  // Check microphone authorization on initial mount and track local input focus across the entire CRM
  useEffect(() => {
    queryMicrophonePermission().then(state => {
      setMicPermissionState(state);
    });

    const handleMicPermissionEvent = (e: Event) => {
      const state = (e as CustomEvent)?.detail?.state as MicPermissionState | undefined;
      if (state) setMicPermissionState(state);
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (
        (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
        !target.closest('#voice-manual-modal') &&
        !target.closest('#voice-console-widget') &&
        target.type !== 'checkbox' &&
        target.type !== 'radio' &&
        target.type !== 'hidden'
      ) {
        lastFocusedInputRef.current = target;
        const labelText =
          target.placeholder ||
          target.getAttribute('aria-label') ||
          target.id.replace('lead-input-', '').replace('lead-textarea-', '') ||
          'Campo de texto';
        setActiveFieldLabel(labelText.slice(0, 32));
      }
    };

    window.addEventListener('nexus-mic-permission-changed', handleMicPermissionEvent);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      window.removeEventListener('nexus-mic-permission-changed', handleMicPermissionEvent);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, []);

  // Initialize Web Speech API (Spanish Colombia / Latin America)
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'es-CO';

    recognition.onresult = (event: any) => {
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }

      if (interim) {
        speechProducedResultRef.current = true;
        setLiveTranscript(interim.trim());
      }

      if (finalChunk.trim()) {
        speechProducedResultRef.current = true;
        const spokenCommand = finalChunk.trim();
        setLiveTranscript(spokenCommand);
        executeVoiceCommandRef.current(spokenCommand);
      }
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setMicPermissionState('denied');
        recordFeedback(
          'Micrófono',
          'Haz clic en "Autorizar Micrófono" o permite el acceso en el icono de la barra del navegador.',
          'warning',
          false
        );
      }
    };

    recognition.onend = () => {
      if (shouldKeepListeningRef.current) {
        try {
          recognition.start();
        } catch {
          setIsListening(false);
        }
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;

    return () => {
      shouldKeepListeningRef.current = false;
      try {
        recognition.stop();
      } catch {}
      mediaRecorderSessionRef.current?.cancel();
    };
  }, []);

  // Keyboard shortcut Alt + V and Sidebar custom event ('toggle_mic' / 'toggle_listen')
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        toggleListening();
      }
    };
    const handleVoiceUiControl = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail) return;
      if (detail.action === 'toggle_listen' || detail.action === 'toggle_mic') {
        setIsPanelExpanded(true);
        toggleListening();
      } else if (detail.action === 'stop_listen') {
        void stopListening();
      } else if (detail.action === 'open_manual') {
        setIsManualOpen(true);
      } else if (detail.action === 'toggle_legend') {
        setShowVisualLegend(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('nexus-voice-ui-control', handleVoiceUiControl);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('nexus-voice-ui-control', handleVoiceUiControl);
    };
  });

  const handleFirstTimeAuthorize = async () => {
    setIsAuthorizingMic(true);
    const authRes = await ensureMicrophoneAuthorized();
    setIsAuthorizingMic(false);
    setMicPermissionState(authRes.state);

    if (authRes.authorized) {
      setDismissedFirstTimePrompt(true);
      recordFeedback(
        'Autorización de Micrófono',
        '¡Micrófono autorizado! Habla con naturalidad en español para navegar, filtrar, crear tareas o guardar notas.',
        'success',
        false
      );
      await startListening(true);
    } else {
      setIsPanelExpanded(true);
      recordFeedback(
        'Autorización de Micrófono',
        authRes.error || 'No se pudo autorizar el micrófono. Verifica los permisos del navegador.',
        'warning',
        false
      );
    }
  };

  const startListening = async (alreadyAuthorized = false) => {
    setIsPanelExpanded(true);
    speechProducedResultRef.current = false;

    if (!alreadyAuthorized && micPermissionState !== 'granted') {
      setIsAuthorizingMic(true);
      const authRes = await ensureMicrophoneAuthorized();
      setIsAuthorizingMic(false);
      setMicPermissionState(authRes.state);
      if (!authRes.authorized) {
        recordFeedback(
          'Permiso de Micrófono',
          authRes.error || 'Autoriza el micrófono en tu navegador para usar comandos de voz y dictado.',
          'warning',
          false
        );
        return;
      }
      setDismissedFirstTimePrompt(true);
    }

    try {
      mediaRecorderSessionRef.current?.cancel();
      mediaRecorderSessionRef.current = await startLocalMediaRecorderFallback(
        transcribeToFieldMode ? 'dictation' : 'command'
      );
    } catch {}

    if (recognitionRef.current) {
      try {
        shouldKeepListeningRef.current = continuousMode;
        recognitionRef.current.start();
      } catch {}
    }

    setIsListening(true);
    recordFeedback(
      'Micrófono Activo',
      transcribeToFieldMode && activeFieldLabel
        ? `Dictando directamente en "${activeFieldLabel}"...`
        : 'Escuchando en español natural — Dime qué necesitas hacer en el CRM.',
      'info',
      false
    );
  };

  const stopListening = async () => {
    shouldKeepListeningRef.current = false;
    setIsListening(false);
    try {
      recognitionRef.current?.stop();
    } catch {}

    const recorderSession = mediaRecorderSessionRef.current;
    mediaRecorderSessionRef.current = null;
    if (recorderSession) {
      if (!speechProducedResultRef.current) {
        setLiveTranscript('Transcribiendo audio en español...');
        const fallbackText = await recorderSession.stopAndTranscribe();
        if (fallbackText) {
          setLiveTranscript(fallbackText);
          executeVoiceCommandRef.current(fallbackText);
          return;
        }
      } else {
        recorderSession.cancel();
      }
    }
    setLiveTranscript('');
  };

  const toggleListening = () => {
    if (isListening) {
      void stopListening();
    } else {
      void startListening();
    }
  };

  const handleManualCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTextCommand.trim()) return;
    const cmd = manualTextCommand.trim();
    setManualTextCommand('');
    void executeVoiceCommand(cmd);
  };

  const filteredManualItems = useMemo(() => {
    return VOICE_MANUAL_ITEMS.filter(item => {
      if (item.requiresAdmin && !isAdmin) return false;
      if (manualCategoryFilter !== 'all' && item.category !== manualCategoryFilter) return false;
      if (!manualSearch.trim()) return true;
      const q = normalizeSpanish(manualSearch);
      return (
        normalizeSpanish(item.phrase).includes(q) ||
        normalizeSpanish(item.description).includes(q) ||
        item.aliases.some(a => normalizeSpanish(a).includes(q))
      );
    });
  }, [manualCategoryFilter, manualSearch, isAdmin]);

  return (
    <>
      {/* 1. ON-SCREEN VISUAL LEGEND OVERLAY */}
      {showVisualLegend && (
        <div className="fixed inset-x-0 top-14 md:top-3 z-40 pointer-events-none flex justify-center px-4">
          <div className="pointer-events-auto bg-slate-900/95 text-white border border-blue-500/40 rounded-2xl shadow-2xl px-4 py-3 max-w-4xl w-full space-y-2">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Eye size={15} className="text-blue-400" />
                <span className="text-xs font-bold tracking-tight">
                  ASISTENTE DE VOZ EN ESPAÑOL NATURAL — Ejemplos para{' '}
                  {isModalOpen ? 'Ficha de Cliente' : currentView.toUpperCase()}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowVisualLegend(false)}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <X size={14} /> Ocultar
              </button>
            </div>

            {isModalOpen ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-blue-300 font-bold block">🎙️ &quot;Anota que pidió muestras y guardar nota&quot;</span>
                  <span className="text-slate-400">Redacta y guarda la nota en un solo paso</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-emerald-300 font-bold block">🎙️ &quot;Pon el valor en 25 mil dólares&quot;</span>
                  <span className="text-slate-400">Reconoce montos naturales en español</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-amber-300 font-bold block">🎙️ &quot;Pásalo a en cotización con prioridad alta&quot;</span>
                  <span className="text-slate-400">Actualiza etapa y prioridad de inmediato</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-sky-300 font-bold block">🎙️ &quot;Agenda tarea mañana a las 10 am llamar&quot;</span>
                  <span className="text-slate-400">Crea compromiso directo para este cliente</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-blue-300 font-bold block">🎙️ &quot;Ver bitácora / pestaña tareas&quot;</span>
                  <span className="text-slate-400">Cambia entre secciones de la ficha</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-rose-300 font-bold block">🎙️ &quot;Guardar cambios y cerrar&quot;</span>
                  <span className="text-slate-400">Guarda en Firestore y cierra la ventana</span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-blue-300 font-bold block">🎙️ &quot;Muéstrame los clientes de Ecuador&quot;</span>
                  <span className="text-slate-400">Filtra por país, mes, día o LinkedIn</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-emerald-300 font-bold block">🎙️ &quot;Agrega nota a [Cliente] que...&quot;</span>
                  <span className="text-slate-400">Guarda gestión sin abrir la tarjeta</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-amber-300 font-bold block">🎙️ &quot;¿Qué tareas tengo para hoy?&quot;</span>
                  <span className="text-slate-400">Consulta o agenda tareas con fechas naturales</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-sky-300 font-bold block">🎙️ &quot;Pasa a [Cliente] a en cotización&quot;</span>
                  <span className="text-slate-400">Mueve etapas o cierra ventas con la voz</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-emerald-300 font-bold block">🎙️ &quot;Descárgame el Excel / Exportar CSV&quot;</span>
                  <span className="text-slate-400">Descarga el reporte detallado al instante</span>
                </div>
                <div className="bg-slate-800/90 rounded-lg px-2.5 py-1.5 border border-slate-700">
                  <span className="text-rose-300 font-bold block">🎙️ &quot;Nuevo cliente [Nombre] de [Empresa]&quot;</span>
                  <span className="text-slate-400">Registra prospectos nuevos hablando</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. FLOATING VOICE COMMAND WIDGET (BOTTOM RIGHT) */}
      <div
        id="voice-console-widget"
        className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2 max-w-[95vw] sm:max-w-sm"
      >
        {/* First-Time Microphone Authorization Prompt Banner */}
        {micPermissionState !== 'granted' && !dismissedFirstTimePrompt && (
          <div className="w-full sm:w-96 bg-slate-900 text-white rounded-2xl shadow-2xl border border-blue-500/60 p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Mic size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white leading-snug">
                    Control por Voz Inteligente en Español
                  </h4>
                  <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                    Autoriza el micrófono una sola vez para hablar con naturalidad: filtrar clientes, dictar notas, crear tareas y exportar reportes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedFirstTimePrompt(true)}
                className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer shrink-0"
                title="Cerrar aviso"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isAuthorizingMic}
                onClick={handleFirstTimeAuthorize}
                className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
              >
                <Mic size={14} />
                <span>
                  {isAuthorizingMic
                    ? 'Solicitando permiso...'
                    : 'Autorizar Micrófono y Hablar'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setIsManualOpen(true)}
                className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold text-xs cursor-pointer whitespace-nowrap"
              >
                Guía
              </button>
            </div>
          </div>
        )}

        {/* Expanded Console Panel */}
        {isPanelExpanded && (
          <div className="w-full sm:w-96 bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700/90 overflow-hidden">
            {/* Console Header */}
            <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    'w-7 h-7 rounded-lg flex items-center justify-center',
                    isListening ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
                  )}
                >
                  {isProcessingAi ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : isListening ? (
                    <Volume2 size={15} />
                  ) : (
                    <Mic size={15} />
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white leading-tight">
                    Asistente de Voz CRM (Español)
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    {isProcessingAi
                      ? 'Interpretando solicitud...'
                      : isListening
                      ? 'Escuchando en español natural...'
                      : 'Habla libremente o escribe tu solicitud'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSpeakConfirmations(prev => !prev)}
                  className={cn(
                    'p-1.5 rounded-lg text-[10px] font-semibold flex items-center transition-colors cursor-pointer border',
                    speakConfirmations
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  )}
                  title={
                    speakConfirmations
                      ? 'Respuesta hablada activada (clic para silenciar)'
                      : 'Activar confirmación por voz en español'
                  }
                >
                  {speakConfirmations ? <Volume2 size={12} /> : <VolumeX size={12} />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowVisualLegend(!showVisualLegend)}
                  className={cn(
                    'px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer border',
                    showVisualLegend
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  )}
                  title="Mostrar ejemplos de voz en pantalla"
                >
                  {showVisualLegend ? <EyeOff size={11} /> : <Eye size={11} />}
                  <span>Ejemplos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsManualOpen(true)}
                  className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 flex items-center gap-1 transition-colors cursor-pointer"
                  title="Abrir Guía de Voz en Español"
                >
                  <BookOpen size={11} />
                  <span>Guía</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPanelExpanded(false)}
                  className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                  title="Minimizar panel"
                >
                  <ChevronDown size={16} />
                </button>
              </div>
            </div>

            {/* Live Transcript & Last Action Status */}
            <div className="p-3.5 space-y-3">
              <div className="flex flex-col gap-2">
                {micPermissionState !== 'granted' && (
                  <button
                    type="button"
                    disabled={isAuthorizingMic}
                    onClick={handleFirstTimeAuthorize}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                  >
                    <Mic size={14} />
                    <span>
                      {isAuthorizingMic ? 'Autorizando micrófono...' : 'Autorizar Micrófono por Primera Vez'}
                    </span>
                  </button>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleListening}
                    className={cn(
                      'flex-1 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm',
                      isListening
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    )}
                  >
                    {isListening ? (
                      <>
                        <MicOff size={15} />
                        <span>Detener Micrófono</span>
                      </>
                    ) : (
                      <>
                        <Mic size={15} />
                        <span>Hablar en Español (Alt+V)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextMode = !transcribeToFieldMode;
                      setTranscribeToFieldMode(nextMode);
                      if (nextMode && !isListening) {
                        void startListening();
                      }
                    }}
                    className={cn(
                      'py-2.5 px-2.5 rounded-xl font-semibold text-[11px] flex items-center gap-1 transition-colors cursor-pointer border shrink-0',
                      transcribeToFieldMode
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                    )}
                    title="Transcribir directamente en el campo de texto donde tengas el cursor"
                  >
                    <FileEdit size={13} />
                    <span>Dictar Campo</span>
                  </button>
                </div>
              </div>

              {/* Spoken Transcript Box */}
              <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-semibold uppercase tracking-wider">Solicitud en Español:</span>
                  <span className="truncate max-w-[175px]">
                    {transcribeToFieldMode && activeFieldLabel
                      ? `Dictando: ${activeFieldLabel}`
                      : isModalOpen && selectedLead
                      ? `Cliente: ${selectedLead.nombre}`
                      : `Vista: ${currentView}`}
                  </span>
                </div>
                <p className="text-xs font-medium text-blue-300 min-h-[18px]">
                  {liveTranscript
                    ? `"${liveTranscript}"`
                    : isListening
                    ? 'Di por ejemplo: "Muéstrame los clientes de Ecuador" o "¿Qué tareas tengo hoy?"'
                    : 'Activa el micrófono o escribe abajo lo que deseas ejecutar.'}
                </p>
              </div>

              {/* Last Executed Action Feedback */}
              {lastExecutedAction && (
                <div
                  className={cn(
                    'p-2.5 rounded-xl border text-xs flex items-start gap-2',
                    lastExecutedAction.status === 'success'
                      ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                      : lastExecutedAction.status === 'warning'
                      ? 'bg-amber-950/60 border-amber-700/60 text-amber-200'
                      : 'bg-blue-950/60 border-blue-700/60 text-blue-200'
                  )}
                >
                  {lastExecutedAction.status === 'success' ? (
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle size={14} className="text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[11px] truncate">
                        &quot;{lastExecutedAction.command}&quot;
                      </span>
                      <span className="text-[9px] opacity-75 font-mono shrink-0">{lastExecutedAction.timestamp}</span>
                    </div>
                    <p className="text-[11px] opacity-90 mt-0.5 leading-snug">{lastExecutedAction.feedback}</p>
                  </div>
                </div>
              )}

              {/* Quick Contextual Natural Spanish Chips */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  Sugerencias rápidas en español (dilo o haz clic):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(isModalOpen
                    ? [
                        { label: 'Guardar nota', cmd: 'Guardar nota' },
                        { label: 'En cotización', cmd: 'Pásalo a en cotización' },
                        { label: 'Tarea mañana 10am', cmd: 'Agenda una tarea para mañana a las 10 am llamar para seguimiento' },
                        { label: 'Ver bitácora', cmd: 'Ver bitácora' },
                        { label: 'Cerrar ficha', cmd: 'Cerrar ficha' }
                      ]
                    : [
                        { label: '¿Qué tareas tengo hoy?', cmd: '¿Qué tareas tengo para hoy?' },
                        { label: 'Clientes de Colombia', cmd: 'Muéstrame los clientes de Colombia' },
                        { label: 'Clientes LinkedIn', cmd: 'Muéstrame los prospectos de LinkedIn' },
                        { label: 'Descargar CSV', cmd: 'Descárgame el reporte en CSV' },
                        { label: 'Limpiar filtros', cmd: 'Limpiar todos los filtros' }
                      ]
                  ).map(chip => (
                    <button
                      key={chip.cmd}
                      type="button"
                      onClick={() => void executeVoiceCommand(chip.cmd)}
                      className="text-[10px] font-semibold bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white px-2.5 py-1 rounded-lg border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Natural Spanish Text/Voice Input Bar */}
              <form onSubmit={handleManualCommandSubmit} className="flex items-center gap-1.5 pt-1 border-t border-slate-800">
                <input
                  type="text"
                  value={manualTextCommand}
                  onChange={e => setManualTextCommand(e.target.value)}
                  placeholder='Ej: "Agrega nota a Sicon que aprobó cotización"'
                  className="flex-1 bg-slate-950 border border-slate-700 focus:border-blue-500 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={isProcessingAi}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  title="Ejecutar instrucción en español"
                >
                  <Send size={12} />
                  <span>Ejecutar</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Compact Floating Launcher Bar */}
        <div className="flex items-center gap-2 bg-slate-900 text-white p-1.5 rounded-2xl shadow-xl border border-slate-700/90">
          <button
            type="button"
            onClick={toggleListening}
            className={cn(
              'px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer',
              isListening
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            )}
            title="Activar o detener comando por voz en español (Alt+V)"
          >
            {isListening ? <MicOff size={15} /> : <Mic size={15} />}
            <span className="whitespace-nowrap">
              {isListening ? 'Escuchando...' : 'Voz en Español'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Ver todo lo que puedes pedir por voz en español"
          >
            <BookOpen size={14} />
            <span className="whitespace-nowrap">¿Qué puedo decir?</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPanelExpanded(!isPanelExpanded)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title={isPanelExpanded ? 'Minimizar consola de voz' : 'Abrir consola de voz'}
          >
            {isPanelExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {/* 3. COMPLETE NATURAL SPANISH VOICE GUIDE MODAL */}
      {isManualOpen && (
        <div
          id="voice-manual-modal"
          className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="bg-white w-full max-w-4xl h-[90vh] max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shrink-0">
                  <BookOpen size={20} />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold leading-tight">
                    Guía de Comandos por Voz Inteligentes (Español Natural)
                  </h2>
                  <p className="text-xs text-slate-400">
                    No necesitas memorizar frases rígidas: habla normalmente y el CRM entiende tu intención y la ejecuta.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowVisualLegend(!showVisualLegend)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors',
                    showVisualLegend
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                  )}
                >
                  {showVisualLegend ? <EyeOff size={14} /> : <Eye size={14} />}
                  <span>{showVisualLegend ? 'Ocultar Ayuda en Pantalla' : 'Ver Ayuda en Pantalla'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsManualOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-6 bg-slate-50">
              {/* SECTION A: WHAT VOICE COMMANDS DO */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                    <Sparkles size={15} className="text-blue-600" />
                    1. ¿Qué puedes hacer con la voz en el CRM?
                  </h3>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Atajo rápido:{' '}
                    <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-slate-800 font-mono">
                      Alt + V
                    </kbd>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-blue-600">
                      Gestión Comercial Rápida
                    </span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      Registrar notas, clientes y cambios de etapa sin tocar el teclado
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Ej: <em>&quot;Anótale a JG Decor que pidió muestras y pásalo a contactado&quot;</em>.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-emerald-700">
                      Agenda y Seguimiento
                    </span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      Crear recordatorios con fechas naturales y completar pendientes
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Ej: <em>&quot;Recuérdame llamar a Sicon mañana a las 3 de la tarde&quot;</em> o{' '}
                      <em>&quot;¿Qué tareas tengo hoy?&quot;</em>.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-amber-700">
                      Filtros y Reportes CSV
                    </span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      Filtrar por país, mes, LinkedIn o asesor y descargar Excel/CSV
                    </p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Ej: <em>&quot;Muéstrame los clientes de Colombia en noviembre y descarga el CSV&quot;</em>.
                    </p>
                  </div>
                </div>
              </div>

              {/* SECTION B: INTERACTIVE CATALOG */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                    <HelpCircle size={15} className="text-blue-600" />
                    2. Ejemplos de Instrucciones Flexibles ({filteredManualItems.length})
                  </h3>

                  <div className="relative w-full sm:w-72">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={manualSearch}
                      onChange={e => setManualSearch(e.target.value)}
                      placeholder="Buscar acción (nota, tarea, país, csv)..."
                      className="w-full bg-white border border-slate-300 focus:border-blue-500 rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none"
                    />
                  </div>
                </div>

                {/* Category Filter Tabs */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: 'Todas', icon: Layers },
                    { id: 'clients_notes', label: 'Clientes, Notas y Etapas', icon: Sparkles },
                    { id: 'tasks_agenda', label: 'Tareas y Recordatorios', icon: ListTodo },
                    { id: 'filters_reports', label: 'Filtros y Exportar CSV', icon: Search },
                    { id: 'navigation', label: 'Navegación', icon: Compass },
                    { id: 'lead_modal_fields', label: 'Edición de Ficha', icon: FileEdit },
                    { id: 'universal_click', label: 'Clic y Dictado Libre', icon: MousePointerClick }
                  ].map(cat => {
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setManualCategoryFilter(cat.id)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border',
                          manualCategoryFilter === cat.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        )}
                      >
                        <Icon size={13} />
                        <span className="whitespace-nowrap">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Command Cards */}
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {filteredManualItems.map(item => (
                    <div
                      key={item.id}
                      className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md">
                            🎙️ {item.phrase}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          También puedes decir: {item.aliases.map(a => `"${a}"`).join(' · ')}
                        </p>
                        <p className="text-xs text-slate-700">{item.description}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setIsManualOpen(false);
                          void executeVoiceCommand(item.exampleCommand);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                        title={`Probar comando: "${item.exampleCommand}"`}
                      >
                        <Play size={11} />
                        <span className="whitespace-nowrap">Probar ejemplo</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">
                Activa el micrófono desde el botón inferior derecho, desde la barra lateral o con <strong>Alt + V</strong>.
              </span>
              <button
                type="button"
                onClick={() => setIsManualOpen(false)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                Cerrar Guía
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
