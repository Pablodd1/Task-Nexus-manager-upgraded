import { useState, useRef, DragEvent, InputHTMLAttributes } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Users,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Plus,
  Scale
} from 'lucide-react';
import { Lead, User } from '../types';
import {
  parseUnitecExcelFiles,
  ParsedUnitecImportResult
} from '../utils/unitecExcelImporter';
import { cn } from '../utils';

interface UnitecExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingUsers: User[];
  currentUser: User;
  isAdmin: boolean;
  onConfirmImport: (
    leads: Lead[],
    usersToCreate: User[],
    onProgress: (completed: number, total: number) => void
  ) => Promise<void>;
  onOpenEqualDistribution?: () => void;
}

const UNASSIGNED_TARGET = '__UNASSIGNED__';
const AUTO_CREATE_PREFIX = '__CREATE__:';

function formatCopAmount(val: number): string {
  if (!val) return '$0';
  return '$' + Math.round(val).toLocaleString('es-CO');
}

export function UnitecExcelImportModal({
  isOpen,
  onClose,
  existingUsers,
  currentUser,
  isAdmin,
  onConfirmImport,
  onOpenEqualDistribution
}: UnitecExcelImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFilesQueue, setSelectedFilesQueue] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedUnitecImportResult | null>(null);
  const [bucketOverrides, setBucketOverrides] = useState<Record<string, string>>({});
  const [showFilesDetail, setShowFilesDetail] = useState(false);

  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0
  });
  const [importSuccessSummary, setImportSuccessSummary] = useState<{
    importedCount: number;
    createdUsersCount: number;
  } | null>(null);

  if (!isOpen) return null;

  const parseCombinedFiles = async (filesToParse: File[]) => {
    setParseError(null);
    setImportSuccessSummary(null);
    setIsParsing(true);
    try {
      const result = await parseUnitecExcelFiles(
        filesToParse,
        existingUsers,
        currentUser.name || 'Administrador'
      );
      if (result.leads.length === 0) {
        setParseError(
          'No se encontraron filas de clientes válidas en los archivos seleccionados. Verifica que contengan las columnas NIT/Cédula o Razón Social.'
        );
        setParsedResult(null);
        return;
      }

      const nextOverrides: Record<string, string> = {};
      for (const b of result.buckets) {
        if (!isAdmin) {
          nextOverrides[b.bucketKey] = currentUser.id;
        } else if (bucketOverrides[b.bucketKey]) {
          nextOverrides[b.bucketKey] = bucketOverrides[b.bucketKey];
        } else if (b.isUnassigned || !b.matchedUserId) {
          nextOverrides[b.bucketKey] = UNASSIGNED_TARGET;
        } else if (b.willCreateUser) {
          nextOverrides[b.bucketKey] = `${AUTO_CREATE_PREFIX}${b.matchedUserId}`;
        } else {
          nextOverrides[b.bucketKey] = b.matchedUserId;
        }
      }
      setBucketOverrides(nextOverrides);
      setParsedResult(result);
    } catch (err) {
      console.error('Error parsing UNITEC Excel files:', err);
      setParseError(
        err instanceof Error
          ? `Error al leer los archivos Excel: ${err.message}`
          : 'No se pudieron procesar los archivos Excel seleccionados.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | File[], append = false) => {
    const incoming = Array.from(fileList).filter(f => /\.(xlsx|xls|csv)$/i.test(f.name));
    if (incoming.length === 0) {
      setParseError('Selecciona uno o varios archivos Excel (.xlsx, .xls) o .csv válidos.');
      return;
    }

    const mergedMap = new Map<string, File>();
    if (append) {
      selectedFilesQueue.forEach(f => mergedMap.set(`${f.name}:${f.size}`, f));
    }
    incoming.forEach(f => mergedMap.set(`${f.name}:${f.size}`, f));

    const combined = Array.from(mergedMap.values());
    setSelectedFilesQueue(combined);
    await parseCombinedFiles(combined);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFilesSelected(e.dataTransfer.files, Boolean(parsedResult));
    }
  };

  const handleReset = () => {
    if (isImporting) return;
    setSelectedFilesQueue([]);
    setParsedResult(null);
    setBucketOverrides({});
    setParseError(null);
    setImportSuccessSummary(null);
    setProgress({ completed: 0, total: 0 });
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
  };

  const handleExecuteImport = async () => {
    if (!parsedResult || parsedResult.leads.length === 0 || isImporting) return;

    setIsImporting(true);
    setParseError(null);
    setProgress({ completed: 0, total: parsedResult.leads.length });

    try {
      const usersToCreateMap = new Map<string, User>();
      const finalTargetByBucket = new Map<string, { assignedTo: string; ownerLabel: string }>();

      for (const b of parsedResult.buckets) {
        if (!isAdmin) {
          finalTargetByBucket.set(b.bucketKey, {
            assignedTo: currentUser.id,
            ownerLabel: currentUser.name
          });
          continue;
        }

        const selectedVal =
          bucketOverrides[b.bucketKey] ??
          (b.isUnassigned
            ? UNASSIGNED_TARGET
            : b.willCreateUser
            ? `${AUTO_CREATE_PREFIX}${b.matchedUserId}`
            : b.matchedUserId);

        if (!selectedVal || selectedVal === UNASSIGNED_TARGET) {
          finalTargetByBucket.set(b.bucketKey, {
            assignedTo: '',
            ownerLabel: 'Sin Vendedor Asignado'
          });
        } else if (selectedVal.startsWith(AUTO_CREATE_PREFIX)) {
          const newId = selectedVal.slice(AUTO_CREATE_PREFIX.length);
          if (b.proposedNewUser) {
            usersToCreateMap.set(newId, b.proposedNewUser);
          }
          finalTargetByBucket.set(b.bucketKey, {
            assignedTo: newId,
            ownerLabel: b.proposedNewUser?.name || b.matchedUserName
          });
        } else {
          const existing = existingUsers.find(u => u.id === selectedVal);
          finalTargetByBucket.set(b.bucketKey, {
            assignedTo: selectedVal,
            ownerLabel: existing?.name || b.matchedUserName
          });
        }
      }

      const finalLeads: Lead[] = parsedResult.leads.map(l => {
        if (!isAdmin) {
          return {
            ...l,
            assignedTo: currentUser.id,
            createdBy: currentUser.id,
            createdByName: currentUser.name
          };
        }
        const origKey = l.assignedTo ? l.assignedTo : '__unassigned__';
        const resolved = finalTargetByBucket.get(origKey);
        if (!resolved) return l;
        return {
          ...l,
          assignedTo: resolved.assignedTo,
          createdBy: resolved.assignedTo,
          createdByName: resolved.ownerLabel
        };
      });

      const usersToCreate = isAdmin ? Array.from(usersToCreateMap.values()) : [];

      await onConfirmImport(finalLeads, usersToCreate, (completed, total) => {
        setProgress({ completed, total });
      });

      setImportSuccessSummary({
        importedCount: finalLeads.length,
        createdUsersCount: usersToCreate.length
      });
    } catch (err) {
      console.error('Error importing UNITEC database to Firestore:', err);
      setParseError(
        err instanceof Error
          ? `Error durante la carga en la nube: ${err.message}`
          : 'Ocurrió un error al guardar los registros en Firestore.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      <div
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
        onClick={() => !isImporting && onClose()}
      />

      {/* Hidden inputs for Files & Folder upload */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={e => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFilesSelected(e.target.files, Boolean(parsedResult));
          }
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={e => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFilesSelected(e.target.files, Boolean(parsedResult));
          }
          e.target.value = '';
        }}
      />

      <div className="relative bg-white w-full max-w-5xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                Importar Archivos Excel (.xlsx) — Base UNITEC Colombia
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {isAdmin
                  ? 'Selecciona desde tu computador uno, varios o los 25 archivos Excel (CO_*.xlsx, 00_SIN_VENDEDOR.xlsx, CONSOLIDADO).'
                  : `Los clientes que importes se cargarán directamente en tu cartera (${currentUser.name}).`}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
            title="Cerrar"
          >
            <X size={20} />
          </button>
        </div>

        {!isAdmin && (
          <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center gap-2 shrink-0">
            <AlertTriangle size={15} className="text-amber-600 shrink-0" />
            <span>
              Sesión de asesor (<strong>{currentUser.name}</strong>): cualquier Excel que subas se asignará únicamente a tu perfil. Para cargar y repartir bases de varios vendedores, inicia sesión como <strong>Administrador</strong>.
            </span>
          </div>
        )}

        {/* Body */}
        <div
          className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-slate-50/50"
          onDragOver={e => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {parseError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2.5">
              <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">{parseError}</div>
            </div>
          )}

          {importSuccessSummary ? (
            <div className="bg-white rounded-xl border border-emerald-200 p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 size={26} />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900">
                  Base Excel sincronizada en la nube
                </h3>
                <p className="text-sm text-slate-600 font-mono tabular-nums">
                  {importSuccessSummary.importedCount.toLocaleString('es-CO')} clientes guardados en Firestore
                  {importSuccessSummary.createdUsersCount > 0
                    ? ` · ${importSuccessSummary.createdUsersCount} perfiles de vendedor creados`
                    : ''}
                </p>
                <p className="text-xs text-slate-500 max-w-xl mx-auto pt-1">
                  Cada asesor verá exclusivamente su propia cartera ordenada por prioridad comercial y podrá filtrar o depurar clientes de una sola compra o inactivos.
                </p>
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
                >
                  Subir más archivos Excel
                </button>
                {isAdmin && onOpenEqualDistribution && (
                  <button
                    type="button"
                    onClick={onOpenEqualDistribution}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5"
                  >
                    <Scale size={14} />
                    Equilibrar Cartera en Partes Iguales
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Ver Clientes en el CRM
                </button>
              </div>
            </div>
          ) : !parsedResult ? (
            <div className="space-y-4">
              <div
                className={cn(
                  'bg-white rounded-xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors space-y-4',
                  isDragging
                    ? 'border-blue-500 bg-blue-50/40'
                    : 'border-slate-300 hover:border-blue-400'
                )}
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center mx-auto">
                  {isParsing ? (
                    <Loader2 size={24} className="animate-spin" />
                  ) : (
                    <Upload size={24} />
                  )}
                </div>

                <div className="space-y-1.5 max-w-xl mx-auto">
                  <p className="text-sm sm:text-base font-bold text-slate-900">
                    {isParsing
                      ? 'Leyendo archivos Excel desde tu computador y clasificando carteras...'
                      : 'Sube tus archivos Excel (.xlsx) directamente desde tu computador'}
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Arrastra los archivos desde <strong>Descargas</strong> aquí adentro, o usa uno de los botones de abajo para elegir todos los archivos <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">.xlsx</code> juntos (o una carpeta completa).
                  </p>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={isParsing}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors shadow-xs disabled:opacity-50"
                  >
                    <FileSpreadsheet size={16} />
                    Seleccionar Archivos Excel (.xlsx)
                  </button>

                  <button
                    type="button"
                    disabled={isParsing}
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs sm:text-sm font-semibold cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <FolderOpen size={16} className="text-slate-600" />
                    Seleccionar Carpeta con Excel
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">1. Acepta los 25 archivos a la vez</p>
                  <p className="text-slate-500 mt-0.5">
                    Puedes seleccionar todos con <code className="text-slate-700">Ctrl + A</code> o agregar archivos en tandas; deduplica por NIT automáticamente.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">2. Vinculación por Vendedor</p>
                  <p className="text-slate-500 mt-0.5">
                    Asocia cada <code className="text-slate-700">CO_Nombre.xlsx</code> al asesor correspondiente y deja <code className="text-slate-700">00_SIN_VENDEDOR</code> solo para Admins.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">3. Prioridad y Depuración</p>
                  <p className="text-slate-500 mt-0.5">
                    Conserva Activos, En riesgo, Inactivos, Sin compras, facturas, ventas y habilita depuración por vendedor.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* KPI Strip */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 font-mono tabular-nums">
                <div>
                  <p className="text-[11px] font-sans text-slate-500">Clientes Únicos</p>
                  <p className="text-lg font-bold text-slate-900">
                    {parsedResult.totals.totalUniqueClients.toLocaleString('es-CO')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-emerald-700">Activos (≤60d)</p>
                  <p className="text-lg font-bold text-emerald-700">
                    {parsedResult.totals.activos.toLocaleString('es-CO')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-amber-700">En riesgo (61-120d)</p>
                  <p className="text-lg font-bold text-amber-700">
                    {parsedResult.totals.enRiesgo.toLocaleString('es-CO')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-rose-700">Inactivos (+120d)</p>
                  <p className="text-lg font-bold text-rose-700">
                    {parsedResult.totals.inactivos.toLocaleString('es-CO')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-slate-600">Sin compras</p>
                  <p className="text-lg font-bold text-slate-700">
                    {parsedResult.totals.sinCompras.toLocaleString('es-CO')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-blue-700">1 sola factura</p>
                  <p className="text-lg font-bold text-blue-700">
                    {parsedResult.totals.oneInvoice.toLocaleString('es-CO')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-sans text-slate-500">Sin vendedor</p>
                  <p className="text-lg font-bold text-slate-800">
                    {parsedResult.totals.unassigned.toLocaleString('es-CO')}
                  </p>
                </div>
              </div>

              {/* Seller Assignment & Remap Table */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                  <div className="flex items-center gap-2">
                    <Users size={15} className="text-blue-600" />
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      Distribución por Vendedor ({parsedResult.buckets.length} carteras detectadas)
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isImporting || isParsing}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      <Plus size={13} />
                      Agregar más archivos .xlsx
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="px-3.5 py-2.5 font-semibold">Vendedor / Archivo UNITEC</th>
                        <th className="px-2.5 py-2.5 font-semibold text-right">Total</th>
                        <th className="px-2.5 py-2.5 font-semibold text-right text-emerald-700">Activos</th>
                        <th className="px-2.5 py-2.5 font-semibold text-right text-amber-700">Riesgo</th>
                        <th className="px-2.5 py-2.5 font-semibold text-right text-rose-700">Inactivos</th>
                        <th className="px-2.5 py-2.5 font-semibold text-right">Sin Compras</th>
                        <th className="px-2.5 py-2.5 font-semibold text-right">Venta Oct-2025</th>
                        <th className="px-3.5 py-2.5 font-semibold">Perfil Destino en CRM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {parsedResult.buckets.map(b => {
                        const currentTarget = !isAdmin
                          ? currentUser.id
                          : bucketOverrides[b.bucketKey] ??
                            (b.isUnassigned
                              ? UNASSIGNED_TARGET
                              : b.willCreateUser
                              ? `${AUTO_CREATE_PREFIX}${b.matchedUserId}`
                              : b.matchedUserId);

                        return (
                          <tr key={b.bucketKey} className="hover:bg-slate-50/80">
                            <td className="px-3.5 py-2 font-sans">
                              <div className="font-semibold text-slate-900 truncate max-w-[210px]">
                                {b.sellerLabel}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[210px]">
                                {b.sourceFiles.join(', ')}
                              </div>
                            </td>
                            <td className="px-2.5 py-2 text-right font-bold text-slate-900">
                              {b.totalClients}
                            </td>
                            <td className="px-2.5 py-2 text-right text-emerald-700">
                              {b.activos}
                            </td>
                            <td className="px-2.5 py-2 text-right text-amber-700">
                              {b.enRiesgo}
                            </td>
                            <td className="px-2.5 py-2 text-right text-rose-700">
                              {b.inactivos}
                            </td>
                            <td className="px-2.5 py-2 text-right text-slate-500">
                              {b.sinCompras}
                            </td>
                            <td className="px-2.5 py-2 text-right text-slate-700">
                              {formatCopAmount(b.totalHistoricalSales)}
                            </td>
                            <td className="px-3.5 py-2 font-sans">
                              {isAdmin ? (
                                <select
                                  disabled={isImporting}
                                  value={currentTarget}
                                  onChange={e =>
                                    setBucketOverrides(prev => ({
                                      ...prev,
                                      [b.bucketKey]: e.target.value
                                    }))
                                  }
                                  className="w-full max-w-[240px] bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                                >
                                  <option value={UNASSIGNED_TARGET}>
                                    Sin Vendedor Asignado (Solo Admin)
                                  </option>
                                  {b.willCreateUser && b.proposedNewUser && (
                                    <option value={`${AUTO_CREATE_PREFIX}${b.matchedUserId}`}>
                                      + Crear asesor: {b.proposedNewUser.name} ({b.proposedNewUser.username})
                                    </option>
                                  )}
                                  <optgroup label="Usuarios Existentes en CRM">
                                    {existingUsers.map(u => (
                                      <option key={u.id} value={u.id}>
                                        {u.name} ({u.role === 'admin' ? 'Admin' : 'Asesor'})
                                      </option>
                                    ))}
                                  </optgroup>
                                </select>
                              ) : (
                                <span className="text-xs font-semibold text-slate-700">
                                  Mi Cartera ({currentUser.name})
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Files Summary Accordion */}
              <div className="bg-white rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFilesDetail(prev => !prev)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span>
                    Archivos procesados ({parsedResult.filesProcessed.length}) ·{' '}
                    <span className="font-mono tabular-nums text-slate-500">
                      {parsedResult.totals.duplicatesSkipped} duplicados omitidos automáticamente
                    </span>
                  </span>
                  {showFilesDetail ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {showFilesDetail && (
                  <div className="px-4 pb-3 pt-1 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 max-h-36 overflow-y-auto font-mono tabular-nums">
                    {parsedResult.filesProcessed.map((f, idx) => (
                      <div key={`${f.fileName}-${idx}`} className="flex items-center justify-between gap-2 py-0.5">
                        <span className="font-sans truncate text-slate-800" title={f.fileName}>
                          {f.fileName}
                        </span>
                        <span className="shrink-0 text-slate-500">
                          +{f.rowsRead} clientes
                          {f.duplicatesSkipped > 0 ? ` (${f.duplicatesSkipped} dup)` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Progress Bar while Uploading */}
              {isImporting && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-blue-900 font-mono tabular-nums">
                    <span className="flex items-center gap-2 font-sans">
                      <Loader2 size={14} className="animate-spin text-blue-600" />
                      Sincronizando carteras en Firestore Cloud...
                    </span>
                    <span>
                      {progress.completed.toLocaleString('es-CO')} /{' '}
                      {progress.total.toLocaleString('es-CO')} ({progressPct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-transform duration-150 origin-left"
                      style={{ transform: `scaleX(${progressPct / 100})` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {!importSuccessSummary && (
          <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
            <div>
              {parsedResult && (
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw size={14} />
                  Limpiar archivos
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isImporting}
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
              >
                Cancelar
              </button>

              {parsedResult && (
                <button
                  type="button"
                  disabled={isImporting || parsedResult.leads.length === 0}
                  onClick={handleExecuteImport}
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 font-mono tabular-nums"
                >
                  {isImporting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span className="font-sans">Cargando en Firestore...</span>
                    </>
                  ) : (
                    <>
                      <Upload size={15} />
                      <span className="font-sans">
                        Confirmar y Subir {parsedResult.totals.totalUniqueClients.toLocaleString('es-CO')} Clientes
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
