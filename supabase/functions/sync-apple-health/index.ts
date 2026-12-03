import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-apple-health-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

const COACH_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    coach_summary: {
      type: "STRING",
      description: "Resumen breve y motivador en español (máximo 220 caracteres) del estado y ajuste del plan.",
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
  required: ["coach_summary", "adjustments"],
};

async function adaptTrainingPlanWithGemini(
  supabase: SupabaseClient,
  geminiApiKey: string,
): Promise<{ coach_summary: string; adapted_count: number }> {
  const fourWeeksAgo = new Date(Date.now() - 28 * 24 * 3600 * 1000).toISOString();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [actRes, planRes] = await Promise.all([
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
      .limit(7),
  ]);

  if (actRes.error) throw actRes.error;
  if (planRes.error) throw planRes.error;

  const recentActivities = actRes.data ?? [];
  const upcomingPlan = planRes.data ?? [];

  if (upcomingPlan.length === 0) {
    return {
      coach_summary: "No hay sesiones futuras activas en el plan para adaptar.",
      adapted_count: 0,
    };
  }

  const systemPrompt = [
    "Eres un entrenador experto de running conectado a los datos de Apple Fitness / Watch del usuario.",
    "Analiza las carreras de las últimas 4 semanas (distancia, ritmo, pulsaciones media/máxima, desnivel y sensaciones RPE)",
    "junto con los próximos entrenamientos del plan.",
    "Si ves fatiga alta, pulsaciones elevadas o carga acumulada, adapta volumen o ritmo en los próximos días y explícalo claro en español.",
    "Si la asimilación es buena, mantén o ajusta ligeramente la progresión.",
    "Usa únicamente los UUID exactos de 'plan_id' proporcionados.",
  ].join(" ");

  const userContext = {
    today: todayStr,
    recent_4_weeks_activities: recentActivities,
    upcoming_training_plan: upcomingPlan,
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(userContext) }] }],
        generationConfig: {
          temperature: 0.2,
          thinkingConfig: { thinkingLevel: "minimal" },
          responseMimeType: "application/json",
          responseSchema: COACH_RESPONSE_SCHEMA,
        },
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`Gemini HTTP ${res.status}: ${errTxt.slice(0, 260)}`);
    }

    const payload = await res.json();
    const rawJson = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) throw new Error("Gemini no devolvió contenido.");

    const advice = JSON.parse(rawJson) as {
      coach_summary?: string;
      adjustments?: Array<{
        plan_id: string;
        should_adapt: boolean;
        new_session_type?: string;
        new_description?: string;
        new_target_distance_km?: number;
        new_target_pace?: string;
        ai_adaptation_reason?: string;
      }>;
    };

    const validIds = new Set(upcomingPlan.map((p) => p.id));
    let adaptedCount = 0;

    for (const adj of advice.adjustments ?? []) {
      if (!validIds.has(adj.plan_id) || !adj.should_adapt) continue;
      const updateFields: Record<string, unknown> = {
        status: "adapted",
        ai_adaptation_reason: adj.ai_adaptation_reason || "Ajustado automáticamente según tu carga reciente.",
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

    return {
      coach_summary: advice.coach_summary || `Plan revisado: ${adaptedCount} sesiones adaptadas.`,
      adapted_count: adaptedCount,
    };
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
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  const appleSecret = Deno.env.get("APPLE_HEALTH_SECRET")?.trim();

  if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
    return jsonResponse({ ok: false, error: "Faltan variables de entorno en Supabase." }, 500);
  }

  const incomingSecret = req.headers.get("x-apple-health-secret")?.trim();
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

  if (body.mode === "adapt_only") {
    try {
      const coach = await adaptTrainingPlanWithGemini(supabase, geminiApiKey);
      return jsonResponse({ ok: true, ...coach });
    } catch (err) {
      return jsonResponse({ ok: false, error: formatError(err) }, 500);
    }
  }

  try {
    const rawDate = typeof body.activity_date === "string" && !Number.isNaN(Date.parse(body.activity_date))
      ? new Date(body.activity_date).toISOString()
      : new Date().toISOString();

    let distanceKm = Number(body.distance_km);
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      const distanceMeters = Number(body.distance_m);
      if (Number.isFinite(distanceMeters) && distanceMeters > 0) {
        distanceKm = Number((distanceMeters / 1000).toFixed(3));
      }
    }
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return jsonResponse({ ok: false, error: "Falta distance_km (o distance_m) mayor que 0." }, 400);
    }

    let movingTimeSec = Number(body.moving_time_sec);
    if (!Number.isFinite(movingTimeSec) || movingTimeSec <= 0) {
      const durationMin = Number(body.duration_min);
      if (Number.isFinite(durationMin) && durationMin > 0) {
        movingTimeSec = Math.round(durationMin * 60);
      }
    }
    if (!Number.isFinite(movingTimeSec) || movingTimeSec <= 0) {
      return jsonResponse({ ok: false, error: "Falta moving_time_sec (o duration_min) mayor que 0." }, 400);
    }

    const avgPaceSecKm = Number.isFinite(Number(body.avg_pace_sec_km)) && Number(body.avg_pace_sec_km) > 0
      ? Number(body.avg_pace_sec_km)
      : Number((movingTimeSec / distanceKm).toFixed(2));

    const source = typeof body.source === "string" && body.source.trim()
      ? body.source.trim()
      : "apple_fitness";
    const externalId = typeof body.external_id === "string" && body.external_id.trim()
      ? body.external_id.trim()
      : `${source}_${rawDate.slice(0, 16)}_${Math.round(distanceKm * 100)}`;

    const record = {
      external_id: externalId,
      source,
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Entreno Apple Fitness",
      activity_date: rawDate,
      distance_km: Number(distanceKm.toFixed(3)),
      moving_time_sec: Math.round(movingTimeSec),
      avg_pace_sec_km: avgPaceSecKm,
      avg_hr: body.avg_hr !== undefined && body.avg_hr !== null && body.avg_hr !== "" ? Number(body.avg_hr) : null,
      max_hr: body.max_hr !== undefined && body.max_hr !== null && body.max_hr !== "" ? Number(body.max_hr) : null,
      elevation_gain: body.elevation_gain !== undefined && body.elevation_gain !== null && body.elevation_gain !== ""
        ? Number(body.elevation_gain)
        : null,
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
    if (body.adapt_plan !== false) {
      const coach = await adaptTrainingPlanWithGemini(supabase, geminiApiKey);
      coachSummary = coach.coach_summary;
      adaptedCount = coach.adapted_count;
    }

    return jsonResponse({
      ok: true,
      activity: savedActivity,
      coach_summary: coachSummary,
      adapted_count: adaptedCount,
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: formatError(err) }, 500);
  }
});
