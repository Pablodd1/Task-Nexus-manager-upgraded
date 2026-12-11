import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  Cell
} from 'recharts';
import { TrendingUp, TrendingDown, Users, Filter, BarChart3 } from 'lucide-react';
import { Lead, LeadStatus, User } from '../types';
import {
  cn,
  doesLeadBelongToAdvisor,
  extractIsoDateString,
  formatCurrency,
  getEffectiveLeadOwnerId
} from '../utils';

interface LeadGrowthConversionPanelProps {
  leads: Lead[];
  users: User[];
  isAdmin: boolean;
  currentUser?: User;
  selectedAdvisorId: string;
  onSelectAdvisor: (advisorId: string) => void;
  onSelectStateGroup?: (stateGroup: 'all' | 'nuevo' | 'en_proceso' | 'cerrado') => void;
}

type MonthRangeOption = '6m' | '12m' | 'all';

const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic'
];

const FUNNEL_STATES: {
  key: LeadStatus;
  label: string;
  shortLabel: string;
  color: string;
  stateGroup: 'all' | 'nuevo' | 'en_proceso' | 'cerrado';
  stageRank: number; // Higher = further along pipeline; -1 = lost
}[] = [
  {
    key: 'no_contactado',
    label: 'No Contactado',
    shortLabel: 'No Contact.',
    color: '#64748b',
    stateGroup: 'nuevo',
    stageRank: 0
  },
  {
    key: 'contactado',
    label: 'Contactado',
    shortLabel: 'Contactado',
    color: '#2563eb',
    stateGroup: 'en_proceso',
    stageRank: 1
  },
  {
    key: 'cotizacion',
    label: 'Cotización',
    shortLabel: 'Cotización',
    color: '#d97706',
    stateGroup: 'en_proceso',
    stageRank: 2
  },
  {
    key: 'cerrado',
    label: 'Venta Cerrada',
    shortLabel: 'Cerrado',
    color: '#16a34a',
    stateGroup: 'cerrado',
    stageRank: 3
  },
  {
    key: 'perdido',
    label: 'Perdido',
    shortLabel: 'Perdido',
    color: '#dc2626',
    stateGroup: 'all',
    stageRank: -1
  }
];

function extractLeadCreationMonthKey(lead: Lead): string | null {
  // 1. Creation event timestamp in historial (most reliable for newly created leads)
  if (Array.isArray(lead.historial) && lead.historial.length > 0) {
    const creationEv = lead.historial.find(h => h?.eventType === 'creation');
    const creationIso = creationEv ? extractIsoDateString(creationEv.timestamp) : '';
    if (creationIso) return creationIso.slice(0, 7);

    // Otherwise earliest timestamp in historial
    const timestamps = lead.historial
      .map(h => extractIsoDateString(h?.timestamp))
      .filter(Boolean)
      .sort();
    if (timestamps.length > 0) return timestamps[0].slice(0, 7);
  }

  // 2. Numeric epoch embedded in lead id (e.g. lead-1740000000000)
  const idMatch = String(lead.id || '').match(/(\d{13})/);
  if (idMatch) {
    const ms = Number(idMatch[1]);
    if (Number.isFinite(ms) && ms > 1577836800000 && ms < 2524608000000) {
      const d = new Date(ms);
      if (!isNaN(d.getTime())) {
        return d.toISOString().slice(0, 7);
      }
    }
  }

  // 3. Fallbacks: lastContacted or ultimaCompra
  const fallbackIso =
    extractIsoDateString(lead.lastContacted) ||
    extractIsoDateString(lead.ultimaCompra) ||
    extractIsoDateString(lead.nextFollowUp);
  if (fallbackIso) return fallbackIso.slice(0, 7);

  return null;
}

function formatMonthKey(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_SHORT_ES[m - 1]} ${String(y).slice(-2)}`;
}

function generateTrailingMonthKeys(anchorYm: string, count: number): string[] {
  const [y, m] = anchorYm.split('-').map(Number);
  const keys: string[] = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    const d = new Date(y, m - 1 - offset, 1);
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${yr}-${mo}`);
  }
  return keys;
}

export function LeadGrowthConversionPanel({
  leads,
  users,
  isAdmin,
  currentUser,
  selectedAdvisorId,
  onSelectAdvisor,
  onSelectStateGroup
}: LeadGrowthConversionPanelProps) {
  const [monthRange, setMonthRange] = useState<MonthRangeOption>('12m');

  // Seller options sorted by lead volume descending
  const sellerOptions = useMemo(() => {
    const counts = new Map<string, number>();
    let unassignedCount = 0;
    for (const l of leads) {
      const ownerId = getEffectiveLeadOwnerId(l, users);
      if (!ownerId) {
        unassignedCount += 1;
      } else {
        counts.set(ownerId, (counts.get(ownerId) || 0) + 1);
      }
    }

    const sortedUsers = [...users]
      .map(u => ({ user: u, count: counts.get(u.id) || 0 }))
      .sort((a, b) => b.count - a.count || (a.user.name || '').localeCompare(b.user.name || ''));

    return { sortedUsers, unassignedCount };
  }, [leads, users]);

  // Leads scoped by the chosen seller (strict single-owner isolation)
  const sellerScopedLeads = useMemo(() => {
    if (!isAdmin && currentUser) {
      return leads.filter(l => doesLeadBelongToAdvisor(l, currentUser.id, users));
    }
    if (selectedAdvisorId === 'all') return leads;
    if (selectedAdvisorId === '__unassigned__') {
      return leads.filter(l => !getEffectiveLeadOwnerId(l, users));
    }
    return leads.filter(l => doesLeadBelongToAdvisor(l, selectedAdvisorId, users));
  }, [leads, users, isAdmin, currentUser, selectedAdvisorId]);

  const activeSellerLabel = useMemo(() => {
    if (!isAdmin && currentUser) return currentUser.name;
    if (selectedAdvisorId === 'all') return 'Todos los vendedores';
    if (selectedAdvisorId === '__unassigned__') return 'Sin Vendedor Asignado';
    return users.find(u => u.id === selectedAdvisorId)?.name || 'Vendedor seleccionado';
  }, [isAdmin, currentUser, selectedAdvisorId, users]);

  // 1. Monthly lead creation growth dataset
  const monthlyGrowth = useMemo(() => {
    const countsByMonth = new Map<string, number>();
    const wonByMonth = new Map<string, number>();

    for (const l of sellerScopedLeads) {
      const ym = extractLeadCreationMonthKey(l);
      if (!ym) continue;
      countsByMonth.set(ym, (countsByMonth.get(ym) || 0) + 1);
      if (l.estado === 'cerrado') {
        wonByMonth.set(ym, (wonByMonth.get(ym) || 0) + 1);
      }
    }

    const existingKeys = Array.from(countsByMonth.keys()).sort();
    const now = new Date();
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const anchorYm =
      existingKeys.length > 0 && existingKeys[existingKeys.length - 1] > currentYm
        ? existingKeys[existingKeys.length - 1]
        : currentYm;

    let displayKeys: string[] = [];
    if (monthRange === '6m') {
      displayKeys = generateTrailingMonthKeys(anchorYm, 6);
    } else if (monthRange === '12m') {
      displayKeys = generateTrailingMonthKeys(anchorYm, 12);
    } else if (existingKeys.length > 0) {
      // Build continuous month timeline from first lead month to anchorYm (capped at 24 months for readability)
      const [startY, startM] = existingKeys[0].split('-').map(Number);
      const [endY, endM] = anchorYm.split('-').map(Number);
      const totalSpan = Math.min(24, Math.max(1, (endY - startY) * 12 + (endM - startM) + 1));
      displayKeys = generateTrailingMonthKeys(anchorYm, totalSpan);
    } else {
      displayKeys = generateTrailingMonthKeys(anchorYm, 6);
    }

    // Baseline cumulative leads created BEFORE the display window
    const firstShownYm = displayKeys[0];
    let runningCumulative = 0;
    for (const [ym, c] of countsByMonth.entries()) {
      if (ym < firstShownYm) {
        runningCumulative += c;
      }
    }

    const rows = displayKeys.map((ym, idx) => {
      const created = countsByMonth.get(ym) || 0;
      const closed = wonByMonth.get(ym) || 0;
      runningCumulative += created;
      const prevCreated = idx > 0 ? countsByMonth.get(displayKeys[idx - 1]) || 0 : 0;
      const growthPct =
        idx === 0
          ? 0
          : prevCreated === 0
          ? created > 0
            ? 100
            : 0
          : Math.round(((created - prevCreated) / prevCreated) * 1000) / 10;

      return {
        monthKey: ym,
        monthLabel: formatMonthKey(ym),
        created,
        closed,
        cumulative: runningCumulative,
        growthPct
      };
    });

    const totalInWindow = rows.reduce((acc, r) => acc + r.created, 0);
    const latest = rows[rows.length - 1];
    const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
    const latestMoM =
      latest && previous
        ? previous.created === 0
          ? latest.created > 0
            ? 100
            : 0
          : Math.round(((latest.created - previous.created) / previous.created) * 1000) / 10
        : 0;

    return {
      rows,
      totalInWindow,
      latestCount: latest?.created || 0,
      latestLabel: latest?.monthLabel || '',
      latestMoM
    };
  }, [sellerScopedLeads, monthRange]);

  // 2. Conversion rate by state dataset
  const conversionByState = useMemo(() => {
    const total = sellerScopedLeads.length;
    const countsByState = new Map<LeadStatus, { count: number; value: number }>();
    for (const s of FUNNEL_STATES) {
      countsByState.set(s.key, { count: 0, value: 0 });
    }
    for (const l of sellerScopedLeads) {
      const st: LeadStatus = countsByState.has(l.estado) ? l.estado : 'no_contactado';
      const entry = countsByState.get(st)!;
      entry.count += 1;
      entry.value += Number(l.valorEstimado || 0);
    }

    // Funnel progression: count of leads that reached at least stageRank (contacted -> quoted -> closed)
    const countContactedOrFurther =
      (countsByState.get('contactado')?.count || 0) +
      (countsByState.get('cotizacion')?.count || 0) +
      (countsByState.get('cerrado')?.count || 0);
    const countQuotedOrFurther =
      (countsByState.get('cotizacion')?.count || 0) +
      (countsByState.get('cerrado')?.count || 0);
    const countClosed = countsByState.get('cerrado')?.count || 0;

    const rows = FUNNEL_STATES.map(st => {
      const entry = countsByState.get(st.key) || { count: 0, value: 0 };
      const sharePct = total > 0 ? Math.round((entry.count / total) * 1000) / 10 : 0;

      // Funnel progression rate for each state
      let conversionRate = sharePct;
      if (st.key === 'no_contactado') {
        conversionRate = total > 0 ? 100 : 0;
      } else if (st.key === 'contactado') {
        conversionRate = total > 0 ? Math.round((countContactedOrFurther / total) * 1000) / 10 : 0;
      } else if (st.key === 'cotizacion') {
        conversionRate = total > 0 ? Math.round((countQuotedOrFurther / total) * 1000) / 10 : 0;
      } else if (st.key === 'cerrado') {
        conversionRate = total > 0 ? Math.round((countClosed / total) * 1000) / 10 : 0;
      } else if (st.key === 'perdido') {
        conversionRate = sharePct;
      }

      return {
        key: st.key,
        label: st.label,
        shortLabel: st.shortLabel,
        color: st.color,
        stateGroup: st.stateGroup,
        count: entry.count,
        value: entry.value,
        sharePct,
        conversionRate
      };
    });

    const overallWinRate = total > 0 ? Math.round((countClosed / total) * 1000) / 10 : 0;
    const contactRate = total > 0 ? Math.round((countContactedOrFurther / total) * 1000) / 10 : 0;

    return {
      rows,
      total,
      overallWinRate,
      contactRate,
      closedCount: countClosed
    };
  }, [sellerScopedLeads]);

  return (
    <section
      aria-label="Crecimiento Mensual de Leads y Tasa de Conversión por Estado"
      className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
    >
      {/* Header Bar with Seller Filter & Timeframe Control */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 size={18} className="text-indigo-600 shrink-0" />
            <h2 className="text-base md:text-lg font-bold text-slate-900 truncate">
              Crecimiento Mensual de Leads y Conversión por Estado
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Alcance: {activeSellerLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700 font-medium">
              {sellerScopedLeads.length.toLocaleString('es-CO')} leads totales
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-emerald-700 font-semibold">
              {conversionByState.overallWinRate}% cierre efectivo
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Seller Filter Dropdown (Admin selects any seller; Sales sees their locked scope) */}
          {isAdmin ? (
            <div className="flex items-center gap-1.5">
              <Filter size={13} className="text-slate-400 shrink-0" />
              <select
                aria-label="Filtrar gráficas por vendedor"
                value={selectedAdvisorId}
                onChange={e => onSelectAdvisor(e.target.value)}
                className="text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 focus:border-indigo-600 focus:outline-none rounded-lg px-3 py-2 cursor-pointer max-w-[240px]"
              >
                <option value="all">
                  Todos los vendedores ({leads.length.toLocaleString('es-CO')})
                </option>
                {sellerOptions.unassignedCount > 0 && (
                  <option value="__unassigned__">
                    Sin Vendedor Asignado ({sellerOptions.unassignedCount.toLocaleString('es-CO')})
                  </option>
                )}
                {sellerOptions.sortedUsers.map(({ user, count }) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({count.toLocaleString('es-CO')})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs text-slate-600 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50">
              <Users size={13} className="text-slate-400" />
              <span className="font-medium truncate max-w-[180px]">{activeSellerLabel}</span>
            </div>
          )}

          {/* Segmented Timeframe Selector */}
          <div
            role="group"
            aria-label="Rango de meses"
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200"
          >
            {(
              [
                { id: '6m', label: '6 meses' },
                { id: '12m', label: '12 meses' },
                { id: 'all', label: 'Histórico' }
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMonthRange(opt.id)}
                className={cn(
                  'px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0',
                  monthRange === opt.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Two-Column Analytics Grid separated by clean hairline divider */}
      <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
        {/* Left: Crecimiento Mensual de Leads Creados */}
        <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Crecimiento Mensual de Leads Creados
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Nuevos registros captados por mes frente al crecimiento acumulado de la cartera.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums shrink-0">
              <div>
                <span className="text-slate-400 font-sans">Período: </span>
                <strong className="text-slate-900">
                  {monthlyGrowth.totalInWindow.toLocaleString('es-CO')}
                </strong>
              </div>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <div className="flex items-center gap-1">
                {monthlyGrowth.latestMoM >= 0 ? (
                  <TrendingUp size={13} className="text-emerald-600" />
                ) : (
                  <TrendingDown size={13} className="text-rose-600" />
                )}
                <span
                  className={cn(
                    'font-semibold',
                    monthlyGrowth.latestMoM >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  )}
                >
                  {monthlyGrowth.latestMoM > 0
                    ? `+${monthlyGrowth.latestMoM}%`
                    : `${monthlyGrowth.latestMoM}%`}
                </span>
                <span className="text-slate-400 font-sans">vs mes prev.</span>
              </div>
            </div>
          </div>

          {sellerScopedLeads.length > 0 ? (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={monthlyGrowth.rows}
                  margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="monthLabel"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    dy={6}
                  />
                  <YAxis
                    yAxisId="left"
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    tick={{ fill: '#4f46e5', fontSize: 11 }}
                  />
                  <RechartsTooltip
                    cursor={{ fill: '#f8fafc' }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)',
                      fontSize: '12px'
                    }}
                    formatter={(value: number, name: string, item: any) => {
                      if (name === 'Leads Creados') {
                        const g = item?.payload?.growthPct ?? 0;
                        const sign = g > 0 ? `+${g}%` : `${g}%`;
                        return [`${value.toLocaleString('es-CO')} (${sign} MoM)`, name];
                      }
                      return [value.toLocaleString('es-CO'), name];
                    }}
                  />
                  <Legend
                    verticalAlign="top"
                    height={32}
                    iconType="circle"
                    wrapperStyle={{ fontSize: '12px' }}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="created"
                    name="Leads Creados"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulative"
                    name="Acumulado Total"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#4f46e5', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 5.5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[280px] flex flex-col items-center justify-center text-center px-6 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              <p className="text-xs font-semibold text-slate-600">
                Sin leads registrados para {activeSellerLabel}.
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Selecciona otro vendedor o registra un nuevo lead para visualizar la curva mensual.
              </p>
            </div>
          )}

          {/* Bottom Summary Strip (Unboxed Tabular Metrics) */}
          <div className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-3.5 text-left">
            <div>
              <p className="text-[11px] text-slate-500">Último Mes ({monthlyGrowth.latestLabel || '—'})</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {monthlyGrowth.latestCount.toLocaleString('es-CO')} leads
              </p>
            </div>
            <div className="border-x border-slate-100 px-3">
              <p className="text-[11px] text-slate-500">Tasa de Contacto</p>
              <p className="text-base font-bold font-mono tabular-nums text-blue-700 mt-0.5">
                {conversionByState.contactRate}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Cierres Ganados</p>
              <p className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                {conversionByState.closedCount.toLocaleString('es-CO')}{' '}
                <span className="text-xs font-normal text-slate-400">
                  ({conversionByState.overallWinRate}%)
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Right: Tasa de Conversión por Estado */}
        <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Tasa de Conversión por Estado del Embudo
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Porcentaje de participación y tasa de avance en cada etapa del pipeline comercial.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
              Cierre global:{' '}
              <strong className="text-emerald-700">{conversionByState.overallWinRate}%</strong>
            </div>
          </div>

          {sellerScopedLeads.length > 0 ? (
            <>
              <div className="h-[205px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={conversionByState.rows}
                    margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis
                      dataKey="shortLabel"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                      dy={6}
                    />
                    <YAxis
                      domain={[0, 100]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      tickFormatter={v => `${v}%`}
                    />
                    <RechartsTooltip
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                        boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)',
                        fontSize: '12px'
                      }}
                      formatter={(value: number, name: string, item: any) => {
                        const row = item?.payload;
                        if (name === 'Participación (%)') {
                          return [
                            `${value}% (${(row?.count ?? 0).toLocaleString('es-CO')} leads)`,
                            'Participación actual'
                          ];
                        }
                        return [`${value}%`, 'Avance acumulado'];
                      }}
                    />
                    <Legend
                      verticalAlign="top"
                      height={28}
                      iconType="circle"
                      wrapperStyle={{ fontSize: '11px' }}
                    />
                    <Bar
                      dataKey="sharePct"
                      name="Participación (%)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    >
                      {conversionByState.rows.map(entry => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Bar>
                    <Bar
                      dataKey="conversionRate"
                      name="Conversión Embudo (%)"
                      fill="#cbd5e1"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Compact High-Density State Conversion Table */}
              <div className="overflow-x-auto border-t border-slate-100 pt-2.5">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="py-1.5 pr-2">Estado</th>
                      <th className="py-1.5 px-2 text-right">Leads</th>
                      <th className="py-1.5 px-2 text-right">% Estado</th>
                      <th className="py-1.5 px-2 text-right">Conversión</th>
                      <th className="py-1.5 pl-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {conversionByState.rows.map(row => (
                      <tr
                        key={row.key}
                        onClick={() => onSelectStateGroup && onSelectStateGroup(row.stateGroup)}
                        className={cn(
                          'transition-colors',
                          onSelectStateGroup ? 'hover:bg-slate-50 cursor-pointer' : ''
                        )}
                      >
                        <td className="py-1.5 pr-2 font-semibold text-slate-800 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 font-semibold">
                          {row.count.toLocaleString('es-CO')}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-600">
                          {row.sharePct}%
                        </td>
                        <td
                          className="py-1.5 px-2 text-right font-mono tabular-nums font-bold"
                          style={{ color: row.color }}
                        >
                          {row.conversionRate}%
                        </td>
                        <td className="py-1.5 pl-2 text-right font-mono tabular-nums text-slate-600">
                          {formatCurrency(row.value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="h-[280px] flex flex-col items-center justify-center text-center px-6 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              <p className="text-xs font-semibold text-slate-600">
                Sin leads para calcular tasas de conversión.
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Cambia el vendedor seleccionado para ver el desglose por estado.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
