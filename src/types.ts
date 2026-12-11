export type Role = 'admin' | 'sales';

export interface User {
  id: string;
  username?: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  country: string;
  avatarUrl?: string;
  password?: string;
  createdAt?: string;
}

export type LeadStatus = 'no_contactado' | 'contactado' | 'cotizacion' | 'cerrado' | 'perdido';
export type Priority = 'low' | 'medium' | 'high';

export interface Note {
  id: string;
  type: 'text' | 'voice';
  content: string;
  timestamp: string;
}

export type ChangeLogEventType =
  | 'status_transition'
  | 'owner_change'
  | 'field_edit'
  | 'note_added'
  | 'creation'
  | 'deletion'
  | 'restoration';

export interface HistoryEvent {
  id: string;
  action: string;
  timestamp: string;
  user: string;
  eventType?: ChangeLogEventType;
  field?: string;
  previousValue?: string;
  newValue?: string;
}

export type UnitecClientSegment = 'activo' | 'en_riesgo' | 'inactivo' | 'sin_compras';

export type LeadVerificationStatus =
  | 'pendiente'
  | 'verificado_activo'
  | 'contactado_seguimiento'
  | 'no_contesta'
  | 'no_es_cliente';

export interface Lead {
  id: string;
  nombre: string;
  apellido: string;
  empresa: string;
  pais: string;
  ciudad?: string;
  direccion?: string;
  nit?: string;
  nombreComercial?: string;
  celular?: string;
  categoriaOrigen?: string; // Ej: 'Cliente LinkedIn', 'Contacto Directo / Visita', 'Base Clientes UNITEC Colombia', etc.
  esClienteLinkedin?: boolean;
  estado: LeadStatus;
  valorEstimado: number;
  notas: Note[];
  historial: HistoryEvent[];
  fotoUrl?: string;
  detalles: string;
  email: string;
  telefono: string;
  assignedTo?: string; // User ID ('' when Sin Vendedor)
  createdBy?: string; // User ID who registered the lead
  createdByName?: string; // Name of user who registered the lead
  priority: Priority;
  nextFollowUp?: string;
  lastContacted?: string;
  // Campos financieros y de cartera UNITEC Colombia
  segmentoCliente?: UnitecClientSegment;
  estadoClienteLabel?: string;
  ultimaCompra?: string;
  diasSinComprar?: number | null;
  numFacturas?: number | null;
  ventaNetaHistorica?: number;
  ventaUltimos90Dias?: number;
  saldoCartera?: number;
  carteraVencida?: number;
  cupoCredito?: number;
  plazoCredito?: string;
  codigoVendedor?: string;
  // Control de verificación / check de contacto por asesor
  verificado?: boolean;
  verificadoResultado?: LeadVerificationStatus;
  verificadoAt?: string;
  verificadoBy?: string;
  verificadoNota?: string;
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface BackupRecord {
  id: string; // YYYY-MM-DD or timestamp
  date: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  type: 'auto_daily' | 'manual';
  leadsCount: number;
  usersCount: number;
  tasksCount: number;
  leads: Lead[];
  users: User[];
  tasks: Task[];
  templates?: MessageTemplate[];
  automations?: AutomationRule[];
  scheduledMessages?: ScheduledMessage[];
  isChunked?: boolean;
  chunksCount?: number;
  tasksChunked?: boolean;
  tasksChunksCount?: number;
}

export interface Task {
  id: string;
  leadId?: string; // ID of linked client / lead
  leadNombre?: string;
  leadEmpresa?: string;
  title: string;
  description?: string;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  completed: boolean;
  priority: Priority;
  assignedTo: string; // User ID of seller (must match linked lead's assignedTo when leadId is present)
  assignedToName?: string;
  createdAt: string;
  completedAt?: string;
  overdueNotifiedAt?: string;
  overdueNotifiedChannel?: 'email' | 'sms' | 'both' | 'in_app';
  overdueNotifiedDueKey?: string;
}

export type ViewType = 'dashboard' | 'pipeline' | 'tasks' | 'automations' | 'users' | 'settings' | 'templates';

export interface Notification {
  id: string;
  leadId: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  userId: string;
}

export interface MessageTemplate {
  id: string;
  userId: string; // The user who created/owns this template
  type: 'email' | 'sms';
  name: string;
  subject?: string; // For emails
  content: string;
  scheduledTime?: string; // Default scheduled time if any
  occurrence?: 'once' | 'daily' | 'weekly' | 'monthly';
}

export interface ScheduledMessage {
  id: string;
  leadId: string;
  leadNombre: string;
  leadEmpresa?: string;
  type: 'email' | 'sms';
  to: string;
  subject?: string;
  content: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  recurrence: 'once' | 'daily' | 'weekly' | 'monthly';
  status: 'pending' | 'sent' | 'cancelled';
  assignedTo: string;
  createdAt: string;
  sentAt?: string;
}

export interface AutomationRule {
  id: string;
  name: string;
  description?: string;
  active: boolean;
  triggerEvent: string;
  triggerStatus?: LeadStatus;
  channel: 'email' | 'sms';
  actionType?: 'email' | 'sms';
  templateId?: string;
  customSubject?: string;
  customBody?: string;
  customContent?: string;
  scheduledTime?: string;
  occurrence?: 'once' | 'daily' | 'weekly' | 'monthly';
  scheduledDelayHours?: number;
  createdAt?: string;
}

