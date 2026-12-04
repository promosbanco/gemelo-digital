import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const EDGE_VERSION = "v3.1";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ios-shortcut-secret, x-apple-health-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODELS = [
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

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
}

interface ChollometroDeal {
  guid: string;
  title: string;
  link: string;
  price: number | null;
  price_text: string | null;
  store: string | null;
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

function extractGeminiJsonText(payload: Record<string, unknown>): string {
  const candidates = payload?.candidates as Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }> | undefined;
  const parts = candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) {
    throw new Error("Gemini devolvió una respuesta vacía.");
  }
  return text;
}

async function callGeminiStructured<T>(params: {
  geminiApiKey: string;
  systemPrompt: string;
  contents: Array<Record<string, unknown>>;
  schema: Record<string, unknown>;
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ data: T; modelUsed: string }> {
  let lastError = "Sin respuesta de Gemini";
  for (let mIdx = 0; mIdx < GEMINI_MODELS.length; mIdx += 1) {
    const model = GEMINI_MODELS[mIdx];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.geminiApiKey)}`;
    const perModelTimeout = Math.min(params.timeoutMs ?? 10000, Math.max(7000, 10000 - mIdx * 700));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), perModelTimeout);

      try {
        const generationConfig: Record<string, unknown> = {
          temperature: params.temperature ?? 0.25,
          responseMimeType: "application/json",
          responseSchema: params.schema,
        };
        if (!model.includes("2.5")) {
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
          if ((response.status === 503 || response.status === 429) && attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
            continue;
          }
          if (response.status === 404 || response.status === 429 || response.status === 503 || response.status === 400) {
            break;
          }
          throw new Error(lastError);
        }

        const payload = (await response.json()) as Record<string, unknown>;
        const rawJson = extractGeminiJsonText(payload);
        const parsed = JSON.parse(rawJson) as T;
        return { data: parsed, modelUsed: model };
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
  const habitLookbackDate = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString().slice(0, 10);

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
  ] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("id, title, event_date, notes, synced_google_cal")
      .gte("event_date", startWindowIso)
      .lte("event_date", in14DaysIso)
      .order("event_date", { ascending: true })
      .limit(20),
    supabase
      .from("inbox_notes")
      .select("*")
      .eq("done", false)
      .order("created_at", { ascending: false })
      .limit(35),
    supabase
      .from("price_radar")
      .select("*")
      .eq("active", true)
      .limit(12),
    supabase
      .from("crypto_alerts")
      .select("symbol, condition, threshold")
      .eq("active", true)
      .limit(10),
    supabase
      .from("running_activities")
      .select("name, activity_date, distance_km, moving_time_sec, avg_pace_sec_km, avg_hr, rpe_notes, source")
      .order("activity_date", { ascending: false })
      .limit(8),
    supabase
      .from("training_plan")
      .select("planned_date, session_type, description, target_distance_km, target_pace, status, ai_adaptation_reason")
      .gte("planned_date", todayDate)
      .order("planned_date", { ascending: true })
      .limit(9),
    supabase
      .from("deal_findings")
      .select("title, price_text, store, temperature, ai_verdict, url, found_at")
      .order("found_at", { ascending: false })
      .limit(8),
    supabase
      .from("twin_memory")
      .select("id, topic, content, category, pinned")
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(35),
    supabase
      .from("habits")
      .select("id, name, icon, target_per_week")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .limit(15),
    supabase
      .from("habit_logs")
      .select("habit_id, log_date")
      .eq("completed", true)
      .gte("log_date", habitLookbackDate)
      .order("log_date", { ascending: false })
      .limit(100),
    supabase
      .from("health_daily_metrics")
      .select("metric_date, steps, sleep_hours, resting_hr, hrv_ms, weight_kg, active_kcal")
      .order("metric_date", { ascending: false })
      .limit(7),
  ]);

  const enrichEvent = (ev: Record<string, unknown>) => {
    const p = getLocalPartsInTimezone(new Date(String(ev.event_date)), timezone);
    const out: Record<string, unknown> = {
      id: ev.id,
      title: ev.title,
      local_date: p.ymd,
      local_time: p.hm,
      synced_google_cal: Boolean(ev.synced_google_cal),
    };
    if (ev.notes) out.notes = String(ev.notes).slice(0, 140);
    return out;
  };

  const allEvents = (agendaRes.data ?? []).map((e) => enrichEvent(e as Record<string, unknown>));
  const todayEvents = allEvents.filter((ev) => ev.local_date === todayDate);
  const upcomingEvents = allEvents.filter((ev) => String(ev.local_date) > todayDate);

  const rawNotes = (notesRes.data ?? []) as Array<Record<string, unknown>>;
  const shoppingList = rawNotes
    .filter((n) => Boolean(n.is_shopping))
    .map((n) => ({ id: n.id, content: String(n.content || "").slice(0, 100) }));
  const pendingTasks = rawNotes
    .filter((n) => !n.is_shopping)
    .map((n) => ({
      id: n.id,
      content: String(n.content || "").slice(0, 140),
      category: n.category || "general",
      priority: n.priority || "normal",
      ...(n.project ? { project: n.project } : {}),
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
    ...(r.rpe_notes ? { rpe: String(r.rpe_notes).slice(0, 140) } : {}),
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
          logs_last_14d: dates.length,
        };
      });

  return {
    today_date: todayDate,
    today_events: todayEvents,
    upcoming_14d_events: upcomingEvents,
    pending_notes: pendingTasks,
    shopping_list: shoppingList,
    twin_memory: memoryRes.error ? [] : (memoryRes.data ?? []),
    habits_today: habitsSummary,
    recent_health_metrics: healthRes.error ? [] : (healthRes.data ?? []),
    watched_deals: (pricesRes.data ?? []).map((p) => ({
      product_name: p.product_name,
      category: p.category || "todas",
      ...(p.target_price && Number(p.target_price) < 90000 ? { max_price: p.target_price } : {}),
      min_temp: p.min_temp ?? 100,
    })),
    recent_deal_findings: dealsRes.error
      ? []
      : (dealsRes.data ?? []).map((d) => ({
          title: String(d.title || "").slice(0, 100),
          price: d.price_text,
          store: d.store,
          temp: d.temperature,
        })),
    active_crypto_alerts: cryptoRes.data ?? [],
    recent_runs: recentRunsFormatted,
    upcoming_training_plan: (planRes.data ?? []).map((pl) => ({
      date: pl.planned_date,
      session: pl.session_type,
      km: pl.target_distance_km,
      pace: pl.target_pace,
      status: pl.status,
      desc: String(pl.description || "").slice(0, 140),
    })),
    running_profile: MIGUEL_RUNNING_PROFILE,
  };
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
  },
  required: ["reply", "actions"],
};

async function askGeminiAssistant(params: {
  text: string;
  audioBase64?: string;
  audioMimeType?: string;
  history: ChatHistoryItem[];
  timezone: string;
  contextData: Record<string, unknown>;
  geminiApiKey: string;
}): Promise<{ result: GeminiResult; modelUsed: string }> {
  const { isoLocal, weekday } = formatNowInTimezone(params.timezone);
  const calendarRef = buildNext10DaysReference(params.timezone);

  const systemPrompt = [
    "Eres el Gemelo Digital de Miguel. Respondes SIEMPRE en español, con inteligencia, precisión y MÁXIMA CONCISIÓN.",
    `Fecha y hora actual exacta del usuario: ${isoLocal} (${weekday}), zona horaria: ${params.timezone}.`,
    `Calendario de referencia exacto:\n${calendarRef.join(" | ")}`,
    "Contexto real de Miguel (JSON con eventos, tareas, compra, memoria persistente, hábitos, salud Apple Health y plan Sub 45):",
    JSON.stringify(params.contextData),
    "",
    "Estilo obligatorio:",
    "- Ve directo al grano: 2 a 4 frases cortas o bullets limpios. Cero relleno ('¡Claro!', 'Por supuesto', 'Con gusto').",
    "- Entiende referencias implícitas del historial ('cámbialo a las 7', 'bórralo', '¿y el domingo?').",
    "- Usa 'twin_memory' para responder preguntas sobre datos personales de Miguel y actualiza o añade hechos ahí cuando diga 'recuerda que...', tallas, matrículas, cumpleaños, preferencias o datos importantes.",
    "- Para running: usa los datos reales de Miguel (San Silvestre Vallecana 31 dic, Sub 45 / 4:30-4:32/km, 2 días/sem Martes+Domingo, zonas Z2/Z3/Z4/10K, regla de pádel y métricas recientes de sueño/pulso).",
    "",
    "REGLA CRÍTICA DE FECHAS Y HORAS:",
    "- Cuando crees o modifiques un evento ('agenda_event', 'update_agenda_event') o recordatorio ('inbox_note'):",
    "  RELLENA SIEMPRE `date_local` ('YYYY-MM-DD') y `time_local` ('HH:MM' en formato 24h, ej. '18:30', '09:00'), además de `event_date` con el offset correcto.",
    "  NUNCA pongas la hora actual del reloj si el usuario indicó otra hora ('a las 5 de la tarde' = '17:00', 'a las 10' = '10:00'). Si no dice hora en una cita, usa '10:00'.",
    "",
    "Reglas de 'actions':",
    "- 'agenda_event': citas con fecha/hora concreta (Google Calendar). Confirma fecha y hora exactas en 'reply'.",
    "- 'update_agenda_event' / 'delete_agenda_event': usa el 'id' exacto de today_events/upcoming_14d_events.",
    "- 'inbox_note': tareas o recordatorios personales (puedes fijar priority alta/normal/baja, due_date YYYY-MM-DD, project, recurrence daily/weekly/monthly, remind_date_local y remind_time_local).",
    "- 'shopping_item': añadir uno o varios productos a la lista de la compra usando `items` (ej. ['leche', 'huevos', 'avena']).",
    "- 'complete_note': usa el 'id' exacto de pending_notes o shopping_list si dice que ya hizo la tarea o ya compró algo.",
    "- 'save_memory': guarda o actualiza un dato personal a largo plazo (`topic` corto + `content` detallado + `category` + opcional `pinned: true`).",
    "- 'delete_memory': usa el `memory_id` exacto de twin_memory si pide olvidar un dato.",
    "- 'complete_habit': registra como cumplido hoy un hábito existente (`habit_id` o `habit_name` de habits_today).",
    "- 'create_habit': crea un nuevo hábito diario/semanal (`habit_name`, `icon`, `target_per_week`).",
    "- 'price_radar': producto o categoría a vigilar estilo Chollómetro.",
    "- 'crypto_alert': símbolo (BTC, ETH...), condition ('above', 'below', 'signal') y threshold.",
    "- 'running_rpe' / 'log_run': sensaciones de entreno o carrera nueva.",
    "- Si es solo una pregunta o conversación, devuelve actions: [].",
  ].join("\n");

  const contents: Array<Record<string, unknown>> = [];
  for (const item of params.history.slice(-14)) {
    if (!item?.content) continue;
    contents.push({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: String(item.content).slice(0, 1200) }],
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
  userParts.push({
    text: params.text || "Escucha el audio en español, transcríbelo en 'transcript', responde conciso en 'reply' y extrae 'actions' si aplica.",
  });
  contents.push({ role: "user", parts: userParts });

  const { data, modelUsed } = await callGeminiStructured<GeminiResult>({
    geminiApiKey: params.geminiApiKey,
    systemPrompt,
    contents,
    schema: GEMINI_RESPONSE_SCHEMA,
    temperature: 0.2,
    timeoutMs: 22000,
  });

  if (!Array.isArray(data.actions)) data.actions = [];
  return { result: data, modelUsed };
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
    temperature: 0.2,
    timeoutMs: 18000,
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
// CHOLLÓMETRO RSS SCANNER + PRE-BOOST + BÚSQUEDA POR CATEGORÍA/PRODUCTO
// ============================================================================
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
    const priceNum = parsePriceToNumber(priceText);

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
      store,
      category,
      temperature: temp,
      image_url: imageUrl,
      published_at: publishedIso,
    });
  }
  return items;
}

async function fetchChollometroFeeds(categories: string[], includeAll = false): Promise<ChollometroDeal[]> {
  const urls = new Set<string>([
    "https://www.chollometro.com/rss/populares",
    "https://www.chollometro.com/rss/nuevos",
  ]);
  if (includeAll) {
    for (const slug of new Set(Object.values(CHOLLOMETRO_CATEGORY_SLUGS))) {
      urls.add(`https://www.chollometro.com/rss/categorias/${slug}`);
    }
  } else {
    for (const cat of categories) {
      const slug = CHOLLOMETRO_CATEGORY_SLUGS[cat.toLowerCase().trim()];
      if (slug) urls.add(`https://www.chollometro.com/rss/categorias/${slug}`);
    }
  }

  const results = await Promise.all(
    Array.from(urls).map(async (url) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch(url, {
          signal: ctrl.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; GemeloDigital/2.3)",
            Accept: "application/rss+xml, application/xml, text/xml",
          },
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return parseChollometroRss(xml);
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  const dedup = new Map<string, ChollometroDeal>();
  for (const list of results) {
    for (const deal of list) {
      const existing = dedup.get(deal.guid);
      if (!existing || deal.temperature > existing.temperature) {
        dedup.set(deal.guid, deal);
      }
    }
  }
  return Array.from(dedup.values()).sort((a, b) => b.temperature - a.temperature);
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

function selectRelevantDealPool(
  rawDeals: ChollometroDeal[],
  watches: Array<{ query: string }>,
  limit = 95,
): Array<{ idx: number; deal: ChollometroDeal }> {
  const tokens = new Set<string>();
  for (const w of watches) {
    for (const t of w.query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/)) {
      if (t.length >= 3) tokens.add(t);
    }
  }

  const chosenIndices = new Set<number>();
  if (tokens.size > 0) {
    rawDeals.forEach((d, idx) => {
      const hay = `${d.title} ${d.category || ""} ${d.store || ""}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      for (const tok of tokens) {
        if (hay.includes(tok)) {
          chosenIndices.add(idx);
          break;
        }
      }
    });
  }

  for (let i = 0; i < rawDeals.length && chosenIndices.size < limit; i += 1) {
    chosenIndices.add(i);
  }

  return Array.from(chosenIndices)
    .slice(0, limit)
    .map((idx) => ({ idx, deal: rawDeals[idx] }));
}

async function scanDealsWithChollometro(params: {
  supabase: SupabaseClient;
  geminiApiKey: string;
  query?: string;
  category?: string;
  max_price?: number | null;
  min_temp?: number;
  browse_hot?: boolean;
}): Promise<Record<string, unknown>> {
  let watches: Array<{ id: string; query: string; category: string; max_price: number | null; min_temp: number }> = [];

  if (params.browse_hot) {
    const cat = (params.category || "todas").trim();
    watches = [{
      id: "browse",
      query: cat === "todas" ? "Top chollos más calientes hoy en España" : `Mejores chollos de ${cat}`,
      category: cat,
      max_price: null,
      min_temp: 80,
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
      deals: [],
      tips: ["Añade un producto o categoría para rastrear, o toca cualquier categoría de arriba para ver los chollos calientes de hoy."],
    };
  }

  const categoriesToFetch = watches.map((w) => w.category).filter((c) => c && c !== "todas");
  const fetchAllFeeds = !params.browse_hot || categoriesToFetch.length === 0;
  const rawDeals = await fetchChollometroFeeds(categoriesToFetch, fetchAllFeeds);
  const pooled = selectRelevantDealPool(rawDeals, params.browse_hot ? [] : watches, 110);

  const compactPool = pooled.map(({ idx, deal }) => ({
    idx,
    title: deal.title,
    price: deal.price_text || (deal.price ? `${deal.price}€` : null),
    price_num: deal.price,
    store: deal.store,
    category: deal.category,
    temp: deal.temperature,
  }));

  const schema = {
    type: "OBJECT",
    properties: {
      market_summary: {
        type: "STRING",
        description: "Análisis inteligente y conciso en español (1-2 frases): rango habitual en España, umbral de buen chollo y si conviene comprar ahora o esperar.",
      },
      suggested_max_price: {
        type: "NUMBER",
        description: "Precio objetivo recomendado en € para crear una alerta de chollo real (opcional).",
      },
      matches: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            idx: { type: "NUMBER" },
            watch_id: { type: "STRING" },
            deal_rating: { type: "STRING", enum: ["chollazo", "buen_precio", "correcto"] },
            typical_price_est: { type: "STRING", description: "Precio habitual aproximado en España, ej. '~120 €'." },
            is_hot: { type: "BOOLEAN" },
            ai_verdict: {
              type: "STRING",
              description: "Veredicto estilo Chollómetro en 1 frase corta (por qué merece la pena o si tiene truco/envío/cupón).",
            },
          },
          required: ["idx", "watch_id", "deal_rating", "is_hot", "ai_verdict"],
        },
      },
      tips: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "1-2 consejos breves y prácticos sobre alternativas o alertas.",
      },
    },
    required: ["market_summary", "matches", "tips"],
  };

  const prompt = params.browse_hot
    ? [
        "Eres un experto editor de Chollómetro España.",
        `Selecciona los 10 mejores chollos reales de la lista (${watches[0].query}) priorizando mayor temperatura, descuento real y tiendas fiables.`,
        "Incluye un market_summary breve sobre qué destaca hoy, deal_rating ('chollazo'|'buen_precio'|'correcto'), typical_price_est aproximado y ai_verdict de 1 frase.",
        JSON.stringify(compactPool),
      ].join("\n")
    : [
        "Eres un experto analista de Chollómetro España.",
        "Empareja los productos/categorías buscados por Miguel con las ofertas reales del feed RSS (incluyendo sinónimos y modelos equivalentes de esa categoría).",
        "Reglas:",
        "- Solo devuelve coincidencias REALES de la lista (sin inventar URLs ni productos que no estén en el feed).",
        "- Respeta max_price si se indica.",
        "- Aunque haya 0 coincidencias exactas hoy en el feed, redacta siempre un market_summary útil con el rango normal en España, qué precio sería chollazo y sugiere suggested_max_price en € para vigilarlo.",
        "- Asigna deal_rating ('chollazo' si es preciazo/histórico, 'buen_precio' si rebaja clara, 'correcto' si descuento moderado) y typical_price_est.",
        "- Máximo 12 matches ordenados por relevancia y temperatura.",
        "",
        "Búsquedas/Vigilancias:",
        JSON.stringify(watches),
        "",
        "Feed Chollómetro actual:",
        JSON.stringify(compactPool),
      ].join("\n");

  const { data: aiResult, modelUsed } = await callGeminiStructured<{
    market_summary?: string;
    suggested_max_price?: number;
    matches: Array<{
      idx: number;
      watch_id: string;
      deal_rating?: "chollazo" | "buen_precio" | "correcto";
      typical_price_est?: string;
      is_hot: boolean;
      ai_verdict: string;
    }>;
    tips: string[];
  }>({
    geminiApiKey: params.geminiApiKey,
    systemPrompt: "Analiza ofertas reales de Chollómetro España con criterio estricto, precios de referencia realistas y veredictos concisos.",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    schema,
    temperature: 0.15,
    timeoutMs: 14000,
  });

  const matchedDeals: Array<Record<string, unknown>> = [];
  const nowIso = new Date().toISOString();

  for (const m of aiResult.matches ?? []) {
    const deal = rawDeals[m.idx];
    if (!deal) continue;
    const watch = watches.find((w) => w.id === m.watch_id) || watches[0];
    if (watch.max_price && deal.price && deal.price > watch.max_price) continue;

    const isPersistedWatch = watch.id !== "instant" && watch.id !== "browse";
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
      ai_verdict: m.ai_verdict,
      is_hot: Boolean(m.is_hot || deal.temperature >= 150),
      published_at: deal.published_at,
      found_at: nowIso,
    };

    matchedDeals.push({
      ...dbRecord,
      deal_rating: m.deal_rating || (dbRecord.is_hot ? "chollazo" : "buen_precio"),
      typical_price_est: m.typical_price_est || null,
    });

    if (isPersistedWatch) {
      try {
        await params.supabase.from("deal_findings").upsert(dbRecord, { onConflict: "external_guid" });
      } catch {
        // Ignorar si migration_v2.sql no está aplicada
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
    market_summary: aiResult.market_summary || "",
    suggested_max_price: aiResult.suggested_max_price || null,
    deals: matchedDeals,
    tips: aiResult.tips ?? [],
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
    const [gcal, dealsCheck, memCheck, habCheck, chatCheck, healthCheck] = await Promise.all([
      pingGoogleAppsScriptV2(),
      supabase.from("deal_findings").select("id").limit(1),
      supabase.from("twin_memory").select("id").limit(1),
      supabase.from("habits").select("id").limit(1),
      supabase.from("chat_messages").select("id").limit(1),
      supabase.from("health_daily_metrics").select("id").limit(1),
    ]);
    return jsonResponse({
      ok: true,
      has_google_cal_webhook: gcal.configured,
      google_cal_v2: gcal.v2_ready,
      gmail_v3: gcal.gmail_v3,
      has_deal_findings_table: !dealsCheck.error,
      has_v3_tables: !memCheck.error && !habCheck.error && !chatCheck.error && !healthCheck.error,
      has_ios_shortcut_secret: Boolean(iosShortcutSecret),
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

  if (mode === "chat_history") {
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("id, role, content, executed, source, created_at")
        .order("created_at", { ascending: false })
        .limit(30);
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
      });
      return jsonResponse(scanRes);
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

  // Modo Asistente Gemini (PWA, Siri / Atajos iOS o Hoja de Compartir iOS)
  let rawText = typeof body.text === "string" ? body.text.trim() : "";
  if (mode === "share_sheet" && rawText && !rawText.startsWith("[Compartido")) {
    rawText = `[Compartido desde iPhone] ${rawText} (Analiza si conviene guardarlo como recuerdo, tarea o alerta/chollo y ejecútalo de forma concisa).`;
  }
  const text = rawText;
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : undefined;
  const audioMimeType = typeof body.audioMimeType === "string" ? body.audioMimeType.trim() : "audio/mp4";
  let history: ChatHistoryItem[] = Array.isArray(body.history) ? (body.history as ChatHistoryItem[]) : [];

  if (!text && !audioBase64) {
    return jsonResponse({ ok: false, error: "Envía 'text' o 'audioBase64'." }, 400);
  }

  if (history.length === 0) {
    try {
      const { data: recentChat } = await supabase
        .from("chat_messages")
        .select("role, content")
        .order("created_at", { ascending: false })
        .limit(8);
      if (recentChat && recentChat.length > 0) {
        history = (recentChat as ChatHistoryItem[]).reverse();
      }
    } catch {
      // Ignore if chat_messages table isn't ready
    }
  }

  let classified: GeminiResult;
  let modelUsed = "";
  try {
    const contextData = await fetchUserContext(supabase, timezone);
    const aiOut = await askGeminiAssistant({
      text,
      audioBase64,
      audioMimeType,
      history,
      timezone,
      contextData,
      geminiApiKey,
    });
    classified = aiOut.result;
    modelUsed = aiOut.modelUsed;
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
    await supabase.from("chat_messages").insert([
      {
        role: "user",
        content: effectiveRawText || "Nota de voz",
        executed: [],
        source: chatSource,
      },
      {
        role: "assistant",
        content: classified.reply || "Listo.",
        executed,
        source: chatSource,
      },
    ]);
  } catch {
    // Do not fail assistant response if chat_messages insert fails
  }

  return jsonResponse({
    ok: errors.length === 0 || executed.length > 0,
    transcript: classified.transcript || null,
    reply: classified.reply,
    spoken_reply: stripMarkdownForSpeech(classified.reply),
    summary: classified.reply,
    model_used: modelUsed,
    executed,
    errors,
  });
});
