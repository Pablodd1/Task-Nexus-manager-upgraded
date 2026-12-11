import { Lead, LeadStatus, Priority, Task, User, ViewType } from '../types';
import { COMMON_COUNTRIES, MONTH_OPTIONS } from '../utils';

export type VoiceIntentAction =
  | {
      type: 'navigate';
      view: ViewType;
      requiresAdmin?: boolean;
      feedback: string;
    }
  | {
      type: 'open_new_lead_modal';
      feedback: string;
    }
  | {
      type: 'create_lead';
      nombre: string;
      apellido?: string;
      empresa?: string;
      pais?: string;
      telefono?: string;
      email?: string;
      valorEstimado?: number;
      detalles?: string;
      esClienteLinkedin?: boolean;
      estado?: LeadStatus;
      priority?: Priority;
      feedback: string;
    }
  | {
      type: 'open_lead';
      leadId: string;
      feedback: string;
    }
  | {
      type: 'update_lead';
      leadId?: string;
      estado?: LeadStatus;
      priority?: Priority;
      valorEstimado?: number;
      pais?: string;
      empresa?: string;
      telefono?: string;
      email?: string;
      esClienteLinkedin?: boolean;
      detalles?: string;
      feedback: string;
    }
  | {
      type: 'add_note';
      leadId?: string;
      content: string;
      autoSave: boolean;
      closeAfterSave?: boolean;
      feedback: string;
    }
  | {
      type: 'create_task';
      leadId?: string;
      title: string;
      dueDate: string;
      dueTime?: string;
      priority?: Priority;
      feedback: string;
    }
  | {
      type: 'complete_task';
      taskId?: string;
      query?: string;
      feedback: string;
    }
  | {
      type: 'filter_crm';
      targetView?: 'dashboard' | 'pipeline' | 'tasks';
      search?: string;
      country?: string;
      month?: string;
      day?: string;
      origin?: string;
      priority?: Priority | 'all';
      advisorId?: string;
      stateGroup?: 'all' | 'nuevo' | 'en_proceso' | 'cerrado';
      taskTab?: 'pending' | 'my' | 'today' | 'overdue' | 'completed' | 'all';
      clear?: boolean;
      feedback: string;
    }
  | {
      type: 'export_csv';
      targetView?: 'dashboard' | 'pipeline';
      feedback: string;
    }
  | {
      type: 'modal_control';
      modalAction:
        | 'save_note'
        | 'save_note_and_close'
        | 'save_lead'
        | 'close_modal'
        | 'clear_note'
        | 'set_tab'
        | 'set_field';
      tab?: 'tasks' | 'messages' | 'notes' | 'changelog' | 'ai';
      field?: string;
      value?: string;
      feedback: string;
    }
  | {
      type: 'system_action';
      systemAction:
        | 'open_manual'
        | 'close_manual'
        | 'show_legend'
        | 'hide_legend'
        | 'stop_mic'
        | 'clear_notifications'
        | 'create_backup'
        | 'logout'
        | 'scroll_down'
        | 'scroll_up';
      feedback: string;
    }
  | {
      type: 'dom_click';
      targetText: string;
      feedback: string;
    }
  | {
      type: 'dom_focus';
      targetField: string;
      feedback: string;
    }
  | {
      type: 'dictate_active_field';
      text: string;
      feedback: string;
    };

export interface SpanishVoiceParseContext {
  currentView: ViewType;
  isModalOpen: boolean;
  selectedLead: Lead | null;
  leads: Lead[];
  tasks: Task[];
  users: User[];
  currentUser: User;
  isAdmin: boolean;
  now?: Date;
}

export interface SpanishVoiceParseResult {
  actions: VoiceIntentAction[];
  confidence: 'high' | 'medium' | 'low';
  needsAiFallback: boolean;
}

export function normalizeSpanish(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:()"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CORPORATE_STOPWORDS = new Set([
  'sas',
  'sa',
  'ltda',
  'cia',
  'inc',
  'llc',
  'corp',
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'y',
  'en'
]);

function stripCorporateNoise(str: string): string {
  return normalizeSpanish(str)
    .split(' ')
    .filter(tok => tok && !CORPORATE_STOPWORDS.has(tok))
    .join(' ');
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0)
  );
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[a.length][b.length];
}

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return 0.9;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 3) return a === b ? 1 : 0;
  const dist = editDistance(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

/**
 * Strips polite conversational Spanish prefixes and suffixes so natural speech
 * ("Por favor muéstrame...", "Oye necesito que abras...", "Me ayudas a...") maps cleanly.
 */
export function stripPoliteSpanishWrappers(raw: string): string {
  let cleaned = raw.trim();
  const prefixPatterns = [
    /^(?:hola|oye|ey|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches|asistente|sistema|crm)[,\s]+/i,
    /^(?:por\s+favor|porfa|hazme\s+el\s+favor\s+de|me\s+haces\s+el\s+favor\s+de)[,\s]+/i,
    /^(?:necesito\s+que|quiero\s+que|quisiera\s+que|me\s+gustar[ií]a\s+que)\s+/i,
    /^(?:necesito|quiero|quisiera|me\s+gustar[ií]a|deseo)\s+/i,
    /^(?:me\s+puedes|podr[ií]as|puedes|me\s+ayudas\s+a|ay[uú]dame\s+a|vamos\s+a)\s+/i,
    /^(?:entonces|ahora|listo)[,\s]+/i
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const pat of prefixPatterns) {
      const next = cleaned.replace(pat, '').trim();
      if (next !== cleaned && next.length > 0) {
        cleaned = next;
        changed = true;
      }
    }
  }

  cleaned = cleaned
    .replace(/[,\s]+(?:por\s+favor|porfa|muchas\s+gracias|gracias)\s*[.!?]*$/i, '')
    .trim();

  return cleaned || raw.trim();
}

/**
 * Fuzzy lead lookup tolerant to partial names, company names, accents, and STT phonetic spelling.
 */
export function fuzzyFindLead(query: string, leads: Lead[]): Lead | null {
  const normQ = normalizeSpanish(query)
    .replace(/^(?:el\s+|la\s+|los\s+|las\s+)?(?:cliente|prospecto|lead|empresa|compania|cuenta|senor|senora|don|dona)\s+/i, '')
    .trim();
  if (!normQ || normQ.length < 2) return null;

  const cleanQ = stripCorporateNoise(normQ) || normQ;
  const qCompact = cleanQ.replace(/\s+/g, '');
  const qTokens = cleanQ.split(' ').filter(t => t.length >= 2);

  let bestLead: Lead | null = null;
  let bestScore = 0;

  for (const lead of leads) {
    if (!lead || lead.deleted) continue;
    const fullName = normalizeSpanish(`${lead.nombre || ''} ${lead.apellido || ''}`);
    const company = normalizeSpanish(lead.empresa || '');
    const cleanName = stripCorporateNoise(fullName);
    const cleanComp = stripCorporateNoise(company);

    let score = 0;

    if (fullName === normQ || company === normQ || cleanName === cleanQ || cleanComp === cleanQ) {
      score = 1.0;
    } else if (
      qCompact.length >= 3 &&
      (cleanName.replace(/\s+/g, '') === qCompact || cleanComp.replace(/\s+/g, '') === qCompact)
    ) {
      score = 0.97;
    } else if (
      cleanQ.length >= 3 &&
      ((cleanComp && cleanComp.includes(cleanQ)) || (cleanName && cleanName.includes(cleanQ)))
    ) {
      score = 0.91;
    } else if (
      cleanQ.length >= 4 &&
      ((cleanComp && cleanComp.length >= 3 && cleanQ.includes(cleanComp)) ||
        (cleanName && cleanName.length >= 3 && cleanQ.includes(cleanName)))
    ) {
      score = 0.86;
    } else if (qTokens.length > 0) {
      const candidateTokens = Array.from(
        new Set([...cleanName.split(' '), ...cleanComp.split(' ')].filter(Boolean))
      );
      if (candidateTokens.length > 0) {
        let matchedSum = 0;
        for (const qt of qTokens) {
          let maxTokSim = 0;
          for (const ct of candidateTokens) {
            const sim = tokenSimilarity(qt, ct);
            if (sim > maxTokSim) maxTokSim = sim;
          }
          matchedSum += maxTokSim;
        }
        const avgSim = matchedSum / qTokens.length;
        if (avgSim >= 0.78) {
          score = avgSim * 0.85;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestLead = lead;
    }
  }

  return bestScore >= 0.74 ? bestLead : null;
}

/**
 * Finds a client/company mentioned inside a longer Spanish sentence (e.g. "agrega nota a JG Decor que pidió muestras").
 */
export function extractMentionedLeadFromSentence(
  sentence: string,
  leads: Lead[]
): { lead: Lead; matchedPhrase: string } | null {
  const normSent = normalizeSpanish(sentence);
  if (!normSent) return null;

  let best: { lead: Lead; matchedPhrase: string; length: number } | null = null;

  for (const lead of leads) {
    if (!lead || lead.deleted) continue;
    const candidates = [
      `${lead.nombre || ''} ${lead.apellido || ''}`.trim(),
      lead.empresa || '',
      stripCorporateNoise(lead.empresa || ''),
      lead.nombre || ''
    ]
      .map(s => normalizeSpanish(s))
      .filter(s => s.length >= 3);

    for (const cand of candidates) {
      // Require word-boundary match so short names don't match inside unrelated words
      const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i');
      if (regex.test(normSent)) {
        if (!best || cand.length > best.length) {
          best = { lead, matchedPhrase: cand, length: cand.length };
        }
      }
    }
  }

  return best ? { lead: best.lead, matchedPhrase: best.matchedPhrase } : null;
}

export function fuzzyFindAdvisor(query: string, users: User[]): User | null {
  const normQ = normalizeSpanish(query)
    .replace(
      /^(?:ver\s+|mostrar\s+|muestrame\s+|filtrar\s+por\s+)?(?:la\s+|el\s+|los\s+)?(?:asesor|vendedor|ejecutivo|usuario|perfil\s+de|clientes\s+de|cartera\s+de|gestion\s+de|tareas\s+de|pendientes\s+de)\s+/i,
      ''
    )
    .trim();
  if (!normQ || normQ.length < 3) return null;

  for (const u of users) {
    const uName = normalizeSpanish(u.name || '');
    const uUser = normalizeSpanish(u.username || '');
    if ((uName && uName === normQ) || (uUser && uUser === normQ)) return u;
  }

  const qWords = normQ.split(' ').filter(w => w.length >= 3);

  let bestUser: User | null = null;
  let bestScore = 0;

  for (const u of users) {
    const uName = normalizeSpanish(u.name || '');
    if (!uName) continue;
    if (new RegExp(`(?:^|\\s)${uName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`, 'i').test(normQ)) {
      if (uName.length > bestScore) {
        bestScore = uName.length + 10;
        bestUser = u;
      }
      continue;
    }
    const tokens = uName.split(' ').filter(t => t.length >= 3);
    const matchedTokens = tokens.filter(t =>
      qWords.some(qw => qw === t || (qw.length >= 4 && tokenSimilarity(t, qw) >= 0.86))
    );
    if (matchedTokens.length > 0 && matchedTokens.length >= bestScore) {
      bestScore = matchedTokens.length;
      bestUser = u;
    }
  }

  return bestUser;
}

export function fuzzyFindTask(query: string, tasks: Task[], leads: Lead[]): Task | null {
  const normQ = normalizeSpanish(query)
    .replace(/^(?:la\s+|el\s+)?(?:tarea|compromiso|recordatorio|pendiente|seguimiento)\s+(?:de\s+|para\s+|con\s+)?/i, '')
    .trim();
  if (!normQ) return null;

  // Prefer pending tasks first
  const sortedTasks = [...tasks].sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));

  // 1. Direct match on task title or leadNombre / leadEmpresa
  for (const t of sortedTasks) {
    const titleNorm = normalizeSpanish(t.title || '');
    const leadNorm = normalizeSpanish(`${t.leadNombre || ''} ${t.leadEmpresa || ''}`);
    if (
      (titleNorm && (titleNorm.includes(normQ) || normQ.includes(titleNorm))) ||
      (leadNorm && normQ.length >= 3 && leadNorm.includes(normQ))
    ) {
      return t;
    }
  }

  // 2. Match via fuzzy lead lookup
  const matchedLead = fuzzyFindLead(normQ, leads);
  if (matchedLead) {
    const byLead = sortedTasks.find(t => String(t.leadId) === String(matchedLead.id));
    if (byLead) return byLead;
  }

  // 3. Token overlap on title + lead name
  const qTokens = normQ.split(' ').filter(w => w.length >= 3);
  if (qTokens.length > 0) {
    let bestTask: Task | null = null;
    let bestHits = 0;
    for (const t of sortedTasks) {
      const blob = normalizeSpanish(`${t.title || ''} ${t.leadNombre || ''} ${t.leadEmpresa || ''}`);
      const hits = qTokens.filter(tok => blob.includes(tok)).length;
      if (hits > bestHits && hits >= Math.ceil(qTokens.length * 0.6)) {
        bestHits = hits;
        bestTask = t;
      }
    }
    if (bestTask) return bestTask;
  }

  return null;
}

const SPANISH_NUM_WORDS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veinticinco: 25,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
  ciento: 100,
  doscientos: 200,
  trescientos: 300,
  cuatrocientos: 400,
  quinientos: 500,
  seiscientos: 600,
  setecientos: 700,
  ochocientos: 800,
  novecientos: 900
};

/**
 * Parses spoken Spanish amounts like "25 mil dólares", "18.500", "$32,000", "quince mil", "25k".
 */
export function parseNaturalSpanishAmount(raw: string): number | null {
  const norm = normalizeSpanish(raw);
  if (!norm) return null;

  // Remove phone segments before parsing monetary amounts so 7-10 digit phone numbers aren't mistaken for USD amounts
  const cleanedForAmount = raw.replace(
    /\b(?:tel[eé]fono|celular|whatsapp|numero|m[oó]vil)\s*\+?\d[\d\s-]{5,16}\d\b/gi,
    ' '
  );

  // 0. Explicit value keyword ("valor 25000", "por $18.500", "proforma de 25 mil")
  const explicitValMatch = cleanedForAmount.match(
    /\b(?:valor|proforma|monto|cotizaci[oó]n|presupuesto|por)\s*(?:de\s+|en\s+|a\s+)?(?:\$|usd|us\$)?\s*(\d+(?:[.,]\d+)?)\s*(mil|miles|k|millon|millones)?\b/i
  );
  if (explicitValMatch) {
    const rawNum = explicitValMatch[1];
    const scale = explicitValMatch[2] ? normalizeSpanish(explicitValMatch[2]) : '';
    if (scale) {
      const base = parseFloat(rawNum.replace(',', '.'));
      if (!isNaN(base)) {
        return scale.startsWith('millon') ? Math.round(base * 1_000_000) : Math.round(base * 1_000);
      }
    } else {
      const digits = rawNum.replace(/[.,](?=\d{3}\b)/g, '');
      const val = Number(digits.replace(',', '.'));
      if (Number.isFinite(val) && val > 0) return Math.round(val);
    }
  }

  // 1. Numeric + "mil" / "millones" / "k" (e.g. "25 mil", "18.5 mil", "30k")
  const numScaleMatch = cleanedForAmount.match(
    /(\d+(?:[.,]\d+)?)\s*(mil|miles|k|millon|millones)\b/i
  );
  if (numScaleMatch) {
    const base = parseFloat(numScaleMatch[1].replace(',', '.'));
    const scaleWord = normalizeSpanish(numScaleMatch[2]);
    if (!isNaN(base)) {
      if (scaleWord.startsWith('millon')) return Math.round(base * 1_000_000);
      return Math.round(base * 1_000);
    }
  }

  // 2. Formatted thousands like "25.000" or "25,000" or plain 3-6 digit number "25000"
  const formattedDigitsMatch = cleanedForAmount.match(/(?:\$|usd|us\$)?\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\b/i);
  if (formattedDigitsMatch) {
    const digitsOnly = formattedDigitsMatch[1].replace(/[.,]/g, '');
    const val = Number(digitsOnly);
    if (Number.isFinite(val) && val > 0) return val;
  }

  // 3. Spoken Spanish number words with "mil" or "millones" (e.g., "veinticinco mil", "treinta y cinco mil")
  if (/\b(?:mil|millon|millones)\b/.test(norm)) {
    const words = norm.split(' ');
    let current = 0;
    let total = 0;
    let matchedAny = false;

    for (const w of words) {
      if (SPANISH_NUM_WORDS[w] !== undefined) {
        current += SPANISH_NUM_WORDS[w];
        matchedAny = true;
      } else if (w === 'mil') {
        total += (current || 1) * 1000;
        current = 0;
        matchedAny = true;
      } else if (w === 'millon' || w === 'millones') {
        total += (current || 1) * 1_000_000;
        current = 0;
        matchedAny = true;
      }
    }
    total += current;
    if (matchedAny && total > 0) return total;
  }

  return null;
}

const MONTH_WORD_MAP: Record<string, string> = {
  enero: '01',
  febrero: '02',
  marzo: '03',
  abril: '04',
  mayo: '05',
  junio: '06',
  julio: '07',
  agosto: '08',
  septiembre: '09',
  setiembre: '09',
  octubre: '10',
  noviembre: '11',
  diciembre: '12'
};

const WEEKDAY_MAP: Record<string, number> = {
  domingo: 0,
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6
};

function toIsoDateLocal(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseNaturalSpanishDateAndTime(
  text: string,
  baseDate: Date = new Date()
): { dueDate: string; dueTime?: string; matchedDatePhrase?: string } {
  const norm = normalizeSpanish(text);
  const target = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  let matchedDatePhrase: string | undefined;

  // Extract explicit ISO date YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    matchedDatePhrase = isoMatch[0];
    target.setFullYear(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  } else if (/\bpasado\s+manana\b/.test(norm)) {
    target.setDate(target.getDate() + 2);
    matchedDatePhrase = 'pasado mañana';
  } else if (/\bmanana\b/.test(norm) && !/\bde\s+la\s+manana\b/.test(norm)) {
    target.setDate(target.getDate() + 1);
    matchedDatePhrase = 'mañana';
  } else if (/\bhoy\b/.test(norm)) {
    matchedDatePhrase = 'hoy';
  } else if (/\b(?:proxima\s+semana|la\s+otra\s+semana|siguiente\s+semana)\b/.test(norm)) {
    target.setDate(target.getDate() + 7);
    matchedDatePhrase = 'próxima semana';
  } else {
    // "en X días"
    const inDaysMatch = norm.match(/\ben\s+(\d+|un|uno|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince)\s+dias\b/);
    if (inDaysMatch) {
      const rawN = inDaysMatch[1];
      const n = Number(rawN) || SPANISH_NUM_WORDS[rawN] || 1;
      target.setDate(target.getDate() + n);
      matchedDatePhrase = inDaysMatch[0];
    } else {
      // "el 15 de noviembre" / "3 de octubre"
      const dayMonthMatch = norm.match(
        /\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/
      );
      if (dayMonthMatch) {
        const dayNum = Number(dayMonthMatch[1]);
        const monthNum = Number(MONTH_WORD_MAP[dayMonthMatch[2]]);
        if (dayNum >= 1 && dayNum <= 31 && monthNum >= 1 && monthNum <= 12) {
          target.setMonth(monthNum - 1, dayNum);
          matchedDatePhrase = dayMonthMatch[0];
        }
      } else {
        // Next weekday: "el lunes", "para el viernes"
        for (const [dayName, dayIdx] of Object.entries(WEEKDAY_MAP)) {
          const wdRegex = new RegExp(`\\b(?:el\\s+|para\\s+el\\s+|este\\s+|proximo\\s+)?${dayName}\\b`);
          if (wdRegex.test(norm)) {
            const currentDay = target.getDay();
            let delta = (dayIdx - currentDay + 7) % 7;
            if (delta === 0) delta = 7;
            target.setDate(target.getDate() + delta);
            matchedDatePhrase = dayName;
            break;
          }
        }
      }
    }
  }

  // Default new follow-up tasks without an explicit date to tomorrow if "seguimiento/recordatorio", or today
  if (!matchedDatePhrase) {
    target.setDate(target.getDate() + 1);
  }

  // Time extraction: "a las 10:30", "a las 3 de la tarde", "a las 9 am", "a las diez y media"
  let dueTime: string | undefined;
  const timeDigitsMatch = norm.match(
    /\ba\s+las?\s+(\d{1,2})(?::(\d{2})|\s+y\s+media)?(?:\s*(am|pm|de\s+la\s+manana|de\s+la\s+tarde|de\s+la\s+noche))?\b/
  );
  if (timeDigitsMatch) {
    let hh = Number(timeDigitsMatch[1]);
    const mm = timeDigitsMatch[2]
      ? Number(timeDigitsMatch[2])
      : norm.includes('y media')
      ? 30
      : 0;
    const meridiem = timeDigitsMatch[3] || '';
    if ((meridiem === 'pm' || meridiem.includes('tarde') || meridiem.includes('noche')) && hh < 12) {
      hh += 12;
    } else if ((meridiem === 'am' || meridiem.includes('manana')) && hh === 12) {
      hh = 0;
    }
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      dueTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  return {
    dueDate: toIsoDateLocal(target),
    dueTime,
    matchedDatePhrase
  };
}

export function parseNaturalSpanishStatus(raw: string): LeadStatus | null {
  const norm = normalizeSpanish(raw);
  if (!norm) return null;
  if (
    norm.includes('no contactado') ||
    norm.includes('sin contactar') ||
    norm === 'nuevo' ||
    norm.includes('etapa nuevo') ||
    norm.includes('por contactar')
  ) {
    return 'no_contactado';
  }
  if (
    norm.includes('cotizacion') ||
    norm.includes('negociacion') ||
    norm.includes('proforma') ||
    norm.includes('propuesta') ||
    norm.includes('presupuesto') ||
    norm.includes('cotizado')
  ) {
    return 'cotizacion';
  }
  if (
    norm.includes('venta cerrada') ||
    norm.includes('cerrado') ||
    norm.includes('cerrada') ||
    norm.includes('ganado') ||
    norm.includes('ganada') ||
    norm.includes('cerrar venta') ||
    norm.includes('cierra la venta') ||
    norm.includes('ya compro')
  ) {
    return 'cerrado';
  }
  if (norm.includes('perdido') || norm.includes('perdida') || norm.includes('descartado')) {
    return 'perdido';
  }
  if (norm.includes('contactado') || norm.includes('ya contactado') || norm.includes('visitado')) {
    return 'contactado';
  }
  return null;
}

export function parseNaturalSpanishPriority(raw: string): Priority | null {
  const norm = normalizeSpanish(raw);
  if (/\b(?:alta|urgente|prioritario|critica|maxima)\b/.test(norm)) return 'high';
  if (/\b(?:baja|menor|sin\s+prisa)\b/.test(norm)) return 'low';
  if (/\b(?:media|normal|moderada|intermedia)\b/.test(norm)) return 'medium';
  return null;
}

const COUNTRY_SYNONYMS: Array<{ patterns: string[]; canonical: string }> = [
  { patterns: ['colombia', 'colombiano', 'colombianos'], canonical: 'Colombia' },
  { patterns: ['estados unidos', 'usa', 'eeuu', 'ee uu', 'miami', 'florida'], canonical: 'Estados Unidos' },
  { patterns: ['ecuador', 'ecuatoriano'], canonical: 'Ecuador' },
  { patterns: ['paraguay', 'paraguayo'], canonical: 'Paraguay' },
  { patterns: ['argentina', 'argentino'], canonical: 'Argentina' },
  { patterns: ['mexico', 'mejico'], canonical: 'México' },
  { patterns: ['peru', 'peruano'], canonical: 'Perú' },
  { patterns: ['chile', 'chileno'], canonical: 'Chile' },
  { patterns: ['panama', 'panameno'], canonical: 'Panamá' },
  { patterns: ['costa rica'], canonical: 'Costa Rica' },
  { patterns: ['espana'], canonical: 'España' },
  { patterns: ['guatemala'], canonical: 'Guatemala' },
  { patterns: ['republica dominicana', 'dominicana'], canonical: 'República Dominicana' },
  { patterns: ['bolivia'], canonical: 'Bolivia' },
  { patterns: ['uruguay'], canonical: 'Uruguay' },
  { patterns: ['venezuela'], canonical: 'Venezuela' },
  { patterns: ['brasil'], canonical: 'Brasil' }
];

export function extractCountryFromSpanish(text: string, leads: Lead[] = []): string | null {
  const norm = normalizeSpanish(text);
  for (const entry of COUNTRY_SYNONYMS) {
    for (const pat of entry.patterns) {
      const regex = new RegExp(`(?:^|\\s)${pat}(?:$|\\s)`, 'i');
      if (regex.test(norm)) return entry.canonical;
    }
  }
  const extraCountries = Array.from(
    new Set([
      ...COMMON_COUNTRIES,
      ...leads.map(l => (l.pais || '').trim()).filter(Boolean)
    ])
  );
  for (const c of extraCountries) {
    const cn = normalizeSpanish(c);
    if (cn.length >= 4 && new RegExp(`(?:^|\\s)${cn}(?:$|\\s)`, 'i').test(norm)) {
      return c;
    }
  }
  return null;
}

export function extractMonthAndDayFromSpanish(text: string): { month?: string; day?: string } {
  const norm = normalizeSpanish(text);
  let month: string | undefined;
  let day: string | undefined;

  for (const [word, code] of Object.entries(MONTH_WORD_MAP)) {
    if (new RegExp(`(?:^|\\s)${word}(?:$|\\s)`, 'i').test(norm)) {
      month = code;
      break;
    }
  }

  const dayOfMonthMatch = norm.match(
    /\b(?:dia\s+(\d{1,2})|(\d{1,2})\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre))\b/
  );
  if (dayOfMonthMatch) {
    const dNum = Number(dayOfMonthMatch[1] || dayOfMonthMatch[2]);
    if (dNum >= 1 && dNum <= 31) {
      day = String(dNum).padStart(2, '0');
    }
  }

  return { month, day };
}

/**
 * Splits compound Spanish instructions safely without breaking dictation payloads.
 */
function splitCompoundSpanishCommands(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // If user is dictating a note, check only for explicit trailing save commands ("... y guardar nota" / "... y guardar y cerrar")
  const noteWithTrailingSave = trimmed.match(
    /^((?:escrib\w*|dict\w*|agreg\w*|anot\w*|apunt\w*|pon\w*|dej\w*)\s+(?:una\s+)?nota\b.+?)\s+y\s+(guardar\s+y\s+cerrar|guarda\s+y\s+cierra|guardar\s+nota|guarda\s+la\s+nota|guardar\s+cliente|guarda\s+los\s+cambios)$/i
  );
  if (noteWithTrailingSave) {
    return [noteWithTrailingSave[1].trim(), noteWithTrailingSave[2].trim()];
  }

  // Split explicit sequence connectors: "y luego", "y después", "y también", "y además", "luego "
  const connectors = /\s+(?:y\s+luego|y\s+despu[eé]s|y\s+tambi[eé]n|y\s+adem[aá]s|;\s*)\s+/i;
  if (connectors.test(trimmed)) {
    return trimmed.split(connectors).map(s => s.trim()).filter(Boolean);
  }

  // Split "Action A y Action B" ONLY when the second clause starts with an unmistakable CRM command verb
  const twoActionMatch = trimmed.match(
    /^(.+?)\s+y\s+((?:ve\s+(?:a|al)|ir\s+(?:a|al)|abre|abrir|[aá]breme|mu[eé]strame|mostrar|muestra|ense[nñ]ame|filtra|filtrar|busca|buscar|exporta|exportar|descarga|descargar|agrega\s+(?:una\s+)?nota|anota|escribe\s+nota|agenda|agendar|crea\s+(?:una\s+)?tarea|programa\s+(?:una\s+)?(?:tarea|llamada|reuni[oó]n)|mueve|mover|pasa|pasar|cambia\s+estado|guarda|guardar|cierra\s+(?:la\s+)?(?:ficha|ventana))\b.+)$/i
  );
  if (twoActionMatch) {
    const first = twoActionMatch[1].trim();
    const second = twoActionMatch[2].trim();
    // Avoid splitting if first clause is a raw note dictation without target
    if (!/^(?:escrib\w*|dict\w*)\s+(?:nota|detalles|aqu[ií])\b/i.test(first)) {
      return [first, second];
    }
  }

  return [trimmed];
}

function parseSingleSpanishClause(
  rawClause: string,
  ctx: SpanishVoiceParseContext,
  impliedLead: Lead | null
): { actions: VoiceIntentAction[]; matched: boolean; nextImpliedLead: Lead | null } {
  const cleaned = stripPoliteSpanishWrappers(rawClause);
  const norm = normalizeSpanish(cleaned);
  if (!norm) return { actions: [], matched: false, nextImpliedLead: impliedLead };

  const activeLead = impliedLead || (ctx.isModalOpen ? ctx.selectedLead : null);

  // -------------------------------------------------------------------------
  // 1. VOICE ASSISTANT & SYSTEM CONTROLS
  // -------------------------------------------------------------------------
  if (
    /\b(?:manual|guia\s+de\s+voz|ayuda\s+de\s+voz|que\s+puedo\s+decir|que\s+comandos\s+hay|lista\s+de\s+comandos|como\s+funciona\s+la\s+voz)\b/.test(
      norm
    )
  ) {
    if (/\b(?:cerrar|ocultar|quitar|salir)\b/.test(norm)) {
      return {
        actions: [{ type: 'system_action', systemAction: 'close_manual', feedback: 'Manual de voz cerrado.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
    return {
      actions: [
        { type: 'system_action', systemAction: 'open_manual', feedback: 'Abriendo guía de comandos en español.' }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (/\bleyenda\b/.test(norm)) {
    const hide = /\b(?:ocultar|quitar|cerrar|desactivar|apagar)\b/.test(norm);
    return {
      actions: [
        {
          type: 'system_action',
          systemAction: hide ? 'hide_legend' : 'show_legend',
          feedback: hide ? 'Leyenda visual ocultada.' : 'Leyenda visual activada en pantalla.'
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (
    /^(?:apagar\s+microfono|detener\s+microfono|pausar\s+microfono|detener\s+voz|desactivar\s+voz|silenciar\s+microfono|dejar\s+de\s+escuchar)$/.test(
      norm
    )
  ) {
    return {
      actions: [{ type: 'system_action', systemAction: 'stop_mic', feedback: 'Micrófono en pausa.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (/\b(?:limpiar|marcar|borrar|quitar)\s+(?:las\s+)?(?:notificaciones|alertas|avisos)\b/.test(norm)) {
    return {
      actions: [
        {
          type: 'system_action',
          systemAction: 'clear_notifications',
          feedback: 'Notificaciones marcadas como leídas.'
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (/\b(?:crear|generar|hacer|guardar)\s+(?:un\s+)?(?:respaldo|backup|copia\s+de\s+seguridad)\b/.test(norm)) {
    return {
      actions: [
        {
          type: 'system_action',
          systemAction: 'create_backup',
          feedback: 'Generando respaldo en la nube...'
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (/^(?:cerrar\s+sesion|salir\s+del\s+sistema|salir\s+de\s+la\s+cuenta|desconectarme)$/.test(norm)) {
    return {
      actions: [{ type: 'system_action', systemAction: 'logout', feedback: 'Cerrando sesión...' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (/^(?:bajar|baja|desplazar\s+abajo|bajar\s+pagina|mas\s+abajo|scroll\s+abajo)$/.test(norm)) {
    return {
      actions: [{ type: 'system_action', systemAction: 'scroll_down', feedback: 'Desplazando hacia abajo.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  if (/^(?:subir|sube|desplazar\s+arriba|subir\s+pagina|mas\s+arriba|volver\s+arriba|scroll\s+arriba)$/.test(norm)) {
    return {
      actions: [{ type: 'system_action', systemAction: 'scroll_up', feedback: 'Desplazando hacia arriba.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 2. CSV / EXCEL REPORT EXPORT (Flexible Spanish)
  // -------------------------------------------------------------------------
  if (
    /\b(?:export\w*|descarg\w*|baj\w*|gener\w*|sac\w*)\b.*\b(?:csv|excel|planilla|archivo|reporte|informe|listado|lista\s+de\s+(?:clientes|leads|prospectos))\b/.test(
      norm
    ) ||
    norm === 'csv' ||
    norm === 'exportar'
  ) {
    const targetView =
      norm.includes('dashboard') || norm.includes('resumen')
        ? 'dashboard'
        : norm.includes('pipeline') || norm.includes('embudo')
        ? 'pipeline'
        : ctx.currentView === 'dashboard'
        ? 'dashboard'
        : 'pipeline';
    return {
      actions: [
        {
          type: 'export_csv',
          targetView,
          feedback: `Descargando reporte CSV detallado desde ${targetView === 'dashboard' ? 'Dashboard' : 'Pipeline'}...`
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 3. CLEAR / RESET FILTERS (Works on Dashboard, Pipeline & Tasks)
  // -------------------------------------------------------------------------
  if (
    /\b(?:limpiar|quitar|borrar|restablecer|resetear|eliminar)\s+(?:todos\s+los\s+|los\s+)?(?:filtros|busqueda)\b/.test(
      norm
    ) ||
    /^(?:mostrar\s+todo|mostrar\s+todos|ver\s+todos\s+los\s+clientes|mostrar\s+todos\s+los\s+clientes|ver\s+todo)$/.test(
      norm
    )
  ) {
    const targetView =
      ctx.currentView === 'dashboard' || ctx.currentView === 'tasks' ? ctx.currentView : 'pipeline';
    return {
      actions: [
        {
          type: 'filter_crm',
          targetView,
          clear: true,
          feedback: 'Todos los filtros y búsquedas han sido restablecidos.'
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 4. COMPLETE / FINISH A TASK BY VOICE
  // -------------------------------------------------------------------------
  const completeTaskMatch = cleaned.match(
    /^(?:complet\w*|marc\w*\s+como\s+(?:completad\w*|hech\w*|list\w*|terminad\w*)|termin\w*|finaliz\w*|dar\s+por\s+(?:hech\w*|completad\w*)|tach\w*)\s+(?:la\s+|el\s+)?(?:tarea|compromiso|recordatorio|seguimiento|pendiente)?\s*(?:de\s+|para\s+|con\s+)?(.+)$/i
  );
  if (completeTaskMatch && /\b(?:tarea|compromiso|recordatorio|seguimiento|pendiente|complet\w*|hech\w*)\b/i.test(cleaned)) {
    const taskQuery = completeTaskMatch[1].trim();
    const foundTask = fuzzyFindTask(taskQuery, ctx.tasks, ctx.leads);
    if (foundTask) {
      return {
        actions: [
          {
            type: 'complete_task',
            taskId: foundTask.id,
            query: taskQuery,
            feedback: `Tarea marcada como completada: "${foundTask.title}"${foundTask.leadNombre ? ` (${foundTask.leadNombre})` : ''}.`
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
  }

  // -------------------------------------------------------------------------
  // 5. CREATE / SCHEDULE A FOLLOW-UP TASK BY VOICE
  // -------------------------------------------------------------------------
  const isTaskCreationIntent =
    /^(?:agend\w*|program\w*|cre\w*|nuev\w*|agreg\w*|pon\w*|anot\w*)\s+(?:una\s+|un\s+|otra\s+)?(?:tarea|recordatorio|compromiso|llamada(?:\s+de\s+seguimiento)?|reuni[oó]n|visita|videollamada|seguimiento)\b/i.test(
      cleaned
    ) || /^(?:recuerdame|acu[eé]rdame)\s+/i.test(cleaned);

  if (isTaskCreationIntent) {
    let body = cleaned
      .replace(
        /^(?:agend\w*|program\w*|cre\w*|nuev\w*|agreg\w*|pon\w*|anot\w*)\s+(?:una\s+|un\s+|otra\s+)?(?:tarea|recordatorio|compromiso|llamada(?:\s+de\s+seguimiento)?|reuni[oó]n|visita|videollamada|seguimiento)\b\s*(?:para\s+|de\s+|sobre\s+|con\s+)?/i,
        ''
      )
      .replace(/^(?:recuerdame|acu[eé]rdame)\s+/i, '')
      .trim();

    if (!body) {
      return {
        actions: [
          {
            type: 'navigate',
            view: 'tasks',
            feedback: 'Abriendo Tareas y Seguimiento.'
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    const mentioned = extractMentionedLeadFromSentence(body, ctx.leads);
    const targetLead = mentioned?.lead || activeLead || null;
    const { dueDate, dueTime } = parseNaturalSpanishDateAndTime(body, ctx.now);
    const priority = parseNaturalSpanishPriority(body) || 'medium';

    // Clean temporal/priority metadata from the task title while keeping readable action text
    let cleanTitle = body
      .replace(/\b(?:con\s+prioridad\s+(?:alta|media|baja|urgente)|prioridad\s+(?:alta|media|baja|urgente)|urgente)\b/gi, '')
      .replace(/\b(?:para\s+pasado\s+ma[nñ]ana|pasado\s+ma[nñ]ana|para\s+ma[nñ]ana|ma[nñ]ana|para\s+hoy|hoy)\b/gi, '')
      .replace(/\ba\s+las?\s+\d{1,2}(?::\d{2}|\s+y\s+media)?(?:\s*(?:am|pm|de\s+la\s+ma[nñ]ana|de\s+la\s+tarde|de\s+la\s+noche))?\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanTitle) {
      cleanTitle = targetLead
        ? `Seguimiento comercial con ${targetLead.nombre} ${targetLead.apellido || ''}`.trim()
        : 'Seguimiento comercial';
    } else {
      cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
    }

    return {
      actions: [
        {
          type: 'create_task',
          leadId: targetLead?.id,
          title: cleanTitle,
          dueDate,
          dueTime,
          priority,
          feedback: `Tarea agendada (${dueDate}${dueTime ? ' ' + dueTime : ''}): "${cleanTitle}"${
            targetLead ? ` — Cliente: ${targetLead.nombre} (${targetLead.empresa})` : ''
          }.`
        }
      ],
      matched: true,
      nextImpliedLead: targetLead || activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 6. CREATE NEW CLIENT / PROSPECT BY VOICE (Empty Modal OR Prefilled Direct Save)
  // -------------------------------------------------------------------------
  const createLeadMatch = cleaned.match(
    /^(?:crear|crea|creame|nuevo|nueva|registrar|registra|registrame|agregar|agrega|agregame|dar\s+de\s+alta)\s+(?:un\s+|una\s+|nuevo\s+|nueva\s+)?(?:cliente|prospecto|lead|oportunidad|contacto)\b(.*)$/i
  );
  if (createLeadMatch) {
    const rest = (createLeadMatch[1] || '').trim();
    if (!rest || /^(?:nuevo|nueva|en\s+blanco|ahora|por\s+favor)$/i.test(rest)) {
      return {
        actions: [
          {
            type: 'open_new_lead_modal',
            feedback: 'Abriendo ficha para registrar un nuevo cliente.'
          }
        ],
        matched: true,
        nextImpliedLead: null
      };
    }

    // Extract structured lead details from natural Spanish speech!
    const isLi = /linkedin/i.test(rest);
    const pais = extractCountryFromSpanish(rest, ctx.leads) || 'Colombia';
    const valorEstimado = parseNaturalSpanishAmount(rest) || 0;
    const estado = parseNaturalSpanishStatus(rest) || 'no_contactado';
    const priority = parseNaturalSpanishPriority(rest) || 'medium';

    const emailMatch = rest.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    const email = emailMatch ? emailMatch[1] : '';

    const phoneMatch = rest.match(/(?:tel[eé]fono|celular|whatsapp|numero|m[oó]vil)?\s*(\+?\d[\d\s-]{6,16}\d)/i);
    const telefono = phoneMatch ? phoneMatch[1].replace(/\s+/g, ' ').trim() : '';

    // Extract company ("de la empresa X" / "empresa X" / "de X")
    let empresa = '';
    const compExplicit = rest.match(
      /\b(?:de\s+la\s+empresa|empresa|compa[nñ][ií]a)\s+([A-Za-zÁÉÍÓÚáéíóúÑñ0-9\s.&-]+?)(?=\s+(?:en\s+|pa[ií]s\s+|tel[eé]fono|celular|whatsapp|correo|email|valor|proforma|por\s+\$?\d|linkedin)|$)/i
    );
    if (compExplicit) {
      empresa = compExplicit[1].trim();
    }

    // Extract client name before metadata markers
    let nameSegment = rest
      .replace(/^(?:llamad[oa]|de\s+nombre|nombre)\s+/i, '')
      .split(
        /\s+(?:de\s+la\s+empresa|empresa|compa[nñ][ií]a|(?:en|de)\s+(?:colombia|ecuador|paraguay|argentina|estados\s+unidos|m[eé]xico|per[uú]|chile|panam[aá]|costa\s+rica|espa[nñ]a|guatemala|bolivia|uruguay|venezuela|brasil)|pa[ií]s|tel[eé]fono|celular|whatsapp|correo|email|valor|proforma|por\s+\$?\d|cliente\s+linkedin|de\s+linkedin)\b/i
      )[0]
      .trim();

    if (!empresa && /\s+de\s+/i.test(nameSegment)) {
      const parts = nameSegment.split(/\s+de\s+/i);
      const candidateOrg = parts.slice(1).join(' de ').trim();
      if (!extractCountryFromSpanish(candidateOrg, ctx.leads)) {
        nameSegment = parts[0].trim();
        empresa = candidateOrg;
      } else {
        nameSegment = parts[0].trim();
      }
    }

    const nameWords = nameSegment.split(/\s+/).filter(Boolean);
    const nombre = nameWords[0] || empresa || 'Nuevo Cliente';
    const apellido = nameWords.length > 1 ? nameWords.slice(1).join(' ') : '';

    return {
      actions: [
        {
          type: 'create_lead',
          nombre,
          apellido,
          empresa: empresa || `${nombre} ${apellido}`.trim(),
          pais,
          telefono,
          email,
          valorEstimado,
          esClienteLinkedin: isLi,
          estado,
          priority,
          feedback: `Nuevo cliente registrado: ${nombre} ${apellido} (${empresa || 'Particular'} — ${pais}).`
        }
      ],
      matched: true,
      nextImpliedLead: null
    };
  }

  // -------------------------------------------------------------------------
  // 7. ONE-SHOT ADD NOTE TO ANY CLIENT OR CURRENTLY OPEN CLIENT
  // -------------------------------------------------------------------------
  // Pattern A: "Agrega/anota/escribe una nota a [Cliente]: [texto]" or "Anótale a [Cliente] que [texto]"
  const targetedNoteMatch = cleaned.match(
    /^(?:agreg\w*|anot\w*|apunt\w*|escrib\w*|dej\w*|guard\w*|pon\w*)\s+(?:una\s+|la\s+)?(?:nota|observaci[oó]n|comentario|gesti[oó]n)?\s*(?:a|para|en|sobre)\s+(.+?)\s+(?:que\s+|diciendo\s+que\s+|con\s+el\s+texto\s+|:\s*)(.+)$/i
  );
  if (targetedNoteMatch) {
    const candidateLeadText = targetedNoteMatch[1].trim();
    const noteText = targetedNoteMatch[2].trim();
    const foundLead = fuzzyFindLead(candidateLeadText, ctx.leads);
    if (foundLead && noteText) {
      return {
        actions: [
          {
            type: 'add_note',
            leadId: foundLead.id,
            content: noteText.charAt(0).toUpperCase() + noteText.slice(1),
            autoSave: true,
            feedback: `Nota comercial guardada en ${foundLead.nombre} (${foundLead.empresa}): "${noteText}".`
          }
        ],
        matched: true,
        nextImpliedLead: foundLead
      };
    }
  }

  // Pattern B: Note for currently open or implied lead ("escribir nota ...", "anota que ...", "nota: ...")
  const directNoteMatch = cleaned.match(
    /^(?:escrib\w*\s+nota|dict\w*\s+nota|agreg\w*\s+(?:una\s+)?nota|anot\w*(?:\s+que)?|apunt\w*(?:\s+que)?|nota)\s*:?\s+(.+)$/i
  );
  if (directNoteMatch) {
    const rawNoteBody = directNoteMatch[1].replace(/^que\s+/i, '').trim();
    if (rawNoteBody) {
      if (ctx.isModalOpen) {
        return {
          actions: [
            {
              type: 'modal_control',
              modalAction: 'set_field',
              field: 'newNote',
              value: rawNoteBody,
              feedback: `Nota redactada: "${rawNoteBody}". Di "Guardar nota" o "Guardar y cerrar" para confirmar.`
            }
          ],
          matched: true,
          nextImpliedLead: activeLead
        };
      }
      if (activeLead) {
        return {
          actions: [
            {
              type: 'add_note',
              leadId: activeLead.id,
              content: rawNoteBody,
              autoSave: true,
              feedback: `Nota guardada en ${activeLead.nombre} (${activeLead.empresa}): "${rawNoteBody}".`
            }
          ],
          matched: true,
          nextImpliedLead: activeLead
        };
      }
      // Check if a client was mentioned inside rawNoteBody
      const mentioned = extractMentionedLeadFromSentence(rawNoteBody, ctx.leads);
      if (mentioned) {
        return {
          actions: [
            {
              type: 'add_note',
              leadId: mentioned.lead.id,
              content: rawNoteBody,
              autoSave: true,
              feedback: `Nota guardada en ${mentioned.lead.nombre} (${mentioned.lead.empresa}): "${rawNoteBody}".`
            }
          ],
          matched: true,
          nextImpliedLead: mentioned.lead
        };
      }
    }
  }

  // -------------------------------------------------------------------------
  // 8. MODAL ACTIONS & FIELD EDITING (When Lead Modal is Open)
  // -------------------------------------------------------------------------
  if (ctx.isModalOpen) {
    if (/^(?:guardar\s+y\s+cerrar|guarda\s+y\s+cierra|guardar\s+nota\s+y\s+cerrar|guardar\s+todo\s+y\s+salir)$/.test(norm)) {
      return {
        actions: [
          {
            type: 'modal_control',
            modalAction: 'save_note_and_close',
            feedback: 'Guardando nota y cerrando la ficha del cliente...'
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    if (/^(?:guardar\s+nota|guarda\s+la\s+nota|agregar\s+nota|agregar\s+y\s+guardar\s+nota|confirmar\s+nota|enviar\s+nota)$/.test(norm)) {
      return {
        actions: [
          {
            type: 'modal_control',
            modalAction: 'save_note',
            feedback: 'Guardando nota en Firestore...'
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    if (
      /^(?:guardar|guarda|guardar\s+cliente|guardar\s+cambios|guardar\s+lead|actualizar\s+cliente|actualizar\s+lead|guardar\s+ficha|guardar\s+cambios\s+y\s+notas)$/.test(
        norm
      )
    ) {
      return {
        actions: [
          {
            type: 'modal_control',
            modalAction: 'save_lead',
            feedback: 'Guardando todos los cambios del cliente...'
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    if (/^(?:cerrar|cierra|cerrar\s+ficha|cerrar\s+ventana|cerrar\s+modal|salir\s+de\s+la\s+ficha|volver)$/.test(norm)) {
      return {
        actions: [
          {
            type: 'modal_control',
            modalAction: 'close_modal',
            feedback: 'Ficha del cliente cerrada.'
          }
        ],
        matched: true,
        nextImpliedLead: null
      };
    }

    if (/^(?:borrar\s+nota|limpiar\s+nota|vaciar\s+nota)$/.test(norm)) {
      return {
        actions: [
          {
            type: 'modal_control',
            modalAction: 'clear_note',
            feedback: 'Campo de nota limpiado.'
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    // Modal tabs
    if (/\b(?:pestana|seccion|ver|abrir|ir\s+a)\s+(?:bitacora|historial|change\s*log|cambios|auditoria)\b/.test(norm)) {
      return {
        actions: [{ type: 'modal_control', modalAction: 'set_tab', tab: 'changelog', feedback: 'Abriendo Bitácora de Cambios.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
    if (/\b(?:pestana|seccion)\s+notas\b/.test(norm) || norm === 'ver notas') {
      return {
        actions: [{ type: 'modal_control', modalAction: 'set_tab', tab: 'notes', feedback: 'Abriendo pestaña de Notas.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
    if (/\b(?:pestana|seccion)\s+tareas\b/.test(norm)) {
      return {
        actions: [{ type: 'modal_control', modalAction: 'set_tab', tab: 'tasks', feedback: 'Abriendo pestaña de Tareas del cliente.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
    if (/\b(?:pestana|seccion)\s+mensajes\b/.test(norm)) {
      return {
        actions: [{ type: 'modal_control', modalAction: 'set_tab', tab: 'messages', feedback: 'Abriendo pestaña de Mensajes.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
    if (/\b(?:diagnostico\s+ia|analisis\s+ia|analizar\s+(?:oportunidad|cliente)|pestana\s+ia)\b/.test(norm)) {
      return {
        actions: [{ type: 'modal_control', modalAction: 'set_tab', tab: 'ai', feedback: 'Abriendo Diagnóstico Comercial.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    // Modal field setters (flexible verbs: escribir/poner/cambiar/asignar/definir/el X es Y)
    const modalFieldDefs: Array<{ regex: RegExp; field: string; label: string; transform?: (v: string) => string }> = [
      { regex: /^(?:escrib\w*|pon\w*|cambi\w*|campo|nombre(?:\s+es)?)\s+nombre\s+(.+)$/i, field: 'nombre', label: 'Nombre' },
      { regex: /^(?:escrib\w*|pon\w*|cambi\w*|campo)\s+apellido\s+(.+)$/i, field: 'apellido', label: 'Apellido' },
      { regex: /^(?:escrib\w*|pon\w*|cambi\w*|campo)\s+empresa\s+(.+)$/i, field: 'empresa', label: 'Empresa' },
      { regex: /^(?:escrib\w*|pon\w*|cambi\w*|asign\w*|campo)\s+pa[ií]s\s+(.+)$/i, field: 'pais', label: 'País' },
      {
        regex: /^(?:escrib\w*|pon\w*|cambi\w*|campo)\s+(?:tel[eé]fono|whatsapp|celular|n[uú]mero)\s+(.+)$/i,
        field: 'telefono',
        label: 'Teléfono'
      },
      { regex: /^(?:escrib\w*|pon\w*|cambi\w*|campo)\s+(?:correo|email)\s+(.+)$/i, field: 'email', label: 'Email' },
      {
        regex: /^(?:escrib\w*|pon\w*|cambi\w*|actualiz\w*|campo)?\s*(?:el\s+|la\s+)?(?:valor|proforma|cotizaci[oó]n|monto)(?:\s+a|\s+en|\s+de|\s+por)?\s+(.+)$/i,
        field: 'valorEstimado',
        label: 'Valor Proforma (US$)',
        transform: (v: string) => {
          const parsed = parseNaturalSpanishAmount(v);
          return parsed !== null ? String(parsed) : v;
        }
      },
      {
        regex: /^(?:escrib\w*|pon\w*|cambi\w*|campo)\s+(?:detalles|observaciones)\s+(.+)$/i,
        field: 'detalles',
        label: 'Detalles'
      }
    ];

    for (const def of modalFieldDefs) {
      const m = cleaned.match(def.regex);
      if (m && m[1]) {
        const rawVal = m[1].trim();
        const finalVal = def.transform ? def.transform(rawVal) : rawVal;
        return {
          actions: [
            {
              type: 'modal_control',
              modalAction: 'set_field',
              field: def.field,
              value: finalVal,
              feedback: `${def.label} actualizado a: "${finalVal}".`
            }
          ],
          matched: true,
          nextImpliedLead: activeLead
        };
      }
    }

    // Status inside modal ("ponlo en cotización", "cambiar estado a venta cerrada", "estado contactado")
    if (/\b(?:estado|etapa|ponlo\s+en|pasalo\s+a|muevelo\s+a|marcalo\s+como)\b/.test(norm)) {
      const st = parseNaturalSpanishStatus(norm);
      if (st) {
        return {
          actions: [
            {
              type: 'modal_control',
              modalAction: 'set_field',
              field: 'estado',
              value: st,
              feedback: `Estado cambiado en la ficha a: ${st.replace('_', ' ')}.`
            }
          ],
          matched: true,
          nextImpliedLead: activeLead
        };
      }
    }

    // Priority inside modal
    if (/\bprioridad\b/.test(norm)) {
      const pr = parseNaturalSpanishPriority(norm);
      if (pr) {
        return {
          actions: [
            {
              type: 'modal_control',
              modalAction: 'set_field',
              field: 'priority',
              value: pr,
              feedback: `Prioridad actualizada a ${pr === 'high' ? 'Alta' : pr === 'low' ? 'Baja' : 'Media'}.`
            }
          ],
          matched: true,
          nextImpliedLead: activeLead
        };
      }
    }

    if (/\b(?:marcar|clasificar|es\s+cliente)\s+linkedin\b/.test(norm)) {
      return {
        actions: [
          {
            type: 'modal_control',
            modalAction: 'set_field',
            field: 'esClienteLinkedin',
            value: 'true',
            feedback: 'Marcado como Cliente LinkedIn.'
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
  }

  // -------------------------------------------------------------------------
  // 9. UPDATE CLIENT STAGE / VALUE / PRIORITY DIRECTLY BY VOICE (Without Opening Modal)
  // -------------------------------------------------------------------------
  // e.g. "Mover Sicon a en cotización", "Pasa a Imperio del PVC a venta cerrada por 30 mil dólares",
  //      "Cierra la venta de JG Decor", "Actualiza el valor de Sicon a 25000 dólares"
  const closeSaleDirect = cleaned.match(
    /^(?:cerrar|cierra|ganamos)\s+(?:la\s+)?(?:venta|negocio|oportunidad)\s+(?:de|con)\s+(.+)$/i
  );
  if (closeSaleDirect) {
    const rest = closeSaleDirect[1].trim();
    const mentioned = extractMentionedLeadFromSentence(rest, ctx.leads);
    const targetLead = mentioned?.lead || fuzzyFindLead(rest, ctx.leads);
    if (targetLead) {
      const amount = parseNaturalSpanishAmount(rest);
      return {
        actions: [
          {
            type: 'update_lead',
            leadId: targetLead.id,
            estado: 'cerrado',
            ...(amount ? { valorEstimado: amount } : {}),
            feedback: `¡Venta cerrada registrada para ${targetLead.nombre} (${targetLead.empresa})${
              amount ? ` por US$ ${amount.toLocaleString('es-CO')}` : ''
            }!`
          }
        ],
        matched: true,
        nextImpliedLead: targetLead
      };
    }
  }

  const moveStageMatch = cleaned.match(
    /^(?:mover|mueve|pasar|pasa|cambiar|cambia|poner|pon|actualizar|actualiza|marcar|marca)\s+(?:a\s+|al\s+|el\s+|la\s+)?(?:cliente\s+|prospecto\s+|lead\s+|empresa\s+)?(.+?)\s+(?:a|en|como)\s+(.+)$/i
  );
  if (moveStageMatch) {
    const rawTarget = moveStageMatch[1].trim();
    const rawPredicate = moveStageMatch[2].trim();
    const parsedStatus = parseNaturalSpanishStatus(rawPredicate);
    const parsedPriority = /prioridad/i.test(rawPredicate) ? parseNaturalSpanishPriority(rawPredicate) : null;
    const parsedAmount = parseNaturalSpanishAmount(rawPredicate);
    const foundLead =
      fuzzyFindLead(rawTarget, ctx.leads) ||
      (/^(?:este\s+cliente|esta\s+empresa|el\s+cliente)$/i.test(rawTarget) ? activeLead : null);

    if (foundLead && (parsedStatus || parsedPriority || (parsedAmount && /valor|proforma|d[oó]lares|usd/i.test(rawPredicate)))) {
      return {
        actions: [
          {
            type: 'update_lead',
            leadId: foundLead.id,
            ...(parsedStatus ? { estado: parsedStatus } : {}),
            ...(parsedPriority ? { priority: parsedPriority } : {}),
            ...(parsedAmount ? { valorEstimado: parsedAmount } : {}),
            feedback: `Actualizado ${foundLead.nombre} (${foundLead.empresa})${
              parsedStatus ? ` → etapa "${parsedStatus.replace('_', ' ')}"` : ''
            }${parsedAmount ? ` · US$ ${parsedAmount.toLocaleString('es-CO')}` : ''}.`
          }
        ],
        matched: true,
        nextImpliedLead: foundLead
      };
    }
  }

  const updateValueDirect = cleaned.match(
    /^(?:actualiz\w*|cambi\w*|pon\w*|asign\w*)\s+(?:el\s+|la\s+)?(?:valor|proforma|cotizaci[oó]n|monto)\s+(?:de\s+|para\s+)(.+?)\s+(?:a|en|por)\s+(.+)$/i
  );
  if (updateValueDirect) {
    const foundLead = fuzzyFindLead(updateValueDirect[1].trim(), ctx.leads);
    const amount = parseNaturalSpanishAmount(updateValueDirect[2].trim());
    if (foundLead && amount !== null) {
      return {
        actions: [
          {
            type: 'update_lead',
            leadId: foundLead.id,
            valorEstimado: amount,
            feedback: `Valor estimado de ${foundLead.nombre} (${foundLead.empresa}) actualizado a US$ ${amount.toLocaleString('es-CO')}.`
          }
        ],
        matched: true,
        nextImpliedLead: foundLead
      };
    }
  }

  // -------------------------------------------------------------------------
  // 10. GLOBAL NAVIGATION & TASK / FILTER QUERIES IN NATURAL SPANISH
  // -------------------------------------------------------------------------
  // Task view queries: "¿qué tareas tengo para hoy?", "muéstrame tareas vencidas", "tareas pendientes de Alexander"
  if (
    /\b(?:tareas?|seguimientos?|pendientes|agenda|recordatorios|compromisos)\b/.test(norm) &&
    !/^(?:pestana|seccion)\s+tareas$/.test(norm)
  ) {
    // Check pure navigation first ("abre tareas y seguimiento", "ir a tareas", "ve a seguimiento")
    if (
      /^(?:ir\s+(?:a|al)\s+|ve\s+(?:a|al)\s+|vamos\s+(?:a|al)\s+|entrar\s+(?:a|al)\s+|entra\s+(?:a|al)\s+|abrir\s+|abre\s+|abreme\s+|ver\s+|mostrar\s+|muestrame\s+|llevame\s+(?:a|al)\s+|volver\s+(?:a|al)\s+)?(?:el\s+|la\s+|las\s+|los\s+|mis\s+|modulo\s+de\s+|seccion\s+de\s+|menu\s+de\s+)?(?:tareas(?:\s+y\s+seguimientos?)?|seguimientos?|agenda|pendientes|compromisos)$/.test(
        norm
      )
    ) {
      return {
        actions: [{ type: 'navigate', view: 'tasks', feedback: 'Navegando a Tareas y Seguimiento.' }],
        matched: true,
        nextImpliedLead: activeLead
      };
    }

    let taskTab: 'pending' | 'my' | 'today' | 'overdue' | 'completed' | 'all' | undefined;
    if (/\b(?:hoy|para\s+hoy|del\s+dia)\b/.test(norm)) taskTab = 'today';
    else if (/\b(?:vencid\w*|atrasad\w*|antigu\w*|en\s+seguimiento)\b/.test(norm)) taskTab = 'overdue';
    else if (/\b(?:completad\w*|hech\w*|terminad\w*|cumplid\w*)\b/.test(norm)) taskTab = 'completed';
    else if (/\b(?:mis\s+tareas|mias)\b/.test(norm)) taskTab = 'my';
    else if (/\btodas\s+las\s+tareas\b/.test(norm)) taskTab = 'all';
    else if (/\bpendientes\b/.test(norm)) taskTab = 'pending';

    const { month, day } = extractMonthAndDayFromSpanish(norm);
    const priority = parseNaturalSpanishPriority(norm) || undefined;
    const advisor = ctx.isAdmin ? fuzzyFindAdvisor(norm, ctx.users) : null;

    if (taskTab || month || day || priority || advisor) {
      return {
        actions: [
          {
            type: 'filter_crm',
            targetView: 'tasks',
            taskTab: taskTab || 'pending',
            month,
            day,
            priority,
            advisorId: advisor?.id,
            feedback: `Mostrando tareas${taskTab === 'today' ? ' para hoy' : taskTab === 'overdue' ? ' en seguimiento / atrasadas' : taskTab === 'completed' ? ' completadas' : ''}${
              advisor ? ` de ${advisor.name}` : ''
            }.`
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
  }

  // Filter shortcut when currently on Tasks view or explicitly mentioning "las vencidas" / "las de hoy"
  if (
    /^(?:muestrame|mostrar|muestra|ver|filtrar|filtra)\s+(?:las\s+|los\s+)?(?:vencidas|atrasadas|pendientes|completadas|de\s+hoy|para\s+hoy)$/.test(
      norm
    )
  ) {
    const taskTab = /vencidas|atrasadas/.test(norm)
      ? 'overdue'
      : /completadas/.test(norm)
      ? 'completed'
      : /hoy/.test(norm)
      ? 'today'
      : 'pending';
    return {
      actions: [
        {
          type: 'filter_crm',
          targetView: 'tasks',
          taskTab,
          feedback: `Mostrando tareas ${
            taskTab === 'overdue' ? 'vencidas / en seguimiento' : taskTab === 'completed' ? 'completadas' : taskTab === 'today' ? 'para hoy' : 'pendientes'
          }.`
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  const navVerbPrefix =
    '(?:ir\\s+(?:a|al)\\s+|ve\\s+(?:a|al)\\s+|vamos\\s+(?:a|al)\\s+|entrar\\s+(?:a|al)\\s+|entra\\s+(?:a|al)\\s+|abrir\\s+|abre\\s+|abreme\\s+|ver\\s+|mostrar\\s+|muestrame\\s+|llevame\\s+(?:a|al)\\s+|volver\\s+(?:a|al)\\s+)?(?:el\\s+|la\\s+|las\\s+|los\\s+|mi\\s+|mis\\s+)?';

  // Navigation to Dashboard
  if (
    new RegExp(
      `^${navVerbPrefix}(?:dashboard|inicio|panel\\s+principal|panel\\s+general|resumen\\s+general|resumen|metricas|indicadores|estadisticas|rendimiento|graficas)$`
    ).test(norm)
  ) {
    return {
      actions: [{ type: 'navigate', view: 'dashboard', feedback: 'Navegando al Dashboard General.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // Navigation to Pipeline
  if (
    new RegExp(
      `^${navVerbPrefix}(?:pipeline|pipeline\\s+comercial|embudo|embudo\\s+comercial|embudo\\s+de\\s+ventas|tablero|kanban|prospectos|clientes|mis\\s+clientes|oportunidades)$`
    ).test(norm)
  ) {
    return {
      actions: [{ type: 'navigate', view: 'pipeline', feedback: 'Navegando al Pipeline Comercial.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // Navigation to Users / Profiles
  if (
    new RegExp(
      `^${navVerbPrefix}(?:usuarios|usuarios\\s+y\\s+perfiles|perfiles|mi\\s+perfil|equipo|equipo\\s+comercial|asesores|vendedores|memoria\\s+anual|foto\\s+de\\s+perfil)$`
    ).test(norm)
  ) {
    return {
      actions: [{ type: 'navigate', view: 'users', feedback: 'Navegando a Usuarios y Perfiles.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // Navigation to Templates / Messages
  if (
    new RegExp(
      `^${navVerbPrefix}(?:plantillas|mensajes|plantillas\\s+de\\s+correo|plantillas\\s+de\\s+mensajes)$`
    ).test(norm)
  ) {
    return {
      actions: [{ type: 'navigate', view: 'templates', feedback: 'Navegando a Plantillas de Mensajes.' }],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // Navigation to Automations
  if (
    new RegExp(
      `^${navVerbPrefix}(?:automatizaciones|flujos\\s+automaticos|reglas\\s+automaticas|cola\\s+de\\s+envio)$`
    ).test(norm)
  ) {
    return {
      actions: [
        {
          type: 'navigate',
          view: 'automations',
          requiresAdmin: true,
          feedback: 'Navegando a Automatizaciones.'
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // Navigation to Settings / Backups / Trash
  if (
    new RegExp(
      `^${navVerbPrefix}(?:configuracion|ajustes|respaldos|backups|papelera|borrado\\s+logico|diagnostico|seguridad)$`
    ).test(norm)
  ) {
    return {
      actions: [
        {
          type: 'navigate',
          view: 'settings',
          requiresAdmin: true,
          feedback: 'Navegando a Configuración, Respaldos y Papelera.'
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 11. DYNAMIC FILTERING & MULTI-CRITERIA QUERIES (Country, Month, Day, Origin, Advisor, Stage)
  // -------------------------------------------------------------------------
  // e.g. "Muéstrame los clientes de Ecuador", "Filtra por Colombia en noviembre", "Ver prospectos de LinkedIn",
  //      "Clientes de Alexander", "Clientes en proceso", "Ventas cerradas de octubre"
  const isFilterOrShowIntent =
    /\b(?:filtr\w*|mostrar|muestra|muestrame|ver|ense[nñ]ame|clientes\s+de|cartera\s+de|prospectos\s+de|leads\s+de|gestion\s+de|reporte\s+de|solo\s+los\s+de|en\s+el\s+mes\s+de|del\s+mes\s+de)\b/.test(
      norm
    );

  if (isFilterOrShowIntent && !ctx.isModalOpen) {
    const country = extractCountryFromSpanish(norm, ctx.leads) || undefined;
    const { month, day } = extractMonthAndDayFromSpanish(norm);
    const origin = /linkedin/.test(norm)
      ? 'Cliente LinkedIn'
      : /\bferia|evento\b/.test(norm)
      ? 'Feria / Evento'
      : /\breferido\b/.test(norm)
      ? 'Referido'
      : /\bvisita\b/.test(norm)
      ? 'Contacto Directo / Visita'
      : undefined;
    const priority = /\bprioridad\b/.test(norm) ? parseNaturalSpanishPriority(norm) || undefined : undefined;
    const advisor = ctx.isAdmin ? fuzzyFindAdvisor(norm, ctx.users) : null;

    let stateGroup: 'nuevo' | 'en_proceso' | 'cerrado' | undefined;
    if (/\b(?:en\s+proceso|cotizaci\w*|contactad\w*)\b/.test(norm)) stateGroup = 'en_proceso';
    else if (/\b(?:ventas?\s+cerrad\w*|ganad\w*|cerrad\w*)\b/.test(norm)) stateGroup = 'cerrado';
    else if (/\b(?:nuevos|no\s+contactad\w*|sin\s+contactar)\b/.test(norm)) stateGroup = 'nuevo';

    if (country || month || day || origin || priority || advisor || stateGroup) {
      const targetView: 'dashboard' | 'pipeline' =
        norm.includes('dashboard') || stateGroup
          ? 'dashboard'
          : norm.includes('pipeline') || norm.includes('embudo')
          ? 'pipeline'
          : ctx.currentView === 'dashboard'
          ? 'dashboard'
          : 'pipeline';

      const summaryParts: string[] = [];
      if (advisor) summaryParts.push(`Asesor: ${advisor.name}`);
      if (country) summaryParts.push(`País: ${country}`);
      if (origin) summaryParts.push(`Origen: ${origin}`);
      if (month) {
        const mLabel = MONTH_OPTIONS.find(m => m.value === month)?.label || month;
        summaryParts.push(`Mes: ${mLabel}`);
      }
      if (day) summaryParts.push(`Día: ${day}`);
      if (stateGroup) summaryParts.push(`Estado: ${stateGroup.replace('_', ' ')}`);
      if (priority) summaryParts.push(`Prioridad: ${priority}`);

      return {
        actions: [
          {
            type: 'filter_crm',
            targetView,
            country,
            month,
            day,
            origin,
            priority,
            advisorId: advisor?.id,
            stateGroup,
            feedback: `Filtro aplicado en ${targetView === 'dashboard' ? 'Dashboard' : 'Pipeline'} (${summaryParts.join(' · ')}).`
          }
        ],
        matched: true,
        nextImpliedLead: activeLead
      };
    }
  }

  // -------------------------------------------------------------------------
  // 12. OPEN SPECIFIC CLIENT CARD OR SEARCH IN CRM
  // -------------------------------------------------------------------------
  const openClientMatch = cleaned.match(
    /^(?:abrir|abre|[aá]breme|ver|mostrar|mu[eé]strame|ficha\s+de|abrir\s+ficha\s+de|revisar|consultar)\s+(?:el\s+|la\s+)?(?:cliente\s+|prospecto\s+|lead\s+|empresa\s+|ficha\s+de\s+)?(.+)$/i
  );
  if (openClientMatch) {
    const query = openClientMatch[1].trim();
    const foundLead = fuzzyFindLead(query, ctx.leads);
    if (foundLead) {
      return {
        actions: [
          {
            type: 'open_lead',
            leadId: foundLead.id,
            feedback: `Abriendo ficha de ${foundLead.nombre} ${foundLead.apellido || ''} (${foundLead.empresa || 'Particular'}).`
          }
        ],
        matched: true,
        nextImpliedLead: foundLead
      };
    }
  }

  const searchMatch = cleaned.match(
    /^(?:buscar|busca|b[uú]scame|encontrar|encuentra|localizar|localiza|filtrar\s+por|filtrar|filtra)\s+(.+)$/i
  );
  if (searchMatch) {
    const rawQuery = searchMatch[1].trim();
    const strippedQuery = rawQuery.replace(/^(?:el\s+|la\s+)?(?:cliente|prospecto|lead|empresa)\s+/i, '').trim();
    const directLead = fuzzyFindLead(strippedQuery, ctx.leads);

    // If explicitly asking for a client/company and we have a strong match, open their card directly
    if (/^(?:el\s+|la\s+)?(?:cliente|prospecto|lead|empresa)\s+/i.test(rawQuery) && directLead) {
      return {
        actions: [
          {
            type: 'open_lead',
            leadId: directLead.id,
            feedback: `Cliente localizado: ${directLead.nombre} ${directLead.apellido || ''} (${directLead.empresa}).`
          }
        ],
        matched: true,
        nextImpliedLead: directLead
      };
    }

    const country = extractCountryFromSpanish(strippedQuery, ctx.leads);
    const { month, day } = extractMonthAndDayFromSpanish(strippedQuery);
    const targetView: 'dashboard' | 'pipeline' | 'tasks' =
      ctx.currentView === 'dashboard' || ctx.currentView === 'tasks' ? ctx.currentView : 'pipeline';

    return {
      actions: [
        {
          type: 'filter_crm',
          targetView,
          search: country && normalizeSpanish(strippedQuery) === normalizeSpanish(country) ? undefined : strippedQuery,
          country: country || undefined,
          month,
          day,
          feedback: `Buscando "${strippedQuery}" en ${
            targetView === 'dashboard' ? 'Dashboard' : targetView === 'tasks' ? 'Tareas' : 'Pipeline'
          }.`
        }
      ],
      matched: true,
      nextImpliedLead: directLead || activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 13. FOCUS INPUT / DICTATE HERE / EXPLICIT BUTTON CLICK
  // -------------------------------------------------------------------------
  const focusMatch = cleaned.match(
    /^(?:seleccionar\s+campo|enfocar\s+campo|ir\s+al\s+campo|colocar\s+cursor\s+en)\s+(.+)$/i
  );
  if (focusMatch) {
    return {
      actions: [
        {
          type: 'dom_focus',
          targetField: focusMatch[1].trim(),
          feedback: `Enfocando el campo "${focusMatch[1].trim()}".`
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  const dictateHereMatch = cleaned.match(
    /^(?:escribir\s+aqu[ií]|dictar\s+aqu[ií]|escribir\s+texto|redactar)\s+(.+)$/i
  );
  if (dictateHereMatch) {
    return {
      actions: [
        {
          type: 'dictate_active_field',
          text: dictateHereMatch[1].trim(),
          feedback: `Texto dictado: "${dictateHereMatch[1].trim()}".`
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  const clickMatch = cleaned.match(
    /^(?:hacer\s+clic\s+en|haz\s+clic\s+en|clic\s+en|click\s+en|presionar|presiona|pulsar|pulsa|oprimir|oprime|activar\s+bot[oó]n)\s+(.+)$/i
  );
  if (clickMatch) {
    return {
      actions: [
        {
          type: 'dom_click',
          targetText: clickMatch[1].trim(),
          feedback: `Ejecutando clic en "${clickMatch[1].trim()}".`
        }
      ],
      matched: true,
      nextImpliedLead: activeLead
    };
  }

  // -------------------------------------------------------------------------
  // 14. DIRECT CLIENT NAME SPOKEN ALONE (e.g. "JG Decor", "Importadora Colonial")
  // -------------------------------------------------------------------------
  if (norm.split(' ').length <= 5) {
    const directClient = fuzzyFindLead(cleaned, ctx.leads);
    if (directClient) {
      return {
        actions: [
          {
            type: 'open_lead',
            leadId: directClient.id,
            feedback: `Cliente reconocido: ${directClient.nombre} ${directClient.apellido || ''} (${directClient.empresa}).`
          }
        ],
        matched: true,
        nextImpliedLead: directClient
      };
    }
  }

  return { actions: [], matched: false, nextImpliedLead: activeLead };
}

/**
 * Main entry point for Tier-1 Instant Natural Spanish Voice NLU.
 * Parses single or compound natural Spanish instructions into executable CRM actions.
 * Flags `needsAiFallback: true` when a conversational utterance does not match local patterns
 * so Tier-2 Gemini NLU can interpret open-ended Spanish requests seamlessly.
 */
export function parseSpanishVoiceCommand(
  rawSpeech: string,
  ctx: SpanishVoiceParseContext
): SpanishVoiceParseResult {
  const trimmed = (rawSpeech || '').trim();
  if (!trimmed) {
    return { actions: [], confidence: 'low', needsAiFallback: false };
  }

  const clauses = splitCompoundSpanishCommands(trimmed);
  const allActions: VoiceIntentAction[] = [];
  let currentImpliedLead: Lead | null = ctx.isModalOpen ? ctx.selectedLead : null;
  let allMatched = true;

  for (const clause of clauses) {
    const res = parseSingleSpanishClause(clause, ctx, currentImpliedLead);
    if (res.matched && res.actions.length > 0) {
      allActions.push(...res.actions);
      currentImpliedLead = res.nextImpliedLead;
    } else {
      allMatched = false;
    }
  }

  if (allActions.length > 0 && allMatched) {
    return {
      actions: allActions,
      confidence: 'high',
      needsAiFallback: false
    };
  }

  if (allActions.length > 0) {
    return {
      actions: allActions,
      confidence: 'medium',
      needsAiFallback: false
    };
  }

  return {
    actions: [],
    confidence: 'low',
    needsAiFallback: true
  };
}
