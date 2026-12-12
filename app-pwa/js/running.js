// ============================================================================
// RUNNING: DISEÑO LIMPIO + COACH IA ELITE + STRAVA + APPLE FITNESS CADENCIA
// ============================================================================

import { CONFIG, STORAGE_KEYS, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import {
  compressImageFileToJpegBase64,
  escapeHtml,
  formatDateOnly,
  formatDateTime,
  formatDuration,
  formatPace,
  getLocalYmd
} from "./utils.js";
import { closeDrawer, closeModal, openModal, showToast } from "./ui.js";

const DEFAULT_RUNNING_TIPS = [
  {
    icon: "👟",
    title: "Cadencia 175–180 ppm",
    text: "Pasos cortos y rápidos reducen impacto y mejoran tu economía a 4:30/km."
  },
  {
    icon: "🎯",
    title: "Salida controlada",
    text: "En la San Silvestre no te cebes los primeros 2 km; guarda piernas para el último 3K."
  },
  {
    icon: "💪",
    title: "Fuerza + Pádel",
    text: "Si juegas pádel en semana de carga, recorta 2–3 km la tirada larga del domingo."
  }
];

function persistCoachState(coachState) {
  state.coachState = coachState || null;
  if (coachState?.next_workout) {
    state.currentNextWorkout = coachState.next_workout;
  }
  try {
    if (coachState) {
      window.localStorage.setItem(STORAGE_KEYS.COACH_STATE, JSON.stringify(coachState));
      if (coachState.next_workout) {
        window.localStorage.setItem(STORAGE_KEYS.NEXT_WORKOUT, JSON.stringify(coachState.next_workout));
      }
    }
  } catch {
    // Ignore storage quota errors
  }
}

function renderNextWorkoutGuideCard(coachState, fallbackPlan = null) {
  const el = document.getElementById("next-workout-guide");
  if (!el) return;

  const nw = coachState?.next_workout || state.currentNextWorkout || null;
  if (!nw && !fallbackPlan) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }

  const level = coachState?.readiness_level || "optimo";
  const readinessCls = level === "fatiga" ? "is-fatiga" : level === "precaucion" ? "is-precaucion" : "is-optimo";
  const readinessLabel = coachState?.readiness_label || (nw ? "Plan adaptado" : "Plan base");

  if (nw) {
    const diagnosis = coachState?.coach_diagnosis || nw.adaptation_reason || nw.race_readiness_note || "";
    const metaPills = [
      nw.target_distance_km ? `<strong>${escapeHtml(String(nw.target_distance_km))} km</strong>` : null,
      nw.target_pace ? `Ritmo <strong>${escapeHtml(nw.target_pace)}</strong>` : null,
      nw.target_hr_zone ? `FC <strong>${escapeHtml(nw.target_hr_zone)}</strong>` : null,
      nw.target_cadence ? `Cadencia <strong>${escapeHtml(nw.target_cadence)}</strong>` : null
    ].filter(Boolean);

    el.classList.remove("hidden");
    el.innerHTML = `
      <div class="run-next-head">
        <div style="min-width:0; flex:1;">
          <div class="run-next-kicker">
            <span>Próximo entreno · ${escapeHtml(formatDateOnly(nw.planned_date))}</span>
            <span class="run-readiness-pill ${readinessCls}">${escapeHtml(readinessLabel)}</span>
          </div>
          <h3 class="run-next-title">${escapeHtml(nw.session_type)}</h3>
        </div>
      </div>

      <div class="run-next-steps">
        <div class="run-step-row">
          <span class="run-step-label">Calentar</span>
          <span class="run-step-text">${escapeHtml(nw.warmup)}</span>
        </div>
        <div class="run-step-row is-main">
          <span class="run-step-label">Entreno</span>
          <span class="run-step-text">${escapeHtml(nw.main_block)}</span>
        </div>
        <div class="run-step-row">
          <span class="run-step-label">Soltar</span>
          <span class="run-step-text">${escapeHtml(nw.cooldown)}</span>
        </div>
      </div>

      ${metaPills.length ? `<div class="metrics-row">${metaPills.map((p) => `<span class="metric-pill">${p}</span>`).join("")}</div>` : ""}
      ${diagnosis ? `<p class="run-diagnosis">${escapeHtml(diagnosis)}</p>` : ""}
    `;
    return;
  }

  // Fallback limpio usando la siguiente sesión del plan base antes de ejecutar Coach IA
  el.classList.remove("hidden");
  el.innerHTML = `
    <div class="run-next-head">
      <div style="min-width:0; flex:1;">
        <div class="run-next-kicker">
          <span>Próximo entreno · ${escapeHtml(formatDateOnly(fallbackPlan.planned_date))}</span>
          <span class="run-readiness-pill is-optimo">Plan base</span>
        </div>
        <h3 class="run-next-title">${escapeHtml(fallbackPlan.session_type)}</h3>
      </div>
      <span class="badge badge-success">${escapeHtml(String(fallbackPlan.target_distance_km ?? "?"))} km</span>
    </div>
    <p class="run-diagnosis" style="margin-top:8px;">${escapeHtml(fallbackPlan.description)}</p>
    <div class="metrics-row" style="align-items:center; justify-content:space-between;">
      <span class="metric-pill">Ritmo <strong>${escapeHtml(fallbackPlan.target_pace || "Libre")}</strong></span>
      <button id="run-quick-adapt-btn" class="btn btn-primary btn-sm" type="button">✨ Personalizar con Coach IA</button>
    </div>
  `;
  document.getElementById("run-quick-adapt-btn")?.addEventListener("click", () => {
    document.getElementById("adapt-plan-btn")?.click();
  });
}

function renderRunningTipsCard(coachState) {
  const el = document.getElementById("running-tips-card");
  if (!el) return;
  const tips = Array.isArray(coachState?.tips) && coachState.tips.length > 0
    ? coachState.tips.slice(0, 4)
    : DEFAULT_RUNNING_TIPS;

  el.classList.remove("hidden");
  el.innerHTML = `
    <div class="row-between" style="margin-bottom:8px;">
      <span class="micro-label">Consejos para ti</span>
      <span class="item-meta" style="margin:0; font-size:11.5px;">${coachState?.tips?.length ? "Coach IA" : "Base Sub 45"}</span>
    </div>
    <div class="run-tips-list">
      ${tips
        .map(
          (t) => `
          <div class="run-tip-item">
            <span class="run-tip-ico">${escapeHtml(t.icon || "💡")}</span>
            <div class="run-tip-body">
              <strong>${escapeHtml(t.title || "Consejo")}:</strong>
              <span>${escapeHtml(t.text || "")}</span>
            </div>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}

function renderStravaStatusPill(connected, meta) {
  const pill = document.getElementById("strava-status-pill");
  if (!pill) return;
  if (connected) {
    const label = meta?.summit ? "Strava Pro ✓" : "Strava ✓";
    pill.textContent = label;
    pill.classList.add("is-connected");
    pill.title = meta?.last_sync_at ? `Último sync: ${formatDateTime(meta.last_sync_at)}` : "Configurar Strava";
  } else {
    pill.textContent = "Conectar Strava";
    pill.classList.remove("is-connected");
    pill.title = "Vincular cuenta Strava";
  }
}

function buildStreamChartSvg(label, values, color, invert = false, unit = "") {
  const clean = (values || []).map((v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null));
  const valid = clean.filter((v) => v !== null);
  if (valid.length < 4) return "";
  const minV = Math.min(...valid);
  const maxV = Math.max(...valid);
  const span = Math.max(1, maxV - minV);
  const w = 320;
  const h = 68;
  const pad = 8;

  const pts = [];
  for (let i = 0; i < clean.length; i += 1) {
    if (clean[i] === null) continue;
    const x = pad + (i / Math.max(1, clean.length - 1)) * (w - pad * 2);
    const norm = (clean[i] - minV) / span;
    const y = invert ? pad + norm * (h - pad * 2) : h - pad - norm * (h - pad * 2);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  const avgLabel = unit === "/km" ? formatPace(avg) : `${Math.round(avg)}${unit}`;

  return `
    <div class="soft-card" style="padding:10px 12px;">
      <div class="row-between" style="margin-bottom:4px;">
        <span class="micro-label">${escapeHtml(label)}</span>
        <span style="font-size:12px; font-weight:600; color:${color};">Media: ${escapeHtml(avgLabel)}</span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="64">
        <polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}" />
      </svg>
    </div>
  `;
}

function openRunDetailModal(act) {
  const kpis = [
    ["Distancia", `${Number(act.distance_km).toFixed(2)} km`],
    ["Tiempo", formatDuration(act.moving_time_sec)],
    ["Ritmo medio", formatPace(act.avg_pace_sec_km)],
    ["Cadencia", act.avg_cadence ? `${Math.round(act.avg_cadence)} ppm` : "—"],
    ["FC med / máx", `${act.avg_hr ? Math.round(act.avg_hr) : "—"} / ${act.max_hr ? Math.round(act.max_hr) : "—"} ppm`],
    ["Potencia media", act.avg_watts ? `${Math.round(act.avg_watts)} W` : "—"],
    ["Desnivel +", act.elevation_gain != null ? `${Math.round(act.elevation_gain)} m` : "—"],
    ["Esfuerzo", act.suffer_score != null ? `${Math.round(act.suffer_score)}` : "—"]
  ];
  if (act.hr_zones_json?.gear_name) kpis.push(["Zapatillas", String(act.hr_zones_json.gear_name)]);
  if (act.avg_stride_length_m) kpis.push(["Zancada", `${act.avg_stride_length_m} m`]);
  if (act.ground_contact_time_ms) kpis.push(["Contacto suelo", `${act.ground_contact_time_ms} ms`]);
  if (act.vertical_oscillation_cm) kpis.push(["Oscilación vert.", `${act.vertical_oscillation_cm} cm`]);

  const missingAppleCadenceNote = !act.avg_cadence && act.source === "strava"
    ? `<div class="ai-reason-box">Apple Workout no envía la cadencia a Strava. Sube una <strong>📷 Captura</strong> de Apple Fitness o escríbela abajo en 1 toque.</div>`
    : "";

  const hrZones = Array.isArray(act.hr_zones_json?.heartrate) ? act.hr_zones_json.heartrate : [];
  const totalZoneSec = hrZones.reduce((acc, z) => acc + (Number(z.time_sec) || 0), 0);
  const zoneColors = ["#94a3b8", "#3b82f6", "#10b981", "#f59e0b", "#ef4444"];
  const hrZonesHtml = hrZones.length > 0 && totalZoneSec > 0
    ? `
      <div class="soft-card" style="padding:12px;">
        <div class="micro-label" style="margin-bottom:8px;">Zonas de FC</div>
        <div class="zones-bars">
          ${hrZones
            .map((z, idx) => {
              const sec = Number(z.time_sec) || 0;
              const pct = Math.round((sec / totalZoneSec) * 100);
              const range = z.max && Number(z.max) > 0 ? `${z.min}–${z.max}` : `${z.min}+`;
              const minTxt = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
              return `
                <div class="zone-bar-row">
                  <span class="zone-label">Z${z.zone} <small>${escapeHtml(range)}</small></span>
                  <div class="zone-track"><div class="zone-fill" style="width:${pct}%; background:${zoneColors[idx % zoneColors.length]};"></div></div>
                  <span class="zone-val">${minTxt} (${pct}%)</span>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `
    : "";

  const bestEfforts = Array.isArray(act.hr_zones_json?.best_efforts) ? act.hr_zones_json.best_efforts : [];
  const bestEffortsHtml = bestEfforts.length > 0
    ? `
      <div class="soft-card" style="padding:12px;">
        <div class="micro-label" style="margin-bottom:6px;">Mejores esfuerzos</div>
        <div class="metrics-row">
          ${bestEfforts
            .map((e) => `<span class="metric-pill">${e.pr_rank === 1 ? "🥇 " : ""}<strong>${escapeHtml(e.name)}</strong> ${escapeHtml(formatDuration(e.time_sec))}</span>`)
            .join("")}
        </div>
      </div>
    `
    : "";

  const streams = act.streams_json || null;
  const chartsHtml = streams
    ? [
        buildStreamChartSvg("Ritmo", streams.pace_sec_km, "#4285f4", true, "/km"),
        buildStreamChartSvg("Frecuencia cardíaca", streams.hr, "#ef4444", false, " ppm"),
        buildStreamChartSvg("Cadencia", streams.cadence, "#8b5cf6", false, " ppm"),
        buildStreamChartSvg("Potencia", streams.watts, "#f59e0b", false, " W"),
        buildStreamChartSvg("Perfil de altitud", streams.altitude, "#10b981", false, " m")
      ]
        .filter(Boolean)
        .join("")
    : "";

  const splits = Array.isArray(act.splits_json) ? act.splits_json : [];
  const splitsHtml = splits.length > 0
    ? `
      <div class="soft-card" style="padding:12px;">
        <div class="micro-label" style="margin-bottom:6px;">Splits por kilómetro</div>
        <table class="splits-table">
          <thead><tr><th>Km</th><th>Ritmo</th><th>FC</th><th>Desnivel</th></tr></thead>
          <tbody>
            ${splits
              .map(
                (sp) => `
              <tr>
                <td><strong>${escapeHtml(sp.split)}</strong></td>
                <td>${escapeHtml(formatPace(sp.pace_sec_km))}</td>
                <td>${sp.avg_hr ? `${Math.round(sp.avg_hr)} ppm` : "—"}</td>
                <td>${sp.elev_diff != null ? `${sp.elev_diff >= 0 ? "+" : ""}${sp.elev_diff} m` : "—"}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `
    : "";

  openModal(
    act.name || "Detalle de carrera",
    `
    <div class="stack-form">
      <div class="item-meta">${escapeHtml(formatDateTime(act.activity_date))}${act.device_name ? ` · ${escapeHtml(act.device_name)}` : ""}</div>
      <div class="kpi-grid">
        ${kpis.map(([k, v]) => `<div class="kpi-box"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`).join("")}
      </div>
      ${missingAppleCadenceNote}
      ${chartsHtml}
      ${hrZonesHtml}
      ${bestEffortsHtml}
      ${splitsHtml}
      <form id="m-run-rpe-form" class="soft-card stack-form">
        <div class="field">
          <label for="m-run-cad-input">Cadencia media (ppm)</label>
          <input id="m-run-cad-input" type="number" min="100" max="240" step="1" value="${act.avg_cadence ? Math.round(act.avg_cadence) : ""}" placeholder="Ej. 176" />
        </div>
        <div class="field">
          <label for="m-run-rpe-input">Sensaciones / RPE</label>
          <textarea id="m-run-rpe-input" rows="2" placeholder="¿Cómo te encontraste?">${escapeHtml(act.rpe_notes || "")}</textarea>
        </div>
        <div class="btn-group">
          <button class="btn btn-primary btn-sm" style="flex:1;" type="submit">Guardar datos</button>
          <button id="m-run-del-btn" class="btn btn-danger btn-sm" type="button">Borrar</button>
        </div>
      </form>
    </div>
    `
  );

  document.getElementById("m-run-rpe-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const notes = document.getElementById("m-run-rpe-input").value.trim() || null;
    const rawCad = Number(document.getElementById("m-run-cad-input").value);
    const avgCad = Number.isFinite(rawCad) && rawCad > 0 ? (rawCad < 120 ? Math.round(rawCad * 2) : Math.round(rawCad)) : null;
    await supabaseClient
      .from("running_activities")
      .update({ rpe_notes: notes, avg_cadence: avgCad })
      .eq("id", act.id);
    closeModal();
    showToast("Datos de carrera guardados.");
    await loadRunning();
  });

  document.getElementById("m-run-del-btn").addEventListener("click", async () => {
    await supabaseClient.from("running_activities").delete().eq("id", act.id);
    closeModal();
    showToast("Carrera borrada.");
    await loadRunning();
  });
}

function openConnectStravaModal() {
  openModal(
    "Conectar Strava Pro API",
    `
    <div class="stack-form">
      <div class="ai-reason-box">
        Sincroniza automáticamente tus carreras con potencia, zonas de FC, mejores esfuerzos, splits y streams.<br>
        En <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener noreferrer">strava.com/settings/api</a> pon como <strong>Dominio de devolución de autorización</strong>: <code>localhost</code>.
      </div>
      <form id="m-strava-cfg-form" class="stack-form">
        <div class="field-row">
          <div class="field"><label for="m-st-cid">Client ID</label><input id="m-st-cid" type="text" required placeholder="Ej. 123456" /></div>
          <div class="field"><label for="m-st-csec">Client Secret</label><input id="m-st-csec" type="password" required placeholder="Tu Client Secret" /></div>
        </div>
        <button id="m-st-auth-link-btn" class="btn btn-secondary btn-sm" type="button">1. Abrir autorización Strava ↗</button>
        <div class="field">
          <label for="m-st-code">2. Pega la URL completa de vuelta (o solo el <code>code=...</code> / Refresh Token)</label>
          <input id="m-st-code" type="text" required placeholder="http://localhost/exchange_token?code=... o code" />
        </div>
        <label class="remember-row"><input id="m-st-is-rt" type="checkbox" /> <span>Ya es un Refresh Token directo (no un code)</span></label>
        <button class="btn btn-primary btn-block" type="submit">Conectar y sincronizar carreras</button>
      </form>
    </div>
    `
  );

  document.getElementById("m-st-auth-link-btn")?.addEventListener("click", () => {
    const cid = document.getElementById("m-st-cid")?.value.trim();
    if (!cid) {
      showToast("Introduce primero tu Client ID de strava.com/settings/api");
      return;
    }
    const authUrl = `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(cid)}&response_type=code&redirect_uri=http://localhost/exchange_token&approval_prompt=force&scope=read,activity:read_all,profile:read_all`;
    window.open(authUrl, "_blank", "noopener,noreferrer");
  });

  document.getElementById("m-strava-cfg-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.textContent = "Conectando...";
    try {
      const client_id = document.getElementById("m-st-cid").value.trim();
      const client_secret = document.getElementById("m-st-csec").value.trim();
      let val = document.getElementById("m-st-code").value.trim();
      const isRt = document.getElementById("m-st-is-rt").checked;
      if (!isRt && val.includes("code=")) {
        const m = /[?&]code=([^&\s]+)/i.exec(val);
        if (m?.[1]) val = decodeURIComponent(m[1]).trim();
      }

      const res = isRt
        ? await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
            mode: "save_integration",
            provider: "strava",
            config: { client_id, client_secret, refresh_token: val }
          })
        : await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
            mode: "strava_exchange_code",
            client_id,
            client_secret,
            code: val
          });
      if (res.coach_state) persistCoachState(res.coach_state);
      closeModal();
      showToast(res.coach_summary || "Strava conectado y sincronizado.");
      await loadRunning();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
      btn.textContent = "Conectar y sincronizar carreras";
    }
  });
}

export async function syncStravaAction({ resyncRecent = false, silent = false } = {}) {
  const btn = document.getElementById("sync-strava-btn");
  if (btn && !silent) {
    btn.disabled = true;
    btn.textContent = "↻ ...";
  }
  try {
    const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
      mode: "sync_strava",
      resync_recent: resyncRecent
    });
    state.lastStravaSyncAt = Date.now();
    if (res.coach_state) {
      persistCoachState(res.coach_state);
    } else if (res.next_workout) {
      persistCoachState({ ...(state.coachState || {}), next_workout: res.next_workout, coach_summary: res.coach_summary });
    }
    if (!silent) showToast(res.coach_summary || "Strava sincronizado.");
    await loadRunning();
  } catch (err) {
    if (!silent) {
      if (/strava|credenciales|conecta/i.test(String(err.message || ""))) {
        openConnectStravaModal();
      } else {
        showToast(err.message);
      }
    }
  } finally {
    if (btn && !silent) {
      btn.disabled = false;
      btn.textContent = "↻ Strava";
    }
  }
}

export async function loadRunning() {
  if (!supabaseClient) return;
  const raceMs = new Date("2026-12-31T17:30:00+01:00").getTime();
  const diffDays = Math.max(0, Math.ceil((raceMs - Date.now()) / (24 * 3600 * 1000)));
  const countdownEl = document.getElementById("race-countdown-label");
  if (countdownEl) countdownEl.textContent = `Faltan ${diffDays} días`;

  const todayIso = getLocalYmd();
  let plans = [];
  let acts = [];
  let hm = null;
  let coachState = state.coachState;

  try {
    const apiRes = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, { mode: "list_runs" });
    plans = apiRes.plans || [];
    acts = apiRes.activities || [];
    hm = apiRes.health || null;
    if (apiRes.coach_state) {
      coachState = apiRes.coach_state;
      persistCoachState(coachState);
    }
    state.stravaConnected = Boolean(apiRes.integrations?.strava_connected);
    state.stravaMeta = apiRes.integrations?.strava_meta || null;
    renderStravaStatusPill(state.stravaConnected, state.stravaMeta);
  } catch {
    const [planRes, actRes, healthRes] = await Promise.all([
      supabaseClient
        .from("training_plan")
        .select("*")
        .or(`planned_date.gte.${todayIso},status.in.(planned,adapted)`)
        .order("planned_date", { ascending: true })
        .limit(20),
      supabaseClient.from("running_activities").select("*").order("activity_date", { ascending: false }).limit(25),
      supabaseClient.from("health_daily_metrics").select("*").order("metric_date", { ascending: false }).limit(1)
    ]);
    plans = planRes.data || [];
    acts = actRes.data || [];
    hm = !healthRes.error && healthRes.data?.[0];
  }

  const nextPendingPlan = plans.find((p) => p.status === "planned" || p.status === "adapted") || plans[0] || null;
  renderNextWorkoutGuideCard(coachState, nextPendingPlan);
  renderRunningTipsCard(coachState);

  const hmCard = document.getElementById("health-metrics-card");
  if (hmCard) {
    if (hm) {
      const pills = [];
      if (hm.sleep_hours != null) pills.push(`<span class="metric-pill">😴 <strong>${hm.sleep_hours}h</strong></span>`);
      if (hm.resting_hr != null) pills.push(`<span class="metric-pill">❤️ <strong>${hm.resting_hr}</strong></span>`);
      if (hm.hrv_ms != null) pills.push(`<span class="metric-pill">⚡ VFC <strong>${hm.hrv_ms}</strong></span>`);
      if (hm.steps != null) pills.push(`<span class="metric-pill">👣 <strong>${Number(hm.steps).toLocaleString("es-ES")}</strong></span>`);
      if (hm.weight_kg != null) pills.push(`<span class="metric-pill">⚖️ <strong>${hm.weight_kg} kg</strong></span>`);
      hmCard.classList.toggle("hidden", pills.length === 0);
      hmCard.innerHTML = pills.length > 0
        ? `<div class="row-between" style="margin-bottom:6px;"><span class="micro-label">Salud · ${escapeHtml(formatDateOnly(hm.metric_date))}</span></div><div class="metrics-row" style="margin-top:0;">${pills.join("")}</div>`
        : "";
    } else {
      hmCard.classList.add("hidden");
    }
  }

  state.cachedPlans = plans;
  const planListEl = document.getElementById("training-plan-list");
  if (planListEl) {
    if (plans.length === 0) {
      planListEl.innerHTML = '<div class="empty-box">No hay sesiones pendientes en el plan.</div>';
    } else {
      const badges = { planned: "badge-accent", adapted: "badge-warning", completed: "badge-success", skipped: "badge-danger" };
      const labels = { planned: "Base", adapted: "Adaptado IA", completed: "Hecho", skipped: "Saltado" };
      planListEl.innerHTML = plans
        .map((row, idx) => {
          const isOverdue = String(row.planned_date || "") < todayIso && (row.status === "planned" || row.status === "adapted");
          const badgeCls = isOverdue ? "badge-warning" : (badges[row.status] || "badge-accent");
          const badgeTxt = isOverdue ? "Pendiente" : (labels[row.status] || row.status);
          return `
            <article class="item-card run-plan-card ${idx === 0 ? "is-highlight" : ""}">
              <div class="item-top">
                <div style="min-width:0; flex:1;">
                  <div class="run-plan-date">${escapeHtml(formatDateOnly(row.planned_date))} · <span class="badge ${badgeCls}" style="padding:1px 7px; font-size:10.5px;">${escapeHtml(badgeTxt)}</span></div>
                  <h3 class="item-title" style="margin-top:3px;">${escapeHtml(row.session_type)}</h3>
                </div>
                <div class="run-plan-target">
                  <strong>${row.target_distance_km ?? "—"} km</strong>
                  <span>${escapeHtml(row.target_pace || "Libre")}</span>
                </div>
              </div>
              <div class="item-meta">${escapeHtml(row.description)}</div>
              ${row.ai_adaptation_reason ? `<div class="ai-reason-box">${escapeHtml(row.ai_adaptation_reason)}</div>` : ""}
              <div class="metrics-row">
                ${
                  row.status === "completed" || row.status === "skipped"
                    ? `<button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="planned" data-id="${escapeHtml(row.id)}">Deshacer</button>`
                    : `
                      <button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="completed" data-id="${escapeHtml(row.id)}">✓ Hecho</button>
                      ${isOverdue ? `<button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-move-today="${escapeHtml(row.id)}">Mover a hoy</button>` : ""}
                      <button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="skipped" data-id="${escapeHtml(row.id)}">Saltar</button>
                    `
                }
              </div>
            </article>
          `;
        })
        .join("");
    }
  }

  state.cachedRuns = acts;
  const actsEl = document.getElementById("running-activities-list");
  if (actsEl) {
    if (acts.length === 0) {
      actsEl.innerHTML = '<div class="empty-box">Sin carreras aún. Pulsa <strong>↻ Strava</strong> o sube una <strong>📷 Captura</strong> de Apple Fitness.</div>';
    } else {
      actsEl.innerHTML = acts
        .map((act) => {
          const cadTxt = act.avg_cadence ? `${Math.round(act.avg_cadence)} ppm` : "—";
          const hrTxt = act.avg_hr ? `${Math.round(act.avg_hr)} ppm` : "—";
          return `
            <article class="item-card is-clickable run-act-card" data-open-run="${escapeHtml(act.id)}">
              <div class="item-top">
                <div style="min-width:0; flex:1;">
                  <h3 class="item-title">${escapeHtml(act.name)}</h3>
                  <div class="item-meta">${escapeHtml(formatDateTime(act.activity_date))}</div>
                </div>
                <span class="badge badge-neutral">${escapeHtml(formatDuration(act.moving_time_sec))}</span>
              </div>
              <div class="run-kpis-4">
                <div class="run-kpi-cell"><span>Dist.</span><strong>${Number(act.distance_km).toFixed(2)} km</strong></div>
                <div class="run-kpi-cell"><span>Ritmo</span><strong>${escapeHtml(formatPace(act.avg_pace_sec_km))}</strong></div>
                <div class="run-kpi-cell"><span>FC</span><strong>${escapeHtml(hrTxt)}</strong></div>
                <div class="run-kpi-cell"><span>Cadencia</span><strong>${escapeHtml(cadTxt)}</strong></div>
              </div>
            </article>
          `;
        })
        .join("");
    }
  }
}

export function initRunning() {
  try {
    const savedCoach = window.localStorage.getItem(STORAGE_KEYS.COACH_STATE);
    if (savedCoach) {
      state.coachState = JSON.parse(savedCoach);
      if (state.coachState?.next_workout) state.currentNextWorkout = state.coachState.next_workout;
    } else {
      const savedNext = window.localStorage.getItem(STORAGE_KEYS.NEXT_WORKOUT);
      if (savedNext) state.currentNextWorkout = JSON.parse(savedNext);
    }
  } catch {
    state.coachState = null;
    state.currentNextWorkout = null;
  }

  renderNextWorkoutGuideCard(state.coachState, null);
  renderRunningTipsCard(state.coachState);

  document.getElementById("strava-status-pill")?.addEventListener("click", openConnectStravaModal);
  document.getElementById("sync-strava-btn")?.addEventListener("click", () => syncStravaAction({ resyncRecent: true }));
  document.getElementById("drawer-sync-strava-btn")?.addEventListener("click", () => {
    closeDrawer();
    syncStravaAction({ resyncRecent: true });
  });

  const screenshotBtn = document.getElementById("import-fitness-btn");
  const screenshotInput = document.getElementById("fitness-screenshot-input");
  screenshotBtn?.addEventListener("click", () => screenshotInput?.click());
  screenshotInput?.addEventListener("change", async () => {
    const file = screenshotInput.files?.[0];
    if (!file) return;
    if (screenshotBtn) {
      screenshotBtn.disabled = true;
      screenshotBtn.textContent = "📷 Leyendo...";
    }
    try {
      const compressed = await compressImageFileToJpegBase64(file, 1400);
      const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
        mode: "import_screenshot",
        imageBase64: compressed.base64,
        imageMimeType: compressed.mimeType
      });
      if (res.coach_state) persistCoachState(res.coach_state);
      const cadNote = res.activity?.avg_cadence ? ` (${Math.round(res.activity.avg_cadence)} ppm)` : "";
      showToast(
        res.merged_existing
          ? `Carrera actualizada con datos de Apple Fitness${cadNote}.`
          : res.coach_summary || `Captura importada${cadNote}.`
      );
      await loadRunning();
    } catch (err) {
      showToast(err.message || "No se pudo leer la captura de Apple Fitness.");
    } finally {
      if (screenshotInput) screenshotInput.value = "";
      if (screenshotBtn) {
        screenshotBtn.disabled = false;
        screenshotBtn.textContent = "📷 Captura";
      }
    }
  });

  document.getElementById("adapt-plan-btn")?.addEventListener("click", () => {
    openModal(
      "Coach IA · Adaptar entreno",
      `
      <form id="m-adapt-form" class="stack-form">
        <div class="field">
          <label for="m-adapt-notes">¿Cómo estás hoy? (molestias, pádel, cansancio o días libres)</label>
          <textarea id="m-adapt-notes" rows="3" placeholder="Ej. Ayer jugué pádel, dormí poco, tengo piernas cargadas..."></textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Calcular entreno y consejos</button>
      </form>
      `
    );
    document.getElementById("m-adapt-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Analizando tus datos...";
      try {
        const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
          mode: "adapt_only",
          user_context: document.getElementById("m-adapt-notes").value.trim()
        });
        persistCoachState(res);
        renderNextWorkoutGuideCard(res);
        renderRunningTipsCard(res);
        closeModal();
        showToast(res.coach_summary || "Entreno adaptado.");
        await loadRunning();
      } catch (err) {
        showToast(err.message);
        btn.disabled = false;
        btn.textContent = "Calcular entreno y consejos";
      }
    });
  });

  document.getElementById("strategy-modal-btn")?.addEventListener("click", () => {
    openModal(
      "Zonas · San Silvestre Sub 45",
      `
      <div class="stack-form">
        <div class="soft-card"><strong>Z2 Fácil:</strong> 5:30–5:50/km (Tirada larga y rodajes)</div>
        <div class="soft-card"><strong>Z3 Controlado:</strong> 4:55–5:10/km (Progresivos y ritmo MM)</div>
        <div class="soft-card"><strong>Z4 Umbral:</strong> 4:38–4:45/km (Bloques largos / Tempo)</div>
        <div class="soft-card is-accent"><strong>Objetivo 10K:</strong> 4:30–4:32/km (Plan A 45:15 · Plan B 44:55)</div>
      </div>
      `
    );
  });

  document.getElementById("training-plan-list")?.addEventListener("click", async (ev) => {
    const moveBtn = ev.target.closest("[data-plan-move-today]");
    if (moveBtn) {
      const todayYmd = getLocalYmd();
      await supabaseClient.from("training_plan").update({ planned_date: todayYmd }).eq("id", moveBtn.getAttribute("data-plan-move-today"));
      showToast("Entreno movido a hoy.");
      await loadRunning();
      return;
    }
    const btn = ev.target.closest("[data-plan-status]");
    if (!btn) return;
    await supabaseClient.from("training_plan").update({ status: btn.getAttribute("data-plan-status") }).eq("id", btn.getAttribute("data-id"));
    await loadRunning();
  });

  document.getElementById("running-activities-list")?.addEventListener("click", (ev) => {
    const card = ev.target.closest("[data-open-run]");
    if (!card) return;
    const act = state.cachedRuns.find((r) => r.id === card.getAttribute("data-open-run"));
    if (act) openRunDetailModal(act);
  });
}
