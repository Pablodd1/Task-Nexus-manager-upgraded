import { useEffect, useMemo, useState } from 'react';
import {
  X,
  Scale,
  Users,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  ArrowRight,
  Database,
  FileSpreadsheet,
  UserPlus
} from 'lucide-react';
import { Lead, User } from '../types';
import {
  computeEqualDistributionPlan,
  DistributionMode,
  getDefaultEligibleStaffIds,
  isDemoTemplateAccount,
  isLeadChecked,
  isPseudoSystemAccount
} from '../utils/leadEqualDistribution';
import { computeExcelDelegationRestorePlan } from '../utils/unitecExcelImporter';
import { cn, doesLeadBelongToAdvisor } from '../utils';

interface EqualDistributionModalProps {
  isOpen: boolean;
  onClose: () => void;
  leads: Lead[];
  users: User[];
  currentUser: User;
  onApplyReassignment: (
    assignments: { leadId: string; toOwnerId: string; toOwnerName: string }[],
    actorName: string,
    onProgress?: (completed: number, total: number) => void,
    usersToCreate?: User[]
  ) => Promise<void>;
  onCreateSafetyBackup?: () => Promise<void>;
}

export function EqualDistributionModal({
  isOpen,
  onClose,
  leads,
  users,
  currentUser,
  onApplyReassignment,
  onCreateSafetyBackup
}: EqualDistributionModalProps) {
  const excelRestorePlan = useMemo(
    () => computeExcelDelegationRestorePlan(leads, users),
    [leads, users]
  );

  const hasPendingExcelRestore =
    excelRestorePlan.assignments.length > 0 || excelRestorePlan.usersToCreate.length > 0;

  const [activeTab, setActiveTab] = useState<'excel_delegation' | 'equal_split'>(() =>
    hasPendingExcelRestore ? 'excel_delegation' : 'equal_split'
  );
  const [includeAdmins, setIncludeAdmins] = useState<boolean>(false);
  const [scope, setScope] = useState<'all' | 'unitec_only'>('all');
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>(() =>
    getDefaultEligibleStaffIds(users, false)
  );
  const [mode, setMode] = useState<DistributionMode>('full_equal');
  const [createBackupFirst, setCreateBackupFirst] = useState<boolean>(true);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0
  });
  const [successSummary, setSuccessSummary] = useState<{
    kind: 'excel_delegation' | 'equal_split';
    movedCount: number;
    createdUsersCount: number;
    staffCount: number;
    minTarget: number;
    maxTarget: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedStaffIds(getDefaultEligibleStaffIds(users, includeAdmins));
      setActiveTab(hasPendingExcelRestore ? 'excel_delegation' : 'equal_split');
      setSuccessSummary(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  const unitecLeadsCount = useMemo(
    () => leads.filter(l => String(l.id).startsWith('unitec-co-') || Boolean(l.segmentoCliente)).length,
    [leads]
  );

  const scopedLeads = useMemo(() => {
    if (scope === 'unitec_only') {
      return leads.filter(l => String(l.id).startsWith('unitec-co-') || Boolean(l.segmentoCliente));
    }
    return leads;
  }, [leads, scope]);

  // Sync valid selected IDs against current users
  const validSelectedIds = useMemo(() => {
    const validUserIds = new Set(users.map(u => u.id));
    return selectedStaffIds.filter(id => validUserIds.has(id));
  }, [selectedStaffIds, users]);

  const plan = useMemo(
    () =>
      computeEqualDistributionPlan({
        leads: scopedLeads,
        users,
        selectedStaffIds: validSelectedIds,
        mode
      }),
    [scopedLeads, users, validSelectedIds, mode]
  );

  const totalCheckedOverall = useMemo(
    () => scopedLeads.filter(l => isLeadChecked(l)).length,
    [scopedLeads]
  );

  const demoAccountLeadCount = useMemo(() => {
    const demoUsers = users.filter(u => isDemoTemplateAccount(u));
    return leads.filter(l => demoUsers.some(du => doesLeadBelongToAdvisor(l, du.id, users))).length;
  }, [leads, users]);

  const sortedUsersForPicker = useMemo(() => {
    return [...users].sort((a, b) => {
      const pA = isPseudoSystemAccount(a) ? 2 : isDemoTemplateAccount(a) ? 1 : 0;
      const pB = isPseudoSystemAccount(b) ? 2 : isDemoTemplateAccount(b) ? 1 : 0;
      if (pA !== pB) return pA - pB;
      if (a.role !== b.role) return a.role === 'sales' ? -1 : 1;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [users]);

  if (!isOpen) return null;

  const toggleStaff = (userId: string) => {
    setSelectedStaffIds(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const applyPreset = (preset: 'sales_only' | 'all_real' | 'all_users') => {
    if (preset === 'sales_only') {
      setIncludeAdmins(false);
      setSelectedStaffIds(getDefaultEligibleStaffIds(users, false));
    } else if (preset === 'all_real') {
      setIncludeAdmins(true);
      setSelectedStaffIds(getDefaultEligibleStaffIds(users, true));
    } else {
      setIncludeAdmins(true);
      setSelectedStaffIds(users.map(u => u.id));
    }
  };

  const handleApplyExcelDelegation = async () => {
    if (excelRestorePlan.assignments.length === 0 && excelRestorePlan.usersToCreate.length === 0) {
      setSuccessSummary({
        kind: 'excel_delegation',
        movedCount: 0,
        createdUsersCount: 0,
        staffCount: excelRestorePlan.buckets.length,
        minTarget: 0,
        maxTarget: 0
      });
      return;
    }

    setErrorMsg(null);
    setIsApplying(true);
    setProgress({ completed: 0, total: Math.max(1, excelRestorePlan.assignments.length) });

    try {
      if (createBackupFirst && onCreateSafetyBackup) {
        try {
          await onCreateSafetyBackup();
        } catch (bkErr) {
          console.warn('Pre-restore backup warning:', bkErr);
        }
      }

      await onApplyReassignment(
        excelRestorePlan.assignments.map(a => ({
          leadId: a.leadId,
          toOwnerId: a.toOwnerId,
          toOwnerName: a.toOwnerName
        })),
        currentUser.name || 'Administrador',
        (completed, total) => setProgress({ completed, total }),
        excelRestorePlan.usersToCreate
      );

      setSuccessSummary({
        kind: 'excel_delegation',
        movedCount: excelRestorePlan.assignments.length,
        createdUsersCount: excelRestorePlan.usersToCreate.length,
        staffCount: excelRestorePlan.buckets.filter(b => !b.isUnassigned).length,
        minTarget: 0,
        maxTarget: 0
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error al restaurar la delegación del Excel en Firestore.'
      );
    } finally {
      setIsApplying(false);
    }
  };

  const handleConfirmDistribution = async () => {
    if (plan.selectedStaffCount === 0) {
      setErrorMsg('Selecciona al menos un miembro del equipo para distribuir los clientes.');
      return;
    }
    if (plan.assignments.length === 0) {
      setSuccessSummary({
        kind: 'equal_split',
        movedCount: 0,
        createdUsersCount: 0,
        staffCount: plan.selectedStaffCount,
        minTarget: plan.minTarget,
        maxTarget: plan.maxTarget
      });
      return;
    }

    setErrorMsg(null);
    setIsApplying(true);
    setProgress({ completed: 0, total: plan.assignments.length });

    try {
      if (createBackupFirst && onCreateSafetyBackup) {
        try {
          await onCreateSafetyBackup();
        } catch (bkErr) {
          console.warn('Pre-rebalance backup warning:', bkErr);
        }
      }

      await onApplyReassignment(
        plan.assignments.map(a => ({
          leadId: a.leadId,
          toOwnerId: a.toOwnerId,
          toOwnerName: a.toOwnerName
        })),
        currentUser.name || 'Administrador',
        (completed, total) => setProgress({ completed, total })
      );

      setSuccessSummary({
        kind: 'equal_split',
        movedCount: plan.assignments.length,
        createdUsersCount: 0,
        staffCount: plan.selectedStaffCount,
        minTarget: plan.minTarget,
        maxTarget: plan.maxTarget
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error al aplicar la distribución equitativa en Firestore.'
      );
    } finally {
      setIsApplying(false);
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
        onClick={() => !isApplying && onClose()}
      />

      <div className="relative bg-white w-full max-w-5xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              {activeTab === 'excel_delegation' ? <FileSpreadsheet size={20} /> : <Scale size={20} />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Delegación por Vendedor Excel y Reparto de Cartera
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Asigna cada cliente a su vendedor original del Excel (creando usuarios faltantes) o equilibra la cartera entre asesores activos.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isApplying}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
            title="Cerrar"
          >
            <X size={20} />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        {!successSummary && (
          <div className="px-6 pt-3 pb-0 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isApplying}
              onClick={() => setActiveTab('excel_delegation')}
              className={cn(
                'px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 cursor-pointer -mb-px',
                activeTab === 'excel_delegation'
                  ? 'border-emerald-600 text-emerald-800 bg-white rounded-t-lg'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              )}
            >
              <FileSpreadsheet size={15} />
              <span>1. Delegación Original del Excel (Por Vendedor + Crear Usuarios)</span>
              {excelRestorePlan.assignments.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px]">
                  {excelRestorePlan.assignments.length.toLocaleString('es-CO')}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={isApplying}
              onClick={() => setActiveTab('equal_split')}
              className={cn(
                'px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-2 cursor-pointer -mb-px',
                activeTab === 'equal_split'
                  ? 'border-indigo-600 text-indigo-800 bg-white rounded-t-lg'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              )}
            >
              <Scale size={15} />
              <span>2. Reparto Equitativo entre Equipo</span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/50">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2.5">
              <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successSummary ? (
            <div className="bg-white rounded-2xl border border-emerald-200 p-8 text-center space-y-4 max-w-xl mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 size={30} />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-slate-900">
                  {successSummary.kind === 'excel_delegation'
                    ? 'Delegación Histórica del Excel Aplicada en Firestore'
                    : 'Cartera Equilibrada Exitosamente en Firestore'}
                </h3>
                <p className="text-sm text-slate-600">
                  {successSummary.kind === 'excel_delegation' ? (
                    <>
                      Se crearon{' '}
                      <strong className="font-mono tabular-nums text-slate-900">
                        {successSummary.createdUsersCount}
                      </strong>{' '}
                      usuarios nuevos del Excel y se asignaron{' '}
                      <strong className="font-mono tabular-nums text-slate-900">
                        {successSummary.movedCount.toLocaleString('es-CO')}
                      </strong>{' '}
                      clientes a su vendedor original correspondiente (más la carpeta Sin Vendedor para reasignación).
                    </>
                  ) : successSummary.movedCount > 0 ? (
                    <>
                      Se reasignaron{' '}
                      <strong className="font-mono tabular-nums text-slate-900">
                        {successSummary.movedCount.toLocaleString('es-CO')}
                      </strong>{' '}
                      clientes (y sus tareas vinculadas) entre{' '}
                      <strong className="font-mono tabular-nums text-slate-900">
                        {successSummary.staffCount}
                      </strong>{' '}
                      miembros del equipo.
                    </>
                  ) : (
                    <>La cartera ya se encontraba equilibrada entre los miembros seleccionados.</>
                  )}
                </p>
                {successSummary.kind === 'equal_split' && (
                  <p className="text-xs text-emerald-700 font-semibold font-mono tabular-nums pt-1">
                    Cuota exacta resultante:{' '}
                    {successSummary.minTarget === successSummary.maxTarget
                      ? `${successSummary.minTarget} clientes por persona`
                      : `${successSummary.minTarget} – ${successSummary.maxTarget} clientes por persona`}
                  </p>
                )}
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Volver al CRM y Revisar Cartera por Vendedor
                </button>
              </div>
            </div>
          ) : activeTab === 'excel_delegation' ? (
            <>
              {demoAccountLeadCount > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>{demoAccountLeadCount.toLocaleString('es-CO')} clientes</strong> están actualmente en cuentas demo (<strong>Juan Pérez</strong>). Cada registro conserva el nombre exacto de su vendedor original del Excel: al aplicar este paso, se crearán los <strong>{excelRestorePlan.usersToCreate.length} usuarios faltantes</strong>, se moverá cada cliente a su asesor histórico para que <strong>Nancy</strong> y <strong>Juan David</strong> vean toda la delegación por vendedor, y <strong>Juan Pérez</strong> quedará en <strong>0</strong>.
                  </div>
                </div>
              )}

              {/* Excel Restore Summary Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Clientes UNITEC Excel</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {excelRestorePlan.totalUnitecLeads.toLocaleString('es-CO')}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
                  <div className="text-[11px] font-medium text-emerald-700">Por Reasignar a Vendedor</div>
                  <div className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                    {excelRestorePlan.assignments.length.toLocaleString('es-CO')}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-indigo-200 p-3.5">
                  <div className="text-[11px] font-medium text-indigo-700">Usuarios Nuevos a Crear</div>
                  <div className="text-xl font-bold text-indigo-700 font-mono tabular-nums mt-0.5">
                    {excelRestorePlan.usersToCreate.length}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Vendedores Detectados</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {excelRestorePlan.buckets.filter(b => !b.isUnassigned).length}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-amber-200 p-3.5">
                  <div className="text-[11px] font-medium text-amber-700">Sin Vendedor (00_SIN)</div>
                  <div className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-0.5">
                    {excelRestorePlan.unassignedCount}
                  </div>
                </div>
              </div>

              {/* 24-Seller Historical Breakdown Table */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users size={15} className="text-emerald-600" />
                    <span className="text-xs font-bold text-slate-800">
                      Delegación Exacta por Vendedor según los Archivos Excel de UNITEC Colombia
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Contraseña por defecto para usuarios nuevos: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-700">Unitec2026</code>
                  </span>
                </div>

                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Vendedor / Código en Excel</th>
                        <th className="px-3.5 py-2.5 font-semibold">Usuario en CRM</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Total</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Activos</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">En riesgo</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Inactivos</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Sin compras</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">1 factura</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {excelRestorePlan.buckets.map(b => (
                        <tr key={b.bucketKey} className="hover:bg-slate-50/80">
                          <td className="px-3.5 py-2.5">
                            <div className="font-semibold text-slate-900">{b.sellerLabel}</div>
                            {b.proposedNewUser && (
                              <div className="text-[10px] text-slate-400 font-mono">
                                {b.proposedNewUser.email}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5">
                            {b.isUnassigned ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                <AlertTriangle size={12} />
                                Sin asignar (bandeja Sin Vendedor)
                              </span>
                            ) : b.willCreateUser ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                                <UserPlus size={12} />
                                Se creará usuario nuevo
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 size={12} />
                                Existente ({b.matchedUserName})
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                            {b.totalClients.toLocaleString('es-CO')}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {b.activos}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-amber-700">
                            {b.enRiesgo}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-rose-700">
                            {b.inactivos}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            {b.sinCompras}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-500">
                            {b.oneInvoiceCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <>
              {demoAccountLeadCount > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>{demoAccountLeadCount.toLocaleString('es-CO')} clientes</strong> están actualmente en cuentas demo (como <strong>Juan Pérez</strong>). Al aplicar este reparto, las cuentas demo y administradores desmarcados quedarán en <strong>0 clientes</strong> y toda la base pasará en partes iguales al equipo comercial activo.
                  </div>
                </div>
              )}

              {/* Summary Metrics Strip */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">
                    {scope === 'unitec_only' ? 'Base UNITEC en Alcance' : 'Total Clientes Activos'}
                  </div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {scopedLeads.length.toLocaleString('es-CO')}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Equipo Seleccionado</div>
                  <div className="text-xl font-bold text-indigo-700 font-mono tabular-nums mt-0.5">
                    {plan.selectedStaffCount} personas
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-emerald-200 p-3.5">
                  <div className="text-[11px] font-medium text-emerald-700">Cuota Exacta c/u</div>
                  <div className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                    {plan.selectedStaffCount > 0
                      ? plan.minTarget === plan.maxTarget
                        ? `${plan.minTarget}`
                        : `${plan.minTarget}–${plan.maxTarget}`
                      : '—'}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-amber-200 p-3.5">
                  <div className="text-[11px] font-medium text-amber-700">Desbalance Actual</div>
                  <div className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-0.5">
                    {plan.currentMin} – {plan.currentMax}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Revisados ✓ / Total</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {totalCheckedOverall.toLocaleString('es-CO')}
                    <span className="text-xs font-normal text-slate-400">
                      {' '}
                      / {scopedLeads.length.toLocaleString('es-CO')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Distribution Strategy & Scope Selector */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    1. Modo y Alcance del Reparto Equitativo
                  </div>
                  {unitecLeadsCount > 0 && unitecLeadsCount < leads.length && (
                    <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                      <button
                        type="button"
                        disabled={isApplying}
                        onClick={() => setScope('all')}
                        className={cn(
                          'px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
                          scope === 'all'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        Toda la cartera ({leads.length.toLocaleString('es-CO')})
                      </button>
                      <button
                        type="button"
                        disabled={isApplying}
                        onClick={() => setScope('unitec_only')}
                        className={cn(
                          'px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
                          scope === 'unitec_only'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        Solo UNITEC ({unitecLeadsCount.toLocaleString('es-CO')})
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {[
                    {
                      id: 'full_equal' as const,
                      title: 'Reparto 100% Equitativo (Recomendado)',
                      desc: 'Distribuye toda la cartera en partes iguales (±1) con mezcla justa de En riesgo, Inactivos, Activos y Sin compras para cada miembro del equipo.'
                    },
                    {
                      id: 'rebalance_surplus' as const,
                      title: 'Nivelar al Promedio (Conserva actuales)',
                      desc: 'Mantiene al máximo los clientes ya asignados (priorizando los ya revisados) y mueve solo excedentes, sin vendedor e inactivos hasta igualar el total.'
                    },
                    {
                      id: 'unassigned_and_inactive' as const,
                      title: 'Solo Sin Vendedor + No Seleccionados',
                      desc: `Deja intactos los clientes actuales del equipo seleccionado y reparte únicamente los ${plan.unassignedCurrentCount + plan.nonSelectedOwnersCurrentCount} clientes sin asignar o de códigos inactivos.`
                    }
                  ].map(opt => {
                    const active = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isApplying}
                        onClick={() => setMode(opt.id)}
                        className={cn(
                          'text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-1',
                          active
                            ? 'bg-indigo-50/70 border-indigo-500 ring-1 ring-indigo-500/30'
                            : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/70'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn('text-xs font-bold', active ? 'text-indigo-900' : 'text-slate-800')}>
                            {opt.title}
                          </span>
                          <span
                            className={cn(
                              'w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0',
                              active ? 'border-indigo-600' : 'border-slate-300'
                            )}
                          >
                            {active && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Staff Selection + Live Before/After Table */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users size={15} className="text-indigo-600" />
                    <span className="text-xs font-bold text-slate-800">
                      2. Selecciona el Equipo Activo y Revisa la Proyección Equitativa
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isApplying}
                      onClick={() => applyPreset('sales_only')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors',
                        !includeAdmins
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      Solo Asesores Comerciales
                    </button>
                    <button
                      type="button"
                      disabled={isApplying}
                      onClick={() => applyPreset('all_real')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors',
                        includeAdmins
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      )}
                    >
                      Asesores + Administradores
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="px-3.5 py-2.5 w-10">Incluir</th>
                        <th className="px-3.5 py-2.5 font-semibold">Miembro del Equipo</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Actual</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Nuevo (Igual)</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Cambio</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">En riesgo</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Inactivos</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Activos</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">1 compra</th>
                        <th className="px-3.5 py-2.5 font-semibold text-right">Revisados ✓</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedUsersForPicker.map(u => {
                        const isCheckedUser = validSelectedIds.includes(u.id);
                        const row = plan.perStaffPlan.find(r => r.user.id === u.id);
                        const isPseudo = isPseudoSystemAccount(u);
                        const isDemo = isDemoTemplateAccount(u);
                        const currentOwned = scopedLeads.filter(
                          l => doesLeadBelongToAdvisor(l, u.id, users)
                        ).length;
                        const targetCount = row ? row.targetCount : 0;
                        const delta = isCheckedUser ? (row ? row.delta : 0) : -currentOwned;

                        return (
                          <tr
                            key={u.id}
                            onClick={() => !isApplying && toggleStaff(u.id)}
                            className={cn(
                              'cursor-pointer transition-colors',
                              isCheckedUser ? 'bg-white hover:bg-indigo-50/30' : 'bg-slate-50/70 text-slate-400 hover:bg-slate-100/70'
                            )}
                          >
                            <td className="px-3.5 py-2.5" onClick={e => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isCheckedUser}
                                disabled={isApplying}
                                onChange={() => toggleStaff(u.id)}
                                className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                              />
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className={cn('font-semibold', isCheckedUser ? 'text-slate-900' : 'text-slate-500')}>
                                {u.name}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {isPseudo
                                  ? 'Código interno ERP (excluido · 0 clientes)'
                                  : isDemo
                                  ? 'Cuenta demo / plantilla (excluida · 0 clientes)'
                                  : u.role === 'admin'
                                  ? 'Administrador (excluido por defecto · 0 clientes)'
                                  : 'Asesor Comercial Activo'}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-medium">
                              {currentOwned.toLocaleString('es-CO')}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                              {isCheckedUser ? targetCount.toLocaleString('es-CO') : '0'}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums font-semibold">
                              <span
                                className={cn(
                                  delta > 0
                                    ? 'text-emerald-700'
                                    : delta < 0
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                                )}
                              >
                                {delta > 0 ? `+${delta}` : delta}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {row ? row.projectedEnRiesgo : 0}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-rose-700">
                              {row ? row.projectedInactivos : 0}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {row ? row.projectedActivos : 0}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {row ? row.projectedOneInvoice : 0}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {row ? `${row.checkedCount}/${row.targetCount}` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Safety Backup & Strict Task Sync Notice (shared across both tabs) */}
          {!successSummary && (
            <>
              <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createBackupFirst}
                    disabled={isApplying}
                    onChange={e => setCreateBackupFirst(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                  />
                  <Database size={14} className="text-indigo-600 shrink-0" />
                  <span>
                    Crear respaldo automático en Firestore antes de aplicar cambios (permite revertir en cualquier momento desde Configuración).
                  </span>
                </label>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 shrink-0">
                  <ShieldCheck size={14} />
                  Tareas vinculadas se sincronizan 1:1
                </span>
              </div>

              {/* Progress Bar */}
              {isApplying && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-indigo-900 font-mono tabular-nums">
                    <span className="flex items-center gap-2 font-sans">
                      <Loader2 size={14} className="animate-spin text-indigo-600" />
                      {activeTab === 'excel_delegation'
                        ? 'Creando usuarios faltantes y asignando clientes según Excel...'
                        : 'Aplicando distribución equitativa en Firestore...'}
                    </span>
                    <span>
                      {progress.completed.toLocaleString('es-CO')} /{' '}
                      {progress.total.toLocaleString('es-CO')} ({progressPct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-indigo-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-transform duration-150 origin-left"
                      style={{ transform: `scaleX(${progressPct / 100})` }}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!successSummary && (
          <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            {activeTab === 'excel_delegation' ? (
              <>
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  {excelRestorePlan.assignments.length > 0 || excelRestorePlan.usersToCreate.length > 0 ? (
                    <span>
                      Se crearán{' '}
                      <strong className="text-indigo-700">{excelRestorePlan.usersToCreate.length}</strong>{' '}
                      usuarios y se reasignarán{' '}
                      <strong className="text-emerald-700">
                        {excelRestorePlan.assignments.length.toLocaleString('es-CO')}
                      </strong>{' '}
                      clientes a su vendedor del Excel.
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-semibold">
                      ✓ Todos los clientes UNITEC ya están asignados a su vendedor original del Excel.
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={
                      isApplying ||
                      (excelRestorePlan.assignments.length === 0 &&
                        excelRestorePlan.usersToCreate.length === 0)
                    }
                    onClick={handleApplyExcelDelegation}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isApplying ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Aplicando...</span>
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet size={15} />
                        <span>
                          {excelRestorePlan.usersToCreate.length > 0
                            ? `Crear ${excelRestorePlan.usersToCreate.length} Usuarios y Asignar ${excelRestorePlan.assignments.length.toLocaleString('es-CO')} Clientes`
                            : `Restaurar Delegación Excel (${excelRestorePlan.assignments.length.toLocaleString('es-CO')})`}
                        </span>
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  {plan.assignments.length > 0 ? (
                    <span>
                      Se reasignarán{' '}
                      <strong className="text-slate-900">
                        {plan.assignments.length.toLocaleString('es-CO')}
                      </strong>{' '}
                      clientes para lograr{' '}
                      <strong className="text-emerald-700">
                        {plan.minTarget === plan.maxTarget
                          ? `${plan.minTarget} exactos`
                          : `${plan.minTarget}–${plan.maxTarget}`}
                      </strong>{' '}
                      por persona.
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-semibold">
                      ✓ Todos los miembros seleccionados ya tienen cantidad equitativa.
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isApplying}
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isApplying || plan.selectedStaffCount === 0}
                    onClick={handleConfirmDistribution}
                    className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isApplying ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Distribuyendo...</span>
                      </>
                    ) : (
                      <>
                        <Scale size={15} />
                        <span>
                          {plan.assignments.length > 0
                            ? `Aplicar Reparto Equitativo (${plan.assignments.length.toLocaleString('es-CO')})`
                            : 'Confirmar Balance Actual'}
                        </span>
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
