import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface IngestAction {
  type: "agenda_event" | "price_radar" | "crypto_alert" | "inbox_note" | "running_rpe";
  title?: string;
  event_date?: string;
  duration_min?: number;
  notes?: string;
  product_name?: string;
  url?: string;
  target_price?: number;
  store?: string;
  symbol?: string;
  condition?: "above" | "below" | "signal";
  threshold?: number;
  content?: string;
  category?: string;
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

function buildSearchFallbackUrl(productName: string, store?: string): string {
  const query = store ? `${productName} ${store}` : productName;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function formatNowInTimezone(timezone: string): { isoLocal: string; weekday: string } {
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
    return { isoLocal, weekday };
  } catch {
    return { isoLocal: now.toISOString(), weekday: "desconocido" };
  }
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

async function fetchUserContext(supabase: SupabaseClient): Promise<Record<string, unknown>> {
  const todayIso = new Date().toISOString();
  const todayDate = todayIso.slice(0, 10);

  const [agendaRes, notesRes, pricesRes, cryptoRes, runsRes, planRes] = await Promise.all([
    supabase
      .from("agenda_events")
      .select("title, event_date, notes, synced_google_cal")
      .gte("event_date", todayIso)
      .order("event_date", { ascending: true })
      .limit(10),
    supabase
      .from("inbox_notes")
      .select("content, category, remind_at")
      .eq("done", false)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("price_radar")
      .select("product_name, target_price, last_price, store")
      .eq("active", true)
      .limit(10),
    supabase
      .from("crypto_alerts")
      .select("symbol, condition, threshold")
      .eq("active", true)
      .limit(10),
    supabase
      .from("running_activities")
      .select("name, activity_date, distance_km, avg_pace_sec_km, avg_hr, rpe_notes, source")
      .order("activity_date", { ascending: false })
      .limit(6),
    supabase
      .from("training_plan")
      .select("planned_date, session_type, description, target_distance_km, target_pace, status, ai_adaptation_reason")
      .gte("planned_date", todayDate)
      .order("planned_date", { ascending: true })
      .limit(7),
  ]);

  return {
    upcoming_agenda: agendaRes.data ?? [],
    pending_notes: notesRes.data ?? [],
    active_price_radar: pricesRes.data ?? [],
    active_crypto_alerts: cryptoRes.data ?? [],
    recent_runs: runsRes.data ?? [],
    upcoming_training_plan: planRes.data ?? [],
  };
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    transcript: {
      type: "STRING",
      description: "Si el usuario envió audio, transcripción literal en español de lo que dijo.",
    },
    reply: {
      type: "STRING",
      description: "Respuesta conversacional clara y útil en español para mostrar al usuario en el chat.",
    },
    actions: {
      type: "ARRAY",
      description: "Lista de acciones a guardar en base de datos. Vacía [] si el usuario solo hace una pregunta o conversa.",
      items: {
        type: "OBJECT",
        properties: {
          type: {
            type: "STRING",
            enum: ["agenda_event", "price_radar", "crypto_alert", "inbox_note", "running_rpe"],
          },
          title: { type: "STRING" },
          event_date: { type: "STRING", description: "ISO-8601 con offset o Z." },
          duration_min: { type: "NUMBER", description: "Duración estimada en minutos (default 60)." },
          notes: { type: "STRING" },
          product_name: { type: "STRING" },
          url: { type: "STRING" },
          target_price: { type: "NUMBER" },
          store: { type: "STRING" },
          symbol: { type: "STRING" },
          condition: { type: "STRING", enum: ["above", "below", "signal"] },
          threshold: { type: "NUMBER" },
          content: { type: "STRING" },
          category: { type: "STRING" },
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
}): Promise<GeminiResult> {
  const { isoLocal, weekday } = formatNowInTimezone(params.timezone);

  const systemPrompt = [
    "Eres el asistente personal inteligente ('Gemelo Digital') de Miguel. Hablas siempre en español, de forma directa, clara y útil.",
    `Fecha y hora actual del usuario: ${isoLocal} (${weekday}), zona horaria: ${params.timezone}.`,
    "Dispones del contexto real actualizado de la cuenta del usuario en JSON:",
    JSON.stringify(params.contextData),
    "",
    "Reglas de comportamiento:",
    "1) Puedes responder cualquier pregunta general (consejos de running, finanzas, ideas, dudas) Y cualquier pregunta sobre los datos del usuario (qué tiene en agenda, notas pendientes, próximos entrenamientos o carreras).",
    "2) Si el usuario envía audio, transcribe primero brevemente en 'transcript' lo que dijo y respóndele en 'reply'.",
    "3) SOLO añade elementos en 'actions' cuando el usuario pida explícitamente guardar, recordar, agendar, vigilar un precio, crear alerta crypto o registrar sensaciones de entreno:",
    "   - 'agenda_event': citas o recordatorios con fecha/hora concreta (se guardan en Supabase y Google Calendar). Convierte fechas relativas ('el martes a las 10', 'mañana a las 18:30') a ISO-8601 exacto.",
    "   - 'price_radar': vigilar si un producto baja de cierto precio objetivo.",
    "   - 'crypto_alert': alertas crypto ('above', 'below' o 'signal').",
    "   - 'inbox_note': notas, compras o recordatorios sin cita de calendario.",
    "   - 'running_rpe': sensaciones físicas o fatiga de un entrenamiento reciente.",
    "4) Si es solo una pregunta o charla, deja 'actions: []'.",
  ].join("\n");

  const contents: Array<Record<string, unknown>> = [];
  for (const item of params.history.slice(-8)) {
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
    text: params.text || "Escucha el audio en español, transcríbelo en 'transcript', respóndeme en 'reply' y extrae 'actions' si aplica.",
  });
  contents.push({ role: "user", parts: userParts });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(params.geminiApiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.25,
          thinkingConfig: { thinkingLevel: "minimal" },
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gemini HTTP ${response.status}: ${errorText.slice(0, 300)}`);
    }

    const payload = await response.json();
    const rawJson = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson || typeof rawJson !== "string") {
      throw new Error("Gemini devolvió una respuesta vacía.");
    }

    const parsed = JSON.parse(rawJson) as GeminiResult;
    if (!Array.isArray(parsed.actions)) {
      parsed.actions = [];
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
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

  // Modo 1: Crear evento manual y sincronizar con Google Calendar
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

  // Modo 2: Borrar evento de agenda y de Google Calendar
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

  // Modo 3: Asistente Gemini (Chat + Audio directo + Acciones múltiples)
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : undefined;
  const audioMimeType = typeof body.audioMimeType === "string" ? body.audioMimeType.trim() : "audio/mp4";
  const timezone = typeof body.timezone === "string" && body.timezone.trim()
    ? body.timezone.trim()
    : "Europe/Madrid";
  const history = Array.isArray(body.history) ? (body.history as ChatHistoryItem[]) : [];

  if (!text && !audioBase64) {
    return jsonResponse({ ok: false, error: "Envía 'text' o 'audioBase64'." }, 400);
  }

  let classified: GeminiResult;
  try {
    const contextData = await fetchUserContext(supabase);
    classified = await askGeminiAssistant({
      text,
      audioBase64,
      audioMimeType,
      history,
      timezone,
      contextData,
      geminiApiKey,
    });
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
        } else if (action.type === "price_radar") {
          const productName = (action.product_name ?? "").trim();
          const targetPrice = Number(action.target_price);
          if (!productName || !Number.isFinite(targetPrice) || targetPrice <= 0) {
            throw new Error("Falta product_name o target_price válido.");
          }
          const store = action.store?.trim() || null;
          const url = action.url?.trim() || buildSearchFallbackUrl(productName, store ?? undefined);
          const { data, error } = await supabase
            .from("price_radar")
            .insert({ product_name: productName, url, target_price: targetPrice, store, active: true })
            .select("id, product_name, target_price, store")
            .single();
          if (error) throw error;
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
    executed,
    errors,
  });
});
