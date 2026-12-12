import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const EDGE_VERSION = "v7.0";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ios-shortcut-secret, x-apple-health-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_PRO_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
  "gemini-flash-latest",
];

const GEMINI_SMART_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3-flash-preview",
  "gemini-flash-latest",
];

const GEMINI_FAST_MODELS = [
  "gemini-3-flash-preview",
  "gemini-4-hydrogen",
  "gemini-flash-latest",
];

const GEMINI_MODELS = GEMINI_PRO_MODELS;

type GeminiModelMode = "auto" | "fast" | "pro";
type GeminiAutoRoute = "auto-pro" | "auto-smart" | "fast" | "pro";

function selectGeminiAutoModels(
  modelMode: string | undefined,
  opts: { text?: string; hasAudio?: boolean; hasImage?: boolean } = {},
): { models: string[]; route: GeminiAutoRoute } {
  const mode = (modelMode || "pro").toLowerCase().trim() as GeminiModelMode;
  if (mode === "fast") return { models: GEMINI_FAST_MODELS, route: "fast" };
  if (mode === "pro") return { models: GEMINI_PRO_MODELS, route: "pro" };

  const txt = (opts.text || "").toLowerCase();
  const isComplex =
    Boolean(opts.hasAudio || opts.hasImage) ||
    txt.length > 65 ||
    /\b(plan|estrategia|analiza|compara|briefing|chollos?|entrenamiento|entreno|running|san silvestre|tirada|cadencia|consejo|recomienda|opina|explica|por qu[eé]|c[oó]mo|resumen|resume|crypto|btc|eth|agenda|calendario|evento|reuni[oó]n)\b/i.test(txt);

  return isComplex
    ? { models: GEMINI_PRO_MODELS, route: "auto-pro" }
    : { models: GEMINI_SMART_MODELS, route: "auto-smart" };
}

const MIGUEL_RUNNING_PROFILE = {
  target_race: "San Silvestre Vallecana 10K (31 diciembre 2026)",
  goal: "Sub 45:00 (4:30–4:32/km) · Plan A 45:15 (4:31/km), Plan B 44:55 (4:29/km)",
  reference: "Media Maratón Nocturna Móstoles a 5:01/km (95%)",
  weekly_structure: "2 días/semana (Martes calidad/series/tempo + Domingo tirada larga) ~25 km/sem + 1 día opcional de fuerza preventiva (Mié/Jue 25–30 min)",
  zones: {
    Z2_facil: "5:30–5:50/km (RPE 4–5/10)",
    Z3_controlado: "4:55–5:10/km (RPE 6–7/10)",
    Z4_umbral: "4:38–4:45/km (RPE 7.5–8/10)",
    ritmo_10K: "4:30–4:36/km (RPE 8.5–9/10)",
  },
  rules: [
    "Plan B si solo sale 1 día: priorizar el martes (estímulo de umbral / ritmo 10K).",
    "Pádel: evitar lunes y sábado; si juega en semana de carga, recortar 2–3 km la tirada larga del domingo.",
    "Lluvia/viento fuerte: correr por RPE y olvidar el ritmo exacto del reloj.",
    "Semáforo molestias: Verde (<=3/10, cede al calentar) -> -15-20% volumen en Z2; Ámbar (4-5/10, empeora) -> bici/elíptica; Rojo -> parar.",
  ],
};

const DEAL_ACCESSORY_KEYWORDS = [
  "soporte", "patas", "peana", "mando", "funda", "protector", "cristal templado",
  "correa", "cable", "adaptador", "cargador", "carcasa", "brazo", "tornillos",
  "repuesto", "recambio", "vinilo", "estuche", "pie television", "base de escritorio",
  "control remoto", "speaker", "altavoz de repuesto", "bolsa", "mochila",
];

const QUERY_STOPWORDS = new Set([
  "de", "la", "el", "los", "las", "para", "con", "sin", "en", "por", "un", "una",
  "pulgadas", "cm", "mm", "inch", "smart", "del", "al", "y", "o",
]);

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  ADA: "cardano",
  XRP: "ripple",
  DOT: "polkadot",
  AVAX: "avalanche-2",
  LINK: "chainlink",
  MATIC: "matic-network",
  POL: "polygon-ecosystem-token",
  BNB: "binancecoin",
  DOGE: "dogecoin",
  LTC: "litecoin",
  UNI: "uniswap",
  ATOM: "cosmos",
  ARB: "arbitrum",
  OP: "optimism",
  SUI: "sui",
  TON: "the-open-network",
};

interface IngestAction {
  type:
    | "agenda_event"
    | "update_agenda_event"
    | "delete_agenda_event"
    | "price_radar"
    | "crypto_alert"
    | "inbox_note"
    | "complete_note"
    | "running_rpe"
    | "log_run"
    | "save_memory"
    | "delete_memory"
    | "shopping_item"
    | "complete_habit"
    | "create_habit"
    | "update_training_plan";
  event_id?: string;
  note_id?: string;
  memory_id?: string;
  habit_id?: string;
  plan_id?: string;
  status?: string;
  title?: string;
  date_local?: string;
  time_local?: string;
  event_date?: string;
  duration_min?: number;
  notes?: string;
  product_name?: string;
  url?: string;
  target_price?: number;
  category?: string;
  min_temp?: number;
  store?: string;
  symbol?: string;
  condition?: "above" | "below" | "signal";
  threshold?: number;
  content?: string;
  remind_date_local?: string;
  remind_time_local?: string;
  remind_at?: string;
  priority?: "alta" | "normal" | "baja";
  due_date?: string;
  project?: string;
  recurrence?: "daily" | "weekly" | "monthly";
  is_shopping?: boolean;
  items?: string[];
  topic?: string;
  pinned?: boolean;
  habit_name?: string;
  icon?: string;
  target_per_week?: number;
  rpe_notes?: string;
  name?: string;
  distance_km?: number;
  duration_min_run?: number;
  avg_hr?: number;
  avg_cadence?: number;
}

interface ChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

interface GeminiResult {
  transcript?: string;
  reply: string;
  actions: IngestAction[];
  follow_ups?: string[];
}

interface ChollometroDeal {
  guid: string;
  title: string;
  link: string;
  price: number | null;
  price_text: string | null;
  next_best_price?: number | null;
  voucher_code?: string | null;
  store: string | null;
  source_site: string;
  is_editorial: boolean;
  category: string | null;
  temperature: number;
  image_url: string | null;
  published_at: string | null;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify({ version: EDGE_VERSION, ...body }), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return JSON.stringify(err);
}

function isMissingSchemaError(err: unknown): boolean {
  const msg = formatError(err);
  return (
    msg.includes("42P01") ||
    msg.includes("42703") ||
    msg.includes("PGRST204") ||
    msg.includes("PGRST205") ||
    msg.includes("does not exist") ||
    msg.includes("Could not find the table") ||
    msg.includes("Could not find the")
  );
}

// ============================================================================
// UTILIDADES PRECISAS DE ZONA HORARIA Y PARSEO DE FECHA/HORA EN ESPAÑOL
// ============================================================================
function getLocalPartsInTimezone(date: Date, timezone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ymd: string;
  hm: string;
} {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const hour = get("hour") % 24;
    const minute = get("minute");
    const second = get("second");
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      ymd: `${year}-${pad(month)}-${pad(day)}`,
      hm: `${pad(hour)}:${pad(minute)}`,
    };
  } catch {
    const iso = date.toISOString();
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
      ymd: iso.slice(0, 10),
      hm: iso.slice(11, 16),
    };
  }
}

function getTimezoneOffsetMinutes(date: Date, timezone: string): number {
  const p = getLocalPartsInTimezone(date, timezone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const actualUtc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
  );
  return Math.round((asUtc - actualUtc) / 60000);
}

function formatOffsetString(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

function localDateTimeToUtcIso(dateYmd: string, timeHm: string, timezone: string): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd.trim());
  const tm = /^(\d{1,2}):(\d{2})$/.exec(timeHm.trim());
  if (!dm || !tm) return null;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const off1 = getTimezoneOffsetMinutes(new Date(utcGuess), timezone);
  const candidate1 = utcGuess - off1 * 60000;
  const off2 = getTimezoneOffsetMinutes(new Date(candidate1), timezone);
  const finalMs = utcGuess - off2 * 60000;
  return new Date(finalMs).toISOString();
}

function addDaysYmd(baseYmd: string, deltaDays: number): string {
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function formatNowInTimezone(timezone: string): {
  isoLocal: string;
  offsetStr: string;
  todayDate: string;
  weekday: string;
} {
  const now = new Date();
  const p = getLocalPartsInTimezone(now, timezone);
  const offsetStr = formatOffsetString(getTimezoneOffsetMinutes(now, timezone));
  let weekday = "hoy";
  try {
    weekday = new Intl.DateTimeFormat("es-ES", { timeZone: timezone, weekday: "long" }).format(now);
  } catch {
    // Ignore
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    isoLocal: `${p.ymd}T${p.hm}:${pad(p.second)}${offsetStr}`,
    offsetStr,
    todayDate: p.ymd,
    weekday,
  };
}

function buildNext14DaysReference(timezone: string): string[] {
  const { todayDate } = formatNowInTimezone(timezone);
  const out: string[] = [];
  for (let i = 0; i <= 14; i += 1) {
    const ymd = addDaysYmd(todayDate, i);
    const noonIso = localDateTimeToUtcIso(ymd, "12:00", timezone) || `${ymd}T12:00:00Z`;
    const wd = new Intl.DateTimeFormat("es-ES", { timeZone: timezone, weekday: "long" }).format(new Date(noonIso));
    const tag = i === 0 ? "Hoy " : i === 1 ? "Mañana " : i === 2 ? "Pasado mañana " : "";
    out.push(`${tag}${wd} = ${ymd}`);
  }
  return out;
}

function extractSpanishTimeFallback(
  rawText: string,
  timezone: string,
): { dateYmd: string | null; timeHm: string | null; timeIsExplicit: boolean } {
  const wordNums: Record<string, string> = {
    una: "1",
    un: "1",
    dos: "2",
    tres: "3",
    cuatro: "4",
    cinco: "5",
    seis: "6",
    siete: "7",
    ocho: "8",
    nueve: "9",
    diez: "10",
    once: "11",
    doce: "12",
    trece: "13",
    catorce: "14",
    quince: "15",
    dieciseis: "16",
    diecisiete: "17",
    dieciocho: "18",
    diecinueve: "19",
    veinte: "20",
    veintiuna: "21",
    veintiuno: "21",
    veintidos: "22",
    veintitres: "23",
  };

  let lower = (rawText || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  lower = lower.replace(
    /\b(a\s+las?|sobre\s+las?|las?|en)\s+(una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veintiuna|veintiuno|veintidos|veintitres)\b/g,
    (_m, prefix: string, w: string) => `${prefix} ${wordNums[w] || w}`,
  );

  let timeHm: string | null = null;
  let timeIsExplicit = false;
  let dateYmd: string | null = null;

  // Offset relativo: "en 30 minutos", "dentro de 2 horas", "en media hora", "en 3 días"
  const relMediaHora = /\b(?:en|dentro\s+de)\s+media\s+hora\b/.exec(lower);
  const relMinHour = /\b(?:en|dentro\s+de)\s+(\d+)\s*(minutos?|mins?|m|horas?|hrs?|h)\b/.exec(lower);
  const relDays = /\b(?:en|dentro\s+de)\s+(\d+)\s*dias?\b/.exec(lower);
  if (relMediaHora) {
    const dt = new Date(Date.now() + 30 * 60 * 1000);
    const lp = getLocalPartsInTimezone(dt, timezone);
    dateYmd = lp.ymd;
    timeHm = lp.hm;
    timeIsExplicit = true;
  } else if (relMinHour) {
    const qty = Number(relMinHour[1]);
    const unit = relMinHour[2];
    const deltaMs = unit.startsWith("h") ? qty * 3600 * 1000 : qty * 60 * 1000;
    const dt = new Date(Date.now() + deltaMs);
    const lp = getLocalPartsInTimezone(dt, timezone);
    dateYmd = lp.ymd;
    timeHm = lp.hm;
    timeIsExplicit = true;
  }

  const explicitColon = /\b(?:a\s+las?\s+|las?\s+|sobre\s+las?\s+)?([01]?\d|2[0-3]):([0-5]\d)\s*(?:h|hs|horas)?(?:\s+(?:de\s+la\s+|del\s+|por\s+la\s+)(manana|tarde|noche|madrugada|mediodia))?/i.exec(lower);
  const spokenMatch = /\b(?:a\s+las?\s+|sobre\s+las?\s+|a\s+la\s+)(\d{1,2})(?:\s+(y\s+media|y\s+cuarto|menos\s+cuarto))?(?:\s*(?:h|hs|horas|en\s+punto))?(?:\s+(?:de\s+la\s+|del\s+|por\s+la\s+)(manana|tarde|noche|madrugada|mediodia))?\b/i.exec(lower);

  let hour: number | null = null;
  let minute = 0;
  let period: string | undefined;

  if (!timeHm) {
    if (explicitColon) {
      hour = Number(explicitColon[1]);
      minute = Number(explicitColon[2]);
      period = explicitColon[3];
      if (hour >= 13 || hour === 0 || explicitColon[1].startsWith("0") || Boolean(period)) {
        timeIsExplicit = true;
      }
    } else if (spokenMatch) {
      hour = Number(spokenMatch[1]);
      const frac = (spokenMatch[2] || "").replace(/\s+/g, " ");
      period = spokenMatch[3];
      if (frac === "y media") minute = 30;
      else if (frac === "y cuarto") minute = 15;
      else if (frac === "menos cuarto") {
        hour = hour === 0 ? 23 : hour - 1;
        minute = 45;
      }
      if (hour >= 13 || hour === 0 || Boolean(period)) {
        timeIsExplicit = true;
      }
    } else if (/\bmediodia\b/.test(lower)) {
      hour = 12;
      minute = 0;
      timeIsExplicit = true;
    } else if (/\bmedianoche\b/.test(lower)) {
      hour = 0;
      minute = 0;
      timeIsExplicit = true;
    }

    if (hour !== null && hour >= 0 && hour <= 23) {
      if (period === "tarde" || period === "noche") {
        if (hour >= 1 && hour <= 11) hour += 12;
        else if (period === "noche" && hour === 12) hour = 0;
      } else if (period === "mediodia") {
        if (hour >= 1 && hour <= 3) hour += 12;
      } else if (period === "madrugada" && hour === 12) {
        hour = 0;
      }
      timeHm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }

  const { todayDate } = formatNowInTimezone(timezone);
  const [curYear, curMonth, curDay] = todayDate.split("-").map(Number);
  const pad2 = (n: number) => String(n).padStart(2, "0");

  if (!dateYmd && relDays) {
    dateYmd = addDaysYmd(todayDate, Number(relDays[1]));
  }

  const monthNames: Record<string, number> = {
    enero: 1, ene: 1,
    febrero: 2, feb: 2,
    marzo: 3, mar: 3,
    abril: 4, abr: 4,
    mayo: 5, may: 5,
    junio: 6, jun: 6,
    julio: 7, jul: 7,
    agosto: 8, ago: 8,
    septiembre: 9, setiembre: 9, sep: 9, sept: 9,
    octubre: 10, oct: 10,
    noviembre: 11, nov: 11,
    diciembre: 12, dic: 12,
  };

  // Limpiar "de/por la manana" en copia para que "manana a las 9 de la manana" detecte el primer "manana"
  const lowerForDate = lower.replace(/\b(?:de|por)\s+la\s+manana\b/g, " ");

  const explicitMonthMatch = /\b(?:el\s+(?:dia\s+)?)?(\d{1,2})\s+(?:(?:de|del|se|d)\s+)?(enero|ene|febrero|feb|marzo|mar|abril|abr|mayo|may|junio|jun|julio|jul|agosto|ago|septiembre|setiembre|sep|sept|octubre|oct|noviembre|nov|diciembre|dic)(?:\s+(?:de|del)\s+(\d{4}))?\b/.exec(lowerForDate);
  const slashDateMatch = /\b(?:el\s+)?(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/.exec(lowerForDate);
  const dayOfMonthMatch = /\b(?:el\s+dia|dia|para\s+el|el)\s+(\d{1,2})\b(?!\s*(?:h|hs|horas|min|mins|minutos|km|euros?|€|:|\s*(?:de|por)\s+la\b))/.exec(lowerForDate);

  if (!dateYmd) {
    if (explicitMonthMatch) {
      const dNum = Number(explicitMonthMatch[1]);
      const mNum = monthNames[explicitMonthMatch[2]];
      let yNum = explicitMonthMatch[3] ? Number(explicitMonthMatch[3]) : curYear;
      if (!explicitMonthMatch[3]) {
        const cand = `${curYear}-${pad2(mNum)}-${pad2(dNum)}`;
        if (cand < addDaysYmd(todayDate, -2)) yNum += 1;
      }
      if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
        dateYmd = `${yNum}-${pad2(mNum)}-${pad2(dNum)}`;
      }
    } else if (slashDateMatch) {
      const dNum = Number(slashDateMatch[1]);
      const mNum = Number(slashDateMatch[2]);
      let yNum = slashDateMatch[3] ? Number(slashDateMatch[3]) : curYear;
      if (yNum < 100) yNum += 2000;
      if (!slashDateMatch[3]) {
        const cand = `${curYear}-${pad2(mNum)}-${pad2(dNum)}`;
        if (cand < addDaysYmd(todayDate, -2)) yNum += 1;
      }
      if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
        dateYmd = `${yNum}-${pad2(mNum)}-${pad2(dNum)}`;
      }
    } else if (/\bpasado\s+manana\b/.test(lowerForDate)) {
      dateYmd = addDaysYmd(todayDate, 2);
    } else if (/\bmanana\b/.test(lowerForDate)) {
      dateYmd = addDaysYmd(todayDate, 1);
    } else if (/\bhoy\b/.test(lowerForDate)) {
      dateYmd = todayDate;
    } else if (dayOfMonthMatch) {
      const dNum = Number(dayOfMonthMatch[1]);
      if (dNum >= 1 && dNum <= 31) {
        let yNum = curYear;
        let mNum = curMonth;
        if (dNum < curDay) {
          mNum += 1;
          if (mNum > 12) {
            mNum = 1;
            yNum += 1;
          }
        }
        dateYmd = `${yNum}-${pad2(mNum)}-${pad2(dNum)}`;
      }
    } else {
      const weekdayMap: Record<string, number> = {
        domingo: 0,
        lunes: 1,
        martes: 2,
        miercoles: 3,
        jueves: 4,
        viernes: 5,
        sabado: 6,
      };
      const wdMatch = /\b(?:(el|este|proximo|siguiente)\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)(\s+(?:que\s+viene|proximo|de\s+la\s+semana\s+que\s+viene))?\b/.exec(lowerForDate);
      if (wdMatch) {
        const qualifier = wdMatch[1] || "";
        const targetDow = weekdayMap[wdMatch[2]];
        const hasNextWeekSuffix = Boolean(wdMatch[3]) || /\bsemana\s+que\s+viene\b/.test(lowerForDate);
        const startOffset = qualifier === "este" ? 0 : 1;
        let foundYmd: string | null = null;
        for (let i = startOffset; i <= 7; i += 1) {
          const candYmd = addDaysYmd(todayDate, i);
          const noonIso = localDateTimeToUtcIso(candYmd, "12:00", timezone);
          if (noonIso && new Date(noonIso).getUTCDay() === targetDow) {
            foundYmd = candYmd;
            break;
          }
        }
        if (foundYmd && hasNextWeekSuffix) {
          const todayNoon = localDateTimeToUtcIso(todayDate, "12:00", timezone);
          const todayDow = todayNoon ? new Date(todayNoon).getUTCDay() : 0;
          const todayMonIdx = (todayDow + 6) % 7;
          const targetMonIdx = (targetDow + 6) % 7;
          if (targetMonIdx >= todayMonIdx) {
            foundYmd = addDaysYmd(foundYmd, 7);
          }
        }
        dateYmd = foundYmd;
      }
    }
  }

  return { dateYmd, timeHm, timeIsExplicit };
}

function resolveEventDateTime(params: {
  dateLocal?: string;
  timeLocal?: string;
  isoInput?: string;
  rawText: string;
  timezone: string;
  defaultHoursAhead?: number;
  defaultDateYmd?: string;
  defaultTimeHm?: string;
  fallbackReplyText?: string;
}): string {
  const { timezone, rawText } = params;
  const nowParts = getLocalPartsInTimezone(new Date(), timezone);
  const spanish = extractSpanishTimeFallback(rawText, timezone);

  let dateYmd: string | null = null;
  let timeHm: string | null = null;

  if (params.dateLocal && /^\d{4}-\d{2}-\d{2}$/.test(params.dateLocal.trim())) {
    dateYmd = params.dateLocal.trim();
  }
  if (params.timeLocal && /^([01]?\d|2[0-3]):[0-5]\d$/.test(params.timeLocal.trim())) {
    const [h, m] = params.timeLocal.trim().split(":");
    timeHm = `${h.padStart(2, "0")}:${m}`;
  }

  if ((!dateYmd || !timeHm) && params.isoInput) {
    const raw = params.isoInput.trim();
    const hasExplicitTz = /(?:Z|[+-]\d{2}:\d{2})$/i.test(raw);
    const naiveMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(raw);
    if (!hasExplicitTz && naiveMatch) {
      if (!dateYmd) dateYmd = naiveMatch[1];
      if (!timeHm) timeHm = naiveMatch[2];
    } else if (hasExplicitTz && !Number.isNaN(Date.parse(raw))) {
      const parsedLocal = getLocalPartsInTimezone(new Date(raw), timezone);
      if (!dateYmd) dateYmd = parsedLocal.ymd;
      if (!timeHm) timeHm = parsedLocal.hm;
    }
  }

  if (spanish.dateYmd) {
    dateYmd = spanish.dateYmd;
  } else if (!dateYmd && params.fallbackReplyText) {
    const replyFallback = extractSpanishTimeFallback(params.fallbackReplyText, timezone);
    if (replyFallback.dateYmd) dateYmd = replyFallback.dateYmd;
  }

  if (spanish.timeHm) {
    if (!timeHm || spanish.timeIsExplicit) {
      timeHm = spanish.timeHm;
    } else {
      const [gH, gM] = timeHm.split(":").map(Number);
      const [sH, sM] = spanish.timeHm.split(":").map(Number);
      if ((gH % 12) !== (sH % 12) || gM !== sM) {
        timeHm = spanish.timeHm;
      }
    }
  }

  if (!dateYmd) {
    if (params.defaultDateYmd) {
      dateYmd = params.defaultDateYmd;
    } else if (timeHm) {
      dateYmd = timeHm > nowParts.hm ? nowParts.ymd : addDaysYmd(nowParts.ymd, 1);
    } else {
      const future = new Date(Date.now() + (params.defaultHoursAhead ?? 24) * 3600 * 1000);
      const fp = getLocalPartsInTimezone(future, timezone);
      dateYmd = fp.ymd;
      timeHm = fp.hm;
    }
  }

  if (!timeHm) {
    timeHm = params.defaultTimeHm || "10:00";
  }

  return localDateTimeToUtcIso(dateYmd, timeHm, timezone) || new Date(Date.now() + 24 * 3600 * 1000).toISOString();
}

function formatPace(secPerKm: unknown): string {
  const val = Number(secPerKm);
  if (!Number.isFinite(val) || val <= 0) return "—";
  const mins = Math.floor(val / 60);
  const secs = Math.round(val % 60);
  return `${mins}:${String(secs).padStart(2, "0")}/km`;
}

function extractGeminiJsonText(payload: Record<string, unknown>): { text: string; finishReason: string } {
  const candidates = payload?.candidates as Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }> | undefined;
  const finishReason = String(candidates?.[0]?.finishReason || "");
  const parts = candidates?.[0]?.content?.parts ?? [];
  let text = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) {
    throw new Error("Gemini devolvió una respuesta vacía.");
  }
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return { text, finishReason };
}

async function callGeminiStructured<T>(params: {
  geminiApiKey: string;
  systemPrompt: string;
  contents: Array<Record<string, unknown>>;
  schema: Record<string, unknown>;
  models?: string[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  fastThinking?: boolean;
  thinkingLevel?: "high" | "medium" | "low" | "minimal";
}): Promise<{ data: T; modelUsed: string }> {
  const modelList = params.models && params.models.length > 0 ? params.models : GEMINI_PRO_MODELS;
  let lastError = "Sin respuesta de Gemini";
  for (let mIdx = 0; mIdx < modelList.length; mIdx += 1) {
    const model = modelList[mIdx];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.geminiApiKey)}`;
    const baseTimeout = params.timeoutMs ?? 24000;
    const perModelTimeout = Math.min(baseTimeout, Math.max(8000, baseTimeout - mIdx * 1500));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), perModelTimeout);

      try {
        const generationConfig: Record<string, unknown> = {
          temperature: params.temperature ?? 0.25,
          maxOutputTokens: params.maxOutputTokens ?? 4096,
          responseMimeType: "application/json",
          responseSchema: params.schema,
        };
        if (params.fastThinking) {
          if (model.includes("flash-lite") || model.includes("3-flash-preview") || model.includes("gemini-4-hydrogen")) {
            generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
          }
        } else if (params.thinkingLevel) {
          if (model.includes("gemini-4-hydrogen") || model.includes("3-flash-preview")) {
            generationConfig.thinkingConfig = { thinkingLevel: params.thinkingLevel };
          } else if (model.includes("3.8-flash") || model.includes("3.7-flash")) {
            generationConfig.thinkingConfig = {
              thinkingLevel: params.thinkingLevel === "high" ? "medium" : params.thinkingLevel,
            };
          }
        } else if (model.includes("3.8-flash") || model.includes("3.7-flash")) {
          generationConfig.thinkingConfig = { thinkingLevel: "medium" };
        }

        const response = await fetch(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: params.systemPrompt }] },
            contents: params.contents,
            generationConfig,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          lastError = `${model} HTTP ${response.status}: ${errorText.slice(0, 180)}`;
          if (response.status === 503 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 200));
            continue;
          }
          if (response.status === 404 || response.status === 429 || response.status === 503 || response.status === 400) {
            break;
          }
          throw new Error(lastError);
        }

        const payload = (await response.json()) as Record<string, unknown>;
        const { text: rawJson, finishReason } = extractGeminiJsonText(payload);
        if (finishReason === "MAX_TOKENS") {
          lastError = `${model}: Respuesta JSON truncada (MAX_TOKENS)`;
          break;
        }
        try {
          const parsed = JSON.parse(rawJson) as T;
          return { data: parsed, modelUsed: model };
        } catch (parseErr) {
          lastError = `${model}: JSON inválido (${formatError(parseErr)})`;
          break;
        }
      } catch (err) {
        lastError = `${model}: ${formatError(err)}`;
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw new Error(lastError);
}

// ============================================================================
// GOOGLE CALENDAR WEBHOOK + SYNC BIDIRECCIONAL
// ============================================================================
async function callGoogleCalendarWebhook(
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; eventId?: string; error?: string }> {
  const webhookUrl = Deno.env.get("GOOGLE_CAL_WEBHOOK_URL")?.trim();
  const webhookSecret = Deno.env.get("GOOGLE_CAL_WEBHOOK_SECRET")?.trim();
  if (!webhookUrl || !webhookSecret) {
    return { ok: false, error: "Webhook de Google Calendar no configurado." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      redirect: "follow",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, secret: webhookSecret }),
    });
    const raw = await res.text();
    let parsed: { ok?: boolean; eventId?: string; error?: string } = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: `Respuesta no JSON de Apps Script (HTTP ${res.status}): ${raw.slice(0, 140)}` };
    }
    if (!res.ok || !parsed.ok) {
      return { ok: false, error: parsed.error || `HTTP ${res.status}` };
    }
    return { ok: true, eventId: parsed.eventId };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function pullGoogleCalendarEvents(
  daysBack = 1,
  daysAhead = 30,
): Promise<{
  ok: boolean;
  events: Array<{
    eventId: string;
    title: string;
    startIso: string;
    endIso?: string;
    description?: string;
  }>;
  needsUpdate?: boolean;
  error?: string;
}> {
  const webhookUrl = Deno.env.get("GOOGLE_CAL_WEBHOOK_URL")?.trim();
  const webhookSecret = Deno.env.get("GOOGLE_CAL_WEBHOOK_SECRET")?.trim();
  if (!webhookUrl || !webhookSecret) {
    return { ok: false, events: [], error: "Webhook de Google Calendar no configurado." };
  }

  const url = new URL(webhookUrl);
  url.searchParams.set("action", "list");
  url.searchParams.set("secret", webhookSecret);
  url.searchParams.set("daysBack", String(daysBack));
  url.searchParams.set("daysAhead", String(daysAhead));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    const raw = await res.text();
    let parsed: { ok?: boolean; version?: number; events?: unknown[]; error?: string } = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        events: [],
        needsUpdate: true,
        error: "Actualiza Apps Script con google-apps-script/calendar_webhook.gs para habilitar lectura bidireccional.",
      };
    }
    if (!res.ok || !parsed.ok || !Array.isArray(parsed.events)) {
      return {
        ok: false,
        events: [],
        needsUpdate: !parsed.version,
        error: parsed.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      events: parsed.events as Array<{
        eventId: string;
        title: string;
        startIso: string;
        endIso?: string;
        description?: string;
      }>,
    };
  } catch (err) {
    return { ok: false, events: [], error: formatError(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function pingGoogleAppsScriptV2(): Promise<{
  configured: boolean;
  v2_ready: boolean;
  gmail_v3: boolean;
}> {
  const webhookUrl = Deno.env.get("GOOGLE_CAL_WEBHOOK_URL")?.trim();
  const webhookSecret = Deno.env.get("GOOGLE_CAL_WEBHOOK_SECRET")?.trim();
  if (!webhookUrl || !webhookSecret) {
    return { configured: false, v2_ready: false, gmail_v3: false };
  }
  const url = new URL(webhookUrl);
  url.searchParams.set("action", "ping");
  url.searchParams.set("secret", webhookSecret);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url.toString(), { method: "GET", redirect: "follow", signal: controller.signal });
    const parsed = JSON.parse(await res.text()) as { ok?: boolean; version?: number; gmail?: boolean };
    const ver = Number(parsed?.version || 0);
    return {
      configured: true,
      v2_ready: Boolean(parsed?.ok && ver >= 2),
      gmail_v3: Boolean(parsed?.ok && (ver >= 3 || parsed?.gmail)),
    };
  } catch {
    return { configured: true, v2_ready: false, gmail_v3: false };
  } finally {
    clearTimeout(timer);
  }
}

function stripMarkdownForSpeech(text: string): string {
  return String(text || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[•\-*]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function shiftYmdByRecurrence(ymd: string, recurrence: string): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Date(`${ymd}T12:00:00Z`) : new Date();
  if (recurrence === "daily") {
    base.setUTCDate(base.getUTCDate() + 1);
  } else if (recurrence === "weekly") {
    base.setUTCDate(base.getUTCDate() + 7);
  } else if (recurrence === "monthly") {
    base.setUTCMonth(base.getUTCMonth() + 1);
  }
  return base.toISOString().slice(0, 10);
}

async function syncBidirectionalCalendar(supabase: SupabaseClient): Promise<{
  pushed_count: number;
  pulled_count: number;
  updated_count: number;
  deleted_count: number;
  needs_apps_script_update: boolean;
  pull_error?: string;
}> {
  const daysBack = 2;
  const daysAhead = 90;
  const yesterdayIso = new Date(Date.now() - daysBack * 24 * 3600 * 1000).toISOString();
  const maxWindowMs = Date.now() + (daysAhead - 1) * 24 * 3600 * 1000;
  const maxWindowIso = new Date(maxWindowMs).toISOString();

  const { data: unsyncedRows, error: unsyncErr } = await supabase
    .from("agenda_events")
    .select("id, title, event_date, notes")
    .eq("synced_google_cal", false)
    .gte("event_date", yesterdayIso)
    .limit(20);

  if (unsyncErr) throw unsyncErr;

  let pushedCount = 0;
  for (const row of unsyncedRows ?? []) {
    const startDate = new Date(row.event_date);
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
    const calRes = await callGoogleCalendarWebhook({
      action: "create",
      title: row.title,
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
      description: row.notes || "",
    });
    if (calRes.ok && calRes.eventId) {
      await supabase
        .from("agenda_events")
        .update({ synced_google_cal: true, google_event_id: calRes.eventId })
        .eq("id", row.id);
      pushedCount += 1;
    }
  }

  const pulled = await pullGoogleCalendarEvents(daysBack, daysAhead);
  if (!pulled.ok) {
    return {
      pushed_count: pushedCount,
      pulled_count: 0,
      updated_count: 0,
      deleted_count: 0,
      needs_apps_script_update: Boolean(pulled.needsUpdate),
      pull_error: pulled.error,
    };
  }

  const { data: localSynced, error: localErr } = await supabase
    .from("agenda_events")
    .select("id, title, event_date, notes, google_event_id")
    .not("google_event_id", "is", null)
    .gte("event_date", yesterdayIso)
    .lte("event_date", maxWindowIso);
  if (localErr) throw localErr;

  const localByGoogleId = new Map<string, {
    id: string;
    title: string;
    event_date: string;
    notes: string | null;
  }>();
  for (const row of localSynced ?? []) {
    if (row.google_event_id) {
      localByGoogleId.set(String(row.google_event_id), row);
    }
  }

  // Contar ocurrencias de cada eventId para desambiguar eventos recurrentes de Google Calendar
  const idOccurrences = new Map<string, number>();
  for (const gEv of pulled.events) {
    const rawId = String(gEv.eventId || "").trim();
    if (rawId) idOccurrences.set(rawId, (idOccurrences.get(rawId) || 0) + 1);
  }

  const seenGoogleIds = new Set<string>();
  let pulledCount = 0;
  let updatedCount = 0;

  for (const gEv of pulled.events) {
    if (!gEv.eventId || !gEv.startIso) continue;
    const rawGid = String(gEv.eventId).trim();
    const startIso = new Date(gEv.startIso).toISOString();
    const gId = (idOccurrences.get(rawGid) || 0) > 1
      ? `${rawGid}__${startIso.slice(0, 10)}`
      : rawGid;
    seenGoogleIds.add(gId);
    const cleanTitle = String(gEv.title || "(Sin título)").trim();
    const cleanNotes = String(gEv.description || "").trim() || null;

    const existing = localByGoogleId.get(gId);
    if (existing) {
      const sameDate = Math.abs(Date.parse(existing.event_date) - Date.parse(startIso)) < 60000;
      if (existing.title !== cleanTitle || !sameDate || (existing.notes || null) !== cleanNotes) {
        await supabase
          .from("agenda_events")
          .update({
            title: cleanTitle,
            event_date: startIso,
            notes: cleanNotes,
            synced_google_cal: true,
            ...(sameDate ? {} : { notified_at: null }),
          })
          .eq("id", existing.id);
        updatedCount += 1;
      }
    } else {
      const { error: insErr } = await supabase.from("agenda_events").insert({
        title: cleanTitle,
        event_date: startIso,
        notes: cleanNotes,
        synced_google_cal: true,
        google_event_id: gId,
      });
      if (!insErr) pulledCount += 1;
    }
  }

  let deletedCount = 0;
  const nowMs = Date.now();
  for (const [gId, localRow] of localByGoogleId.entries()) {
    const evMs = Date.parse(localRow.event_date);
    if (!seenGoogleIds.has(gId) && evMs >= nowMs - 3600 * 1000 && evMs <= maxWindowMs) {
      await supabase.from("agenda_events").delete().eq("id", localRow.id);
      deletedCount += 1;
    }
  }

  return {
    pushed_count: pushedCount,
    pulled_count: pulledCount,
    updated_count: updatedCount,
    deleted_count: deletedCount,
    needs_apps_script_update: false,
  };
}

// ============================================================================
// CONTEXTO DE USUARIO Y ASISTENTE GEMINI
// ============================================================================
async function fetchUserContext(supabase: SupabaseClient, timezone: string): Promise<Record<string, unknown>> {
  const { todayDate } = formatNowInTimezone(timezone);
  const startWindowIso = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const in60DaysIso = new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString();

  const [
    agendaRes,
    notesRes,
    pricesRes,
    cryptoRes,
    runsRes,
    planRes,
    dealsRes,
    memoryRes,
    healthRes,
    cryptoDigestRes,
  ] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("id, title, event_date, notes")
      .gte("event_date", startWindowIso)
      .lte("event_date", in60DaysIso)
      .order("event_date", { ascending: true })
      .limit(40),
    supabase
      .from("inbox_notes")
      .select("id, content, category, priority, project, due_date, recurrence, remind_at, is_shopping")
      .eq("done", false)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("price_radar")
      .select("product_name, category, target_price, min_temp")
      .eq("active", true)
      .limit(10),
    supabase
      .from("crypto_alerts")
      .select("symbol, condition, threshold")
      .eq("active", true)
      .limit(8),
    supabase
      .from("running_activities")
      .select("name, activity_date, distance_km, moving_time_sec, avg_pace_sec_km, avg_hr, avg_watts, avg_cadence, rpe_notes")
      .order("activity_date", { ascending: false })
      .limit(5),
    supabase
      .from("training_plan")
      .select("id, planned_date, session_type, description, target_distance_km, target_pace, status")
      .gte("planned_date", todayDate)
      .order("planned_date", { ascending: true })
      .limit(8),
    supabase
      .from("deal_findings")
      .select("title, price_text, store, temperature")
      .order("found_at", { ascending: false })
      .limit(6),
    supabase
      .from("twin_memory")
      .select("id, topic, content, category, pinned")
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(25),
    supabase
      .from("health_daily_metrics")
      .select("metric_date, steps, sleep_hours, resting_hr, hrv_ms, weight_kg")
      .order("metric_date", { ascending: false })
      .limit(3),
    supabase
      .from("crypto_daily_digests")
      .select("digest_date, market_sentiment, headline, bullets, predictions")
      .order("digest_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const enrichEvent = (ev: Record<string, unknown>) => {
    const p = getLocalPartsInTimezone(new Date(String(ev.event_date)), timezone);
    const out: Record<string, unknown> = {
      id: ev.id,
      title: ev.title,
      local_date: p.ymd,
      local_time: p.hm,
    };
    if (ev.notes) out.notes = String(ev.notes).slice(0, 100);
    return out;
  };

  const allEvents = (agendaRes.data ?? []).map((e) => enrichEvent(e as Record<string, unknown>));
  const todayEvents = allEvents.filter((ev) => ev.local_date === todayDate);
  const upcomingEvents = allEvents.filter((ev) => String(ev.local_date) > todayDate);

  const rawNotes = (notesRes.data ?? []) as Array<Record<string, unknown>>;
  const pendingTasks = rawNotes
    .filter((n) => !n.is_shopping)
    .map((n) => {
      const remParts = n.remind_at ? getLocalPartsInTimezone(new Date(String(n.remind_at)), timezone) : null;
      return {
        id: n.id,
        content: String(n.content || "").slice(0, 120),
        ...(n.due_date ? { due_date: n.due_date } : {}),
        ...(n.remind_at ? { remind_at: n.remind_at } : {}),
        ...(remParts ? { remind_local_date: remParts.ymd, remind_local_time: remParts.hm } : {}),
      };
    });

  const recentRunsFormatted = (runsRes.data ?? []).map((r) => ({
    name: r.name,
    date: String(r.activity_date || "").slice(0, 10),
    km: r.distance_km,
    pace: formatPace(r.avg_pace_sec_km),
    min: r.moving_time_sec ? Math.round(Number(r.moving_time_sec) / 60) : null,
    ...(r.avg_hr ? { hr: r.avg_hr } : {}),
    ...(r.avg_watts ? { watts: r.avg_watts } : {}),
    ...(r.avg_cadence ? { spm: r.avg_cadence } : {}),
    ...(r.rpe_notes ? { rpe: String(r.rpe_notes).slice(0, 100) } : {}),
  }));

  const compactHealth = (healthRes.error ? [] : (healthRes.data ?? [])).map((m) => {
    const o: Record<string, unknown> = { date: m.metric_date };
    if (m.steps != null) o.steps = m.steps;
    if (m.sleep_hours != null) o.sleep = m.sleep_hours;
    if (m.resting_hr != null) o.rhr = m.resting_hr;
    if (m.hrv_ms != null) o.hrv = m.hrv_ms;
    if (m.weight_kg != null) o.kg = m.weight_kg;
    return o;
  });

  const out: Record<string, unknown> = {
    today_date: todayDate,
    running_profile: MIGUEL_RUNNING_PROFILE,
  };
  if (todayEvents.length) out.today_events = todayEvents;
  if (upcomingEvents.length) out.upcoming_60d_events = upcomingEvents;
  if (pendingTasks.length) out.pending_reminders = pendingTasks;
  if (!memoryRes.error && (memoryRes.data ?? []).length) out.twin_memory = memoryRes.data;
  if (compactHealth.length) out.recent_health_metrics = compactHealth;
  if ((pricesRes.data ?? []).length) {
    out.watched_deals = (pricesRes.data ?? []).map((p) => ({
      product_name: p.product_name,
      ...(p.category && p.category !== "todas" ? { category: p.category } : {}),
      ...(p.target_price && Number(p.target_price) < 90000 ? { max_price: p.target_price } : {}),
    }));
  }
  if (!dealsRes.error && (dealsRes.data ?? []).length) {
    out.recent_deal_findings = (dealsRes.data ?? []).map((d) => ({
      title: String(d.title || "").slice(0, 80),
      ...(d.price_text ? { price: d.price_text } : {}),
      ...(d.store ? { store: d.store } : {}),
    }));
  }
  if ((cryptoRes.data ?? []).length) out.active_crypto_alerts = cryptoRes.data;
  if (!cryptoDigestRes.error && cryptoDigestRes.data) {
    out.latest_crypto_x_digest = {
      date: cryptoDigestRes.data.digest_date,
      sentiment: cryptoDigestRes.data.market_sentiment,
      headline: cryptoDigestRes.data.headline,
      bullets: (cryptoDigestRes.data.bullets ?? []).slice(0, 6),
      predictions: (cryptoDigestRes.data.predictions ?? []).slice(0, 6),
    };
  }
  if (recentRunsFormatted.length) out.recent_runs = recentRunsFormatted;
  if ((planRes.data ?? []).length) {
    out.upcoming_training_plan = (planRes.data ?? []).map((pl) => ({
      id: pl.id,
      date: pl.planned_date,
      session: pl.session_type,
      km: pl.target_distance_km,
      pace: pl.target_pace,
      status: pl.status,
      desc: String(pl.description || "").slice(0, 110),
    }));
  }
  return out;
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    transcript: {
      type: "STRING",
      description: "Si el usuario envió audio, transcripción literal en español.",
    },
    reply: {
      type: "STRING",
      description: "Respuesta inteligente, directa y clara en español: breve en comandos simples y bien argumentada cuando requiera análisis.",
    },
    actions: {
      type: "ARRAY",
      description: "Acciones reales a ejecutar en base de datos. Vacía [] si solo pregunta o conversa.",
      items: {
        type: "OBJECT",
        properties: {
          type: {
            type: "STRING",
            enum: [
              "agenda_event",
              "update_agenda_event",
              "delete_agenda_event",
              "price_radar",
              "crypto_alert",
              "inbox_note",
              "complete_note",
              "running_rpe",
              "log_run",
              "save_memory",
              "delete_memory",
              "update_training_plan",
            ],
          },
          event_id: { type: "STRING", description: "UUID del evento si pide editar o borrar una cita existente." },
          note_id: { type: "STRING", description: "UUID de la nota/tarea/compra si pide marcarla como hecha." },
          memory_id: { type: "STRING", description: "UUID del recuerdo en twin_memory si pide borrarlo." },
          habit_id: { type: "STRING", description: "UUID del hábito si pide registrarlo hoy." },
          plan_id: { type: "STRING", description: "UUID de la sesión en upcoming_training_plan si pide moverla o cambiar su estado." },
          status: { type: "STRING", enum: ["planned", "completed", "skipped", "adapted"] },
          title: { type: "STRING" },
          date_local: { type: "STRING", description: "Fecha local exacta YYYY-MM-DD para CUALQUIER día del año (no solo los próximos 10 días)." },
          time_local: { type: "STRING", description: "Hora local exacta 24h HH:MM (ej. 17:30, 09:00). NUNCA uses la hora actual salvo que diga 'ahora'." },
          event_date: { type: "STRING", description: "ISO-8601 con offset local (ej. 2026-12-05T17:30:00+01:00)." },
          duration_min: { type: "NUMBER" },
          notes: { type: "STRING" },
          product_name: { type: "STRING", description: "Producto personalizado para vigilar precios en todas las webs (Amazon, MediaMarkt, PcComponentes, Idealo, etc.)." },
          target_price: { type: "NUMBER", description: "Precio máximo opcional en €." },
          category: { type: "STRING" },
          store: { type: "STRING" },
          symbol: { type: "STRING" },
          condition: { type: "STRING", enum: ["above", "below", "signal"] },
          threshold: { type: "NUMBER" },
          content: { type: "STRING" },
          remind_date_local: { type: "STRING", description: "YYYY-MM-DD para recordatorio." },
          remind_time_local: { type: "STRING", description: "HH:MM 24h para recordatorio." },
          remind_at: { type: "STRING" },
          priority: { type: "STRING", enum: ["alta", "normal", "baja"] },
          due_date: { type: "STRING", description: "YYYY-MM-DD fecha límite de tarea." },
          project: { type: "STRING", description: "personal, trabajo, casa, compras, familia o viajes." },
          recurrence: { type: "STRING", enum: ["daily", "weekly", "monthly"] },
          is_shopping: { type: "BOOLEAN" },
          items: { type: "ARRAY", items: { type: "STRING" }, description: "Lista de artículos para shopping_item." },
          topic: { type: "STRING", description: "Tema corto único para save_memory (ej. 'Talla zapatillas', 'Matrícula coche')." },
          pinned: { type: "BOOLEAN" },
          habit_name: { type: "STRING", description: "Nombre del hábito para create_habit o complete_habit." },
          icon: { type: "STRING" },
          target_per_week: { type: "NUMBER" },
          rpe_notes: { type: "STRING" },
          name: { type: "STRING", description: "Nombre de carrera para log_run." },
          distance_km: { type: "NUMBER", description: "Distancia en km para log_run." },
          duration_min_run: { type: "NUMBER", description: "Duración total en minutos para log_run." },
          avg_hr: { type: "NUMBER", description: "Frecuencia cardíaca media opcional." },
          avg_cadence: { type: "NUMBER", description: "Cadencia media en pasos por minuto (spm/ppm) para log_run o running_rpe." },
        },
        required: ["type"],
      },
    },
    follow_ups: {
      type: "ARRAY",
      description: "0 a 2 sugerencias cortísimas (2-4 palabras cada una) para seguir la conversación, ej. ['Ver mi semana', 'Añadir recordatorio'].",
      items: { type: "STRING" },
    },
  },
  required: ["reply", "actions"],
};

async function askGeminiAssistant(params: {
  text: string;
  audioBase64?: string;
  audioMimeType?: string;
  imageBase64?: string;
  imageMimeType?: string;
  modelMode?: string;
  history: ChatHistoryItem[];
  timezone: string;
  contextData: Record<string, unknown>;
  geminiApiKey: string;
}): Promise<{ result: GeminiResult; modelUsed: string; autoRoute: GeminiAutoRoute }> {
  const { isoLocal, weekday } = formatNowInTimezone(params.timezone);
  const calendarRef = buildNext14DaysReference(params.timezone);
  const currentYear = isoLocal.slice(0, 4);

  const systemPrompt = [
    "Eres el Gemelo Digital de Miguel (Gemini 4). Respondes SIEMPRE en español con criterio analítico real, claridad y cero relleno.",
    `Ahora: ${isoLocal} (${weekday}), ${params.timezone}. Año actual: ${currentYear}.`,
    `Referencia 14 días: ${calendarRef.join(" | ")}`,
    `Contexto JSON de Miguel:\n${JSON.stringify(params.contextData)}`,
    "",
    "ESTILO E INTELIGENCIA:",
    "- CERO paja ('¡Claro!', 'Por supuesto', 'Con gusto', repetir la pregunta).",
    "- Si es un comando o dato rápido (agendar, recordar, borrar, consulta simple), sé ultra directo (1–2 frases).",
    "- Si pide análisis, estrategia, comparación, diagnóstico de running, finanzas o explicación compleja, razona en profundidad usando los datos reales de su contexto (carreras, salud, sueño, HRV, cadencia, agenda, memoria y mercado) y entrega conclusiones prácticas y accionables.",
    "- Usa 'follow_ups' con 0–2 chips de 2–4 palabras solo si aportan valor real.",
    "- Entiende referencias implícitas del historial ('cámbialo a las 7', 'bórralo', '¿y el domingo?').",
    "- Usa 'twin_memory' para datos personales y guárdalos cuando diga 'recuerda que...' o datos clave.",
    "- Si pregunta por crypto, X/Twitter, RealAlphaWhale o RoyalKane_X, usa 'latest_crypto_x_digest' del contexto.",
    "- Si envía una IMAGEN: si es captura de Apple Fitness/Strava/Garmin, extrae distancia, duración, fecha, FC y cadencia (spm/ppm, sin confundir con FC) y emite 'log_run'; si es un ticket/reserva/cartel, emite 'agenda_event' o 'inbox_note'; si es un producto o precio, propón o crea 'price_radar'.",
    "",
    "REGLA CRÍTICA DE FECHAS, HORAS Y ACCIONES DE AGENDA:",
    "- Calcula `date_local` ('YYYY-MM-DD') exactamente para CUALQUIER fecha que pida Miguel (esté o no en la referencia de 14 días). Si el mes ya pasó respecto a hoy, usa el año siguiente.",
    "- En `agenda_event`, `update_agenda_event` o `inbox_note` con aviso, RELLENA SIEMPRE `date_local` ('YYYY-MM-DD') y `time_local` ('HH:MM' 24h), además de `event_date` con offset local. NUNCA uses la hora actual salvo que diga 'ahora'.",
    "- Si pide quedar, cita, reunión, médico o evento con hora -> usa `agenda_event`. Si pide 'recuérdame / avísame / tengo que hacer' -> usa `inbox_note` rellenando `remind_date_local` y `remind_time_local` (o `due_date`).",
    "- Para editar o borrar una cita de `today_events` o `upcoming_60d_events`, usa el UUID exacto en `event_id` (y si solo cambia la hora, omite `date_local` o conserva la fecha original; si solo cambia el día, conserva la hora original).",
    "- Si pide mover de día o marcar como hecho un entreno de `upcoming_training_plan`, emite `update_training_plan` con su `plan_id` exacto.",
    "- NUNCA digas en `reply` que has agendado, movido, editado o borrado algo si no emites la acción real en `actions`.",
    "",
    "Acciones disponibles:",
    "- 'agenda_event' / 'update_agenda_event' / 'delete_agenda_event' (`event_id`).",
    "- 'inbox_note' (`content`, `remind_date_local`, `remind_time_local`, `due_date`).",
    "- 'complete_note' (`note_id`).",
    "- 'update_training_plan' (`plan_id`, `date_local`, `status`).",
    "- 'save_memory' (`topic`, `content`, `category`, `pinned`), 'delete_memory' (`memory_id`).",
    "- 'price_radar', 'crypto_alert', 'running_rpe', 'log_run'.",
    "- Si es solo consulta o charla, devuelve actions: [].",
  ].join("\n");

  const contents: Array<Record<string, unknown>> = [];
  for (const item of params.history.slice(-10)) {
    if (!item?.content) continue;
    contents.push({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: String(item.content).slice(0, 800) }],
    });
  }

  const userParts: Array<Record<string, unknown>> = [];
  if (params.audioBase64 && params.audioMimeType) {
    userParts.push({
      inline_data: {
        mime_type: params.audioMimeType,
        data: params.audioBase64,
      },
    });
  }
  if (params.imageBase64 && params.imageMimeType) {
    userParts.push({
      inline_data: {
        mime_type: params.imageMimeType,
        data: params.imageBase64,
      },
    });
  }
  userParts.push({
    text: params.text || (params.audioBase64
      ? "Transcribe el audio en 'transcript', responde ultra conciso en 'reply' y extrae 'actions' si aplica."
      : "Analiza la imagen, responde ultra conciso en 'reply' y extrae 'actions' si aplica."),
  });
  contents.push({ role: "user", parts: userParts });

  const { models, route } = selectGeminiAutoModels(params.modelMode, {
    text: params.text,
    hasAudio: Boolean(params.audioBase64),
    hasImage: Boolean(params.imageBase64),
  });

  const { data, modelUsed } = await callGeminiStructured<GeminiResult>({
    geminiApiKey: params.geminiApiKey,
    systemPrompt,
    contents,
    schema: GEMINI_RESPONSE_SCHEMA,
    models,
    temperature: 0.25,
    maxOutputTokens: route === "pro" || route === "auto-pro" ? 4096 : 2048,
    timeoutMs: route === "pro" || route === "auto-pro" ? 36000 : 18000,
    thinkingLevel: route === "pro" || route === "auto-pro" ? "high" : route === "fast" ? "minimal" : "medium",
    fastThinking: route === "fast",
  });

  if (!Array.isArray(data.actions)) data.actions = [];
  if (!Array.isArray(data.follow_ups)) data.follow_ups = [];
  return { result: data, modelUsed, autoRoute: route };
}

async function generateDailyBriefing(
  supabase: SupabaseClient,
  timezone: string,
  geminiApiKey: string,
): Promise<Record<string, unknown>> {
  const context = await fetchUserContext(supabase, timezone);
  const { isoLocal, weekday, todayDate } = formatNowInTimezone(timezone);

  const schema = {
    type: "OBJECT",
    properties: {
      headline: { type: "STRING", description: "Titular corto del día (máx 70 caracteres)." },
      bullets: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "3 a 5 puntos accionables y muy concisos para el día de hoy.",
      },
      coach_tip: { type: "STRING", description: "1 frase corta sobre el próximo entreno o recomendación del día." },
    },
    required: ["headline", "bullets", "coach_tip"],
  };

  const prompt = [
    `Hoy es ${weekday} ${todayDate} (${isoLocal}, ${timezone}).`,
    "Genera el briefing matutino de Miguel en español: conciso, accionable y sin paja.",
    "Resume: 1) citas de hoy con su hora local exacta, 2) notas/recordatorios pendientes, 3) entreno de hoy o próximo entreno del plan San Silvestre Sub 45, 4) chollos o alertas activas relevantes.",
    JSON.stringify(context),
  ].join("\n");

  const { data, modelUsed } = await callGeminiStructured<{
    headline: string;
    bullets: string[];
    coach_tip: string;
  }>({
    geminiApiKey,
    systemPrompt: "Eres el Gemelo Digital de Miguel. Máxima concisión, datos reales exactos, cero relleno.",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    schema,
    models: GEMINI_FAST_MODELS,
    temperature: 0.2,
    maxOutputTokens: 450,
    timeoutMs: 12000,
  });

  const markdown = [
    `**${data.headline}**`,
    ...(data.bullets || []).map((b) => `• ${b}`),
    data.coach_tip ? `\n🏃 **Foco:** ${data.coach_tip}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    ok: true,
    today_date: todayDate,
    headline: data.headline,
    bullets: data.bullets,
    coach_tip: data.coach_tip,
    briefing_markdown: markdown,
    model_used: modelUsed,
    counts: {
      today_events: Array.isArray(context.today_events) ? context.today_events.length : 0,
      pending_notes: Array.isArray(context.pending_reminders) ? context.pending_reminders.length : 0,
      watched_deals: Array.isArray(context.watched_deals) ? context.watched_deals.length : 0,
    },
  };
}

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeXmlEntities(raw: string): string {
  return (raw || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#0?39;|&#x0?27;/gi, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function extractTag(xmlBlock: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = xmlBlock.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : "";
}

// ============================================================================
// RADAR MULTI-WEB DE PRODUCTOS (CHOLLÓMETRO + IDEALO + KELKOO)
// ============================================================================
const DEAL_SYNONYMS: Record<string, string[]> = {
  television: ["tv", "televisor", "oled", "qled", "qned", "miniled", "led", "uhd", "4k"],
  tv: ["television", "televisor", "oled", "qled", "qned", "miniled", "led"],
  tele: ["television", "tv", "televisor", "oled", "qled", "qned"],
  zapatillas: ["running", "nike", "asics", "adidas", "hoka", "brooks", "saucony", "pegasus", "novablast", "nimbus"],
  running: ["zapatillas", "garmin", "coros", "polar", "correr"],
  movil: ["smartphone", "iphone", "samsung", "galaxy", "xiaomi", "pixel", "realme", "poco"],
  telefono: ["movil", "smartphone", "iphone", "samsung", "xiaomi"],
  portatil: ["laptop", "macbook", "notebook", "lenovo", "hp", "asus", "acer", "msi"],
  auriculares: ["cascos", "airpods", "earbuds", "sony", "bose", "jbl"],
  reloj: ["garmin", "smartwatch", "apple", "amazfit", "polar", "coros", "forerunner"],
  garmin: ["forerunner", "fenix", "epix", "instinct", "reloj"],
  consola: ["ps5", "playstation", "switch", "nintendo", "xbox", "steam"],
  freidora: ["airfryer", "cosori", "cecotec", "ninja"],
  robot: ["aspirador", "roborock", "dreame", "roomba", "ecovacs"],
};

function stripAccentsLower(str: string): string {
  return (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function tokenizeClean(str: string): string[] {
  return stripAccentsLower(str).match(/[a-z0-9]+/g)?.filter((t) => t.length >= 2) ?? [];
}

function parsePriceToNumber(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = String(raw).replace(/\xa0/g, " ").match(/(\d[\d.,]*)/);
  if (!m) return null;
  let token = m[1];
  if (token.includes(",") && token.includes(".")) {
    token = token.lastIndexOf(",") > token.lastIndexOf(".")
      ? token.replace(/\./g, "").replace(",", ".")
      : token.replace(/,/g, "");
  } else if (token.includes(",")) {
    token = token.replace(",", ".");
  }
  const num = Number(token);
  return Number.isFinite(num) && num > 0 && num < 500000 ? Math.round(num * 100) / 100 : null;
}

function formatEuroPrice(price: number | null): string | null {
  if (price === null || !Number.isFinite(price)) return null;
  return Number.isInteger(price) ? `${price} €` : `${price.toFixed(2)} €`;
}

function stableDealGuid(sourceSite: string, url: string, title: string, price: number | null): string {
  const base = `${sourceSite}|${url.split("?")[0]}|${stripAccentsLower(title).slice(0, 60)}|${price ?? ""}`;
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) {
    h ^= base.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `web_${sourceSite.toLowerCase().replace(/[^a-z0-9]/g, "")}_${(h >>> 0).toString(16).padStart(8, "0")}`;
}

async function fetchJinaMarkdown(targetUrl: string, timeoutMs = 8000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "es-ES,es;q=0.9",
        "X-No-Cache": "true",
      },
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

function parseIdealoSearchMarkdown(md: string): ChollometroDeal[] {
  if (!md) return [];
  const out: ChollometroDeal[] = [];
  const re = /!\[Image \d+:\s*([^\]]+)\]\((https:\/\/cdn\.idealo\.com\/folder\/Product\/\d+\/\d+\/(\d+)\/[^)]+\/([^/)]+)\.jpg)\)((?:(?!\!\[Image)[\s\S]){0,350}?desde\s+([\d.,]+)\s*€)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    const title = m[1].trim();
    const imageUrl = m[2].trim();
    const prodId = m[3];
    const slug = m[4];
    const snippet = m[5];
    const price = parsePriceToNumber(m[6]);
    if (!title || price === null) continue;
    const offersM = snippet.match(/(\d+)\s+ofertas/i);
    const offersTxt = offersM ? `Idealo (${offersM[1]} tiendas)` : "Idealo España";
    const link = `https://www.idealo.es/precios/${prodId}/${slug}.html`;
    out.push({
      guid: stableDealGuid("idealo", link, title, price),
      title,
      link,
      price,
      price_text: formatEuroPrice(price),
      store: offersTxt,
      source_site: offersTxt,
      is_editorial: true,
      category: "producto",
      temperature: 0,
      image_url: imageUrl,
      published_at: new Date().toISOString(),
    });
  }
  return out;
}

function parseKelkooSearchMarkdown(md: string): ChollometroDeal[] {
  if (!md) return [];
  const out: ChollometroDeal[] = [];
  const re = /\[!\[Image \d+:\s*([^\]]+)\]\(([^)]+)\)\s+([\s\S]{0,420}?)\]\((https?:\/\/[^)]+)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    const title = m[1].trim();
    const imageUrl = m[2].trim();
    const body = m[3];
    const link = m[4].trim();
    const storeM = body.match(/Vendido por \*\*([^*]+)\*\*/i);
    const priceM = body.match(/(\d[\d.,]*)\s*€/);
    if (!title || !storeM || !priceM) continue;
    const store = storeM[1].trim();
    const price = parsePriceToNumber(priceM[1]);
    if (price === null) continue;
    out.push({
      guid: stableDealGuid(store, link, title, price),
      title,
      link,
      price,
      price_text: formatEuroPrice(price),
      store,
      source_site: store,
      is_editorial: true,
      category: "producto",
      temperature: 0,
      image_url: imageUrl,
      published_at: new Date().toISOString(),
    });
  }
  return out;
}

function buildChollometroQueries(query: string): string[] {
  const clean = query.replace(/["'´`]+/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const variants: string[] = [clean];
  const low = stripAccentsLower(clean);
  if (/\b(television|televisor|tele)\b/.test(low)) {
    const tvVar = clean.replace(/\b(televisi[oó]n|televisor|tele)\b/gi, "TV").replace(/\s+/g, " ").trim();
    if (tvVar && tvVar.toLowerCase() !== clean.toLowerCase()) variants.push(tvVar);
  }
  if (/\bpulgadas\b/.test(low)) {
    const last = variants[variants.length - 1];
    const noInches = last.replace(/\bpulgadas\b/gi, "").replace(/\s+/g, " ").trim();
    if (noInches && !variants.some((v) => v.toLowerCase() === noInches.toLowerCase())) {
      variants.push(noInches);
    }
  }
  return variants.slice(0, 2);
}

function adjustMultiSizeOfferPrice(title: string, basePrice: number, query: string): number | null {
  const numTokens = tokenizeClean(query).filter((t) => /^\d+$/.test(t));
  if (numTokens.length === 0) return basePrice;
  for (const num of numTokens) {
    const sizeMatch = title.match(new RegExp(`\\b${num}["”'*]?\\s*(?:a|por|:)\\s*(\\d[\\d.,]*)\\s*€`, "i"));
    if (sizeMatch) {
      const exact = parsePriceToNumber(sizeMatch[1]);
      if (exact !== null) return exact;
    }
  }
  return basePrice;
}

function mapChollometroCategory(rawCat: string): string {
  const c = stripAccentsLower(rawCat);
  if (/(electron|tecnolog|inform|telefon|tv|audio|fotograf|consola|videojueg|pc|gaming)/.test(c)) {
    return /(consola|videojueg|gaming|pc gaming)/.test(c) ? "gaming" : "tech";
  }
  if (/(hogar|vivienda|cocina|jardin|bricolaje|electrodom)/.test(c)) return "hogar";
  if (/(deporte|fitness|salud|running|aire libre|ciclismo)/.test(c)) return "deporte";
  return "otros";
}

function cleanChollometroLink(rawLink: string): string {
  try {
    const u = new URL(rawLink);
    u.searchParams.delete("utm_source");
    u.searchParams.delete("utm_medium");
    u.searchParams.delete("utm_campaign");
    u.searchParams.delete("utm_content");
    return u.toString();
  } catch {
    return rawLink.split("?")[0];
  }
}

async function fetchChollometroRssFeed(feedType: "hot" | "new"): Promise<ChollometroDeal[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`https://www.chollometro.com/rss/${feedType}?t=${Date.now()}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "es-ES,es;q=0.9",
        "Cache-Control": "no-cache",
      },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>([\s\S]*?)<\/item>/gi) ?? [];
    const out: ChollometroDeal[] = [];

    for (const itemXml of items) {
      const rawTitle = extractTag(itemXml, "title");
      const rawLink = extractTag(itemXml, "link");
      if (!rawTitle || !rawLink) continue;

      let temp = 0;
      let title = rawTitle;
      const tempMatch = /^(\d+)°\s*-\s*(.+)$/.exec(rawTitle);
      if (tempMatch) {
        temp = Number(tempMatch[1]) || 0;
        title = tempMatch[2].trim();
      }

      const merchM = /<pepper:merchant[^>]*name="([^"]*)"[^>]*price="([^"]*)"/i.exec(itemXml)
        || /<pepper:merchant[^>]*price="([^"]*)"[^>]*name="([^"]*)"/i.exec(itemXml);
      let store = "Chollómetro";
      let price: number | null = null;
      if (merchM) {
        if (itemXml.indexOf('name="') < itemXml.indexOf('price="')) {
          store = decodeXmlEntities(merchM[1]).trim() || "Chollómetro";
          price = parsePriceToNumber(merchM[2]);
        } else {
          price = parsePriceToNumber(merchM[1]);
          store = decodeXmlEntities(merchM[2]).trim() || "Chollómetro";
        }
      }
      if (price === null) {
        const titlePrice = title.match(/(\d[\d.,]*)\s*€/);
        if (titlePrice) price = parsePriceToNumber(titlePrice[1]);
      }
      if (price === null || price <= 0) continue;

      const mediaM = /<media:(?:content|thumbnail)[^>]*url="([^"]+)"/i.exec(itemXml);
      const imageUrl = mediaM ? decodeXmlEntities(mediaM[1]).trim() : null;
      const pubRaw = extractTag(itemXml, "pubDate");
      const pubMs = pubRaw ? Date.parse(pubRaw) : NaN;
      const publishedAt = Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : new Date().toISOString();
      const rawCat = extractTag(itemXml, "category");
      const link = cleanChollometroLink(rawLink);
      const idMatch = /-(\d+)(?:$|\?)/.exec(link);
      const tid = idMatch ? idMatch[1] : stableDealGuid("chollorss", link, title, price);

      out.push({
        guid: idMatch ? `chollo_${tid}` : tid,
        title,
        link,
        price,
        price_text: formatEuroPrice(price),
        next_best_price: null,
        voucher_code: null,
        store,
        source_site: "Chollómetro",
        is_editorial: false,
        category: mapChollometroCategory(rawCat),
        temperature: temp,
        image_url: imageUrl,
        published_at: publishedAt,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchChollometroOffers(query: string): Promise<ChollometroDeal[]> {
  const variants = buildChollometroQueries(query);
  if (variants.length === 0) return [];
  const out: ChollometroDeal[] = [];
  const seenIds = new Set<string>();
  const maxAgeMs = 35 * 24 * 3600 * 1000;
  const nowMs = Date.now();

  await Promise.all(
    variants.map(async (variant) => {
      const targetUrl = `https://www.chollometro.com/search?q=${encodeURIComponent(variant)}&sortBy=new&hide_expired=true`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const res = await fetch(targetUrl, {
          signal: ctrl.signal,
          headers: {
            "User-Agent": BROWSER_UA,
            "Accept-Language": "es-ES,es;q=0.9",
            "Cache-Control": "no-cache",
          },
        });
        if (!res.ok) return;
        const htmlText = await res.text();
        const matches = htmlText.matchAll(/data-vue3='([^']+)'/g);
        for (const m of matches) {
          try {
            const obj = JSON.parse(decodeXmlEntities(m[1])) as {
              name?: string;
              props?: { thread?: Record<string, unknown> };
            };
            if (obj?.name !== "ThreadMainListItemNormalizer") continue;
            const t = obj?.props?.thread;
            if (!t || t.isExpired || t.isGone) continue;
            const tid = String(t.threadId || "");
            if (!tid || seenIds.has(tid)) continue;

            const pubSec = Number(t.publishedAt);
            const pubMs = Number.isFinite(pubSec) && pubSec > 0 ? pubSec * 1000 : nowMs;
            if (nowMs - pubMs > maxAgeMs) continue;

            const rawPrice = Number(t.price);
            if (!Number.isFinite(rawPrice) || rawPrice <= 0) continue;
            const title = String(t.title || "").trim();
            if (!title) continue;
            const adjustedPrice = adjustMultiSizeOfferPrice(title, Math.round(rawPrice * 100) / 100, query);
            if (adjustedPrice === null) continue;
            seenIds.add(tid);

            const slug = String(t.titleSlug || "").trim();
            const link = slug
              ? `https://www.chollometro.com/ofertas/${slug}-${tid}`
              : `https://www.chollometro.com/ofertas/${tid}`;
            const merchantObj = (t.merchant && typeof t.merchant === "object") ? (t.merchant as Record<string, unknown>) : null;
            const store = String(merchantObj?.merchantName || "Chollómetro").trim();
            const imgObj = (t.mainImage && typeof t.mainImage === "object") ? (t.mainImage as Record<string, unknown>) : null;
            const imageUrl = imgObj?.path && imgObj?.name && imgObj?.ext
              ? `https://static.chollometro.com/${imgObj.path}/${imgObj.name}/re/300x300/qt/60/${imgObj.name}.${imgObj.ext}`
              : null;
            const nextBestRaw = Number(t.nextBestPrice);
            const nextBest = Number.isFinite(nextBestRaw) && nextBestRaw > adjustedPrice ? Math.round(nextBestRaw * 100) / 100 : null;
            const temp = Math.round(Number(t.temperature || 0)) || 0;
            const publishedAt = new Date(pubMs).toISOString();

            out.push({
              guid: `chollo_${tid}`,
              title,
              link,
              price: adjustedPrice,
              price_text: formatEuroPrice(adjustedPrice),
              next_best_price: nextBest,
              voucher_code: typeof t.voucherCode === "string" && t.voucherCode.trim() ? t.voucherCode.trim() : null,
              store,
              source_site: "Chollómetro",
              is_editorial: false,
              category: "producto",
              temperature: temp,
              image_url: imageUrl,
              published_at: publishedAt,
            });
          } catch {
            // Skip malformed vue3 payload
          }
        }
      } catch {
        // Ignore network error for one variant
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  // Fallback vía Jina (sin caché) si el fetch directo fue bloqueado
  if (out.length === 0 && variants[0]) {
    const md = await fetchJinaMarkdown(
      `https://www.chollometro.com/search?q=${encodeURIComponent(variants[0])}&sortBy=new&hide_expired=true`,
      8500,
    );
    if (md) {
      const linkRe = /\[([^\]]{12,180})\]\((https:\/\/www\.chollometro\.com\/ofertas\/[^)]+-(\d+))\)/gi;
      let lm: RegExpExecArray | null;
      while ((lm = linkRe.exec(md)) !== null) {
        const title = lm[1].replace(/\s+/g, " ").trim();
        const link = cleanChollometroLink(lm[2]);
        const tid = lm[3];
        if (!tid || seenIds.has(tid)) continue;
        const after = md.slice(lm.index, lm.index + 280);
        const priceM = after.match(/(\d[\d.,]*)\s*€/);
        const price = priceM ? parsePriceToNumber(priceM[1]) : null;
        if (!price || price <= 0) continue;
        seenIds.add(tid);
        out.push({
          guid: `chollo_${tid}`,
          title,
          link,
          price,
          price_text: formatEuroPrice(price),
          next_best_price: null,
          voucher_code: null,
          store: "Chollómetro",
          source_site: "Chollómetro",
          is_editorial: false,
          category: "producto",
          temperature: 0,
          image_url: null,
          published_at: new Date().toISOString(),
        });
      }
    }
  }

  return out;
}

function filterAndRankProductOffers(rawOffers: ChollometroDeal[], query: string): ChollometroDeal[] {
  const qNorm = stripAccentsLower(query);
  const qTokens = tokenizeClean(query).filter((t) => !QUERY_STOPWORDS.has(t));
  const numericTokens = qTokens.filter((t) => /^\d+$/.test(t));
  const wordTokens = qTokens.filter((t) => !/^\d+$/.test(t));
  const queryWantsAccessory = DEAL_ACCESSORY_KEYWORDS.some((kw) => qNorm.includes(kw));
  const nowMs = Date.now();
  const maxAgeMs = 35 * 24 * 3600 * 1000;

  const scoredByKey = new Map<string, { deal: ChollometroDeal; score: number }>();

  for (const deal of rawOffers) {
    if (!deal.price || deal.price <= 0) continue;
    if (deal.published_at) {
      const pMs = Date.parse(deal.published_at);
      if (Number.isFinite(pMs) && nowMs - pMs > maxAgeMs) continue;
    }

    const tNorm = stripAccentsLower(deal.title);

    if (!queryWantsAccessory && DEAL_ACCESSORY_KEYWORDS.some((kw) => tNorm.includes(kw))) {
      continue;
    }
    if (/\breacondicionado\b|\bseminuevo\b|\busado\b/i.test(tNorm) && !/\breacondicionado\b|\bseminuevo\b/i.test(qNorm)) {
      continue;
    }

    const titleTokens = new Set(tokenizeClean(deal.title));
    if (numericTokens.length > 0 && !numericTokens.every((num) => tNorm.includes(num))) {
      continue;
    }

    let wordHits = 0;
    let synHits = 0;
    for (const wt of wordTokens) {
      if (titleTokens.has(wt) || (wt.length >= 4 && tNorm.includes(wt))) {
        wordHits += 1;
      } else {
        const syns = DEAL_SYNONYMS[wt] ?? [];
        if (syns.some((s) => titleTokens.has(s) || tNorm.includes(s))) {
          synHits += 1;
        }
      }
    }

    const totalWordMatches = wordHits + synHits;
    const minWordMatches = wordTokens.length <= 1 ? wordTokens.length : Math.max(1, Math.ceil(wordTokens.length * 0.6));
    if (wordTokens.length > 0 && ((wordHits === 0 && synHits === 0) || totalWordMatches < minWordMatches)) {
      continue;
    }

    let score = wordHits * 30 + synHits * 15 + numericTokens.length * 25;
    if (tNorm.includes(qNorm)) score += 40;
    if (deal.source_site === "Chollómetro") score += 30;
    if ((deal.temperature || 0) >= 100) score += 15;
    if (deal.next_best_price && deal.next_best_price > deal.price) {
      const pct = Math.round(((deal.next_best_price - deal.price) / deal.next_best_price) * 100);
      score += Math.min(25, 10 + Math.floor(pct / 2));
    }

    // Bonus fuerte por frescura real (evita que dominen resultados estáticos o viejos)
    if (deal.published_at && deal.source_site === "Chollómetro") {
      const ageHrs = Math.max(0, (nowMs - Date.parse(deal.published_at)) / 3600000);
      if (ageHrs <= 24) score += 45;
      else if (ageHrs <= 72) score += 30;
      else if (ageHrs <= 168) score += 15;
      else if (ageHrs > 504) score -= 20;
    }

    const titleKey = tokenizeClean(deal.title).slice(0, 5).join("_");
    const storeKey = stripAccentsLower(deal.store || "").split(".")[0];
    const dedupKey = `${titleKey}|${storeKey}|${Math.round(deal.price)}`;
    const prev = scoredByKey.get(dedupKey);
    if (!prev || (deal.source_site === "Chollómetro" && prev.deal.source_site !== "Chollómetro") || score > prev.score) {
      scoredByKey.set(dedupKey, { deal, score });
    }
  }

  const scored = Array.from(scoredByKey.values());
  if (scored.length >= 3) {
    const pricesSorted = scored.map((s) => s.deal.price!).sort((a, b) => a - b);
    const median = pricesSorted[Math.floor(pricesSorted.length / 2)];
    if (median >= 150) {
      const floor = median * 0.22;
      for (let i = scored.length - 1; i >= 0; i--) {
        if ((scored[i].deal.price ?? 0) < floor) scored.splice(i, 1);
      }
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const tA = a.deal.published_at ? Date.parse(a.deal.published_at) : 0;
    const tB = b.deal.published_at ? Date.parse(b.deal.published_at) : 0;
    if (tB !== tA) return tB - tA;
    return (a.deal.price ?? 999999) - (b.deal.price ?? 999999);
  });
  return scored.slice(0, 12).map((s) => s.deal);
}

async function fetchOffersAcrossWebs(query: string): Promise<{
  offers: ChollometroDeal[];
  sourcesScanned: string[];
}> {
  const cleanQ = query.replace(/["'´`]+/g, " ").replace(/\s+/g, " ").trim();
  const qEnc = encodeURIComponent(cleanQ);
  const qPlus = encodeURIComponent(cleanQ).replace(/%20/g, "+");
  const [cholloOffers, rssNew, rssHot, idealoMd, kelkooMd] = await Promise.all([
    fetchChollometroOffers(query),
    fetchChollometroRssFeed("new"),
    fetchChollometroRssFeed("hot"),
    fetchJinaMarkdown(`https://www.idealo.es/resultados.html?q=${qEnc}`, 8000),
    fetchJinaMarkdown(`https://www.kelkoo.es/ss-${qPlus}.html`, 8000),
  ]);

  const seenGuids = new Set(cholloOffers.map((d) => d.guid));
  const extraRss = [...rssNew, ...rssHot].filter((d) => {
    if (seenGuids.has(d.guid)) return false;
    seenGuids.add(d.guid);
    return true;
  });

  const raw: ChollometroDeal[] = [
    ...cholloOffers,
    ...extraRss,
    ...parseIdealoSearchMarkdown(idealoMd),
    ...parseKelkooSearchMarkdown(kelkooMd),
  ];

  const sourcesScanned: string[] = [];
  if (cholloOffers.length > 0 || extraRss.length > 0) sourcesScanned.push("Chollómetro (en vivo)");
  if (idealoMd) sourcesScanned.push("Idealo.es");
  if (kelkooMd) sourcesScanned.push("Kelkoo");

  const filtered = filterAndRankProductOffers(raw, query);
  return { offers: filtered, sourcesScanned };
}

async function fetchTrendingDealsFeed(): Promise<{
  deals: Array<Record<string, unknown>>;
  fetched_at: string;
}> {
  const [hot, newest] = await Promise.all([
    fetchChollometroRssFeed("hot"),
    fetchChollometroRssFeed("new"),
  ]);
  const byGuid = new Map<string, ChollometroDeal>();
  for (const d of [...hot, ...newest]) {
    const prev = byGuid.get(d.guid);
    if (!prev || d.temperature > prev.temperature) {
      byGuid.set(d.guid, d);
    }
  }
  const deals = Array.from(byGuid.values())
    .sort((a, b) => {
      const tB = b.published_at ? Date.parse(b.published_at) : 0;
      const tA = a.published_at ? Date.parse(a.published_at) : 0;
      const hB = Math.floor(tB / 3600000);
      const hA = Math.floor(tA / 3600000);
      if (Math.abs(hB - hA) >= 2) return tB - tA;
      return (b.temperature || 0) - (a.temperature || 0);
    })
    .slice(0, 40)
    .map((d) => ({
      guid: d.guid,
      title: d.title,
      url: d.link,
      price: d.price,
      price_text: d.price_text,
      store: d.store,
      category: d.category || "otros",
      temperature: d.temperature,
      image_url: d.image_url,
      published_at: d.published_at,
    }));

  return { deals, fetched_at: new Date().toISOString() };
}

function parseWatchMetadata(row: Record<string, unknown>): {
  id: string;
  query: string;
  max_price: number | null;
} {
  const rawTarget = Number(row.target_price);
  const maxPrice = Number.isFinite(rawTarget) && rawTarget > 0 && rawTarget < 90000 ? rawTarget : null;
  return {
    id: String(row.id || ""),
    query: String(row.product_name || "").trim(),
    max_price: maxPrice,
  };
}

async function searchProductAcrossWebs(params: {
  supabase: SupabaseClient;
  geminiApiKey: string;
  query?: string;
  radar_id?: string;
  max_price?: number | null;
}): Promise<Record<string, unknown>> {
  let watches: Array<{ id: string; query: string; max_price: number | null }> = [];

  if (params.query && params.query.trim()) {
    watches = [{
      id: params.radar_id?.trim() || "instant",
      query: params.query.trim(),
      max_price: params.max_price && params.max_price > 0 ? Number(params.max_price) : null,
    }];
  } else {
    const { data: rows, error } = await params.supabase
      .from("price_radar")
      .select("*")
      .eq("active", true)
      .order("product_name", { ascending: true })
      .limit(8);
    if (error) throw error;
    watches = (rows ?? []).map((r) => parseWatchMetadata(r as Record<string, unknown>)).filter((w) => w.query);
  }

  if (watches.length === 0) {
    return {
      ok: true,
      scanned_total: 0,
      sources_scanned: [],
      deals: [],
      tips: ["Añade el producto que quieras vigilar (por ejemplo «Televisión 65 pulgadas LG») para buscarlo en todas las webs."],
    };
  }

  const allSources = new Set<string>();
  const allMatchedDeals: Array<Record<string, unknown>> = [];
  let marketSummary = "";
  let suggestedMaxPrice: number | null = null;
  let modelUsed = "";
  let aiDegraded = false;
  const nowIso = new Date().toISOString();

  const scanWatch = async (watch: { id: string; query: string; max_price: number | null }) => {
    const { offers, sourcesScanned } = await fetchOffersAcrossWebs(watch.query);
    for (const s of sourcesScanned) allSources.add(s);

    const topOffers = offers.slice(0, watches.length === 1 ? 10 : 6);
    const aiByIdx = new Map<number, { deal_rating?: string; ai_verdict?: string }>();
    const isPersistedWatch = watch.id !== "instant";

    const prevGuids = new Set<string>();
    if (isPersistedWatch) {
      try {
        const { data: prevRows } = await params.supabase
          .from("deal_findings")
          .select("external_guid")
          .eq("radar_id", watch.id);
        for (const r of prevRows ?? []) {
          if (r.external_guid) prevGuids.add(String(r.external_guid));
        }
      } catch {
        // Ignore
      }
    }

    if (watches.length === 1 && topOffers.length > 0) {
      const compactForAi = topOffers.map((d, idx) => ({
        idx,
        title: d.title.slice(0, 100),
        price: d.price_text,
        next_best_price: d.next_best_price ? formatEuroPrice(d.next_best_price) : null,
        store: d.store,
        source_site: d.source_site,
        temperature: d.temperature || null,
        published_at: d.published_at,
      }));
      const aiSchema = {
        type: "OBJECT",
        properties: {
          market_summary: {
            type: "STRING",
            description: "1-2 frases cortas en español destacando los mejores chollos recientes frente al precio habitual y si conviene comprar ya.",
          },
          suggested_max_price: { type: "NUMBER" },
          verdicts: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                idx: { type: "NUMBER" },
                deal_rating: { type: "STRING", enum: ["chollazo", "buen_precio", "correcto"] },
                ai_verdict: { type: "STRING" },
              },
              required: ["idx", "deal_rating", "ai_verdict"],
            },
          },
        },
        required: ["market_summary", "verdicts"],
      };

      try {
        const { data: aiRes, modelUsed: used } = await callGeminiStructured<{
          market_summary?: string;
          suggested_max_price?: number;
          verdicts?: Array<{ idx: number; deal_rating?: string; ai_verdict?: string }>;
        }>({
          geminiApiKey: params.geminiApiKey,
          systemPrompt: "Analista de precios en Chollómetro y tiendas de España. Responde conciso en JSON válido.",
          contents: [{
            role: "user",
            parts: [{ text: `Producto buscado: "${watch.query}"${watch.max_price ? ` (tope ${watch.max_price} €)` : ""}. Ofertas encontradas:\n${JSON.stringify(compactForAi)}` }],
          }],
          schema: aiSchema,
          models: GEMINI_FAST_MODELS,
          temperature: 0.15,
          maxOutputTokens: 1600,
          timeoutMs: 8500,
        });
        marketSummary = aiRes.market_summary || "";
        suggestedMaxPrice = aiRes.suggested_max_price ?? null;
        modelUsed = used;
        for (const v of aiRes.verdicts ?? []) aiByIdx.set(Number(v.idx), v);
      } catch {
        aiDegraded = true;
      }
    }

    if (isPersistedWatch) {
      try {
        await params.supabase.from("deal_findings").delete().eq("radar_id", watch.id);
      } catch {
        // Ignore
      }
    }

    let bestPrice: number | null = null;
    const recordsToSave: Array<Record<string, unknown>> = [];

    for (let i = 0; i < topOffers.length; i += 1) {
      const offer = topOffers[i];
      if (offer.price !== null && (bestPrice === null || offer.price < bestPrice)) {
        bestPrice = offer.price;
      }
      const aiInfo = aiByIdx.get(i);
      const meetsTarget = Boolean(watch.max_price && offer.price !== null && offer.price <= watch.max_price);
      const isChollo = offer.source_site === "Chollómetro";
      const realTemp = isChollo ? Math.max(0, offer.temperature || 0) : 0;
      const isHot = Boolean(aiInfo?.deal_rating === "chollazo" || meetsTarget || realTemp >= 150);
      const extGuid = `${watch.id}:${offer.guid}`;
      const isNew = prevGuids.size > 0 && !prevGuids.has(extGuid);

      let richVerdict = "";
      if (isChollo) {
        const parts: string[] = [];
        if (isNew) parts.push("✨ Nuevo");
        if (meetsTarget) parts.push(`🎯 Bajo tu tope (${watch.max_price} €)`);
        if (realTemp > 0) parts.push(`🔥 ${realTemp}°`);
        if (offer.next_best_price && offer.price && offer.next_best_price > offer.price) {
          const pct = Math.round(((offer.next_best_price - offer.price) / offer.next_best_price) * 100);
          parts.push(`Antes ${formatEuroPrice(offer.next_best_price)} (-${pct}%)`);
        }
        if (offer.store) parts.push(offer.store);
        if (offer.voucher_code) parts.push(`Cupón: ${offer.voucher_code}`);
        richVerdict = parts.join(" · ");
      } else {
        const baseV = aiInfo?.ai_verdict || (
          meetsTarget
            ? `🎯 Bajo tu tope (${watch.max_price} €) en ${offer.store}`
            : `Disponible en ${offer.store}`
        );
        richVerdict = isNew ? `✨ Nuevo · ${baseV}` : baseV;
      }

      const dbRecord = {
        radar_id: isPersistedWatch ? watch.id : null,
        external_guid: extGuid,
        title: offer.title,
        price: offer.price,
        price_text: offer.price_text,
        store: offer.store,
        category: "producto",
        temperature: realTemp,
        url: offer.link,
        image_url: offer.image_url,
        ai_verdict: richVerdict,
        is_hot: isHot,
        published_at: offer.published_at,
        found_at: nowIso,
      };
      recordsToSave.push(dbRecord);
      allMatchedDeals.push({
        ...dbRecord,
        is_new: isNew,
        source_site: offer.source_site,
        deal_rating: aiInfo?.deal_rating || (isHot ? "chollazo" : "buen_precio"),
      });
    }

    if (isPersistedWatch) {
      if (recordsToSave.length > 0) {
        try {
          await params.supabase.from("deal_findings").upsert(recordsToSave, { onConflict: "external_guid" });
        } catch {
          // Ignore
        }
      }
      await params.supabase
        .from("price_radar")
        .update({
          last_checked_at: nowIso,
          ...(bestPrice !== null ? { last_price: bestPrice } : {}),
        })
        .eq("id", watch.id);
    }
  };

  for (let i = 0; i < watches.length; i += 4) {
    await Promise.all(watches.slice(i, i + 4).map(scanWatch));
  }

  return {
    ok: true,
    scanned_total: allMatchedDeals.length,
    sources_scanned: Array.from(allSources),
    market_summary: marketSummary,
    suggested_max_price: suggestedMaxPrice,
    deals: allMatchedDeals,
    tips: [],
    ai_degraded: aiDegraded,
    cache_only: false,
    model_used: modelUsed,
  };
}

// ============================================================================
// CRYPTO LIVE QUOTES (BINANCE + COINGECKO FALLBACK)
// ============================================================================
async function fetchLiveCryptoPrices(symbols: string[]): Promise<Record<string, {
  price: number;
  change_24h: number;
  source: string;
}>> {
  const unique = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean)),
  ).slice(0, 15);

  const out: Record<string, { price: number; change_24h: number; source: string }> = {};
  await Promise.all(
    unique.map(async (sym) => {
      try {
        const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}USDT`);
        if (res.ok) {
          const d = await res.json();
          const price = Number(d.lastPrice);
          const change = Number(d.priceChangePercent);
          if (Number.isFinite(price) && price > 0) {
            out[sym] = { price, change_24h: Number.isFinite(change) ? change : 0, source: "Binance" };
            return;
          }
        }
      } catch {
        // Fallback below
      }
      const cgId = COINGECKO_IDS[sym];
      if (cgId) {
        try {
          const res = await fetch(
            `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(cgId)}&vs_currencies=usd&include_24hr_change=true`,
          );
          if (res.ok) {
            const d = await res.json();
            const entry = d?.[cgId];
            if (entry?.usd) {
              out[sym] = {
                price: Number(entry.usd),
                change_24h: Number(entry.usd_24h_change || 0),
                source: "CoinGecko",
              };
              return;
            }
          }
        } catch {
          // Fallback to Coinbase below
        }
      }
      try {
        const cbRes = await fetch(`https://api.coinbase.com/v2/prices/${encodeURIComponent(sym)}-USD/spot`);
        if (cbRes.ok) {
          const cbJson = await cbRes.json();
          const amount = Number(cbJson?.data?.amount);
          if (Number.isFinite(amount) && amount > 0) {
            out[sym] = { price: amount, change_24h: 0, source: "Coinbase" };
          }
        }
      } catch {
        // Ignore
      }
    }),
  );
  return out;
}

// ============================================================================
// CRUD AGENDA & RADAR
// ============================================================================
async function createAgendaEventWithCalendar(
  supabase: SupabaseClient,
  input: { title: string; event_date: string; notes?: string | null; duration_min?: number },
): Promise<{ record: Record<string, unknown>; google_synced: boolean; google_error?: string }> {
  const startDate = !Number.isNaN(Date.parse(input.event_date))
    ? new Date(input.event_date)
    : new Date(Date.now() + 24 * 3600 * 1000);
  const durationMin = Number.isFinite(Number(input.duration_min)) && Number(input.duration_min) > 0
    ? Number(input.duration_min)
    : 60;
  const endDate = new Date(startDate.getTime() + durationMin * 60 * 1000);

  const calResult = await callGoogleCalendarWebhook({
    action: "create",
    title: input.title,
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
    description: input.notes || "",
  });

  const { data, error } = await supabase
    .from("agenda_events")
    .insert({
      title: input.title,
      event_date: startDate.toISOString(),
      notes: input.notes || null,
      synced_google_cal: calResult.ok,
      google_event_id: calResult.eventId || null,
    })
    .select("id, title, event_date, notes, synced_google_cal, google_event_id")
    .single();

  if (error) throw error;
  return {
    record: data,
    google_synced: calResult.ok,
    google_error: calResult.error,
  };
}

async function updateAgendaEventWithCalendar(
  supabase: SupabaseClient,
  input: {
    event_id: string;
    title?: string;
    event_date?: string;
    notes?: string | null;
    duration_min?: number;
  },
): Promise<{ record: Record<string, unknown>; google_synced: boolean; google_error?: string }> {
  const { data: existing, error: fetchErr } = await supabase
    .from("agenda_events")
    .select("*")
    .eq("id", input.event_id)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (!existing) throw new Error("Evento no encontrado.");

  const nextTitle = input.title?.trim() || existing.title;
  const nextStart = input.event_date && !Number.isNaN(Date.parse(input.event_date))
    ? new Date(input.event_date)
    : new Date(existing.event_date);
  const durationMin = Number.isFinite(Number(input.duration_min)) && Number(input.duration_min) > 0
    ? Number(input.duration_min)
    : 60;
  const nextEnd = new Date(nextStart.getTime() + durationMin * 60 * 1000);
  const nextNotes = input.notes !== undefined ? input.notes : existing.notes;

  let googleSynced = Boolean(existing.synced_google_cal);
  let googleEventId = existing.google_event_id as string | null;
  let googleError: string | undefined;

  if (googleEventId) {
    const calRes = await callGoogleCalendarWebhook({
      action: "update",
      eventId: String(googleEventId).split("__")[0],
      title: nextTitle,
      startIso: nextStart.toISOString(),
      endIso: nextEnd.toISOString(),
      description: nextNotes || "",
    });
    googleSynced = calRes.ok;
    googleError = calRes.error;
  } else {
    const calRes = await callGoogleCalendarWebhook({
      action: "create",
      title: nextTitle,
      startIso: nextStart.toISOString(),
      endIso: nextEnd.toISOString(),
      description: nextNotes || "",
    });
    if (calRes.ok && calRes.eventId) {
      googleSynced = true;
      googleEventId = calRes.eventId;
    } else {
      googleError = calRes.error;
    }
  }

  const dateChanged = Boolean(input.event_date) && Math.abs(Date.parse(existing.event_date) - nextStart.getTime()) >= 60000;
  const { data: updated, error: updErr } = await supabase
    .from("agenda_events")
    .update({
      title: nextTitle,
      event_date: nextStart.toISOString(),
      notes: nextNotes || null,
      synced_google_cal: googleSynced,
      google_event_id: googleEventId,
      ...(dateChanged ? { notified_at: null } : {}),
    })
    .eq("id", input.event_id)
    .select("*")
    .single();
  if (updErr) throw updErr;

  return { record: updated, google_synced: googleSynced, google_error: googleError };
}

async function insertPriceRadarCompat(
  supabase: SupabaseClient,
  input: { product_name: string; category?: string; target_price?: number | null; url?: string },
): Promise<Record<string, unknown>> {
  const targetPrice = input.target_price && Number.isFinite(Number(input.target_price)) && Number(input.target_price) > 0
    ? Number(input.target_price)
    : null;
  const fallbackUrl = input.url?.trim() ||
    `https://www.idealo.es/resultados.html?q=${encodeURIComponent(input.product_name)}`;

  const fullPayload = {
    product_name: input.product_name,
    url: fallbackUrl,
    target_price: targetPrice ?? 99999,
    category: "producto",
    min_temp: 0,
    store: "multiweb",
    active: true,
  };

  const { data, error } = await supabase.from("price_radar").insert(fullPayload).select("*").single();
  if (!error) return data as Record<string, unknown>;
  if (!isMissingSchemaError(error)) throw error;

  const { data: compatData, error: compatErr } = await supabase
    .from("price_radar")
    .insert({
      product_name: input.product_name,
      url: fallbackUrl,
      target_price: targetPrice ?? 99999,
      store: "multiweb",
      active: true,
    })
    .select("*")
    .single();
  if (compatErr) throw compatErr;
  return compatData as Record<string, unknown>;
}

// ============================================================================
// BUSCADOR GLOBAL + SINCRONIZACIÓN GMAIL v3
// ============================================================================
async function runGlobalSearch(
  supabase: SupabaseClient,
  rawQuery: string,
): Promise<Record<string, unknown>> {
  const q = rawQuery.trim();
  if (q.length < 2) {
    return { ok: true, query: q, total: 0, results: [] };
  }
  const pattern = `%${q}%`;

  const [evRes, noteRes, memRes, runRes, priceRes, dealRes] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("id, title, event_date, notes")
      .or(`title.ilike.${pattern},notes.ilike.${pattern}`)
      .order("event_date", { ascending: false })
      .limit(8),
    supabase
      .from("inbox_notes")
      .select("id, content, category, priority, due_date, is_shopping, done")
      .eq("is_shopping", false)
      .ilike("content", pattern)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("twin_memory")
      .select("id, topic, content, category, pinned")
      .or(`topic.ilike.${pattern},content.ilike.${pattern}`)
      .order("pinned", { ascending: false })
      .limit(8),
    supabase
      .from("running_activities")
      .select("id, name, activity_date, distance_km, moving_time_sec, rpe_notes")
      .or(`name.ilike.${pattern},rpe_notes.ilike.${pattern}`)
      .order("activity_date", { ascending: false })
      .limit(6),
    supabase
      .from("price_radar")
      .select("id, product_name, category, target_price")
      .ilike("product_name", pattern)
      .limit(6),
    supabase
      .from("deal_findings")
      .select("id, title, price_text, store, url")
      .ilike("title", pattern)
      .order("found_at", { ascending: false })
      .limit(6),
  ]);

  const results: Array<Record<string, unknown>> = [];
  for (const ev of evRes.data ?? []) {
    results.push({
      kind: "evento",
      tab: "agenda",
      id: ev.id,
      title: ev.title,
      subtitle: `${String(ev.event_date || "").slice(0, 10)}${ev.notes ? " · " + ev.notes : ""}`,
    });
  }
  for (const n of noteRes.data ?? []) {
    results.push({
      kind: "recordatorio",
      tab: "agenda",
      id: n.id,
      title: n.content,
      subtitle: `${n.done ? "Hecho" : "Pendiente"}${n.due_date ? " · " + n.due_date : ""}`,
    });
  }
  if (!memRes.error) {
    for (const m of memRes.data ?? []) {
      results.push({
        kind: "memoria",
        tab: "agenda",
        id: m.id,
        title: m.topic,
        subtitle: m.content,
      });
    }
  }
  for (const r of runRes.data ?? []) {
    results.push({
      kind: "entreno",
      tab: "running",
      id: r.id,
      title: r.name,
      subtitle: `${String(r.activity_date || "").slice(0, 10)} · ${r.distance_km} km`,
    });
  }
  for (const p of priceRes.data ?? []) {
    results.push({
      kind: "alerta",
      tab: "prices",
      id: p.id,
      title: p.product_name,
      subtitle: p.target_price && Number(p.target_price) < 90000 ? `Máx ${p.target_price} €` : p.category,
    });
  }
  if (!dealRes.error) {
    for (const d of dealRes.data ?? []) {
      results.push({
        kind: "chollo",
        tab: "prices",
        id: d.id,
        title: d.title,
        subtitle: `${d.price_text || ""} · ${d.store || ""}`,
        url: d.url,
      });
    }
  }

  return { ok: true, query: q, total: results.length, results };
}

async function scanAndExtractGmail(
  supabase: SupabaseClient,
  geminiApiKey: string,
  timezone: string,
): Promise<Record<string, unknown>> {
  const webhookUrl = Deno.env.get("GOOGLE_CAL_WEBHOOK_URL")?.trim();
  const webhookSecret = Deno.env.get("GOOGLE_CAL_WEBHOOK_SECRET")?.trim();
  if (!webhookUrl || !webhookSecret) {
    return { ok: true, needs_apps_script_v3: true, imported_count: 0, message: "Falta configurar GOOGLE_CAL_WEBHOOK_URL." };
  }

  const url = new URL(webhookUrl);
  url.searchParams.set("action", "gmail_scan");
  url.searchParams.set("secret", webhookSecret);
  url.searchParams.set("daysBack", "3");
  url.searchParams.set("maxThreads", "15");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  let parsed: {
    ok?: boolean;
    error?: string;
    needs_gmail_auth?: boolean;
    messages?: Array<{ messageId: string; subject: string; from: string; dateIso: string; snippet: string }>;
  };

  try {
    const res = await fetch(url.toString(), { method: "GET", redirect: "follow", signal: controller.signal });
    parsed = JSON.parse(await res.text());
  } catch (err) {
    return { ok: false, error: `Error llamando a Apps Script Gmail: ${formatError(err)}` };
  } finally {
    clearTimeout(timer);
  }

  if (!parsed?.ok) {
    const errMsg = String(parsed?.error || "");
    if (errMsg.includes("no soportada") || parsed?.needs_gmail_auth) {
      return {
        ok: true,
        needs_apps_script_v3: true,
        imported_count: 0,
        message: errMsg || "Actualiza Apps Script a v3 y autoriza Gmail para activar la sincronización.",
      };
    }
    throw new Error(errMsg || "Error leyendo Gmail.");
  }

  const rawMsgs = Array.isArray(parsed.messages) ? parsed.messages : [];
  if (rawMsgs.length === 0) {
    return { ok: true, scanned: 0, imported_events: 0, imported_notes: 0, items: [] };
  }

  const msgIds = rawMsgs.map((m) => m.messageId).filter(Boolean);
  const { data: alreadySeen } = await supabase
    .from("gmail_processed")
    .select("message_id")
    .in("message_id", msgIds);
  const seenSet = new Set((alreadySeen ?? []).map((r) => String(r.message_id)));
  const unseen = rawMsgs.filter((m) => m.messageId && !seenSet.has(m.messageId));

  if (unseen.length === 0) {
    return { ok: true, scanned: 0, imported_events: 0, imported_notes: 0, items: [], message: "Sin correos nuevos que procesar." };
  }

  const { todayDate } = formatNowInTimezone(timezone);
  const extractSchema = {
    type: "OBJECT",
    properties: {
      events: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            message_id: { type: "STRING" },
            title: { type: "STRING" },
            date_local: { type: "STRING" },
            time_local: { type: "STRING" },
            notes: { type: "STRING" },
          },
          required: ["message_id", "title", "date_local", "time_local"],
        },
      },
      tasks: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            message_id: { type: "STRING" },
            content: { type: "STRING" },
            priority: { type: "STRING", enum: ["alta", "normal", "baja"] },
            due_date: { type: "STRING" },
            project: { type: "STRING" },
          },
          required: ["message_id", "content"],
        },
      },
    },
    required: ["events", "tasks"],
  };

  const { data: extracted } = await callGeminiStructured<{
    events: Array<{ message_id: string; title: string; date_local: string; time_local: string; notes?: string }>;
    tasks: Array<{ message_id: string; content: string; priority?: string; due_date?: string; project?: string }>;
  }>({
    geminiApiKey,
    systemPrompt: [
      `Hoy es ${todayDate} (${timezone}).`,
      "Analiza estos correos personales de Miguel y extrae ÚNICAMENTE elementos realmente accionables:",
      "- En 'events': vuelos, trenes, citas médicas, reservas confirmadas o eventos con fecha y hora clara.",
      "- En 'tasks': facturas por pagar, entregas de paquetes (Amazon/mensajería), renovaciones o gestiones pendientes con fecha límite.",
      "IGNORA completamente newsletters, publicidad, resúmenes genéricos, recibos ya pagados sin acción o notificaciones automáticas irrelevantes.",
    ].join("\n"),
    contents: [{ role: "user", parts: [{ text: JSON.stringify(unseen) }] }],
    schema: extractSchema,
    temperature: 0.1,
    timeoutMs: 20000,
  });

  let importedEvents = 0;
  let importedNotes = 0;
  const importedItems: Array<Record<string, unknown>> = [];

  for (const ev of extracted.events ?? []) {
    try {
      const iso = localDateTimeToUtcIso(ev.date_local, ev.time_local || "10:00", timezone) ||
        new Date().toISOString();
      await createAgendaEventWithCalendar(supabase, {
        title: `📧 ${ev.title}`,
        event_date: iso,
        notes: ev.notes || "Importado automáticamente de Gmail",
      });
      importedEvents += 1;
      importedItems.push({ kind: "evento", title: ev.title, date: `${ev.date_local} ${ev.time_local}` });
    } catch {
      // Skip duplicate/broken item
    }
  }

  for (const t of extracted.tasks ?? []) {
    try {
      await supabase.from("inbox_notes").insert({
        content: `📧 ${t.content}`,
        category: t.project || "general",
        project: t.project || "personal",
        priority: t.priority || "normal",
        due_date: t.due_date && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date) ? t.due_date : null,
        is_shopping: false,
        done: false,
      });
      importedNotes += 1;
      importedItems.push({ kind: "tarea", title: t.content });
    } catch {
      // Ignore
    }
  }

  await supabase.from("gmail_processed").upsert(
    unseen.map((m) => ({
      message_id: m.messageId,
      subject: String(m.subject || "").slice(0, 200),
      sender: String(m.from || "").slice(0, 150),
      received_at: m.dateIso || new Date().toISOString(),
      extracted_summary: "scanned",
    })),
    { onConflict: "message_id" },
  );

  return {
    ok: true,
    scanned: unseen.length,
    imported_events: importedEvents,
    imported_notes: importedNotes,
    items: importedItems,
  };
}

// ============================================================================
// RADAR CRYPTO X (TWITTER): LECTURA CON FALLBACK + RESUMEN DIARIO IA
// ============================================================================
interface CryptoXPostItem {
  profile_id: string | null;
  tweet_id: string;
  handle: string;
  content: string;
  posted_at: string;
  url: string;
  likes: number;
  retweets: number;
}

async function fetchTweetsFromApify(
  profiles: Array<{ id: string; handle: string }>,
  apifyToken: string,
): Promise<CryptoXPostItem[]> {
  const handles = profiles.map((p) => p.handle.replace(/^@/, "").toLowerCase()).filter(Boolean);
  if (!apifyToken || handles.length === 0) return [];
  const profileMap = new Map(profiles.map((p) => [p.handle.replace(/^@/, "").toLowerCase(), p.id]));

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 24000);
  try {
    const endpoint = `https://api.apify.com/v2/acts/apidojo~tweet-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}&timeout=22`;
    const res = await fetch(endpoint, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        twitterHandles: handles,
        maxItems: handles.length * 15,
        sort: "Latest",
      }),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows)) return [];
    const out: CryptoXPostItem[] = [];
    for (const r of rows) {
      const authorObj = (r.author && typeof r.author === "object") ? (r.author as Record<string, unknown>) : null;
      const handle = String(authorObj?.userName || r.username || r.handle || "").replace(/^@/, "").toLowerCase();
      const tweetId = String(r.id || r.tweetId || "");
      const content = String(r.text || r.fullText || "").trim();
      if (!handle || !tweetId || !content) continue;
      const rawDate = String(r.createdAt || r.created_at || "");
      const postedIso = rawDate && !Number.isNaN(Date.parse(rawDate))
        ? new Date(rawDate).toISOString()
        : new Date().toISOString();
      out.push({
        profile_id: profileMap.get(handle) ?? null,
        tweet_id: tweetId,
        handle,
        content,
        posted_at: postedIso,
        url: String(r.url || `https://x.com/${handle}/status/${tweetId}`),
        likes: Number(r.likeCount || r.favorite_count || 0) || 0,
        retweets: Number(r.retweetCount || r.retweet_count || 0) || 0,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const CRYPTO_X_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function parseXRelativeOrShortDate(token: string, nowMs = Date.now()): string | null {
  const clean = token.trim();
  if (!clean) return null;
  const rel = clean.match(/^(\d+)\s*([smhd])$/i);
  if (rel) {
    const val = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const mult = unit === "s" ? 1000 : unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000;
    return new Date(nowMs - val * mult).toISOString();
  }
  const monthMatch = clean.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,\s*(\d{4}))?$/i);
  if (monthMatch) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const mIdx = months.indexOf(monthMatch[1].toLowerCase());
    const day = Number(monthMatch[2]);
    let year = monthMatch[3] ? Number(monthMatch[3]) : new Date(nowMs).getUTCFullYear();
    let ts = Date.UTC(year, mIdx, day, 12, 0, 0);
    if (!monthMatch[3] && ts - nowMs > 2 * 86_400_000) {
      year -= 1;
      ts = Date.UTC(year, mIdx, day, 12, 0, 0);
    }
    return new Date(ts).toISOString();
  }
  return null;
}

function stablePostHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function cleanJinaTweetBlock(rawBlock: string, handle: string): string {
  let s = rawBlock
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
      const l = String(label || "").trim();
      if (!l || l === `https://${handle}` || url.includes(`/status/`) && /^(\d+[smhd]|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2})/i.test(l)) {
        return " ";
      }
      if (/^Image\b/i.test(l)) return " ";
      return ` ${l} `;
    });
  s = s
    .replace(/^\*+\s*/gm, "")
    .replace(/\bPinned\b/gi, " ")
    .replace(new RegExp(`@${handle}\\b`, "gi"), " ")
    .replace(/\bShow more\b/gi, " ")
    .replace(/(?:\s+\d+(?:[.,]\d+)?[KM]?){2,6}\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return s.slice(0, 1600);
}

async function hydrateTweetById(
  handle: string,
  tweetId: string,
  profileId: string,
): Promise<CryptoXPostItem | null> {
  const cleanHandle = handle.replace(/^@/, "").trim();
  const handleLower = cleanHandle.toLowerCase();

  // 1. Primario: api.fxtwitter.com
  {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`https://api.fxtwitter.com/${encodeURIComponent(cleanHandle)}/status/${encodeURIComponent(tweetId)}`, {
        signal: ctrl.signal,
        headers: { "User-Agent": BROWSER_UA },
      });
      if (res.ok) {
        const data = (await res.json()) as { tweet?: Record<string, unknown> };
        const tweet = data?.tweet;
        if (tweet) {
          const authorObj = (tweet.author && typeof tweet.author === "object") ? (tweet.author as Record<string, unknown>) : null;
          const authorSn = String(authorObj?.screen_name || "").replace(/^@/, "").toLowerCase();
          if (authorSn && authorSn !== handleLower) {
            return null;
          }
          let text = String(tweet.text || "").trim();
          const quoteObj = (tweet.quote && typeof tweet.quote === "object") ? (tweet.quote as Record<string, unknown>) : null;
          if (quoteObj?.text) {
            const qAuthorObj = (quoteObj.author && typeof quoteObj.author === "object") ? (quoteObj.author as Record<string, unknown>) : null;
            const qAuthor = String(qAuthorObj?.screen_name || "").replace(/^@/, "");
            const qPrefix = qAuthor ? `[Cita a @${qAuthor}]` : "[Cita]";
            text = `${text}\n${qPrefix}: ${String(quoteObj.text).trim()}`;
          }
          const rawDate = String(tweet.created_at || "");
          const postedMs = rawDate ? Date.parse(rawDate) : Number.NaN;
          if (text) {
            return {
              profile_id: profileId,
              tweet_id: String(tweet.id || tweetId),
              handle: handleLower,
              content: text.slice(0, 2400),
              posted_at: !Number.isNaN(postedMs) ? new Date(postedMs).toISOString() : "",
              url: String(tweet.url || `https://x.com/${cleanHandle}/status/${tweetId}`),
              likes: Number(tweet.likes || 0) || 0,
              retweets: Number(tweet.retweets || 0) || 0,
            };
          }
        }
      }
    } catch {
      // Fallback below
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Fallback: cdn.syndication.twimg.com/tweet-result
  {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(tweetId)}&token=a`, {
        signal: ctrl.signal,
        headers: { "User-Agent": BROWSER_UA },
      });
      if (res.ok) {
        const tw = (await res.json()) as Record<string, unknown>;
        const userObj = (tw.user && typeof tw.user === "object") ? (tw.user as Record<string, unknown>) : null;
        const userSn = String(userObj?.screen_name || "").replace(/^@/, "").toLowerCase();
        if (userSn && userSn !== handleLower) {
          return null;
        }
        const text = String(tw.text || tw.full_text || "").trim();
        const rawDate = String(tw.created_at || "");
        const postedMs = rawDate ? Date.parse(rawDate) : Number.NaN;
        if (text) {
          return {
            profile_id: profileId,
            tweet_id: String(tw.id_str || tweetId),
            handle: handleLower,
            content: text.slice(0, 2400),
            posted_at: !Number.isNaN(postedMs) ? new Date(postedMs).toISOString() : "",
            url: `https://x.com/${cleanHandle}/status/${tweetId}`,
            likes: Number(tw.favorite_count || 0) || 0,
            retweets: Number(tw.retweet_count || 0) || 0,
          };
        }
      }
    } catch {
      // Ignore
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

async function parseJinaMarkdownFallback(
  profile: { id: string; handle: string },
  nowMs: number,
  cutoffMs: number,
): Promise<CryptoXPostItem[]> {
  const handle = profile.handle.replace(/^@/, "").trim();
  const handleLower = handle.toLowerCase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  let md = "";
  try {
    const res = await fetch(`https://r.jina.ai/https://x.com/${encodeURIComponent(handle)}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": BROWSER_UA,
        "X-No-Cache": "true",
        "X-Wait-For-Selector": "article",
        "X-Timeout": "16",
      },
    });
    if (!res.ok) return [];
    md = await res.text();
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }

  const postsMarker = md.search(/['’]s posts\b/i);
  let slice = postsMarker >= 0 ? md.slice(postsMarker) : md;
  const endMarker = slice.search(/\n(?:##\s+Log in or sign up for X|Don['’]t miss what['’]s happening)/i);
  if (endMarker > 0) slice = slice.slice(0, endMarker);

  const rawBlocks = slice
    .split(/\n(?=\*\s{2,})/)
    .map((b) => b.trim())
    .filter((b) => b.startsWith("*"));

  const out: CryptoXPostItem[] = [];
  for (const block of rawBlocks.slice(0, 18)) {
    const isPinned = /^\*\s+Pinned\b/i.test(block);
    const statusMatch = block.match(/https?:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status\/(\d+)/i);
    const tweetId = statusMatch ? statusMatch[1] : "";
    const statusUrl = statusMatch ? statusMatch[0] : `https://x.com/${handle}`;

    if (tweetId) {
      const hydrated = await hydrateTweetById(handle, tweetId, profile.id);
      if (hydrated) {
        const pMs = hydrated.posted_at ? Date.parse(hydrated.posted_at) : Number.NaN;
        if (!Number.isNaN(pMs) && pMs < cutoffMs) continue;
        if (!hydrated.posted_at) hydrated.posted_at = new Date(nowMs).toISOString();
        out.push(hydrated);
        continue;
      }
    }

    const timeLinkMatch = block.match(/\[(\d+\s*[smhd]|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:,\s*\d{4})?)\]\(https?:\/\/(?:x|twitter)\.com\/[^)]+\)/i);
    let postedIso = timeLinkMatch ? parseXRelativeOrShortDate(timeLinkMatch[1], nowMs) : null;
    if (!postedIso) {
      const bareTimeMatch = block.match(/\b(\d+[smhd])\b/);
      if (bareTimeMatch) postedIso = parseXRelativeOrShortDate(bareTimeMatch[1], nowMs);
    }

    if (postedIso && Date.parse(postedIso) < cutoffMs) continue;
    if (isPinned && !postedIso) continue;

    const content = cleanJinaTweetBlock(block, handle);
    if (!content || content.length < 25) continue;

    const finalId = tweetId || `jina_${handleLower}_${stablePostHash(content.slice(0, 140))}`;
    out.push({
      profile_id: profile.id,
      tweet_id: finalId,
      handle: handleLower,
      content,
      posted_at: postedIso || new Date(nowMs).toISOString(),
      url: statusUrl,
      likes: 0,
      retweets: 0,
    });
  }

  return out;
}

async function fetchTweetsFromJinaX(
  profile: { id: string; handle: string },
): Promise<CryptoXPostItem[]> {
  const handle = profile.handle.replace(/^@/, "").trim();
  const nowMs = Date.now();
  const cutoffMs = nowMs - CRYPTO_X_MAX_AGE_MS;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  const candidateIds: string[] = [];
  try {
    const res = await fetch(`https://r.jina.ai/https://x.com/${encodeURIComponent(handle)}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": BROWSER_UA,
        "X-No-Cache": "true",
        "X-Wait-For-Selector": "article",
        "X-Return-Format": "html",
        "X-Timeout": "15",
      },
    });
    if (res.ok) {
      const htmlText = await res.text();
      const escapedHandle = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const ownMatches = Array.from(htmlText.matchAll(new RegExp(`/${escapedHandle}/status/(\\d+)`, "gi")), (m) => m[1]);
      const anyMatches = Array.from(htmlText.matchAll(/\/status\/(\d+)/gi), (m) => m[1]);
      const seen = new Set<string>();
      for (const tid of [...ownMatches, ...anyMatches]) {
        if (!seen.has(tid)) {
          seen.add(tid);
          candidateIds.push(tid);
        }
      }
    }
  } catch {
    // Fallback below
  } finally {
    clearTimeout(timer);
  }

  if (candidateIds.length > 0) {
    candidateIds.sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : BigInt(b) < BigInt(a) ? -1 : 0));
    const targetIds = candidateIds.slice(0, 10);
    const hydrated = await Promise.all(targetIds.map((tid) => hydrateTweetById(handle, tid, profile.id)));
    const valid: CryptoXPostItem[] = [];
    for (const item of hydrated) {
      if (!item) continue;
      const pMs = item.posted_at ? Date.parse(item.posted_at) : Number.NaN;
      if (!Number.isNaN(pMs) && pMs < cutoffMs) continue;
      if (!item.posted_at) item.posted_at = new Date(nowMs).toISOString();
      valid.push(item);
    }
    if (valid.length > 0) {
      valid.sort((a, b) => (b.posted_at || "").localeCompare(a.posted_at || ""));
      return valid;
    }
  }

  return await parseJinaMarkdownFallback(profile, nowMs, cutoffMs);
}

async function fetchTweetsFromSyndication(
  profile: { id: string; handle: string },
): Promise<CryptoXPostItem[]> {
  const handle = profile.handle.replace(/^@/, "").trim();
  const url = `https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(handle)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i);
    if (!m) return [];
    const parsed = JSON.parse(m[1]) as {
      props?: { pageProps?: { timeline?: { entries?: Array<Record<string, unknown>> } } };
    };
    const entries = parsed?.props?.pageProps?.timeline?.entries ?? [];
    const cutoffMs = Date.now() - CRYPTO_X_MAX_AGE_MS;
    const out: CryptoXPostItem[] = [];
    for (const entry of entries) {
      const contentObj = entry?.content as Record<string, unknown> | undefined;
      const tweet = contentObj?.tweet as Record<string, unknown> | undefined;
      if (!tweet) continue;
      const tweetId = String(tweet.id_str || tweet.id || "");
      const text = String(tweet.full_text || tweet.text || "").trim();
      if (!tweetId || !text) continue;
      const rawDate = String(tweet.created_at || "");
      const parsedMs = rawDate ? Date.parse(rawDate) : Number.NaN;
      if (Number.isNaN(parsedMs) || parsedMs < cutoffMs) continue;
      out.push({
        profile_id: profile.id,
        tweet_id: tweetId,
        handle: handle.toLowerCase(),
        content: text,
        posted_at: new Date(parsedMs).toISOString(),
        url: `https://x.com/${handle}/status/${tweetId}`,
        likes: Number(tweet.favorite_count || 0) || 0,
        retweets: Number(tweet.retweet_count || 0) || 0,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTweetsFromCustomRss(
  profile: { id: string; handle: string; rss_url?: string | null },
): Promise<CryptoXPostItem[]> {
  if (!profile.rss_url) return [];
  const handle = profile.handle.replace(/^@/, "").toLowerCase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(profile.rss_url, { signal: ctrl.signal });
    if (!res.ok) return [];
    const xml = await res.text();
    const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
    const out: CryptoXPostItem[] = [];
    for (const raw of blocks.slice(0, 20)) {
      const title = extractTag(raw, "title");
      const desc = extractTag(raw, "description") || extractTag(raw, "content");
      const linkMatch = raw.match(/<link[^>]+href=["']([^"']+)["']/i);
      const link = linkMatch ? decodeXmlEntities(linkMatch[1]) : extractTag(raw, "link");
      const guid = extractTag(raw, "guid") || extractTag(raw, "id") || link;
      const pub = extractTag(raw, "pubDate") || extractTag(raw, "published") || "";
      const text = decodeXmlEntities((desc || title).replace(/<[^>]+>/g, " ")).trim();
      if (!text || !guid) continue;
      const tweetIdMatch = (link || guid).match(/status\/(\d+)/);
      const tweetId = tweetIdMatch ? tweetIdMatch[1] : `rss_${handle}_${guid.slice(-24)}`;
      const postedIso = pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : new Date().toISOString();
      out.push({
        profile_id: profile.id,
        tweet_id: tweetId,
        handle,
        content: text.slice(0, 800),
        posted_at: postedIso,
        url: link || `https://x.com/${handle}`,
        likes: 0,
        retweets: 0,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function refreshCryptoXDigest(
  supabase: SupabaseClient,
  geminiApiKey: string,
  timezone: string,
): Promise<Record<string, unknown>> {
  const { todayDate } = formatNowInTimezone(timezone);
  const { data: profilesData, error: profErr } = await supabase
    .from("crypto_x_profiles")
    .select("*")
    .eq("active", true)
    .order("handle", { ascending: true });
  if (profErr) throw profErr;

  let profiles = (profilesData ?? []) as Array<{ id: string; handle: string; display_name?: string; category?: string; rss_url?: string | null }>;
  if (profiles.length === 0) {
    const { data: seeded } = await supabase
      .from("crypto_x_profiles")
      .upsert(
        [
          { handle: "realalphawhale", display_name: "RealAlphaWhale", category: "Whales & Alpha", active: true },
          { handle: "royalkane_x", display_name: "RoyalKane_X", category: "Trading & Predicciones", active: true },
        ],
        { onConflict: "handle" },
      )
      .select("*");
    profiles = (seeded ?? []) as typeof profiles;
  }

  const apifyToken = Deno.env.get("APIFY_API_TOKEN")?.trim() || "";
  const fetchedPosts: CryptoXPostItem[] = [];
  const providersUsed = new Set<string>();
  const warnings: string[] = [];

  if (apifyToken) {
    const apifyPosts = await fetchTweetsFromApify(profiles, apifyToken);
    if (apifyPosts.length > 0) {
      fetchedPosts.push(...apifyPosts);
      providersUsed.add("apify");
    }
  }

  const coveredHandles = new Set(fetchedPosts.map((p) => p.handle.toLowerCase()));
  for (const prof of profiles) {
    const h = prof.handle.replace(/^@/, "").toLowerCase();
    if (coveredHandles.has(h)) continue;
    const seenIds = new Set<string>();
    const profPosts: CryptoXPostItem[] = [];

    const rssPosts = await fetchTweetsFromCustomRss(prof);
    if (rssPosts.length > 0) {
      providersUsed.add("rss");
      for (const p of rssPosts) {
        if (!seenIds.has(p.tweet_id)) {
          seenIds.add(p.tweet_id);
          profPosts.push(p);
        }
      }
    }

    if (profPosts.length === 0) {
      const jinaPosts = await fetchTweetsFromJinaX(prof);
      if (jinaPosts.length > 0) {
        providersUsed.add("jina_x");
        for (const p of jinaPosts) {
          if (!seenIds.has(p.tweet_id)) {
            seenIds.add(p.tweet_id);
            profPosts.push(p);
          }
        }
      }
      const synPosts = await fetchTweetsFromSyndication(prof);
      if (synPosts.length > 0) {
        providersUsed.add("x_syndication");
        for (const p of synPosts) {
          const normPrefix = p.content.slice(0, 60).toLowerCase();
          const alreadyHasText = profPosts.some((x) => x.content.slice(0, 60).toLowerCase() === normPrefix);
          if (!seenIds.has(p.tweet_id) && !alreadyHasText) {
            seenIds.add(p.tweet_id);
            profPosts.push(p);
          }
        }
      }
    }

    if (profPosts.length === 0) {
      warnings.push(`@${prof.display_name || prof.handle}: sin publicaciones recientes en los últimos 7 días.`);
    } else {
      fetchedPosts.push(...profPosts);
    }
  }

  const nowIso = new Date().toISOString();
  if (fetchedPosts.length > 0) {
    await supabase.from("crypto_x_posts").upsert(
      fetchedPosts.map((p) => ({ ...p, fetched_at: nowIso })),
      { onConflict: "tweet_id" },
    );
    const handlesWithRealIds = Array.from(
      new Set(fetchedPosts.filter((p) => /^\d+$/.test(p.tweet_id)).map((p) => p.handle)),
    );
    for (const hClean of handlesWithRealIds) {
      try {
        await supabase.from("crypto_x_posts").delete().eq("handle", hClean).like("tweet_id", `jina_${hClean}_%`);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
  for (const prof of profiles) {
    await supabase.from("crypto_x_profiles").update({ last_fetched_at: nowIso }).eq("id", prof.id);
  }

  const since7d = new Date(Date.now() - CRYPTO_X_MAX_AGE_MS).toISOString();
  const activeHandles = profiles.map((p) => p.handle.toLowerCase());
  const { data: recentDbPosts } = await supabase
    .from("crypto_x_posts")
    .select("handle, content, posted_at, url, likes, retweets")
    .in("handle", activeHandles)
    .gte("posted_at", since7d)
    .order("posted_at", { ascending: false })
    .limit(45);

  const postsForAi = recentDbPosts && recentDbPosts.length > 0
    ? recentDbPosts
    : fetchedPosts.slice(0, 35).map((p) => ({
        handle: p.handle,
        content: p.content,
        posted_at: p.posted_at,
        url: p.url,
        likes: p.likes,
        retweets: p.retweets,
      }));

  if (postsForAi.length === 0) {
    const emptyDigest = {
      digest_date: todayDate,
      market_sentiment: "neutral",
      headline: "Sin publicaciones recientes de mercado en los perfiles seguidos",
      bullets: [
        "No se han encontrado posts recientes (últimos 7 días) con análisis de mercado.",
        "Puedes añadir un feed RSS personalizado o configurar APIFY_API_TOKEN como respaldo adicional.",
      ],
      predictions: [],
      by_profile: profiles.map((p) => ({
        handle: p.display_name || p.handle,
        summary: "Sin publicaciones recientes capturadas.",
        top_tweet_url: `https://x.com/${p.handle}`,
      })),
      posts_analyzed: 0,
      model_used: "none",
    };
    await supabase.from("crypto_daily_digests").upsert(emptyDigest, { onConflict: "digest_date" });
    return {
      ok: true,
      digest: emptyDigest,
      posts_fetched: 0,
      posts_analyzed: 0,
      providers_used: Array.from(providersUsed),
      warnings,
    };
  }

  const liveQuotes = await fetchLiveCryptoPrices(["BTC", "ETH", "SOL"]).catch(() => ({}));

  const digestSchema = {
    type: "OBJECT",
    properties: {
      market_sentiment: { type: "STRING", enum: ["alcista", "bajista", "mixto", "neutral"] },
      headline: {
        type: "STRING",
        description: "Titular predictivo ultra conciso en español (máx 95 caracteres) sobre qué va a acontecer ahora en el mercado crypto.",
      },
      bullets: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "3 a 4 bullets prospectivos y sintéticos en español sobre lo que va a ocurrir próximamente (escenario BTC, ETH/Altcoins, catalizadores inmediatos y consenso o divergencia entre analistas). Prohibido resumir post por post.",
      },
      predictions: {
        type: "ARRAY",
        description: "3 a 6 predicciones estructuradas ordenadas de más inminente (24-72h, Esta semana) a medio/largo plazo, cubriendo BTC, ETH, SOL/Altcoins y Macro si hay señal real.",
        items: {
          type: "OBJECT",
          properties: {
            ticker: { type: "STRING" },
            bias: { type: "STRING", enum: ["alcista", "bajista", "neutral"] },
            scenario: { type: "STRING", description: "1 frase directa de qué se espera que acontezca próximamente." },
            target_or_levels: { type: "STRING", description: "Niveles clave: soportes, resistencias u objetivos." },
            catalyst: { type: "STRING", description: "Catalizador próximo o condición que activa el movimiento." },
            invalidation: { type: "STRING", description: "Nivel o condición que invalida esta predicción." },
            timeframe: { type: "STRING", description: "Ej. 24-72h, Esta semana, Medio plazo." },
            confidence: { type: "STRING", enum: ["alta", "media", "especulativa"] },
            author_handle: { type: "STRING", description: "Analista(s) que respaldan el escenario, ej. RealAlphaWhale o RealAlphaWhale, RoyalKane_X." },
            source_url: { type: "STRING" },
          },
          required: ["ticker", "bias", "scenario", "target_or_levels", "author_handle"],
        },
      },
      by_profile: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            handle: { type: "STRING" },
            summary: { type: "STRING", description: "Sesgo y previsión actual de este analista respecto a próximos movimientos." },
            top_tweet_url: { type: "STRING" },
          },
          required: ["handle", "summary"],
        },
      },
    },
    required: ["market_sentiment", "headline", "bullets", "predictions", "by_profile"],
  };

  const { data: aiDigest, modelUsed } = await callGeminiStructured<{
    market_sentiment: "alcista" | "bajista" | "mixto" | "neutral";
    headline: string;
    bullets: string[];
    predictions: Array<Record<string, unknown>>;
    by_profile: Array<Record<string, unknown>>;
  }>({
    geminiApiKey,
    systemPrompt: [
      `Hoy es ${todayDate}. Eres un estratega crypto senior que consolida en español las señales recientes de X para construir un radar vivo de PREDICCIONES SOBRE LO QUE VA A ACONTECER PRÓXIMAMENTE en el mercado crypto.`,
      "PROHIBIDO hacer un resumen post por post o empezar frases con 'En su post @X dijo...'. Descarta bromas personales, autobombo sobre aciertos pasados, spam o sorteos.",
      "Extrae y fusiona únicamente tesis hacia adelante: próximos movimientos esperados, escenarios alcista/bajista, niveles clave (soportes/resistencias/objetivos), catalizadores próximos, invalidación y consenso o divergencia entre analistas.",
      "Ordena `predictions` de lo más inminente (24-72h, Esta semana) a medio/largo plazo, cubriendo BTC, ETH, SOL/Altcoins y Macro si hay señal real.",
      "Usa `live_market_prices` para anclar los precios actuales reales y descarta cifras viejas fuera de mercado. No inventes datos ni URLs.",
    ].join(" "),
    contents: [{
      role: "user",
      parts: [{
        text: JSON.stringify({
          today: todayDate,
          live_market_prices: liveQuotes,
          recent_posts: postsForAi.map((p) => ({
            ...p,
            content: String(p.content || "").slice(0, 700),
          })),
        }),
      }],
    }],
    schema: digestSchema,
    models: GEMINI_SMART_MODELS,
    temperature: 0.2,
    maxOutputTokens: 3072,
    timeoutMs: 18000,
  });

  const digestPayload = {
    digest_date: todayDate,
    market_sentiment: aiDigest.market_sentiment || "neutral",
    headline: aiDigest.headline,
    bullets: aiDigest.bullets ?? [],
    predictions: aiDigest.predictions ?? [],
    by_profile: aiDigest.by_profile ?? [],
    posts_analyzed: postsForAi.length,
    model_used: modelUsed,
  };

  const { data: savedDigest, error: saveErr } = await supabase
    .from("crypto_daily_digests")
    .upsert(digestPayload, { onConflict: "digest_date" })
    .select("*")
    .single();
  if (saveErr) throw saveErr;

  return {
    ok: true,
    digest: savedDigest,
    posts_fetched: fetchedPosts.length,
    posts_analyzed: postsForAi.length,
    providers_used: Array.from(providersUsed),
    warnings,
  };
}

// ============================================================================
// HTTP ENTRYPOINT
// ============================================================================
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Método no permitido. Usa POST." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  const iosShortcutSecret = Deno.env.get("APPLE_HEALTH_SECRET")?.trim() || "";
  if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
    return jsonResponse({ ok: false, error: "Faltan variables de entorno en la Edge Function." }, 500);
  }

  const urlSecret = new URL(req.url).searchParams.get("secret")?.trim() || "";
  const incomingSecret = (
    req.headers.get("x-ios-shortcut-secret") ||
    req.headers.get("x-apple-health-secret") ||
    urlSecret
  ).trim();
  const authHeader = req.headers.get("Authorization");

  let supabase: SupabaseClient;
  let authViaShortcut = false;

  if (iosShortcutSecret && incomingSecret && incomingSecret === iosShortcutSecret) {
    if (!serviceRoleKey) {
      return jsonResponse({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY no disponible." }, 500);
    }
    supabase = createClient(supabaseUrl, serviceRoleKey);
    authViaShortcut = true;
  } else if (authHeader && authHeader.startsWith("Bearer ")) {
    supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData?.user) {
      return jsonResponse({ ok: false, error: "Sesión inválida o expirada." }, 401);
    }
  } else {
    return jsonResponse({ ok: false, error: "Se requiere Authorization Bearer o x-ios-shortcut-secret válido." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: "El cuerpo debe ser JSON válido." }, 400);
  }

  const mode = typeof body.mode === "string" ? body.mode : "assistant";
  const timezone = typeof body.timezone === "string" && body.timezone.trim()
    ? body.timezone.trim()
    : "Europe/Madrid";

  if (mode === "health") {
    const [gcal, dealsCheck, memCheck, habCheck, chatCheck, healthCheck, convCheck, xProfCheck, xDigCheck, integrationsRes] = await Promise.all([
      pingGoogleAppsScriptV2(),
      supabase.from("deal_findings").select("id").limit(1),
      supabase.from("twin_memory").select("id").limit(1),
      supabase.from("habits").select("id").limit(1),
      supabase.from("chat_messages").select("id").limit(1),
      supabase.from("health_daily_metrics").select("id").limit(1),
      supabase.from("chat_conversations").select("id").limit(1),
      supabase.from("crypto_x_profiles").select("id").limit(1),
      supabase.from("crypto_daily_digests").select("id").limit(1),
      supabase.from("app_integrations").select("provider, config").eq("provider", "strava"),
    ]);
    const intMap = new Map<string, Record<string, unknown>>();
    if (!integrationsRes.error) {
      for (const row of integrationsRes.data ?? []) {
        if (row.provider && row.config && typeof row.config === "object") {
          intMap.set(String(row.provider), row.config as Record<string, unknown>);
        }
      }
    }
    const envVal = (k: string) => {
      const v = Deno.env.get(k)?.trim() || "";
      return v && !v.startsWith("tu_") ? v : "";
    };
    const stDb = intMap.get("strava") || {};
    const hasStrava = Boolean(
      (String(stDb.client_id || envVal("STRAVA_CLIENT_ID")).trim()) &&
      (String(stDb.client_secret || envVal("STRAVA_CLIENT_SECRET")).trim()) &&
      (String(stDb.refresh_token || envVal("STRAVA_REFRESH_TOKEN")).trim()),
    );

    return jsonResponse({
      ok: true,
      has_google_cal_webhook: gcal.configured,
      google_cal_v2: gcal.v2_ready,
      gmail_v3: gcal.gmail_v3,
      has_deal_findings_table: !dealsCheck.error,
      has_v3_tables: !memCheck.error && !habCheck.error && !chatCheck.error && !healthCheck.error,
      has_v4_tables: !convCheck.error && !xProfCheck.error && !xDigCheck.error,
      has_ios_shortcut_secret: Boolean(iosShortcutSecret),
      has_strava_config: hasStrava,
      strava_summit: Boolean(stDb.summit),
      has_apify_config: Boolean(Deno.env.get("APIFY_API_TOKEN")),
      models: GEMINI_MODELS,
    });
  }

  if (mode === "shortcut_config") {
    if (authViaShortcut) {
      return jsonResponse({ ok: false, error: "Requiere sesión JWT de usuario." }, 403);
    }
    const base = supabaseUrl.replace(/\/$/, "");
    const qSecret = iosShortcutSecret ? `?secret=${encodeURIComponent(iosShortcutSecret)}` : "";
    const [lastHealthRes, lastRunRes] = await Promise.all([
      supabase
        .from("health_daily_metrics")
        .select("metric_date, steps, sleep_hours, resting_hr, weight_kg, updated_at")
        .order("metric_date", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("running_activities")
        .select("name, activity_date, distance_km, moving_time_sec")
        .eq("source", "apple_fitness")
        .order("activity_date", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    return jsonResponse({
      ok: true,
      secret: iosShortcutSecret,
      ingest_url: `${base}/functions/v1/ingest-voice`,
      health_url: `${base}/functions/v1/sync-apple-health`,
      ingest_url_ready: `${base}/functions/v1/ingest-voice${qSecret}`,
      health_url_ready: `${base}/functions/v1/sync-apple-health${qSecret}`,
      last_health_metric: lastHealthRes.error ? null : lastHealthRes.data ?? null,
      last_apple_run: lastRunRes.error ? null : lastRunRes.data ?? null,
    });
  }

  if (mode === "list_conversations") {
    try {
      const { data, error } = await supabase
        .from("chat_conversations")
        .select("id, title, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(25);
      if (error) {
        if (isMissingSchemaError(error)) return jsonResponse({ ok: true, conversations: [] });
        throw error;
      }
      return jsonResponse({ ok: true, conversations: data ?? [] });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "get_conversation") {
    try {
      const convId = typeof body.conversation_id === "string" ? body.conversation_id.trim() : "";
      if (!convId) return jsonResponse({ ok: false, error: "Falta conversation_id." }, 400);
      const { data, error } = await supabase
        .from("chat_messages")
        .select("id, conversation_id, role, content, executed, source, created_at")
        .eq("conversation_id", convId)
        .order("created_at", { ascending: true })
        .limit(50);
      if (error) throw error;
      return jsonResponse({ ok: true, messages: data ?? [] });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "delete_conversation") {
    try {
      const convId = typeof body.conversation_id === "string" ? body.conversation_id.trim() : "";
      if (!convId) return jsonResponse({ ok: false, error: "Falta conversation_id." }, 400);
      const { error } = await supabase.from("chat_conversations").delete().eq("id", convId);
      if (error) throw error;
      return jsonResponse({ ok: true, deleted_id: convId });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "rename_conversation") {
    try {
      const convId = typeof body.conversation_id === "string" ? body.conversation_id.trim() : "";
      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (!convId || !title) return jsonResponse({ ok: false, error: "Falta conversation_id o title." }, 400);
      const { data, error } = await supabase
        .from("chat_conversations")
        .update({ title: title.slice(0, 80) })
        .eq("id", convId)
        .select("*")
        .single();
      if (error) throw error;
      return jsonResponse({ ok: true, conversation: data });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "chat_history") {
    try {
      const convId = typeof body.conversation_id === "string" ? body.conversation_id.trim() : "";
      let q = supabase
        .from("chat_messages")
        .select("id, role, content, executed, source, created_at")
        .order("created_at", { ascending: false })
        .limit(30);
      if (convId) q = q.eq("conversation_id", convId);
      const { data, error } = await q;
      if (error) throw error;
      return jsonResponse({ ok: true, messages: (data ?? []).reverse() });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "clear_chat") {
    try {
      const { error } = await supabase
        .from("chat_messages")
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000");
      if (error) throw error;
      return jsonResponse({ ok: true, cleared: true });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "global_search") {
    try {
      const q = typeof body.query === "string" ? body.query : "";
      const out = await runGlobalSearch(supabase, q);
      return jsonResponse(out);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "sync_gmail") {
    try {
      const gmailOut = await scanAndExtractGmail(supabase, geminiApiKey, timezone);
      return jsonResponse(gmailOut);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "sync_calendar") {
    try {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const eventDate = typeof body.event_date === "string" ? body.event_date.trim() : "";
      if (!title || !eventDate) {
        return jsonResponse({ ok: false, error: "title y event_date son obligatorios." }, 400);
      }
      const notes = typeof body.notes === "string" ? body.notes.trim() || null : null;
      const durationMin = typeof body.duration_min === "number" ? body.duration_min : 60;
      const result = await createAgendaEventWithCalendar(supabase, {
        title,
        event_date: eventDate,
        notes,
        duration_min: durationMin,
      });
      return jsonResponse({ ok: true, ...result });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "update_calendar") {
    try {
      const eventId = typeof body.event_id === "string" ? body.event_id.trim() : "";
      if (!eventId) {
        return jsonResponse({ ok: false, error: "event_id es obligatorio." }, 400);
      }
      const result = await updateAgendaEventWithCalendar(supabase, {
        event_id: eventId,
        title: typeof body.title === "string" ? body.title : undefined,
        event_date: typeof body.event_date === "string" ? body.event_date : undefined,
        notes: body.notes !== undefined ? (typeof body.notes === "string" ? body.notes.trim() || null : null) : undefined,
        duration_min: typeof body.duration_min === "number" ? body.duration_min : 60,
      });
      return jsonResponse({ ok: true, ...result });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "delete_calendar") {
    try {
      const eventId = typeof body.event_id === "string" ? body.event_id.trim() : "";
      if (!eventId) {
        return jsonResponse({ ok: false, error: "event_id es obligatorio." }, 400);
      }
      const { data: existing, error: fetchErr } = await supabase
        .from("agenda_events")
        .select("id, google_event_id")
        .eq("id", eventId)
        .maybeSingle();
      if (fetchErr) throw fetchErr;

      if (existing?.google_event_id) {
        await callGoogleCalendarWebhook({
          action: "delete",
          eventId: String(existing.google_event_id).split("__")[0],
        });
      }

      const { error: delErr } = await supabase.from("agenda_events").delete().eq("id", eventId);
      if (delErr) throw delErr;

      return jsonResponse({ ok: true, deleted_id: eventId });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "sync_from_google") {
    try {
      const syncResult = await syncBidirectionalCalendar(supabase);
      return jsonResponse({ ok: true, ...syncResult });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "daily_briefing") {
    try {
      const briefing = await generateDailyBriefing(supabase, timezone, geminiApiKey);
      return jsonResponse(briefing);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "scan_deals") {
    try {
      const scanRes = await searchProductAcrossWebs({
        supabase,
        geminiApiKey,
        query: typeof body.query === "string" ? body.query : undefined,
        radar_id: typeof body.radar_id === "string" ? body.radar_id : undefined,
        max_price: typeof body.max_price === "number" ? body.max_price : null,
      });
      return jsonResponse(scanRes);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "trending_deals") {
    try {
      const feed = await fetchTrendingDealsFeed();
      return jsonResponse({ ok: true, ...feed });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "refresh_crypto_x") {
    try {
      const digestOut = await refreshCryptoXDigest(supabase, geminiApiKey, timezone);
      return jsonResponse(digestOut);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "save_price_watch") {
    try {
      const productName = typeof body.product_name === "string" ? body.product_name.trim() : "";
      if (!productName) {
        return jsonResponse({ ok: false, error: "product_name es obligatorio." }, 400);
      }
      const record = await insertPriceRadarCompat(supabase, {
        product_name: productName,
        category: typeof body.category === "string" ? body.category : "todas",
        target_price: typeof body.target_price === "number" ? body.target_price : null,
        min_temp: typeof body.min_temp === "number" ? body.min_temp : 100,
      });
      return jsonResponse({ ok: true, record });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "crypto_prices") {
    try {
      const symbols = Array.isArray(body.symbols) ? body.symbols.map(String) : [];
      const quotes = await fetchLiveCryptoPrices(symbols);
      return jsonResponse({ ok: true, quotes });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (mode === "transcribe") {
    const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
    const audioMimeType = typeof body.audioMimeType === "string" ? body.audioMimeType.trim() : "audio/wav";
    if (!audioBase64) {
      return jsonResponse({ ok: false, error: "Falta audioBase64 para transcribir." }, 400);
    }
    try {
      const { data, modelUsed } = await callGeminiStructured<{ transcript: string }>({
        geminiApiKey,
        systemPrompt: "Transcribe literalmente el audio en español. Devuelve solo la transcripción limpia sin comillas.",
        contents: [{
          role: "user",
          parts: [
            { inline_data: { mime_type: audioMimeType, data: audioBase64 } },
            { text: "Transcribe este audio en español." },
          ],
        }],
        schema: {
          type: "OBJECT",
          properties: { transcript: { type: "STRING" } },
          required: ["transcript"],
        },
        models: GEMINI_FAST_MODELS,
        temperature: 0.0,
        maxOutputTokens: 250,
        timeoutMs: 8000,
        fastThinking: true,
      });
      return jsonResponse({ ok: true, transcript: (data.transcript || "").trim(), model_used: modelUsed });
    } catch (err) {
      return jsonResponse({ ok: false, error: `Error transcribiendo audio: ${formatError(err)}` }, 502);
    }
  }

  // Modo Asistente Gemini (PWA, Siri / Atajos iOS o Hoja de Compartir iOS)
  let rawText = typeof body.text === "string" ? body.text.trim() : "";
  if (mode === "share_sheet" && rawText && !rawText.startsWith("[Compartido")) {
    rawText = `[Compartido desde iPhone] ${rawText} (Analiza si conviene guardarlo como recuerdo, tarea o alerta/chollo y ejecútalo de forma concisa).`;
  }
  const text = rawText;
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : undefined;
  const audioMimeType = typeof body.audioMimeType === "string" ? body.audioMimeType.trim() : "audio/mp4";
  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : undefined;
  const imageMimeType = typeof body.imageMimeType === "string" ? body.imageMimeType.trim() : "image/jpeg";
  const modelMode = typeof body.model_mode === "string" ? body.model_mode : "pro";
  let conversationId = typeof body.conversation_id === "string" ? body.conversation_id.trim() : "";
  let conversationTitle = "";
  let history: ChatHistoryItem[] = Array.isArray(body.history) ? (body.history as ChatHistoryItem[]) : [];

  if (!text && !audioBase64 && !imageBase64) {
    return jsonResponse({ ok: false, error: "Envía 'text', 'audioBase64' o 'imageBase64'." }, 400);
  }

  if (history.length === 0) {
    try {
      let q = supabase
        .from("chat_messages")
        .select("role, content")
        .order("created_at", { ascending: false })
        .limit(8);
      if (conversationId) q = q.eq("conversation_id", conversationId);
      const { data: recentChat } = await q;
      if (recentChat && recentChat.length > 0) {
        history = (recentChat as ChatHistoryItem[]).reverse();
      }
    } catch {
      // Ignore if chat_messages table isn't ready
    }
  }

  let classified: GeminiResult;
  let modelUsed = "";
  let autoRoute: GeminiAutoRoute = "auto-fast";
  try {
    if (text && /\b(agenda|cita|citas|calendario|evento|quedar|quedada|reuni[oó]n|ma[nñ]ana|hoy|semana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/i.test(text)) {
      await Promise.race([
        syncBidirectionalCalendar(supabase).catch(() => null),
        new Promise((r) => setTimeout(r, 3500)),
      ]);
    }
    const contextData = await fetchUserContext(supabase, timezone);
    const aiOut = await askGeminiAssistant({
      text,
      audioBase64,
      audioMimeType,
      imageBase64,
      imageMimeType,
      modelMode,
      history,
      timezone,
      contextData,
      geminiApiKey,
    });
    classified = aiOut.result;
    modelUsed = aiOut.modelUsed;
    autoRoute = aiOut.autoRoute;
  } catch (err) {
    return jsonResponse({ ok: false, error: `Error analizando con Gemini: ${formatError(err)}` }, 502);
  }

  const effectiveRawText = classified.transcript || text;
  const executed: Array<Record<string, unknown>> = [];
  const errors: Array<Record<string, unknown>> = [];

  await Promise.all(
    classified.actions.map(async (action) => {
      try {
        if (action.type === "agenda_event") {
          const title = (action.title ?? "").trim() || effectiveRawText.slice(0, 80) || "Evento";
          const resolvedIso = resolveEventDateTime({
            dateLocal: action.date_local,
            timeLocal: action.time_local,
            isoInput: action.event_date,
            rawText: effectiveRawText,
            timezone,
            fallbackReplyText: classified.reply,
          });
          const result = await createAgendaEventWithCalendar(supabase, {
            title,
            event_date: resolvedIso,
            notes: action.notes?.trim() || null,
            duration_min: action.duration_min,
          });
          const localP = getLocalPartsInTimezone(new Date(resolvedIso), timezone);
          executed.push({
            type: "agenda_event",
            table: "agenda_events",
            google_synced: result.google_synced,
            ...(result.google_error ? { google_error: result.google_error } : {}),
            record: { ...result.record, local_date: localP.ymd, local_time: localP.hm },
          });
          if (!result.google_synced && result.google_error) {
            errors.push({ action: "google_calendar_sync", error: `Guardado en local pero no en Google Calendar: ${result.google_error}` });
          }
        } else if (action.type === "update_agenda_event") {
          const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          let eventId = (action.event_id ?? "").trim();
          let existingEvent: { id: string; title: string; event_date: string } | null = null;
          if (eventId && uuidRe.test(eventId)) {
            const { data } = await supabase
              .from("agenda_events")
              .select("id, title, event_date")
              .eq("id", eventId)
              .maybeSingle();
            existingEvent = data;
          }
          if (!existingEvent && action.title) {
            const { data: candidates } = await supabase
              .from("agenda_events")
              .select("id, title, event_date")
              .ilike("title", `%${action.title.trim()}%`)
              .gte("event_date", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
              .order("event_date", { ascending: true })
              .limit(1);
            if (candidates?.[0]) {
              existingEvent = candidates[0];
              eventId = candidates[0].id;
            }
          }
          if (!existingEvent || !eventId) throw new Error("No encontré esa cita para actualizarla.");

          const existingLocal = getLocalPartsInTimezone(new Date(existingEvent.event_date), timezone);
          const hasTimeUpdate = Boolean(action.date_local || action.time_local || action.event_date);
          const resolvedIso = hasTimeUpdate
            ? resolveEventDateTime({
                dateLocal: action.date_local,
                timeLocal: action.time_local,
                isoInput: action.event_date,
                rawText: effectiveRawText,
                timezone,
                defaultDateYmd: existingLocal.ymd,
                defaultTimeHm: existingLocal.hm,
                fallbackReplyText: classified.reply,
              })
            : undefined;
          const result = await updateAgendaEventWithCalendar(supabase, {
            event_id: eventId,
            title: action.title,
            event_date: resolvedIso,
            notes: action.notes !== undefined ? action.notes?.trim() || null : undefined,
            duration_min: action.duration_min,
          });
          const localP = getLocalPartsInTimezone(new Date(String(result.record.event_date)), timezone);
          executed.push({
            type: "update_agenda_event",
            table: "agenda_events",
            google_synced: result.google_synced,
            record: { ...result.record, local_date: localP.ymd, local_time: localP.hm },
          });
        } else if (action.type === "delete_agenda_event") {
          const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          let eventId = (action.event_id ?? "").trim();
          let existing: { id: string; title: string; google_event_id: string | null } | null = null;
          if (eventId && uuidRe.test(eventId)) {
            const { data } = await supabase
              .from("agenda_events")
              .select("id, title, google_event_id")
              .eq("id", eventId)
              .maybeSingle();
            existing = data;
          }
          if (!existing && action.title) {
            const { data: candidates } = await supabase
              .from("agenda_events")
              .select("id, title, google_event_id")
              .ilike("title", `%${action.title.trim()}%`)
              .gte("event_date", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
              .order("event_date", { ascending: true })
              .limit(1);
            if (candidates?.[0]) {
              existing = candidates[0];
              eventId = candidates[0].id;
            }
          }
          if (!eventId) throw new Error("Falta event_id o título válido para borrar la cita.");
          if (existing?.google_event_id) {
            await callGoogleCalendarWebhook({
              action: "delete",
              eventId: String(existing.google_event_id).split("__")[0],
            });
          }
          const { error: delErr } = await supabase.from("agenda_events").delete().eq("id", eventId);
          if (delErr) throw delErr;
          executed.push({
            type: "delete_agenda_event",
            table: "agenda_events",
            record: existing || { id: eventId, title: action.title || "Cita" },
          });
        } else if (action.type === "price_radar") {
          const productName = (action.product_name ?? "").trim();
          if (!productName) throw new Error("Falta product_name.");
          const data = await insertPriceRadarCompat(supabase, {
            product_name: productName,
            category: action.category,
            target_price: action.target_price ? Number(action.target_price) : null,
            min_temp: action.min_temp,
            url: action.url,
          });
          executed.push({ type: "price_radar", table: "price_radar", record: data });
        } else if (action.type === "crypto_alert") {
          const symbol = (action.symbol ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
          if (!symbol) throw new Error("Falta symbol válido.");
          const condition = action.condition === "above" || action.condition === "below" || action.condition === "signal"
            ? action.condition
            : "signal";
          const threshold = action.threshold !== undefined && Number.isFinite(Number(action.threshold))
            ? Number(action.threshold)
            : null;
          const { data, error } = await supabase
            .from("crypto_alerts")
            .insert({ symbol, condition, threshold, active: true })
            .select("id, symbol, condition, threshold")
            .single();
          if (error) throw error;
          executed.push({ type: "crypto_alert", table: "crypto_alerts", record: data });
        } else if (action.type === "inbox_note") {
          const content = (action.content ?? "").trim() || effectiveRawText;
          const category = (action.category ?? "general").trim().toLowerCase() || "general";
          const remindDate = action.remind_date_local || action.date_local;
          const remindTime = action.remind_time_local || action.time_local;
          const hasRemind = Boolean(remindTime || action.remind_at || (remindDate && /\b(av[ií]sa|recu[eé]rda|alarma|notific|push)\b/i.test(effectiveRawText)));
          const remindAt = hasRemind
            ? resolveEventDateTime({
                dateLocal: remindDate || action.due_date,
                timeLocal: remindTime || "09:00",
                isoInput: action.remind_at,
                rawText: effectiveRawText,
                timezone,
                defaultHoursAhead: 2,
                fallbackReplyText: classified.reply,
              })
            : null;
          const remindLocal = remindAt ? getLocalPartsInTimezone(new Date(remindAt), timezone) : null;
          const rawDue = action.due_date || action.date_local;
          const dueDate = rawDue && /^\d{4}-\d{2}-\d{2}$/.test(rawDue)
            ? rawDue
            : (remindLocal ? remindLocal.ymd : null);
          const payload: Record<string, unknown> = {
            content,
            category,
            priority: action.priority || "normal",
            project: action.project || "personal",
            due_date: dueDate,
            recurrence: action.recurrence || null,
            is_shopping: Boolean(action.is_shopping || category === "compras"),
            remind_at: remindAt,
            done: false,
          };
          const { data, error } = await supabase
            .from("inbox_notes")
            .insert(payload)
            .select("id, content, category, priority, due_date, is_shopping, remind_at")
            .single();
          if (error) throw error;
          executed.push({
            type: "inbox_note",
            table: "inbox_notes",
            record: {
              ...data,
              ...(remindLocal ? { local_remind_date: remindLocal.ymd, local_remind_time: remindLocal.hm } : {}),
            },
          });
        } else if (action.type === "shopping_item") {
          const items = Array.isArray(action.items) && action.items.length > 0
            ? action.items.map((x) => String(x).trim()).filter(Boolean)
            : [(action.content ?? action.title ?? effectiveRawText).trim()].filter(Boolean);
          for (const itemName of items) {
            const { data, error } = await supabase
              .from("inbox_notes")
              .insert({
                content: itemName,
                category: "compras",
                project: "compras",
                priority: "normal",
                is_shopping: true,
                done: false,
              })
              .select("id, content, is_shopping")
              .single();
            if (error) throw error;
            executed.push({ type: "shopping_item", table: "inbox_notes", record: data });
          }
        } else if (action.type === "complete_note") {
          const noteId = (action.note_id ?? "").trim();
          if (!noteId) throw new Error("Falta note_id.");
          const { data, error } = await supabase
            .from("inbox_notes")
            .update({ done: true })
            .eq("id", noteId)
            .select("*")
            .single();
          if (error) throw error;
          executed.push({ type: "complete_note", table: "inbox_notes", record: data });
          if (data?.recurrence && !data?.is_shopping) {
            const baseYmd = data.due_date || formatNowInTimezone(timezone).todayDate;
            const nextDue = shiftYmdByRecurrence(String(baseYmd), String(data.recurrence));
            let nextRemind: string | null = null;
            if (data.remind_at) {
              const oldR = new Date(String(data.remind_at));
              const shiftedDay = shiftYmdByRecurrence(oldR.toISOString().slice(0, 10), String(data.recurrence));
              nextRemind = `${shiftedDay}T${oldR.toISOString().slice(11)}`;
            }
            await supabase.from("inbox_notes").insert({
              content: data.content,
              category: data.category || "general",
              priority: data.priority || "normal",
              project: data.project || "personal",
              due_date: nextDue,
              recurrence: data.recurrence,
              is_shopping: false,
              remind_at: nextRemind,
              done: false,
            });
          }
        } else if (action.type === "save_memory") {
          const topic = (action.topic ?? action.title ?? "").trim() || "Dato personal";
          const content = (action.content ?? "").trim() || effectiveRawText;
          const { data: existingMem } = await supabase
            .from("twin_memory")
            .select("id")
            .ilike("topic", topic)
            .maybeSingle();
          const memPayload = {
            topic,
            content,
            category: (action.category ?? "personal").trim() || "personal",
            pinned: action.pinned !== undefined ? Boolean(action.pinned) : false,
          };
          const memQuery = existingMem?.id
            ? supabase.from("twin_memory").update(memPayload).eq("id", existingMem.id).select("*").single()
            : supabase.from("twin_memory").insert(memPayload).select("*").single();
          const { data, error } = await memQuery;
          if (error) throw error;
          executed.push({ type: "save_memory", table: "twin_memory", record: data });
        } else if (action.type === "delete_memory") {
          const memoryId = (action.memory_id ?? "").trim();
          if (!memoryId) throw new Error("Falta memory_id.");
          const { error } = await supabase.from("twin_memory").delete().eq("id", memoryId);
          if (error) throw error;
          executed.push({ type: "delete_memory", table: "twin_memory", record: { id: memoryId } });
        } else if (action.type === "complete_habit") {
          const { todayDate } = formatNowInTimezone(timezone);
          let habitId = (action.habit_id ?? "").trim();
          let habitTitle = (action.habit_name ?? action.title ?? "").trim();
          if (!habitId && habitTitle) {
            const { data: foundHab } = await supabase
              .from("habits")
              .select("id, name")
              .ilike("name", `%${habitTitle}%`)
              .eq("active", true)
              .limit(1)
              .maybeSingle();
            if (foundHab) {
              habitId = foundHab.id;
              habitTitle = foundHab.name;
            }
          }
          if (!habitId) throw new Error("No se encontró el hábito a completar.");
          const { data, error } = await supabase
            .from("habit_logs")
            .upsert({ habit_id: habitId, log_date: todayDate, completed: true }, { onConflict: "habit_id,log_date" })
            .select("*")
            .single();
          if (error) throw error;
          executed.push({ type: "complete_habit", table: "habit_logs", record: { ...data, name: habitTitle } });
        } else if (action.type === "create_habit") {
          const name = (action.habit_name ?? action.title ?? action.content ?? "").trim();
          if (!name) throw new Error("Falta habit_name.");
          const { data, error } = await supabase
            .from("habits")
            .insert({
              name,
              icon: (action.icon ?? "✅").trim() || "✅",
              target_per_week: action.target_per_week ? Number(action.target_per_week) : 7,
              active: true,
            })
            .select("*")
            .single();
          if (error) throw error;
          executed.push({ type: "create_habit", table: "habits", record: data });
        } else if (action.type === "running_rpe") {
          const rpeText = (action.rpe_notes ?? "").trim() || effectiveRawText;
          const rawCad = Number(action.avg_cadence);
          const normalizedCad = Number.isFinite(rawCad) && rawCad > 0 ? (rawCad < 120 ? Math.round(rawCad * 2) : Math.round(rawCad)) : null;
          const { data: latestRun, error: fetchError } = await supabase
            .from("running_activities")
            .select("id, name, activity_date, rpe_notes, avg_cadence")
            .order("activity_date", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (fetchError) throw fetchError;

          if (latestRun) {
            const updFields: Record<string, unknown> = {};
            if (action.rpe_notes?.trim() || !normalizedCad) {
              updFields.rpe_notes = latestRun.rpe_notes ? `${latestRun.rpe_notes}\n• ${rpeText}` : rpeText;
            }
            if (normalizedCad) updFields.avg_cadence = normalizedCad;
            const { data: updatedRun, error: updateError } = await supabase
              .from("running_activities")
              .update(updFields)
              .eq("id", latestRun.id)
              .select("id, name, activity_date, rpe_notes, avg_cadence")
              .single();
            if (updateError) throw updateError;
            executed.push({ type: "running_rpe", table: "running_activities", record: updatedRun });
          } else {
            const { data: fallbackNote, error: fallbackError } = await supabase
              .from("inbox_notes")
              .insert({ content: `[Sensación entreno] ${rpeText}`, category: "running", done: false })
              .select("id, content, category")
              .single();
            if (fallbackError) throw fallbackError;
            executed.push({ type: "running_rpe", table: "inbox_notes", fallback: true, record: fallbackNote });
          }
        } else if (action.type === "log_run") {
          const distanceKm = Number(action.distance_km);
          const durationMin = Number(action.duration_min_run || action.duration_min);
          if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(durationMin) || durationMin <= 0) {
            throw new Error("Falta distancia o duración válida para registrar carrera.");
          }
          const runDateYmd = action.date_local && /^\d{4}-\d{2}-\d{2}$/.test(action.date_local)
            ? action.date_local
            : formatNowInTimezone(timezone).todayDate;
          const actIso = localDateTimeToUtcIso(runDateYmd, "19:00", timezone) || new Date().toISOString();
          const movingTimeSec = Math.round(durationMin * 60);
          const avgPaceSecKm = Number((movingTimeSec / distanceKm).toFixed(2));
          const extId = `chat_${runDateYmd}_${Math.round(distanceKm * 100)}_${movingTimeSec}`;
          const rawCad = Number(action.avg_cadence);
          const normalizedCad = Number.isFinite(rawCad) && rawCad > 0 ? (rawCad < 120 ? Math.round(rawCad * 2) : Math.round(rawCad)) : null;
          const { data: savedRun, error: runErr } = await supabase
            .from("running_activities")
            .upsert(
              {
                external_id: extId,
                source: "manual",
                name: (action.name ?? "").trim() || "Carrera registrada por chat",
                activity_date: actIso,
                distance_km: Number(distanceKm.toFixed(3)),
                moving_time_sec: movingTimeSec,
                avg_pace_sec_km: avgPaceSecKm,
                avg_hr: action.avg_hr ? Number(action.avg_hr) : null,
                avg_cadence: normalizedCad,
                rpe_notes: action.rpe_notes?.trim() || null,
              },
              { onConflict: "external_id" },
            )
            .select("id, name, distance_km, avg_pace_sec_km, avg_cadence")
            .single();
          if (runErr) throw runErr;
          await supabase
            .from("training_plan")
            .update({ status: "completed" })
            .eq("planned_date", runDateYmd)
            .in("status", ["planned", "adapted"]);
          executed.push({ type: "log_run", table: "running_activities", record: savedRun });
        } else if (action.type === "update_training_plan") {
          const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          let planId = (action.plan_id ?? "").trim();
          if (!planId || !uuidRe.test(planId)) {
            const { data: nextPlans } = await supabase
              .from("training_plan")
              .select("id")
              .in_("status", ["planned", "adapted"])
              .order("planned_date", { ascending: true })
              .limit(1);
            if (nextPlans?.[0]?.id) planId = String(nextPlans[0].id);
          }
          if (!planId) throw new Error("No encontré la sesión de entreno a modificar.");
          const upd: Record<string, unknown> = {};
          if (action.date_local && /^\d{4}-\d{2}-\d{2}$/.test(action.date_local)) {
            upd.planned_date = action.date_local;
          }
          if (action.status && ["planned", "completed", "skipped", "adapted"].includes(action.status)) {
            upd.status = action.status;
          }
          if (Object.keys(upd).length === 0) throw new Error("Sin cambios válidos en el entreno.");
          const { data: updPlan, error: planErr } = await supabase
            .from("training_plan")
            .update(upd)
            .eq("id", planId)
            .select("id, planned_date, session_type, status")
            .single();
          if (planErr) throw planErr;
          executed.push({ type: "update_training_plan", table: "training_plan", record: updPlan });
        }
      } catch (err) {
        errors.push({ action, error: formatError(err) });
      }
    }),
  );

  const chatSource = mode === "ios_shortcut" || mode === "share_sheet" ? mode : "pwa";
  try {
    if (!conversationId) {
      const derivedTitle = (effectiveRawText || "Nueva conversación").replace(/\s+/g, " ").trim().slice(0, 48) || "Nueva conversación";
      const { data: newConv } = await supabase
        .from("chat_conversations")
        .insert({ title: derivedTitle })
        .select("id, title")
        .maybeSingle();
      if (newConv?.id) {
        conversationId = String(newConv.id);
        conversationTitle = String(newConv.title || derivedTitle);
      }
    } else {
      await supabase
        .from("chat_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);
    }

    const msgRows = [
      {
        ...(conversationId ? { conversation_id: conversationId } : {}),
        role: "user",
        content: effectiveRawText || "Nota de voz",
        executed: [],
        source: chatSource,
      },
      {
        ...(conversationId ? { conversation_id: conversationId } : {}),
        role: "assistant",
        content: classified.reply || "Listo.",
        executed,
        source: chatSource,
      },
    ];
    const { error: msgErr } = await supabase.from("chat_messages").insert(msgRows);
    if (msgErr && conversationId && isMissingSchemaError(msgErr)) {
      await supabase.from("chat_messages").insert([
        { role: "user", content: effectiveRawText || "Nota de voz", executed: [], source: chatSource },
        { role: "assistant", content: classified.reply || "Listo.", executed, source: chatSource },
      ]);
    }
  } catch {
    // Do not fail assistant response if chat_messages insert fails
  }

  return jsonResponse({
    ok: errors.length === 0 || executed.length > 0,
    conversation_id: conversationId || null,
    conversation_title: conversationTitle || null,
    transcript: classified.transcript || null,
    reply: classified.reply,
    spoken_reply: stripMarkdownForSpeech(classified.reply),
    summary: classified.reply,
    model_used: modelUsed,
    auto_route: autoRoute,
    follow_ups: (classified.follow_ups || []).slice(0, 2),
    executed,
    errors,
  });
});
