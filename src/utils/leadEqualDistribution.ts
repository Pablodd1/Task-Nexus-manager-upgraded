import { Lead, LeadVerificationStatus, User } from '../types';
import { getEffectiveLeadOwnerId, normalizeSearchText, resolveCanonicalUserId } from '../utils';

export type DistributionMode = 'full_equal' | 'rebalance_surplus' | 'unassigned_and_inactive';

export interface LeadReassignmentItem {
  leadId: string;
  fromOwnerId: string;
  toOwnerId: string;
  toOwnerName: string;
}

export interface StaffBalanceRow {
  user: User;
  currentCount: number;
  targetCount: number;
  delta: number;
  checkedCount: number;
  pendingCheckCount: number;
  projectedEnRiesgo: number;
  projectedInactivos: number;
  projectedActivos: number;
  projectedSinCompras: number;
  projectedOneInvoice: number;
  projectedSales: number;
}

export interface EqualDistributionPlan {
  mode: DistributionMode;
  totalLeadsInScope: number;
  unassignedCurrentCount: number;
  nonSelectedOwnersCurrentCount: number;
  selectedStaffCount: number;
  minTarget: number;
  maxTarget: number;
  currentMin: number;
  currentMax: number;
  isCurrentlyBalanced: boolean;
  assignments: LeadReassignmentItem[];
  perStaffPlan: StaffBalanceRow[];
}

export const VERIFICATION_LABELS: Record<LeadVerificationStatus, string> = {
  pendiente: 'Pendiente por revisar',
  verificado_activo: 'Verificado · Cliente activo',
  contactado_seguimiento: 'Contactado · Seguimiento',
  no_contesta: 'No contesta / Datos erróneos',
  no_es_cliente: 'No es cliente / 1 compra'
};

export function isLeadChecked(lead: Lead): boolean {
  if (lead.verificado === true) return true;
  if (lead.verificadoResultado && lead.verificadoResultado !== 'pendiente') return true;
  return false;
}

export function getLeadVerificationStatus(lead: Lead): LeadVerificationStatus {
  if (lead.verificadoResultado) return lead.verificadoResultado;
  if (lead.verificado) return 'verificado_activo';
  return 'pendiente';
}

/**
 * Detects non-human / internal ERP code buckets (e.g., Empleados, Gerencia, Venezuela)
 * so they are excluded by default when balancing workload across real staff members.
 */
export function isPseudoSystemAccount(user: User): boolean {
  const id = String(user.id || '').toLowerCase();
  if (
    id === 'u-unitec-empleados' ||
    id === 'u-unitec-gerencia' ||
    id === 'u-unitec-venezuela'
  ) {
    return true;
  }
  const nameNorm = normalizeSearchText(user.name || '');
  return (
    nameNorm.includes('codigo empleados') ||
    nameNorm === 'empleados' ||
    nameNorm.includes('gerencia (unitec)') ||
    nameNorm === 'gerencia' ||
    nameNorm.includes('codigo venezuela') ||
    nameNorm === 'venezuela'
  );
}

/**
 * Detects legacy template/demo accounts (Juan Pérez, María García, Ana Silva)
 * so they are automatically excluded (0 leads) during equal distribution.
 */
export function isDemoTemplateAccount(user: User): boolean {
  const id = String(user.id || '').toLowerCase();
  if (id === 'u2' || id === 'u3' || id === 'u4') {
    return true;
  }
  const email = (user.email || '').trim().toLowerCase();
  if (
    email === 'juan@saleinnovation.com' ||
    email === 'maria@saleinnovation.com' ||
    email === 'ana@saleinnovation.com'
  ) {
    return true;
  }
  const nameNorm = normalizeSearchText(user.name || '');
  return (
    nameNorm === 'juan perez' ||
    nameNorm === 'maria garcia' ||
    nameNorm === 'ana silva'
  );
}

/**
 * Returns default staff members who should receive an equal share of leads.
 * Excludes pseudo-accounts (Empleados / Gerencia / Venezuela), legacy demo accounts
 * (Juan Pérez, María García, Ana Silva), and optionally excludes admins.
 */
export function getDefaultEligibleStaffIds(users: User[], includeAdmins: boolean = false): string[] {
  const realStaff = users.filter(u => !isPseudoSystemAccount(u) && !isDemoTemplateAccount(u));
  const filtered = includeAdmins ? realStaff : realStaff.filter(u => u.role !== 'admin');
  if (filtered.length > 0) return filtered.map(u => u.id);
  return realStaff.map(u => u.id);
}

function getLeadPriorityRank(lead: Lead): number {
  const histSale = Number(lead.ventaNetaHistorica ?? lead.valorEstimado ?? 0);
  if (lead.segmentoCliente === 'en_riesgo') return 0;
  if (lead.segmentoCliente === 'inactivo' && histSale > 0) return 1;
  if (lead.segmentoCliente === 'activo') return 2;
  if (lead.segmentoCliente === 'inactivo') return 3;
  if (!lead.segmentoCliente) return 4;
  return 5; // sin_compras
}

function sortLeadsStratified(leads: Lead[]): Lead[] {
  return [...leads].sort((a, b) => {
    const rankDiff = getLeadPriorityRank(a) - getLeadPriorityRank(b);
    if (rankDiff !== 0) return rankDiff;
    const saleA = Number(a.ventaNetaHistorica ?? a.valorEstimado ?? 0);
    const saleB = Number(b.ventaNetaHistorica ?? b.valorEstimado ?? 0);
    if (saleB !== saleA) return saleB - saleA;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Generates an exact equal-count distribution plan (±1 max difference across selected staff)
 * using stratified snake round-robin so every staff member gets both the exact same count
 * AND a balanced mix of En riesgo, Inactivos, Activos, Sin compras, and historical revenue.
 */
export function computeEqualDistributionPlan(params: {
  leads: Lead[];
  users: User[];
  selectedStaffIds: string[];
  mode: DistributionMode;
}): EqualDistributionPlan {
  const { leads, users, selectedStaffIds, mode } = params;

  const selectedSet = new Set(
    selectedStaffIds.map(id => resolveCanonicalUserId(id, users) || id).filter(Boolean)
  );
  const selectedStaff = users.filter(u => selectedSet.has(u.id));
  const staffCount = selectedStaff.length;

  // Map every lead to its current effective owner
  const currentOwnerByLeadId = new Map<string, string>();
  const currentCounts = new Map<string, number>();
  selectedStaff.forEach(u => currentCounts.set(u.id, 0));

  let unassignedCurrentCount = 0;
  let nonSelectedOwnersCurrentCount = 0;

  for (const lead of leads) {
    const ownerId = getEffectiveLeadOwnerId(lead, users);
    currentOwnerByLeadId.set(String(lead.id), ownerId);
    if (!ownerId) {
      unassignedCurrentCount += 1;
    } else if (selectedSet.has(ownerId)) {
      currentCounts.set(ownerId, (currentCounts.get(ownerId) || 0) + 1);
    } else {
      nonSelectedOwnersCurrentCount += 1;
    }
  }

  const currentCountVals = selectedStaff.map(u => currentCounts.get(u.id) || 0);
  const currentMin = currentCountVals.length > 0 ? Math.min(...currentCountVals) : 0;
  const currentMax = currentCountVals.length > 0 ? Math.max(...currentCountVals) : 0;

  if (staffCount === 0 || leads.length === 0) {
    return {
      mode,
      totalLeadsInScope: leads.length,
      unassignedCurrentCount,
      nonSelectedOwnersCurrentCount,
      selectedStaffCount: staffCount,
      minTarget: 0,
      maxTarget: 0,
      currentMin,
      currentMax,
      isCurrentlyBalanced: staffCount > 0 && currentMax - currentMin <= 1 && unassignedCurrentCount === 0,
      assignments: [],
      perStaffPlan: selectedStaff.map(u => ({
        user: u,
        currentCount: currentCounts.get(u.id) || 0,
        targetCount: currentCounts.get(u.id) || 0,
        delta: 0,
        checkedCount: 0,
        pendingCheckCount: 0,
        projectedEnRiesgo: 0,
        projectedInactivos: 0,
        projectedActivos: 0,
        projectedSinCompras: 0,
        projectedOneInvoice: 0,
        projectedSales: 0
      }))
    };
  }

  // Final owner map for every lead after applying the chosen strategy
  const finalOwnerByLeadId = new Map<string, string>();

  if (mode === 'full_equal') {
    // Stratified snake round-robin across ALL active leads
    const sorted = sortLeadsStratified(leads);
    for (let i = 0; i < sorted.length; i++) {
      const cycle = Math.floor(i / staffCount);
      const posInCycle = i % staffCount;
      const staffIndex = cycle % 2 === 0 ? posInCycle : staffCount - 1 - posInCycle;
      finalOwnerByLeadId.set(String(sorted[i].id), selectedStaff[staffIndex].id);
    }
  } else if (mode === 'rebalance_surplus') {
    // Keep existing leads for selected staff up to their exact equal quota; redistribute surplus + unassigned + non-selected
    const baseQuota = Math.floor(leads.length / staffCount);
    const remainder = leads.length % staffCount;

    // Give +1 remainder quota to staff members who currently hold the most (minimizes churn)
    const staffOrderedForQuota = [...selectedStaff].sort(
      (a, b) => (currentCounts.get(b.id) || 0) - (currentCounts.get(a.id) || 0)
    );
    const quotaByStaffId = new Map<string, number>();
    staffOrderedForQuota.forEach((u, idx) => {
      quotaByStaffId.set(u.id, baseQuota + (idx < remainder ? 1 : 0));
    });

    const keptByStaff = new Map<string, Lead[]>();
    selectedStaff.forEach(u => keptByStaff.set(u.id, []));

    const groupedCurrent = new Map<string, Lead[]>();
    selectedStaff.forEach(u => groupedCurrent.set(u.id, []));

    const poolToDistribute: Lead[] = [];

    for (const lead of leads) {
      const ownerId = currentOwnerByLeadId.get(String(lead.id)) || '';
      if (ownerId && selectedSet.has(ownerId)) {
        groupedCurrent.get(ownerId)!.push(lead);
      } else {
        poolToDistribute.push(lead);
      }
    }

    // For each selected advisor, keep already-checked leads first, then highest-priority leads up to quota; overflow goes to pool
    for (const u of selectedStaff) {
      const quota = quotaByStaffId.get(u.id) || 0;
      const owned = groupedCurrent.get(u.id) || [];
      const sortedOwned = [...owned].sort((a, b) => {
        const checkDiff = Number(isLeadChecked(b)) - Number(isLeadChecked(a));
        if (checkDiff !== 0) return checkDiff;
        const rankDiff = getLeadPriorityRank(a) - getLeadPriorityRank(b);
        if (rankDiff !== 0) return rankDiff;
        return Number(b.ventaNetaHistorica ?? b.valorEstimado ?? 0) - Number(a.ventaNetaHistorica ?? a.valorEstimado ?? 0);
      });
      const keep = sortedOwned.slice(0, quota);
      const overflow = sortedOwned.slice(quota);
      keptByStaff.set(u.id, keep);
      for (const kl of keep) {
        finalOwnerByLeadId.set(String(kl.id), u.id);
      }
      poolToDistribute.push(...overflow);
    }

    // Deal the pool via stratified snake round-robin only to staff still below their exact quota
    const sortedPool = sortLeadsStratified(poolToDistribute);
    const remainingCapacity = new Map<string, number>();
    selectedStaff.forEach(u => {
      const cap = Math.max(0, (quotaByStaffId.get(u.id) || 0) - (keptByStaff.get(u.id)?.length || 0));
      remainingCapacity.set(u.id, cap);
    });

    let cursor = 0;
    let direction = 1;
    for (const lead of sortedPool) {
      let assignedToId = '';
      // Find next eligible staff with remaining capacity
      for (let attempts = 0; attempts < staffCount * 2; attempts++) {
        const candidate = selectedStaff[cursor];
        if ((remainingCapacity.get(candidate.id) || 0) > 0) {
          assignedToId = candidate.id;
          remainingCapacity.set(candidate.id, (remainingCapacity.get(candidate.id) || 0) - 1);
          // Snake step
          if (direction === 1) {
            if (cursor === staffCount - 1) direction = -1;
            else cursor += 1;
          } else {
            if (cursor === 0) direction = 1;
            else cursor -= 1;
          }
          break;
        }
        // Advance cursor
        if (direction === 1) {
          if (cursor === staffCount - 1) direction = -1;
          else cursor += 1;
        } else {
          if (cursor === 0) direction = 1;
          else cursor -= 1;
        }
      }
      if (!assignedToId) {
        assignedToId = selectedStaff[0].id;
      }
      finalOwnerByLeadId.set(String(lead.id), assignedToId);
    }
  } else {
    // unassigned_and_inactive: keep selected staff's current leads, distribute unassigned & non-selected to whoever currently has fewest
    const runningCounts = new Map<string, number>();
    selectedStaff.forEach(u => runningCounts.set(u.id, currentCounts.get(u.id) || 0));

    const pool: Lead[] = [];
    for (const lead of leads) {
      const ownerId = currentOwnerByLeadId.get(String(lead.id)) || '';
      if (ownerId && selectedSet.has(ownerId)) {
        finalOwnerByLeadId.set(String(lead.id), ownerId);
      } else {
        pool.push(lead);
      }
    }

    const sortedPool = sortLeadsStratified(pool);
    for (const lead of sortedPool) {
      // Pick the selected staff member with the smallest running count (water-filling equalization)
      let bestUser = selectedStaff[0];
      let bestCount = runningCounts.get(bestUser.id) ?? Infinity;
      for (const u of selectedStaff) {
        const c = runningCounts.get(u.id) ?? 0;
        if (c < bestCount) {
          bestCount = c;
          bestUser = u;
        }
      }
      finalOwnerByLeadId.set(String(lead.id), bestUser.id);
      runningCounts.set(bestUser.id, bestCount + 1);
    }
  }

  // Build assignments diff & per-staff projections
  const userById = new Map<string, User>(selectedStaff.map(u => [u.id, u]));
  const assignments: LeadReassignmentItem[] = [];
  const projectedByStaff = new Map<string, Lead[]>();
  selectedStaff.forEach(u => projectedByStaff.set(u.id, []));

  for (const lead of leads) {
    const id = String(lead.id);
    const fromOwnerId = currentOwnerByLeadId.get(id) || '';
    const toOwnerId = finalOwnerByLeadId.get(id) || fromOwnerId;
    if (toOwnerId && projectedByStaff.has(toOwnerId)) {
      projectedByStaff.get(toOwnerId)!.push(lead);
    }
    if (toOwnerId && toOwnerId !== fromOwnerId) {
      const targetUser = userById.get(toOwnerId);
      assignments.push({
        leadId: id,
        fromOwnerId,
        toOwnerId,
        toOwnerName: targetUser?.name || toOwnerId
      });
    }
  }

  const perStaffPlan: StaffBalanceRow[] = selectedStaff.map(u => {
    const cur = currentCounts.get(u.id) || 0;
    const projLeads = projectedByStaff.get(u.id) || [];
    let checkedCount = 0;
    let projectedEnRiesgo = 0;
    let projectedInactivos = 0;
    let projectedActivos = 0;
    let projectedSinCompras = 0;
    let projectedOneInvoice = 0;
    let projectedSales = 0;

    for (const l of projLeads) {
      if (isLeadChecked(l)) checkedCount += 1;
      if (l.segmentoCliente === 'en_riesgo') projectedEnRiesgo += 1;
      else if (l.segmentoCliente === 'inactivo') projectedInactivos += 1;
      else if (l.segmentoCliente === 'activo') projectedActivos += 1;
      else if (l.segmentoCliente === 'sin_compras') projectedSinCompras += 1;
      if (l.numFacturas === 1) projectedOneInvoice += 1;
      projectedSales += Number(l.ventaNetaHistorica ?? l.valorEstimado ?? 0);
    }

    return {
      user: u,
      currentCount: cur,
      targetCount: projLeads.length,
      delta: projLeads.length - cur,
      checkedCount,
      pendingCheckCount: projLeads.length - checkedCount,
      projectedEnRiesgo,
      projectedInactivos,
      projectedActivos,
      projectedSinCompras,
      projectedOneInvoice,
      projectedSales
    };
  });

  const targetCounts = perStaffPlan.map(r => r.targetCount);
  const minTarget = targetCounts.length > 0 ? Math.min(...targetCounts) : 0;
  const maxTarget = targetCounts.length > 0 ? Math.max(...targetCounts) : 0;

  return {
    mode,
    totalLeadsInScope: leads.length,
    unassignedCurrentCount,
    nonSelectedOwnersCurrentCount,
    selectedStaffCount: staffCount,
    minTarget,
    maxTarget,
    currentMin,
    currentMax,
    isCurrentlyBalanced:
      currentMax - currentMin <= 1 && unassignedCurrentCount === 0 && nonSelectedOwnersCurrentCount === 0,
    assignments,
    perStaffPlan
  };
}
