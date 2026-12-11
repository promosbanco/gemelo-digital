// ============================================================================
// RUNNING: API COMPLETA + STRAVA + INTERVALS.ICU + COACH IA
// ============================================================================

import { CONFIG, STORAGE_KEYS, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import {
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
  if (act.suffer_score != null) kpis.push(["Esfuerzo relativo", `${Math.round(act.suffer_score)}`]);
  if (act.hr_zones_json?.gear_name) kpis.push(["Zapatillas", String(act.hr_zones_json.gear_name)]);
  if (act.avg_stride_length_m) kpis.push(["Zancada", `${act.avg_stride_length_m} m`]);
  if (act.ground_contact_time_ms) kpis.push(["Contacto suelo", `${act.ground_contact_time_ms} ms`]);
  if (act.vertical_oscillation_cm) kpis.push(["Oscilación vert.", `${act.vertical_oscillation_cm} cm`]);

  const hrZones = Array.isArray(act.hr_zones_json?.heartrate) ? act.hr_zones_json.heartrate : [];
  const totalZoneSec = hrZones.reduce((acc, z) => acc + (Number(z.time_sec) || 0), 0);
  const zoneColors = ["#94a3b8", "#3b82f6", "#10b981", "#f59e0b", "#ef4444"];
  const hrZonesHtml = hrZones.length > 0 && totalZoneSec > 0
    ? `
      <div class="soft-card" style="padding:12px;">
        <div class="micro-label" style="margin-bottom:8px;">Zonas de FC (Strava Pro)</div>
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
      ${hrZonesHtml}
      ${bestEffortsHtml}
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

function openConnectStravaModal() {
  openModal(
    "Conectar Strava Pro API",
    `
    <div class="stack-form">
      <div class="ai-reason-box">
        Sincroniza automáticamente tus carreras con potencia, cadencia, zonas de FC (Strava Pro), mejores esfuerzos, splits y streams.<br>
        En <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener noreferrer">strava.com/settings/api</a> pon como <strong>Dominio de devolución de autorización</strong>: <code>localhost</code>.
      </div>
      <form id="m-strava-cfg-form" class="stack-form">
        <div class="field-row">
          <div class="field"><label for="m-st-cid">Client ID</label><input id="m-st-cid" type="text" required placeholder="Ej. 123456" /></div>
          <div class="field"><label for="m-st-csec">Client Secret</label><input id="m-st-csec" type="password" required placeholder="Tu Client Secret" /></div>
        </div>
        <button id="m-st-auth-link-btn" class="btn btn-secondary btn-sm" type="button">1. Abrir autorización Strava Pro ↗</button>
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

function openConnectIntervalsModal() {
  openModal(
    "Conectar Intervals.icu (100% gratis)",
    `
    <div class="stack-form">
      <div class="ai-reason-box">
        Instala la app gratuita <strong>Intervals.icu Companion</strong> en tu iPhone para enviar tus carreras y salud de Apple Health automáticamente sin Atajos.
      </div>
      <form id="m-iv-cfg-form" class="stack-form">
        <div class="field">
          <label for="m-iv-key">API Key de Intervals.icu (Settings → Developer Settings)</label>
          <input id="m-iv-key" type="password" required placeholder="Pega tu API Key" />
        </div>
        <div class="field">
          <label for="m-iv-id">Athlete ID (opcional, por defecto 0)</label>
          <input id="m-iv-id" type="text" value="0" placeholder="Ej. i12345 o 0" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">Conectar y sincronizar</button>
      </form>
    </div>
    `
  );

  document.getElementById("m-iv-cfg-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.textContent = "Conectando...";
    try {
      const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
        mode: "save_integration",
        provider: "intervals",
        config: {
          api_key: document.getElementById("m-iv-key").value.trim(),
          athlete_id: document.getElementById("m-iv-id").value.trim() || "0"
        }
      });
      closeModal();
      showToast(res.coach_summary || "Intervals.icu conectado y sincronizado.");
      await loadRunning();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
      btn.textContent = "Conectar y sincronizar";
    }
  });
}

function renderStravaStatusCard(connected, meta) {
  const el = document.getElementById("strava-status-bar");
  if (!el) return;
  el.classList.remove("hidden");
  if (connected) {
    const label = meta?.summit ? "Strava Pro" : "Strava";
    const who = meta?.athlete_name ? ` · ${meta.athlete_name}` : "";
    const lastSync = meta?.last_sync_at ? ` · Sync ${formatDateTime(meta.last_sync_at)}` : "";
    el.innerHTML = `
      <div class="row-between">
        <div style="min-width:0;">
          <span class="badge badge-success">✓ ${escapeHtml(label)}</span>
          <span class="item-meta" style="display:inline; margin-left:6px;">${escapeHtml(who + lastSync)}</span>
        </div>
        <button id="strava-reconfig-btn" class="ghost-pill-btn" type="button">Config</button>
      </div>
    `;
    document.getElementById("strava-reconfig-btn")?.addEventListener("click", openConnectStravaModal);
  } else {
    el.innerHTML = `
      <div class="row-between">
        <div>
          <strong class="item-title" style="font-size:14px;">Strava Pro sin vincular</strong>
          <div class="item-meta" style="margin-top:2px;">Conecta tu API de Strava para importar carreras y zonas automáticamente.</div>
        </div>
        <button id="strava-connect-cta-btn" class="btn btn-primary btn-sm" type="button">Conectar</button>
      </div>
    `;
    document.getElementById("strava-connect-cta-btn")?.addEventListener("click", openConnectStravaModal);
  }
}

export async function syncStravaAction({ resyncRecent = false, silent = false } = {}) {
  const btn = document.getElementById("sync-strava-btn");
  if (btn && !silent) {
    btn.disabled = true;
    btn.textContent = "↻ Sinc...";
  }
  try {
    const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
      mode: "sync_strava",
      resync_recent: resyncRecent
    });
    state.lastStravaSyncAt = Date.now();
    if (res.next_workout) {
      state.currentNextWorkout = res.next_workout;
      try { window.localStorage.setItem(STORAGE_KEYS.NEXT_WORKOUT, JSON.stringify(res.next_workout)); } catch {}
      renderNextWorkoutGuideCard(res.next_workout);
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
  } catch {
    openConnectIntervalsModal();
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
  let plans = [];
  let acts = [];
  let hm = null;
  let totalCount = 9;
  let completedCount = 0;

  try {
    const apiRes = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, { mode: "list_runs" });
    plans = apiRes.plans || [];
    acts = apiRes.activities || [];
    hm = apiRes.health || null;
    totalCount = apiRes.all_plan_counts?.total || plans.length || 9;
    completedCount = apiRes.all_plan_counts?.completed || 0;
    state.stravaConnected = Boolean(apiRes.integrations?.strava_connected);
    state.stravaMeta = apiRes.integrations?.strava_meta || null;
    renderStravaStatusCard(state.stravaConnected, state.stravaMeta);
  } catch {
    const [allPlanRes, planRes, actRes, healthRes] = await Promise.all([
      supabaseClient.from("training_plan").select("id, status"),
      supabaseClient
        .from("training_plan")
        .select("*")
        .or(`planned_date.gte.${todayIso},status.in.(planned,adapted)`)
        .order("planned_date", { ascending: true })
        .limit(20),
      supabaseClient.from("running_activities").select("*").order("activity_date", { ascending: false }).limit(25),
      supabaseClient.from("health_daily_metrics").select("*").order("metric_date", { ascending: false }).limit(1)
    ]);
    const allPlan = allPlanRes.data || [];
    totalCount = allPlan.length || 9;
    completedCount = allPlan.filter((p) => p.status === "completed").length;
    plans = planRes.data || [];
    acts = actRes.data || [];
    hm = !healthRes.error && healthRes.data?.[0];
  }

  const pct = Math.min(100, Math.round((completedCount / Math.max(1, totalCount)) * 100));
  const bar = document.getElementById("race-progress-bar");
  const txt = document.getElementById("race-progress-text");
  if (bar) bar.style.width = `${pct}%`;
  if (txt) txt.textContent = `${completedCount}/${totalCount} sesiones completadas (${pct}%)`;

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

  state.cachedPlans = plans;
  const planListEl = document.getElementById("training-plan-list");
  if (planListEl) {
    if (plans.length === 0) {
      planListEl.innerHTML = '<div class="empty-box">No hay sesiones pendientes en el plan.</div>';
    } else {
      const badges = { planned: "badge-accent", adapted: "badge-warning", completed: "badge-success", skipped: "badge-danger" };
      const labels = { planned: "Planificado", adapted: "Adaptado IA", completed: "Hecho", skipped: "Saltado" };
      planListEl.innerHTML = plans
        .map((row, idx) => {
          const isOverdue = String(row.planned_date || "") < todayIso && (row.status === "planned" || row.status === "adapted");
          const badgeCls = isOverdue ? "badge-warning" : (badges[row.status] || "badge-accent");
          const badgeTxt = isOverdue ? "Pendiente" : (labels[row.status] || row.status);
          return `
            <article class="item-card ${idx === 0 ? "is-highlight" : ""}">
              <div class="item-top">
                <div>
                  <h3 class="item-title">${escapeHtml(formatDateOnly(row.planned_date))} · ${escapeHtml(row.session_type)}</h3>
                  <div class="item-meta">${escapeHtml(row.description)}</div>
                </div>
                <span class="badge ${badgeCls}">${escapeHtml(badgeTxt)}</span>
              </div>
              <div class="metrics-row">
                <span class="metric-pill"><strong>${row.target_distance_km ?? "—"} km</strong></span>
                <span class="metric-pill">${escapeHtml(row.target_pace || "Libre")}</span>
                ${
                  row.status === "completed" || row.status === "skipped"
                    ? `<button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="planned" data-id="${escapeHtml(row.id)}">Deshacer</button>`
                    : `
                      <button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="completed" data-id="${escapeHtml(row.id)}">✓ Completado</button>
                      ${isOverdue ? `<button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-move-today="${escapeHtml(row.id)}">Mover a hoy</button>` : ""}
                      <button class="ghost-pill-btn" style="padding:4px 10px;" type="button" data-plan-status="skipped" data-id="${escapeHtml(row.id)}">Saltar</button>
                    `
                }
              </div>
              ${row.ai_adaptation_reason ? `<div class="ai-reason-box">${escapeHtml(row.ai_adaptation_reason)}</div>` : ""}
            </article>
          `;
        })
        .join("");
    }
  }

  state.cachedRuns = acts;
  renderRunningAnalytics(acts);

  const actsEl = document.getElementById("running-activities-list");
  if (actsEl) {
    if (acts.length === 0) {
      actsEl.innerHTML = '<div class="empty-box">Sin carreras registradas. Pulsa <strong>↻ Strava</strong> o <strong>⚡ Intervals</strong> para importarlas.</div>';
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
