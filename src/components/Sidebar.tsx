import React, { useRef, useState } from 'react';
import { 
  LayoutDashboard, 
  KanbanSquare, 
  ListTodo,
  Zap, 
  Settings, 
  LogOut,
  Users as UsersIcon,
  Shield,
  Bell,
  Sparkles,
  Cloud,
  UserPlus,
  Pin,
  PinOff,
  PanelLeftClose,
  Camera,
  Loader2,
  FileSpreadsheet
} from 'lucide-react';
import { ViewType, User } from '../types';
import { cn } from '../utils';
import { getUserAvatarUrl, processAvatarFile } from '../utils/avatarUploader';

interface SidebarProps {
  currentView: ViewType;
  onChangeView: (view: ViewType) => void;
  currentUser: User;
  onUpdateUser?: (user: User) => Promise<void> | void;
  onLogout?: () => void;
  onSwitchUser?: () => void;
  notificationsCount?: number;
  onClearNotifications?: () => void;
  pendingTasksCount?: number;
  onQuickNewLead?: () => void;
  onOpenExcelImport?: () => void;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onHide?: () => void;
}

export function Sidebar({ 
  currentView, 
  onChangeView, 
  currentUser, 
  onUpdateUser,
  onLogout, 
  notificationsCount = 0,
  onClearNotifications,
  pendingTasksCount = 0,
  onQuickNewLead,
  onOpenExcelImport,
  isPinned = false,
  onTogglePin,
  onHide
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const isAdmin =
    currentUser.role === 'admin' ||
    ['u0', 'u1', 'u5', 'u-1793901035519'].includes(currentUser.id) ||
    [
      'jasmelacosta@gmail.com',
      'lidermarketingonline@espaciosimportados.com.co',
      'lidermarketingunitec@gmail.com',
      'juandavid@espaciosimportados.com.co'
    ].includes((currentUser.email || '').toLowerCase());

  const menuItems: { id: ViewType; label: string; icon: React.ElementType; show: boolean; badge?: number }[] = [
    { id: 'dashboard', label: isAdmin ? 'Dashboard General' : 'Mi Rendimiento', icon: LayoutDashboard, show: true },
    { id: 'pipeline', label: isAdmin ? 'Pipeline Global' : 'Mi Pipeline', icon: KanbanSquare, show: true },
    { id: 'tasks', label: 'Tareas & Seguimiento', icon: ListTodo, show: true, badge: pendingTasksCount },
    { id: 'users', label: isAdmin ? 'Perfiles y Usuarios' : 'Mi Perfil y Foto', icon: UsersIcon, show: true },
    { id: 'templates', label: 'Mis Mensajes (Email/SMS)', icon: Zap, show: true },
    { id: 'automations', label: 'Automatizaciones', icon: Zap, show: isAdmin },
    { id: 'settings', label: 'Configuración', icon: Settings, show: isAdmin },
  ];

  const visibleMenuItems = menuItems.filter(item => item.show);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateUser) return;

    setUploadingAvatar(true);
    try {
      const compressedDataUrl = await processAvatarFile(file);
      await onUpdateUser({
        ...currentUser,
        avatarUrl: compressedDataUrl
      });
    } catch (err) {
      console.error('Error al actualizar foto de perfil:', err);
    } finally {
      setUploadingAvatar(false);
    }
  };

  return (
    <aside className="w-64 bg-slate-900 text-slate-300 h-screen flex flex-col flex-shrink-0 border-r border-slate-800 shadow-2xl">
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
        <div className="flex items-center gap-2 text-white font-bold text-base tracking-tight min-w-0">
          <span className="truncate">Saleinnovation</span>
          <div className="flex items-center gap-1 bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded text-[10px] font-medium border border-emerald-500/20 shrink-0" title="Sincronizado con Firestore">
            <Cloud size={11} />
          </div>
        </div>
        {/* Notification Bell + Auto-Hide / Pin Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button 
            onClick={onClearNotifications}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors relative cursor-pointer"
            title={notificationsCount > 0 ? `${notificationsCount} nuevas alertas. Haz clic para limpiar.` : "Sin alertas pendientes"}
          >
            <Bell size={16} />
            {notificationsCount > 0 && (
              <span className="absolute top-0 right-0 w-4 h-4 bg-rose-500 text-white text-[9px] font-extrabold rounded-full flex items-center justify-center">
                {notificationsCount}
              </span>
            )}
          </button>

          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              className={cn(
                "hidden md:flex p-1.5 rounded-lg transition-colors cursor-pointer",
                isPinned
                  ? "bg-blue-600/20 text-blue-400 hover:bg-blue-600/30"
                  : "hover:bg-slate-800 text-slate-400 hover:text-white"
              )}
              title={isPinned ? "Activar auto-ocultar menú lateral" : "Fijar menú lateral abierto"}
            >
              {isPinned ? <Pin size={15} /> : <PinOff size={15} />}
            </button>
          )}

          {onHide && !isPinned && (
            <button
              type="button"
              onClick={onHide}
              className="hidden md:flex p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Ocultar menú ahora"
            >
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Quick Action: New Client & Voice Control */}
      <div className="px-3 pt-4 pb-1 space-y-2">
        {onQuickNewLead && (
          <button
            onClick={onQuickNewLead}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-2.5 px-3 rounded-lg flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
          >
            <UserPlus size={15} />
            <span>+ Nuevo Cliente / Lead</span>
          </button>
        )}
        {onOpenExcelImport && (
          <button
            type="button"
            onClick={onOpenExcelImport}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 px-3 rounded-lg flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
          >
            <FileSpreadsheet size={15} />
            <span>Importar Excel (.xlsx)</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('nexus-voice-ui-control', { detail: { action: 'toggle_mic' } }))}
            className="bg-slate-800 hover:bg-blue-600 text-blue-300 hover:text-white border border-slate-700 text-[11px] font-semibold py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            title="Activar Micrófono de Control por Voz (Alt+V)"
          >
            <Sparkles size={13} />
            <span>Comando Voz</span>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('nexus-voice-ui-control', { detail: { action: 'open_manual' } }))}
            className="bg-slate-800 hover:bg-amber-600 text-amber-300 hover:text-white border border-slate-700 text-[11px] font-semibold py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            title="Abrir Manual y Leyenda de Comandos de Voz"
          >
            <Shield size={13} />
            <span>Manual Voz</span>
          </button>
        </div>
      </div>

      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto custom-scrollbar">
        <div className="px-3 flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
          <span>Menú Principal</span>
          <span className="hidden md:inline text-[10px] font-normal text-blue-400/90 normal-case">
            {isPinned ? 'Fijado' : 'Auto-ocultar'}
          </span>
        </div>
        {visibleMenuItems.map((item) => (
          <button
            key={item.id}
            onClick={() => onChangeView(item.id)}
            className={cn(
              "w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer",
              currentView === item.id 
                ? "bg-blue-600/20 text-blue-300 font-semibold border border-blue-500/20" 
                : "hover:bg-slate-800 hover:text-white"
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <item.icon size={18} className={currentView === item.id ? "text-blue-400 shrink-0" : "text-slate-400 shrink-0"} />
              <span className="truncate">{item.label}</span>
            </div>
            
            {item.badge && item.badge > 0 ? (
              <span className="bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums">
                {item.badge}
              </span>
            ) : null}
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleAvatarFileChange}
          className="hidden"
        />
        <div className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-slate-800/70 transition-colors">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingAvatar}
            className="relative w-10 h-10 rounded-full border border-slate-700 overflow-hidden shrink-0 group cursor-pointer"
            title="Haz clic para subir o cambiar tu foto de perfil"
          >
            <img 
              src={getUserAvatarUrl(currentUser)} 
              alt={currentUser.name} 
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <span className="absolute inset-0 bg-slate-950/65 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
              {uploadingAvatar ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
            </span>
          </button>
          <div
            onClick={() => onChangeView('users')}
            className="flex-1 min-w-0 cursor-pointer"
            title="Ir a Mi Perfil y Foto"
          >
            <p className="text-sm font-semibold text-white truncate">{currentUser.name}</p>
            <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
              {isAdmin ? <Shield size={10} className="text-blue-400"/> : null}
              {isAdmin ? 'Admin Master' : `@${currentUser.username || (currentUser.email || '').split('@')[0] || 'asesor'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingAvatar}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title="Subir mi foto de perfil"
          >
            {uploadingAvatar ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
          </button>
        </div>
        <button 
          type="button"
          className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-rose-400 hover:text-white bg-rose-500/10 hover:bg-rose-600 border border-rose-500/20 px-3 py-2 rounded-lg transition-colors cursor-pointer" 
          onClick={(e) => { 
            e.stopPropagation(); 
            onLogout?.(); 
          }}
          title="Cerrar sesión"
        >
          <LogOut size={14} />
          <span>Cerrar Sesión</span>
        </button>
      </div>
    </aside>
  );
}
