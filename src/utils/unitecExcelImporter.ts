import * as XLSX from 'xlsx';
import { Lead, LeadStatus, Priority, UnitecClientSegment, User } from '../types';
import { getEffectiveLeadOwnerId, normalizeSearchText, resolveCanonicalUserId } from '../utils';

export interface SellerBucketSummary {
  bucketKey: string;
  sellerLabel: string;
  sourceFiles: string[];
  isUnassigned: boolean;
  matchedUserId: string; // '' if unassigned, or existing/new user ID
  matchedUserName: string;
  willCreateUser: boolean;
  proposedNewUser?: User;
  totalClients: number;
  activos: number;
  enRiesgo: number;
  inactivos: number;
  sinCompras: number;
  oneInvoiceCount: number;
  totalHistoricalSales: number;
}

export interface ParsedUnitecImportResult {
  leads: Lead[];
  buckets: SellerBucketSummary[];
  filesProcessed: {
    fileName: string;
    sheetName: string;
    rowsRead: number;
    isConsolidado: boolean;
    duplicatesSkipped: number;
  }[];
  totals: {
    totalUniqueClients: number;
    activos: number;
    enRiesgo: number;
    inactivos: number;
    sinCompras: number;
    unassigned: number;
    oneInvoice: number;
    duplicatesSkipped: number;
  };
}

interface KnownSellerMapping {
  patterns: string[];
  canonicalEmail?: string;
  canonicalId?: string;
  displayName: string;
  defaultUsername: string;
  defaultPassword: string;
  isUnassigned?: boolean;
}

const KNOWN_UNITEC_SELLERS: KnownSellerMapping[] = [
  {
    patterns: ['00_sin_vendedor', 'sin vendedor', 'sin_vendedor', 'sin asignar', 'no asignado'],
    displayName: 'Sin Vendedor Asignado',
    defaultUsername: '',
    defaultPassword: '',
    isUnassigned: true,
  },
  {
    patterns: ['yuldor stiven avendano', 'yuldor steven avendano', 'yuldor avendano'],
    canonicalEmail: 'marketing2@espaciosimportados.com.co',
    canonicalId: 'u12',
    displayName: 'Yuldor Steven Avendaño',
    defaultUsername: 'yavendano',
    defaultPassword: 'Avendano9694',
  },
  {
    patterns: ['camilo andres torres', 'camilo torres'],
    canonicalEmail: 'marketing1@espaciosimportados.com.co',
    canonicalId: 'u11',
    displayName: 'Camilo Andres Torres',
    defaultUsername: 'ctorres',
    defaultPassword: 'Torres8337',
  },
  {
    patterns: ['marta nancy mesa', 'nancy mesa blandon', 'nancy mesa'],
    canonicalEmail: 'lidermarketingonline@espaciosimportados.com.co',
    canonicalId: 'u1',
    displayName: 'NANCY MESA BLANDON',
    defaultUsername: 'nmesa',
    defaultPassword: '3202174861',
  },
  {
    patterns: ['jairo andres reyes', 'jairo reyes'],
    canonicalEmail: 'lidercomercialcentrooriente@espaciosimportados.com.co',
    canonicalId: 'u15',
    displayName: 'Jairo Andres Reyes',
    defaultUsername: 'jreyes',
    defaultPassword: 'Reyes3009',
  },
  {
    patterns: ['juan carlos moncada'],
    canonicalEmail: 'ejecutivocomercial1@espaciosimportados.com.co',
    canonicalId: 'u7',
    displayName: 'Juan Carlos Moncada',
    defaultUsername: 'jmoncada',
    defaultPassword: 'Moncada3233',
  },
  {
    patterns: ['sebastian restrepo gonzalez', 'sebastian restrepo'],
    canonicalEmail: 'ejecutivocomercial2@espaciosimportados.com.co',
    canonicalId: 'u8',
    displayName: 'Sebastian Restrepo Gonzalez',
    defaultUsername: 'srestrepo',
    defaultPassword: 'Restrepo3425',
  },
  {
    patterns: ['diego fernando mejia', 'diego mejia'],
    canonicalEmail: 'ejecutivocomercial4@espaciosimportados.com.co',
    canonicalId: 'u9',
    displayName: 'Diego Mejía',
    defaultUsername: 'dmejia',
    defaultPassword: 'Mejia7199',
  },
  {
    patterns: ['carlos alberto echeverri', 'carlos echeverri'],
    canonicalEmail: 'ejecutivocomercial7@espaciosimportados.com.co',
    canonicalId: 'u10',
    displayName: 'Carlos Echeverri',
    defaultUsername: 'cecheverri',
    defaultPassword: 'Echeverri4681',
  },
  {
    patterns: ['juan david garcia montoya', 'juan david garcia', 'juan david'],
    canonicalEmail: 'juandavid@espaciosimportados.com.co',
    canonicalId: 'u5',
    displayName: 'Juan David',
    defaultUsername: 'juandavid',
    defaultPassword: 'admin123',
  },
  {
    patterns: ['henderson patrick arroyave', 'henderson arroyave'],
    canonicalEmail: 'marketing3@espaciosimportados.com.co',
    canonicalId: 'u13',
    displayName: 'Henderson Patrick Arroyave',
    defaultUsername: 'harroyave',
    defaultPassword: 'Arroyave4854',
  },
  {
    patterns: ['sandra patricia torres', 'sandra torres'],
    canonicalEmail: 'lidercomercialsuroccidente@espaciosimportados.com.co',
    canonicalId: 'u14',
    displayName: 'Sandra Patricia Torres',
    defaultUsername: 'storres',
    defaultPassword: 'Sandra1684',
  },
  {
    patterns: ['alejandro echeverri'],
    canonicalId: 'u-unitec-alejandro-echeverri',
    displayName: 'Alejandro Echeverri',
    defaultUsername: 'aecheverri',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['ricardo gallego'],
    canonicalId: 'u-unitec-ricardo-gallego',
    displayName: 'Ricardo Gallego',
    defaultUsername: 'rgallego',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['empleados', 'co empleados'],
    canonicalId: 'u-unitec-empleados',
    displayName: 'Código Empleados (UNITEC)',
    defaultUsername: 'empleados_unitec',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['gerencia', 'co gerencia'],
    canonicalId: 'u-unitec-gerencia',
    displayName: 'Gerencia (UNITEC)',
    defaultUsername: 'gerencia_unitec',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['yeisson arbey gomez', 'yeisson gomez'],
    canonicalId: 'u-unitec-yeisson-gomez',
    displayName: 'Yeisson Arbey Gómez Ramírez',
    defaultUsername: 'ygomez',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['michael andres bernal', 'michael bernal'],
    canonicalId: 'u-unitec-michael-bernal',
    displayName: 'Michael Andrés Bernal Penagos',
    defaultUsername: 'mbernal',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['german cardenas medina', 'german cardenas'],
    canonicalId: 'u-unitec-german-cardenas',
    displayName: 'Germán Cárdenas Medina',
    defaultUsername: 'gcardenas',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['lina casarrubia'],
    canonicalId: 'u-unitec-lina-casarrubia',
    displayName: 'Lina Casarrubia',
    defaultUsername: 'lcasarrubia',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['john albeiro estrada', 'john estrada'],
    canonicalId: 'u-unitec-john-estrada',
    displayName: 'John Albeiro Estrada Toro',
    defaultUsername: 'jestrada',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['jhon fredy gallego', 'john fredy gallego'],
    canonicalId: 'u-unitec-jhon-gallego',
    displayName: 'Jhon Fredy Gallego Granada',
    defaultUsername: 'jgallego',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['laura milena garzon', 'laura garzon'],
    canonicalId: 'u-unitec-laura-garzon',
    displayName: 'Laura Milena Garzón Valderrama',
    defaultUsername: 'lgarzon',
    defaultPassword: 'Unitec2026',
  },
  {
    patterns: ['venezuela', 'codigo venezuela', 'co venezuela'],
    canonicalId: 'u-unitec-venezuela',
    displayName: 'Código Venezuela (Colombia)',
    defaultUsername: 'codigo_venezuela',
    defaultPassword: 'Unitec2026',
  },
];

function cleanSellerHintFromFilename(fileName: string): {
  isConsolidado: boolean;
  sellerHint: string;
} {
  const base = fileName.replace(/\.(xlsx|xls|csv)$/i, '').trim();
  const norm = normalizeSearchText(base.replace(/_/g, ' '));
  if (norm.includes('consolidado') || norm.includes('base clientes todos')) {
    return { isConsolidado: true, sellerHint: '' };
  }
  if (norm.includes('sin vendedor') || base.startsWith('00_')) {
    return { isConsolidado: false, sellerHint: '00_sin_vendedor' };
  }
  const stripped = base.replace(/^CO_/i, '').replace(/_/g, ' ').trim();
  return { isConsolidado: false, sellerHint: stripped };
}

export function resolveSellerBucket(
  rawSellerHint: string,
  existingUsers: User[]
): {
  bucketKey: string;
  sellerLabel: string;
  isUnassigned: boolean;
  matchedUserId: string;
  matchedUserName: string;
  willCreateUser: boolean;
  proposedNewUser?: User;
} {
  const norm = normalizeSearchText((rawSellerHint || '').replace(/_/g, ' '));
  if (!norm || norm === 'sin vendedor' || norm === '00 sin vendedor' || norm === 'sin asignar' || norm === '0' || norm === 'n/a') {
    return {
      bucketKey: '__unassigned__',
      sellerLabel: 'Sin Vendedor Asignado',
      isUnassigned: true,
      matchedUserId: '',
      matchedUserName: 'Sin Vendedor Asignado',
      willCreateUser: false,
    };
  }

  const known = KNOWN_UNITEC_SELLERS.find(k =>
    k.patterns.some(p => norm.includes(normalizeSearchText(p)) || normalizeSearchText(p).includes(norm))
  );

  if (known?.isUnassigned) {
    return {
      bucketKey: '__unassigned__',
      sellerLabel: 'Sin Vendedor Asignado',
      isUnassigned: true,
      matchedUserId: '',
      matchedUserName: 'Sin Vendedor Asignado',
      willCreateUser: false,
    };
  }

  // Try matching against existing Firestore/canonical users first
  if (known) {
    const byEmail = known.canonicalEmail
      ? existingUsers.find(u => (u.email || '').trim().toLowerCase() === known.canonicalEmail!.toLowerCase())
      : undefined;
    const byId = known.canonicalId
      ? existingUsers.find(u => u.id === known.canonicalId)
      : undefined;
    const byName = existingUsers.find(u => {
      const un = normalizeSearchText(u.name || '');
      return Boolean(un) && (un === normalizeSearchText(known.displayName) || known.patterns.some(p => un.includes(p)));
    });
    const matched = byEmail || byId || byName;
    if (matched) {
      const canonId = resolveCanonicalUserId(matched.id, existingUsers) || matched.id;
      return {
        bucketKey: canonId,
        sellerLabel: known.displayName,
        isUnassigned: false,
        matchedUserId: canonId,
        matchedUserName: matched.name || known.displayName,
        willCreateUser: false,
      };
    }

    const newId = known.canonicalId || `u-unitec-${norm.replace(/[^a-z0-9]+/g, '-')}`;
    const emailAddr =
      known.canonicalEmail || `${known.defaultUsername}@espaciosimportados.com.co`;
    return {
      bucketKey: newId,
      sellerLabel: known.displayName,
      isUnassigned: false,
      matchedUserId: newId,
      matchedUserName: known.displayName,
      willCreateUser: true,
      proposedNewUser: {
        id: newId,
        username: known.defaultUsername,
        name: known.displayName,
        email: emailAddr,
        password: known.defaultPassword,
        role: 'sales',
        country: 'Colombia',
        createdAt: new Date().toISOString(),
      },
    };
  }

  // Generic fallback match against existingUsers by full/partial name
  const directUser = existingUsers.find(u => {
    const un = normalizeSearchText(u.name || '');
    if (!un) return false;
    return un === norm || norm.includes(un) || un.includes(norm);
  });
  if (directUser) {
    const canonId = resolveCanonicalUserId(directUser.id, existingUsers) || directUser.id;
    return {
      bucketKey: canonId,
      sellerLabel: directUser.name,
      isUnassigned: false,
      matchedUserId: canonId,
      matchedUserName: directUser.name,
      willCreateUser: false,
    };
  }

  const slug = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'asesor';
  const newId = `u-unitec-${slug}`;
  const cleanTitle = rawSellerHint.replace(/_/g, ' ').trim();
  const uname = slug.replace(/-/g, '').slice(0, 18);
  return {
    bucketKey: newId,
    sellerLabel: cleanTitle,
    isUnassigned: false,
    matchedUserId: newId,
    matchedUserName: cleanTitle,
    willCreateUser: true,
    proposedNewUser: {
      id: newId,
      username: uname,
      name: cleanTitle,
      email: `${uname}@espaciosimportados.com.co`,
      password: 'Unitec2026',
      role: 'sales',
      country: 'Colombia',
      createdAt: new Date().toISOString(),
    },
  };
}

function parseNumericCell(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
  const raw = String(val).trim();
  if (!raw || raw === '-' || raw.toLowerCase() === 'n/a') return 0;

  const isNegative = raw.startsWith('-') || (raw.startsWith('(') && raw.endsWith(')'));
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  if (!cleaned) return 0;

  // Handle Colombian thousands dots e.g. "12.450.000" or "12.450.000,50"
  let numeric = 0;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    numeric = parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    numeric = parseFloat(cleaned.replace(/,/g, ''));
  } else {
    numeric = parseFloat(cleaned.replace(/,/g, '.'));
  }
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(isNegative ? -numeric : numeric);
}

function parseOptionalIntCell(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : null;
  const s = String(val).trim();
  if (!s || s === '-' || s.toLowerCase().includes('sin')) return null;
  const digits = s.replace(/[^\d-]/g, '');
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

function parseExcelDateCell(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString().split('T')[0];
  }
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    // Excel serial date -> UTC JS Date
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  }
  const s = String(val).trim();
  if (!s || s === '-' || s.toLowerCase().includes('sin compra') || s.toLowerCase() === 'n/a') {
    return '';
  }
  const iso = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return s;
}

function classifyUnitecSegment(
  rawEstado: string,
  diasSinComprar: number | null,
  numFacturas: number | null
): {
  segment: UnitecClientSegment;
  label: string;
  crmStatus: LeadStatus;
  priority: Priority;
} {
  const norm = normalizeSearchText(rawEstado);

  if (norm.includes('riesgo') || norm.includes('61-120') || norm.includes('61 a 120')) {
    return {
      segment: 'en_riesgo',
      label: rawEstado.trim() || 'En riesgo (61-120 días)',
      crmStatus: 'no_contactado',
      priority: 'high',
    };
  }

  if (norm.includes('inactivo') || norm.includes('+120') || norm.includes('>120') || norm.includes('mas de 120')) {
    return {
      segment: 'inactivo',
      label: rawEstado.trim() || 'Inactivo (+120 días)',
      crmStatus: 'no_contactado',
      priority: 'high',
    };
  }

  if (norm.includes('sin compra') || norm.includes('sin factura') || norm.includes('prospecto')) {
    return {
      segment: 'sin_compras',
      label: rawEstado.trim() || 'Sin compras desde oct-2025',
      crmStatus: 'no_contactado',
      priority: 'low',
    };
  }

  if (norm.includes('activo') || norm.includes('<=60') || norm.includes('≤60')) {
    return {
      segment: 'activo',
      label: rawEstado.trim() || 'Activo (≤60 días)',
      crmStatus: 'cerrado',
      priority: 'medium',
    };
  }

  // Fallback inference from diasSinComprar / numFacturas
  if (numFacturas === 0 || (diasSinComprar === null && !rawEstado.trim())) {
    return {
      segment: 'sin_compras',
      label: 'Sin compras desde oct-2025',
      crmStatus: 'no_contactado',
      priority: 'low',
    };
  }
  if (diasSinComprar !== null) {
    if (diasSinComprar <= 60) {
      return {
        segment: 'activo',
        label: 'Activo (≤60 días)',
        crmStatus: 'cerrado',
        priority: 'medium',
      };
    }
    if (diasSinComprar <= 120) {
      return {
        segment: 'en_riesgo',
        label: 'En riesgo (61-120 días)',
        crmStatus: 'no_contactado',
        priority: 'high',
      };
    }
    return {
      segment: 'inactivo',
      label: 'Inactivo (+120 días)',
      crmStatus: 'no_contactado',
      priority: 'high',
    };
  }

  return {
    segment: 'sin_compras',
    label: rawEstado.trim() || 'Sin compras desde oct-2025',
    crmStatus: 'no_contactado',
    priority: 'low',
  };
}

interface ColumnIndexMap {
  nit: number;
  razonSocial: number;
  nombreComercial: number;
  contacto: number;
  telefono: number;
  celular: number;
  email: number;
  direccion: number;
  ciudad: number;
  vendedor: number;
  estadoCliente: number;
  ultimaCompra: number;
  diasSinComprar: number;
  numFacturas: number;
  ventaOct2025: number;
  venta90Dias: number;
  saldo: number;
  carteraVencida: number;
  cupo: number;
  plazo: number;
}

function detectHeaderAndColumns(rows: unknown[][]): {
  headerRowIdx: number;
  cols: ColumnIndexMap;
} | null {
  const maxScan = Math.min(rows.length, 25);

  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length < 3) continue;

    const normCells = row.map(c => normalizeSearchText(c ?? ''));
    const nonEmptyCount = normCells.filter(Boolean).length;
    if (nonEmptyCount < 2) continue;

    const isNitHeader = (h: string) =>
      /\bnit\b/.test(h) || /\bcedula\b/.test(h) || h === 'identificacion' || h === 'documento' || h === 'codigo cliente';
    const isRazonHeader = (h: string) =>
      h.includes('razon social') ||
      h.includes('nombre comercial') ||
      h === 'cliente' ||
      h === 'nombre cliente' ||
      h === 'tercero' ||
      h === 'empresa';

    const hasNit = normCells.some(isNitHeader);
    const hasRazon = normCells.some(isRazonHeader);

    if (!hasNit && !hasRazon) continue;

    const findCol = (matchers: ((h: string) => boolean)[]): number => {
      for (const fn of matchers) {
        const idx = normCells.findIndex(fn);
        if (idx >= 0) return idx;
      }
      return -1;
    };

    const cols: ColumnIndexMap = {
      nit: findCol([isNitHeader]),
      razonSocial: findCol([
        h => h.includes('razon social'),
        h => h === 'cliente' || h === 'nombre cliente' || h === 'tercero' || h === 'empresa',
      ]),
      nombreComercial: findCol([
        h => h.includes('nombre comercial') || h.includes('establecimiento') || h.includes('sucursal'),
      ]),
      contacto: findCol([
        h => h === 'contacto' || h.includes('nombre contacto') || h.includes('persona contacto') || h.includes('representante'),
      ]),
      telefono: findCol([
        h => h === 'telefono' || h === 'tel' || h.includes('telefono fijo') || (h.includes('telefono') && !h.includes('celular')),
      ]),
      celular: findCol([
        h => h.includes('celular') || h.includes('movil') || h.includes('whatsapp'),
      ]),
      email: findCol([
        h => h.includes('email') || h.includes('correo') || h.includes('e-mail'),
      ]),
      direccion: findCol([
        h => h.includes('direccion') || h.includes('domicilio'),
      ]),
      ciudad: findCol([
        h => h === 'ciudad' || h.includes('ciudad') || h.includes('municipio'),
      ]),
      vendedor: findCol([
        h => h === 'vendedor' || h.includes('nombre vendedor') || h.includes('asesor') || h.includes('ejecutivo'),
      ]),
      estadoCliente: findCol([
        h => h.includes('estado') || h.includes('segmento') || h.includes('clasificacion'),
      ]),
      ultimaCompra: findCol([
        h => h.includes('ultima compra') || h.includes('ult compra') || h.includes('ult. compra') || h.includes('fecha ultima'),
      ]),
      diasSinComprar: findCol([
        h => h.includes('dias sin comprar') || h.includes('dias inactivo') || h.includes('dias ultima'),
      ]),
      numFacturas: findCol([
        h => h.includes('facturas') || h.includes('nro fact') || h.includes('num fact'),
      ]),
      ventaOct2025: findCol([
        h => (h.includes('venta') && (h.includes('oct') || h.includes('2025') || h.includes('historica') || h.includes('acum'))),
        h => h === 'venta neta' || h === 'ventas netas' || h === 'total venta',
      ]),
      venta90Dias: findCol([
        h => h.includes('90') && (h.includes('venta') || h.includes('dias') || h.includes('ultimos')),
      ]),
      saldo: findCol([
        h => (h === 'saldo' || h.includes('saldo total') || h.includes('saldo cartera')) && !h.includes('vencid'),
      ]),
      carteraVencida: findCol([
        h => h.includes('vencid') || h.includes('mora'),
      ]),
      cupo: findCol([
        h => h.includes('cupo'),
      ]),
      plazo: findCol([
        h => h.includes('plazo') || h.includes('condicion pago'),
      ]),
    };

    return { headerRowIdx: r, cols };
  }

  return null;
}

function formatCopCompact(val: number): string {
  if (!val) return '$0';
  return '$' + Math.round(val).toLocaleString('es-CO');
}

export async function parseUnitecExcelFiles(
  files: File[],
  existingUsers: User[],
  actorName: string
): Promise<ParsedUnitecImportResult> {
  // Sort so specific seller files & 00_SIN_VENDEDOR are parsed BEFORE Consolidado
  const sortedFiles = [...files].sort((a, b) => {
    const aInfo = cleanSellerHintFromFilename(a.name);
    const bInfo = cleanSellerHintFromFilename(b.name);
    if (aInfo.isConsolidado !== bInfo.isConsolidado) {
      return aInfo.isConsolidado ? 1 : -1;
    }
    return a.name.localeCompare(b.name);
  });

  const leadsMap = new Map<string, Lead>();
  const bucketsMap = new Map<string, SellerBucketSummary>();
  const filesProcessed: ParsedUnitecImportResult['filesProcessed'] = [];
  let totalDuplicatesSkipped = 0;
  const nowIso = new Date().toISOString();

  for (const file of sortedFiles) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    const fileMeta = cleanSellerHintFromFilename(file.name);

    // Choose the main client data sheet (skip "Resumen" / "Por Vendedor" sheets)
    let chosenSheetName = '';
    let chosenRows: unknown[][] = [];
    let chosenDetection: { headerRowIdx: number; cols: ColumnIndexMap } | null = null;

    const candidateSheets = [...workbook.SheetNames].sort((sA, sB) => {
      const nA = normalizeSearchText(sA);
      const nB = normalizeSearchText(sB);
      const isSummaryA = nA.includes('resumen') || nA.includes('por vendedor') || nA.includes('instruccion');
      const isSummaryB = nB.includes('resumen') || nB.includes('por vendedor') || nB.includes('instruccion');
      if (isSummaryA !== isSummaryB) return isSummaryA ? 1 : -1;
      return 0;
    });

    for (const sheetName of candidateSheets) {
      const nSheet = normalizeSearchText(sheetName);
      if (nSheet === 'resumen' || nSheet.startsWith('resumen ')) continue;

      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
      const detection = detectHeaderAndColumns(rows);
      if (detection) {
        chosenSheetName = sheetName;
        chosenRows = rows;
        chosenDetection = detection;
        break;
      }
    }

    // Fallback: check all sheets if none matched above
    if (!chosenDetection) {
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
        const detection = detectHeaderAndColumns(rows);
        if (detection) {
          chosenSheetName = sheetName;
          chosenRows = rows;
          chosenDetection = detection;
          break;
        }
      }
    }

    if (!chosenDetection) {
      filesProcessed.push({
        fileName: file.name,
        sheetName: 'Sin hoja de clientes detectada',
        rowsRead: 0,
        isConsolidado: fileMeta.isConsolidado,
        duplicatesSkipped: 0,
      });
      continue;
    }

    const { headerRowIdx, cols } = chosenDetection;
    let fileRowsAdded = 0;
    let fileDuplicates = 0;

    for (let r = headerRowIdx + 1; r < chosenRows.length; r++) {
      const row = chosenRows[r];
      if (!Array.isArray(row)) continue;

      const getStr = (idx: number): string =>
        idx >= 0 && row[idx] !== undefined && row[idx] !== null ? String(row[idx]).trim() : '';

      const rawNit = getStr(cols.nit);
      const rawRazon = getStr(cols.razonSocial);
      const rawComercial = getStr(cols.nombreComercial);
      const rawContacto = getStr(cols.contacto);

      if (!rawNit && !rawRazon && !rawComercial) continue;

      // Skip summary/total footer rows
      const firstNonEmptyNorm = normalizeSearchText(rawNit || rawRazon);
      if (
        firstNonEmptyNorm === 'total' ||
        firstNonEmptyNorm.startsWith('total ') ||
        firstNonEmptyNorm === 'totales' ||
        firstNonEmptyNorm.startsWith('fuente:') ||
        firstNonEmptyNorm.startsWith('nota:')
      ) {
        continue;
      }

      const cleanNitKey = rawNit.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const ciudad = getStr(cols.ciudad);
      const empresaDisplay = rawRazon || rawComercial || rawContacto || `Cliente NIT ${rawNit}`;
      const fallbackSlug = normalizeSearchText(`${empresaDisplay}-${ciudad}`).replace(/[^a-z0-9]+/g, '-').slice(0, 48);
      const deterministicId = cleanNitKey
        ? `unitec-co-${cleanNitKey}`
        : `unitec-co-${fallbackSlug || r}`;

      if (leadsMap.has(deterministicId)) {
        fileDuplicates += 1;
        totalDuplicatesSkipped += 1;
        continue;
      }

      // Seller resolution: individual file name wins; Consolidado uses row seller column
      const rowSellerCol = getStr(cols.vendedor);
      const effectiveSellerHint = fileMeta.isConsolidado
        ? rowSellerCol || '00_sin_vendedor'
        : fileMeta.sellerHint || rowSellerCol || '00_sin_vendedor';

      const sellerResolution = resolveSellerBucket(effectiveSellerHint, existingUsers);

      const telefonoFijo = getStr(cols.telefono);
      const celular = getStr(cols.celular);
      const primaryPhone = celular || telefonoFijo || '';
      const email = getStr(cols.email);
      const direccion = getStr(cols.direccion);
      const rawEstado = getStr(cols.estadoCliente);
      const ultimaCompra = parseExcelDateCell(cols.ultimaCompra >= 0 ? row[cols.ultimaCompra] : '');
      const diasSinComprar = parseOptionalIntCell(cols.diasSinComprar >= 0 ? row[cols.diasSinComprar] : null);
      const numFacturas = parseOptionalIntCell(cols.numFacturas >= 0 ? row[cols.numFacturas] : null);
      const ventaOct2025 = parseNumericCell(cols.ventaOct2025 >= 0 ? row[cols.ventaOct2025] : 0);
      const venta90Dias = parseNumericCell(cols.venta90Dias >= 0 ? row[cols.venta90Dias] : 0);
      const saldo = parseNumericCell(cols.saldo >= 0 ? row[cols.saldo] : 0);
      const carteraVencida = parseNumericCell(cols.carteraVencida >= 0 ? row[cols.carteraVencida] : 0);
      const cupo = parseNumericCell(cols.cupo >= 0 ? row[cols.cupo] : 0);
      const plazo = getStr(cols.plazo);

      const segInfo = classifyUnitecSegment(rawEstado, diasSinComprar, numFacturas);

      // Adjust priority: Inactivos without historical sales -> medium, with sales -> high
      const finalPriority: Priority =
        segInfo.segment === 'en_riesgo'
          ? 'high'
          : segInfo.segment === 'inactivo'
          ? ventaOct2025 > 0
            ? 'high'
            : 'medium'
          : segInfo.priority;

      const contactDisplay = rawContacto || rawComercial || rawRazon || 'Contacto Comercial';
      const detailParts: string[] = [
        `Segmento UNITEC: ${segInfo.label}`,
        rawNit ? `NIT/CC: ${rawNit}` : '',
        rawComercial && rawComercial !== rawRazon ? `Nombre Comercial: ${rawComercial}` : '',
        ciudad ? `Ciudad: ${ciudad}` : '',
        direccion ? `Dirección: ${direccion}` : '',
        ultimaCompra ? `Última compra: ${ultimaCompra}` : 'Sin facturas desde oct-2025',
        diasSinComprar !== null ? `Días sin comprar: ${diasSinComprar}` : '',
        numFacturas !== null ? `Facturas: ${numFacturas}` : '',
        ventaOct2025 ? `Venta oct-2025: ${formatCopCompact(ventaOct2025)}` : '',
        venta90Dias ? `Venta 90d: ${formatCopCompact(venta90Dias)}` : '',
        saldo ? `Saldo: ${formatCopCompact(saldo)}` : '',
        carteraVencida ? `Cartera vencida: ${formatCopCompact(carteraVencida)}` : '',
        cupo ? `Cupo: ${formatCopCompact(cupo)}` : '',
        plazo ? `Plazo: ${plazo}` : '',
        telefonoFijo && celular && telefonoFijo !== celular ? `Tel fijo: ${telefonoFijo}` : '',
      ].filter(Boolean);

      const leadRecord: Lead = {
        id: deterministicId,
        nombre: contactDisplay,
        apellido: '',
        empresa: empresaDisplay,
        nombreComercial: rawComercial || undefined,
        nit: rawNit || undefined,
        pais: 'Colombia',
        ciudad: ciudad || undefined,
        direccion: direccion || undefined,
        celular: celular || undefined,
        categoriaOrigen: 'Base Clientes UNITEC Colombia',
        estado: segInfo.crmStatus,
        valorEstimado: ventaOct2025 || venta90Dias || cupo || 0,
        email: email || '',
        telefono: primaryPhone,
        detalles: detailParts.join(' | '),
        assignedTo: sellerResolution.isUnassigned ? '' : sellerResolution.matchedUserId,
        createdBy: sellerResolution.isUnassigned ? '' : sellerResolution.matchedUserId,
        createdByName: sellerResolution.matchedUserName,
        priority: finalPriority,
        lastContacted: ultimaCompra ? `${ultimaCompra}T12:00:00.000Z` : nowIso,
        segmentoCliente: segInfo.segment,
        estadoClienteLabel: segInfo.label,
        ultimaCompra: ultimaCompra || undefined,
        diasSinComprar,
        numFacturas,
        ventaNetaHistorica: ventaOct2025,
        ventaUltimos90Dias: venta90Dias,
        saldoCartera: saldo,
        carteraVencida,
        cupoCredito: cupo,
        plazoCredito: plazo || undefined,
        codigoVendedor: sellerResolution.sellerLabel,
        notas: [],
        historial: [
          {
            id: `h-unitec-${cleanNitKey || r}`,
            eventType: 'creation',
            field: 'Carga Base UNITEC Colombia',
            previousValue: 'Excel UNITEC',
            newValue: `${segInfo.label} (${sellerResolution.sellerLabel})`,
            action: `Importado desde ${file.name} • ${segInfo.label}`,
            timestamp: nowIso,
            user: actorName || 'Administrador',
          },
        ],
        deleted: false,
      };

      leadsMap.set(deterministicId, leadRecord);
      fileRowsAdded += 1;

      // Update seller bucket stats
      const existingBucket = bucketsMap.get(sellerResolution.bucketKey);
      if (!existingBucket) {
        bucketsMap.set(sellerResolution.bucketKey, {
          bucketKey: sellerResolution.bucketKey,
          sellerLabel: sellerResolution.sellerLabel,
          sourceFiles: [file.name],
          isUnassigned: sellerResolution.isUnassigned,
          matchedUserId: sellerResolution.matchedUserId,
          matchedUserName: sellerResolution.matchedUserName,
          willCreateUser: sellerResolution.willCreateUser,
          proposedNewUser: sellerResolution.proposedNewUser,
          totalClients: 1,
          activos: segInfo.segment === 'activo' ? 1 : 0,
          enRiesgo: segInfo.segment === 'en_riesgo' ? 1 : 0,
          inactivos: segInfo.segment === 'inactivo' ? 1 : 0,
          sinCompras: segInfo.segment === 'sin_compras' ? 1 : 0,
          oneInvoiceCount: numFacturas === 1 ? 1 : 0,
          totalHistoricalSales: ventaOct2025,
        });
      } else {
        if (!existingBucket.sourceFiles.includes(file.name)) {
          existingBucket.sourceFiles.push(file.name);
        }
        existingBucket.totalClients += 1;
        if (segInfo.segment === 'activo') existingBucket.activos += 1;
        else if (segInfo.segment === 'en_riesgo') existingBucket.enRiesgo += 1;
        else if (segInfo.segment === 'inactivo') existingBucket.inactivos += 1;
        else existingBucket.sinCompras += 1;
        if (numFacturas === 1) existingBucket.oneInvoiceCount += 1;
        existingBucket.totalHistoricalSales += ventaOct2025;
      }
    }

    filesProcessed.push({
      fileName: file.name,
      sheetName: chosenSheetName,
      rowsRead: fileRowsAdded,
      isConsolidado: fileMeta.isConsolidado,
      duplicatesSkipped: fileDuplicates,
    });
  }

  const allLeads = Array.from(leadsMap.values());
  const buckets = Array.from(bucketsMap.values()).sort((a, b) => b.totalClients - a.totalClients);

  let activos = 0;
  let enRiesgo = 0;
  let inactivos = 0;
  let sinCompras = 0;
  let unassigned = 0;
  let oneInvoice = 0;

  for (const l of allLeads) {
    if (l.segmentoCliente === 'activo') activos += 1;
    else if (l.segmentoCliente === 'en_riesgo') enRiesgo += 1;
    else if (l.segmentoCliente === 'inactivo') inactivos += 1;
    else sinCompras += 1;

    if (!l.assignedTo) unassigned += 1;
    if (l.numFacturas === 1) oneInvoice += 1;
  }

  return {
    leads: allLeads,
    buckets,
    filesProcessed,
    totals: {
      totalUniqueClients: allLeads.length,
      activos,
      enRiesgo,
      inactivos,
      sinCompras,
      unassigned,
      oneInvoice,
      duplicatesSkipped: totalDuplicatesSkipped,
    },
  };
}

export interface ExcelDelegationRestoreAssignment {
  leadId: string;
  fromOwnerId: string;
  toOwnerId: string;
  toOwnerName: string;
}

export interface ExcelDelegationRestorePlan {
  totalUnitecLeads: number;
  leadsAlreadyMatching: number;
  unassignedCount: number;
  assignments: ExcelDelegationRestoreAssignment[];
  usersToCreate: User[];
  buckets: SellerBucketSummary[];
}

/**
 * Inspects already-imported UNITEC leads in Firestore using their preserved `codigoVendedor`
 * field (from the 25 original Excel files), matches every seller to existing CRM users,
 * prepares missing user profiles to be created automatically, and produces the exact
 * reassignment plan to restore the complete historical delegation by seller.
 */
export function computeExcelDelegationRestorePlan(
  leads: Lead[],
  existingUsers: User[]
): ExcelDelegationRestorePlan {
  const unitecLeads = leads.filter(
    l => !l.deleted && (String(l.id).startsWith('unitec-co-') || Boolean((l.codigoVendedor || '').trim()))
  );

  const bucketsMap = new Map<string, SellerBucketSummary>();
  const usersToCreateMap = new Map<string, User>();
  const assignments: ExcelDelegationRestoreAssignment[] = [];
  let leadsAlreadyMatching = 0;
  let unassignedCount = 0;

  for (const lead of unitecLeads) {
    const rawSeller = (lead.codigoVendedor || '').trim() || '00_sin_vendedor';
    const resolution = resolveSellerBucket(rawSeller, existingUsers);
    const targetOwnerId = resolution.isUnassigned ? '' : resolution.matchedUserId;
    const targetOwnerName = resolution.isUnassigned
      ? 'Sin Vendedor Asignado'
      : resolution.matchedUserName;

    if (resolution.isUnassigned) {
      unassignedCount += 1;
    }

    if (resolution.willCreateUser && resolution.proposedNewUser) {
      if (!usersToCreateMap.has(resolution.proposedNewUser.id)) {
        usersToCreateMap.set(resolution.proposedNewUser.id, resolution.proposedNewUser);
      }
    }

    const currentOwnerId = getEffectiveLeadOwnerId(lead, existingUsers);
    if (currentOwnerId !== targetOwnerId) {
      assignments.push({
        leadId: String(lead.id),
        fromOwnerId: currentOwnerId,
        toOwnerId: targetOwnerId,
        toOwnerName: targetOwnerName,
      });
    } else {
      leadsAlreadyMatching += 1;
    }

    const existingBucket = bucketsMap.get(resolution.bucketKey);
    const histSales = Number(lead.ventaNetaHistorica ?? lead.valorEstimado ?? 0);
    if (!existingBucket) {
      bucketsMap.set(resolution.bucketKey, {
        bucketKey: resolution.bucketKey,
        sellerLabel: resolution.sellerLabel,
        sourceFiles: [],
        isUnassigned: resolution.isUnassigned,
        matchedUserId: resolution.matchedUserId,
        matchedUserName: targetOwnerName,
        willCreateUser: resolution.willCreateUser,
        proposedNewUser: resolution.proposedNewUser,
        totalClients: 1,
        activos: lead.segmentoCliente === 'activo' ? 1 : 0,
        enRiesgo: lead.segmentoCliente === 'en_riesgo' ? 1 : 0,
        inactivos: lead.segmentoCliente === 'inactivo' ? 1 : 0,
        sinCompras: lead.segmentoCliente === 'sin_compras' || !lead.segmentoCliente ? 1 : 0,
        oneInvoiceCount: lead.numFacturas === 1 ? 1 : 0,
        totalHistoricalSales: histSales,
      });
    } else {
      existingBucket.totalClients += 1;
      if (lead.segmentoCliente === 'activo') existingBucket.activos += 1;
      else if (lead.segmentoCliente === 'en_riesgo') existingBucket.enRiesgo += 1;
      else if (lead.segmentoCliente === 'inactivo') existingBucket.inactivos += 1;
      else existingBucket.sinCompras += 1;
      if (lead.numFacturas === 1) existingBucket.oneInvoiceCount += 1;
      existingBucket.totalHistoricalSales += histSales;
    }
  }

  const buckets = Array.from(bucketsMap.values()).sort((a, b) => b.totalClients - a.totalClients);
  const usersToCreate = Array.from(usersToCreateMap.values()).sort((a, b) =>
    (a.name || '').localeCompare(b.name || '')
  );

  return {
    totalUnitecLeads: unitecLeads.length,
    leadsAlreadyMatching,
    unassignedCount,
    assignments,
    usersToCreate,
    buckets,
  };
}

