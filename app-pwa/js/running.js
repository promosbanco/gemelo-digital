// ============================================================================
// RUNNING: STRAVA API COMPLETA + INTERVALS.ICU + TELEMETRÍA + GRÁFICAS SVG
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

function renderNextWorkoutGuideCard(nextWorkout) {
  const el = document.getElementById("next-workout-guide");
  if (!el) return;
  if (!nextWorkout) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }
  el.classList.remove("hidden");
  el.innerHTML = `
    <div class="item-top">
      <div>
        <span class="badge badge-accent">Próximo entreno · ${escapeHtml(formatDateOnly(nextWorkout.planned_date))}</span>
        <h3 class="item-title" style="margin-top:6px;">${escapeHtml(nextWorkout.session_type)}</h3>
      </div>
      <span class="badge badge-success">${escapeHtml(String(nextWorkout.target_distance_km ?? "?"))} km</span>
    </div>
    <div class="item-meta">
      <strong>Calentamiento:</strong> ${escapeHtml(nextWorkout.warmup)}<br>
      <strong>Principal:</strong> ${escapeHtml(nextWorkout.main_block)}<br>
      <strong>Enfriamiento:</strong> ${escapeHtml(nextWorkout.cooldown)}
    </div>
    <div class="metrics-row">
      <span class="metric-pill">Ritmo: <strong>${escapeHtml(nextWorkout.target_pace)}</strong></span>
      <span class="metric-pill">Foco: <strong>${escapeHtml(nextWorkout.key_focus)}</strong></span>
    </div>
    ${nextWorkout.race_readiness_note ? `<div class="item-meta" style="margin-top:8px;"><strong>Estado Sub 45:</strong> ${escapeHtml(nextWorkout.race_readiness_note)}</div>` : ""}
    ${nextWorkout.adaptation_reason ? `<div class="ai-reason-box">${escapeHtml(nextWorkout.adaptation_reason)}</div>` : ""}
  `;
}

function renderRunningAnalytics(acts) {
  const el = document.getElementById("running-analytics-card");
  if (!el) return;
  if (!acts || acts.length === 0) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }

  const now = new Date();
  const dow = (now.getDay() + 6) % 7;
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
  weekStart.setHours(0, 0, 0, 0);
  const weeklyKm = acts
    .filter((a) => Date.parse(a.activity_date) >= weekStart.getTime())
    .reduce((acc, a) => acc + (Number(a.distance_km) || 0), 0);
  const weeklyPct = Math.min(100, Math.round((weeklyKm / 25) * 100));

  const candidates = acts.filter((a) => Number(a.distance_km) >= 3 && Number(a.moving_time_sec) > 0);
  let pred10kText = "—";
  let predDeltaText = "Sube ≥3 km";
  if (candidates.length > 0) {
    let best = Infinity;
    for (const c of candidates.slice(0, 6)) {
      const pred = Number(c.moving_time_sec) * Math.pow(10 / Number(c.distance_km), 1.06);
      if (pred < best) best = pred;
    }
    if (Number.isFinite(best)) {
      const m = Math.floor(best / 60);
      const s = Math.round(best % 60);
      pred10kText = `${m}:${String(s).padStart(2, "0")}`;
      const diff = Math.round(best - 45 * 60);
      predDeltaText = diff <= 0 ? `${Math.abs(diff)}s bajo Sub 45 🎯` : `+${diff}s sobre Sub 45`;
    }
  }

  const chartRuns = acts.slice(0, 6).reverse().filter((a) => Number(a.avg_pace_sec_km) > 150 && Number(a.avg_pace_sec_km) < 600);
  let svgHtml = "";
  if (chartRuns.length >= 2) {
    const w = 300;
    const h = 64;
    const pad = 10;
    const paces = chartRuns.map((r) => Number(r.avg_pace_sec_km));
    const minP = Math.min(...paces, 270);
    const maxP = Math.max(...paces, 350);
    const span = Math.max(15, maxP - minP);
    const pts = chartRuns.map((r, i) => ({
      x: Number((pad + (i / (chartRuns.length - 1)) * (w - pad * 2)).toFixed(1)),
      y: Number((pad + ((Number(r.avg_pace_sec_km) - minP) / span) * (h - pad * 2)).toFixed(1))
    }));
    const poly = pts.map((p) => `${p.x},${p.y}`).join(" ");
    const goalY = Number((pad + ((270 - minP) / span) * (h - pad * 2)).toFixed(1));
    svgHtml = `
      <div class="pace-svg-wrap">
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="64" aria-label="Tendencia ritmo">
          <line x1="${pad}" y1="${goalY}" x2="${w - pad}" y2="${goalY}" stroke="#10b981" stroke-dasharray="4 3" stroke-width="1.2" />
          <polyline fill="none" stroke="#4285f4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />
          ${pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3.2" fill="#4285f4" />`).join("")}
        </svg>
      </div>
    `;
  }

  el.classList.remove("hidden");
  el.innerHTML = `
    <div class="item-top">
      <strong class="item-title">Progreso Sub 45</strong>
      <span class="badge badge-accent">${escapeHtml(predDeltaText)}</span>
    </div>
    <div class="analytics-grid">
      <div class="analytics-stat"><span>Semana / 25km</span><strong>${weeklyKm.toFixed(1)} km (${weeklyPct}%)</strong></div>
      <div class="analytics-stat"><span>Proyección 10K</span><strong>${escapeHtml(pred10kText)}</strong></div>
      <div class="analytics-stat"><span>Carreras</span><strong>${acts.length}</strong></div>
    </div>
    ${svgHtml}
  `;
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
    ["FC med / máx", `${act.avg_hr ? Math.round(act.avg_hr) : "—"} / ${act.max_hr ? Math.round(act.max_hr) : "—"} ppm`],
    ["Potencia media", act.avg_watts ? `${Math.round(act.avg_watts)} W` : "—"],
    ["Potencia norm. / máx", `${act.weighted_avg_watts ? Math.round(act.weighted_avg_watts) : "—"} / ${act.max_watts ? Math.round(act.max_watts) : "—"} W`],
    ["Cadencia", act.avg_cadence ? `${Math.round(act.avg_cadence)} spm` : "—"],
    ["Desnivel +", act.elevation_gain != null ? `${Math.round(act.elevation_gain)} m` : "—"]
  ];
  if (act.elev_high != null || act.elev_low != null) {
    kpis.push(["Altitud mín / máx", `${act.elev_low ?? "—"} / ${act.elev_high ?? "—"} m`]);
  }
  if (act.calories) kpis.push(["Calorías", `${act.calories} kcal`]);
  if (act.avg_stride_length_m) kpis.push(["Zancada", `${act.avg_stride_length_m} m`]);
  if (act.ground_contact_time_ms) kpis.push(["Contacto suelo", `${act.ground_contact_time_ms} ms`]);
  if (act.vertical_oscillation_cm) kpis.push(["Oscilación vert.", `${act.vertical_oscillation_cm} cm`]);

  const streams = act.streams_json || null;
  const chartsHtml = streams
    ? [
        buildStreamChartSvg("Ritmo", streams.pace_sec_km, "#4285f4", true, "/km"),
        buildStreamChartSvg("Frecuencia cardíaca", streams.hr, "#ef4444", false, " ppm"),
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
      ${chartsHtml}
      ${splitsHtml}
      <form id="m-run-rpe-form" class="soft-card stack-form">
        <div class="field">
          <label for="m-run-rpe-input">Sensaciones / RPE</label>
          <textarea id="m-run-rpe-input" rows="2" placeholder="¿Cómo te encontraste?">${escapeHtml(act.rpe_notes || "")}</textarea>
        </div>
        <div class="btn-group">
          <button class="btn btn-primary btn-sm" style="flex:1;" type="submit">Guardar sensaciones</button>
          <button id="m-run-del-btn" class="btn btn-danger btn-sm" type="button">Borrar</button>
        </div>
      </form>
    </div>
    `
  );

  document.getElementById("m-run-rpe-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const notes = document.getElementById("m-run-rpe-input").value.trim() || null;
    await supabaseClient.from("running_activities").update({ rpe_notes: notes }).eq("id", act.id);
    closeModal();
    showToast("Sensaciones guardadas.");
    await loadRunning();
  });

  document.getElementById("m-run-del-btn").addEventListener("click", async () => {
    await supabaseClient.from("running_activities").delete().eq("id", act.id);
    closeModal();
    showToast("Carrera borrada.");
    await loadRunning();
  });
}

export function openManualRunModal() {
  openModal(
    "Registrar carrera manual",
    `
    <form id="m-manual-run-form" class="stack-form">
      <div class="field">
        <label for="m-run-name">Nombre</label>
        <input id="m-run-name" type="text" required value="Rodaje Sub 45" />
      </div>
      <div class="field-row">
        <div class="field"><label for="m-run-dist">Distancia (km)</label><input id="m-run-dist" type="number" step="0.01" required placeholder="10.0" /></div>
        <div class="field"><label for="m-run-min">Duración (min)</label><input id="m-run-min" type="number" step="0.1" required placeholder="46.5" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="m-run-hr">FC media</label><input id="m-run-hr" type="number" placeholder="165" /></div>
        <div class="field"><label for="m-run-watts">Potencia (W)</label><input id="m-run-watts" type="number" placeholder="280" /></div>
        <div class="field"><label for="m-run-cad">Cadencia (spm)</label><input id="m-run-cad" type="number" placeholder="178" /></div>
      </div>
      <div class="field">
        <label for="m-run-rpe">Sensaciones (opcional)</label>
        <input id="m-run-rpe" type="text" placeholder="Ej. Buenas piernas, viento en contra" />
      </div>
      <button class="btn btn-primary btn-block" type="submit">Guardar y adaptar plan</button>
    </form>
    `
  );

  document.getElementById("m-manual-run-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const dist = Number(document.getElementById("m-run-dist").value);
    const min = Number(document.getElementById("m-run-min").value);
    const hr = Number(document.getElementById("m-run-hr").value) || null;
    const watts = Number(document.getElementById("m-run-watts").value) || null;
    const cad = Number(document.getElementById("m-run-cad").value) || null;
    const rpe = document.getElementById("m-run-rpe").value.trim() || null;
    if (!dist || !min) return;
    const sec = Math.round(min * 60);
    await supabaseClient.from("running_activities").insert({
      source: "manual",
      external_id: `manual_${Date.now()}`,
      name: document.getElementById("m-run-name").value.trim(),
      activity_date: new Date().toISOString(),
      distance_km: dist,
      moving_time_sec: sec,
      avg_pace_sec_km: Number((sec / dist).toFixed(2)),
      avg_hr: hr,
      avg_watts: watts,
      avg_cadence: cad,
      rpe_notes: rpe
    });
    closeModal();
    showToast("Carrera guardada.");
    await loadRunning();
  });
}

export async function syncStravaAction({ resyncRecent = false } = {}) {
  const btn = document.getElementById("sync-strava-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "↻ Sinc...";
  }
  try {
    const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
      mode: "sync_strava",
      resync_recent: resyncRecent
    });
    if (res.next_workout) {
      state.currentNextWorkout = res.next_workout;
      try { window.localStorage.setItem(STORAGE_KEYS.NEXT_WORKOUT, JSON.stringify(res.next_workout)); } catch {}
      renderNextWorkoutGuideCard(res.next_workout);
    }
    showToast(res.coach_summary || "Strava sincronizado.");
    await loadRunning();
  } catch (err) {
    showToast(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "↻ Strava";
    }
  }
}

export async function syncIntervalsAction() {
  const btn = document.getElementById("sync-intervals-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⚡ ...";
  }
  try {
    const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, { mode: "sync_intervals" });
    if (res.next_workout) {
      state.currentNextWorkout = res.next_workout;
      renderNextWorkoutGuideCard(res.next_workout);
    }
    showToast(res.coach_summary || "Intervals.icu sincronizado.");
    await loadRunning();
  } catch (err) {
    openModal(
      "Conectar Intervals.icu (100% gratis)",
      `
      <div class="stack-form">
        <div class="ai-reason-box">${escapeHtml(err.message)}</div>
        <div class="soft-card">
          <strong>Cómo activarlo gratis en 2 minutos:</strong>
          <ol style="margin:6px 0 0; padding-left:18px; font-size:13.5px; line-height:1.5;">
            <li>Crea cuenta gratis en <strong>intervals.icu</strong> y vincula tu Strava o instala <strong>Intervals.icu Companion</strong> en iPhone para enviar Apple Health automáticamente.</li>
            <li>Copia tu <strong>API Key</strong> (Settings → Developer Settings).</li>
            <li>Añade <code>INTERVALS_API_KEY</code> y <code>INTERVALS_ATHLETE_ID</code> en <code>.env</code> y ejecuta <code>bash scripts/deploy_supabase.sh</code>.</li>
          </ol>
        </div>
      </div>
      `
    );
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "⚡ Intervals";
    }
  }
}

export async function loadRunning() {
  if (!supabaseClient) return;
  const raceMs = new Date("2026-12-31T17:30:00+01:00").getTime();
  const diffDays = Math.max(0, Math.ceil((raceMs - Date.now()) / (24 * 3600 * 1000)));
  const countdownEl = document.getElementById("race-countdown-label");
  if (countdownEl) countdownEl.textContent = `2 días/sem (Martes y Domingo) · 4:30–4:32/km · Faltan ${diffDays} días`;

  const todayIso = getLocalYmd();
  const [allPlanRes, planRes, actRes, healthRes] = await Promise.all([
    supabaseClient.from("training_plan").select("id, status"),
    supabaseClient.from("training_plan").select("*").gte("planned_date", todayIso).order("planned_date", { ascending: true }).limit(10),
    supabaseClient.from("running_activities").select("*").order("activity_date", { ascending: false }).limit(20),
    supabaseClient.from("health_daily_metrics").select("*").order("metric_date", { ascending: false }).limit(1)
  ]);

  const allPlan = allPlanRes.data || [];
  const totalCount = allPlan.length || 9;
  const completedCount = allPlan.filter((p) => p.status === "completed").length;
  const pct = Math.min(100, Math.round((completedCount / Math.max(1, totalCount)) * 100));
  const bar = document.getElementById("race-progress-bar");
  const txt = document.getElementById("race-progress-text");
  if (bar) bar.style.width = `${pct}%`;
  if (txt) txt.textContent = `${completedCount}/${totalCount} sesiones completadas (${pct}%)`;

  const hm = !healthRes.error && healthRes.data?.[0];
  const hmCard = document.getElementById("health-metrics-card");
  if (hmCard) {
    if (hm) {
      const pills = [];
      if (hm.steps != null) pills.push(`<span class="metric-pill">👣 <strong>${Number(hm.steps).toLocaleString("es-ES")}</strong> pasos</span>`);
      if (hm.sleep_hours != null) pills.push(`<span class="metric-pill">😴 <strong>${hm.sleep_hours} h</strong></span>`);
      if (hm.resting_hr != null) pills.push(`<span class="metric-pill">❤️ <strong>${hm.resting_hr} ppm</strong></span>`);
      if (hm.hrv_ms != null) pills.push(`<span class="metric-pill">⚡ VFC <strong>${hm.hrv_ms} ms</strong></span>`);
      if (hm.weight_kg != null) pills.push(`<span class="metric-pill">⚖️ <strong>${hm.weight_kg} kg</strong></span>`);
      hmCard.classList.toggle("hidden", pills.length === 0);
      hmCard.innerHTML = pills.length > 0
        ? `<div class="item-top"><strong class="item-title">Salud · ${escapeHtml(formatDateOnly(hm.metric_date))}</strong><span class="badge badge-accent">${escapeHtml(hm.source || "Auto")}</span></div><div class="metrics-row">${pills.join("")}</div>`
        : "";
    } else {
      hmCard.classList.add("hidden");
    }
  }

  const plans = planRes.data || [];
  state.cachedPlans = plans;
  const planListEl = document.getElementById("training-plan-list");
  if (planListEl) {
    if (plans.length === 0) {
      planListEl.innerHTML = '<div class="empty-box">No hay sesiones futuras planificadas.</div>';
    } else {
      const badges = { planned: "badge-accent", adapted: "badge-warning", completed: "badge-success", skipped: "badge-danger" };
      const labels = { planned: "Planificado", adapted: "Adaptado IA", completed: "Hecho", skipped: "Saltado" };
      planListEl.innerHTML = plans
        .map(
          (row, idx) => `
        <article class="item-card ${idx === 0 ? "is-highlight" : ""}">
          <div class="item-top">
            <div>
              <h3 class="item-title">${escapeHtml(formatDateOnly(row.planned_date))} · ${escapeHtml(row.session_type)}</h3>
              <div class="item-meta">${escapeHtml(row.description)}</div>
            </div>
            <span class="badge ${badges[row.status] || "badge-accent"}">${escapeHtml(labels[row.status] || row.status)}</span>
          </div>
          <div class="metrics-row">
            <span class="metric-pill"><strong>${row.target_distance_km ?? "—"} km</strong></span>
            <span class="metric-pill">${escapeHtml(row.target_pace || "Libre")}</span>
            ${
              row.status === "completed" || row.status === "skipped"
                ? `<button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="planned" data-id="${escapeHtml(row.id)}">Deshacer</button>`
                : `<button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="completed" data-id="${escapeHtml(row.id)}">✓ Completado</button>`
            }
          </div>
          ${row.ai_adaptation_reason ? `<div class="ai-reason-box">${escapeHtml(row.ai_adaptation_reason)}</div>` : ""}
        </article>`
        )
        .join("");
    }
  }

  const acts = actRes.data || [];
  state.cachedRuns = acts;
  renderRunningAnalytics(acts);

  const actsEl = document.getElementById("running-activities-list");
  if (actsEl) {
    if (acts.length === 0) {
      actsEl.innerHTML = '<div class="empty-box">Sin carreras registradas. Pulsa <strong>↻ Strava</strong> para importar tu historial.</div>';
    } else {
      actsEl.innerHTML = acts
        .map((act) => {
          const pills = [
            `<span class="metric-pill">Ritmo <strong>${escapeHtml(formatPace(act.avg_pace_sec_km))}</strong></span>`,
            `<span class="metric-pill">${escapeHtml(formatDuration(act.moving_time_sec))}</span>`
          ];
          if (act.avg_watts) pills.push(`<span class="metric-pill">⚡ <strong>${Math.round(act.avg_watts)} W</strong></span>`);
          if (act.avg_cadence) pills.push(`<span class="metric-pill">👟 <strong>${Math.round(act.avg_cadence)} spm</strong></span>`);
          if (act.avg_hr) pills.push(`<span class="metric-pill">❤️ <strong>${Math.round(act.avg_hr)}</strong></span>`);
          if (act.elevation_gain) pills.push(`<span class="metric-pill">⛰️ <strong>${Math.round(act.elevation_gain)} m</strong></span>`);
          return `
            <article class="item-card is-clickable" data-open-run="${escapeHtml(act.id)}">
              <div class="item-top">
                <div>
                  <h3 class="item-title">${escapeHtml(act.name)}</h3>
                  <div class="item-meta">${escapeHtml(formatDateTime(act.activity_date))}</div>
                </div>
                <span class="badge badge-success">${Number(act.distance_km).toFixed(2)} km</span>
              </div>
              <div class="metrics-row">${pills.join("")}</div>
            </article>
          `;
        })
        .join("");
    }
  }
}

export function initRunning() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEYS.NEXT_WORKOUT);
    if (saved) {
      state.currentNextWorkout = JSON.parse(saved);
      renderNextWorkoutGuideCard(state.currentNextWorkout);
    }
  } catch {
    state.currentNextWorkout = null;
  }

  document.getElementById("sync-strava-btn")?.addEventListener("click", () => syncStravaAction({ resyncRecent: true }));
  document.getElementById("drawer-sync-strava-btn")?.addEventListener("click", () => {
    closeDrawer();
    syncStravaAction({ resyncRecent: true });
  });
  document.getElementById("sync-intervals-btn")?.addEventListener("click", syncIntervalsAction);

  const shotInput = document.getElementById("run-screenshot-input");
  document.getElementById("run-screenshot-btn")?.addEventListener("click", () => shotInput?.click());
  shotInput?.addEventListener("change", async () => {
    const file = shotInput.files?.[0];
    shotInput.value = "";
    if (!file) return;
    showToast("Leyendo captura con Gemini...");
    try {
      const comp = await compressImageFileToJpegBase64(file, 1280);
      const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
        mode: "import_screenshot",
        imageBase64: comp.base64,
        imageMimeType: comp.mimeType
      });
      if (res.next_workout) renderNextWorkoutGuideCard(res.next_workout);
      showToast(res.coach_summary || "Carrera importada.");
      await loadRunning();
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("adapt-plan-btn")?.addEventListener("click", () => {
    openModal(
      "Adaptar plan con Coach IA",
      `
      <form id="m-adapt-form" class="stack-form">
        <div class="field">
          <label for="m-adapt-notes">¿Alguna molestia, partido de pádel o semana de 1 día?</label>
          <textarea id="m-adapt-notes" rows="3" placeholder="Ej. Ayer jugué pádel, esta semana voy algo cargado..."></textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Calcular próximo entreno</button>
      </form>
      `
    );
    document.getElementById("m-adapt-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Analizando...";
      try {
        const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
          mode: "adapt_only",
          user_context: document.getElementById("m-adapt-notes").value.trim()
        });
        if (res.next_workout) {
          state.currentNextWorkout = res.next_workout;
          try { window.localStorage.setItem(STORAGE_KEYS.NEXT_WORKOUT, JSON.stringify(res.next_workout)); } catch {}
          renderNextWorkoutGuideCard(res.next_workout);
        }
        closeModal();
        showToast(res.coach_summary || "Plan adaptado.");
        await loadRunning();
      } catch (err) {
        showToast(err.message);
        btn.disabled = false;
        btn.textContent = "Calcular próximo entreno";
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
