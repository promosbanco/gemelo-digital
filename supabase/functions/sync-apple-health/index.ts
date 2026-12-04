import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const EDGE_VERSION = "v2.3";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-apple-health-secret, x-ios-shortcut-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODELS = [
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
];

const MIGUEL_SAN_SILVESTRE_PROFILE = {
  race: "San Silvestre Vallecana 10K — 31 de diciembre de 2026",
  goal: "Sub 45:00 (4:30–4:32/km) · Plan A: 45:15 (4:31/km) · Plan B: 44:55 (4:29/km)",
  reference: "Media Maratón Nocturna Móstoles a 5:01/km (95%)",
  frequency: "2 días/semana fijos (Martes calidad + Domingo tirada larga) ~25 km/sem + 1 día opcional de fuerza preventiva (Mié o Jue, 25–30 min)",
  zones: {
    Z2_facil: "5:30–5:50/km (RPE 4–5/10) — Tirada larga, calentamiento y enfriamiento",
    Z3_controlado: "4:55–5:10/km (RPE 6–7/10) — Ritmo MM y finales progresivos",
    Z4_umbral: "4:38–4:45/km (RPE 7.5–8/10) — Bloques largos y Tempo continuo",
    ritmo_10K: "4:30–4:36/km (RPE 8.5–9/10) — Series específicas y carrera",
  },
  rules: [
    "Si solo puede salir 1 día en la semana: priorizar siempre el martes (umbral / ritmo 10K).",
    "Pádel: evitar lunes y sábado; si juega en semana de carga, recortar 2–3 km la tirada larga del domingo.",
    "Lluvia o viento fuerte: correr por RPE olvidando el ritmo exacto del reloj.",
    "Semáforo molestias: Verde (<=3/10, cede al calentar) -> -15-20% volumen y Z2; Ámbar (4-5/10, empeora) -> bici/elíptica; Rojo -> parar.",
  ],
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify({ version: EDGE_VERSION, ...body }), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function getMadridTodayAndDaysToRace(): { todayStr: string; daysToRace: number } {
  const now = new Date();
  let todayStr = now.toISOString().slice(0, 10);
  try {
    todayStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    // Fallback
  }
  const todayMs = Date.parse(`${todayStr}T00:00:00+01:00`);
  const raceMs = Date.parse("2026-12-31T00:00:00+01:00");
  const daysToRace = Math.max(0, Math.round((raceMs - todayMs) / (24 * 3600 * 1000)));
  return { todayStr, daysToRace };
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return JSON.stringify(err);
}

function parseSpanishNum(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const match = s.match(/[-+]?\d[\d.,]*/);
  if (!match) return null;
  let numStr = match[0];
  if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/\./g, "");
  } else if (numStr.includes(",") && numStr.includes(".")) {
    numStr = numStr.lastIndexOf(",") > numStr.lastIndexOf(".")
      ? numStr.replace(/\./g, "").replace(",", ".")
      : numStr.replace(/,/g, "");
  } else if (numStr.includes(",")) {
    numStr = numStr.replace(",", ".");
  }
  const n = Number(numStr);
  return Number.isFinite(n) ? n : null;
}

function parseMetricList(raw: unknown, agg: "sum" | "avg" | "last"): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const parts = Array.isArray(raw)
    ? raw
    : String(raw).split(/[\n;]+/).map((p) => p.trim()).filter(Boolean);
  const nums = parts.map((p) => parseSpanishNum(p)).filter((n): n is number => n !== null && n >= 0);
  if (nums.length === 0) return null;
  if (agg === "sum") return nums.reduce((a, b) => a + b, 0);
  if (agg === "avg") return nums.reduce((a, b) => a + b, 0) / nums.length;
  return nums[nums.length - 1];
}

function parseDurationTextToSec(text: string): number | null {
  const s = text.trim();
  if (!s) return null;
  const colonMatch = s.match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
  if (colonMatch) {
    if (colonMatch[3] !== undefined) {
      return Number(colonMatch[1]) * 3600 + Number(colonMatch[2]) * 60 + Number(colonMatch[3]);
    }
    return Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
  }
  const hasUnit = /(?:h|hora|horas|min|minuto|minutos|s|seg|segundo|segundos)\b/i.test(s);
  if (hasUnit) {
    const hMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hora|horas)\b/i);
    const mMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:m|min|minuto|minutos)\b/i);
    const sMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(?:s|seg|segundo|segundos)\b/i);
    const h = hMatch ? (parseSpanishNum(hMatch[1]) || 0) : 0;
    const m = mMatch ? (parseSpanishNum(mMatch[1]) || 0) : 0;
    const sec = sMatch ? (parseSpanishNum(sMatch[1]) || 0) : 0;
    const total = Math.round(h * 3600 + m * 60 + sec);
    if (total > 0) return total;
  }
  return null;
}

function parseSleepHours(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const parts = Array.isArray(raw)
    ? raw
    : String(raw).split(/[\n;]+/).map((p) => p.trim()).filter(Boolean);
  let totalHours = 0;
  let matchedAny = false;
  for (const part of parts) {
    const durSec = parseDurationTextToSec(String(part));
    if (durSec !== null) {
      totalHours += durSec / 3600;
      matchedAny = true;
    } else {
      const n = parseSpanishNum(part);
      if (n !== null && n >= 0) {
        totalHours += n > 24 && n <= 1440 ? n / 60 : n;
        matchedAny = true;
      }
    }
  }
  return matchedAny ? Number(totalHours.toFixed(2)) : null;
}

function parseDistanceKm(rawKm: unknown, rawM: unknown): number | null {
  if (rawKm !== undefined && rawKm !== null && String(rawKm).trim() !== "") {
    const s = String(rawKm).toLowerCase();
    const n = parseSpanishNum(rawKm);
    if (n !== null && n > 0) {
      if ((/\bm(?:etros?)?\b/.test(s) && !s.includes("km")) || n > 150) {
        return Number((n / 1000).toFixed(3));
      }
      return Number(n.toFixed(3));
    }
  }
  if (rawM !== undefined && rawM !== null && String(rawM).trim() !== "") {
    const n = parseSpanishNum(rawM);
    if (n !== null && n > 0) return Number((n / 1000).toFixed(3));
  }
  return null;
}

function parseMovingTimeSec(rawSec: unknown, rawMin: unknown): number | null {
  for (const cand of [rawMin, rawSec]) {
    if (cand !== undefined && cand !== null && String(cand).trim() !== "") {
      const parsed = parseDurationTextToSec(String(cand));
      if (parsed !== null && parsed > 0) return parsed;
    }
  }
  const secNum = parseSpanishNum(rawSec);
  if (secNum !== null && secNum > 0) return Math.round(secNum);
  const minNum = parseSpanishNum(rawMin);
  if (minNum !== null && minNum > 0) return Math.round(minNum * 60);
  return null;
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
  if (!text) throw new Error("Gemini no devolvió contenido.");
  return text;
}

const COACH_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    coach_summary: {
      type: "STRING",
      description: "Resumen breve y directo en español (máximo 210 caracteres) del ajuste y pautas para el siguiente entreno.",
    },
    next_workout: {
      type: "OBJECT",
      description: "Pautas detalladas y concisas para el próximo entrenamiento de Miguel.",
      properties: {
        planned_date: { type: "STRING" },
        session_type: { type: "STRING" },
        warmup: { type: "STRING" },
        main_block: { type: "STRING" },
        cooldown: { type: "STRING" },
        target_distance_km: { type: "NUMBER" },
        target_pace: { type: "STRING" },
        key_focus: { type: "STRING" },
        adaptation_reason: { type: "STRING" },
        race_readiness_note: {
          type: "STRING",
          description: "1 línea concisa estimando cómo llega Miguel al objetivo Sub 45 según sus últimas carreras y los días que quedan al 31 dic.",
        },
        days_to_race: { type: "NUMBER" },
      },
      required: [
        "planned_date",
        "session_type",
        "warmup",
        "main_block",
        "cooldown",
        "target_distance_km",
        "target_pace",
        "key_focus",
        "adaptation_reason",
        "race_readiness_note",
      ],
    },
    adjustments: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          plan_id: { type: "STRING" },
          should_adapt: { type: "BOOLEAN" },
          new_session_type: { type: "STRING" },
          new_description: { type: "STRING" },
          new_target_distance_km: { type: "NUMBER" },
          new_target_pace: { type: "STRING" },
          ai_adaptation_reason: { type: "STRING" },
        },
        required: ["plan_id", "should_adapt", "ai_adaptation_reason"],
      },
    },
  },
  required: ["coach_summary", "next_workout", "adjustments"],
};

async function adaptTrainingPlanWithGemini(
  supabase: SupabaseClient,
  geminiApiKey: string,
  userContextNotes = "",
): Promise<{
  coach_summary: string;
  adapted_count: number;
  days_to_race: number;
  next_workout: Record<string, unknown> | null;
  model_used?: string;
}> {
  const fourWeeksAgo = new Date(Date.now() - 28 * 24 * 3600 * 1000).toISOString();
  const { todayStr, daysToRace } = getMadridTodayAndDaysToRace();

  const [actRes, planRes, healthRes] = await Promise.all([
    supabase
      .from("running_activities")
      .select("name, activity_date, distance_km, moving_time_sec, avg_pace_sec_km, avg_hr, max_hr, elevation_gain, rpe_notes, source")
      .gte("activity_date", fourWeeksAgo)
      .order("activity_date", { ascending: false })
      .limit(20),
    supabase
      .from("training_plan")
      .select("id, planned_date, session_type, description, target_distance_km, target_pace, status")
      .gte("planned_date", todayStr)
      .in("status", ["planned", "adapted"])
      .order("planned_date", { ascending: true })
      .limit(9),
    supabase
      .from("health_daily_metrics")
      .select("metric_date, steps, sleep_hours, resting_hr, hrv_ms, weight_kg, active_kcal")
      .order("metric_date", { ascending: false })
      .limit(7),
  ]);

  if (actRes.error) throw actRes.error;
  if (planRes.error) throw planRes.error;

  const recentHealthMetrics = healthRes.error ? [] : (healthRes.data ?? []);

  const recentActivities = (actRes.data ?? []).map((a) => ({
    ...a,
    pace_formatted: formatPace(a.avg_pace_sec_km),
    duration_min: a.moving_time_sec ? Math.round(Number(a.moving_time_sec) / 60) : null,
  }));
  const upcomingPlan = planRes.data ?? [];

  if (upcomingPlan.length === 0) {
    return {
      coach_summary: "No hay sesiones futuras activas en el plan para adaptar.",
      adapted_count: 0,
      days_to_race: daysToRace,
      next_workout: null,
    };
  }

  const systemPrompt = [
    "Eres el entrenador personal de running de Miguel.",
    "Conoces perfectamente su objetivo: San Silvestre Vallecana 10K (31 dic 2026) Sub 45:00 (4:30–4:32/km),",
    "su estructura fija de 2 días/semana (Martes calidad + Domingo tirada larga), sus zonas exactas (Z2 5:30-5:50, Z3 4:55-5:10, Z4 4:38-4:45, 10K 4:30-4:36)",
    "y sus reglas obligatorias:",
    "- Pádel reciente o en semana de carga -> recortar 2–3 km la tirada larga del domingo.",
    "- Semáforo molestias: Verde (<=3/10, cede al calentar) -> bajar 15-20% volumen y pasar a Z2; Ámbar (4-5/10, empeora) -> cambiar por bici/elíptica; Rojo (dolor punzante/cojera) -> parar.",
    "- Lluvia o viento fuerte -> priorizar esfuerzo percibido (RPE) sobre el ritmo exacto del reloj.",
    "- Semana de solo 1 día -> priorizar el martes (estímulo de umbral / ritmo 10K).",
    "Analiza sus carreras previas de las últimas 4 semanas + cualquier novedad que indique Miguel hoy,",
    "adapta las próximas sesiones si hace falta (o mantén la progresión si va bien) y devuelve las pautas concretas de su SIGUIENTE entrenamiento (calentamiento, bloque principal, enfriamiento, ritmos, foco clave y race_readiness_note).",
    "Usa únicamente los UUID exactos de 'plan_id' proporcionados. Sé conciso, práctico y técnico.",
  ].join(" ");

  const userContext = {
    today: todayStr,
    days_to_race: daysToRace,
    athlete_profile: MIGUEL_SAN_SILVESTRE_PROFILE,
    user_feedback_today: userContextNotes.trim() || "Sin novedades adicionales.",
    recent_4_weeks_activities: recentActivities,
    recent_health_metrics: recentHealthMetrics,
    upcoming_training_plan: upcomingPlan,
  };

  let advice: {
    coach_summary?: string;
    next_workout?: Record<string, unknown>;
    adjustments?: Array<{
      plan_id: string;
      should_adapt: boolean;
      new_session_type?: string;
      new_description?: string;
      new_target_distance_km?: number;
      new_target_pace?: string;
      ai_adaptation_reason?: string;
    }>;
  } | null = null;
  let modelUsed = "";
  let lastError = "Error llamando a Gemini";

  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 22000);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: COACH_RESPONSE_SCHEMA,
      };
      if (!model.includes("2.5")) {
        generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(userContext) }] }],
          generationConfig,
        }),
      });

      if (!res.ok) {
        const errTxt = await res.text();
        lastError = `${model} HTTP ${res.status}: ${errTxt.slice(0, 220)}`;
        if (res.status === 404 || res.status === 429 || res.status === 503 || res.status === 400) {
          continue;
        }
        throw new Error(lastError);
      }

      const payload = (await res.json()) as Record<string, unknown>;
      const rawJson = extractGeminiJsonText(payload);
      advice = JSON.parse(rawJson);
      modelUsed = model;
      break;
    } catch (err) {
      lastError = `${model}: ${formatError(err)}`;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!advice) throw new Error(lastError);

  const validIds = new Set(upcomingPlan.map((p) => p.id));
  let adaptedCount = 0;

  for (const adj of advice.adjustments ?? []) {
    if (!validIds.has(adj.plan_id) || !adj.should_adapt) continue;
    const updateFields: Record<string, unknown> = {
      status: "adapted",
      ai_adaptation_reason: adj.ai_adaptation_reason || "Ajustado según tu carga reciente y objetivo Sub 45.",
    };
    if (adj.new_session_type) updateFields.session_type = adj.new_session_type;
    if (adj.new_description) updateFields.description = adj.new_description;
    if (adj.new_target_distance_km !== undefined && Number.isFinite(Number(adj.new_target_distance_km))) {
      updateFields.target_distance_km = Number(adj.new_target_distance_km);
    }
    if (adj.new_target_pace) updateFields.target_pace = adj.new_target_pace;

    const { error: updErr } = await supabase
      .from("training_plan")
      .update(updateFields)
      .eq("id", adj.plan_id);
    if (updErr) throw updErr;
    adaptedCount += 1;
  }

  const nextWorkoutOut = advice.next_workout
    ? { ...advice.next_workout, days_to_race: advice.next_workout.days_to_race ?? daysToRace }
    : null;

  return {
    coach_summary: advice.coach_summary || `Plan revisado: ${adaptedCount} sesiones adaptadas.`,
    adapted_count: adaptedCount,
    days_to_race: daysToRace,
    next_workout: nextWorkoutOut,
    model_used: modelUsed,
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
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  const appleSecret = Deno.env.get("APPLE_HEALTH_SECRET")?.trim();

  if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
    return jsonResponse({ ok: false, error: "Faltan variables de entorno en Supabase." }, 500);
  }

  const urlSecret = new URL(req.url).searchParams.get("secret")?.trim() || "";
  const incomingSecret = (
    req.headers.get("x-apple-health-secret") ||
    req.headers.get("x-ios-shortcut-secret") ||
    urlSecret
  ).trim();
  const authHeader = req.headers.get("Authorization");

  let supabase: SupabaseClient;
  if (appleSecret && incomingSecret && incomingSecret === appleSecret) {
    if (!serviceRoleKey) {
      return jsonResponse({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY no disponible." }, 500);
    }
    supabase = createClient(supabaseUrl, serviceRoleKey);
  } else if (authHeader && authHeader.startsWith("Bearer ")) {
    supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData?.user) {
      return jsonResponse({ ok: false, error: "Sesión inválida o secreto incorrecto." }, 401);
    }
  } else {
    return jsonResponse({ ok: false, error: "Se requiere Bearer JWT o cabecera x-apple-health-secret." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: "El cuerpo debe ser JSON válido." }, 400);
  }

  if (body.mode === "ping") {
    return jsonResponse({
      ok: true,
      pong: true,
      spoken_reply: "Conexión con tu Gemelo Digital lista.",
    });
  }

  if (body.mode === "adapt_only" || body.mode === "next_workout") {
    try {
      const userNotes = typeof body.user_context === "string" ? body.user_context : "";
      const coach = await adaptTrainingPlanWithGemini(supabase, geminiApiKey, userNotes);
      return jsonResponse({ ok: true, ...coach });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  const parsedIncomingDist = parseDistanceKm(body.distance_km, body.distance_m);
  const hasWorkoutPayload = parsedIncomingDist !== null && parsedIncomingDist > 0;
  const hasDailyMetricKeys = ["steps", "sleep_hours", "resting_hr", "hrv_ms", "weight_kg", "active_kcal"]
    .some((k) => body[k] !== undefined && body[k] !== null && String(body[k]).trim() !== "");

  if (body.mode === "daily_metrics" || (hasDailyMetricKeys && !hasWorkoutPayload)) {
    try {
      const { todayStr } = getMadridTodayAndDaysToRace();
      const rawMetricDate = typeof body.metric_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.metric_date.trim())
        ? body.metric_date.trim()
        : todayStr;

      const { data: existingRow } = await supabase
        .from("health_daily_metrics")
        .select("*")
        .eq("metric_date", rawMetricDate)
        .maybeSingle();

      const metricOrExisting = (key: string, agg: "sum" | "avg" | "last", integer = false): number | null => {
        const raw = body[key];
        if (raw !== undefined && raw !== null && String(raw).trim() !== "") {
          const parsed = key === "sleep_hours" ? parseSleepHours(raw) : parseMetricList(raw, agg);
          if (parsed !== null && Number.isFinite(parsed) && parsed >= 0) {
            return integer ? Math.round(parsed) : Number(parsed.toFixed(2));
          }
        }
        const prev = existingRow ? (existingRow as Record<string, unknown>)[key] : null;
        return prev !== undefined && prev !== null ? Number(prev) : null;
      };

      const upsertPayload = {
        metric_date: rawMetricDate,
        steps: metricOrExisting("steps", "sum", true),
        sleep_hours: metricOrExisting("sleep_hours", "sum", false),
        resting_hr: metricOrExisting("resting_hr", "avg", false),
        hrv_ms: metricOrExisting("hrv_ms", "avg", false),
        weight_kg: metricOrExisting("weight_kg", "last", false),
        active_kcal: metricOrExisting("active_kcal", "sum", true),
        notes: typeof body.notes === "string" && body.notes.trim()
          ? body.notes.trim()
          : (existingRow?.notes ?? null),
        source: typeof body.source === "string" && body.source.trim()
          ? body.source.trim()
          : "ios_shortcut",
      };

      const { data: savedRow, error: metricErr } = await supabase
        .from("health_daily_metrics")
        .upsert(upsertPayload, { onConflict: "metric_date" })
        .select("*")
        .single();
      if (metricErr) throw metricErr;

      const summaryParts: string[] = [];
      if (savedRow.steps !== null) summaryParts.push(`${savedRow.steps} pasos`);
      if (savedRow.sleep_hours !== null) summaryParts.push(`${savedRow.sleep_hours} horas de sueño`);
      if (savedRow.resting_hr !== null) summaryParts.push(`${savedRow.resting_hr} ppm en reposo`);
      if (savedRow.hrv_ms !== null) summaryParts.push(`${savedRow.hrv_ms} ms de variabilidad`);
      if (savedRow.weight_kg !== null) summaryParts.push(`${savedRow.weight_kg} kg`);

      const spokenReply = summaryParts.length > 0
        ? `Métricas de salud guardadas para ${rawMetricDate}: ${summaryParts.join(", ")}.`
        : `Métricas de salud actualizadas para ${rawMetricDate}.`;

      return jsonResponse({
        ok: true,
        metrics: savedRow,
        spoken_reply: spokenReply,
      });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  try {
    const rawDate = typeof body.activity_date === "string" && !Number.isNaN(Date.parse(body.activity_date))
      ? new Date(body.activity_date).toISOString()
      : new Date().toISOString();

    const distanceKm = parseDistanceKm(body.distance_km, body.distance_m);
    if (!distanceKm || distanceKm <= 0) {
      return jsonResponse({ ok: false, error: "Falta distance_km (o distance_m) mayor que 0." }, 400);
    }

    const movingTimeSec = parseMovingTimeSec(body.moving_time_sec, body.duration_min);
    if (!movingTimeSec || movingTimeSec <= 0) {
      return jsonResponse({ ok: false, error: "Falta moving_time_sec (o duration_min) mayor que 0." }, 400);
    }

    const parsedPace = parseSpanishNum(body.avg_pace_sec_km);
    const avgPaceSecKm = parsedPace && parsedPace > 0
      ? parsedPace
      : Number((movingTimeSec / distanceKm).toFixed(2));

    const source = typeof body.source === "string" && body.source.trim()
      ? body.source.trim()
      : "apple_fitness";
    const externalId = typeof body.external_id === "string" && body.external_id.trim()
      ? body.external_id.trim()
      : `${source}_${rawDate.slice(0, 16)}_${Math.round(distanceKm * 100)}`;

    const avgHrVal = parseSpanishNum(body.avg_hr);
    const maxHrVal = parseSpanishNum(body.max_hr);
    const elevVal = parseSpanishNum(body.elevation_gain);

    const record = {
      external_id: externalId,
      source,
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Entreno Apple Fitness",
      activity_date: rawDate,
      distance_km: Number(distanceKm.toFixed(3)),
      moving_time_sec: Math.round(movingTimeSec),
      avg_pace_sec_km: avgPaceSecKm,
      avg_hr: avgHrVal && avgHrVal > 0 ? Math.round(avgHrVal) : null,
      max_hr: maxHrVal && maxHrVal > 0 ? Math.round(maxHrVal) : null,
      elevation_gain: elevVal !== null && elevVal >= 0 ? Math.round(elevVal) : null,
      rpe_notes: typeof body.rpe_notes === "string" && body.rpe_notes.trim() ? body.rpe_notes.trim() : null,
    };

    const { data: savedActivity, error: upsertErr } = await supabase
      .from("running_activities")
      .upsert(record, { onConflict: "external_id" })
      .select("*")
      .single();

    if (upsertErr) throw upsertErr;

    const activityDay = rawDate.slice(0, 10);
    await supabase
      .from("training_plan")
      .update({ status: "completed" })
      .eq("planned_date", activityDay)
      .in("status", ["planned", "adapted"]);

    let coachSummary = "Entrenamiento guardado.";
    let adaptedCount = 0;
    let nextWorkout: Record<string, unknown> | null = null;
    if (body.adapt_plan !== false) {
      const coach = await adaptTrainingPlanWithGemini(
        supabase,
        geminiApiKey,
        record.rpe_notes || "",
      );
      coachSummary = coach.coach_summary;
      adaptedCount = coach.adapted_count;
      nextWorkout = coach.next_workout;
    }

    return jsonResponse({
      ok: true,
      activity: savedActivity,
      coach_summary: coachSummary,
      adapted_count: adaptedCount,
      next_workout: nextWorkout,
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: formatError(err) }, 500);
  }
});
