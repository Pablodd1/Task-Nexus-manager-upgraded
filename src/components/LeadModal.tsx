import { useState, useEffect, useRef, FormEvent, useMemo } from 'react';
import { 
  X, 
  Mic, 
  Send, 
  History, 
  Camera, 
  User as UserIcon, 
  Building, 
  MapPin, 
  DollarSign, 
  Mail, 
  Phone, 
  Loader2, 
  Check, 
  Calendar, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  Circle, 
  Plus, 
  Trash2, 
  ListTodo, 
  MessageSquare, 
  FileText,
  Edit2,
  Sparkles,
  Brain,
  TrendingUp,
  Target,
  Linkedin,
  Globe,
  Tag
} from 'lucide-react';
import { Lead, Note, HistoryEvent, LeadStatus, LeadVerificationStatus, Priority, User, MessageTemplate, Task, ScheduledMessage } from '../types';
import {
  formatDate,
  cn,
  COMMON_COUNTRIES,
  LEAD_ORIGIN_CATEGORIES,
  isLinkedInLead,
  getLeadOriginCategory,
  areSameUserIds,
  findUserByCanonicalId,
  getEffectiveLeadOwnerId,
  getEffectiveTaskOwnerId,
  resolveCanonicalUserId
} from '../utils';
import { ensureMicrophoneAuthorized, startLocalMediaRecorderFallback, LocalMediaRecorderSession } from '../utils/microphoneManager';

interface LeadModalProps {
  lead: Lead | null;
  onClose: () => void;
  onSave: (lead: Lead, initialTask?: Partial<Task>) => Promise<void> | void;
  onAutoSaveLead?: (lead: Lead) => Promise<void> | void;
  onDelete: (id: string) => void;
  currentUser: User;
  users: User[];
  templates: MessageTemplate[];
  tasks?: Task[];
  onSaveTask?: (task: Task) => Promise<void>;
  onToggleTask?: (taskId: string) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
  onSaveTemplate?: (template: MessageTemplate) => Promise<void> | void;
  scheduledMessages?: ScheduledMessage[];
  onSaveScheduledMessage?: (msg: ScheduledMessage) => Promise<void> | void;
  onDeleteScheduledMessage?: (id: string) => Promise<void> | void;
}

function parseCurrencyInput(raw: string | number | undefined): number {
  if (typeof raw === 'number') return isNaN(raw) ? 0 : Math.round(raw);
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^0-9.,]/g, '').trim();
  if (!cleaned) return 0;
  // If formatted like "15.400" or "15,400" or "1.250.000" (3 digits after separator), treat separator as thousands
  if (/^\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
    return parseInt(cleaned.replace(/[.,]/g, ''), 10) || 0;
  }
  const normalized = cleaned.replace(/,/g, '');
  const num = parseFloat(normalized);
  return isNaN(num) ? 0 : Math.round(num);
}

function extractAmountFromText(text: string): number {
  // Match patterns like U$15.400, US$ 15,000, $17.578, U$ 26139
  const match = text.match(/(?:U\$S?|US\$|\$)\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,7})/i);
  if (match && match[1]) {
    return parseCurrencyInput(match[1]);
  }
  return 0;
}

export function LeadModal({ 
  lead, 
  onClose, 
  onSave, 
  onAutoSaveLead,
  onDelete, 
  currentUser, 
  users, 
  templates,
  tasks = [],
  onSaveTask,
  onToggleTask,
  onDeleteTask,
  onSaveTemplate,
  scheduledMessages = [],
  onSaveScheduledMessage,
  onDeleteScheduledMessage
}: LeadModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [noteSavedToast, setNoteSavedToast] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeRightTab, setActiveRightTab] = useState<'tasks' | 'messages' | 'notes' | 'changelog' | 'ai'>('notes');
  const [changeLogFilter, setChangeLogFilter] = useState<'all' | 'status_transition' | 'owner_change' | 'field_edit' | 'note_added'>('all');

  const [formData, setFormData] = useState<Partial<Lead>>({
    estado: 'no_contactado',
    valorEstimado: 0,
    notas: [],
    historial: [],
    priority: 'medium'
  });
  const [valorInputStr, setValorInputStr] = useState<string>('');
  const [noteProformaStr, setNoteProformaStr] = useState<string>('');

  // Optional initial follow-up task for new leads
  const [scheduleInitialTask, setScheduleInitialTask] = useState(true);
  const [initialTaskTitle, setInitialTaskTitle] = useState('Llamar para primer contacto y calificación');
  const [initialTaskDueDate, setInitialTaskDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  });
  const [initialTaskDueTime, setInitialTaskDueTime] = useState('10:00');
  const [initialTaskPriority, setInitialTaskPriority] = useState<Priority>('medium');

  // Inline new task inside modal (for existing lead)
  const [inlineTaskTitle, setInlineTaskTitle] = useState('');
  const [inlineTaskDueDate, setInlineTaskDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [inlineTaskDueTime, setInlineTaskDueTime] = useState('11:00');
  const [inlineTaskPriority, setInlineTaskPriority] = useState<Priority>('medium');
  const [inlineTaskAssignedTo, setInlineTaskAssignedTo] = useState<string>(currentUser.id);
  const [isAddingInlineTask, setIsAddingInlineTask] = useState(false);

  // Notes & Voice Dictation (+ automatic pending task creation from notes)
  const [newNote, setNewNote] = useState('');
  const [createTaskFromNote, setCreateTaskFromNote] = useState(true);
  const [noteTaskDueDate, setNoteTaskDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [isRecording, setIsRecording] = useState(false);
  const [listeningField, setListeningField] = useState<string | null>(null);
  const [dictationStatusMsg, setDictationStatusMsg] = useState<string | null>(null);
  const [dictationErrorState, setDictationErrorState] = useState<string | null>(null);

  // Message drafting, open-to-edit & scheduling with occurrence
  const [messageDraft, setMessageDraft] = useState<{
    type: 'email' | 'sms';
    name: string;
    subject: string;
    content: string;
    to: string;
    sendMode: 'now' | 'schedule';
    scheduledDate: string;
    scheduledTime: string;
    recurrence: 'once' | 'daily' | 'weekly' | 'monthly';
  } | null>(null);

  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [showSaveAsTemplate, setShowSaveAsTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');

  // Gemini AI States
  const [isGeneratingAiMessage, setIsGeneratingAiMessage] = useState(false);
  const [isAnalyzingLead, setIsAnalyzingLead] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<any | null>(null);
  const [showAiDraftModal, setShowAiDraftModal] = useState(false);
  const [aiObjective, setAiObjective] = useState('seguimiento_cotizacion');
  const [aiTone, setAiTone] = useState('persuasivo');
  const [aiCustomInstructions, setAiCustomInstructions] = useState('');

  const recognitionRef = useRef<any>(null);
  const mediaRecorderSessionRef = useRef<LocalMediaRecorderSession | null>(null);
  const receivedSpeechResultRef = useRef<boolean>(false);
  const startingNoteRef = useRef<string>('');
  const listeningFieldRef = useRef<string | null>(null);
  const keepDictatingRef = useRef<boolean>(false);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Filter tasks belonging to this lead
  const leadTasks = useMemo(() => {
    if (!lead?.id) return [];
    return tasks.filter(t => String(t.leadId) === String(lead.id));
  }, [tasks, lead]);

  const pendingLeadTasksCount = leadTasks.filter(t => !t.completed).length;

  useEffect(() => {
    return () => {
      keepDictatingRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      if (mediaRecorderSessionRef.current) {
        mediaRecorderSessionRef.current.cancel();
        mediaRecorderSessionRef.current = null;
      }
    };
  }, []);

  const applyDictatedTextToField = (targetField: string, textValue: string) => {
    if (targetField === 'newNote') {
      setNewNote(textValue);
      const detectedAmount = extractAmountFromText(textValue);
      if (detectedAmount > 0 && !noteProformaStr) {
        setNoteProformaStr(String(detectedAmount));
      }
    } else if (targetField === 'inlineTaskTitle') {
      setInlineTaskTitle(textValue);
    } else if (targetField === 'initialTaskTitle') {
      setInitialTaskTitle(textValue);
    } else if (targetField === 'messageContent') {
      setMessageDraft(prev => prev ? { ...prev, content: textValue } : prev);
    } else {
      setFormData(prev => ({ ...prev, [targetField]: textValue }));
    }
  };

  const stopDictation = async () => {
    const activeField = listeningFieldRef.current;
    keepDictatingRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    const activeRecorder = mediaRecorderSessionRef.current;
    mediaRecorderSessionRef.current = null;

    if (activeRecorder && activeField) {
      if (!receivedSpeechResultRef.current) {
        setDictationStatusMsg('⏳ Transcribiendo audio del micrófono...');
        const fallbackText = await activeRecorder.stopAndTranscribe();
        if (fallbackText) {
          const combined = (
            startingNoteRef.current +
            (startingNoteRef.current && !startingNoteRef.current.endsWith(' ') ? ' ' : '') +
            fallbackText.trim()
          ).trimStart();
          startingNoteRef.current = combined;
          applyDictatedTextToField(activeField, combined);
        }
      } else {
        activeRecorder.cancel();
      }
    }

    setIsRecording(false);
    setListeningField(null);
    listeningFieldRef.current = null;
    setDictationStatusMsg(null);
    setDictationErrorState(null);
  };

  const startLiveSpeechRecognition = async (field: string) => {
    // Pause global VoiceCommandWidget so the browser allows LeadModal exclusive microphone access
    window.dispatchEvent(new CustomEvent('nexus-voice-ui-control', { detail: { action: 'stop_listen' } }));

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    if (mediaRecorderSessionRef.current) {
      mediaRecorderSessionRef.current.cancel();
      mediaRecorderSessionRef.current = null;
    }

    listeningFieldRef.current = field;
    setListeningField(field);
    setDictationErrorState(null);
    receivedSpeechResultRef.current = false;

    if (field === 'newNote') {
      startingNoteRef.current = newNote;
      setTimeout(() => {
        const el = document.getElementById('lead-textarea-new-note') as HTMLTextAreaElement | null;
        el?.focus();
      }, 30);
    } else if (field === 'inlineTaskTitle') {
      startingNoteRef.current = inlineTaskTitle;
    } else if (field === 'initialTaskTitle') {
      startingNoteRef.current = initialTaskTitle;
    } else if (field === 'messageContent') {
      startingNoteRef.current = messageDraft?.content || '';
    } else {
      startingNoteRef.current = (formData as any)[field] || '';
      setTimeout(() => {
        const el = document.getElementById('lead-textarea-detalles') as HTMLTextAreaElement | null;
        el?.focus();
      }, 30);
    }

    setDictationStatusMsg('🔐 Verificando autorización del micrófono...');
    const authResult = await ensureMicrophoneAuthorized();
    if (!authResult.authorized) {
      setIsRecording(false);
      setDictationErrorState('permission');
      setDictationStatusMsg(
        authResult.error ||
          'El navegador o pestaña tiene bloqueado el micrófono. Haz clic en "Activar Micrófono" o usa las frases rápidas abajo:'
      );
      return;
    }

    // Start local MediaRecorder fallback in parallel so audio is always captured locally
    const recorderSession = await startLocalMediaRecorderFallback('dictation');
    mediaRecorderSessionRef.current = recorderSession;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      if (recorderSession) {
        setIsRecording(true);
        setDictationErrorState(null);
        setDictationStatusMsg('🎙️ Grabando audio del micrófono: habla ahora y pulsa "Listo" o "Detener" para transcribir...');
      } else {
        setIsRecording(false);
        setDictationErrorState('unsupported');
        setDictationStatusMsg('Dictado asistido activo. Selecciona una frase rápida o escribe tu nota abajo.');
      }
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'es-CO';

      recognition.onstart = () => {
        setIsRecording(true);
        setDictationErrorState(null);
        setDictationStatusMsg('🎙️ Micrófono autorizado y activo: habla ahora y tu voz se transcribirá en tiempo real...');
      };

      recognition.onresult = (event: any) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }

        if (finalTranscript || interimTranscript) {
          receivedSpeechResultRef.current = true;
        }

        if (finalTranscript) {
          startingNoteRef.current +=
            (startingNoteRef.current && !startingNoteRef.current.endsWith(' ') ? ' ' : '') + finalTranscript.trim();
        }

        const currentText = (startingNoteRef.current + (interimTranscript ? ' ' + interimTranscript : '')).trimStart();
        if (listeningFieldRef.current) {
          applyDictatedTextToField(listeningFieldRef.current, currentText);
        }
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition event:', event.error);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed' || event.error === 'audio-capture') {
          if (mediaRecorderSessionRef.current) {
            setIsRecording(true);
            setDictationStatusMsg('🎙️ Grabando con micrófono local: habla y pulsa "Listo" para transcribir...');
            return;
          }
          keepDictatingRef.current = false;
          setIsRecording(false);
          setDictationErrorState('permission');
          setDictationStatusMsg(
            'El navegador o pestaña tiene bloqueado el micrófono. Puedes permitir el micrófono o insertar frases de dictado rápido con 1 clic abajo:'
          );
        } else if (event.error === 'no-speech') {
          setDictationStatusMsg('🎙️ Sigo escuchando... Habla cerca del micrófono o usa las frases rápidas abajo.');
        }
      };

      recognition.onend = () => {
        if (keepDictatingRef.current && listeningFieldRef.current === field) {
          try {
            recognition.start();
          } catch {
            if (!mediaRecorderSessionRef.current) {
              setIsRecording(false);
            }
          }
        } else if (!mediaRecorderSessionRef.current) {
          setIsRecording(false);
        }
      };

      recognitionRef.current = recognition;
      keepDictatingRef.current = true;
      recognition.start();
      setIsRecording(true);
      setDictationStatusMsg('🎙️ Micrófono autorizado y activo: habla ahora y tu voz se transcribirá automáticamente...');
    } catch (e) {
      console.error('Could not start speech recognition:', e);
      if (mediaRecorderSessionRef.current) {
        setIsRecording(true);
        setDictationStatusMsg('🎙️ Grabando con micrófono local: habla y pulsa "Listo" para transcribir...');
      } else {
        setIsRecording(false);
        setDictationErrorState('permission');
        setDictationStatusMsg(
          'Modo Dictado Rápido activado. Haz clic en cualquier frase comercial abajo o escribe directamente:'
        );
      }
    }
  };

  const requestMicPermissionAndRetry = async (field: string) => {
    const authResult = await ensureMicrophoneAuthorized();
    if (authResult.authorized) {
      await startLiveSpeechRecognition(field);
    } else {
      setDictationErrorState('permission');
      setDictationStatusMsg(
        authResult.error ||
          'El permiso de micrófono sigue bloqueado en tu navegador (icono 🔒 en la barra de dirección). Usa las frases de dictado rápido abajo:'
      );
    }
  };

  const toggleRecording = (field: string) => {
    if (listeningField === field) {
      void stopDictation();
    } else {
      void startLiveSpeechRecognition(field);
    }
  };

  // Only initialize formData when switching to a different lead ID so background snapshot updates never wipe out user edits
  useEffect(() => {
    setConfirmDelete(false);
    setIsDeleting(false);
    const defaultTaskOwner = lead
      ? (getEffectiveLeadOwnerId(lead, users) || currentUser.id)
      : currentUser.id;
    setInlineTaskAssignedTo(defaultTaskOwner);
    setNoteProformaStr('');
    if (lead) {
      const isLi = isLinkedInLead(lead);
      setFormData({
        ...lead,
        esClienteLinkedin: isLi,
        categoriaOrigen: isLi ? 'Cliente LinkedIn' : (lead.categoriaOrigen || 'Contacto Directo / Visita')
      });
      setValorInputStr(lead.valorEstimado ? String(lead.valorEstimado) : '');
    } else {
      setFormData({
        nombre: '',
        apellido: '',
        empresa: '',
        pais: 'Colombia',
        ciudad: '',
        categoriaOrigen: 'Contacto Directo / Visita',
        esClienteLinkedin: false,
        email: '',
        telefono: '',
        detalles: '',
        estado: 'no_contactado',
        valorEstimado: 0,
        notas: [],
        historial: [],
        priority: 'medium',
        assignedTo: currentUser.id,
        createdBy: currentUser.id,
        createdByName: currentUser.name
      });
      setValorInputStr('');
    }
  }, [lead?.id]);

  // Global Voice Command Widget Listener for LeadModal
  useEffect(() => {
    const handleVoiceModalEvent = (evt: Event) => {
      const customEvt = evt as CustomEvent<{
        action: string;
        field?: string;
        value?: string;
        tab?: 'tasks' | 'messages' | 'notes' | 'changelog' | 'ai';
      }>;
      const detail = customEvt.detail;
      if (!detail) return;

      if (detail.action === 'set_tab' && detail.tab) {
        setActiveRightTab(detail.tab);
      } else if (detail.action === 'set_field' && detail.field !== undefined) {
        const val = detail.value || '';
        if (detail.field === 'newNote') {
          setActiveRightTab('notes');
          setNewNote(prev => (prev ? `${prev} ${val}`.trim() : val));
          setTimeout(() => {
            const el = document.getElementById('lead-textarea-new-note') as HTMLTextAreaElement | null;
            el?.focus();
          }, 50);
        } else if (detail.field === 'clearNote') {
          setNewNote('');
        } else if (detail.field === 'valorEstimado') {
          const parsed = parseCurrencyInput(val);
          setValorInputStr(String(parsed || val));
          setFormData(prev => ({
            ...prev,
            valorEstimado: parsed,
            estado:
              parsed > 0 && (prev.estado === 'no_contactado' || prev.estado === 'contactado')
                ? 'cotizacion'
                : prev.estado
          }));
        } else if (detail.field === 'noteProformaStr') {
          setActiveRightTab('notes');
          setNoteProformaStr(val);
        } else if (detail.field === 'esClienteLinkedin') {
          const isLi = val === 'true';
          setFormData(prev => ({
            ...prev,
            esClienteLinkedin: isLi,
            categoriaOrigen: isLi ? 'Cliente LinkedIn' : 'Contacto Directo / Visita'
          }));
        } else {
          setFormData(prev => ({ ...prev, [detail.field!]: val }));
        }
      } else if (detail.action === 'save_note') {
        const btn = document.getElementById('btn-save-note-inline') as HTMLButtonElement | null;
        btn?.click();
      } else if (detail.action === 'save_note_and_close') {
        const btn = document.getElementById('btn-save-note-and-close') as HTMLButtonElement | null;
        btn?.click();
      } else if (detail.action === 'save_lead') {
        const btn = document.getElementById('btn-guardar-lead') as HTMLButtonElement | null;
        btn?.click();
      } else if (detail.action === 'close_modal') {
        onClose();
      } else if (detail.action === 'start_dictation' && detail.field) {
        toggleRecording(detail.field);
      }
    };

    window.addEventListener('nexus-voice-modal-action', handleVoiceModalEvent);
    return () => window.removeEventListener('nexus-voice-modal-action', handleVoiceModalEvent);
  }, [onClose]);

  const handleConfirmDelete = async () => {
    if (!lead?.id) return;
    setIsDeleting(true);
    setError(null);
    try {
      await onDelete(lead.id);
    } catch (err) {
      console.error("Error al eliminar lead:", err);
      setError("No se pudo eliminar el lead. Por favor intenta de nuevo.");
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleSave = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    
    const resolvedNombre = (formData.nombre || '').trim() || (formData.empresa || '').trim() || (formData.apellido || '').trim();
    if (!resolvedNombre) {
      setError("Por favor ingresa al menos el nombre del cliente o el nombre de la empresa.");
      return;
    }

    setIsSaving(true);
    try {
      const isNew = !lead;
      const targetLeadId = lead?.id ? String(lead.id) : 'lead-' + Date.now();
      const isLi = Boolean(formData.esClienteLinkedin) || (formData.categoriaOrigen || '').toLowerCase().includes('linkedin');
      const finalCategory = isLi ? 'Cliente LinkedIn' : (formData.categoriaOrigen || 'Contacto Directo / Visita');

      // If user typed a note in newNote and clicked "Actualizar Lead" directly without clicking "Agregar", include it automatically
      let finalNotas = [...(formData.notas || [])];
      const pendingNoteText = newNote.trim();
      if (pendingNoteText) {
        const autoNote: Note = {
          id: Date.now().toString(),
          type: 'text',
          content: pendingNoteText,
          timestamp: new Date().toISOString()
        };
        finalNotas = [autoNote, ...finalNotas];
        setNewNote('');
      }

      const parsedMainValor = valorInputStr.trim() ? parseCurrencyInput(valorInputStr) : (Number(formData.valorEstimado) || 0);
      const parsedNoteProforma = noteProformaStr.trim() ? parseCurrencyInput(noteProformaStr) : 0;
      const extractedFromNote = pendingNoteText ? extractAmountFromText(pendingNoteText) : 0;
      const extractedFromDetalles = formData.detalles ? extractAmountFromText(formData.detalles) : 0;
      const finalValor = parsedNoteProforma || parsedMainValor || extractedFromNote || extractedFromDetalles || 0;

      // Only auto-promote to 'cotizacion' if a brand-new proforma note was just entered AND the user did not manually change the status dropdown
      const mentionsProforma = /proforma|cotizaci[oó]n|se cotiza|se oferta contenedor/i.test(pendingNoteText);
      let finalEstado: LeadStatus = formData.estado || 'no_contactado';
      const statusManuallyChanged = lead && formData.estado && formData.estado !== lead.estado;
      if (
        !statusManuallyChanged &&
        (finalEstado === 'no_contactado' || finalEstado === 'contactado') &&
        (parsedNoteProforma > 0 || (pendingNoteText && mentionsProforma))
      ) {
        finalEstado = 'cotizacion';
      }

      const rawPais = (formData.pais || '').trim();
      const normalizedPais = (!rawPais || rawPais.toLowerCase() === 'sin país' || rawPais.toLowerCase() === 'sin pais')
        ? (lead?.pais || 'Colombia')
        : rawPais;

      const savedLead: Lead = {
        id: targetLeadId,
        nombre: resolvedNombre,
        apellido: (formData.apellido || '').trim(),
        empresa: (formData.empresa || resolvedNombre || 'Particular').trim(),
        pais: normalizedPais,
        ciudad: (formData.ciudad || '').trim(),
        categoriaOrigen: finalCategory,
        esClienteLinkedin: isLi,
        email: (formData.email || '').trim(),
        telefono: (formData.telefono || '').trim(),
        detalles: (formData.detalles || '').trim(),
        estado: finalEstado,
        valorEstimado: finalValor,
        notas: finalNotas,
        historial: Array.isArray(formData.historial) ? formData.historial : [],
        priority: formData.priority || 'medium',
        assignedTo: formData.assignedTo || lead?.assignedTo || currentUser.id,
        createdBy: lead?.createdBy || formData.createdBy || currentUser.id,
        createdByName: lead?.createdByName || formData.createdByName || currentUser.name,
        nextFollowUp: formData.nextFollowUp || undefined,
        lastContacted: formData.lastContacted || new Date().toISOString(),
        fotoUrl: formData.fotoUrl || undefined
      };

      // Add history event for creation if new
      if (isNew && (!savedLead.historial || savedLead.historial.length === 0)) {
        savedLead.historial = [
          {
            id: Date.now().toString(),
            eventType: 'creation',
            field: 'Registro Inicial',
            previousValue: 'Nuevo',
            newValue: `${savedLead.nombre} ${savedLead.apellido || ''}`.trim(),
            action: `Lead registrado en el sistema (${finalCategory} - ${savedLead.pais || 'Colombia'})`,
            timestamp: new Date().toISOString(),
            user: currentUser.name
          }
        ];
      }

      let initialTaskObj: Partial<Task> | undefined = undefined;
      if (isNew && scheduleInitialTask && initialTaskTitle.trim()) {
        initialTaskObj = {
          title: initialTaskTitle.trim(),
          dueDate: initialTaskDueDate,
          dueTime: initialTaskDueTime,
          priority: initialTaskPriority,
          assignedTo: savedLead.assignedTo || currentUser.id
        };
      }

      // 1. Save the Lead FIRST so client persistence is immediate and never blocked by secondary task writes
      await onSave(savedLead, initialTaskObj);

      // 2. Non-blocking secondary follow-up task persistence (strictly assigned to the lead's assigned advisor)
      try {
        const leadOwnerId = getEffectiveLeadOwnerId(savedLead, users) || currentUser.id;
        const assignedUser = findUserByCanonicalId(leadOwnerId, users);
        if (!isNew && onSaveTask && isAddingInlineTask && inlineTaskTitle.trim()) {
          await onSaveTask({
            id: 'task-' + Date.now(),
            leadId: savedLead.id,
            leadNombre: `${savedLead.nombre} ${savedLead.apellido || ''}`.trim(),
            leadEmpresa: savedLead.empresa || undefined,
            title: inlineTaskTitle.trim(),
            dueDate: inlineTaskDueDate || todayStr,
            dueTime: inlineTaskDueTime || undefined,
            priority: inlineTaskPriority,
            completed: false,
            assignedTo: leadOwnerId,
            assignedToName: assignedUser?.name || currentUser.name,
            createdAt: new Date().toISOString()
          });
          setInlineTaskTitle('');
          setIsAddingInlineTask(false);
        } else if (!isNew && onSaveTask && pendingNoteText && createTaskFromNote) {
          await onSaveTask({
            id: 'task-note-' + Date.now(),
            leadId: savedLead.id,
            leadNombre: `${savedLead.nombre} ${savedLead.apellido || ''}`.trim(),
            leadEmpresa: savedLead.empresa || undefined,
            title: `Seguimiento: ${pendingNoteText.slice(0, 120)}`,
            description: pendingNoteText,
            dueDate: noteTaskDueDate || todayStr,
            dueTime: '10:00',
            priority: savedLead.priority || 'medium',
            completed: false,
            assignedTo: leadOwnerId,
            assignedToName: assignedUser?.name || currentUser.name,
            createdAt: new Date().toISOString()
          });
        } else if (!isNew && onSaveTask && pendingLeadTasksCount === 0 && savedLead.estado !== 'cerrado' && savedLead.estado !== 'perdido') {
          const fallbackTitle = finalNotas.length > 0
            ? `Seguimiento: ${finalNotas[0].content.slice(0, 110)}`
            : savedLead.detalles
            ? `Seguimiento: ${savedLead.detalles.slice(0, 110)}`
            : `Seguimiento comercial: ${savedLead.nombre} ${savedLead.apellido || ''}`.trim();
          await onSaveTask({
            id: 'task-auto-' + Date.now(),
            leadId: savedLead.id,
            leadNombre: `${savedLead.nombre} ${savedLead.apellido || ''}`.trim(),
            leadEmpresa: savedLead.empresa || undefined,
            title: fallbackTitle,
            dueDate: savedLead.nextFollowUp ? savedLead.nextFollowUp.split('T')[0] : todayStr,
            dueTime: '10:00',
            priority: savedLead.priority || 'medium',
            completed: false,
            assignedTo: leadOwnerId,
            assignedToName: assignedUser?.name || currentUser.name,
            createdAt: new Date().toISOString()
          });
        }
      } catch (taskErr) {
        console.warn("Secondary task creation warning:", taskErr);
      }

      setSuccessMsg("¡Guardado correctamente!");
    } catch (err: any) {
      console.error("Error saving lead:", err);
      setError(err?.message || "Error al guardar el lead en la base de datos.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateInlineTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead?.id || !onSaveTask) return;
    if (!inlineTaskTitle.trim()) return;

    try {
      const chosenOwnerId =
        currentUser.role === 'admin' && inlineTaskAssignedTo
          ? (resolveCanonicalUserId(inlineTaskAssignedTo, users) || currentUser.id)
          : (resolveCanonicalUserId(formData.assignedTo || lead.assignedTo || lead.createdBy, users) || currentUser.id);
      const assignedUser = findUserByCanonicalId(chosenOwnerId, users);

      // If an Admin reassigned the responsible advisor while creating the inline task, keep the lead's assignedTo synchronized
      const currentLeadOwnerId = getEffectiveLeadOwnerId(lead, users);
      if (currentUser.role === 'admin' && chosenOwnerId && !areSameUserIds(chosenOwnerId, currentLeadOwnerId, users)) {
        const updatedLeadWithOwner: Lead = {
          ...lead,
          ...(formData as Partial<Lead>),
          id: String(lead.id),
          assignedTo: chosenOwnerId
        };
        setFormData(prev => ({ ...prev, assignedTo: chosenOwnerId }));
        if (onAutoSaveLead) {
          await onAutoSaveLead(updatedLeadWithOwner);
        }
      }

      const newTask: Task = {
        id: 'task-' + Date.now(),
        leadId: lead.id,
        leadNombre: `${lead.nombre} ${lead.apellido || ''}`.trim(),
        leadEmpresa: lead.empresa || undefined,
        title: inlineTaskTitle.trim(),
        dueDate: inlineTaskDueDate,
        dueTime: inlineTaskDueTime || undefined,
        priority: inlineTaskPriority,
        completed: false,
        assignedTo: chosenOwnerId,
        assignedToName: assignedUser?.name || currentUser.name,
        createdAt: new Date().toISOString()
      };

      await onSaveTask(newTask);
      setInlineTaskTitle('');
      setIsAddingInlineTask(false);
      setSuccessMsg(`Tarea asignada a ${assignedUser?.name || currentUser.name}`);
    } catch (err: any) {
      console.error("Error creating inline task:", err);
    }
  };

  const handleSendMessageOrSchedule = async () => {
    if (!messageDraft || !messageDraft.content.trim()) {
      setError("Ingresa el contenido del mensaje.");
      return;
    }

    if (!messageDraft.to || !messageDraft.to.trim()) {
      setError(`Ingresa el ${messageDraft.type === 'email' ? 'correo electrónico' : 'número de teléfono'} del destinatario.`);
      return;
    }

    setIsSendingMessage(true);
    setError(null);
    setSuccessMsg(null);

    try {
      if (messageDraft.sendMode === 'now') {
        // Enviar Inmediatamente via Twilio / SendGrid
        const endpoint = messageDraft.type === 'email' ? '/api/send-email' : '/api/send-sms';
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: messageDraft.to.trim(),
            subject: messageDraft.subject,
            body: messageDraft.content
          })
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Error al enviar el mensaje');
        }

        const noteContent = `[${messageDraft.type === 'email' ? 'Email (SendGrid)' : 'SMS (Twilio)'} Enviado]: ${messageDraft.subject ? `(${messageDraft.subject}) ` : ''}\n\n${messageDraft.content}`;
        const newNoteObj: Note = {
          id: 'note-' + Date.now(),
          type: 'text',
          content: noteContent,
          timestamp: new Date().toISOString()
        };

        const newHistory: HistoryEvent = {
          id: 'hist-' + Date.now(),
          action: `${messageDraft.type === 'email' ? 'Email' : 'SMS'} enviado a ${messageDraft.to}`,
          timestamp: new Date().toISOString(),
          user: currentUser.name
        };

        setFormData(prev => ({
          ...prev,
          notas: [newNoteObj, ...(prev.notas || [])],
          historial: [newHistory, ...(prev.historial || [])],
          lastContacted: new Date().toISOString()
        }));

        setSuccessMsg(`¡Mensaje ${messageDraft.type.toUpperCase()} enviado exitosamente a ${messageDraft.to}!`);
        setMessageDraft(null);
      } else {
        // Programar Envío con Ocurrencia / Horario
        const recurrenceLabels = {
          once: 'Una sola vez',
          daily: 'Diariamente',
          weekly: 'Semanalmente',
          monthly: 'Mensualmente'
        };

        const scheduledOwnerId =
          resolveCanonicalUserId(formData.assignedTo || lead?.assignedTo, users) ||
          currentUser.id;
        const scheduledOwnerUser = findUserByCanonicalId(scheduledOwnerId, users);

        const scheduledMsgObj: ScheduledMessage = {
          id: 'sch-' + Date.now(),
          leadId: lead?.id || 'lead-' + Date.now(),
          leadNombre: `${formData.nombre || 'Cliente'} ${formData.apellido || ''}`.trim(),
          leadEmpresa: formData.empresa || undefined,
          type: messageDraft.type,
          to: messageDraft.to.trim(),
          subject: messageDraft.subject,
          content: messageDraft.content,
          scheduledDate: messageDraft.scheduledDate,
          scheduledTime: messageDraft.scheduledTime,
          recurrence: messageDraft.recurrence,
          status: 'pending',
          assignedTo: scheduledOwnerId,
          createdAt: new Date().toISOString()
        };

        if (onSaveScheduledMessage) {
          await onSaveScheduledMessage(scheduledMsgObj);
        }

        // Also create a follow-up Task so it appears in the assigned seller's agenda
        if (onSaveTask && lead?.id) {
          const taskObj: Task = {
            id: 'task-sch-' + Date.now(),
            leadId: lead.id,
            leadNombre: `${formData.nombre || 'Cliente'} ${formData.apellido || ''}`.trim(),
            leadEmpresa: formData.empresa || undefined,
            title: `[Envío Programado ${messageDraft.type.toUpperCase()}] ${messageDraft.subject || messageDraft.name} (${recurrenceLabels[messageDraft.recurrence]})`,
            description: `Mensaje a ${messageDraft.to}:\n"${messageDraft.content.slice(0, 100)}..."`,
            dueDate: messageDraft.scheduledDate,
            dueTime: messageDraft.scheduledTime,
            priority: 'medium',
            completed: false,
            assignedTo: scheduledOwnerId,
            assignedToName: scheduledOwnerUser?.name || currentUser.name,
            createdAt: new Date().toISOString()
          };
          await onSaveTask(taskObj);
        }

        const scheduledNote: Note = {
          id: 'note-sch-' + Date.now(),
          type: 'text',
          content: `[Envío Programado] ${messageDraft.type.toUpperCase()} agendado para el ${messageDraft.scheduledDate} a las ${messageDraft.scheduledTime} (${recurrenceLabels[messageDraft.recurrence]}).\nDestino: ${messageDraft.to}`,
          timestamp: new Date().toISOString()
        };

        const scheduledHist: HistoryEvent = {
          id: 'hist-sch-' + Date.now(),
          action: `${messageDraft.type.toUpperCase()} programado para ${messageDraft.scheduledDate} ${messageDraft.scheduledTime} (${recurrenceLabels[messageDraft.recurrence]})`,
          timestamp: new Date().toISOString(),
          user: currentUser.name
        };

        setFormData(prev => ({
          ...prev,
          notas: [scheduledNote, ...(prev.notas || [])],
          historial: [scheduledHist, ...(prev.historial || [])],
          nextFollowUp: messageDraft.scheduledDate
        }));

        setSuccessMsg(`Envío programado para el ${messageDraft.scheduledDate} a las ${messageDraft.scheduledTime} (${recurrenceLabels[messageDraft.recurrence]}).`);
        setMessageDraft(null);
      }
    } catch (err: any) {
      console.error("Message send/schedule error:", err);
      setError(err.message || 'Error al procesar el mensaje.');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleSaveAsTemplate = async () => {
    if (!messageDraft || !newTemplateName.trim()) return;
    try {
      const newTmpl: MessageTemplate = {
        id: 'tmpl-' + Date.now(),
        userId: currentUser.id,
        name: newTemplateName.trim(),
        type: messageDraft.type,
        subject: messageDraft.subject,
        content: messageDraft.content,
        scheduledTime: messageDraft.scheduledTime,
        occurrence: messageDraft.recurrence
      };
      if (onSaveTemplate) {
        await onSaveTemplate(newTmpl);
      }
      setShowSaveAsTemplate(false);
      setNewTemplateName('');
      setSuccessMsg(`Plantilla "${newTmpl.name}" guardada con éxito.`);
    } catch (e: any) {
      setError("Error al guardar plantilla.");
    }
  };

  const handleGenerateAiMessage = async () => {
    setIsGeneratingAiMessage(true);
    setError(null);
    try {
      const channel = messageDraft?.type || (formData.telefono ? 'sms' : 'email');
      const res = await fetch('/api/gemini/generate-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead: formData,
          channel,
          tone: aiTone,
          objective: aiObjective,
          customInstructions: aiCustomInstructions
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo generar el mensaje con Gemini.');
      }
      
      const generated = data.result;
      setMessageDraft(prev => ({
        type: channel,
        name: `Mensaje IA (${aiTone})`,
        to: (channel === 'email' ? formData.email : formData.telefono) || '',
        subject: generated.subject || prev?.subject || `Propuesta Comercial - ${formData.nombre || ''}`,
        content: generated.body || prev?.content || '',
        sendMode: prev?.sendMode || 'now',
        scheduledDate: prev?.scheduledDate || new Date(Date.now() + 86400000).toISOString().split('T')[0],
        scheduledTime: prev?.scheduledTime || '10:00',
        recurrence: prev?.recurrence || 'once'
      }));
      setShowAiDraftModal(false);
      setSuccessMsg("✨ Mensaje redactado por Gemini AI con éxito.");
    } catch (err: any) {
      setError(err.message || 'Error al conectar con Gemini.');
    } finally {
      setIsGeneratingAiMessage(false);
    }
  };

  const handleAnalyzeLeadWithAi = async () => {
    setIsAnalyzingLead(true);
    setError(null);
    try {
      const res = await fetch('/api/gemini/analyze-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lead: formData })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo realizar el análisis con Gemini.');
      }
      setAiAnalysis(data.analysis);
      setSuccessMsg("🧠 Diagnóstico de oportunidad generado con Gemini AI.");
    } catch (err: any) {
      setError(err.message || 'Error al analizar lead con Gemini.');
    } finally {
      setIsAnalyzingLead(false);
    }
  };

  const handleAddAiSuggestedTask = async (taskSuggestion: { title: string; priority?: Priority }) => {
    if (!onSaveTask || !lead?.id) return;
    try {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const taskOwnerId =
        resolveCanonicalUserId(formData.assignedTo || lead.assignedTo, users) ||
        currentUser.id;
      const assignedUser = findUserByCanonicalId(taskOwnerId, users);
      const newTask: Task = {
        id: 'task-ai-' + Date.now(),
        leadId: lead.id,
        leadNombre: `${formData.nombre || 'Cliente'} ${formData.apellido || ''}`.trim(),
        leadEmpresa: formData.empresa || undefined,
        title: taskSuggestion.title,
        dueDate: tomorrow.toISOString().split('T')[0],
        dueTime: '10:00',
        priority: taskSuggestion.priority || 'medium',
        completed: false,
        assignedTo: taskOwnerId,
        assignedToName: assignedUser?.name || currentUser.name,
        createdAt: new Date().toISOString()
      };
      await onSaveTask(newTask);
      setSuccessMsg(`Tarea agregada: "${taskSuggestion.title}"`);
    } catch (e: any) {
      setError("Error al agregar la tarea sugerida.");
    }
  };

  const handleAddNote = async (type: 'text' | 'voice', closeAfterSave: boolean = false) => {
    const noteText = newNote.trim();
    const proformaAmount = noteProformaStr.trim() ? parseCurrencyInput(noteProformaStr) : extractAmountFromText(noteText);
    if (!noteText && !proformaAmount) {
      if (closeAfterSave) {
        await handleSave();
        return;
      }
      setError(null);
      setIsSavingNote(true);
      try {
        await handleSave();
        setNoteSavedToast('¡Datos del cliente guardados! Escribe o dicta arriba si deseas agregar una nota adicional.');
      } finally {
        setIsSavingNote(false);
      }
      return;
    }

    setError(null);
    setNoteSavedToast(null);
    setIsSavingNote(true);

    try {
      const finalNoteContent = noteText || `Proforma / Cotización registrada por US$ ${proformaAmount.toLocaleString('es-CO')}`;

      const note: Note = {
        id: Date.now().toString(),
        type,
        content: finalNoteContent,
        timestamp: new Date().toISOString(),
      };

      const mentionsProforma = proformaAmount > 0 || /proforma|cotizaci[oó]n|se cotiza|se oferta/i.test(finalNoteContent);
      const currentValor = valorInputStr.trim() ? parseCurrencyInput(valorInputStr) : (Number(formData.valorEstimado) || 0);
      const updatedValor = proformaAmount > 0 ? proformaAmount : currentValor;
      const currentEstado = formData.estado || 'no_contactado';
      const updatedEstado: LeadStatus =
        (currentEstado === 'no_contactado' || currentEstado === 'contactado') && mentionsProforma
          ? 'cotizacion'
          : currentEstado;

      const histEvent: HistoryEvent = {
        id: 'hist-note-' + Date.now(),
        eventType: 'note_added',
        field: 'Nota Comercial',
        action: mentionsProforma && updatedEstado === 'cotizacion'
          ? `Proforma / Nota registrada (${updatedValor > 0 ? `US$ ${updatedValor.toLocaleString('es-CO')} • ` : ''}En Cotización): "${finalNoteContent.slice(0, 70)}${finalNoteContent.length > 70 ? '...' : ''}"`
          : `Nota de seguimiento registrada: "${finalNoteContent.slice(0, 70)}${finalNoteContent.length > 70 ? '...' : ''}"`,
        timestamp: new Date().toISOString(),
        user: currentUser.name
      };

      const nextNotas = [note, ...(formData.notas || [])];
      const nextHistorial = [histEvent, ...(formData.historial || [])];
      const nowIso = new Date().toISOString();

      if (proformaAmount > 0) {
        setValorInputStr(String(proformaAmount));
      }

      setFormData(prev => ({
        ...prev,
        estado: updatedEstado,
        valorEstimado: updatedValor,
        notas: nextNotas,
        historial: nextHistorial,
        lastContacted: nowIso
      }));

      const targetId = lead?.id ? String(lead.id) : 'lead-' + Date.now();
      const resolvedNombre = (formData.nombre || lead?.nombre || formData.empresa || lead?.empresa || 'Cliente').trim();
      const isLi = Boolean(formData.esClienteLinkedin) || (formData.categoriaOrigen || '').toLowerCase().includes('linkedin');
      const finalCategory = isLi ? 'Cliente LinkedIn' : (formData.categoriaOrigen || 'Contacto Directo / Visita');
      const rawPais = (formData.pais || '').trim();
      const normalizedPais = (!rawPais || rawPais.toLowerCase() === 'sin país' || rawPais.toLowerCase() === 'sin pais')
        ? (lead?.pais || 'Colombia')
        : rawPais;

      const updatedLeadDoc: Lead = {
        ...(lead || {}),
        ...formData,
        id: targetId,
        nombre: resolvedNombre,
        apellido: (formData.apellido ?? lead?.apellido ?? '').trim(),
        empresa: (formData.empresa || lead?.empresa || resolvedNombre || 'Particular').trim(),
        pais: normalizedPais,
        ciudad: (formData.ciudad ?? lead?.ciudad ?? '').trim(),
        categoriaOrigen: finalCategory,
        esClienteLinkedin: isLi,
        email: (formData.email || lead?.email || '').trim(),
        telefono: (formData.telefono || lead?.telefono || '').trim(),
        detalles: (formData.detalles || lead?.detalles || '').trim(),
        priority: formData.priority || lead?.priority || 'medium',
        estado: updatedEstado,
        valorEstimado: updatedValor,
        notas: nextNotas,
        historial: nextHistorial,
        lastContacted: nowIso,
        assignedTo: formData.assignedTo || lead?.assignedTo || currentUser.id,
        createdBy: lead?.createdBy || formData.createdBy || currentUser.id,
        createdByName: lead?.createdByName || formData.createdByName || currentUser.name
      };

      // Always persist to Firestore immediately
      if (closeAfterSave) {
        await onSave(updatedLeadDoc);
      } else if (onAutoSaveLead) {
        await onAutoSaveLead(updatedLeadDoc);
      } else {
        await onSave(updatedLeadDoc);
      }

      // If createTaskFromNote is enabled, save the follow-up Task strictly under the lead's assigned advisor
      if (onSaveTask && createTaskFromNote) {
        const taskOwnerId = getEffectiveLeadOwnerId(updatedLeadDoc, users) || currentUser.id;
        const assignedUser = findUserByCanonicalId(taskOwnerId, users);
        onSaveTask({
          id: 'task-note-' + Date.now(),
          leadId: targetId,
          leadNombre: `${resolvedNombre} ${updatedLeadDoc.apellido || ''}`.trim(),
          leadEmpresa: updatedLeadDoc.empresa || undefined,
          title: `Seguimiento: ${finalNoteContent.slice(0, 120)}`,
          description: finalNoteContent,
          dueDate: noteTaskDueDate || todayStr,
          dueTime: '10:00',
          priority: updatedLeadDoc.priority || 'medium',
          completed: false,
          assignedTo: taskOwnerId,
          assignedToName: assignedUser?.name || currentUser.name,
          createdAt: nowIso
        }).catch(err => console.warn("Could not auto-create task from note:", err));
      }

      const msg = mentionsProforma && updatedEstado === 'cotizacion'
        ? `¡Nota y Proforma guardadas en la nube! (${updatedValor > 0 ? `US$ ${updatedValor.toLocaleString('es-CO')}` : 'En Cotización'})`
        : "¡Nota guardada exitosamente en la memoria permanente del cliente!";
      setSuccessMsg(msg);
      setNoteSavedToast(msg);
      setNewNote('');
      setNoteProformaStr('');
      stopDictation();
    } catch (err: any) {
      console.error("Error saving note:", err);
      setError(err?.message || "No se pudo guardar la nota. Intenta nuevamente.");
    } finally {
      setIsSavingNote(false);
    }
  };

  return (
    <div id="lead-modal-backdrop" className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 overflow-y-auto">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
      
      <div id="lead-modal-container" className="relative bg-white w-full max-w-5xl max-h-[86vh] my-auto rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        
        {/* Header */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              {formData.nombre ? formData.nombre.charAt(0).toUpperCase() : '+'}
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-800 leading-tight">
                {lead ? `${formData.nombre || ''} ${formData.apellido || ''}` : 'Nuevo Cliente / Lead'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {lead ? (formData.empresa || 'Particular') : 'Completa la información y asigna tareas de seguimiento'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSave()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} />}
              <span>{lead ? 'Actualizar / Guardar Lead' : 'Guardar Lead'}</span>
            </button>
            {lead && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 font-semibold text-xs px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
                title="Eliminar Lead"
              >
                <Trash2 size={14} />
                <span className="hidden sm:inline">Eliminar Lead</span>
              </button>
            )}
            <button 
              type="button" 
              onClick={onClose} 
              className="text-slate-400 hover:text-slate-700 rounded-lg p-1.5 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Centered Delete Confirmation Overlay inside Modal (works on all devices & scroll positions) */}
        {lead && confirmDelete && (
          <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">¿Eliminar lead permanentemente?</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Se borrará a <span className="font-semibold text-slate-800">{formData.nombre} {formData.apellido}</span> de forma definitiva en todos los dispositivos.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Eliminando...
                    </>
                  ) : (
                    <>
                      <Trash2 size={13} /> Sí, eliminar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Content Area */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
          
          {/* Left Side: Form */}
          <form 
            id="lead-form"
            onSubmit={handleSave} 
            className="w-full md:w-1/2 flex flex-col min-h-0 md:border-r border-slate-200 relative shrink-0 md:shrink bg-white"
          >
            <div className="flex-1 min-h-0 md:overflow-y-auto p-3.5 sm:p-4 space-y-2.5 custom-scrollbar">
              
              {/* Messages */}
              {error && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg font-medium">
                  {error}
                </div>
              )}
              {successMsg && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg font-medium">
                  {successMsg}
                </div>
              )}

              {/* Names */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre y Apellido *</label>
                <div className="flex gap-2">
                  <input 
                    id="lead-input-nombre"
                    type="text" 
                    placeholder="Nombre *" 
                    required
                    className="w-1/2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                    value={formData.nombre || ''} 
                    onChange={e => setFormData({...formData, nombre: e.target.value})}
                  />
                  <input 
                    id="lead-input-apellido"
                    type="text" 
                    placeholder="Apellido" 
                    className="w-1/2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                    value={formData.apellido || ''} 
                    onChange={e => setFormData({...formData, apellido: e.target.value})}
                  />
                </div>
              </div>

              {/* Categoría / Origen del Prospecto (Cliente LinkedIn independiente del País) */}
              <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                    <Tag size={12} className="text-indigo-600" />
                    Categoría / Origen del Prospecto
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextLi = !(formData.esClienteLinkedin || formData.categoriaOrigen === 'Cliente LinkedIn');
                      setFormData({
                        ...formData,
                        esClienteLinkedin: nextLi,
                        categoriaOrigen: nextLi ? 'Cliente LinkedIn' : 'Contacto Directo / Visita'
                      });
                    }}
                    className={cn(
                      "px-2.5 py-0.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer border shadow-2xs",
                      (formData.esClienteLinkedin || formData.categoriaOrigen === 'Cliente LinkedIn')
                        ? "bg-[#0A66C2] text-white border-[#0A66C2]"
                        : "bg-white text-slate-700 border-slate-300 hover:border-[#0A66C2] hover:text-[#0A66C2]"
                    )}
                  >
                    <Linkedin size={12} />
                    {(formData.esClienteLinkedin || formData.categoriaOrigen === 'Cliente LinkedIn')
                      ? '✓ Cliente LinkedIn'
                      : 'Marcar como Cliente LinkedIn'}
                  </button>
                </div>

                <select
                  id="lead-select-categoria-origen"
                  value={formData.esClienteLinkedin ? 'Cliente LinkedIn' : (formData.categoriaOrigen || 'Contacto Directo / Visita')}
                  onChange={e => {
                    const val = e.target.value;
                    setFormData({
                      ...formData,
                      categoriaOrigen: val,
                      esClienteLinkedin: val === 'Cliente LinkedIn'
                    });
                  }}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                >
                  {LEAD_ORIGIN_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              {/* Company & Country */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Empresa</label>
                  <div className="relative">
                    <Building size={14} className="absolute left-2.5 top-2 text-slate-400" />
                    <input 
                      id="lead-input-empresa"
                      type="text" 
                      placeholder="Ej: AgroTech S.A." 
                      className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm outline-none focus:border-indigo-500"
                      value={formData.empresa || ''} 
                      onChange={e => setFormData({...formData, empresa: e.target.value})}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">País / Mercado *</label>
                  <div className="relative">
                    <MapPin size={14} className="absolute left-2.5 top-2 text-slate-400" />
                    <input 
                      id="lead-input-pais"
                      list="crm-countries-datalist"
                      type="text" 
                      placeholder="Ej: Colombia, Ecuador..." 
                      className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm outline-none focus:border-indigo-500"
                      value={formData.pais || ''} 
                      onChange={e => setFormData({...formData, pais: e.target.value})}
                    />
                    <datalist id="crm-countries-datalist">
                      {COMMON_COUNTRIES.map(c => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {['Colombia', 'Estados Unidos', 'Ecuador', 'México', 'Perú', 'Panamá'].map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFormData({ ...formData, pais: c })}
                        className={cn(
                          "text-[10px] px-1.5 py-0.5 rounded font-medium border transition-colors cursor-pointer",
                          (formData.pais || '').toLowerCase() === c.toLowerCase()
                            ? "bg-indigo-600 text-white border-indigo-600 font-bold"
                            : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                        )}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="lead-input-ciudad" className="block text-xs font-semibold text-slate-700 mb-1">Ciudad</label>
                  <div className="relative">
                    <MapPin size={14} className="absolute left-2.5 top-2 text-slate-400" />
                    <input
                      id="lead-input-ciudad"
                      list="crm-cities-datalist"
                      type="text"
                      placeholder="Ej: Medellín, Bogotá, Cali, Barranquilla, Quito..."
                      className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm outline-none focus:border-indigo-500"
                      value={formData.ciudad || ''}
                      onChange={e => setFormData({ ...formData, ciudad: e.target.value })}
                    />
                    <datalist id="crm-cities-datalist">
                      {['Medellín', 'Bogotá', 'Cali', 'Barranquilla', 'Bucaramanga', 'Cartagena', 'Pereira', 'Manizales', 'Cúcuta', 'Ibagué', 'Bello', 'Envigado', 'Itagüí', 'Quito', 'Guayaquil', 'Cuenca', 'Ciudad de México', 'Lima', 'Ciudad de Panamá', 'Miami'].map(city => (
                        <option key={city} value={city} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* Contact Info */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Teléfono / WhatsApp</label>
                  <div className="relative">
                    <Phone size={14} className="absolute left-2.5 top-2 text-slate-400" />
                    <input 
                      id="lead-input-telefono"
                      type="tel" 
                      placeholder="+57 300 1234567" 
                      className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm outline-none focus:border-indigo-500"
                      value={formData.telefono || ''} 
                      onChange={e => setFormData({...formData, telefono: e.target.value})}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <div className="relative">
                    <Mail size={14} className="absolute left-2.5 top-2 text-slate-400" />
                    <input 
                      id="lead-input-email"
                      type="email" 
                      placeholder="cliente@ejemplo.com" 
                      className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs sm:text-sm outline-none focus:border-indigo-500"
                      value={formData.email || ''} 
                      onChange={e => setFormData({...formData, email: e.target.value})}
                    />
                  </div>
                </div>
              </div>

              {/* Status, Value, Priority */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
                  <select 
                    id="lead-select-estado"
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                    value={formData.estado}
                    onChange={e => setFormData({...formData, estado: e.target.value as LeadStatus})}
                  >
                    <option value="no_contactado">No Contactado</option>
                    <option value="contactado">Contactado</option>
                    <option value="cotizacion">En Cotización</option>
                    <option value="cerrado">Venta Cerrada</option>
                    <option value="perdido">Perdido</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Prioridad</label>
                  <select 
                    id="lead-select-prioridad"
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                    value={formData.priority || 'medium'}
                    onChange={e => setFormData({...formData, priority: e.target.value as any})}
                  >
                    <option value="low">Baja</option>
                    <option value="medium">Media</option>
                    <option value="high">Alta (Urgente)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Valor Estimado ($)</label>
                  <input 
                    id="lead-input-valor"
                    type="text"
                    inputMode="numeric"
                    placeholder="Ej: 15400" 
                    className="w-full px-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                    value={valorInputStr} 
                    onChange={e => {
                      const raw = e.target.value;
                      setValorInputStr(raw);
                      const parsed = parseCurrencyInput(raw);
                      setFormData(prev => ({
                        ...prev,
                        valorEstimado: parsed,
                        estado:
                          parsed > 0 && (prev.estado === 'no_contactado' || prev.estado === 'contactado')
                            ? 'cotizacion'
                            : prev.estado
                      }));
                    }}
                  />
                </div>
              </div>

              {/* Assignment */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vendedor Asignado</label>
                {currentUser.role === 'admin' ? (
                  <select 
                    id="lead-select-asignado"
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm outline-none focus:border-blue-500 font-medium text-slate-700"
                    value={formData.assignedTo || ''}
                    onChange={e => {
                      const nextAssignee = e.target.value;
                      setFormData({ ...formData, assignedTo: nextAssignee });
                      if (nextAssignee) {
                        setInlineTaskAssignedTo(nextAssignee);
                      }
                    }}
                  >
                    <option value="">Sin Asignar (Disponible)</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.name} ({u.role === 'admin' ? 'Admin' : 'Usuario'})</option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-600">
                    {findUserByCanonicalId(formData.assignedTo, users)?.name || currentUser.name}
                  </div>
                )}
              </div>

              {/* Verificación / Check de Contacto por Asesor */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <CheckCircle2
                      size={14}
                      className={
                        formData.verificado || (formData.verificadoResultado && formData.verificadoResultado !== 'pendiente')
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                      }
                    />
                    Check / Revisión de Contacto
                  </span>
                  {formData.verificadoAt ? (
                    <span className="text-[11px] font-medium text-emerald-700">
                      Revisado por {formData.verificadoBy || currentUser.name} · {formatDate(formData.verificadoAt)}
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-amber-700">
                      Pendiente por contactar y verificar
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'verificado_activo', label: '✓ Verificado Activo', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                      { id: 'contactado_seguimiento', label: '✓ Seguimiento', activeCls: 'bg-blue-600 text-white border-blue-600' },
                      { id: 'no_contesta', label: 'No contesta', activeCls: 'bg-amber-600 text-white border-amber-600' },
                      { id: 'no_es_cliente', label: 'No es cliente / 1x', activeCls: 'bg-rose-600 text-white border-rose-600' }
                    ] as { id: LeadVerificationStatus; label: string; activeCls: string }[]
                  ).map(opt => {
                    const isActive = (formData.verificadoResultado || (formData.verificado ? 'verificado_activo' : 'pendiente')) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const nowIso = new Date().toISOString();
                          const nextResultado: LeadVerificationStatus = isActive ? 'pendiente' : opt.id;
                          const nextChecked = nextResultado !== 'pendiente';
                          const nextEstado: LeadStatus =
                            (nextResultado === 'verificado_activo' || nextResultado === 'contactado_seguimiento') &&
                            formData.estado === 'no_contactado'
                              ? 'contactado'
                              : (formData.estado || 'no_contactado');
                          const updatedForm: Partial<Lead> = {
                            ...formData,
                            verificado: nextChecked,
                            verificadoResultado: nextResultado,
                            verificadoAt: nextChecked ? nowIso : '',
                            verificadoBy: nextChecked ? currentUser.name : '',
                            estado: nextEstado,
                            lastContacted: nextChecked ? nowIso : formData.lastContacted
                          };
                          setFormData(updatedForm);
                          if (lead && onAutoSaveLead) {
                            void onAutoSaveLead({ ...lead, ...updatedForm } as Lead);
                          }
                        }}
                        className={cn(
                          'px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer text-center',
                          isActive
                            ? opt.activeCls
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ficha Comercial y Financiera UNITEC Colombia */}
              {(formData.nit ||
                formData.segmentoCliente ||
                formData.estadoClienteLabel ||
                formData.numFacturas !== undefined ||
                formData.ventaNetaHistorica !== undefined) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                    <span className="text-xs font-bold text-slate-800">
                      Datos ERP / Cartera UNITEC Colombia
                    </span>
                    {formData.estadoClienteLabel && (
                      <span
                        className={cn(
                          'text-[11px] font-semibold',
                          formData.segmentoCliente === 'activo'
                            ? 'text-emerald-700'
                            : formData.segmentoCliente === 'en_riesgo'
                            ? 'text-amber-700'
                            : formData.segmentoCliente === 'inactivo'
                            ? 'text-rose-700'
                            : 'text-slate-600'
                        )}
                      >
                        {formData.estadoClienteLabel}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-[11px]">
                    {formData.nit && (
                      <div>
                        <span className="text-slate-400 block">NIT / Cédula</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">{formData.nit}</span>
                      </div>
                    )}
                    {formData.ciudad && (
                      <div>
                        <span className="text-slate-400 block">Ciudad</span>
                        <span className="font-semibold text-slate-800 truncate block">{formData.ciudad}</span>
                      </div>
                    )}
                    {formData.ultimaCompra !== undefined && (
                      <div>
                        <span className="text-slate-400 block">Última Compra</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">
                          {formData.ultimaCompra || 'Sin compras oct-2025'}
                        </span>
                      </div>
                    )}
                    {formData.diasSinComprar !== undefined && formData.diasSinComprar !== null && (
                      <div>
                        <span className="text-slate-400 block">Días sin Comprar</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">
                          {formData.diasSinComprar} días
                        </span>
                      </div>
                    )}
                    {formData.numFacturas !== undefined && formData.numFacturas !== null && (
                      <div>
                        <span className="text-slate-400 block">N° Facturas</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">
                          {formData.numFacturas}
                        </span>
                      </div>
                    )}
                    {formData.ventaNetaHistorica !== undefined && (
                      <div>
                        <span className="text-slate-400 block">Venta desde Oct-2025</span>
                        <span className="font-semibold text-slate-900 font-mono tabular-nums">
                          ${Math.round(formData.ventaNetaHistorica || 0).toLocaleString('es-CO')}
                        </span>
                      </div>
                    )}
                    {formData.ventaUltimos90Dias !== undefined && (
                      <div>
                        <span className="text-slate-400 block">Venta Últ. 90 Días</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">
                          ${Math.round(formData.ventaUltimos90Dias || 0).toLocaleString('es-CO')}
                        </span>
                      </div>
                    )}
                    {formData.saldoCartera !== undefined && (
                      <div>
                        <span className="text-slate-400 block">Saldo Cartera</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">
                          ${Math.round(formData.saldoCartera || 0).toLocaleString('es-CO')}
                        </span>
                      </div>
                    )}
                    {formData.carteraVencida !== undefined && (
                      <div>
                        <span className="text-slate-400 block">Cartera Vencida</span>
                        <span
                          className={cn(
                            'font-semibold font-mono tabular-nums',
                            (formData.carteraVencida || 0) > 0 ? 'text-rose-700' : 'text-slate-800'
                          )}
                        >
                          ${Math.round(formData.carteraVencida || 0).toLocaleString('es-CO')}
                        </span>
                      </div>
                    )}
                    {formData.cupoCredito !== undefined && (formData.cupoCredito || 0) > 0 && (
                      <div>
                        <span className="text-slate-400 block">Cupo</span>
                        <span className="font-semibold text-slate-800 font-mono tabular-nums">
                          ${Math.round(formData.cupoCredito || 0).toLocaleString('es-CO')}
                        </span>
                      </div>
                    )}
                    {formData.plazoCredito && (
                      <div>
                        <span className="text-slate-400 block">Plazo</span>
                        <span className="font-semibold text-slate-800">{formData.plazoCredito}</span>
                      </div>
                    )}
                    {formData.direccion && (
                      <div className="col-span-2 sm:col-span-3">
                        <span className="text-slate-400 block">Dirección</span>
                        <span className="font-medium text-slate-700">{formData.direccion}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Details with voice */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Detalles y Observaciones</label>
                  <button
                    type="button"
                    onClick={() => toggleRecording('detalles')}
                    className={cn(
                      "px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider cursor-pointer border",
                      listeningField === 'detalles'
                        ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                        : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                    )}
                  >
                    <Mic size={12} className={listeningField === 'detalles' && isRecording ? 'animate-bounce' : ''} />
                    {listeningField === 'detalles' ? 'Detener Dictado' : 'Dictar'}
                  </button>
                </div>
                <textarea 
                  id="lead-textarea-detalles"
                  rows={2}
                  className={cn(
                    "w-full bg-slate-50 focus:bg-white border rounded-lg px-2.5 py-1.5 text-xs outline-none resize-none transition-colors",
                    listeningField === 'detalles' ? "border-rose-400 ring-2 ring-rose-200 bg-white" : "border-slate-300 focus:border-indigo-500"
                  )}
                  placeholder="Información clave sobre el cliente, requerimientos o productos de interés..."
                  value={formData.detalles || ''} 
                  onChange={e => {
                    setFormData({...formData, detalles: e.target.value});
                    if (listeningField === 'detalles') startingNoteRef.current = e.target.value;
                  }}
                />
                {listeningField === 'detalles' && (
                  <div className="mt-1.5 p-2 rounded-lg bg-rose-50/90 border border-rose-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-rose-800">
                        {dictationStatusMsg || '🎙️ Dictado activo en Detalles...'}
                      </span>
                      {dictationErrorState === 'permission' && (
                        <button
                          type="button"
                          onClick={() => requestMicPermissionAndRetry('detalles')}
                          className="text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded cursor-pointer hover:bg-rose-700"
                        >
                          Permitir Micrófono
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[
                        'Interesado en cielo raso PVC y perimetrales.',
                        'Solicita visita técnica presencial y muestras.',
                        'Importador directo interesado en contenedor.'
                      ].map(phrase => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => {
                            const updated = ((formData.detalles || '') + ' ' + phrase).trim();
                            setFormData(prev => ({ ...prev, detalles: updated }));
                            startingNoteRef.current = updated;
                          }}
                          className="text-[10px] font-semibold bg-white hover:bg-indigo-50 text-slate-700 border border-slate-200 px-2 py-0.5 rounded cursor-pointer"
                        >
                          + {phrase}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* If NEW Lead: Option to schedule initial follow-up task right away */}
              {!lead && (
                <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-1.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={scheduleInitialTask}
                      onChange={e => setScheduleInitialTask(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                    />
                    <span className="text-xs font-bold text-indigo-900 flex items-center gap-1">
                      <Calendar size={13} className="text-indigo-600" />
                      Agendar tarea de seguimiento inicial para el vendedor
                    </span>
                  </label>

                  {scheduleInitialTask && (
                    <div className="space-y-1.5 pt-1">
                      <input
                        type="text"
                        placeholder="Acción a realizar..."
                        value={initialTaskTitle}
                        onChange={e => setInitialTaskTitle(e.target.value)}
                        className="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-indigo-500"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={initialTaskDueDate}
                          onChange={e => setInitialTaskDueDate(e.target.value)}
                          className="bg-white border border-indigo-200 rounded-lg px-2 py-1 text-xs text-slate-800 outline-none"
                        />
                        <select
                          value={initialTaskPriority}
                          onChange={e => setInitialTaskPriority(e.target.value as Priority)}
                          className="bg-white border border-indigo-200 rounded-lg px-2 py-1 text-xs text-slate-800 outline-none"
                        >
                          <option value="high">Alta Prioridad</option>
                          <option value="medium">Media Prioridad</option>
                          <option value="low">Baja Prioridad</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Direct Left-Column Save Button right below Detalles y Observaciones so it is ALWAYS visible */}
              <div className="pt-1">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm py-2.5 px-4 rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Guardando en Base de Datos...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>{lead ? 'Actualizar / Guardar Lead y Notas' : 'Crear y Guardar Cliente'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            
          </form>

          {/* Right Side: Follow-up Tasks, Messages, and Timeline */}
          <div className="w-full md:w-1/2 bg-slate-50/50 flex flex-col min-h-0 border-t md:border-t-0 border-slate-200 shrink-0 md:shrink h-auto md:h-full">
            
            {/* Tab selector */}
            <div className="px-4 py-2 border-b border-slate-200 shrink-0 bg-white flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveRightTab('notes')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                  activeRightTab === 'notes' ? "bg-indigo-50 text-indigo-700 border border-indigo-200" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <FileText size={14} />
                Notas ({(formData.notas || []).length})
              </button>

              <button
                type="button"
                onClick={() => setActiveRightTab('tasks')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                  activeRightTab === 'tasks' ? "bg-indigo-50 text-indigo-700 border border-indigo-200" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <ListTodo size={14} />
                Tareas ({pendingLeadTasksCount})
              </button>

              <button
                type="button"
                onClick={() => setActiveRightTab('messages')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                  activeRightTab === 'messages' ? "bg-indigo-50 text-indigo-700 border border-indigo-200" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <MessageSquare size={14} />
                Mensajes
              </button>

              <button
                type="button"
                onClick={() => setActiveRightTab('changelog')}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                  activeRightTab === 'changelog' ? "bg-indigo-50 text-indigo-700 border border-indigo-200" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <History size={14} />
                Change Log ({(formData.historial || []).length + (formData.notas || []).length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveRightTab('ai');
                  if (!aiAnalysis && lead) {
                    handleAnalyzeLeadWithAi();
                  }
                }}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ml-auto",
                  activeRightTab === 'ai' ? "bg-amber-50 text-amber-800 border border-amber-300" : "text-amber-700 bg-amber-50/60 hover:bg-amber-100/80"
                )}
              >
                <Sparkles size={13} className="text-amber-600" />
                Diagnóstico IA
              </button>
            </div>
            
            <div className="flex-1 min-h-0 md:overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar">

              {/* TAB 1: FOLLOW-UP TASKS */}
              {activeRightTab === 'tasks' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Tareas de Seguimiento
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Compromisos y llamadas agendadas con este cliente.
                      </p>
                    </div>

                    {lead && (
                      <button
                        type="button"
                        onClick={() => setIsAddingInlineTask(!isAddingInlineTask)}
                        className="bg-indigo-600 text-white text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 hover:bg-indigo-700 cursor-pointer"
                      >
                        <Plus size={13} />
                        {isAddingInlineTask ? 'Cerrar' : 'Nueva Tarea'}
                      </button>
                    )}
                  </div>

                  {/* Inline Task Form */}
                  {isAddingInlineTask && lead && (
                    <form onSubmit={handleCreateInlineTask} className="p-3 bg-white border border-indigo-200 rounded-xl shadow-xs space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          required
                          placeholder="Ej: Enviar cotización detallada por WhatsApp"
                          value={inlineTaskTitle}
                          onChange={e => setInlineTaskTitle(e.target.value)}
                          className="flex-1 text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => toggleRecording('inlineTaskTitle')}
                          className={cn(
                            "px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer border transition-colors",
                            listeningField === 'inlineTaskTitle'
                              ? "bg-rose-600 text-white border-rose-600"
                              : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                          )}
                          title="Dictar tarea con micrófono"
                        >
                          <Mic size={12} />
                          <span>{listeningField === 'inlineTaskTitle' ? 'Listo' : 'Dictar'}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="date"
                          required
                          value={inlineTaskDueDate}
                          onChange={e => setInlineTaskDueDate(e.target.value)}
                          className="text-xs border border-slate-300 rounded-lg px-2 py-1 outline-none"
                        />
                        <input
                          type="time"
                          value={inlineTaskDueTime}
                          onChange={e => setInlineTaskDueTime(e.target.value)}
                          className="text-xs border border-slate-300 rounded-lg px-2 py-1 outline-none"
                        />
                        <select
                          value={inlineTaskPriority}
                          onChange={e => setInlineTaskPriority(e.target.value as Priority)}
                          className="text-xs border border-slate-300 rounded-lg px-2 py-1 outline-none bg-white"
                        >
                          <option value="high">Alta</option>
                          <option value="medium">Media</option>
                          <option value="low">Baja</option>
                        </select>
                      </div>
                      {currentUser.role === 'admin' && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                            Asesor responsable (sincronizado con el cliente):
                          </label>
                          <select
                            value={inlineTaskAssignedTo}
                            onChange={e => {
                              const nextOwner = e.target.value;
                              setInlineTaskAssignedTo(nextOwner);
                              setFormData(prev => ({ ...prev, assignedTo: nextOwner || undefined }));
                            }}
                            className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1 outline-none bg-slate-50 font-medium text-slate-800"
                          >
                            {users.map(u => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.role === 'admin' ? 'Admin' : 'Asesor'})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsAddingInlineTask(false)}
                          className="text-xs text-slate-500 px-2 py-1 hover:bg-slate-100 rounded"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="text-xs bg-indigo-600 text-white font-semibold px-3 py-1 rounded hover:bg-indigo-700 cursor-pointer"
                        >
                          Guardar Tarea
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Task list for this lead */}
                  {!lead ? (
                    <div className="p-4 bg-slate-100 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                      Guarda este lead para gestionar y completar sus tareas de seguimiento interactivamente.
                    </div>
                  ) : leadTasks.length === 0 ? (
                    <div className="p-6 bg-white border border-slate-200 rounded-xl text-center space-y-2">
                      <CheckCircle2 size={24} className="text-emerald-500 mx-auto" />
                      <p className="text-xs font-semibold text-slate-700">Sin tareas pendientes para este cliente</p>
                      <button
                        type="button"
                        onClick={() => setIsAddingInlineTask(true)}
                        className="text-xs text-indigo-600 font-bold hover:underline cursor-pointer"
                      >
                        + Programar primer seguimiento
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {leadTasks.map(task => {
                        const safeDue = typeof task.dueDate === 'string' ? task.dueDate.trim() : '';
                        const isOverdue = !task.completed && Boolean(safeDue) && safeDue < todayStr;
                        const isToday = !task.completed && Boolean(safeDue) && safeDue === todayStr;
                        const effectiveTaskOwnerId = getEffectiveTaskOwnerId(task, lead ? [lead] : [], users);
                        const taskAssignee = findUserByCanonicalId(effectiveTaskOwnerId, users);

                        return (
                          <div
                            key={task.id}
                            className={cn(
                              "p-3 rounded-xl border transition-all flex items-start justify-between gap-2",
                              task.completed ? "bg-slate-100 border-slate-200 opacity-60" :
                              isOverdue ? "bg-rose-50/50 border-rose-200" :
                              "bg-white border-slate-200"
                            )}
                          >
                            <div className="flex items-start gap-2.5 flex-1">
                              <button
                                type="button"
                                onClick={() => onToggleTask && onToggleTask(task.id)}
                                className="mt-0.5 text-slate-400 hover:text-blue-600 cursor-pointer shrink-0"
                              >
                                {task.completed ? (
                                  <CheckCircle2 size={18} className="text-emerald-600 fill-emerald-100" />
                                ) : (
                                  <Circle size={18} />
                                )}
                              </button>
                              <div className="space-y-1 flex-1">
                                <p className={cn(
                                  "text-xs font-semibold",
                                  task.completed ? "line-through text-slate-400" : "text-slate-800"
                                )}>
                                  {task.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                                  <span className="flex items-center gap-1">
                                    <Calendar size={10} />
                                    <span>{safeDue || 'Sin fecha'}</span>
                                    {task.dueTime ? <span>{task.dueTime}</span> : null}
                                  </span>
                                  <span className="bg-blue-50 text-blue-700 border border-blue-100 px-1.5 py-0.5 rounded font-semibold">
                                    <span>Resp: {taskAssignee?.name || task.assignedToName || 'Sin asignar'}</span>
                                  </span>
                                  {isOverdue && (
                                    <span className="font-bold text-rose-600 flex items-center gap-0.5">
                                      <AlertTriangle size={10} /> Seguimiento Activo
                                    </span>
                                  )}
                                  {isToday && (
                                    <span className="font-bold text-amber-600">Hoy</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {onDeleteTask && (
                              <button
                                type="button"
                                onClick={() => onDeleteTask(task.id)}
                                className="text-slate-300 hover:text-rose-500 p-1 transition-colors cursor-pointer"
                                title="Eliminar"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: MESSAGES & TEMPLATES */}
              {activeRightTab === 'messages' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                        <MessageSquare size={14} className="text-indigo-600" /> Comunicación Twilio & SendGrid
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Envía de inmediato o programa mensajes automáticos con fecha y ocurrencia.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAiDraftModal(true)}
                        className="bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        <Sparkles size={13} /> Redactar con IA
                      </button>

                      {!messageDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            const defaultType = formData.telefono ? 'sms' : 'email';
                            setMessageDraft({
                              type: defaultType,
                              name: 'Mensaje Personalizado',
                              to: (defaultType === 'email' ? formData.email : formData.telefono) || '',
                              subject: '',
                              content: `Hola ${formData.nombre || 'estimado/a'}, `,
                              sendMode: 'now',
                              scheduledDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
                              scheduledTime: '10:00',
                              recurrence: 'once'
                            });
                          }}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                        >
                          <Plus size={13} /> Redactar Nuevo
                        </button>
                      )}
                    </div>
                  </div>

                  {/* AI Drafting Configurator Modal / Popover */}
                  {showAiDraftModal && (
                    <div className="p-4 bg-amber-50/80 border border-amber-300 rounded-xl shadow-sm space-y-3 animate-in fade-in duration-200">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                          <Sparkles size={14} className="text-amber-600" />
                          Redactor Inteligente Gemini AI
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAiDraftModal(false)}
                          className="text-amber-700 hover:text-amber-900 text-xs font-medium"
                        >
                          ✕
                        </button>
                      </div>

                      <p className="text-[11px] text-amber-800">
                        Gemini redactará un mensaje de alto impacto analizando las notas y estado actual de <strong>{formData.nombre || 'este cliente'}</strong>.
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-semibold text-amber-900 block mb-1">
                            Objetivo del Mensaje
                          </label>
                          <select
                            value={aiObjective}
                            onChange={e => setAiObjective(e.target.value)}
                            className="w-full text-xs bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-amber-500 font-medium text-slate-800"
                          >
                            <option value="seguimiento_cotizacion">Seguimiento de Cotización</option>
                            <option value="primer_contacto">Primer Contacto / Presentación</option>
                            <option value="reactivacion_cliente">Reactivar Cliente Frío</option>
                            <option value="agendar_reunion">Agendar Llamada / Reunión</option>
                            <option value="cierre_oferta">Cierre de Venta / Oferta Expirando</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[10px] font-semibold text-amber-900 block mb-1">
                            Tono de Comunicación
                          </label>
                          <select
                            value={aiTone}
                            onChange={e => setAiTone(e.target.value)}
                            className="w-full text-xs bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-amber-500 font-medium text-slate-800"
                          >
                            <option value="persuasivo y cercano">Persuasivo & Cercano</option>
                            <option value="formal y ejecutivo">Formal & Ejecutivo</option>
                            <option value="urgente y directo">Urgente & Directo</option>
                            <option value="consultivo y empático">Consultivo & Empático</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold text-amber-900 block mb-1">
                          Instrucciones Adicionales (Opcional)
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: Mencionar 10% de descuento si responde hoy..."
                          value={aiCustomInstructions}
                          onChange={e => setAiCustomInstructions(e.target.value)}
                          className="w-full text-xs bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-amber-500 text-slate-800"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowAiDraftModal(false)}
                          className="px-3 py-1 text-xs text-amber-800 hover:bg-amber-100 rounded-lg font-medium cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isGeneratingAiMessage}
                          onClick={handleGenerateAiMessage}
                          className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs rounded-lg shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          {isGeneratingAiMessage ? (
                            <>
                              <Loader2 size={13} className="animate-spin" /> Redactando con Gemini...
                            </>
                          ) : (
                            <>
                              <Sparkles size={13} /> Generar Mensaje
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                  
                  {/* Template Picker */}
                  <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs space-y-2">
                    <label className="text-[11px] font-semibold text-slate-600 block">
                      Seleccionar plantilla prediseñada o redactar desde cero:
                    </label>
                    <select 
                      id="lead-select-template"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:border-indigo-500 bg-slate-50"
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const tmpl = templates.find(t => t.id === e.target.value);
                        if (tmpl) {
                          const replacedContent = tmpl.content
                            .replace(/\{\{nombre\}\}/g, formData.nombre || 'Cliente')
                            .replace(/\{\{apellido\}\}/g, formData.apellido || '')
                            .replace(/\{\{empresa\}\}/g, formData.empresa || 'su empresa')
                            .replace(/\{\{telefono\}\}/g, formData.telefono || '')
                            .replace(/\{\{vendedor\}\}/g, currentUser.name);

                          const targetTo = tmpl.type === 'email' 
                            ? (formData.email || '') 
                            : (formData.telefono || '');

                          setMessageDraft({
                            type: tmpl.type,
                            name: tmpl.name,
                            to: targetTo,
                            subject: tmpl.subject ? tmpl.subject.replace(/\{\{nombre\}\}/g, formData.nombre || 'Cliente') : '',
                            content: replacedContent,
                            sendMode: 'now',
                            scheduledDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
                            scheduledTime: tmpl.scheduledTime || '10:00',
                            recurrence: tmpl.occurrence || 'once'
                          });
                        }
                        e.target.value = "";
                      }}
                    >
                      <option value="">-- Cargar una plantilla guardada --</option>
                      {templates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.type === 'email' ? 'Email SendGrid' : 'SMS Twilio'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Active Message Editor */}
                  {messageDraft ? (
                    <div className="p-4 bg-white border border-indigo-200 rounded-xl shadow-sm space-y-3 animate-in fade-in duration-200">
                      
                      {/* Header & Channel selector */}
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <Edit2 size={13} className="text-indigo-600" />
                          Editor de Mensaje para {formData.nombre || 'Lead'}
                        </span>
                        
                        <div className="flex bg-slate-100 p-0.5 rounded-lg text-[11px] font-medium">
                          <button
                            type="button"
                            onClick={() => setMessageDraft({
                              ...messageDraft,
                              type: 'email',
                              to: formData.email || messageDraft.to
                            })}
                            className={cn(
                              "px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer",
                              messageDraft.type === 'email' ? "bg-white text-indigo-700 shadow-xs font-semibold" : "text-slate-600 hover:text-slate-900"
                            )}
                          >
                            <Mail size={12} /> Email (SendGrid)
                          </button>
                          <button
                            type="button"
                            onClick={() => setMessageDraft({
                              ...messageDraft,
                              type: 'sms',
                              to: formData.telefono || messageDraft.to
                            })}
                            className={cn(
                              "px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer",
                              messageDraft.type === 'sms' ? "bg-white text-emerald-700 shadow-xs font-semibold" : "text-slate-600 hover:text-slate-900"
                            )}
                          >
                            <Phone size={12} /> SMS (Twilio)
                          </button>
                        </div>
                      </div>

                      {/* Recipient */}
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between mb-1">
                          <span>Destinatario ({messageDraft.type === 'email' ? 'Email' : 'Teléfono Móvil'})</span>
                          {messageDraft.type === 'sms' && (
                            <span className="text-[10px] text-slate-400 font-normal">Formato internacional ej. +1234567890</span>
                          )}
                        </label>
                        <input
                          type={messageDraft.type === 'email' ? 'email' : 'text'}
                          required
                          value={messageDraft.to}
                          onChange={e => setMessageDraft({ ...messageDraft, to: e.target.value })}
                          placeholder={messageDraft.type === 'email' ? 'cliente@empresa.com' : '+52 55 1234 5678'}
                          className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-indigo-500 bg-slate-50"
                        />
                      </div>

                      {/* Subject (if Email) */}
                      {messageDraft.type === 'email' && (
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                            Asunto del Correo
                          </label>
                          <input
                            type="text"
                            required
                            value={messageDraft.subject}
                            onChange={e => setMessageDraft({ ...messageDraft, subject: e.target.value })}
                            placeholder="Ej: Información de tu propuesta comercial"
                            className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 outline-none focus:border-indigo-500 bg-slate-50"
                          />
                        </div>
                      )}

                      {/* Variable Insertion Chips */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-2">
                            <span>Cuerpo del Mensaje</span>
                            <button
                              type="button"
                              onClick={() => toggleRecording('messageContent')}
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 cursor-pointer border transition-colors",
                                listeningField === 'messageContent'
                                  ? "bg-rose-600 text-white border-rose-600"
                                  : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                              )}
                            >
                              <Mic size={10} />
                              <span>{listeningField === 'messageContent' ? 'Detener Dictado' : 'Dictar'}</span>
                            </button>
                          </label>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-slate-400">Variables:</span>
                            <button
                              type="button"
                              onClick={() => setMessageDraft({
                                ...messageDraft,
                                content: messageDraft.content + ' ' + (formData.nombre || 'Cliente')
                              })}
                              className="text-[10px] bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 px-1.5 py-0.5 rounded cursor-pointer border border-slate-200"
                            >
                              +Nombre
                            </button>
                            <button
                              type="button"
                              onClick={() => setMessageDraft({
                                ...messageDraft,
                                content: messageDraft.content + ' ' + (formData.empresa || '')
                              })}
                              className="text-[10px] bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 px-1.5 py-0.5 rounded cursor-pointer border border-slate-200"
                            >
                              +Empresa
                            </button>
                            <button
                              type="button"
                              onClick={() => setMessageDraft({
                                ...messageDraft,
                                content: messageDraft.content + ' ' + currentUser.name
                              })}
                              className="text-[10px] bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 px-1.5 py-0.5 rounded cursor-pointer border border-slate-200"
                            >
                              +Vendedor
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={4}
                          required
                          value={messageDraft.content}
                          onChange={e => setMessageDraft({ ...messageDraft, content: e.target.value })}
                          placeholder="Escribe o dicta el mensaje aquí..."
                          className="w-full text-xs border border-slate-300 rounded-lg p-2.5 outline-none focus:border-indigo-500 bg-slate-50 resize-none font-sans"
                        />
                      </div>

                      {/* Delivery Mode: Instant vs Scheduled with Occurrence */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                            Modo de Envío
                          </span>
                          <div className="flex bg-slate-200/80 p-0.5 rounded-lg text-[11px]">
                            <button
                              type="button"
                              onClick={() => setMessageDraft({ ...messageDraft, sendMode: 'now' })}
                              className={cn(
                                "px-2 py-1 rounded-md flex items-center gap-1 transition-all cursor-pointer font-medium",
                                messageDraft.sendMode === 'now' ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600"
                              )}
                            >
                              <Send size={11} /> Enviar Ahora
                            </button>
                            <button
                              type="button"
                              onClick={() => setMessageDraft({ ...messageDraft, sendMode: 'schedule' })}
                              className={cn(
                                "px-2 py-1 rounded-md flex items-center gap-1 transition-all cursor-pointer font-medium",
                                messageDraft.sendMode === 'schedule' ? "bg-white text-indigo-700 shadow-xs font-bold" : "text-slate-600"
                              )}
                            >
                              <Clock size={11} /> Programar Ocurrencia
                            </button>
                          </div>
                        </div>

                        {/* Scheduling Settings (Date, Time, Occurrence) */}
                        {messageDraft.sendMode === 'schedule' && (
                          <div className="pt-2 border-t border-slate-200 space-y-2 animate-in fade-in duration-150">
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                                  Fecha de Envío
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={messageDraft.scheduledDate}
                                  onChange={e => setMessageDraft({ ...messageDraft, scheduledDate: e.target.value })}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                                  Hora de Envío
                                </label>
                                <input
                                  type="time"
                                  required
                                  value={messageDraft.scheduledTime}
                                  onChange={e => setMessageDraft({ ...messageDraft, scheduledTime: e.target.value })}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                                  Ocurrencia / Repetición
                                </label>
                                <select
                                  value={messageDraft.recurrence}
                                  onChange={e => setMessageDraft({ ...messageDraft, recurrence: e.target.value as any })}
                                  className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                                >
                                  <option value="once">Una sola vez</option>
                                  <option value="daily">Diario</option>
                                  <option value="weekly">Semanal</option>
                                  <option value="monthly">Mensual</option>
                                </select>
                              </div>
                            </div>
                            <p className="text-[10px] text-slate-500 flex items-center gap-1">
                              <Calendar size={11} className="text-indigo-600" />
                              Se creará un recordatorio automático en tus tareas de seguimiento vinculadas al cliente.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Save as Reusable Template Option */}
                      {showSaveAsTemplate ? (
                        <div className="p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-lg space-y-2">
                          <label className="text-[11px] font-bold text-indigo-900 block">
                            Guardar este texto como nueva plantilla:
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="Nombre de la plantilla (ej: Saludo inicial)"
                              value={newTemplateName}
                              onChange={e => setNewTemplateName(e.target.value)}
                              className="flex-1 text-xs border border-indigo-200 rounded-lg px-2.5 py-1 bg-white outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={handleSaveAsTemplate}
                              disabled={!newTemplateName.trim()}
                              className="px-3 py-1 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowSaveAsTemplate(false)}
                              className="px-2 py-1 text-slate-500 text-xs hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-between items-center text-[11px] pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setNewTemplateName(messageDraft.name || 'Plantilla de ' + (formData.nombre || 'Lead'));
                              setShowSaveAsTemplate(true);
                            }}
                            className="text-indigo-600 hover:text-indigo-800 font-medium hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            💾 Guardar como plantilla reutilizable
                          </button>
                        </div>
                      )}

                      {/* Action buttons */}
                      <div className="flex gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setMessageDraft(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                          disabled={isSendingMessage}
                        >
                          Cerrar Editor
                        </button>
                        
                        <button
                          type="button"
                          onClick={handleSendMessageOrSchedule}
                          disabled={isSendingMessage || !messageDraft.content.trim()}
                          className="flex-1 py-1.5 px-3 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          {isSendingMessage ? (
                            <>
                              <Loader2 size={13} className="animate-spin" /> Procesando envío...
                            </>
                          ) : messageDraft.sendMode === 'now' ? (
                            <>
                              <Send size={13} /> Enviar Ahora vía {messageDraft.type === 'email' ? 'SendGrid' : 'Twilio'}
                            </>
                          ) : (
                            <>
                              <Calendar size={13} /> Programar Envío y Ocurrencia
                            </>
                          )}
                        </button>
                      </div>

                    </div>
                  ) : (
                    <div className="bg-slate-50 p-6 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                      <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto">
                        <Mail size={20} />
                      </div>
                      <h5 className="text-xs font-bold text-slate-700">Sin mensaje en redacción</h5>
                      <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                        Selecciona una plantilla arriba o haz clic en "Redactar Nuevo" para enviar o programar SMS y correos.
                      </p>
                    </div>
                  )}

                </div>
              )}

              {/* TAB 3: NOTES & TIMELINE */}
              {activeRightTab === 'notes' && (
                <div className="space-y-5">
                  {/* Notes input */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                      <Mic size={14} /> Notas Rápidas & Dictado (Comentarios Asertivos para el Embudo)
                    </h4>
                    
                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs relative space-y-2.5">
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-indigo-700 block">
                          Etiquetas para Comentario Asertivo en el Embudo de Ventas (1-Click):
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {[
                            '[Proforma Enviada] ',
                            '[Aliado Estratégico / Pendiente JD] ',
                            '[Cotización Dividida] ',
                            '[Negociación Forma de Pago] ',
                            '[Revisión de Precios] ',
                            '[Acuerdo Representación] '
                          ].map(tag => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setNewNote(prev => (prev.includes(tag.trim()) ? prev : `${tag}${prev}`))}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
                            >
                              + {tag.trim()}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea 
                        id="lead-textarea-new-note"
                        className="w-full text-xs outline-none resize-none placeholder-slate-400 pt-1 border-t border-slate-100"
                        rows={2}
                        placeholder="Escribe una nota de gestión o proforma (ej: [Proforma Enviada] Se envía proforma por U$ 15.400) y se mostrará directamente en la tarjeta del Embudo..."
                        value={newNote}
                        onChange={e => setNewNote(e.target.value)}
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                            Valor de Proforma / Cotización (US$ Opcional):
                          </label>
                          <div className="relative">
                            <DollarSign size={12} className="absolute left-2 top-2 text-emerald-600" />
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="Ej: 15400 o 15.400 (Pasa a En Cotización)"
                              value={noteProformaStr}
                              onChange={e => setNoteProformaStr(e.target.value)}
                              className="w-full pl-6 pr-2 py-1 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 focus:bg-white outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>
                        <div className="flex flex-col justify-end gap-1">
                          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={createTaskFromNote}
                              onChange={e => setCreateTaskFromNote(e.target.checked)}
                              className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                            />
                            <span>Registrar también como Tarea Pendiente</span>
                          </label>
                          {createTaskFromNote && (
                            <div className="flex items-center gap-1 text-[10px] text-slate-600">
                              <span>Fecha:</span>
                              <input
                                type="date"
                                value={noteTaskDueDate}
                                onChange={e => setNoteTaskDueDate(e.target.value)}
                                className="border border-slate-200 rounded px-1.5 py-0.5 text-[10px] outline-none bg-slate-50"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
                        <button 
                          id="btn-dictar-nota"
                          type="button"
                          onClick={() => toggleRecording('newNote')}
                          className={cn(
                            "px-3 py-1.5 rounded-full transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer border",
                            listeningField === 'newNote'
                              ? "bg-rose-600 text-white border-rose-600 shadow-sm ring-2 ring-rose-200"
                              : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                          )}
                        >
                          <Mic size={13} className={listeningField === 'newNote' && isRecording ? 'animate-bounce' : ''} />
                          <span>{listeningField === 'newNote' ? (isRecording ? 'Escuchando Voz... (Detener)' : 'Cerrar Dictado') : 'Dictar'}</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button 
                            id="btn-save-note-inline"
                            type="button"
                            onClick={() => handleAddNote(listeningField === 'newNote' ? 'voice' : 'text', false)}
                            disabled={isSavingNote}
                            className="px-3.5 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shadow-2xs"
                          >
                            {isSavingNote ? <Loader2 size={13} className="animate-spin" /> : <Send size={12} />}
                            <span>{isSavingNote ? 'Guardando...' : 'Agregar y Guardar Nota'}</span>
                          </button>
                          <button 
                            id="btn-save-note-and-close"
                            type="button"
                            onClick={() => handleAddNote(listeningField === 'newNote' ? 'voice' : 'text', true)}
                            disabled={isSavingNote}
                            className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer flex items-center gap-1 shadow-2xs"
                          >
                            <Check size={13} />
                            <span>Guardar y Cerrar</span>
                          </button>
                        </div>
                      </div>

                      {listeningField === 'newNote' && (
                        <div className="p-3 rounded-xl bg-rose-50/90 border border-rose-200 space-y-2 animate-in fade-in duration-150">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={cn(
                                "w-2.5 h-2.5 rounded-full shrink-0",
                                isRecording ? "bg-rose-600 animate-ping" : "bg-amber-500"
                              )} />
                              <span className="text-xs font-bold text-rose-900">
                                {dictationStatusMsg || '🎙️ Dictado por voz activo: habla ahora...'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {dictationErrorState === 'permission' && (
                                <button
                                  type="button"
                                  onClick={() => requestMicPermissionAndRetry('newNote')}
                                  className="text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg cursor-pointer shadow-2xs"
                                >
                                  Activar Micrófono
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={stopDictation}
                                className="text-[11px] font-semibold text-rose-700 hover:bg-rose-100 px-2 py-1 rounded-lg cursor-pointer"
                              >
                                Listo
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1 pt-1 border-t border-rose-200/70">
                            <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider block">
                              Frases de Dictado Comercial Rápido (Clic para insertar en la nota):
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                'Aprobada la proforma, pendiente orden de compra (OC).',
                                'Se envía proforma formal para cierre este mes.',
                                'Actualizar proforma incluyendo cornisa y perimetrales.',
                                'Llamada realizada: cliente revisando propuesta técnica y precios.',
                                'Visita presencial realizada, se entregan muestras y catálogo.',
                                'Seguimiento por WhatsApp: pendiente confirmación de gerencia.'
                              ].map(phrase => (
                                <button
                                  key={phrase}
                                  type="button"
                                  onClick={() => {
                                    const updated = (newNote ? `${newNote.trim()} ${phrase}` : phrase).trim();
                                    setNewNote(updated);
                                    startingNoteRef.current = updated;
                                    const el = document.getElementById('lead-textarea-new-note') as HTMLTextAreaElement | null;
                                    el?.focus();
                                  }}
                                  className="text-[11px] font-semibold bg-white hover:bg-indigo-50 text-slate-800 hover:text-indigo-700 border border-rose-200 px-2.5 py-1 rounded-lg cursor-pointer transition-colors shadow-2xs"
                                >
                                  + {phrase}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {noteSavedToast && (
                        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-semibold flex items-center gap-2">
                          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                          <span>{noteSavedToast}</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      {formData.notas?.map(note => (
                        <div key={note.id} className="bg-white p-3 rounded-xl border border-slate-100 shadow-xs flex flex-col gap-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                              {note.type === 'voice' ? <Mic size={10} className="text-indigo-500" /> : <UserIcon size={10} />}
                              {note.type === 'voice' ? 'Nota de Voz' : 'Nota'}
                            </span>
                            <span className="text-[10px] text-slate-400">{formatDate(note.timestamp)}</span>
                          </div>
                          <p className="text-xs text-slate-700 whitespace-pre-wrap">{note.content}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* History Section */}
                  <div className="space-y-3 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                        <History size={14} /> Resumen de Historial
                      </h4>
                      <button
                        type="button"
                        onClick={() => setActiveRightTab('changelog')}
                        className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Ver Change Log Completo →
                      </button>
                    </div>
                    <div className="space-y-2">
                      {formData.historial?.slice(0, 5).map((item) => (
                        <div key={item.id} className="bg-white p-2.5 rounded-lg border border-slate-100 text-xs space-y-0.5">
                          <p className="text-[10px] text-slate-400">{formatDate(item.timestamp)}</p>
                          <p className="text-slate-800 font-medium">{item.action}</p>
                          <p className="text-[10px] text-indigo-600">Por {item.user}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3.5: READ-ONLY CHANGE LOG (BITÁCORA INMUTABLE DE CAMBIOS) */}
              {activeRightTab === 'changelog' && (() => {
                // Combine structured history events and notes into a unified read-only chronological change log
                const rawHistory = formData.historial || [];
                const rawNotes = formData.notas || [];
                const advisorName = users.find(u => u.id === formData.assignedTo)?.name || formData.createdByName || currentUser.name;

                const inferCategory = (h: HistoryEvent): 'status_transition' | 'owner_change' | 'field_edit' | 'note_added' | 'creation' => {
                  if (h.eventType === 'status_transition' || h.eventType === 'owner_change' || h.eventType === 'field_edit' || h.eventType === 'note_added') {
                    return h.eventType;
                  }
                  const act = (h.action || '').toLowerCase();
                  if (act.includes('estado') || act.includes('transición') || act.includes('etapa')) return 'status_transition';
                  if (act.includes('propietario') || act.includes('asesor') || act.includes('asignado')) return 'owner_change';
                  if (act.includes('nota') || act.includes('comentario')) return 'note_added';
                  if (act.includes('edición') || act.includes('actualización') || act.includes('proforma') || act.includes('país') || act.includes('valor')) return 'field_edit';
                  return 'creation';
                };

                const combinedEntries = [
                  ...rawHistory.map(h => {
                    const cat = inferCategory(h);
                    return {
                      id: `cl-h-${h.id}`,
                      timestamp: h.timestamp,
                      user: h.user || advisorName,
                      category: cat,
                      field: h.field || (
                        cat === 'status_transition' ? 'Estado del Embudo' :
                        cat === 'owner_change' ? 'Propietario / Asesor' :
                        cat === 'note_added' ? 'Nota Comercial' :
                        cat === 'field_edit' ? 'Edición de Campo' : 'Registro del Sistema'
                      ),
                      previousValue: h.previousValue,
                      newValue: h.newValue,
                      description: h.action
                    };
                  }),
                  ...rawNotes.map(n => ({
                    id: `cl-n-${n.id}`,
                    timestamp: n.timestamp,
                    user: advisorName,
                    category: 'note_added' as const,
                    field: n.type === 'voice' ? 'Nota por Voz' : 'Comentario / Proforma',
                    previousValue: undefined,
                    newValue: undefined,
                    description: n.content
                  }))
                ].sort((a, b) => (new Date(b.timestamp).getTime() || 0) - (new Date(a.timestamp).getTime() || 0));

                const filteredEntries = combinedEntries.filter(entry => {
                  if (changeLogFilter === 'all') return true;
                  return entry.category === changeLogFilter;
                });

                return (
                  <div className="space-y-4">
                    {/* Read-Only Banner */}
                    <div className="p-3.5 bg-slate-900 text-white rounded-xl flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <History size={15} className="text-indigo-400" />
                          <h4 className="text-xs font-bold uppercase tracking-wider">
                            Change Log — Bitácora de Trazabilidad
                          </h4>
                          <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                            Solo Lectura (Inmutable)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">
                          Registro cronológico permanente de transiciones de estado, cambios de propietario y ediciones de campos con fecha, hora y usuario.
                        </p>
                      </div>
                    </div>

                    {/* Filter Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: `Todos (${combinedEntries.length})` },
                        { id: 'status_transition', label: 'Estados' },
                        { id: 'owner_change', label: 'Propietario' },
                        { id: 'field_edit', label: 'Edición de Campos' },
                        { id: 'note_added', label: 'Notas / Proformas' }
                      ].map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setChangeLogFilter(f.id as any)}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                            changeLogFilter === f.id
                              ? "bg-indigo-600 text-white shadow-2xs"
                              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Chronological List */}
                    <div className="space-y-2.5">
                      {filteredEntries.length === 0 ? (
                        <div className="bg-white p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                          No hay eventos registrados en esta categoría.
                        </div>
                      ) : (
                        filteredEntries.map((entry, idx) => {
                          const badgeStyle =
                            entry.category === 'status_transition'
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : entry.category === 'owner_change'
                              ? 'bg-sky-100 text-sky-800 border-sky-200'
                              : entry.category === 'field_edit'
                              ? 'bg-blue-100 text-blue-800 border-blue-200'
                              : entry.category === 'note_added'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200';

                          return (
                            <div
                              key={entry.id + '-' + idx}
                              className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase", badgeStyle)}>
                                    {entry.field}
                                  </span>
                                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                                    <UserIcon size={11} className="text-indigo-600" />
                                    {entry.user}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                                  <Clock size={10} />
                                  {formatDate(entry.timestamp)}
                                </span>
                              </div>

                              {(entry.previousValue !== undefined || entry.newValue !== undefined) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100 font-mono">
                                  <span className="text-rose-600 line-through">
                                    {entry.previousValue || 'Vacío'}
                                  </span>
                                  <span className="text-slate-400 font-bold">→</span>
                                  <span className="text-emerald-700 font-bold">
                                    {entry.newValue || 'Actualizado'}
                                  </span>
                                </div>
                              )}

                              <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {entry.description}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* TAB 4: GEMINI AI OPPORTUNITY DIAGNOSIS */}
              {activeRightTab === 'ai' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Sparkles size={14} className="text-amber-600" /> Diagnóstico de Venta con Gemini
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Análisis predictivo de intención de compra y plan de acción recomendado.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleAnalyzeLeadWithAi}
                      disabled={isAnalyzingLead}
                      className="bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                      {isAnalyzingLead ? (
                        <>
                          <Loader2 size={13} className="animate-spin" /> Analizando...
                        </>
                      ) : (
                        <>
                          <Brain size={13} /> {aiAnalysis ? 'Actualizar Análisis' : 'Iniciar Análisis'}
                        </>
                      )}
                    </button>
                  </div>

                  {aiAnalysis ? (
                    <div className="space-y-3 animate-in fade-in duration-200">
                      
                      {/* Score and Sentiment Card */}
                      <div className="p-3.5 bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200 rounded-xl space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                            <TrendingUp size={14} className="text-amber-600" /> Probabilidad de Cierre
                          </span>
                          <span className={cn(
                            "text-xs px-2 py-0.5 rounded-full font-bold uppercase tracking-wider",
                            aiAnalysis.sentiment === 'positivo' ? "bg-emerald-100 text-emerald-800" :
                            aiAnalysis.sentiment === 'en riesgo' ? "bg-rose-100 text-rose-800" :
                            "bg-amber-100 text-amber-800"
                          )}>
                            Sentimiento: {aiAnalysis.sentiment}
                          </span>
                        </div>

                        {/* Progress meter */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-bold text-slate-800">
                            <span>Score de Intención</span>
                            <span>{aiAnalysis.buyingIntentScore || 70} / 100</span>
                          </div>
                          <div className="w-full h-2.5 bg-amber-200/60 rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(Math.max(aiAnalysis.buyingIntentScore || 50, 5), 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Recommended Immediate Action */}
                      {aiAnalysis.recommendedAction && (
                        <div className="p-3 bg-white border border-indigo-200 rounded-xl space-y-1 shadow-xs">
                          <span className="text-[10px] font-bold text-indigo-700 uppercase flex items-center gap-1">
                            <Target size={12} /> Estrategia Recomendada por IA
                          </span>
                          <p className="text-xs text-slate-800 font-medium">
                            {aiAnalysis.recommendedAction}
                          </p>
                        </div>
                      )}

                      {/* Objections Identified */}
                      {aiAnalysis.objectionsIdentified?.length > 0 && (
                        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5 shadow-xs">
                          <span className="text-[10px] font-bold text-rose-600 uppercase flex items-center gap-1">
                            <AlertTriangle size={12} /> Objeciones y Puntos Críticos
                          </span>
                          <ul className="space-y-1 text-xs text-slate-700">
                            {aiAnalysis.objectionsIdentified.map((obj: string, i: number) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <span className="text-rose-500">•</span>
                                <span>{obj}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Key Takeaways */}
                      {aiAnalysis.keyTakeaways?.length > 0 && (
                        <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1.5 shadow-xs">
                          <span className="text-[10px] font-bold text-slate-600 uppercase">
                            💡 Puntos Clave del Cliente
                          </span>
                          <ul className="space-y-1 text-xs text-slate-700">
                            {aiAnalysis.keyTakeaways.map((t: string, i: number) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <span className="text-amber-500">✓</span>
                                <span>{t}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Suggested Tasks (1-click add) */}
                      {aiAnalysis.suggestedTasks?.length > 0 && lead && (
                        <div className="p-3 bg-indigo-50/50 border border-indigo-200 rounded-xl space-y-2">
                          <span className="text-[10px] font-bold text-indigo-900 uppercase block">
                            ⚡ Tareas Recomendadas (1-Click para agendar):
                          </span>
                          <div className="space-y-1.5">
                            {aiAnalysis.suggestedTasks.map((t: any, i: number) => (
                              <div key={i} className="flex items-center justify-between bg-white p-2 rounded-lg border border-indigo-100 text-xs">
                                <span className="font-medium text-slate-800 pr-2">{t.title}</span>
                                <button
                                  type="button"
                                  onClick={() => handleAddAiSuggestedTask(t)}
                                  className="text-[10px] bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer shrink-0"
                                >
                                  <Plus size={11} /> Agendar
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    </div>
                  ) : (
                    <div className="bg-white p-6 rounded-xl border border-dashed border-amber-200 text-center space-y-2">
                      <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                        <Brain size={20} />
                      </div>
                      <h5 className="text-xs font-bold text-slate-700">Diagnóstico listo para generar</h5>
                      <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                        Gemini evaluará las interacciones y notas de este lead para estimar la probabilidad de cierre y recomendar los siguientes pasos.
                      </p>
                      <button
                        type="button"
                        onClick={handleAnalyzeLeadWithAi}
                        disabled={isAnalyzingLead}
                        className="mt-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-4 py-2 rounded-lg inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        {isAnalyzingLead ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                        Analizar Oportunidad
                      </button>
                    </div>
                  )}

                </div>
              )}

            </div>
          </div>

        </div>

        {/* Sticky Full-Width Modal Footer (Always Visible Across Both Columns & Never Clipped) */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            {lead && (
              confirmDelete ? (
                <div className="flex flex-wrap items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
                  <span className="text-xs text-rose-800 font-semibold">¿Mover a papelera de respaldo?</span>
                  <button 
                    type="button"
                    disabled={isDeleting}
                    onClick={handleConfirmDelete} 
                    className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs px-3 py-1.5 rounded-md transition-colors cursor-pointer flex items-center gap-1 shadow-xs disabled:opacity-50"
                  >
                    {isDeleting ? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> Eliminando...
                      </>
                    ) : (
                      'Sí, eliminar'
                    )}
                  </button>
                  <button 
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmDelete(false)} 
                    className="text-slate-600 hover:text-slate-800 font-medium text-xs px-2 py-1.5 rounded-md hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button 
                  type="button"
                  onClick={() => setConfirmDelete(true)} 
                  className="text-rose-600 hover:text-rose-700 font-medium text-xs px-3 py-2 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 size={14} />
                  Eliminar Lead
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button 
              type="button"
              onClick={onClose} 
              className="text-slate-600 font-semibold text-xs px-4 py-2 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              Cerrar / Cancelar
            </button>
            <button 
              id="btn-guardar-lead"
              type="button"
              disabled={isSaving}
              onClick={() => handleSave()}
              className="bg-indigo-600 text-white font-bold text-xs px-5 py-2.5 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Guardando...
                </>
              ) : (
                <>
                  <Check size={15} />
                  <span>{lead ? 'Guardar Cambios y Notas' : 'Crear y Guardar Cliente'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
