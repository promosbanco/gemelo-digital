import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const EDGE_VERSION = "v6.1";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ios-shortcut-secret, x-apple-health-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_FAST_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3-flash-preview",
];

const GEMINI_SMART_MODELS = [
  "gemini-3-flash-preview",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

const GEMINI_MODELS = GEMINI_FAST_MODELS;

type GeminiModelMode = "auto" | "fast" | "pro";
type GeminiAutoRoute = "auto-fast" | "auto-smart" | "fast" | "pro";

function selectGeminiAutoModels(
  modelMode: string | undefined,
  opts: { text?: string; hasAudio?: boolean; hasImage?: boolean } = {},
): { models: string[]; route: GeminiAutoRoute } {
  const mode = (modelMode || "auto").toLowerCase().trim() as GeminiModelMode;
  if (mode === "fast") return { models: GEMINI_FAST_MODELS, route: "fast" };
  if (mode === "pro") return { models: GEMINI_SMART_MODELS, route: "pro" };

  const txt = (opts.text || "").toLowerCase();
  const isComplex =
    Boolean(opts.hasAudio || opts.hasImage) ||
    txt.length > 140 ||
    /\b(plan|estrategia|analiza|compara|briefing|chollos?|entrenamiento|san silvestre|resumen|resume|explica|por qu[eé])\b/.test(txt);

  return isComplex
    ? { models: GEMINI_SMART_MODELS, route: "auto-smart" }
    : { models: GEMINI_FAST_MODELS, route: "auto-fast" };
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

const CHOLLOMETRO_CATEGORY_SLUGS: Record<string, string> = {
  electronica: "electronica",
  tecnologia: "electronica",
  informatica: "electronica",
  telefonia: "telefonia",
  moviles: "telefonia",
  videojuegos: "videojuegos",
  gaming: "videojuegos",
  moda: "moda-y-accesorios",
  deportes: "moda-y-accesorios",
  zapatillas: "moda-y-accesorios",
  viajes: "viajes-y-ocio",
  ocio: "viajes-y-ocio",
  hogar: "jardin-y-bricolaje",
  jardin: "jardin-y-bricolaje",
  bricolaje: "jardin-y-bricolaje",
};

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
    | "create_habit";
  event_id?: string;
  note_id?: string;
  memory_id?: string;
  habit_id?: string;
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

function buildNext10DaysReference(timezone: string): string[] {
  const { todayDate } = formatNowInTimezone(timezone);
  const out: string[] = [];
  for (let i = 0; i <= 10; i += 1) {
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
): { dateYmd: string | null; timeHm: string | null } {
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
    /\b(a\s+las?|sobre\s+las?|las?)\s+(una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veintiuna|veintiuno|veintidos|veintitres)\b/g,
    (_m, prefix: string, w: string) => `${prefix} ${wordNums[w] || w}`,
  );

  let timeHm: string | null = null;

  const explicitColon = /\b(?:a\s+las?\s+|las?\s+|sobre\s+las?\s+)?([01]?\d|2[0-3]):([0-5]\d)\s*(?:h|hs|horas)?(?:\s+(?:de\s+la\s+|del\s+)(manana|tarde|noche|madrugada|mediodia))?/i.exec(lower);
  const spokenMatch = /\b(?:a\s+las?\s+|sobre\s+las?\s+|a\s+la\s+)(\d{1,2})(?:\s+(y\s+media|y\s+cuarto|menos\s+cuarto))?(?:\s*(?:h|hs|horas|en\s+punto))?(?:\s+(?:de\s+la\s+|del\s+)(manana|tarde|noche|madrugada|mediodia))?\b/i.exec(lower);

  let hour: number | null = null;
  let minute = 0;
  let period: string | undefined;

  if (explicitColon) {
    hour = Number(explicitColon[1]);
    minute = Number(explicitColon[2]);
    period = explicitColon[3];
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
  } else if (/\bmediodia\b/.test(lower)) {
    hour = 12;
    minute = 0;
  } else if (/\bmedianoche\b/.test(lower)) {
    hour = 0;
    minute = 0;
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

  let dateYmd: string | null = null;
  const { todayDate } = formatNowInTimezone(timezone);
  const [curYear, curMonth, curDay] = todayDate.split("-").map(Number);
  const pad2 = (n: number) => String(n).padStart(2, "0");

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

  const explicitMonthMatch = /\b(?:el\s+)?(\d{1,2})\s+de\s+(enero|ene|febrero|feb|marzo|mar|abril|abr|mayo|may|junio|jun|julio|jul|agosto|ago|septiembre|setiembre|sep|sept|octubre|oct|noviembre|nov|diciembre|dic)(?:\s+de\s+(\d{4}))?\b/.exec(lower);
  const slashDateMatch = /\b(?:el\s+)?(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/.exec(lower);
  const dayOfMonthMatch = /\bel\s+dia\s+(\d{1,2})\b/.exec(lower);

  if (/\bpasado\s+manana\b/.test(lower)) {
    dateYmd = addDaysYmd(todayDate, 2);
  } else if (/\bmanana\b/.test(lower) && !/\bde\s+la\s+manana\b/.test(lower)) {
    dateYmd = addDaysYmd(todayDate, 1);
  } else if (/\bhoy\b/.test(lower)) {
    dateYmd = todayDate;
  } else if (explicitMonthMatch) {
    const dNum = Number(explicitMonthMatch[1]);
    const mNum = monthNames[explicitMonthMatch[2]];
    let yNum = explicitMonthMatch[3] ? Number(explicitMonthMatch[3]) : curYear;
    if (!explicitMonthMatch[3] && mNum < curMonth && curMonth - mNum > 2) yNum += 1;
    if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
      dateYmd = `${yNum}-${pad2(mNum)}-${pad2(dNum)}`;
    }
  } else if (slashDateMatch) {
    const dNum = Number(slashDateMatch[1]);
    const mNum = Number(slashDateMatch[2]);
    let yNum = slashDateMatch[3] ? Number(slashDateMatch[3]) : curYear;
    if (yNum < 100) yNum += 2000;
    if (!slashDateMatch[3] && mNum < curMonth && curMonth - mNum > 2) yNum += 1;
    if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
      dateYmd = `${yNum}-${pad2(mNum)}-${pad2(dNum)}`;
    }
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
    const wdMatch = /\b(?:(el|este|proximo)\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.exec(lower);
    if (wdMatch) {
      const qualifier = wdMatch[1] || "";
      const targetDow = weekdayMap[wdMatch[2]];
      const startOffset = qualifier === "este" ? 0 : 1;
      for (let i = startOffset; i <= 7; i += 1) {
        const candYmd = addDaysYmd(todayDate, i);
        const noonIso = localDateTimeToUtcIso(candYmd, "12:00", timezone);
        if (noonIso && new Date(noonIso).getUTCDay() === targetDow) {
          dateYmd = candYmd;
          break;
        }
      }
    }
  }

  return { dateYmd, timeHm };
}

function resolveEventDateTime(params: {
  dateLocal?: string;
  timeLocal?: string;
  isoInput?: string;
  rawText: string;
  timezone: string;
  defaultHoursAhead?: number;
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

  // Si el texto del usuario especifica explícitamente fecha o hora en español, manda siempre sobre posibles derivas del modelo.
  if (spanish.dateYmd) {
    dateYmd = spanish.dateYmd;
  }
  if (spanish.timeHm) {
    timeHm = spanish.timeHm;
  }

  if (!dateYmd) {
    if (timeHm) {
      dateYmd = timeHm > nowParts.hm ? nowParts.ymd : addDaysYmd(nowParts.ymd, 1);
    } else {
      const future = new Date(Date.now() + (params.defaultHoursAhead ?? 24) * 3600 * 1000);
      const fp = getLocalPartsInTimezone(future, timezone);
      dateYmd = fp.ymd;
      timeHm = fp.hm;
    }
  }

  if (!timeHm) {
    timeHm = "10:00";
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
}): Promise<{ data: T; modelUsed: string }> {
  const modelList = params.models && params.models.length > 0 ? params.models : GEMINI_FAST_MODELS;
  let lastError = "Sin respuesta de Gemini";
  for (let mIdx = 0; mIdx < modelList.length; mIdx += 1) {
    const model = modelList[mIdx];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.geminiApiKey)}`;
    const perModelTimeout = Math.min(params.timeoutMs ?? 8000, Math.max(6000, (params.timeoutMs ?? 8000) - mIdx * 500));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), perModelTimeout);

      try {
        const generationConfig: Record<string, unknown> = {
          temperature: params.temperature ?? 0.2,
          maxOutputTokens: params.maxOutputTokens ?? 1024,
          responseMimeType: "application/json",
          responseSchema: params.schema,
        };
        if (model.includes("flash-lite") || model.includes("3-flash-preview")) {
          generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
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
  const yesterdayIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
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

  const pulled = await pullGoogleCalendarEvents(1, 30);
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
    .gte("event_date", yesterdayIso);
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

  const seenGoogleIds = new Set<string>();
  let pulledCount = 0;
  let updatedCount = 0;

  for (const gEv of pulled.events) {
    if (!gEv.eventId || !gEv.startIso) continue;
    const gId = String(gEv.eventId);
    seenGoogleIds.add(gId);
    const cleanTitle = String(gEv.title || "(Sin título)").trim();
    const cleanNotes = String(gEv.description || "").trim() || null;
    const startIso = new Date(gEv.startIso).toISOString();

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
    if (!seenGoogleIds.has(gId) && Date.parse(localRow.event_date) >= nowMs - 3600 * 1000) {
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
  const in14DaysIso = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
  const habitLookbackDate = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  const [
    agendaRes,
    notesRes,
    pricesRes,
    cryptoRes,
    runsRes,
    planRes,
    dealsRes,
    memoryRes,
    habitsRes,
    habitLogsRes,
    healthRes,
    cryptoDigestRes,
  ] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("id, title, event_date, notes")
      .gte("event_date", startWindowIso)
      .lte("event_date", in14DaysIso)
      .order("event_date", { ascending: true })
      .limit(12),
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
      .select("planned_date, session_type, description, target_distance_km, target_pace, status")
      .gte("planned_date", todayDate)
      .order("planned_date", { ascending: true })
      .limit(6),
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
      .from("habits")
      .select("id, name, target_per_week")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .limit(12),
    supabase
      .from("habit_logs")
      .select("habit_id, log_date")
      .eq("completed", true)
      .gte("log_date", habitLookbackDate)
      .order("log_date", { ascending: false })
      .limit(50),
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
  const shoppingList = rawNotes
    .filter((n) => Boolean(n.is_shopping))
    .map((n) => ({ id: n.id, content: String(n.content || "").slice(0, 80) }));
  const pendingTasks = rawNotes
    .filter((n) => !n.is_shopping)
    .map((n) => ({
      id: n.id,
      content: String(n.content || "").slice(0, 120),
      ...(n.priority && n.priority !== "normal" ? { priority: n.priority } : {}),
      ...(n.project && n.project !== "personal" ? { project: n.project } : {}),
      ...(n.due_date ? { due_date: n.due_date } : {}),
      ...(n.recurrence ? { recurrence: n.recurrence } : {}),
      ...(n.remind_at ? { remind_at: n.remind_at } : {}),
    }));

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

  const logsByHabit = new Map<string, string[]>();
  if (!habitLogsRes.error) {
    for (const lg of habitLogsRes.data ?? []) {
      const hid = String(lg.habit_id);
      const arr = logsByHabit.get(hid) ?? [];
      arr.push(String(lg.log_date));
      logsByHabit.set(hid, arr);
    }
  }

  const habitsSummary = habitsRes.error
    ? []
    : (habitsRes.data ?? []).map((h) => {
        const dates = logsByHabit.get(String(h.id)) ?? [];
        return {
          id: h.id,
          name: h.name,
          done_today: dates.includes(todayDate),
          logs_7d: dates.length,
        };
      });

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
  if (upcomingEvents.length) out.upcoming_14d_events = upcomingEvents;
  if (pendingTasks.length) out.pending_notes = pendingTasks;
  if (shoppingList.length) out.shopping_list = shoppingList;
  if (!memoryRes.error && (memoryRes.data ?? []).length) out.twin_memory = memoryRes.data;
  if (habitsSummary.length) out.habits_today = habitsSummary;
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
      description: "Respuesta concisa, directa e inteligente en español (2-4 frases o bullets cortos salvo que pida detalle).",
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
              "shopping_item",
              "complete_habit",
              "create_habit",
            ],
          },
          event_id: { type: "STRING", description: "UUID del evento si pide editar o borrar una cita existente." },
          note_id: { type: "STRING", description: "UUID de la nota/tarea/compra si pide marcarla como hecha." },
          memory_id: { type: "STRING", description: "UUID del recuerdo en twin_memory si pide borrarlo." },
          habit_id: { type: "STRING", description: "UUID del hábito si pide registrarlo hoy." },
          title: { type: "STRING" },
          date_local: { type: "STRING", description: "Fecha local exacta YYYY-MM-DD según la tabla de próximos 10 días." },
          time_local: { type: "STRING", description: "Hora local exacta 24h HH:MM (ej. 17:30, 09:00). NUNCA uses la hora actual salvo que diga 'ahora'." },
          event_date: { type: "STRING", description: "ISO-8601 con offset local (ej. 2026-12-05T17:30:00+01:00)." },
          duration_min: { type: "NUMBER" },
          notes: { type: "STRING" },
          product_name: { type: "STRING", description: "Producto o categoría para vigilar en Chollómetro." },
          target_price: { type: "NUMBER", description: "Precio máximo opcional en €." },
          category: { type: "STRING" },
          min_temp: { type: "NUMBER", description: "Temperatura mínima Chollómetro (default 100)." },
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
  const calendarRef = buildNext10DaysReference(params.timezone);

  const systemPrompt = [
    "Eres el Gemelo Digital de Miguel (Gemini). Respondes SIEMPRE en español, directo al dato, con MÁXIMA CONCISIÓN.",
    `Ahora: ${isoLocal} (${weekday}), ${params.timezone}.`,
    `Calendario 10d: ${calendarRef.join(" | ")}`,
    `Contexto JSON de Miguel:\n${JSON.stringify(params.contextData)}`,
    "",
    "REGLA DE ORO DE CONCISIÓN:",
    "- Responde en 1–3 frases cortas o 2–4 bullets muy breves. Dato concreto primero.",
    "- PROHIBIDO el relleno ('¡Claro!', 'Por supuesto', 'Con gusto', 'Aquí tienes', repetir la pregunta).",
    "- Usa 'follow_ups' con 0–2 chips de 2–4 palabras solo si aportan valor real.",
    "- Entiende referencias implícitas del historial ('cámbialo a las 7', 'bórralo', '¿y el domingo?').",
    "- Usa 'twin_memory' para datos personales y guárdalos cuando diga 'recuerda que...' o datos clave.",
    "- Si pregunta por crypto, X/Twitter, RealAlphaWhale o RoyalKane_X, usa 'latest_crypto_x_digest' del contexto.",
    "- Si envía una IMAGEN: si es captura de Apple Fitness/Strava/Garmin, extrae distancia, duración, fecha y FC y emite 'log_run'; si es un ticket/reserva/cartel, emite 'agenda_event' o 'inbox_note'; si es un producto o precio, propón o crea 'price_radar'.",
    "",
    "REGLA CRÍTICA DE FECHAS Y HORAS:",
    "- En 'agenda_event', 'update_agenda_event' o 'inbox_note', RELLENA SIEMPRE `date_local` ('YYYY-MM-DD') y `time_local` ('HH:MM' 24h), además de `event_date` con offset local. NUNCA uses la hora actual salvo que diga 'ahora'.",
    "",
    "Acciones disponibles:",
    "- 'agenda_event' / 'update_agenda_event' / 'delete_agenda_event' (usa 'id' exacto).",
    "- 'inbox_note' (priority, due_date YYYY-MM-DD, project, recurrence, remind_date_local, remind_time_local).",
    "- 'shopping_item' (`items`: string[]), 'complete_note' (`note_id`).",
    "- 'save_memory' (`topic`, `content`, `category`, `pinned`), 'delete_memory' (`memory_id`).",
    "- 'complete_habit' / 'create_habit', 'price_radar', 'crypto_alert', 'running_rpe', 'log_run'.",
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
    temperature: 0.2,
    maxOutputTokens: route === "auto-smart" || route === "pro" ? 1600 : 1024,
    timeoutMs: route === "auto-smart" || route === "pro" ? 16000 : 9000,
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
      today_events: (context.today_events as unknown[]).length,
      pending_notes: (context.pending_notes as unknown[]).length,
      watched_deals: (context.watched_deals as unknown[]).length,
    },
  };
}

// ============================================================================
// RADAR MULTI-WEB DE CHOLLOS (13+ WEBS ESPAÑOLAS + SINÓNIMOS + ANÁLISIS IA)
// ============================================================================
interface DealFeedSpec {
  url: string;
  source: string;
  category: string;
  kind: "chollometro" | "editorial";
}

const MULTI_WEB_DEAL_FEEDS: DealFeedSpec[] = [
  { url: "https://www.chollometro.com/rss/subiendo", source: "Chollómetro", category: "todas", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/nuevos", source: "Chollómetro", category: "todas", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/categorias/electronica", source: "Chollómetro", category: "electronica", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/categorias/telefonia", source: "Chollómetro", category: "telefonia", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/categorias/videojuegos", source: "Chollómetro", category: "videojuegos", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/categorias/moda-y-accesorios", source: "Chollómetro", category: "moda", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/categorias/viajes-y-ocio", source: "Chollómetro", category: "viajes", kind: "chollometro" },
  { url: "https://www.chollometro.com/rss/categorias/hogar-y-jardin", source: "Chollómetro", category: "hogar", kind: "chollometro" },
  { url: "https://www.blogdechollos.com/feed/", source: "Blogdechollos", category: "todas", kind: "editorial" },
  { url: "https://www.ofertaman.com/feeds/posts/default?alt=rss", source: "Ofertaman", category: "electronica", kind: "editorial" },
  { url: "https://www.cholloblog.com/feed/", source: "Cholloblog", category: "todas", kind: "editorial" },
  { url: "https://www.ofertitas.es/feed/", source: "Ofertitas", category: "todas", kind: "editorial" },
  { url: "https://www.compradiccion.com/feedburner.xml", source: "Compradicción", category: "todas", kind: "editorial" },
  { url: "https://www.nolodejesescapar.com/feed/", source: "NoLoDejesEscapar", category: "todas", kind: "editorial" },
  { url: "https://www.chollosdiarios.com/feed/", source: "ChollosDiarios", category: "todas", kind: "editorial" },
  { url: "https://www.cazachollos.com/feed/", source: "CazaChollos", category: "todas", kind: "editorial" },
  { url: "https://www.xataka.com/categoria/seleccion/rss2.xml", source: "Xataka Selección", category: "electronica", kind: "editorial" },
  { url: "https://www.xatakahome.com/categoria/seleccion/rss2.xml", source: "Xataka Home", category: "hogar", kind: "editorial" },
  { url: "https://www.applesfera.com/categoria/seleccion/rss2.xml", source: "Applesfera", category: "telefonia", kind: "editorial" },
  { url: "https://www.vidaextra.com/categoria/seleccion/rss2.xml", source: "VidaExtra", category: "videojuegos", kind: "editorial" },
  { url: "https://www.3djuegos.com/categoria/seleccion/rss2.xml", source: "3DJuegos", category: "videojuegos", kind: "editorial" },
  { url: "https://www.directoalpaladar.com/categoria/seleccion/rss2.xml", source: "Directo al Paladar", category: "hogar", kind: "editorial" },
];

const KNOWN_DEAL_STORES = [
  "Amazon", "MediaMarkt", "PcComponentes", "El Corte Inglés", "Miravia", "AliExpress",
  "Decathlon", "Carrefour", "Fnac", "Nike", "Adidas", "Asics", "Lidl", "Leroy Merlin",
  "Ikea", "Coolmod", "Samsung", "Apple", "Xiaomi", "Zalando", "Sprinter", "Deporvillage",
];

const DEAL_SYNONYMS: Record<string, string[]> = {
  television: ["tv", "televisor", "smart", "oled", "qled", "miniled", "samsung", "lg", "hisense", "tcl", "philips", "sony", "pulgadas"],
  tv: ["television", "televisor", "oled", "qled", "miniled", "smart"],
  tele: ["television", "tv", "televisor", "oled", "qled"],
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

function expandQueryTokens(query: string): Set<string> {
  const base = tokenizeClean(query);
  const out = new Set<string>(base);
  for (const tok of base) {
    const syns = DEAL_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) {
        for (const sub of tokenizeClean(s)) out.add(sub);
      }
    }
  }
  return out;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : "";
}

function parsePriceToNumber(raw: string | null): number | null {
  if (!raw) return null;
  const m = raw.replace(/\xa0/g, " ").match(/(\d[\d.,]*)/);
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

function extractPriceFromText(text: string): { price: number | null; priceText: string | null } {
  const clean = decodeXmlEntities(text.replace(/<[^>]+>/g, " "));
  const re = /(?:por|desde|solo|a|precio|ahora)?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(clean)) !== null) {
    const val = parsePriceToNumber(match[1]);
    if (val !== null && val >= 1) {
      const txt = Number.isInteger(val) ? `${val} €` : `${val.toFixed(2)} €`;
      return { price: val, priceText: txt };
    }
  }
  return { price: null, priceText: null };
}

function detectStoreFromText(text: string): string | null {
  const low = stripAccentsLower(text);
  for (const st of KNOWN_DEAL_STORES) {
    if (low.includes(stripAccentsLower(st))) return st;
  }
  return null;
}

function parseChollometroRss(xml: string): ChollometroDeal[] {
  const items: ChollometroDeal[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  for (const rawItem of itemMatches) {
    const rawTitle = extractTag(rawItem, "title");
    const link = extractTag(rawItem, "link");
    const guid = (extractTag(rawItem, "guid") || link).trim();
    if (!rawTitle || !link) continue;

    let temp = 0;
    let cleanTitle = rawTitle;
    const tempMatch = rawTitle.match(/^(-?\d+)\s*°\s*-\s*(.+)$/);
    if (tempMatch) {
      temp = Number(tempMatch[1]) || 0;
      cleanTitle = tempMatch[2].trim();
    }

    const merchantMatch = rawItem.match(/<pepper:merchant\b([^>]*)\/?\s*>/i);
    let store: string | null = null;
    let priceText: string | null = null;
    if (merchantMatch) {
      const attrs = merchantMatch[1];
      const nameM = attrs.match(/\bname="([^"]*)"/i);
      const priceM = attrs.match(/\bprice="([^"]*)"/i);
      if (nameM) store = decodeXmlEntities(nameM[1]) || null;
      if (priceM) priceText = decodeXmlEntities(priceM[1]) || null;
    }

    const category = extractTag(rawItem, "category") || null;
    const pubDate = extractTag(rawItem, "pubDate") || null;
    const thumbMatch = rawItem.match(/<media:thumbnail[^>]*\burl="([^"]+)"/i);
    const imageUrl = thumbMatch ? decodeXmlEntities(thumbMatch[1]) : null;
    let priceNum = parsePriceToNumber(priceText);
    if (priceNum === null) {
      const ext = extractPriceFromText(cleanTitle);
      if (ext.price !== null) {
        priceNum = ext.price;
        if (!priceText) priceText = ext.priceText;
      }
    }

    let publishedIso: string | null = null;
    if (pubDate) {
      const ts = Date.parse(pubDate);
      if (!Number.isNaN(ts)) publishedIso = new Date(ts).toISOString();
    }

    items.push({
      guid,
      title: cleanTitle,
      link,
      price: priceNum,
      price_text: priceText,
      store: store ? `${store} · Chollómetro` : "Chollómetro",
      source_site: "Chollómetro",
      is_editorial: false,
      category,
      temperature: temp,
      image_url: imageUrl,
      published_at: publishedIso,
    });
  }
  return items;
}

function parseGenericDealFeed(xml: string, sourceName: string, defaultCategory: string): ChollometroDeal[] {
  const items: ChollometroDeal[] = [];
  const rssBlocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const atomBlocks = rssBlocks.length === 0 ? (xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? []) : [];
  const blocks = rssBlocks.length > 0 ? rssBlocks : atomBlocks;
  const isAtom = rssBlocks.length === 0;

  for (const raw of blocks) {
    const title = extractTag(raw, "title");
    let link = "";
    if (isAtom) {
      const altMatch = raw.match(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/i) ||
        raw.match(/<link[^>]+href=["']([^"']+)["']/i);
      link = altMatch ? decodeXmlEntities(altMatch[1]) : extractTag(raw, "link");
    } else {
      link = extractTag(raw, "link");
    }
    const guidRaw = extractTag(raw, isAtom ? "id" : "guid") || link;
    if (!title || !link) continue;

    const descRaw = extractTag(raw, "content:encoded") || extractTag(raw, "content") || extractTag(raw, "description") || extractTag(raw, "summary");
    const pubDate = extractTag(raw, isAtom ? "published" : "pubDate") || extractTag(raw, "updated") || null;
    const cat = extractTag(raw, "category") || (defaultCategory !== "todas" ? defaultCategory : null);

    let imageUrl: string | null = null;
    const mediaM = raw.match(/<(?:media:thumbnail|media:content|enclosure)[^>]+url=["']([^"']+)["']/i);
    if (mediaM) {
      imageUrl = decodeXmlEntities(mediaM[1]);
    } else if (descRaw) {
      const imgM = descRaw.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (imgM) imageUrl = decodeXmlEntities(imgM[1]);
    }

    const { price, priceText } = extractPriceFromText(`${title} ${descRaw.slice(0, 400)}`);
    const detectedStore = detectStoreFromText(`${title} ${descRaw.slice(0, 300)}`);
    const storeLabel = detectedStore ? `${detectedStore} · ${sourceName}` : sourceName;

    let publishedIso: string | null = null;
    if (pubDate) {
      const ts = Date.parse(pubDate);
      if (!Number.isNaN(ts)) publishedIso = new Date(ts).toISOString();
    }

    const low = stripAccentsLower(title);
    const score = /(minimo|chollazo|descuentazo|mitad de precio|50%|60%|70%)/.test(low) ? 120 : 95;

    items.push({
      guid: `${sourceName.toLowerCase()}:${guidRaw.trim()}`,
      title,
      link,
      price,
      price_text: priceText,
      store: storeLabel,
      source_site: sourceName,
      is_editorial: true,
      category: cat,
      temperature: score,
      image_url: imageUrl,
      published_at: publishedIso,
    });
  }
  return items;
}

async function fetchMultiWebDeals(
  categories: string[],
  includeAll = false,
  maxFeeds = 10,
): Promise<{
  deals: ChollometroDeal[];
  sourcesScanned: string[];
}> {
  const catSet = new Set(categories.map((c) => c.toLowerCase().trim()).filter(Boolean));
  const prioritized = MULTI_WEB_DEAL_FEEDS.filter((f) => {
    if (includeAll || catSet.size === 0) return true;
    if (f.category === "todas") return true;
    return catSet.has(f.category);
  }).slice(0, maxFeeds);

  const sourcesOk = new Set<string>();
  const results = await Promise.allSettled(
    prioritized.map(async (feed) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3200);
      try {
        const res = await fetch(feed.url, {
          signal: ctrl.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
          },
        });
        if (!res.ok) return [] as ChollometroDeal[];
        const xml = await res.text();
        const parsed = feed.kind === "chollometro"
          ? parseChollometroRss(xml)
          : parseGenericDealFeed(xml, feed.source, feed.category);
        if (parsed.length > 0) sourcesOk.add(feed.source);
        return parsed;
      } catch {
        return [] as ChollometroDeal[];
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  const dedup = new Map<string, ChollometroDeal>();
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const deal of r.value) {
      const existing = dedup.get(deal.guid);
      if (!existing || deal.temperature > existing.temperature) {
        dedup.set(deal.guid, deal);
      }
    }
  }
  const sorted = Array.from(dedup.values()).sort((a, b) => {
    if (b.temperature !== a.temperature) return b.temperature - a.temperature;
    return String(b.published_at || "").localeCompare(String(a.published_at || ""));
  });
  return { deals: sorted, sourcesScanned: Array.from(sourcesOk).sort() };
}

function parseWatchMetadata(row: Record<string, unknown>): {
  id: string;
  query: string;
  category: string;
  max_price: number | null;
  min_temp: number;
} {
  let category = typeof row.category === "string" && row.category.trim() ? row.category.trim() : "todas";
  let minTemp = Number.isFinite(Number(row.min_temp)) ? Number(row.min_temp) : 100;
  const storeRaw = typeof row.store === "string" ? row.store : "";
  if (storeRaw.startsWith("chollometro:")) {
    const [catPart, tempPart] = storeRaw.replace("chollometro:", "").split("|");
    if (catPart && category === "todas") category = catPart;
    if (tempPart && !row.min_temp) minTemp = Number(tempPart) || 100;
  }
  const rawTarget = Number(row.target_price);
  const maxPrice = Number.isFinite(rawTarget) && rawTarget > 0 && rawTarget < 90000 ? rawTarget : null;
  return {
    id: String(row.id || ""),
    query: String(row.product_name || "").trim(),
    category,
    max_price: maxPrice,
    min_temp: minTemp,
  };
}

interface ScoredDeal {
  deal: ChollometroDeal;
  watchId: string;
  score: number;
}

function scoreDealsDeterministically(
  rawDeals: ChollometroDeal[],
  watches: Array<{ id: string; query: string; category: string; max_price: number | null; min_temp: number }>,
  browseHot: boolean,
): ScoredDeal[] {
  const results: ScoredDeal[] = [];
  const seen = new Set<string>();

  if (browseHot) {
    const targetCat = stripAccentsLower(watches[0]?.category || "todas");
    for (const deal of rawDeals) {
      if (targetCat && targetCat !== "todas") {
        const hayCat = stripAccentsLower(`${deal.category || ""} ${deal.title} ${deal.source_site}`);
        const catTokens = expandQueryTokens(targetCat);
        const catMatch = Array.from(catTokens).some((t) => hayCat.includes(t));
        if (!catMatch) continue;
      }
      if (seen.has(deal.guid)) continue;
      seen.add(deal.guid);
      const ageHours = deal.published_at
        ? Math.max(0, (Date.now() - Date.parse(deal.published_at)) / 3600000)
        : 24;
      const freshnessBoost = Math.max(0, 24 - Math.min(24, ageHours));
      const score = (deal.temperature || 50) + freshnessBoost;
      results.push({ deal, watchId: watches[0]?.id || "browse", score });
    }
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 20);
  }

  for (const w of watches) {
    const cleanQuery = stripAccentsLower(w.query);
    const baseTokens = tokenizeClean(w.query);
    const expandedTokens = expandQueryTokens(w.query);

    for (const deal of rawDeals) {
      if (w.max_price && deal.price && deal.price > w.max_price) continue;
      const hayNorm = stripAccentsLower(`${deal.title} ${deal.category || ""} ${deal.store || ""}`);
      const hayTokens = new Set(tokenizeClean(hayNorm));

      let score = 0;
      if (cleanQuery.length >= 3 && hayNorm.includes(cleanQuery)) {
        score += 120;
      }
      let baseHits = 0;
      for (const tok of baseTokens) {
        if (hayTokens.has(tok) || (tok.length >= 4 && hayNorm.includes(tok))) {
          baseHits += 1;
          score += 28;
        }
      }
      let synHits = 0;
      for (const tok of expandedTokens) {
        if (!baseTokens.includes(tok) && hayTokens.has(tok)) {
          synHits += 1;
          score += 10;
        }
      }

      const minRequiredBase = baseTokens.length <= 1 ? 1 : Math.min(2, baseTokens.length);
      const matched = score >= 120 || baseHits >= minRequiredBase || (baseHits >= 1 && synHits >= 1);
      if (!matched) continue;

      if (w.category && w.category !== "todas" && deal.category) {
        if (stripAccentsLower(deal.category).includes(stripAccentsLower(w.category))) {
          score += 10;
        }
      }
      score += Math.min(35, Math.max(0, Number(deal.temperature || 0)) / 15);
      if (seen.has(deal.guid)) continue;
      seen.add(deal.guid);
      results.push({ deal, watchId: w.id, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 20);
}

function dbRowToChollometroDeal(row: Record<string, unknown>): ChollometroDeal {
  const storeStr = String(row.store || "");
  const sourceSite = storeStr.includes("·")
    ? storeStr.split("·").pop()!.trim()
    : (storeStr || "Web");
  const isChollo = /choll[oó]metro/i.test(storeStr);
  return {
    guid: String(row.external_guid || row.url || row.id || ""),
    title: String(row.title || ""),
    link: String(row.url || ""),
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    price_text: row.price_text ? String(row.price_text) : null,
    store: storeStr || null,
    source_site: sourceSite,
    is_editorial: !isChollo,
    category: row.category ? String(row.category) : null,
    temperature: Number(row.temperature || 0),
    image_url: row.image_url ? String(row.image_url) : null,
    published_at: row.published_at ? String(row.published_at) : (row.found_at ? String(row.found_at) : null),
  };
}

async function scanDealsWithChollometro(params: {
  supabase: SupabaseClient;
  geminiApiKey: string;
  query?: string;
  category?: string;
  max_price?: number | null;
  min_temp?: number;
  browse_hot?: boolean;
  force_live?: boolean;
}): Promise<Record<string, unknown>> {
  let watches: Array<{ id: string; query: string; category: string; max_price: number | null; min_temp: number }> = [];

  if (params.browse_hot) {
    const cat = (params.category || "todas").trim();
    watches = [{
      id: "browse",
      query: cat === "todas" ? "Top chollos más calientes hoy en España" : `Mejores chollos de ${cat}`,
      category: cat,
      max_price: null,
      min_temp: 60,
    }];
  } else if (params.query && params.query.trim()) {
    watches = [{
      id: "instant",
      query: params.query.trim(),
      category: (params.category || "todas").trim(),
      max_price: params.max_price && params.max_price > 0 ? Number(params.max_price) : null,
      min_temp: Number.isFinite(Number(params.min_temp)) ? Number(params.min_temp) : 50,
    }];
  } else {
    const { data: rows, error } = await params.supabase
      .from("price_radar")
      .select("*")
      .eq("active", true)
      .limit(15);
    if (error) throw error;
    watches = (rows ?? []).map((r) => parseWatchMetadata(r as Record<string, unknown>)).filter((w) => w.query);
  }

  if (watches.length === 0) {
    return {
      ok: true,
      scanned_total: 0,
      sources_scanned: [],
      deals: [],
      tips: ["Añade un producto o categoría para rastrear, o toca cualquier categoría de arriba para ver los chollos de hoy."],
    };
  }

  // CAPA 1: Búsqueda instantánea determinista sobre índice en Supabase (deal_findings)
  let dbDeals: ChollometroDeal[] = [];
  let newestFoundAtMs = 0;
  try {
    const { data: cachedRows } = await params.supabase
      .from("deal_findings")
      .select("*")
      .order("found_at", { ascending: false })
      .limit(250);
    if (Array.isArray(cachedRows) && cachedRows.length > 0) {
      dbDeals = cachedRows.map((r) => dbRowToChollometroDeal(r as Record<string, unknown>));
      const ts = Date.parse(String(cachedRows[0].found_at || ""));
      if (!Number.isNaN(ts)) newestFoundAtMs = ts;
    }
  } catch {
    dbDeals = [];
  }

  let scored = scoreDealsDeterministically(dbDeals, watches, Boolean(params.browse_hot));
  const cacheAgeMin = newestFoundAtMs ? (Date.now() - newestFoundAtMs) / 60000 : 9999;
  const needLiveFetch =
    Boolean(params.force_live) ||
    dbDeals.length === 0 ||
    (Boolean(params.browse_hot) && (cacheAgeMin > 30 || scored.length < 6)) ||
    (!params.browse_hot && scored.length < 4);

  let rawDeals = dbDeals;
  let sourcesScanned = Array.from(new Set(dbDeals.map((d) => d.source_site).filter(Boolean))).sort();
  let cacheOnly = !needLiveFetch;

  if (needLiveFetch) {
    const categoriesToFetch = watches.map((w) => w.category).filter((c) => c && c !== "todas");
    const live = await fetchMultiWebDeals(categoriesToFetch, categoriesToFetch.length === 0, 10);
    const mergedMap = new Map<string, ChollometroDeal>();
    for (const d of live.deals) mergedMap.set(d.guid, d);
    for (const d of dbDeals) {
      if (!mergedMap.has(d.guid)) mergedMap.set(d.guid, d);
    }
    rawDeals = Array.from(mergedMap.values());
    if (live.sourcesScanned.length > 0) {
      sourcesScanned = live.sourcesScanned;
      cacheOnly = false;
    }

    // Cachear en deal_findings los más recientes en background/best-effort
    if (live.deals.length > 0) {
      const nowIso = new Date().toISOString();
      const toCache = live.deals.slice(0, 35).map((d) => ({
        radar_id: null,
        external_guid: d.guid,
        title: d.title,
        price: d.price,
        price_text: d.price_text,
        store: d.store,
        category: d.category,
        temperature: d.temperature,
        url: d.link,
        image_url: d.image_url,
        ai_verdict: `Detectado en ${d.source_site}${d.price_text ? ` · ${d.price_text}` : ""}`,
        is_hot: Boolean(d.temperature >= 140 || (d.is_editorial && d.temperature >= 120)),
        published_at: d.published_at,
        found_at: nowIso,
      }));
      try {
        await params.supabase.from("deal_findings").upsert(toCache, { onConflict: "external_guid", ignoreDuplicates: true });
      } catch {
        // Ignore if table doesn't exist yet
      }
    }

    scored = scoreDealsDeterministically(rawDeals, watches, Boolean(params.browse_hot));
  }

  const topDeals = scored.slice(0, params.browse_hot ? 12 : 8);

  // CAPA 2: Enriquecimiento IA opcional (máx 8-12 items, límite amplio de tokens y fallback silencioso)
  let marketSummary = "";
  let suggestedMaxPrice: number | null = null;
  let tips: string[] = [];
  let modelUsed = "";
  let aiDegraded = false;
  const aiByIdx = new Map<number, { deal_rating?: string; typical_price_est?: string; ai_verdict?: string }>();

  if (topDeals.length > 0 || Boolean(params.query)) {
    const compactForAi = topDeals.map((item, idx) => ({
      idx,
      title: item.deal.title.slice(0, 110),
      price: item.deal.price_text || (item.deal.price ? `${item.deal.price} €` : null),
      store: item.deal.store,
      temp: item.deal.temperature,
    }));

    const aiSchema = {
      type: "OBJECT",
      properties: {
        market_summary: {
          type: "STRING",
          description: "Resumen corto en español (1-2 frases): rango de precio normal en España y si merece la pena.",
        },
        suggested_max_price: {
          type: "NUMBER",
          description: "Precio objetivo recomendado en € para crear alerta.",
        },
        verdicts: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              idx: { type: "NUMBER" },
              deal_rating: { type: "STRING", enum: ["chollazo", "buen_precio", "correcto"] },
              typical_price_est: { type: "STRING" },
              ai_verdict: { type: "STRING" },
            },
            required: ["idx", "deal_rating", "ai_verdict"],
          },
        },
        tips: {
          type: "ARRAY",
          items: { type: "STRING" },
        },
      },
      required: ["market_summary", "verdicts"],
    };

    const prompt = topDeals.length > 0
      ? [
          params.browse_hot
            ? `Resume brevemente los mejores chollos de (${watches[0].query}) y evalúa cada idx en 1 frase corta.`
            : `Evalúa estas ofertas encontradas para "${watches.map((w) => w.query).join(", ")}" y da rango normal en España.`,
          JSON.stringify(compactForAi),
        ].join("\n")
      : `El usuario busca "${watches[0].query}" en España y hoy no hubo coincidencias exactas en RSS. Indica en 1-2 frases el rango habitual de precio y un suggested_max_price razonable en €.`;

    try {
      const { data: aiResult, modelUsed: used } = await callGeminiStructured<{
        market_summary?: string;
        suggested_max_price?: number;
        verdicts?: Array<{ idx: number; deal_rating?: string; typical_price_est?: string; ai_verdict?: string }>;
        tips?: string[];
      }>({
        geminiApiKey: params.geminiApiKey,
        systemPrompt: "Analista de precios en España. Responde conciso en JSON válido sin alargar textos.",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        schema: aiSchema,
        models: GEMINI_FAST_MODELS,
        temperature: 0.15,
        maxOutputTokens: 2500,
        timeoutMs: 7000,
      });
      marketSummary = aiResult.market_summary || "";
      suggestedMaxPrice = aiResult.suggested_max_price ?? null;
      tips = Array.isArray(aiResult.tips) ? aiResult.tips.slice(0, 2) : [];
      modelUsed = used;
      for (const v of aiResult.verdicts ?? []) {
        aiByIdx.set(Number(v.idx), v);
      }
    } catch {
      aiDegraded = true;
    }
  }

  const nowIso = new Date().toISOString();
  const matchedDeals: Array<Record<string, unknown>> = [];

  for (let i = 0; i < topDeals.length; i += 1) {
    const { deal, watchId } = topDeals[i];
    const watch = watches.find((w) => w.id === watchId) || watches[0];
    const aiInfo = aiByIdx.get(i);
    const isHot = Boolean(
      aiInfo?.deal_rating === "chollazo" ||
      deal.temperature >= 140 ||
      (deal.is_editorial && deal.temperature >= 120),
    );
    const isPersistedWatch = watch.id !== "instant" && watch.id !== "browse";
    const fallbackVerdict = `Detectado en ${deal.source_site}${deal.price_text ? ` · ${deal.price_text}` : ""}`;

    const dbRecord = {
      radar_id: isPersistedWatch ? watch.id : null,
      external_guid: deal.guid,
      title: deal.title,
      price: deal.price,
      price_text: deal.price_text,
      store: deal.store,
      category: deal.category,
      temperature: deal.temperature,
      url: deal.link,
      image_url: deal.image_url,
      ai_verdict: aiInfo?.ai_verdict || fallbackVerdict,
      is_hot: isHot,
      published_at: deal.published_at,
      found_at: nowIso,
    };

    matchedDeals.push({
      ...dbRecord,
      source_site: deal.source_site,
      deal_rating: aiInfo?.deal_rating || (isHot ? "chollazo" : "buen_precio"),
      typical_price_est: aiInfo?.typical_price_est || null,
    });

    if (isPersistedWatch) {
      try {
        await params.supabase.from("deal_findings").upsert(dbRecord, { onConflict: "external_guid" });
      } catch {
        // Ignore
      }
      await params.supabase
        .from("price_radar")
        .update({
          last_checked_at: nowIso,
          ...(deal.price ? { last_price: deal.price } : {}),
        })
        .eq("id", watch.id);
    }
  }

  for (const w of watches) {
    if (w.id !== "instant" && w.id !== "browse") {
      await params.supabase.from("price_radar").update({ last_checked_at: nowIso }).eq("id", w.id);
    }
  }

  return {
    ok: true,
    scanned_total: rawDeals.length,
    sources_scanned: sourcesScanned,
    market_summary: marketSummary,
    suggested_max_price: suggestedMaxPrice,
    deals: matchedDeals,
    tips,
    ai_degraded: aiDegraded,
    cache_only: cacheOnly,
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
      if (!cgId) return;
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
      eventId: googleEventId,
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

  const { data: updated, error: updErr } = await supabase
    .from("agenda_events")
    .update({
      title: nextTitle,
      event_date: nextStart.toISOString(),
      notes: nextNotes || null,
      synced_google_cal: googleSynced,
      google_event_id: googleEventId,
    })
    .eq("id", input.event_id)
    .select("*")
    .single();
  if (updErr) throw updErr;

  return { record: updated, google_synced: googleSynced, google_error: googleError };
}

async function insertPriceRadarCompat(
  supabase: SupabaseClient,
  input: { product_name: string; category?: string; target_price?: number | null; min_temp?: number; url?: string },
): Promise<Record<string, unknown>> {
  const cleanCat = (input.category || "todas").trim().toLowerCase() || "todas";
  const minTemp = Number.isFinite(Number(input.min_temp)) && Number(input.min_temp) >= 0
    ? Math.round(Number(input.min_temp))
    : 100;
  const targetPrice = input.target_price && Number.isFinite(Number(input.target_price)) && Number(input.target_price) > 0
    ? Number(input.target_price)
    : null;
  const fallbackUrl = input.url?.trim() ||
    `https://www.chollometro.com/search?q=${encodeURIComponent(input.product_name)}`;

  const fullPayload = {
    product_name: input.product_name,
    url: fallbackUrl,
    target_price: targetPrice ?? 99999,
    category: cleanCat,
    min_temp: minTemp,
    store: `chollometro:${cleanCat}|${minTemp}`,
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
      store: `chollometro:${cleanCat}|${minTemp}`,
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

  const [evRes, noteRes, memRes, habRes, runRes, priceRes, dealRes] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("id, title, event_date, notes")
      .or(`title.ilike.${pattern},notes.ilike.${pattern}`)
      .order("event_date", { ascending: false })
      .limit(8),
    supabase
      .from("inbox_notes")
      .select("id, content, category, priority, due_date, is_shopping, done")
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
      .from("habits")
      .select("id, name, icon, target_per_week")
      .ilike("name", pattern)
      .limit(6),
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
      kind: n.is_shopping ? "compra" : "tarea",
      tab: "agenda",
      id: n.id,
      title: n.content,
      subtitle: `${n.done ? "Completada" : "Pendiente"}${n.due_date ? " · " + n.due_date : ""}`,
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
  if (!habRes.error) {
    for (const h of habRes.data ?? []) {
      results.push({
        kind: "habito",
        tab: "agenda",
        id: h.id,
        title: `${h.icon || "✅"} ${h.name}`,
        subtitle: `${h.target_per_week || 7} días/semana`,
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

async function fetchJinaXStatusDetail(
  handle: string,
  tweetId: string,
): Promise<{ content: string; postedAt: string | null } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(`https://r.jina.ai/https://x.com/${encodeURIComponent(handle)}/status/${encodeURIComponent(tweetId)}`, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 GemeloDigital/6.1" },
    });
    if (!res.ok) return null;
    const md = await res.text();
    const pubMatch = md.match(/Published Time:\s*([^\n\r]+)/i);
    const postedAt = pubMatch && !Number.isNaN(Date.parse(pubMatch[1].trim()))
      ? new Date(pubMatch[1].trim()).toISOString()
      : null;
    const bodyMatch = md.match(/on X:\s*"([\s\S]*?)"\s*(?:\/\s*X|\n|$)/i)
      ?? md.match(/Markdown Content:\s*([\s\S]*?)(?:\n## Post\b|\n## Log in\b|$)/i);
    let content = (bodyMatch ? bodyMatch[1] : md)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, " $1 ")
      .replace(/\s+/g, " ")
      .trim();
    if (content.length < 15) return null;
    return { content: content.slice(0, 2200), postedAt };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTweetsFromJinaX(
  profile: { id: string; handle: string },
): Promise<CryptoXPostItem[]> {
  const handle = profile.handle.replace(/^@/, "").trim();
  const handleLower = handle.toLowerCase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  let md = "";
  try {
    const res = await fetch(`https://r.jina.ai/https://x.com/${encodeURIComponent(handle)}`, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 GemeloDigital/6.1" },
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

  const nowMs = Date.now();
  const cutoffMs = nowMs - CRYPTO_X_MAX_AGE_MS;
  const out: CryptoXPostItem[] = [];
  let expandedCount = 0;

  for (const block of rawBlocks.slice(0, 18)) {
    const isPinned = /^\*\s+Pinned\b/i.test(block);
    const statusMatch = block.match(/https?:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status\/(\d+)/i);
    const tweetId = statusMatch ? statusMatch[1] : "";
    const statusUrl = statusMatch ? statusMatch[0] : `https://x.com/${handle}`;

    const timeLinkMatch = block.match(/\[(\d+\s*[smhd]|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:,\s*\d{4})?)\]\(https?:\/\/(?:x|twitter)\.com\/[^)]+\)/i);
    let postedIso = timeLinkMatch ? parseXRelativeOrShortDate(timeLinkMatch[1], nowMs) : null;
    if (!postedIso) {
      const bareTimeMatch = block.match(/\b(\d+[smhd])\b/);
      if (bareTimeMatch) postedIso = parseXRelativeOrShortDate(bareTimeMatch[1], nowMs);
    }

    if (postedIso && Date.parse(postedIso) < cutoffMs) {
      continue;
    }
    if (isPinned && !postedIso) {
      // Un-dated pinned posts on X are frequently months/years old; skip unless clearly dated <= 7d
      continue;
    }

    let content = cleanJinaTweetBlock(block, handle);
    const needsExpand = Boolean(tweetId) && (/\bShow more\b/i.test(block) || !postedIso) && expandedCount < 3;
    if (needsExpand) {
      expandedCount += 1;
      const detail = await fetchJinaXStatusDetail(handle, tweetId);
      if (detail) {
        if (detail.postedAt) postedIso = detail.postedAt;
        if (detail.content.length > content.length) content = detail.content;
      }
    }

    if (postedIso && Date.parse(postedIso) < cutoffMs) continue;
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

  const digestSchema = {
    type: "OBJECT",
    properties: {
      market_sentiment: { type: "STRING", enum: ["alcista", "bajista", "mixto", "neutral"] },
      headline: { type: "STRING", description: "Titular breve en español resumiendo la tesis combinada sobre BTC, ETH y Alts (máx 95 caracteres)." },
      bullets: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "4 a 6 bullets combinados entre ambos perfiles en español, priorizando análisis técnico/macro y predicciones concretas sobre BTC, ETH y Altcoins (cita @handle en cada bullet).",
      },
      predictions: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            ticker: { type: "STRING" },
            bias: { type: "STRING", enum: ["alcista", "bajista", "neutral"] },
            target_or_levels: { type: "STRING" },
            timeframe: { type: "STRING" },
            author_handle: { type: "STRING" },
            source_url: { type: "STRING" },
          },
          required: ["ticker", "bias", "target_or_levels", "author_handle"],
        },
      },
      by_profile: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            handle: { type: "STRING" },
            summary: { type: "STRING" },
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
      `Hoy es ${todayDate}. Eres un analista crypto senior que sintetiza en español las publicaciones recientes de X de cuentas seleccionadas.`,
      "Genera un resumen diario combinado entre los perfiles disponibles (por ejemplo @RealAlphaWhale y @RoyalKane_X) con 4 a 6 bullets de máximo valor,",
      "priorizando análisis del mercado crypto, niveles clave de precio, liquidez, rotación y predicciones concretas sobre BTC, ETH y Altcoins.",
      "Cita siempre @handle en cada bullet, ignora posts personales, autopromoción, sorteos o ruido sin contenido de mercado, y no inventes datos ni URLs.",
    ].join(" "),
    contents: [{ role: "user", parts: [{ text: JSON.stringify(postsForAi) }] }],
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
    const [gcal, dealsCheck, memCheck, habCheck, chatCheck, healthCheck, convCheck, xProfCheck, xDigCheck] = await Promise.all([
      pingGoogleAppsScriptV2(),
      supabase.from("deal_findings").select("id").limit(1),
      supabase.from("twin_memory").select("id").limit(1),
      supabase.from("habits").select("id").limit(1),
      supabase.from("chat_messages").select("id").limit(1),
      supabase.from("health_daily_metrics").select("id").limit(1),
      supabase.from("chat_conversations").select("id").limit(1),
      supabase.from("crypto_x_profiles").select("id").limit(1),
      supabase.from("crypto_daily_digests").select("id").limit(1),
    ]);
    return jsonResponse({
      ok: true,
      has_google_cal_webhook: gcal.configured,
      google_cal_v2: gcal.v2_ready,
      gmail_v3: gcal.gmail_v3,
      has_deal_findings_table: !dealsCheck.error,
      has_v3_tables: !memCheck.error && !habCheck.error && !chatCheck.error && !healthCheck.error,
      has_v4_tables: !convCheck.error && !xProfCheck.error && !xDigCheck.error,
      has_ios_shortcut_secret: Boolean(iosShortcutSecret),
      has_strava_config: Boolean(Deno.env.get("STRAVA_CLIENT_ID") && Deno.env.get("STRAVA_REFRESH_TOKEN")),
      has_intervals_config: Boolean(Deno.env.get("INTERVALS_API_KEY") && Deno.env.get("INTERVALS_ATHLETE_ID")),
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
          eventId: existing.google_event_id,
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
      const scanRes = await scanDealsWithChollometro({
        supabase,
        geminiApiKey,
        query: typeof body.query === "string" ? body.query : undefined,
        category: typeof body.category === "string" ? body.category : undefined,
        max_price: typeof body.max_price === "number" ? body.max_price : null,
        min_temp: typeof body.min_temp === "number" ? body.min_temp : undefined,
        browse_hot: Boolean(body.browse_hot),
        force_live: Boolean(body.force_live),
      });
      return jsonResponse(scanRes);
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
        maxOutputTokens: 220,
        timeoutMs: 8000,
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
  const modelMode = typeof body.model_mode === "string" ? body.model_mode : "auto";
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
            record: { ...result.record, local_date: localP.ymd, local_time: localP.hm },
          });
        } else if (action.type === "update_agenda_event") {
          const eventId = (action.event_id ?? "").trim();
          if (!eventId) throw new Error("Falta event_id para actualizar cita.");
          const hasTimeUpdate = Boolean(action.date_local || action.time_local || action.event_date);
          const resolvedIso = hasTimeUpdate
            ? resolveEventDateTime({
                dateLocal: action.date_local,
                timeLocal: action.time_local,
                isoInput: action.event_date,
                rawText: effectiveRawText,
                timezone,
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
          const eventId = (action.event_id ?? "").trim();
          if (!eventId) throw new Error("Falta event_id para borrar.");
          const { data: existing } = await supabase
            .from("agenda_events")
            .select("id, title, google_event_id")
            .eq("id", eventId)
            .maybeSingle();
          if (existing?.google_event_id) {
            await callGoogleCalendarWebhook({ action: "delete", eventId: existing.google_event_id });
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
          const hasRemind = Boolean(action.remind_date_local || action.remind_time_local || action.remind_at);
          const remindAt = hasRemind
            ? resolveEventDateTime({
                dateLocal: action.remind_date_local,
                timeLocal: action.remind_time_local,
                isoInput: action.remind_at,
                rawText: effectiveRawText,
                timezone,
              })
            : null;
          const dueDate = action.due_date && /^\d{4}-\d{2}-\d{2}$/.test(action.due_date)
            ? action.due_date
            : null;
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
          executed.push({ type: "inbox_note", table: "inbox_notes", record: data });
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
          const { data: latestRun, error: fetchError } = await supabase
            .from("running_activities")
            .select("id, name, activity_date, rpe_notes")
            .order("activity_date", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (fetchError) throw fetchError;

          if (latestRun) {
            const merged = latestRun.rpe_notes ? `${latestRun.rpe_notes}\n• ${rpeText}` : rpeText;
            const { data: updatedRun, error: updateError } = await supabase
              .from("running_activities")
              .update({ rpe_notes: merged })
              .eq("id", latestRun.id)
              .select("id, name, activity_date, rpe_notes")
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
                rpe_notes: action.rpe_notes?.trim() || null,
              },
              { onConflict: "external_id" },
            )
            .select("id, name, distance_km, avg_pace_sec_km")
            .single();
          if (runErr) throw runErr;
          await supabase
            .from("training_plan")
            .update({ status: "completed" })
            .eq("planned_date", runDateYmd)
            .in("status", ["planned", "adapted"]);
          executed.push({ type: "log_run", table: "running_activities", record: savedRun });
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
