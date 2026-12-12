import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const EDGE_VERSION = "v5.0";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-apple-health-secret, x-ios-shortcut-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const GEMINI_PRO_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
  "gemini-flash-latest",
];

const GEMINI_MODELS = GEMINI_PRO_MODELS;

const GEMINI_FAST_MODELS = [
  "gemini-3-flash-preview",
  "gemini-4-hydrogen",
  "gemini-flash-latest",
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
    readiness_level: {
      type: "STRING",
      enum: ["optimo", "precaucion", "fatiga"],
      description: "Estado fisiológico actual de Miguel según carga, FC, sueño, HRV, cadencia y agenda.",
    },
    readiness_label: {
      type: "STRING",
      description: "Etiqueta muy corta (2-4 palabras, ej. 'Listo para calidad', 'Carga moderada', 'Prioriza recuperar').",
    },
    coach_summary: {
      type: "STRING",
      description: "Resumen ultra corto en español (máximo 90 caracteres) para toast o push.",
    },
    coach_diagnosis: {
      type: "STRING",
      description: "Diagnóstico claro de 2 frases en lenguaje llano explicando cómo llega hoy Miguel y por qué se adapta así el entreno.",
    },
    next_workout: {
      type: "OBJECT",
      description: "Pautas concretas y muy fáciles de leer para el próximo entrenamiento de Miguel.",
      properties: {
        planned_date: { type: "STRING" },
        session_type: { type: "STRING" },
        warmup: { type: "STRING" },
        main_block: { type: "STRING" },
        cooldown: { type: "STRING" },
        target_distance_km: { type: "NUMBER" },
        target_pace: { type: "STRING" },
        target_hr_zone: { type: "STRING" },
        target_cadence: { type: "STRING" },
        key_focus: { type: "STRING" },
        adaptation_reason: { type: "STRING" },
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
      ],
    },
    tips: {
      type: "ARRAY",
      description: "3 a 4 consejos cortos y accionables (máx 15 palabras cada texto) basados en los datos reales de Miguel.",
      items: {
        type: "OBJECT",
        properties: {
          icon: { type: "STRING", description: "1 emoji representativo." },
          title: { type: "STRING", description: "Título corto (2-4 palabras)." },
          text: { type: "STRING", description: "Consejo práctico en 1 frase corta." },
        },
        required: ["icon", "title", "text"],
      },
    },
    adjustments: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          plan_id: { type: "STRING" },
          should_adapt: { type: "BOOLEAN" },
          new_planned_date: { type: "STRING", description: "Opcional YYYY-MM-DD si conviene mover el día por agenda/fatiga." },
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
  required: ["readiness_level", "readiness_label", "coach_summary", "coach_diagnosis", "next_workout", "tips", "adjustments"],
};

function computeRunningKpis(
  activities: Array<Record<string, unknown>>,
  allPlans: Array<Record<string, unknown>>,
  healthMetrics: Array<Record<string, unknown>>,
): Record<string, unknown> {
  const nowMs = Date.now();
  const dayMs = 24 * 3600 * 1000;
  let km7d = 0;
  let kmPrev7d = 0;
  let km28d = 0;
  const cadences: number[] = [];
  const effFactors: number[] = [];
  const driftSamples: number[] = [];

  for (const a of activities) {
    const dtMs = Date.parse(String(a.activity_date || ""));
    const dist = Number(a.distance_km) || 0;
    if (Number.isFinite(dtMs)) {
      const ageDays = (nowMs - dtMs) / dayMs;
      if (ageDays <= 7) km7d += dist;
      else if (ageDays <= 14) kmPrev7d += dist;
      if (ageDays <= 28) km28d += dist;
    }
    const cad = Number(a.avg_cadence);
    if (Number.isFinite(cad) && cad > 100) cadences.push(cad);

    const paceSec = Number(a.avg_pace_sec_km);
    const hr = Number(a.avg_hr);
    const watts = Number(a.avg_watts);
    if (watts > 0 && hr > 60) {
      effFactors.push(Number((watts / hr).toFixed(2)));
    } else if (paceSec > 0 && hr > 60) {
      const mPerMin = 1000 / (paceSec / 60);
      effFactors.push(Number((mPerMin / hr).toFixed(2)));
    }

    const splits = Array.isArray(a.splits_json) ? (a.splits_json as Array<Record<string, unknown>>) : [];
    if (splits.length >= 4) {
      const half = Math.floor(splits.length / 2);
      const calcRatio = (arr: Array<Record<string, unknown>>) => {
        const valid = arr.filter((s) => Number(s.pace_sec_km) > 0 && Number(s.avg_hr) > 60);
        if (valid.length === 0) return null;
        const avgRatio = valid.reduce((acc, s) => {
          const speed = 1000 / Number(s.pace_sec_km);
          return acc + speed / Number(s.avg_hr);
        }, 0) / valid.length;
        return avgRatio;
      };
      const r1 = calcRatio(splits.slice(0, half));
      const r2 = calcRatio(splits.slice(half));
      if (r1 && r2 && r1 > 0) {
        const driftPct = Number((((r1 - r2) / r1) * 100).toFixed(1));
        driftSamples.push(driftPct);
      }
    }
  }

  const avgWeekly28d = km28d / 4;
  const acwr = avgWeekly28d > 0.5 ? Number((km7d / avgWeekly28d).toFixed(2)) : null;

  let proj10kSec: number | null = null;
  for (const a of activities.slice(0, 8)) {
    const d = Number(a.distance_km);
    const t = Number(a.moving_time_sec);
    if (d >= 3 && t > 0) {
      const p = t * Math.pow(10 / d, 1.06);
      if (proj10kSec === null || p < proj10kSec) proj10kSec = Math.round(p);
    }
  }

  const avgSleep = (() => {
    const s = healthMetrics.map((m) => Number(m.sleep_hours)).filter((n) => Number.isFinite(n) && n > 0);
    return s.length ? Number((s.reduce((a, b) => a + b, 0) / s.length).toFixed(1)) : null;
  })();
  const avgHrv = (() => {
    const s = healthMetrics.map((m) => Number(m.hrv_ms)).filter((n) => Number.isFinite(n) && n > 0);
    return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null;
  })();
  const avgRhr = (() => {
    const s = healthMetrics.map((m) => Number(m.resting_hr)).filter((n) => Number.isFinite(n) && n > 0);
    return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null;
  })();

  return {
    km_last_7d: Number(km7d.toFixed(1)),
    km_prev_7d: Number(kmPrev7d.toFixed(1)),
    avg_weekly_km_28d: Number(avgWeekly28d.toFixed(1)),
    acwr_load_ratio: acwr,
    avg_cadence_spm: cadences.length ? Math.round(cadences.reduce((a, b) => a + b, 0) / cadences.length) : null,
    latest_cadence_spm: cadences.length ? cadences[0] : null,
    recent_efficiency_factor: effFactors.length ? effFactors[0] : null,
    recent_cardiac_drift_pct: driftSamples.length ? driftSamples[0] : null,
    projected_10k_time: proj10kSec ? `${Math.floor(proj10kSec / 60)}:${String(proj10kSec % 60).padStart(2, "0")}` : null,
    plan_completed_count: allPlans.filter((p) => p.status === "completed").length,
    plan_skipped_count: allPlans.filter((p) => p.status === "skipped").length,
    avg_sleep_hours_14d: avgSleep,
    avg_hrv_ms_14d: avgHrv,
    avg_resting_hr_14d: avgRhr,
  };
}

async function adaptTrainingPlanWithGemini(
  supabase: SupabaseClient,
  geminiApiKey: string,
  userContextNotes = "",
): Promise<Record<string, unknown>> {
  const fortyFiveDaysAgo = new Date(Date.now() - 45 * 24 * 3600 * 1000).toISOString();
  const { todayStr, daysToRace } = getMadridTodayAndDaysToRace();
  const in14DaysIso = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

  const [actRes, allPlanRes, healthRes, agendaRes, notesRes, memRes] = await Promise.all([
    supabase
      .from("running_activities")
      .select("name, activity_date, distance_km, moving_time_sec, avg_pace_sec_km, avg_hr, max_hr, elevation_gain, avg_watts, weighted_avg_watts, avg_cadence, avg_stride_length_m, ground_contact_time_ms, vertical_oscillation_cm, elev_high, calories, suffer_score, splits_json, hr_zones_json, rpe_notes, source")
      .gte("activity_date", fortyFiveDaysAgo)
      .order("activity_date", { ascending: false })
      .limit(24),
    supabase
      .from("training_plan")
      .select("id, planned_date, session_type, description, target_distance_km, target_pace, status, ai_adaptation_reason")
      .order("planned_date", { ascending: true })
      .limit(40),
    supabase
      .from("health_daily_metrics")
      .select("metric_date, steps, sleep_hours, resting_hr, hrv_ms, weight_kg, active_kcal")
      .order("metric_date", { ascending: false })
      .limit(14),
    supabase
      .from("agenda_events")
      .select("title, event_date, notes")
      .gte("event_date", new Date().toISOString())
      .lte("event_date", in14DaysIso)
      .order("event_date", { ascending: true })
      .limit(20),
    supabase
      .from("inbox_notes")
      .select("content, category, due_date, priority")
      .eq("done", false)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("twin_memory")
      .select("topic, content, category")
      .order("pinned", { ascending: false })
      .limit(30),
  ]);

  if (actRes.error) throw actRes.error;
  if (allPlanRes.error) throw allPlanRes.error;

  const recentHealthMetrics = healthRes.error ? [] : (healthRes.data ?? []);
  const allPlans = (allPlanRes.data ?? []) as Array<Record<string, unknown>>;
  const upcomingPlan = allPlans.filter((p) => p.status === "planned" || p.status === "adapted");

  const recentActivities = (actRes.data ?? []).map((a) => ({
    ...a,
    pace_formatted: formatPace(a.avg_pace_sec_km),
    duration_min: a.moving_time_sec ? Math.round(Number(a.moving_time_sec) / 60) : null,
  }));

  if (upcomingPlan.length === 0) {
    return {
      readiness_level: "optimo",
      readiness_label: "Sin sesiones futuras",
      coach_summary: "No hay sesiones pendientes en el plan.",
      coach_diagnosis: "No quedan sesiones futuras activas en el plan.",
      adapted_count: 0,
      days_to_race: daysToRace,
      next_workout: null,
      tips: [],
    };
  }

  const computedKpis = computeRunningKpis(recentActivities, allPlans, recentHealthMetrics);

  const systemPrompt = [
    "Eres el mejor entrenador de running de élite del mundo, especialista en 10K y fisiología aplicada.",
    "Tu atleta es Miguel. Su objetivo es la San Silvestre Vallecana 10K (31 dic 2026) Sub 45:00 (4:30–4:32/km).",
    "IMPORTANTE: 'upcoming_training_plan' es SOLO su plan base inicial de referencia. NO estás obligado a dejarlo intacto: adáptalo con criterio de élite según TODOS sus parámetros reales:",
    "1) Fisiología de carreras recientes: ritmo, deriva cardíaca (cardiac_drift_pct), zonas de FC, potencia (W), cadencia (spm), zancada, contacto suelo, desnivel, suffer_score y RPE/sensaciones.",
    "2) Carga y recuperación: ACWR (ratio carga aguda/crónica), volumen semanal, sueño, FC reposo, VFC/HRV, pasos diarios y adherencia.",
    "3) Contexto de vida: eventos en agenda (pádel, viajes, cenas, compromisos que choquen con martes o domingo), notas pendientes y memoria personal (twin_memory).",
    "4) Periodización hacia el 31 dic: fase específica vs tapering final en las últimas 10-14 días para llegar fresco y rápido al 10K.",
    "Reglas fijas de Miguel: estructura base Martes (calidad) + Domingo (tirada), pero si detectas conflicto en agenda o fatiga alta puedes ajustar días (new_planned_date), volumen, ritmos o bloques; si juega al pádel recorta 2-3 km la tirada larga; si hay molestia aplica semáforo Verde/Ámbar/Rojo.",
    "Redacta 'coach_diagnosis' en 2 frases claras y directas, 'next_workout' súper limpio y fácil de seguir, y 'tips' con 3-4 consejos concretos y accionables basados en sus datos reales (ej. cadencia, estrategia de ritmo, recuperación/sueño, fuerza).",
    "Usa únicamente UUIDs exactos de 'upcoming_training_plan' en adjustments[].plan_id.",
  ].join("\n");

  const userContext = {
    today: todayStr,
    days_to_race: daysToRace,
    athlete_profile: MIGUEL_SAN_SILVESTRE_PROFILE,
    user_feedback_today: userContextNotes.trim() || "Sin novedades adicionales.",
    computed_kpis: computedKpis,
    recent_45d_activities: recentActivities,
    recent_14d_health: recentHealthMetrics,
    upcoming_14d_agenda: agendaRes.error ? [] : (agendaRes.data ?? []),
    pending_notes: notesRes.error ? [] : (notesRes.data ?? []),
    twin_memory: memRes.error ? [] : (memRes.data ?? []),
    initial_plan_history: allPlans.slice(0, 12),
    upcoming_training_plan: upcomingPlan,
  };

  let advice: Record<string, unknown> | null = null;
  let modelUsed = "";
  let lastError = "Error llamando a Gemini";

  for (let mIdx = 0; mIdx < GEMINI_PRO_MODELS.length; mIdx += 1) {
    const model = GEMINI_PRO_MODELS[mIdx];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), mIdx === 0 ? 36000 : 22000);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.25,
        maxOutputTokens: 6144,
        responseMimeType: "application/json",
        responseSchema: COACH_RESPONSE_SCHEMA,
      };
      if (model.includes("gemini-4-hydrogen") || model.includes("3-flash-preview")) {
        generationConfig.thinkingConfig = { thinkingLevel: "high" };
      } else if (model.includes("3.8-flash") || model.includes("3.7-flash")) {
        generationConfig.thinkingConfig = { thinkingLevel: "medium" };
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
      advice = JSON.parse(rawJson) as Record<string, unknown>;
      modelUsed = model;
      break;
    } catch (err) {
      lastError = `${model}: ${formatError(err)}`;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!advice) throw new Error(lastError);

  const validIds = new Set(upcomingPlan.map((p) => String(p.id)));
  let adaptedCount = 0;

  const adjustments = Array.isArray(advice.adjustments) ? (advice.adjustments as Array<Record<string, unknown>>) : [];
  for (const adj of adjustments) {
    const pid = String(adj.plan_id || "");
    if (!validIds.has(pid) || !adj.should_adapt) continue;
    const updateFields: Record<string, unknown> = {
      status: "adapted",
      ai_adaptation_reason: adj.ai_adaptation_reason || "Ajustado según tu carga reciente y objetivo Sub 45.",
    };
    if (typeof adj.new_planned_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(adj.new_planned_date.trim())) {
      updateFields.planned_date = adj.new_planned_date.trim();
    }
    if (adj.new_session_type) updateFields.session_type = adj.new_session_type;
    if (adj.new_description) updateFields.description = adj.new_description;
    if (adj.new_target_distance_km !== undefined && Number.isFinite(Number(adj.new_target_distance_km))) {
      updateFields.target_distance_km = Number(adj.new_target_distance_km);
    }
    if (adj.new_target_pace) updateFields.target_pace = adj.new_target_pace;

    const { error: updErr } = await supabase
      .from("training_plan")
      .update(updateFields)
      .eq("id", pid);
    if (updErr) throw updErr;
    adaptedCount += 1;
  }

  const rawNext = (advice.next_workout && typeof advice.next_workout === "object")
    ? (advice.next_workout as Record<string, unknown>)
    : null;
  const nextWorkoutOut = rawNext
    ? { ...rawNext, days_to_race: rawNext.days_to_race ?? daysToRace }
    : null;

  const coachState = {
    readiness_level: advice.readiness_level || "optimo",
    readiness_label: advice.readiness_label || "Listo",
    coach_summary: advice.coach_summary || `Plan revisado: ${adaptedCount} sesiones adaptadas.`,
    coach_diagnosis: advice.coach_diagnosis || "",
    adapted_count: adaptedCount,
    days_to_race: daysToRace,
    next_workout: nextWorkoutOut,
    tips: Array.isArray(advice.tips) ? advice.tips.slice(0, 4) : [],
    computed_kpis: computedKpis,
    analyzed_at: new Date().toISOString(),
    model_used: modelUsed,
  };

  try {
    await supabase
      .from("app_integrations")
      .upsert({ provider: "running_coach_state", config: coachState }, { onConflict: "provider" });
  } catch {
    // Non-fatal if persistence fails
  }

  return coachState;
}

async function callGeminiSimpleStructured<T>(params: {
  geminiApiKey: string;
  systemPrompt: string;
  parts: Array<Record<string, unknown>>;
  schema: Record<string, unknown>;
  models?: string[];
  maxOutputTokens?: number;
}): Promise<T> {
  const models = params.models ?? GEMINI_PRO_MODELS;
  let lastError = "Error llamando a Gemini";
  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.geminiApiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        maxOutputTokens: params.maxOutputTokens ?? 1024,
        responseMimeType: "application/json",
        responseSchema: params.schema,
      };
      if (model.includes("gemini-4-hydrogen") || model.includes("3-flash-preview")) {
        generationConfig.thinkingConfig = { thinkingLevel: "medium" };
      } else if (model.includes("3.8-flash") || model.includes("3.7-flash")) {
        generationConfig.thinkingConfig = { thinkingLevel: "medium" };
      }
      const res = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: params.systemPrompt }] },
          contents: [{ role: "user", parts: params.parts }],
          generationConfig,
        }),
      });
      if (!res.ok) {
        const errTxt = await res.text();
        lastError = `${model} HTTP ${res.status}: ${errTxt.slice(0, 180)}`;
        if (res.status === 404 || res.status === 429 || res.status === 503 || res.status === 400) continue;
        throw new Error(lastError);
      }
      const payload = (await res.json()) as Record<string, unknown>;
      return JSON.parse(extractGeminiJsonText(payload)) as T;
    } catch (err) {
      lastError = `${model}: ${formatError(err)}`;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastError);
}

async function saveRunningWorkoutAndAdapt(params: {
  supabase: SupabaseClient;
  geminiApiKey: string;
  name: string;
  activityDateIso: string;
  distanceKm: number;
  movingTimeSec: number;
  avgHr?: number | null;
  maxHr?: number | null;
  elevationGain?: number | null;
  avgWatts?: number | null;
  weightedAvgWatts?: number | null;
  maxWatts?: number | null;
  avgCadence?: number | null;
  avgStrideLengthM?: number | null;
  groundContactTimeMs?: number | null;
  verticalOscillationCm?: number | null;
  elevHigh?: number | null;
  elevLow?: number | null;
  calories?: number | null;
  sufferScore?: number | null;
  splitsJson?: unknown;
  hrZonesJson?: unknown;
  streamsJson?: unknown;
  deviceName?: string | null;
  rpeNotes?: string | null;
  source: string;
  externalId?: string;
  stravaId?: number | null;
  adaptPlan?: boolean;
}): Promise<Record<string, unknown>> {
  const avgPaceSecKm = Number((params.movingTimeSec / params.distanceKm).toFixed(2));
  const externalId = params.externalId || `${params.source}_${params.activityDateIso.slice(0, 16)}_${Math.round(params.distanceKm * 100)}`;

  const baseRecord: Record<string, unknown> = {
    external_id: externalId,
    source: params.source,
    name: params.name || "Entreno Running",
    activity_date: params.activityDateIso,
    distance_km: Number(params.distanceKm.toFixed(3)),
    moving_time_sec: Math.round(params.movingTimeSec),
    avg_pace_sec_km: avgPaceSecKm,
    avg_hr: params.avgHr && params.avgHr > 0 ? Math.round(params.avgHr) : null,
    max_hr: params.maxHr && params.maxHr > 0 ? Math.round(params.maxHr) : null,
    elevation_gain: params.elevationGain !== null && params.elevationGain !== undefined && params.elevationGain >= 0
      ? Math.round(params.elevationGain)
      : null,
    rpe_notes: params.rpeNotes || null,
  };
  if (params.stravaId) baseRecord.strava_id = params.stravaId;

  const normalizedCadence = normalizeStravaCadence(params.avgCadence);
  const extendedRecord: Record<string, unknown> = { ...baseRecord };
  if (params.avgWatts != null && params.avgWatts > 0) extendedRecord.avg_watts = Math.round(params.avgWatts);
  if (params.weightedAvgWatts != null && params.weightedAvgWatts > 0) extendedRecord.weighted_avg_watts = Math.round(params.weightedAvgWatts);
  if (params.maxWatts != null && params.maxWatts > 0) extendedRecord.max_watts = Math.round(params.maxWatts);
  if (normalizedCadence != null && normalizedCadence > 0) extendedRecord.avg_cadence = normalizedCadence;
  if (params.avgStrideLengthM != null && params.avgStrideLengthM > 0) extendedRecord.avg_stride_length_m = Number(params.avgStrideLengthM.toFixed(2));
  if (params.groundContactTimeMs != null && params.groundContactTimeMs > 0) extendedRecord.ground_contact_time_ms = Math.round(params.groundContactTimeMs);
  if (params.verticalOscillationCm != null && params.verticalOscillationCm > 0) extendedRecord.vertical_oscillation_cm = Number(params.verticalOscillationCm.toFixed(1));
  if (params.elevHigh != null) extendedRecord.elev_high = Math.round(params.elevHigh);
  if (params.elevLow != null) extendedRecord.elev_low = Math.round(params.elevLow);
  if (params.calories != null && params.calories > 0) extendedRecord.calories = Math.round(params.calories);
  if (params.sufferScore != null && params.sufferScore >= 0) extendedRecord.suffer_score = Math.round(params.sufferScore);
  if (params.splitsJson !== undefined && params.splitsJson !== null) extendedRecord.splits_json = params.splitsJson;
  if (params.hrZonesJson !== undefined && params.hrZonesJson !== null) extendedRecord.hr_zones_json = params.hrZonesJson;
  if (params.streamsJson !== undefined && params.streamsJson !== null) extendedRecord.streams_json = params.streamsJson;
  if (params.deviceName) extendedRecord.device_name = params.deviceName;

  let savedActivity: Record<string, unknown> | null = null;
  let mergedExisting = false;

  // Fusión inteligente: si llega desde Apple Fitness (captura / Health Auto Export) y ya existe carrera equivalente de Strava, enriquecerla sin duplicar
  if (params.source === "apple_fitness") {
    const actMs = Date.parse(params.activityDateIso);
    if (Number.isFinite(actMs)) {
      const minIso = new Date(actMs - 18 * 3600 * 1000).toISOString();
      const maxIso = new Date(actMs + 18 * 3600 * 1000).toISOString();
      const { data: candidates } = await params.supabase
        .from("running_activities")
        .select("*")
        .gte("activity_date", minIso)
        .lte("activity_date", maxIso)
        .order("activity_date", { ascending: false })
        .limit(8);

      const match = (candidates ?? []).find((c) => {
        const dDiff = Math.abs(Number(c.distance_km || 0) - params.distanceKm);
        return dDiff <= 0.55;
      }) as Record<string, unknown> | undefined;

      if (match?.id) {
        const enrichPatch: Record<string, unknown> = {};
        if (normalizedCadence) enrichPatch.avg_cadence = normalizedCadence;
        if (params.avgStrideLengthM && !match.avg_stride_length_m) enrichPatch.avg_stride_length_m = Number(params.avgStrideLengthM.toFixed(2));
        if (params.groundContactTimeMs && !match.ground_contact_time_ms) enrichPatch.ground_contact_time_ms = Math.round(params.groundContactTimeMs);
        if (params.verticalOscillationCm && !match.vertical_oscillation_cm) enrichPatch.vertical_oscillation_cm = Number(params.verticalOscillationCm.toFixed(1));
        if (params.avgWatts && !match.avg_watts) enrichPatch.avg_watts = Math.round(params.avgWatts);
        if (params.avgHr && !match.avg_hr) enrichPatch.avg_hr = Math.round(params.avgHr);
        if (params.maxHr && !match.max_hr) enrichPatch.max_hr = Math.round(params.maxHr);
        if (params.elevationGain != null && match.elevation_gain == null) enrichPatch.elevation_gain = Math.round(params.elevationGain);
        if (params.rpeNotes) enrichPatch.rpe_notes = match.rpe_notes ? `${match.rpe_notes}\n• ${params.rpeNotes}` : params.rpeNotes;

        if (Object.keys(enrichPatch).length > 0) {
          const { data: updated, error: updErr } = await params.supabase
            .from("running_activities")
            .update(enrichPatch)
            .eq("id", String(match.id))
            .select("*")
            .single();
          if (!updErr && updated) {
            savedActivity = updated as Record<string, unknown>;
            mergedExisting = true;
          }
        } else {
          savedActivity = match;
          mergedExisting = true;
        }
      }
    }
  }

  if (!mergedExisting) {
    const { data: extSaved, error: upsertErr } = await params.supabase
      .from("running_activities")
      .upsert(extendedRecord, { onConflict: "external_id" })
      .select("*")
      .single();
    if (upsertErr) {
      const errMsg = formatError(upsertErr);
      if (errMsg.includes("42703") || errMsg.includes("PGRST204") || errMsg.includes("column")) {
        const { data: baseSaved, error: baseErr } = await params.supabase
          .from("running_activities")
          .upsert(baseRecord, { onConflict: "external_id" })
          .select("*")
          .single();
        if (baseErr) throw baseErr;
        savedActivity = baseSaved;
      } else {
        throw upsertErr;
      }
    } else {
      savedActivity = extSaved;
    }
  }

  const activityDay = params.activityDateIso.slice(0, 10);
  await params.supabase
    .from("training_plan")
    .update({ status: "completed" })
    .eq("planned_date", activityDay)
    .in("status", ["planned", "adapted"]);

  let coachSummary = "Entrenamiento guardado.";
  let adaptedCount = 0;
  let nextWorkout: Record<string, unknown> | null = null;
  let coachStateOut: Record<string, unknown> | null = null;
  if (params.adaptPlan !== false) {
    const coach = await adaptTrainingPlanWithGemini(
      params.supabase,
      params.geminiApiKey,
      params.rpeNotes || "",
    );
    coachSummary = String(coach.coach_summary || coachSummary);
    adaptedCount = Number(coach.adapted_count || 0);
    nextWorkout = (coach.next_workout as Record<string, unknown>) || null;
    coachStateOut = coach;
  }

  return {
    ok: true,
    merged_existing: mergedExisting,
    activity: savedActivity,
    coach_summary: coachSummary,
    adapted_count: adaptedCount,
    next_workout: nextWorkout,
    coach_state: coachStateOut,
    spoken_reply: `Carrera de ${Number(params.distanceKm.toFixed(2))} km a ${formatPace(avgPaceSecKm)} guardada. ${coachSummary}`,
  };
}

async function parseFreeTextWorkout(
  rawText: string,
  geminiApiKey: string,
): Promise<{
  name: string;
  activity_date: string;
  distance_km: number;
  moving_time_sec: number;
  avg_hr?: number | null;
  avg_cadence?: number | null;
  elevation_gain?: number | null;
}> {
  const { todayStr } = getMadridTodayAndDaysToRace();
  const schema = {
    type: "OBJECT",
    properties: {
      name: { type: "STRING" },
      activity_date: { type: "STRING", description: "ISO 8601 date/time if available, else YYYY-MM-DD." },
      distance_km: { type: "NUMBER" },
      moving_time_sec: { type: "NUMBER" },
      avg_hr: { type: "NUMBER" },
      avg_cadence: { type: "NUMBER", description: "Cadencia media en pasos por minuto (spm/ppm)." },
      elevation_gain: { type: "NUMBER" },
    },
    required: ["distance_km", "moving_time_sec"],
  };

  const parsed = await callGeminiSimpleStructured<{
    name?: string;
    activity_date?: string;
    distance_km: number;
    moving_time_sec: number;
    avg_hr?: number;
    avg_cadence?: number;
    elevation_gain?: number;
  }>({
    geminiApiKey,
    systemPrompt: `Hoy es ${todayStr}. Extrae datos de un entreno de running desde texto o volcado de Apple Salud/Atajos (incluyendo cadencia en ppm/spm si aparece).`,
    parts: [{ text: rawText.slice(0, 6000) }],
    schema,
    models: GEMINI_FAST_MODELS,
  });

  const iso = parsed.activity_date && !Number.isNaN(Date.parse(parsed.activity_date))
    ? new Date(parsed.activity_date).toISOString()
    : new Date().toISOString();

  return {
    name: (parsed.name || "Carrera Apple Salud").trim(),
    activity_date: iso,
    distance_km: Number(parsed.distance_km),
    moving_time_sec: Math.round(Number(parsed.moving_time_sec)),
    avg_hr: parsed.avg_hr ? Math.round(Number(parsed.avg_hr)) : null,
    avg_cadence: parsed.avg_cadence ? normalizeStravaCadence(parsed.avg_cadence) : null,
    elevation_gain: parsed.elevation_gain ? Math.round(Number(parsed.elevation_gain)) : null,
  };
}

async function handleHealthAutoExportPayload(
  supabase: SupabaseClient,
  geminiApiKey: string,
  dataObj: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const workouts = Array.isArray(dataObj.workouts) ? (dataObj.workouts as Array<Record<string, unknown>>) : [];
  const metrics = Array.isArray(dataObj.metrics) ? (dataObj.metrics as Array<Record<string, unknown>>) : [];
  const { todayStr } = getMadridTodayAndDaysToRace();

  // 1. Métricas diarias de Health Auto Export
  const metricAcc: Record<string, Record<string, number>> = {};
  for (const m of metrics) {
    const mName = String(m.name || "").toLowerCase();
    const pts = Array.isArray(m.data) ? (m.data as Array<Record<string, unknown>>) : [];
    for (const pt of pts) {
      const dateStr = String(pt.date || todayStr).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      metricAcc[dateStr] ||= {};
      const qty = Number(pt.qty ?? pt.Avg ?? pt.totalSleep ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      if (mName.includes("step")) metricAcc[dateStr].steps = (metricAcc[dateStr].steps || 0) + qty;
      else if (mName.includes("sleep")) metricAcc[dateStr].sleep_hours = Number(((metricAcc[dateStr].sleep_hours || 0) + (qty > 24 ? qty / 60 : qty)).toFixed(2));
      else if (mName.includes("resting_heart")) metricAcc[dateStr].resting_hr = qty;
      else if (mName.includes("heart_rate_variability")) metricAcc[dateStr].hrv_ms = qty;
      else if (mName.includes("weight") || mName.includes("body_mass")) metricAcc[dateStr].weight_kg = qty;
      else if (mName.includes("active_energy")) metricAcc[dateStr].active_kcal = (metricAcc[dateStr].active_kcal || 0) + qty;
    }
  }

  let savedMetricDays = 0;
  for (const [mDate, vals] of Object.entries(metricAcc)) {
    const { data: existing } = await supabase.from("health_daily_metrics").select("*").eq("metric_date", mDate).maybeSingle();
    const payload = {
      metric_date: mDate,
      steps: vals.steps !== undefined ? Math.round(vals.steps) : (existing?.steps ?? null),
      sleep_hours: vals.sleep_hours !== undefined ? vals.sleep_hours : (existing?.sleep_hours ?? null),
      resting_hr: vals.resting_hr !== undefined ? Number(vals.resting_hr.toFixed(1)) : (existing?.resting_hr ?? null),
      hrv_ms: vals.hrv_ms !== undefined ? Number(vals.hrv_ms.toFixed(1)) : (existing?.hrv_ms ?? null),
      weight_kg: vals.weight_kg !== undefined ? Number(vals.weight_kg.toFixed(2)) : (existing?.weight_kg ?? null),
      active_kcal: vals.active_kcal !== undefined ? Math.round(vals.active_kcal) : (existing?.active_kcal ?? null),
      source: "health_auto_export",
    };
    const { error } = await supabase.from("health_daily_metrics").upsert(payload, { onConflict: "metric_date" });
    if (!error) savedMetricDays += 1;
  }

  // 2. Entrenos de Running de Health Auto Export
  let savedRuns = 0;
  let lastSavedRun: Record<string, unknown> | null = null;
  for (const w of workouts) {
    const wName = String(w.name || "").toLowerCase();
    if (!wName.includes("run") && !wName.includes("corr")) continue;

    const distObj = (w.distance && typeof w.distance === "object") ? (w.distance as Record<string, unknown>) : null;
    let distKm = distObj ? Number(distObj.qty ?? 0) : Number(w.distance ?? 0);
    const units = String(distObj?.units || "km").toLowerCase();
    if (units === "m") distKm = distKm / 1000;
    else if (units === "mi") distKm = distKm * 1.60934;
    if (!Number.isFinite(distKm) || distKm <= 0.1) continue;

    const durSec = Math.round(Number(w.duration ?? 0));
    if (!Number.isFinite(durSec) || durSec <= 60) continue;

    const rawStart = String(w.start || "");
    const actIso = !Number.isNaN(Date.parse(rawStart)) ? new Date(rawStart).toISOString() : new Date().toISOString();

    let avgHr: number | null = null;
    const hrObj = (w.avgHeartRate && typeof w.avgHeartRate === "object") ? (w.avgHeartRate as Record<string, unknown>) : null;
    if (hrObj?.qty) avgHr = Number(hrObj.qty);
    else if (Array.isArray(w.heartRateData) && w.heartRateData.length > 0) {
      const hrs = (w.heartRateData as Array<Record<string, unknown>>)
        .map((h) => Number(h.Avg ?? h.qty ?? 0))
        .filter((n) => n > 40);
      if (hrs.length > 0) avgHr = hrs.reduce((a, b) => a + b, 0) / hrs.length;
    }

    const elevObj = (w.elevationUp && typeof w.elevationUp === "object") ? (w.elevationUp as Record<string, unknown>) : null;
    const elev = elevObj?.qty ? Number(elevObj.qty) : null;

    const readQty = (field: unknown): number | null => {
      if (field == null) return null;
      if (typeof field === "number") return Number.isFinite(field) && field > 0 ? field : null;
      if (typeof field === "object") {
        const o = field as Record<string, unknown>;
        const v = Number(o.qty ?? o.Avg ?? o.avg ?? 0);
        return Number.isFinite(v) && v > 0 ? v : null;
      }
      return parseSpanishNum(field);
    };

    let avgCadence = readQty(w.runningCadence ?? w.cadence ?? w.avgCadence ?? w.averageCadence ?? w.stepRate);
    if (!avgCadence) {
      const stepsQty = readQty(w.stepCount);
      if (stepsQty && stepsQty > 100 && durSec > 60) {
        avgCadence = Math.round(stepsQty / (durSec / 60));
      } else if (Array.isArray(w.stepCountData) && w.stepCountData.length > 0 && durSec > 60) {
        const totalSteps = (w.stepCountData as Array<Record<string, unknown>>)
          .reduce((acc, s) => acc + (Number(s.qty ?? s.sum ?? 0) || 0), 0);
        if (totalSteps > 100) avgCadence = Math.round(totalSteps / (durSec / 60));
      }
    }
    const avgWatts = readQty(w.runningPower ?? w.avgPower ?? w.watts);
    const avgStrideLengthM = readQty(w.runningStrideLength ?? w.strideLength);
    const groundContactTimeMs = readQty(w.runningGroundContactTime ?? w.groundContactTime);
    const verticalOscillationCm = readQty(w.runningVerticalOscillation ?? w.verticalOscillation);

    const res = await saveRunningWorkoutAndAdapt({
      supabase,
      geminiApiKey,
      name: String(w.name || "Carrera Apple Health"),
      activityDateIso: actIso,
      distanceKm: distKm,
      movingTimeSec: durSec,
      avgHr,
      elevationGain: elev,
      avgWatts,
      avgCadence: avgCadence ? normalizeStravaCadence(avgCadence) : null,
      avgStrideLengthM,
      groundContactTimeMs,
      verticalOscillationCm,
      source: "apple_fitness",
      externalId: w.id ? `hae_${String(w.id)}` : undefined,
      adaptPlan: false,
    });
    savedRuns += 1;
    lastSavedRun = res;
  }

  let coachSummary = "";
  let nextWorkout: Record<string, unknown> | null = null;
  if (savedRuns > 0) {
    const coach = await adaptTrainingPlanWithGemini(supabase, geminiApiKey, "");
    coachSummary = String(coach.coach_summary || "");
    nextWorkout = (coach.next_workout as Record<string, unknown>) || null;
  }

  return {
    ok: true,
    imported_runs: savedRuns,
    imported_metric_days: savedMetricDays,
    activity: lastSavedRun?.activity ?? null,
    coach_summary: coachSummary || `Health Auto Export: ${savedRuns} carreras y ${savedMetricDays} días de salud guardados.`,
    next_workout: nextWorkout,
    spoken_reply: `Sincronizado Health Auto Export: ${savedRuns} carreras y ${savedMetricDays} días de métricas.`,
  };
}

function normalizeStravaCadence(rawCadence: unknown): number | null {
  const n = Number(rawCadence);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 120 ? Math.round(n * 2) : Math.round(n);
}

function downsampleStreams(
  rawStreams: Record<string, { data?: unknown[] }>,
  targetPoints = 100,
): Record<string, unknown> | null {
  const distArr = Array.isArray(rawStreams?.distance?.data) ? rawStreams.distance.data : [];
  const timeArr = Array.isArray(rawStreams?.time?.data) ? rawStreams.time.data : [];
  const hrArr = Array.isArray(rawStreams?.heartrate?.data) ? rawStreams.heartrate.data : [];
  const cadArr = Array.isArray(rawStreams?.cadence?.data) ? rawStreams.cadence.data : [];
  const wattsArr = Array.isArray(rawStreams?.watts?.data) ? rawStreams.watts.data : [];
  const altArr = Array.isArray(rawStreams?.altitude?.data) ? rawStreams.altitude.data : [];
  const velArr = Array.isArray(rawStreams?.velocity_smooth?.data) ? rawStreams.velocity_smooth.data : [];

  const totalLen = Math.max(distArr.length, timeArr.length, hrArr.length, wattsArr.length);
  if (totalLen < 4) return null;

  const step = Math.max(1, Math.floor(totalLen / targetPoints));
  const outDist: number[] = [];
  const outPace: Array<number | null> = [];
  const outHr: Array<number | null> = [];
  const outWatts: Array<number | null> = [];
  const outCadence: Array<number | null> = [];
  const outAlt: Array<number | null> = [];

  for (let i = 0; i < totalLen; i += step) {
    const dM = Number(distArr[i] ?? 0);
    outDist.push(Number((dM / 1000).toFixed(2)));

    const vel = Number(velArr[i] ?? 0);
    const pace = vel > 0.8 ? Number((1000 / vel).toFixed(1)) : null;
    outPace.push(pace && pace < 720 ? pace : null);

    const hr = Number(hrArr[i] ?? 0);
    outHr.push(hr > 40 ? Math.round(hr) : null);

    const w = Number(wattsArr[i] ?? 0);
    outWatts.push(w > 0 ? Math.round(w) : null);

    const cad = cadArr[i] !== undefined ? normalizeStravaCadence(cadArr[i]) : null;
    outCadence.push(cad);

    const alt = altArr[i] !== undefined && Number.isFinite(Number(altArr[i])) ? Number(Number(altArr[i]).toFixed(1)) : null;
    outAlt.push(alt);
  }

  return {
    distance_km: outDist,
    pace_sec_km: outPace,
    hr: outHr,
    watts: outWatts,
    cadence: outCadence,
    altitude: outAlt,
  };
}

async function getIntegrationConfig(
  supabase: SupabaseClient,
  provider: "strava" | "running_coach_state",
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  if (provider === "strava") {
    const cid = Deno.env.get("STRAVA_CLIENT_ID")?.trim();
    const csec = Deno.env.get("STRAVA_CLIENT_SECRET")?.trim();
    const rtok = Deno.env.get("STRAVA_REFRESH_TOKEN")?.trim();
    if (cid && !cid.startsWith("tu_")) out.client_id = cid;
    if (csec && !csec.startsWith("tu_")) out.client_secret = csec;
    if (rtok && !rtok.startsWith("tu_")) out.refresh_token = rtok;
  }
  try {
    const { data } = await supabase
      .from("app_integrations")
      .select("config")
      .eq("provider", provider)
      .maybeSingle();
    const cfg = (data?.config && typeof data.config === "object") ? (data.config as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(cfg)) {
      if (typeof v === "string") {
        if (v.trim() && !v.trim().startsWith("tu_")) out[k] = v.trim();
      } else if (v !== null && v !== undefined) {
        out[k] = v;
      }
    }
  } catch {
    // Ignore if app_integrations table doesn't exist yet
  }
  return out;
}

async function saveIntegrationConfig(
  supabase: SupabaseClient,
  provider: "strava",
  config: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase
    .from("app_integrations")
    .upsert({ provider, config }, { onConflict: "provider" });
  if (error) throw error;
}

function extractStravaAuthCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";
  if (trimmed.includes("code=")) {
    try {
      const normalized = trimmed.startsWith("http") ? trimmed : `https://localhost/exchange_token?${trimmed.replace(/^\?/, "")}`;
      const url = new URL(normalized);
      const codeParam = url.searchParams.get("code")?.trim();
      if (codeParam) return codeParam;
    } catch {
      const m = /[?&]code=([^&\s]+)/i.exec(trimmed);
      if (m?.[1]) return decodeURIComponent(m[1]).trim();
    }
  }
  return trimmed;
}

function formatStravaZonesPayload(
  rawZones: unknown,
  detail: Record<string, unknown>,
): Record<string, unknown> | null {
  const zonesArr = Array.isArray(rawZones) ? (rawZones as Array<Record<string, unknown>>) : [];
  const hrZoneObj = zonesArr.find((z) => z.type === "heartrate");
  const paceZoneObj = zonesArr.find((z) => z.type === "pace");

  const mapBuckets = (zObj: Record<string, unknown> | undefined) => {
    const buckets = Array.isArray(zObj?.distribution_buckets)
      ? (zObj?.distribution_buckets as Array<Record<string, unknown>>)
      : [];
    return buckets.map((b, idx) => ({
      zone: idx + 1,
      min: b.min ?? null,
      max: b.max ?? null,
      time_sec: Math.round(Number(b.time || 0)),
    }));
  };

  const hrBuckets = mapBuckets(hrZoneObj);
  const paceBuckets = mapBuckets(paceZoneObj);

  const rawEfforts = Array.isArray(detail.best_efforts)
    ? (detail.best_efforts as Array<Record<string, unknown>>)
    : [];
  const bestEfforts = rawEfforts
    .filter((e) => e.name && Number(e.moving_time || e.elapsed_time || 0) > 0)
    .slice(0, 8)
    .map((e) => ({
      name: String(e.name),
      distance_m: Number(e.distance || 0),
      time_sec: Math.round(Number(e.moving_time || e.elapsed_time || 0)),
      pr_rank: e.pr_rank ?? null,
    }));

  const gearObj = (detail.gear && typeof detail.gear === "object") ? (detail.gear as Record<string, unknown>) : null;
  const gearName = gearObj?.name ? String(gearObj.name) : null;

  if (hrBuckets.length === 0 && paceBuckets.length === 0 && bestEfforts.length === 0 && !gearName) {
    return null;
  }
  return {
    ...(hrBuckets.length > 0 ? { heartrate: hrBuckets } : {}),
    ...(paceBuckets.length > 0 ? { pace: paceBuckets } : {}),
    ...(bestEfforts.length > 0 ? { best_efforts: bestEfforts } : {}),
    ...(gearName ? { gear_name: gearName } : {}),
  };
}

async function syncStravaRuns(
  supabase: SupabaseClient,
  geminiApiKey: string,
  resyncRecent = false,
): Promise<Record<string, unknown>> {
  const cfg = await getIntegrationConfig(supabase, "strava");
  const clientId = String(cfg.client_id || "");
  const clientSecret = String(cfg.client_secret || "");
  const refreshToken = String(cfg.refresh_token || "");
  if (!clientId || !clientSecret || !refreshToken) {
    return {
      ok: false,
      needs_strava_config: true,
      error: "Conecta tu cuenta de Strava para importar carreras de Apple Watch/Salud automáticamente.",
    };
  }

  const tokenRes = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    message?: string;
  };
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.message || `Error OAuth Strava HTTP ${tokenRes.status}`);
  }

  const nextCfg: Record<string, unknown> = {
    ...cfg,
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: tokenData.refresh_token || refreshToken,
    last_sync_at: new Date().toISOString(),
  };

  if (!nextCfg.athlete_name || nextCfg.summit === undefined) {
    try {
      const athRes = await fetch("https://www.strava.com/api/v3/athlete", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (athRes.ok) {
        const ath = (await athRes.json()) as Record<string, unknown>;
        nextCfg.athlete_id = ath.id ?? nextCfg.athlete_id ?? null;
        const fullName = [ath.firstname, ath.lastname].filter(Boolean).join(" ").trim();
        if (fullName) nextCfg.athlete_name = fullName;
        nextCfg.summit = Boolean(ath.summit);
      }
    } catch {
      // Optional athlete profile enrichment
    }
  }

  try {
    await saveIntegrationConfig(supabase, "strava", nextCfg);
  } catch {
    // Do not fail sync if app_integrations update fails
  }

  const afterEpoch = Math.floor((Date.now() - 90 * 24 * 3600 * 1000) / 1000);
  const actRes = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${afterEpoch}&per_page=50`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!actRes.ok) throw new Error(`Error API Strava HTTP ${actRes.status}`);
  const activities = (await actRes.json()) as Array<Record<string, unknown>>;

  const { data: existingRows } = await supabase
    .from("running_activities")
    .select("strava_id, streams_json, hr_zones_json, avg_watts")
    .not("strava_id", "is", null);
  const existingMap = new Map<number, { hasStreams: boolean; hasZones: boolean }>();
  for (const r of existingRows ?? []) {
    if (r.strava_id) {
      existingMap.set(Number(r.strava_id), {
        hasStreams: Boolean(r.streams_json),
        hasZones: Boolean(r.hr_zones_json),
      });
    }
  }

  const runTypes = new Set(["Run", "TrailRun", "VirtualRun"]);
  let importedCount = 0;
  let enrichedCount = 0;

  for (const act of activities) {
    const sType = String(act.sport_type || act.type || "");
    if (!runTypes.has(sType)) continue;
    const stravaId = Number(act.id);
    if (!stravaId) continue;

    const existing = existingMap.get(stravaId);
    const alreadyRich = existing && existing.hasStreams && existing.hasZones;
    if (existing && (!resyncRecent || alreadyRich || enrichedCount >= 10)) {
      continue;
    }

    let detail: Record<string, unknown> = act;
    let streamsJson: Record<string, unknown> | null = null;
    let rawZones: unknown = null;
    try {
      const [detRes, stRes, znRes] = await Promise.all([
        fetch(`https://www.strava.com/api/v3/activities/${stravaId}`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        }),
        fetch(
          `https://www.strava.com/api/v3/activities/${stravaId}/streams?keys=time,distance,heartrate,cadence,watts,altitude,velocity_smooth,grade_smooth&key_by_type=true`,
          { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
        ),
        fetch(`https://www.strava.com/api/v3/activities/${stravaId}/zones`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        }),
      ]);
      if (detRes.ok) {
        detail = (await detRes.json()) as Record<string, unknown>;
      }
      if (stRes.ok) {
        const rawSt = (await stRes.json()) as Record<string, { data?: unknown[] }>;
        streamsJson = downsampleStreams(rawSt, 100);
      }
      if (znRes.ok) {
        rawZones = await znRes.json();
      }
    } catch {
      // Fall back to summary activity fields
    }

    const hrZonesJson = formatStravaZonesPayload(rawZones, detail);
    const distKm = Number((Number(detail.distance || act.distance || 0) / 1000).toFixed(3));
    const movingSec = Math.round(Number(detail.moving_time || act.moving_time || 0));
    if (distKm <= 0 || movingSec <= 0) continue;

    const rawSplits = Array.isArray(detail.splits_metric) ? (detail.splits_metric as Array<Record<string, unknown>>) : [];
    const splitsJson = rawSplits.length > 0
      ? rawSplits.map((sp) => {
          const dKm = Number(sp.distance || 0) / 1000;
          const tSec = Number(sp.moving_time || sp.elapsed_time || 0);
          const gapSpeed = Number(sp.average_grade_adjusted_speed || 0);
          return {
            split: Number(sp.split || 0),
            distance_km: Number(dKm.toFixed(2)),
            moving_time_sec: Math.round(tSec),
            pace_sec_km: dKm > 0.1 ? Number((tSec / dKm).toFixed(1)) : null,
            gap_pace_sec_km: gapSpeed > 0.8 ? Number((1000 / gapSpeed).toFixed(1)) : null,
            avg_hr: sp.average_heartrate ? Math.round(Number(sp.average_heartrate)) : null,
            elev_diff: sp.elevation_difference != null ? Number(Number(sp.elevation_difference).toFixed(1)) : null,
            pace_zone: sp.pace_zone ?? null,
          };
        })
      : null;

    const actDate = String(detail.start_date || act.start_date || new Date().toISOString());
    let resolvedCadence = normalizeStravaCadence(detail.average_cadence);
    if (!resolvedCadence && Array.isArray(streamsJson?.cadence)) {
      const validCads = (streamsJson.cadence as Array<number | null>).filter((c): c is number => c !== null && c > 100);
      if (validCads.length > 0) {
        resolvedCadence = Math.round(validCads.reduce((a, b) => a + b, 0) / validCads.length);
      }
    }

    await saveRunningWorkoutAndAdapt({
      supabase,
      geminiApiKey,
      name: String(detail.name || act.name || "Carrera Strava"),
      activityDateIso: actDate,
      distanceKm: distKm,
      movingTimeSec: movingSec,
      avgHr: detail.average_heartrate ? Number(detail.average_heartrate) : null,
      maxHr: detail.max_heartrate ? Number(detail.max_heartrate) : null,
      elevationGain: detail.total_elevation_gain ? Number(detail.total_elevation_gain) : null,
      avgWatts: detail.average_watts ? Number(detail.average_watts) : null,
      weightedAvgWatts: detail.weighted_average_watts ? Number(detail.weighted_average_watts) : null,
      maxWatts: detail.max_watts ? Number(detail.max_watts) : null,
      avgCadence: resolvedCadence,
      elevHigh: detail.elev_high != null ? Number(detail.elev_high) : null,
      elevLow: detail.elev_low != null ? Number(detail.elev_low) : null,
      calories: detail.calories ? Number(detail.calories) : null,
      sufferScore: detail.suffer_score != null ? Number(detail.suffer_score) : null,
      splitsJson,
      hrZonesJson,
      streamsJson,
      deviceName: detail.device_name ? String(detail.device_name) : null,
      source: "strava",
      externalId: `strava_${stravaId}`,
      stravaId,
      adaptPlan: false,
    });
    if (existing) enrichedCount += 1;
    else importedCount += 1;
  }

  const proTag = nextCfg.summit ? "Strava Pro" : "Strava";
  let coachSummary = importedCount > 0
    ? `${importedCount} carreras nuevas de ${proTag}.`
    : enrichedCount > 0
    ? `${enrichedCount} carreras enriquecidas.`
    : `${proTag} al día.`;
  let nextWorkout: Record<string, unknown> | null = null;
  let coachStateOut: Record<string, unknown> | null = null;
  if (importedCount > 0) {
    const coach = await adaptTrainingPlanWithGemini(supabase, geminiApiKey, "");
    coachSummary = String(coach.coach_summary || coachSummary);
    nextWorkout = (coach.next_workout as Record<string, unknown>) || null;
    coachStateOut = coach;
  }

  return {
    ok: true,
    imported_count: importedCount,
    enriched_count: enrichedCount,
    coach_summary: coachSummary,
    next_workout: nextWorkout,
    coach_state: coachStateOut,
    strava_meta: {
      athlete_name: nextCfg.athlete_name ?? null,
      summit: Boolean(nextCfg.summit),
      last_sync_at: nextCfg.last_sync_at ?? null,
    },
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST" && req.method !== "GET") {
    return jsonResponse({ ok: false, error: "Método no permitido. Usa POST o GET." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  const appleSecret = Deno.env.get("APPLE_HEALTH_SECRET")?.trim();

  if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
    return jsonResponse({ ok: false, error: "Faltan variables de entorno en Supabase." }, 500);
  }

  const reqUrl = new URL(req.url);
  const urlSecret = reqUrl.searchParams.get("secret")?.trim() || "";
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
    return jsonResponse({ ok: false, error: "Se requiere Bearer JWT o secreto válido." }, 401);
  }

  let body: Record<string, unknown> = {};
  if (req.method === "GET") {
    const distParam = reqUrl.searchParams.get("dist") || reqUrl.searchParams.get("distance_km");
    const minParam = reqUrl.searchParams.get("min") || reqUrl.searchParams.get("duration_min");
    const nameParam = reqUrl.searchParams.get("name");
    if (!distParam && !minParam) {
      return jsonResponse({ ok: true, pong: true, spoken_reply: "Conexión con Apple Salud lista." });
    }
    body = {
      distance_km: distParam,
      duration_min: minParam,
      name: nameParam || "Carrera Apple Watch",
      avg_hr: reqUrl.searchParams.get("hr") || reqUrl.searchParams.get("avg_hr"),
    };
  } else {
    const rawBodyText = await req.text();
    const trimmed = rawBodyText.trim();
    if (!trimmed) {
      return jsonResponse({ ok: false, error: "Cuerpo vacío." }, 400);
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      } else {
        body = { raw_text: trimmed };
      }
    } catch {
      body = { raw_text: trimmed };
    }
  }

  if (body.mode === "ping") {
    return jsonResponse({
      ok: true,
      pong: true,
      spoken_reply: "Conexión con tu Gemelo Digital lista.",
    });
  }

  if (body.mode === "list_runs") {
    try {
      const { todayStr, daysToRace } = getMadridTodayAndDaysToRace();
      const [allPlanRes, planRes, actRes, healthRes, stravaCfg, coachState] = await Promise.all([
        supabase.from("training_plan").select("id, status"),
        supabase
          .from("training_plan")
          .select("*")
          .or(`planned_date.gte.${todayStr},status.in.(planned,adapted)`)
          .order("planned_date", { ascending: true })
          .limit(20),
        supabase
          .from("running_activities")
          .select("*")
          .order("activity_date", { ascending: false })
          .limit(25),
        supabase
          .from("health_daily_metrics")
          .select("*")
          .order("metric_date", { ascending: false })
          .limit(1),
        getIntegrationConfig(supabase, "strava"),
        getIntegrationConfig(supabase, "running_coach_state"),
      ]);
      const allPlans = allPlanRes.data ?? [];
      return jsonResponse({
        ok: true,
        today: todayStr,
        days_to_race: daysToRace,
        plans: planRes.data ?? [],
        all_plan_counts: {
          total: allPlans.length,
          completed: allPlans.filter((p) => p.status === "completed").length,
        },
        activities: actRes.data ?? [],
        health: healthRes.error ? null : (healthRes.data?.[0] ?? null),
        coach_state: Object.keys(coachState).length > 0 ? coachState : null,
        integrations: {
          strava_connected: Boolean(stravaCfg.client_id && stravaCfg.client_secret && stravaCfg.refresh_token),
          strava_meta: {
            athlete_name: stravaCfg.athlete_name ?? null,
            summit: Boolean(stravaCfg.summit),
            last_sync_at: stravaCfg.last_sync_at ?? null,
          },
        },
      });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (body.mode === "save_integration") {
    try {
      const provider = body.provider === "strava" ? "strava" : null;
      if (!provider) return jsonResponse({ ok: false, error: "Proveedor inválido." }, 400);
      const rawCfg = (body.config && typeof body.config === "object") ? (body.config as Record<string, unknown>) : {};
      const cleanCfg: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawCfg)) {
        if (typeof v === "string" && v.trim()) cleanCfg[k] = v.trim();
      }
      if (!cleanCfg.client_id || !cleanCfg.client_secret || !cleanCfg.refresh_token) {
        return jsonResponse({ ok: false, error: "Faltan client_id, client_secret o refresh_token de Strava." }, 400);
      }
      await saveIntegrationConfig(supabase, provider, cleanCfg);
      const syncOut = await syncStravaRuns(supabase, geminiApiKey, true);
      return jsonResponse({ ok: true, saved: provider, ...syncOut });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (body.mode === "disconnect_integration") {
    try {
      const provider = body.provider === "strava" ? "strava" : null;
      if (!provider) return jsonResponse({ ok: false, error: "Proveedor inválido." }, 400);
      await supabase.from("app_integrations").delete().eq("provider", provider);
      return jsonResponse({ ok: true, disconnected: provider });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (body.mode === "strava_exchange_code") {
    try {
      const clientId = typeof body.client_id === "string" ? body.client_id.trim() : "";
      const clientSecret = typeof body.client_secret === "string" ? body.client_secret.trim() : "";
      const rawCode = typeof body.code === "string" ? body.code : "";
      const code = extractStravaAuthCode(rawCode);
      if (!clientId || !clientSecret || !code) {
        return jsonResponse({ ok: false, error: "Faltan client_id, client_secret o code de Strava." }, 400);
      }
      const tokenRes = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: "authorization_code",
        }),
      });
      const tokenData = (await tokenRes.json()) as {
        refresh_token?: string;
        message?: string;
        athlete?: { id?: number; firstname?: string; lastname?: string; summit?: boolean };
      };
      if (!tokenRes.ok || !tokenData.refresh_token) {
        return jsonResponse({ ok: false, error: tokenData.message || `Strava OAuth error HTTP ${tokenRes.status}` }, 400);
      }
      const athleteName = [tokenData.athlete?.firstname, tokenData.athlete?.lastname].filter(Boolean).join(" ").trim();
      await saveIntegrationConfig(supabase, "strava", {
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: tokenData.refresh_token,
        scope: "read,activity:read_all,profile:read_all",
        athlete_id: tokenData.athlete?.id ?? null,
        athlete_name: athleteName || null,
        summit: Boolean(tokenData.athlete?.summit),
      });
      const syncOut = await syncStravaRuns(supabase, geminiApiKey, true);
      return jsonResponse({ ok: true, saved: "strava", ...syncOut });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (body.mode === "sync_strava") {
    try {
      const stravaOut = await syncStravaRuns(supabase, geminiApiKey, Boolean(body.resync_recent));
      return jsonResponse(stravaOut, stravaOut.ok ? 200 : 400);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  if (body.mode === "import_screenshot") {
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
    const imageMimeType = typeof body.imageMimeType === "string" ? body.imageMimeType.trim() : "image/jpeg";
    if (!imageBase64) {
      return jsonResponse({ ok: false, error: "Falta imageBase64 de la captura." }, 400);
    }
    try {
      const { todayStr } = getMadridTodayAndDaysToRace();
      const schema = {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          activity_date: { type: "STRING", description: "Fecha/hora ISO o YYYY-MM-DD si aparece en la captura." },
          distance_km: { type: "NUMBER" },
          moving_time_sec: { type: "NUMBER" },
          avg_hr: { type: "NUMBER" },
          max_hr: { type: "NUMBER" },
          avg_cadence: { type: "NUMBER", description: "Cadencia media en pasos por minuto (ppm/spm). En Apple Fitness suele aparecer como 'Cadencia' o 'Cadencia media' (ej. 172 ppm). No confundir con frecuencia cardíaca." },
          avg_watts: { type: "NUMBER", description: "Potencia media en W si aparece." },
          avg_stride_length_m: { type: "NUMBER", description: "Longitud de zancada media en metros (ej. 1.12) si aparece." },
          ground_contact_time_ms: { type: "NUMBER", description: "Tiempo de contacto con el suelo en ms si aparece." },
          vertical_oscillation_cm: { type: "NUMBER", description: "Oscilación vertical en cm si aparece." },
          elevation_gain: { type: "NUMBER" },
        },
        required: ["distance_km", "moving_time_sec"],
      };
      const extracted = await callGeminiSimpleStructured<{
        name?: string;
        activity_date?: string;
        distance_km: number;
        moving_time_sec: number;
        avg_hr?: number;
        max_hr?: number;
        avg_cadence?: number;
        avg_watts?: number;
        avg_stride_length_m?: number;
        ground_contact_time_ms?: number;
        vertical_oscillation_cm?: number;
        elevation_gain?: number;
      }>({
        geminiApiKey,
        systemPrompt: `Hoy es ${todayStr}. Extrae con máxima precisión los datos de carrera de esta captura de Apple Fitness, Salud, Strava o Garmin. Convierte duración mm:ss o hh:mm:ss a moving_time_sec. En Apple Fitness la cadencia aparece como 'Cadencia' o 'Cadencia media' en 'ppm' (pasos por minuto, típicamente 150-200 ppm); NO la confundas con la frecuencia cardíaca.`,
        parts: [
          { inline_data: { mime_type: imageMimeType, data: imageBase64 } },
          { text: "Extrae distancia en km, tiempo en movimiento en segundos, nombre, fecha, FC media/máx, cadencia media (ppm/spm), potencia (W), zancada (m), contacto suelo (ms), oscilación vertical (cm) y desnivel." },
        ],
        schema,
        models: GEMINI_PRO_MODELS,
      });

      if (!extracted.distance_km || extracted.distance_km <= 0 || !extracted.moving_time_sec || extracted.moving_time_sec <= 0) {
        return jsonResponse({ ok: false, error: "No pude leer distancia y tiempo en esa captura." }, 400);
      }

      const actIso = extracted.activity_date && !Number.isNaN(Date.parse(extracted.activity_date))
        ? new Date(extracted.activity_date).toISOString()
        : new Date().toISOString();

      const out = await saveRunningWorkoutAndAdapt({
        supabase,
        geminiApiKey,
        name: extracted.name || "Carrera Apple Fitness",
        activityDateIso: actIso,
        distanceKm: Number(extracted.distance_km),
        movingTimeSec: Math.round(Number(extracted.moving_time_sec)),
        avgHr: extracted.avg_hr ?? null,
        maxHr: extracted.max_hr ?? null,
        avgCadence: extracted.avg_cadence ?? null,
        avgWatts: extracted.avg_watts ?? null,
        avgStrideLengthM: extracted.avg_stride_length_m ?? null,
        groundContactTimeMs: extracted.ground_contact_time_ms ?? null,
        verticalOscillationCm: extracted.vertical_oscillation_cm ?? null,
        elevationGain: extracted.elevation_gain ?? null,
        rpeNotes: typeof body.rpe_notes === "string" ? body.rpe_notes.trim() || null : null,
        source: "apple_fitness",
        adaptPlan: body.adapt_plan !== false,
      });
      return jsonResponse(out);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  // Auto-detección de payload nativo de Health Auto Export
  if (body.data && typeof body.data === "object") {
    const dataObj = body.data as Record<string, unknown>;
    if (Array.isArray(dataObj.workouts) || Array.isArray(dataObj.metrics)) {
      try {
        const haeOut = await handleHealthAutoExportPayload(supabase, geminiApiKey, dataObj);
        return jsonResponse(haeOut);
      } catch (err) {
        return jsonResponse({ ok: false, error: formatError(err) }, 500);
      }
    }
  }

  // Entrada libre / Atajo iOS de 2 pasos sin JSON (Cuerpo = Archivo Entrenos / Texto)
  if (typeof body.raw_text === "string" && body.raw_text.trim()) {
    try {
      const parsed = await parseFreeTextWorkout(body.raw_text, geminiApiKey);
      if (!parsed.distance_km || parsed.distance_km <= 0 || !parsed.moving_time_sec || parsed.moving_time_sec <= 0) {
        return jsonResponse({ ok: false, error: "No se detectó distancia y duración válidas en el texto enviado." }, 400);
      }
      const out = await saveRunningWorkoutAndAdapt({
        supabase,
        geminiApiKey,
        name: parsed.name,
        activityDateIso: parsed.activity_date,
        distanceKm: parsed.distance_km,
        movingTimeSec: parsed.moving_time_sec,
        avgHr: parsed.avg_hr,
        avgCadence: parsed.avg_cadence,
        elevationGain: parsed.elevation_gain,
        source: "apple_fitness",
        adaptPlan: true,
      });
      return jsonResponse(out);
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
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

  if (body.mode !== "save_run" && (body.mode === "daily_metrics" || (hasDailyMetricKeys && !hasWorkoutPayload))) {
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
    const source = typeof body.source === "string" && body.source.trim()
      ? body.source.trim()
      : "apple_fitness";
    const externalId = typeof body.external_id === "string" && body.external_id.trim()
      ? body.external_id.trim()
      : `${source}_${rawDate.slice(0, 16)}_${Math.round(distanceKm * 100)}`;

    const out = await saveRunningWorkoutAndAdapt({
      supabase,
      geminiApiKey,
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Entreno Running",
      activityDateIso: rawDate,
      distanceKm,
      movingTimeSec: parsedPace && parsedPace > 0 ? Math.round(parsedPace * distanceKm) : movingTimeSec,
      avgHr: parseSpanishNum(body.avg_hr),
      maxHr: parseSpanishNum(body.max_hr),
      elevationGain: parseSpanishNum(body.elevation_gain),
      avgWatts: parseSpanishNum(body.avg_watts),
      weightedAvgWatts: parseSpanishNum(body.weighted_avg_watts),
      maxWatts: parseSpanishNum(body.max_watts),
      avgCadence: parseSpanishNum(body.avg_cadence),
      elevHigh: parseSpanishNum(body.elev_high),
      elevLow: parseSpanishNum(body.elev_low),
      calories: parseSpanishNum(body.calories),
      splitsJson: Array.isArray(body.splits_json) ? body.splits_json : undefined,
      streamsJson: body.streams_json && typeof body.streams_json === "object" ? body.streams_json : undefined,
      deviceName: typeof body.device_name === "string" ? body.device_name.trim() : null,
      rpeNotes: typeof body.rpe_notes === "string" && body.rpe_notes.trim() ? body.rpe_notes.trim() : null,
      source,
      externalId,
      adaptPlan: body.adapt_plan !== false,
    });
    return jsonResponse(out);
  } catch (err) {
    return jsonResponse({ ok: false, error: formatError(err) }, 500);
  }
});
