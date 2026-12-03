import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface IngestAction {
  type: "agenda_event" | "price_radar" | "crypto_alert" | "inbox_note" | "running_rpe";
  title?: string;
  event_date?: string;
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

interface GeminiResult {
  summary: string;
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
    return {
      isoLocal: now.toISOString(),
      weekday: "desconocido",
    };
  }
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: {
      type: "STRING",
      description: "Resumen breve en español de todo lo interpretado.",
    },
    actions: {
      type: "ARRAY",
      description: "Lista de acciones estructuradas extraídas de la frase del usuario.",
      items: {
        type: "OBJECT",
        properties: {
          type: {
            type: "STRING",
            enum: ["agenda_event", "price_radar", "crypto_alert", "inbox_note", "running_rpe"],
          },
          title: { type: "STRING", description: "Para agenda_event: título del evento." },
          event_date: {
            type: "STRING",
            description: "Para agenda_event: fecha/hora ISO-8601 con offset o Z.",
          },
          notes: { type: "STRING", description: "Para agenda_event: detalles adicionales." },
          product_name: { type: "STRING", description: "Para price_radar: nombre del producto." },
          url: { type: "STRING", description: "Para price_radar: URL si el usuario la menciona." },
          target_price: { type: "NUMBER", description: "Para price_radar: precio objetivo numérico." },
          store: { type: "STRING", description: "Para price_radar: tienda si se menciona." },
          symbol: { type: "STRING", description: "Para crypto_alert: ticker como BTC, ETH, SOL." },
          condition: {
            type: "STRING",
            enum: ["above", "below", "signal"],
            description: "Para crypto_alert: condición de disparo.",
          },
          threshold: { type: "NUMBER", description: "Para crypto_alert: umbral numérico." },
          content: { type: "STRING", description: "Para inbox_note: texto de la nota o tarea." },
          category: {
            type: "STRING",
            description: "Para inbox_note: compras, familia, trabajo, salud, ideas, general.",
          },
          remind_at: {
            type: "STRING",
            description: "Para inbox_note: fecha/hora ISO-8601 opcional si pide recordatorio.",
          },
          rpe_notes: {
            type: "STRING",
            description: "Para running_rpe: sensaciones físicas, fatiga o carga del último entreno.",
          },
        },
        required: ["type"],
      },
    },
  },
  required: ["summary", "actions"],
};

async function classifyWithGemini(
  text: string,
  timezone: string,
  geminiApiKey: string,
): Promise<GeminiResult> {
  const { isoLocal, weekday } = formatNowInTimezone(timezone);
  const systemPrompt = [
    "Eres el cerebro clasificador de un asistente personal ('Gemelo Digital') en español.",
    `Fecha y hora actual del usuario: ${isoLocal} (${weekday}), zona horaria: ${timezone}.`,
    "Tu tarea es analizar la frase del usuario y dividirla en una o varias acciones concretas según estas reglas:",
    "1) 'agenda_event': citas, eventos, revisiones o tareas con fecha y hora específica. Convierte expresiones relativas ('el martes a las 10', 'mañana a las 18:30') a ISO-8601 exacto en la zona horaria indicada.",
    "2) 'price_radar': vigilar o avisar si un producto baja de cierto precio. Extrae product_name, target_price (número) y store si aparece.",
    "3) 'crypto_alert': alertas sobre criptomonedas (BTC, ETH, SOL, etc.). Usa condition='above' si pide avisar cuando suba de un precio, 'below' si baja de un precio, o 'signal' si pide vigilar volatilidad/variación porcentual.",
    "4) 'inbox_note': recordatorios generales, lista de la compra ('apunta comprar pañales'), ideas o cosas pendientes sin hora fija de calendario.",
    "5) 'running_rpe': comentarios sobre sensaciones físicas, fatiga, agujetas, piernas cargadas o esfuerzo en un entrenamiento o carrera reciente.",
    "Devuelve exclusivamente JSON válido acorde al esquema. Si la frase contiene varias intenciones, genera un elemento en 'actions' por cada una.",
  ].join("\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text }],
          },
        ],
        generationConfig: {
          temperature: 0.1,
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
      throw new Error("Gemini devolvió una respuesta vacía o sin contenido JSON.");
    }

    const parsed = JSON.parse(rawJson) as GeminiResult;
    if (!Array.isArray(parsed.actions)) {
      throw new Error("El JSON de Gemini no contiene el array 'actions'.");
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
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
    return jsonResponse(
      { ok: false, error: "Faltan variables de entorno en la Edge Function (SUPABASE_URL, SUPABASE_ANON_KEY o GEMINI_API_KEY)." },
      500,
    );
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return jsonResponse({ ok: false, error: "Cabecera Authorization Bearer requerida." }, 401);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
  });

  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData?.user) {
    return jsonResponse({ ok: false, error: "Sesión inválida o expirada." }, 401);
  }

  let body: { text?: unknown; timezone?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: "El cuerpo debe ser JSON válido." }, 400);
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const timezone = typeof body.timezone === "string" && body.timezone.trim()
    ? body.timezone.trim()
    : "Europe/Madrid";

  if (!text) {
    return jsonResponse({ ok: false, error: "El campo 'text' es obligatorio." }, 400);
  }

  let classified: GeminiResult;
  try {
    classified = await classifyWithGemini(text, timezone, geminiApiKey);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse({ ok: false, error: `Error analizando con Gemini: ${message}` }, 502);
  }

  const executed: Array<Record<string, unknown>> = [];
  const errors: Array<Record<string, unknown>> = [];

  for (const action of classified.actions) {
    try {
      if (action.type === "agenda_event") {
        const title = (action.title ?? "").trim() || text.slice(0, 80);
        const eventDate = action.event_date && !Number.isNaN(Date.parse(action.event_date))
          ? new Date(action.event_date).toISOString()
          : new Date(Date.now() + 24 * 3600 * 1000).toISOString();

        const { data, error } = await supabase
          .from("agenda_events")
          .insert({
            title,
            event_date: eventDate,
            notes: action.notes?.trim() || null,
          })
          .select("id, title, event_date")
          .single();

        if (error) throw error;
        executed.push({ type: "agenda_event", table: "agenda_events", record: data });
      } else if (action.type === "price_radar") {
        const productName = (action.product_name ?? "").trim();
        const targetPrice = Number(action.target_price);
        if (!productName || !Number.isFinite(targetPrice) || targetPrice <= 0) {
          throw new Error("Falta product_name o target_price válido para price_radar.");
        }
        const store = action.store?.trim() || null;
        const url = action.url?.trim() || buildSearchFallbackUrl(productName, store ?? undefined);

        const { data, error } = await supabase
          .from("price_radar")
          .insert({
            product_name: productName,
            url,
            target_price: targetPrice,
            store,
            active: true,
          })
          .select("id, product_name, target_price, store")
          .single();

        if (error) throw error;
        executed.push({ type: "price_radar", table: "price_radar", record: data });
      } else if (action.type === "crypto_alert") {
        const symbol = (action.symbol ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (!symbol) {
          throw new Error("Falta symbol válido para crypto_alert.");
        }
        const condition = action.condition === "above" || action.condition === "below" || action.condition === "signal"
          ? action.condition
          : "signal";
        const threshold = action.threshold !== undefined && Number.isFinite(Number(action.threshold))
          ? Number(action.threshold)
          : null;

        const { data, error } = await supabase
          .from("crypto_alerts")
          .insert({
            symbol,
            condition,
            threshold,
            active: true,
          })
          .select("id, symbol, condition, threshold")
          .single();

        if (error) throw error;
        executed.push({ type: "crypto_alert", table: "crypto_alerts", record: data });
      } else if (action.type === "inbox_note") {
        const content = (action.content ?? "").trim() || text;
        const category = (action.category ?? "general").trim().toLowerCase() || "general";
        const remindAt = action.remind_at && !Number.isNaN(Date.parse(action.remind_at))
          ? new Date(action.remind_at).toISOString()
          : null;

        const { data, error } = await supabase
          .from("inbox_notes")
          .insert({
            content,
            category,
            remind_at: remindAt,
            done: false,
          })
          .select("id, content, category, remind_at")
          .single();

        if (error) throw error;
        executed.push({ type: "inbox_note", table: "inbox_notes", record: data });
      } else if (action.type === "running_rpe") {
        const rpeText = (action.rpe_notes ?? "").trim() || text;
        const { data: latestRun, error: fetchError } = await supabase
          .from("running_activities")
          .select("id, name, activity_date, rpe_notes")
          .order("activity_date", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (fetchError) throw fetchError;

        if (latestRun) {
          const mergedNotes = latestRun.rpe_notes
            ? `${latestRun.rpe_notes}\n• ${rpeText}`
            : rpeText;

          const { data: updatedRun, error: updateError } = await supabase
            .from("running_activities")
            .update({ rpe_notes: mergedNotes })
            .eq("id", latestRun.id)
            .select("id, name, activity_date, rpe_notes")
            .single();

          if (updateError) throw updateError;
          executed.push({ type: "running_rpe", table: "running_activities", record: updatedRun });
        } else {
          // Si aún no hay entrenos sincronizados de Strava, guardamos la sensación en inbox_notes para no perderla
          const { data: fallbackNote, error: fallbackError } = await supabase
            .from("inbox_notes")
            .insert({
              content: `[Sensación entreno] ${rpeText}`,
              category: "running",
              done: false,
            })
            .select("id, content, category")
            .single();

          if (fallbackError) throw fallbackError;
          executed.push({
            type: "running_rpe",
            table: "inbox_notes",
            fallback: true,
            record: fallbackNote,
          });
        }
      }
    } catch (err) {
      const message = err instanceof Error
        ? err.message
        : (err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : JSON.stringify(err));
      errors.push({ action, error: message });
    }
  }

  return jsonResponse({
    ok: errors.length === 0 || executed.length > 0,
    summary: classified.summary,
    executed,
    errors,
  });
});
