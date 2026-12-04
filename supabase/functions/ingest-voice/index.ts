import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODELS = [
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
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

interface IngestAction {
  type:
    | "agenda_event"
    | "delete_agenda_event"
    | "price_radar"
    | "crypto_alert"
    | "inbox_note"
    | "complete_note"
    | "running_rpe";
  event_id?: string;
  note_id?: string;
  title?: string;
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
  remind_at?: string;
  rpe_notes?: string;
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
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

function formatNowInTimezone(timezone: string): {
  isoLocal: string;
  todayDate: string;
  weekday: string;
} {
  const now = new Date();
  try {
    const formatter = new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    const weekday = new Intl.DateTimeFormat("es-ES", {
      timeZone: timezone,
      weekday: "long",
    }).format(now);
    const isoLocal = formatter.format(now).replace(" ", "T");
    return { isoLocal, todayDate: isoLocal.slice(0, 10), weekday };
  } catch {
    const iso = now.toISOString();
    return { isoLocal: iso, todayDate: iso.slice(0, 10), weekday: "desconocido" };
  }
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
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.geminiApiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 22000);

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
        lastError = `${model} HTTP ${response.status}: ${errorText.slice(0, 220)}`;
        if (response.status === 404 || response.status === 429 || response.status === 503 || response.status === 400) {
          continue;
        }
        throw new Error(lastError);
      }

      const payload = (await response.json()) as Record<string, unknown>;
      const rawJson = extractGeminiJsonText(payload);
      const parsed = JSON.parse(rawJson) as T;
      return { data: parsed, modelUsed: model };
    } catch (err) {
      lastError = `${model}: ${formatError(err)}`;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastError);
}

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

async function fetchUserContext(supabase: SupabaseClient, timezone: string): Promise<Record<string, unknown>> {
  const { todayDate } = formatNowInTimezone(timezone);
  const startWindowIso = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  const in14DaysIso = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

  const [agendaRes, notesRes, pricesRes, cryptoRes, runsRes, planRes, dealsRes] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("id, title, event_date, notes, synced_google_cal")
      .gte("event_date", startWindowIso)
      .lte("event_date", in14DaysIso)
      .order("event_date", { ascending: true })
      .limit(20),
    supabase
      .from("inbox_notes")
      .select("id, content, category, remind_at")
      .eq("done", false)
      .order("created_at", { ascending: false })
      .limit(20),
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
      .limit(6),
    supabase
      .from("deal_findings")
      .select("title, price_text, store, temperature, ai_verdict, url, found_at")
      .order("found_at", { ascending: false })
      .limit(8),
  ]);

  const allEvents = agendaRes.data ?? [];
  const todayEvents = allEvents.filter((ev) => String(ev.event_date).slice(0, 10) === todayDate);
  const upcomingEvents = allEvents.filter((ev) => String(ev.event_date).slice(0, 10) > todayDate);

  const recentRunsFormatted = (runsRes.data ?? []).map((r) => ({
    ...r,
    pace_formatted: formatPace(r.avg_pace_sec_km),
    duration_min: r.moving_time_sec ? Math.round(Number(r.moving_time_sec) / 60) : null,
  }));

  return {
    today_date: todayDate,
    today_events: todayEvents,
    upcoming_14d_events: upcomingEvents,
    pending_notes: notesRes.data ?? [],
    watched_deals: (pricesRes.data ?? []).map((p) => ({
      product_name: p.product_name,
      category: p.category || "todas",
      max_price: p.target_price && Number(p.target_price) < 90000 ? p.target_price : null,
      min_temp: p.min_temp ?? 100,
    })),
    recent_deal_findings: dealsRes.error ? [] : (dealsRes.data ?? []),
    active_crypto_alerts: cryptoRes.data ?? [],
    recent_runs: recentRunsFormatted,
    upcoming_training_plan: planRes.data ?? [],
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
              "delete_agenda_event",
              "price_radar",
              "crypto_alert",
              "inbox_note",
              "complete_note",
              "running_rpe",
            ],
          },
          event_id: { type: "STRING", description: "UUID del evento si pide borrar una cita existente." },
          note_id: { type: "STRING", description: "UUID de la nota si pide marcarla como hecha." },
          title: { type: "STRING" },
          event_date: { type: "STRING", description: "ISO-8601 con offset o Z." },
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
          remind_at: { type: "STRING" },
          rpe_notes: { type: "STRING" },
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

  const systemPrompt = [
    "Eres el Gemelo Digital de Miguel. Respondes SIEMPRE en español, con inteligencia, precisión y MÁXIMA CONCISIÓN.",
    `Fecha y hora actual: ${isoLocal} (${weekday}), zona: ${params.timezone}.`,
    "Contexto real de Miguel (JSON):",
    JSON.stringify(params.contextData),
    "",
    "Estilo obligatorio:",
    "- Ve directo al grano: 2 a 4 frases cortas o bullets limpios. Nada de relleno ('¡Claro!', 'Por supuesto', 'Con gusto', 'Como tu asistente').",
    "- Si falta un dato clave o hay ambigüedad real, resuelve lo razonable y dilo en 1 línea.",
    "- Entiende referencias implícitas del historial ('bórralo', 'ponlo a las 6', '¿y para el domingo?').",
    "- Para running: usa siempre los datos reales de Miguel (San Silvestre Vallecana 31 dic, Sub 45 / 4:30-4:32/km, 2 días/sem Martes+Domingo, zonas Z2/Z3/Z4/10K y regla de pádel).",
    "",
    "Reglas de 'actions':",
    "- Solo crea acciones si el usuario pide guardar, agendar, borrar cita, completar nota, vigilar un chollo/categoría, crear alerta crypto o registrar sensaciones de entreno.",
    "- 'agenda_event': citas con fecha/hora concreta (ISO-8601 con offset correcto según Europe/Madrid). Se sincroniza automáticamente con Google Calendar.",
    "- 'delete_agenda_event': usa el 'id' exacto de today_events / upcoming_14d_events si pide cancelar/borrar una cita.",
    "- 'inbox_note': notas, tareas o compras sin hora de calendario (incluye remind_at ISO si pide recordatorio).",
    "- 'complete_note': usa el 'id' exacto de pending_notes si dice que ya hizo una tarea.",
    "- 'price_radar': producto o categoría a rastrear estilo Chollómetro (NO requiere URL; target_price es opcional).",
    "- 'crypto_alert': símbolo (BTC, ETH...), condition ('above', 'below', 'signal') y threshold.",
    "- 'running_rpe': sensaciones/fatiga tras un entreno.",
    "- Si es consulta o conversación, devuelve actions: [].",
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
    temperature: 0.25,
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
    "Resume: 1) citas de hoy, 2) notas/recordatorios pendientes urgentes, 3) entreno de hoy o próximo entreno del plan San Silvestre Sub 45, 4) chollos o alertas activas si hay algo relevante.",
    "Si hoy no hay citas ni entreno, dilo claro y enfócate en el siguiente hito cercano.",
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
    const guid = extractTag(rawItem, "guid") || link;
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

async function fetchChollometroFeeds(categories: string[]): Promise<ChollometroDeal[]> {
  const urls = new Set<string>([
    "https://www.chollometro.com/rss/populares",
    "https://www.chollometro.com/rss/nuevos",
  ]);
  for (const cat of categories) {
    const slug = CHOLLOMETRO_CATEGORY_SLUGS[cat.toLowerCase().trim()];
    if (slug) urls.add(`https://www.chollometro.com/rss/categorias/${slug}`);
  }

  const results = await Promise.all(
    Array.from(urls).map(async (url) => {
      try {
        const res = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; GemeloDigital/2.0)",
            Accept: "application/rss+xml, application/xml, text/xml",
          },
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return parseChollometroRss(xml);
      } catch {
        return [];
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

async function scanDealsWithChollometro(params: {
  supabase: SupabaseClient;
  geminiApiKey: string;
  query?: string;
  category?: string;
  max_price?: number | null;
  min_temp?: number;
}): Promise<Record<string, unknown>> {
  let watches: Array<{ id: string; query: string; category: string; max_price: number | null; min_temp: number }> = [];

  if (params.query && params.query.trim()) {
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
      tips: ["Añade un producto o categoría para que rastree chollos reales en Chollómetro."],
    };
  }

  const categoriesToFetch = watches.map((w) => w.category).filter((c) => c && c !== "todas");
  const rawDeals = await fetchChollometroFeeds(categoriesToFetch);

  const compactPool = rawDeals.slice(0, 90).map((d, idx) => ({
    idx,
    title: d.title,
    price: d.price_text || (d.price ? `${d.price}€` : null),
    price_num: d.price,
    store: d.store,
    category: d.category,
    temp: d.temperature,
  }));

  const schema = {
    type: "OBJECT",
    properties: {
      matches: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            idx: { type: "NUMBER" },
            watch_id: { type: "STRING" },
            is_hot: { type: "BOOLEAN" },
            ai_verdict: {
              type: "STRING",
              description: "Veredicto estilo Chollómetro en 1 frase corta (ej. 'Chollazo histórico para 10K · -35% habitual').",
            },
          },
          required: ["idx", "watch_id", "is_hot", "ai_verdict"],
        },
      },
      tips: {
        type: "ARRAY",
        items: { type: "STRING" },
        description: "Si algún producto/categoría no tiene chollo activo ahora mismo, 1 consejo corto de qué precio objetivo esperar.",
      },
    },
    required: ["matches", "tips"],
  };

  const prompt = [
    "Eres un experto analista de Chollómetro España.",
    "Empareja los productos/categorías vigilados por Miguel con las ofertas reales actuales del feed RSS.",
    "Reglas:",
    "- Solo devuelve coincidencias REALES y relevantes (sin inventar, sin forzar productos no relacionados).",
    "- Respeta max_price si se indica (si la oferta supera claramente max_price, descártala).",
    "- Respeta min_temp cuando sea posible (para búsquedas instantáneas puedes incluir ofertas >= 50° si son buenas).",
    "- Marca is_hot=true si la temperatura >= 150° o es claramente un preciazo.",
    "- Máximo 12 matches ordenados por relevancia y temperatura.",
    "",
    "Búsquedas/Vigilancias:",
    JSON.stringify(watches),
    "",
    "Feed Chollómetro actual:",
    JSON.stringify(compactPool),
  ].join("\n");

  const { data: aiResult, modelUsed } = await callGeminiStructured<{
    matches: Array<{ idx: number; watch_id: string; is_hot: boolean; ai_verdict: string }>;
    tips: string[];
  }>({
    geminiApiKey: params.geminiApiKey,
    systemPrompt: "Analiza ofertas reales de Chollómetro con criterio estricto y veredictos concisos.",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    schema,
    temperature: 0.15,
    timeoutMs: 20000,
  });

  const matchedDeals: Array<Record<string, unknown>> = [];
  const nowIso = new Date().toISOString();

  for (const m of aiResult.matches ?? []) {
    const deal = rawDeals[m.idx];
    if (!deal) continue;
    const watch = watches.find((w) => w.id === m.watch_id) || watches[0];
    if (watch.max_price && deal.price && deal.price > watch.max_price) continue;

    const record = {
      radar_id: watch.id !== "instant" ? watch.id : null,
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

    matchedDeals.push(record);

    if (watch.id !== "instant") {
      try {
        await params.supabase
          .from("deal_findings")
          .upsert(record, { onConflict: "external_guid" });
      } catch {
        // Ignorar si migration_v2.sql aún no se ha aplicado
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
    if (w.id !== "instant") {
      await params.supabase
        .from("price_radar")
        .update({ last_checked_at: nowIso })
        .eq("id", w.id);
    }
  }

  return {
    ok: true,
    scanned_total: rawDeals.length,
    deals: matchedDeals,
    tips: aiResult.tips ?? [],
    model_used: modelUsed,
  };
}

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

  const { data, error } = await supabase
    .from("price_radar")
    .insert(fullPayload)
    .select("*")
    .single();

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

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Método no permitido. Usa POST." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
    return jsonResponse({ ok: false, error: "Faltan variables de entorno en la Edge Function." }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return jsonResponse({ ok: false, error: "Cabecera Authorization Bearer requerida." }, 401);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData?.user) {
    return jsonResponse({ ok: false, error: "Sesión inválida o expirada." }, 401);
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

  // Modo Asistente Gemini
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : undefined;
  const audioMimeType = typeof body.audioMimeType === "string" ? body.audioMimeType.trim() : "audio/mp4";
  const history = Array.isArray(body.history) ? (body.history as ChatHistoryItem[]) : [];

  if (!text && !audioBase64) {
    return jsonResponse({ ok: false, error: "Envía 'text' o 'audioBase64'." }, 400);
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

  const executed: Array<Record<string, unknown>> = [];
  const errors: Array<Record<string, unknown>> = [];

  await Promise.all(
    classified.actions.map(async (action) => {
      try {
        if (action.type === "agenda_event") {
          const title = (action.title ?? "").trim() || text.slice(0, 80) || "Evento";
          const eventDate = action.event_date || new Date(Date.now() + 24 * 3600 * 1000).toISOString();
          const result = await createAgendaEventWithCalendar(supabase, {
            title,
            event_date: eventDate,
            notes: action.notes?.trim() || null,
            duration_min: action.duration_min,
          });
          executed.push({
            type: "agenda_event",
            table: "agenda_events",
            google_synced: result.google_synced,
            record: result.record,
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
          const content = (action.content ?? "").trim() || classified.transcript || text;
          const category = (action.category ?? "general").trim().toLowerCase() || "general";
          const remindAt = action.remind_at && !Number.isNaN(Date.parse(action.remind_at))
            ? new Date(action.remind_at).toISOString()
            : null;
          const { data, error } = await supabase
            .from("inbox_notes")
            .insert({ content, category, remind_at: remindAt, done: false })
            .select("id, content, category, remind_at")
            .single();
          if (error) throw error;
          executed.push({ type: "inbox_note", table: "inbox_notes", record: data });
        } else if (action.type === "complete_note") {
          const noteId = (action.note_id ?? "").trim();
          if (!noteId) throw new Error("Falta note_id.");
          const { data, error } = await supabase
            .from("inbox_notes")
            .update({ done: true })
            .eq("id", noteId)
            .select("id, content")
            .single();
          if (error) throw error;
          executed.push({ type: "complete_note", table: "inbox_notes", record: data });
        } else if (action.type === "running_rpe") {
          const rpeText = (action.rpe_notes ?? "").trim() || classified.transcript || text;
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
        }
      } catch (err) {
        errors.push({ action, error: formatError(err) });
      }
    }),
  );

  return jsonResponse({
    ok: errors.length === 0 || executed.length > 0,
    transcript: classified.transcript || null,
    reply: classified.reply,
    summary: classified.reply,
    model_used: modelUsed,
    executed,
    errors,
  });
});
