import React, { useState, useMemo, useRef, FormEvent } from 'react';
import { User, Role, Lead, Task, LeadStatus } from '../types';
import {
  Plus,
  Trash2,
  Mail,
  MapPin,
  Shield,
  Edit2,
  X,
  Key,
  Phone,
  Eye,
  EyeOff,
  Calendar,
  Briefcase,
  FileText,
  CheckCircle2,
  Clock,
  DollarSign,
  Search,
  Globe,
  ExternalLink,
  History,
  UserCheck,
  Lock,
  Camera,
  Upload,
  Copy,
  Download,
  Link2,
  Loader2,
  AtSign
} from 'lucide-react';
import {
  cn,
  formatCurrency,
  formatShortDate,
  DAY_OPTIONS,
  matchesLeadDateFilter,
  matchesLeadSearch,
  doesLeadBelongToAdvisor,
  doesTaskBelongToAdvisor
} from '../utils';
import { getUserAvatarUrl, processAvatarFile } from '../utils/avatarUploader';

interface UsersViewProps {
  users: User[];
  leads?: Lead[];
  tasks?: Task[];
  currentUser: User;
  onAddUser: (user: User) => Promise<void> | void;
  onUpdateUser: (user: User) => Promise<void> | void;
  onDeleteUser: (id: string) => Promise<void> | void;
  onOpenLead?: (lead: Lead) => void;
  onUpdateStatus?: (leadId: string, newStatus: LeadStatus) => void;
}

const MONTH_LABELS: Record<string, { label: string; order: number }> = {
  '01': { label: 'Enero 2026', order: 1 },
  '02': { label: 'Febrero 2026', order: 2 },
  '03': { label: 'Marzo 2026', order: 3 },
  '04': { label: 'Abril 2026', order: 4 },
  '05': { label: 'Mayo 2026', order: 5 },
  '06': { label: 'Junio 2026', order: 6 },
  '07': { label: 'Julio 2026', order: 7 },
  '08': { label: 'Agosto 2026', order: 8 },
  '09': { label: 'Septiembre 2026', order: 9 },
  '10': { label: 'Octubre 2026', order: 10 },
  '11': { label: 'Noviembre 2026', order: 11 },
  '12': { label: 'Diciembre 2026', order: 12 }
};

const ENGLISH_MONTH_TO_NUM: Record<string, string> = {
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  may: '05',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12'
};

const STATUS_BADGE: Record<LeadStatus, { label: string; color: string }> = {
  no_contactado: { label: 'No Contactado', color: 'bg-slate-100 text-slate-700 border-slate-300' },
  contactado: { label: 'Contactado', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  cotizacion: { label: 'En Cotización / Proforma', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  cerrado: { label: 'Venta Cerrada', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  perdido: { label: 'Perdido', color: 'bg-rose-50 text-rose-700 border-rose-200' }
};

function getLeadMonthKey(lead: Lead): string {
  const det = lead.detalles || '';
  const mesMatch = det.match(/Mes:\s*([A-Za-z]+)/i);
  if (mesMatch && mesMatch[1]) {
    const num = ENGLISH_MONTH_TO_NUM[mesMatch[1].toLowerCase().trim()];
    if (num) return num;
  }
  const hist = Array.isArray(lead.historial) ? lead.historial : [];
  if (hist.length > 0) {
    const sorted = [...hist].sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
    const ts = sorted[0]?.timestamp || '';
    if (ts.length >= 7) {
      const m = ts.slice(5, 7);
      if (MONTH_LABELS[m]) return m;
    }
  }
  if (lead.lastContacted && lead.lastContacted.length >= 7) {
    const m = lead.lastContacted.slice(5, 7);
    if (MONTH_LABELS[m]) return m;
  }
  return '07';
}

export function UsersView({
  users,
  leads = [],
  tasks = [],
  currentUser,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onOpenLead,
  onUpdateStatus
}: UsersViewProps) {
  const isAdmin =
    currentUser.role === 'admin' ||
    ['u0', 'u1', 'u5', 'u-1793901035519'].includes(currentUser.id) ||
    [
      'jasmelacosta@gmail.com',
      'lidermarketingonline@espaciosimportados.com.co',
      'lidermarketingunitec@gmail.com',
      'juandavid@espaciosimportados.com.co'
    ].includes((currentUser.email || '').toLowerCase());

  const [selectedProfileId, setSelectedProfileId] = useState<string>(() => {
    return currentUser.id;
  });

  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [showAllPasswords, setShowAllPasswords] = useState<boolean>(false);
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);

  // Self-service & Admin avatar upload states
  const profilePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [rowPhotoTargetUser, setRowPhotoTargetUser] = useState<User | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [photoFeedback, setPhotoFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showUrlInput, setShowUrlInput] = useState<boolean>(false);
  const [customPhotoUrl, setCustomPhotoUrl] = useState<string>('');

  const [formData, setFormData] = useState<Partial<User>>({
    username: '',
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'sales',
    country: 'Colombia',
    avatarUrl: ''
  });
  const [error, setError] = useState<string | null>(null);

  const activeProfileId = isAdmin ? selectedProfileId : currentUser.id;
  const activeProfileUser =
    users.find(u => u.id === activeProfileId) ||
    (activeProfileId === 'u6'
      ? {
          id: 'u6',
          username: 'alexander',
          name: 'Alexander',
          email: 'alexander@espaciosimportados.com.co',
          role: 'sales' as Role,
          country: 'Colombia',
          avatarUrl: 'https://i.pravatar.cc/150?u=alexander'
        }
      : currentUser);

  const canEditActiveProfilePhoto =
    activeProfileId !== 'all' && (activeProfileUser.id === currentUser.id || isAdmin);

  const getEffectiveUsername = (u: Partial<User>) =>
    (u.username || (u.email ? u.email.split('@')[0] : '') || '').trim().toLowerCase();

  // Filter leads and tasks strictly belonging to the selected profile's assigned scope
  const profileLeads = useMemo(() => {
    return leads.filter(l => {
      if (activeProfileId === 'all' && isAdmin) return true;
      return doesLeadBelongToAdvisor(l, activeProfileId, users);
    });
  }, [leads, activeProfileId, isAdmin, users]);

  const profileTasks = useMemo(() => {
    return tasks.filter(t => {
      if (activeProfileId === 'all' && isAdmin) return true;
      return doesTaskBelongToAdvisor(t, activeProfileId, leads, users);
    });
  }, [tasks, leads, activeProfileId, isAdmin, users]);

  // Month breakdown for the profile
  const monthBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    profileLeads.forEach(l => {
      const m = getLeadMonthKey(l);
      counts[m] = (counts[m] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([key, count]) => ({
        key,
        label: MONTH_LABELS[key]?.label || `Mes ${key}`,
        order: MONTH_LABELS[key]?.order || 99,
        count
      }))
      .sort((a, b) => a.order - b.order);
  }, [profileLeads]);

  // Country breakdown for the profile
  const countryBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    profileLeads.forEach(l => {
      const c = (l.pais || 'Colombia').trim() || 'Colombia';
      counts[c] = (counts[c] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [profileLeads]);

  // Filtered leads inside the profile timeline
  const filteredProfileLeads = useMemo(() => {
    return profileLeads.filter(l => {
      if (monthFilter !== 'all' && getLeadMonthKey(l) !== monthFilter && !matchesLeadDateFilter(l, monthFilter, 'all')) {
        return false;
      }
      if (dayFilter !== 'all' && !matchesLeadDateFilter(l, 'all', dayFilter)) {
        return false;
      }
      const c = (l.pais || 'Colombia').trim() || 'Colombia';
      if (countryFilter !== 'all' && c.toLowerCase() !== countryFilter.toLowerCase()) return false;
      if (statusFilter !== 'all' && l.estado !== statusFilter) return false;
      if (!matchesLeadSearch(l, searchQuery, users, tasks)) return false;
      return true;
    });
  }, [profileLeads, monthFilter, dayFilter, countryFilter, statusFilter, searchQuery, users, tasks]);

  const totalProfileValue = useMemo(
    () => profileLeads.reduce((sum, l) => sum + (Number(l.valorEstimado) || 0), 0),
    [profileLeads]
  );

  const totalNotesAndEvents = useMemo(
    () =>
      profileLeads.reduce(
        (sum, l) => sum + (Array.isArray(l.notas) ? l.notas.length : 0) + (Array.isArray(l.historial) ? l.historial.length : 0),
        0
      ),
    [profileLeads]
  );

  const togglePasswordVisibility = (id: string) => {
    setVisiblePasswords(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Handle direct profile photo upload (Self-Service for current user OR Admin for selected user)
  const handleProfilePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canEditActiveProfilePhoto) return;

    setUploadingPhoto(true);
    setPhotoFeedback(null);
    try {
      const compressedDataUrl = await processAvatarFile(file);
      await onUpdateUser({
        ...activeProfileUser,
        avatarUrl: compressedDataUrl
      });
      setPhotoFeedback({
        type: 'success',
        text:
          activeProfileUser.id === currentUser.id
            ? 'Tu foto de perfil se ha guardado y actualizado en todo el CRM.'
            : `Foto de perfil de ${activeProfileUser.name} actualizada exitosamente.`
      });
      setTimeout(() => setPhotoFeedback(null), 4000);
    } catch (err) {
      setPhotoFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir la imagen.'
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveCustomPhotoUrl = async () => {
    const trimmed = customPhotoUrl.trim();
    if (!trimmed || !canEditActiveProfilePhoto) return;
    setUploadingPhoto(true);
    setPhotoFeedback(null);
    try {
      await onUpdateUser({
        ...activeProfileUser,
        avatarUrl: trimmed
      });
      setShowUrlInput(false);
      setCustomPhotoUrl('');
      setPhotoFeedback({
        type: 'success',
        text: 'Enlace de foto de perfil guardado exitosamente.'
      });
      setTimeout(() => setPhotoFeedback(null), 4000);
    } catch {
      setPhotoFeedback({
        type: 'error',
        text: 'No se pudo guardar la URL de la foto.'
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRowPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !rowPhotoTargetUser) return;

    setUploadingPhoto(true);
    try {
      const compressedDataUrl = await processAvatarFile(file);
      await onUpdateUser({
        ...rowPhotoTargetUser,
        avatarUrl: compressedDataUrl
      });
      setPhotoFeedback({
        type: 'success',
        text: `Foto de ${rowPhotoTargetUser.name} actualizada.`
      });
      setTimeout(() => setPhotoFeedback(null), 3500);
    } catch (err) {
      setPhotoFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al subir foto.'
      });
    } finally {
      setRowPhotoTargetUser(null);
      setUploadingPhoto(false);
    }
  };

  const handleModalPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingPhoto(true);
    setError(null);
    try {
      const compressedDataUrl = await processAvatarFile(file);
      setFormData(prev => ({ ...prev, avatarUrl: compressedDataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar la imagen.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCopyCredentials = async (user: User) => {
    const pwd = user.password || (user.role === 'admin' ? 'admin123' : 'ventas123');
    const uname = getEffectiveUsername(user);
    const text = `Saleinnovation CRM — Credenciales de Acceso\nNombre: ${user.name}\nUsuario: ${uname}\nCorreo: ${user.email}${user.phone ? `\nTeléfono: ${user.phone}` : ''}\nContraseña: ${pwd}\nRol: ${user.role === 'admin' ? 'Administrador' : 'Usuario (Ventas)'}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUserId(user.id);
      setTimeout(() => setCopiedUserId(null), 2500);
    } catch {}
  };

  const handleExportCredentialsCSV = () => {
    const headers = ['ID', 'Nombre Completo', 'Usuario (Username)', 'Correo Electrónico', 'Teléfono', 'Contraseña', 'Rol', 'País', 'Clientes Asignados'];
    const escapeCell = (val: unknown) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
    const rows = users.map(u => {
      const pwd = u.password || (u.role === 'admin' ? 'admin123' : 'ventas123');
      const uname = getEffectiveUsername(u);
      const count = leads.filter(l => doesLeadBelongToAdvisor(l, u.id, users)).length;
      return [
        u.id,
        u.name,
        uname,
        u.email,
        u.phone || '',
        pwd,
        u.role === 'admin' ? 'Administrador Master' : 'Usuario / Ventas',
        u.country || 'Colombia',
        count
      ]
        .map(escapeCell)
        .join(',');
    });
    const csvContent = '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `credenciales_usuarios_crm_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const openNewUser = () => {
    setEditingUser(null);
    setFormData({
      username: '',
      name: '',
      email: '',
      phone: '',
      password: '',
      role: 'sales',
      country: 'Colombia',
      avatarUrl: ''
    });
    setError(null);
    setIsModalOpen(true);
  };

  const openEditUser = (user: User) => {
    setEditingUser(user);
    setFormData({
      ...user,
      username: getEffectiveUsername(user),
      password: user.password || (user.role === 'admin' ? 'admin123' : 'ventas123'),
      avatarUrl: user.avatarUrl || ''
    });
    setError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    if (!formData.name || !formData.email || !formData.password) {
      setError('Por favor completa nombre, correo y contraseña.');
      return;
    }

    const finalCountry = (formData.country || '').trim() || 'Colombia';
    const cleanEmail = formData.email.trim();
    const cleanUsername =
      (formData.username || '').trim().toLowerCase() ||
      cleanEmail.split('@')[0].toLowerCase();

    // Non-admins editing their own profile cannot escalate role to admin
    const safeRole: Role = isAdmin ? ((formData.role as Role) || 'sales') : currentUser.role;

    if (editingUser) {
      await onUpdateUser({
        ...editingUser,
        ...formData,
        email: cleanEmail,
        username: cleanUsername,
        country: finalCountry,
        role: safeRole,
        avatarUrl:
          (formData.avatarUrl || '').trim() ||
          editingUser.avatarUrl ||
          `https://i.pravatar.cc/150?u=${encodeURIComponent(cleanEmail.toLowerCase())}`
      } as User);
    } else if (isAdmin) {
      await onAddUser({
        ...formData,
        email: cleanEmail,
        username: cleanUsername,
        country: finalCountry,
        role: safeRole,
        id: `u-${Date.now()}`,
        avatarUrl:
          (formData.avatarUrl || '').trim() ||
          `https://i.pravatar.cc/150?u=${encodeURIComponent(cleanEmail.toLowerCase())}`,
        createdAt: new Date().toISOString()
      } as User);
    }
    setIsModalOpen(false);
  };

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-8">
      {/* Hidden file input for table row quick photo uploads */}
      <input
        ref={rowPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleRowPhotoUpload}
        className="hidden"
      />

      {/* Top Header & Access Control Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {isAdmin ? 'Perfiles del Equipo, Fotos, Credenciales y Registros' : `Mi Perfil, Foto y Memoria Anual — ${currentUser.name}`}
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 size={12} />
              Control Sincronizado en la Nube
            </span>
          </div>
          <p className="text-slate-500 text-sm mt-1">
            {isAdmin
              ? 'Como Administrador tienes el control total de todos los usuarios, sus credenciales, fotos de perfil y el 100% de sus clientes, notas y tareas.'
              : 'Personaliza tu propia foto de perfil en cualquier momento y consulta tu historial completo de clientes, cotizaciones, notas y tareas.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isAdmin && (
            <button
              type="button"
              onClick={() => openEditUser(currentUser)}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors shadow-2xs cursor-pointer"
            >
              <Edit2 size={15} className="text-blue-600" />
              Editar Mis Datos / Foto
            </button>
          )}
          {isAdmin && (
            <button
              id="btn-open-new-user"
              onClick={openNewUser}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors shadow-xs cursor-pointer"
            >
              <Plus size={16} />
              Nuevo Usuario
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner for Photo Upload */}
      {photoFeedback && (
        <div
          className={cn(
            'p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3',
            photoFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          )}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} className={photoFeedback.type === 'success' ? 'text-emerald-600' : 'text-rose-600'} />
            {photoFeedback.text}
          </span>
          <button
            type="button"
            onClick={() => setPhotoFeedback(null)}
            className="text-xs font-bold underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Admin Advisor Profile Switcher — Includes ALL Users dynamically */}
      {isAdmin && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <UserCheck size={14} className="text-blue-600" />
              Control de Administrador — Seleccionar Usuario para auditar todos sus registros ({users.length} usuarios):
            </span>
            <span className="text-xs text-slate-500">
              Administradores controlan <strong>todos los usuarios y registros</strong> • Usuarios ven solo <strong>su propia gestión</strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
            <button
              type="button"
              onClick={() => {
                setSelectedProfileId('all');
                setMonthFilter('all');
                setCountryFilter('all');
              }}
              className={cn(
                'px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all cursor-pointer',
                activeProfileId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              )}
            >
              <span>Consolidado Todo el Equipo</span>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-extrabold',
                  activeProfileId === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                )}
              >
                {leads.length} leads
              </span>
            </button>

            {users.map(u => {
              const isSelected = activeProfileId === u.id;
              const uLeadsCount = leads.filter(l => doesLeadBelongToAdvisor(l, u.id, users)).length;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setSelectedProfileId(u.id);
                    setMonthFilter('all');
                    setCountryFilter('all');
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all cursor-pointer',
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50/60 hover:border-blue-200'
                  )}
                >
                  <img
                    src={getUserAvatarUrl(u)}
                    alt={u.name}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-white/40 shrink-0"
                  />
                  <span className="truncate max-w-[165px]">{u.name}</span>
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-full text-[10px] font-extrabold',
                      isSelected ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'
                    )}
                  >
                    {uLeadsCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* EXPEDIENTE, FOTO DE PERFIL Y MEMORIA ANUAL */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Profile Header Card */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 p-6 text-white">
          <input
            ref={profilePhotoInputRef}
            type="file"
            accept="image/*"
            onChange={handleProfilePhotoUpload}
            className="hidden"
          />

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              {/* Interactive Profile Picture with Self-Service Upload */}
              <div className="flex items-center gap-4">
                <div className="relative group shrink-0">
                  <img
                    src={getUserAvatarUrl(activeProfileUser)}
                    alt={activeProfileUser.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-2xl border-2 border-blue-400/50 object-cover shadow-lg bg-slate-800"
                  />
                  {canEditActiveProfilePhoto && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => profilePhotoInputRef.current?.click()}
                      className="absolute inset-0 rounded-2xl bg-slate-950/65 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-1 text-[10px] font-bold text-white transition-opacity cursor-pointer"
                      title="Subir o cambiar foto de perfil"
                    >
                      {uploadingPhoto ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
                      <span>Cambiar</span>
                    </button>
                  )}
                </div>

                <div className="sm:hidden">
                  {canEditActiveProfilePhoto && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => profilePhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-sm cursor-pointer"
                    >
                      {uploadingPhoto ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                      <span>Subir Mi Foto</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-white">
                    {activeProfileId === 'all'
                      ? 'Expediente Global del Equipo Comercial'
                      : activeProfileUser.name}
                  </h2>
                  {activeProfileId !== 'all' && (
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/10 text-sky-200 border border-white/15">
                      @{getEffectiveUsername(activeProfileUser)}
                    </span>
                  )}
                  <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-blue-500/30 text-blue-200 border border-blue-400/30">
                    {activeProfileId === 'all'
                      ? 'Control Global'
                      : activeProfileUser.role === 'admin'
                      ? 'Administrador Master'
                      : 'Usuario / Asesor Comercial'}
                  </span>
                </div>

                {activeProfileId !== 'all' && (
                  <p className="text-xs text-slate-300 flex flex-wrap items-center gap-3">
                    <span className="flex items-center gap-1">
                      <Mail size={12} className="text-blue-400" />
                      {activeProfileUser.email}
                    </span>
                    {activeProfileUser.phone && (
                      <>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Phone size={12} className="text-sky-400" />
                          {activeProfileUser.phone}
                        </span>
                      </>
                    )}
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Globe size={12} className="text-emerald-400" />
                      Mercados: {countryBreakdown.map(([c, cnt]) => `${c} (${cnt})`).join(', ') || activeProfileUser.country || 'Colombia'}
                    </span>
                  </p>
                )}

                {/* Self-Service Profile Photo Action Buttons */}
                {canEditActiveProfilePhoto && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => profilePhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {uploadingPhoto ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                      <span>
                        {activeProfileUser.id === currentUser.id ? 'Subir / Cambiar Mi Foto de Perfil' : 'Cambiar Foto de este Usuario'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowUrlInput(prev => !prev);
                        setCustomPhotoUrl('');
                      }}
                      className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      <Link2 size={13} />
                      <span>Usar URL de Imagen</span>
                    </button>
                  </div>
                )}

                {showUrlInput && canEditActiveProfilePhoto && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 max-w-md">
                    <input
                      type="url"
                      value={customPhotoUrl}
                      onChange={e => setCustomPhotoUrl(e.target.value)}
                      placeholder="https://ejemplo.com/mi-foto.jpg"
                      className="flex-1 min-w-[200px] bg-slate-900/80 border border-slate-600 focus:border-blue-400 rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCustomPhotoUrl}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Guardar Foto
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUrlInput(false)}
                      className="text-xs text-slate-300 hover:text-white px-2 py-1 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Key Annual KPIs in Profile */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl px-4 py-2.5">
                <div className="text-[11px] text-slate-300 font-medium">Clientes Asignados</div>
                <div className="text-xl font-extrabold text-white mt-0.5">{profileLeads.length}</div>
              </div>
              <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl px-4 py-2.5">
                <div className="text-[11px] text-slate-300 font-medium">Proformas / Valor</div>
                <div className="text-lg font-extrabold text-emerald-300 mt-0.5">{formatCurrency(totalProfileValue)}</div>
              </div>
              <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl px-4 py-2.5">
                <div className="text-[11px] text-slate-300 font-medium">Tareas Asignadas</div>
                <div className="text-xl font-extrabold text-amber-300 mt-0.5">{profileTasks.length}</div>
              </div>
              <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl px-4 py-2.5">
                <div className="text-[11px] text-slate-300 font-medium">Notas & Eventos</div>
                <div className="text-xl font-extrabold text-sky-300 mt-0.5">{totalNotesAndEvents}</div>
              </div>
            </div>
          </div>

          {/* Month-by-Month Navigation */}
          <div className="mt-6 pt-4 border-t border-white/10">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-300 mb-2.5 flex items-center gap-1.5">
              <Calendar size={13} />
              Memoria Cronológica de Todo el Año por Mes de Gestión / Visita:
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setMonthFilter('all')}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border',
                  monthFilter === 'all'
                    ? 'bg-white text-slate-900 border-white shadow-xs'
                    : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/20'
                )}
              >
                Todo el Año ({profileLeads.length})
              </button>
              {monthBreakdown.map(m => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMonthFilter(monthFilter === m.key ? 'all' : m.key)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5',
                    monthFilter === m.key
                      ? 'bg-blue-600 text-white border-blue-400 shadow-xs'
                      : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/20'
                  )}
                >
                  <span>{m.label}</span>
                  <span className="px-1.5 py-0.2 rounded bg-black/25 text-[10px] font-mono">{m.count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filters Bar: Country, Status & Search */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Country Quick Filters */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
              <span className="text-xs font-bold text-slate-600 shrink-0 mr-1 flex items-center gap-1">
                <MapPin size={13} className="text-blue-600" />
                País:
              </span>
              <button
                type="button"
                onClick={() => setCountryFilter('all')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0',
                  countryFilter === 'all'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                )}
              >
                Todos ({profileLeads.length})
              </button>
              {countryBreakdown.map(([cName, cCount]) => (
                <button
                  key={cName}
                  type="button"
                  onClick={() => setCountryFilter(countryFilter === cName ? 'all' : cName)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0',
                    countryFilter === cName
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  )}
                >
                  {cName} ({cCount})
                </button>
              ))}
            </div>

            {/* Search, Day & Status filter */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar por día"
                value={dayFilter}
                onChange={e => setDayFilter(e.target.value)}
                className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="all">Todos los Días</option>
                {DAY_OPTIONS.map(d => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="text-xs font-semibold bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="all">Todos los estados</option>
                <option value="no_contactado">No Contactado ({profileLeads.filter(l => l.estado === 'no_contactado').length})</option>
                <option value="contactado">Contactado ({profileLeads.filter(l => l.estado === 'contactado').length})</option>
                <option value="cotizacion">En Cotización ({profileLeads.filter(l => l.estado === 'cotizacion').length})</option>
                <option value="cerrado">Venta Cerrada ({profileLeads.filter(l => l.estado === 'cerrado').length})</option>
                <option value="perdido">Perdido ({profileLeads.filter(l => l.estado === 'perdido').length})</option>
              </select>

              <div className="relative flex-1 sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar cliente, visita, nota, ciudad..."
                  className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Limpiar búsqueda"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Full-Year Profile Client & Activity Cards */}
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Briefcase size={16} className="text-blue-600" />
              <span>
                Registros en el Perfil de {activeProfileId === 'all' ? 'Todo el Equipo' : activeProfileUser.name} ({filteredProfileLeads.length}{' '}
                de {profileLeads.length} clientes)
              </span>
            </h3>
          </div>

          {filteredProfileLeads.length === 0 ? (
            <div className="p-10 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-sm text-slate-500">
              No se encontraron registros asignados con los filtros actuales.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[760px] overflow-y-auto pr-1 custom-scrollbar">
              {filteredProfileLeads.map(lead => {
                const mKey = getLeadMonthKey(lead);
                const mLabel = MONTH_LABELS[mKey]?.label || `Mes ${mKey}`;
                const st = STATUS_BADGE[lead.estado] || STATUS_BADGE.contactado;
                const leadNotes = Array.isArray(lead.notas) ? lead.notas : [];
                const leadHist = Array.isArray(lead.historial) ? lead.historial : [];
                const leadTasks = profileTasks.filter(t => String(t.leadId) === String(lead.id));

                return (
                  <div
                    key={lead.id}
                    className="border border-slate-200 rounded-xl p-4 hover:border-blue-300 hover:shadow-sm transition-all bg-white flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-2.5">
                      {/* Card Top Row */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900">
                              {lead.nombre} {lead.apellido}
                            </span>
                            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                              {lead.empresa || 'Particular'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                              <MapPin size={11} className="text-blue-500" />
                              {lead.pais || 'Colombia'}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-700 bg-blue-50/70 px-2 py-0.5 rounded">
                              <Calendar size={11} />
                              {mLabel}
                            </span>
                            {Number(lead.valorEstimado) > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                <DollarSign size={11} />
                                {formatCurrency(lead.valorEstimado)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Direct Status Selector or Badge */}
                        <div className="shrink-0">
                          {onUpdateStatus ? (
                            <select
                              value={lead.estado}
                              onChange={e => onUpdateStatus(String(lead.id), e.target.value as LeadStatus)}
                              className={cn(
                                'text-[11px] font-bold px-2.5 py-1 rounded-lg border outline-none cursor-pointer',
                                st.color
                              )}
                            >
                              <option value="no_contactado">No Contactado</option>
                              <option value="contactado">Contactado</option>
                              <option value="cotizacion">En Cotización</option>
                              <option value="cerrado">Venta Cerrada</option>
                              <option value="perdido">Perdido</option>
                            </select>
                          ) : (
                            <span className={cn('text-[11px] font-bold px-2.5 py-1 rounded-lg border', st.color)}>
                              {st.label}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Commercial Visit & Management Details */}
                      {lead.detalles && (
                        <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 text-xs text-slate-700 leading-relaxed">
                          <span className="font-bold text-slate-900 block mb-0.5 text-[11px] uppercase tracking-wide">
                            Ficha de Gestión / Visita Comercial:
                          </span>
                          {lead.detalles}
                        </div>
                      )}

                      {/* Notes in Memory */}
                      {leadNotes.length > 0 && (
                        <div className="bg-blue-50/40 border border-blue-100 rounded-lg p-2.5 space-y-1.5">
                          <div className="text-[10px] font-bold uppercase text-blue-800 flex items-center gap-1">
                            <FileText size={11} />
                            Notas y Seguimiento en Memoria ({leadNotes.length}):
                          </div>
                          {leadNotes.slice(0, 3).map(n => (
                            <div key={n.id} className="text-xs text-slate-700 border-l-2 border-blue-400 pl-2 py-0.5">
                              <p className="leading-snug">{n.content}</p>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {n.timestamp ? (formatShortDate(n.timestamp) || n.timestamp) : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Pending / Completed Tasks for this Lead */}
                      {leadTasks.length > 0 && (
                        <div className="bg-amber-50/60 border border-amber-200/80 rounded-lg px-2.5 py-1.5 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-medium truncate">
                            <Clock size={12} className="text-amber-600 shrink-0" />
                            <span className="truncate">{leadTasks[0].title}</span>
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 shrink-0">
                            {leadTasks[0].completed ? 'Completada' : `Vence: ${leadTasks[0].dueDate || 'Sin fecha'}`}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Footer: History Count & Open Lead Modal Button */}
                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <History size={12} className="text-slate-400" />
                        {leadHist.length} eventos en bitácora
                      </span>
                      {onOpenLead && (
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                          <span>Abrir Ficha / Editar Cliente</span>
                          <ExternalLink size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ADMIN-ONLY: CREDENTIALS, USERNAMES, PHOTOS & USER ROLES TABLE */}
      {isAdmin ? (
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/60">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield size={18} className="text-blue-600" />
                Control de Usuarios, Nombres de Usuario, Fotos y Contraseñas ({users.length} cuentas)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Los Administradores tienen control total sobre todos los usuarios y sus registros. Cada usuario puede subir su propia foto de perfil.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowAllPasswords(prev => !prev)}
                className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {showAllPasswords ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showAllPasswords ? 'Ocultar Contraseñas' : 'Mostrar Todas las Contraseñas'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCredentialsCSV}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <Download size={14} />
                <span>Exportar Credenciales CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 uppercase font-semibold text-xs border-b border-slate-200">
                <tr>
                  <th className="px-5 py-4">Foto y Nombre</th>
                  <th className="px-5 py-4">Usuario / Contacto</th>
                  <th className="px-5 py-4">Contraseña</th>
                  <th className="px-5 py-4">Nivel de Acceso</th>
                  <th className="px-5 py-4">Control de Registros</th>
                  <th className="px-5 py-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map(user => {
                  const pwd = user.password || (user.role === 'admin' ? 'admin123' : 'ventas123');
                  const uname = getEffectiveUsername(user);
                  const isPwdVisible = showAllPasswords || Boolean(visiblePasswords[user.id]);
                  const userLeadsCount = leads.filter(l => doesLeadBelongToAdvisor(l, user.id, users)).length;

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/70 transition-colors group">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setRowPhotoTargetUser(user);
                              rowPhotoInputRef.current?.click();
                            }}
                            className="relative w-11 h-11 rounded-full border border-slate-200 overflow-hidden shrink-0 group/avatar cursor-pointer"
                            title={`Cambiar foto de ${user.name}`}
                          >
                            <img
                              src={getUserAvatarUrl(user)}
                              alt={user.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover/avatar:opacity-100 flex items-center justify-center text-white transition-opacity">
                              <Camera size={13} />
                            </span>
                          </button>
                          <div>
                            <div className="font-semibold text-slate-900">{user.name}</div>
                            <div className="text-[11px] text-slate-400">{user.country || 'Colombia'}</div>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-1 bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-md font-mono text-xs font-bold">
                            <AtSign size={11} className="text-blue-600" />
                            <span>{uname}</span>
                          </div>
                          <div className="text-slate-600 flex items-center gap-1 text-xs">
                            <Mail size={12} className="text-slate-400 shrink-0" />
                            <span className="truncate max-w-[240px]">{user.email}</span>
                          </div>
                          {user.phone && (
                            <div className="text-slate-500 flex items-center gap-1 text-xs">
                              <Phone size={12} className="text-slate-400 shrink-0" />
                              <span>{user.phone}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="inline-flex items-center gap-2 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-800">
                          <Key size={12} className="text-slate-400" />
                          <span>{isPwdVisible ? pwd : '••••••••••'}</span>
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility(user.id)}
                            className="text-slate-400 hover:text-blue-600 cursor-pointer ml-1"
                            title={isPwdVisible ? 'Ocultar contraseña' : 'Ver contraseña'}
                          >
                            {isPwdVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={cn(
                            'px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 w-fit',
                            user.role === 'admin' ? 'bg-blue-100 text-blue-800' : 'bg-sky-100 text-sky-800'
                          )}
                        >
                          {user.role === 'admin' ? <Shield size={12} /> : <Lock size={12} />}
                          {user.role === 'admin' ? 'Administrador (Control Total)' : 'Usuario (Solo sus registros)'}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProfileId(user.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          Auditar ({userLeadsCount} leads)
                        </button>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyCredentials(user)}
                            className={cn(
                              'px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer border',
                              copiedUserId === user.id
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-white text-slate-600 hover:text-blue-600 border-slate-200 hover:border-blue-200'
                            )}
                            title="Copiar usuario y contraseña"
                          >
                            {copiedUserId === user.id ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                            <span>{copiedUserId === user.id ? 'Copiado' : 'Copiar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditUser(user)}
                            className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Editar usuario, foto, rol y contraseña"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setUserToDelete(user)}
                            className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Eliminar usuario"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Modal for Editing Own Profile / Photo (All Users) OR Creating/Editing Any User (Admins) */}
      {isModalOpen && (isAdmin || editingUser?.id === currentUser.id) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsModalOpen(false)} />
          <form onSubmit={handleSave} className="relative bg-white w-full max-w-lg rounded-2xl shadow-xl p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h2 className="text-lg font-bold text-slate-800">
                {editingUser
                  ? editingUser.id === currentUser.id && !isAdmin
                    ? 'Editar Mi Perfil y Foto'
                    : 'Editar Usuario, Foto y Credenciales'
                  : 'Nuevo Usuario'}
              </h2>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              {/* Profile Photo Picker inside Modal */}
              <div className="flex items-center gap-4 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <input
                  ref={modalPhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleModalPhotoUpload}
                  className="hidden"
                />
                <img
                  src={
                    formData.avatarUrl && formData.avatarUrl.trim()
                      ? formData.avatarUrl
                      : getUserAvatarUrl(formData)
                  }
                  alt={formData.name || 'Avatar'}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-2xl object-cover border border-slate-300 bg-white shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs font-bold text-slate-800">Foto de Perfil</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => modalPhotoInputRef.current?.click()}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      {uploadingPhoto ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                      <span>Subir Imagen</span>
                    </button>
                    {formData.avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, avatarUrl: '' })}
                        className="text-xs font-semibold text-slate-500 hover:text-rose-600 px-2 py-1 cursor-pointer"
                      >
                        Restablecer
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Nombre Completo *</label>
                <input
                  id="user-input-name"
                  type="text"
                  required
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                  value={formData.name || ''}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Nombre de Usuario (Login) *</label>
                  <input
                    id="user-input-username"
                    type="text"
                    placeholder="Ej: jmoncada"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono outline-none focus:border-blue-500"
                    value={formData.username || ''}
                    onChange={e => setFormData({ ...formData, username: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Contraseña *</label>
                  <input
                    type="text"
                    required
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 font-mono"
                    value={formData.password || ''}
                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Correo Electrónico *</label>
                <input
                  id="user-input-email"
                  type="email"
                  required
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                  value={formData.email || ''}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Teléfono</label>
                  <input
                    type="text"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    value={formData.phone || ''}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">País / Región</label>
                  <input
                    id="user-input-country"
                    type="text"
                    placeholder="Ej: Colombia"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    value={formData.country || ''}
                    onChange={e => setFormData({ ...formData, country: e.target.value })}
                  />
                </div>
              </div>

              {isAdmin && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Rol de Acceso</label>
                  <select
                    id="user-select-role"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500 bg-white"
                    value={formData.role}
                    onChange={e => setFormData({ ...formData, role: e.target.value as Role })}
                  >
                    <option value="sales">Usuario / Ventas (Acceso exclusivo a sus propios registros)</option>
                    <option value="admin">Administrador Master (Control total de usuarios y registros)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex justify-end gap-3 items-center">
              {error && <span className="text-red-500 text-xs font-medium mr-auto">{error}</span>}
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-slate-600 text-sm font-medium hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                id="btn-submit-user"
                type="submit"
                className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete User Modal */}
      {userToDelete && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setUserToDelete(null)} />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Eliminar Usuario</h3>
                <p className="text-xs text-slate-600 mt-1">
                  ¿Estás seguro de que deseas eliminar al usuario{' '}
                  <span className="font-semibold text-slate-900">{userToDelete.name}</span> ({userToDelete.email})?
                </p>
                <p className="text-[11px] text-rose-600 mt-1">Los clientes y la memoria anual nunca se eliminan.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteUser(userToDelete.id);
                  setUserToDelete(null);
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
    </div>
  );
}
