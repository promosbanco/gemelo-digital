// ============================================================================
// RUNNING: API COMPLETA + STRAVA + INTERVALS.ICU + GPX/TCX + NO BORRAR PASADOS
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
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openModal(
    "Registrar carrera completa",
    `
    <form id="m-manual-run-form" class="stack-form">
      <div class="field-row">
        <div class="field" style="flex:1;"><label for="m-run-name">Nombre</label><input id="m-run-name" type="text" required value="Entreno Running" /></div>
        <div class="field" style="flex:1;"><label for="m-run-date">Fecha</label><input id="m-run-date" type="datetime-local" required value="${nowLocal}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="m-run-dist">Distancia (km)</label><input id="m-run-dist" type="number" step="0.01" required placeholder="10.0" /></div>
        <div class="field"><label for="m-run-min">Duración (min)</label><input id="m-run-min" type="number" step="0.1" required placeholder="46.5" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="m-run-hr">FC media</label><input id="m-run-hr" type="number" placeholder="165" /></div>
        <div class="field"><label for="m-run-maxhr">FC máx</label><input id="m-run-maxhr" type="number" placeholder="182" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="m-run-watts">Potencia (W)</label><input id="m-run-watts" type="number" placeholder="280" /></div>
        <div class="field"><label for="m-run-cad">Cadencia (spm)</label><input id="m-run-cad" type="number" placeholder="178" /></div>
        <div class="field"><label for="m-run-elev">Desnivel (m)</label><input id="m-run-elev" type="number" placeholder="65" /></div>
      </div>
      <div class="field">
        <label for="m-run-rpe">Sensaciones (opcional)</label>
        <input id="m-run-rpe" type="text" placeholder="Ej. Buenas piernas, ritmo controlado" />
      </div>
      <button class="btn btn-primary btn-block" type="submit">Guardar por API y adaptar plan</button>
    </form>
    `
  );

  document.getElementById("m-manual-run-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector("button[type='submit']");
    const dist = Number(document.getElementById("m-run-dist").value);
    const min = Number(document.getElementById("m-run-min").value);
    if (!dist || !min) return;
    btn.disabled = true;
    btn.textContent = "Guardando...";
    try {
      const dateVal = document.getElementById("m-run-date").value;
      const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
        mode: "save_run",
        name: document.getElementById("m-run-name").value.trim(),
        activity_date: dateVal ? new Date(dateVal).toISOString() : new Date().toISOString(),
        distance_km: dist,
        duration_min: min,
        avg_hr: Number(document.getElementById("m-run-hr").value) || null,
        max_hr: Number(document.getElementById("m-run-maxhr").value) || null,
        avg_watts: Number(document.getElementById("m-run-watts").value) || null,
        avg_cadence: Number(document.getElementById("m-run-cad").value) || null,
        elevation_gain: Number(document.getElementById("m-run-elev").value) || null,
        rpe_notes: document.getElementById("m-run-rpe").value.trim() || null,
        source: "manual",
        adapt_plan: true
      });
      if (res.next_workout) {
        state.currentNextWorkout = res.next_workout;
        try { window.localStorage.setItem(STORAGE_KEYS.NEXT_WORKOUT, JSON.stringify(res.next_workout)); } catch {}
        renderNextWorkoutGuideCard(res.next_workout);
      }
      closeModal();
      showToast(res.coach_summary || "Carrera guardada.");
      await loadRunning();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
      btn.textContent = "Guardar por API y adaptar plan";
    }
  });
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseWorkoutFileXml(xmlText, fileName) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  const isTcx = doc.getElementsByTagName("Trackpoint").length > 0 && doc.getElementsByTagName("trkpt").length === 0;
  const points = [];
  let totalDistM = 0;

  if (isTcx) {
    const tps = Array.from(doc.getElementsByTagName("Trackpoint"));
    for (const tp of tps) {
      const timeStr = tp.getElementsByTagName("Time")[0]?.textContent?.trim();
      const ts = timeStr ? Date.parse(timeStr) : NaN;
      const distM = Number(tp.getElementsByTagName("DistanceMeters")[0]?.textContent || NaN);
      const alt = Number(tp.getElementsByTagName("AltitudeMeters")[0]?.textContent || NaN);
      const hr = Number(tp.getElementsByTagName("Value")[0]?.textContent || NaN);
      const cadRaw = Number(tp.getElementsByTagName("RunCadence")[0]?.textContent || tp.getElementsByTagName("Cadence")[0]?.textContent || NaN);
      const watts = Number(tp.getElementsByTagName("Watts")[0]?.textContent || NaN);
      if (Number.isFinite(distM)) totalDistM = Math.max(totalDistM, distM);
      points.push({
        ts: Number.isFinite(ts) ? ts : null,
        distM: Number.isFinite(distM) ? distM : totalDistM,
        alt: Number.isFinite(alt) ? alt : null,
        hr: Number.isFinite(hr) && hr > 35 ? hr : null,
        cadence: Number.isFinite(cadRaw) && cadRaw > 0 ? (cadRaw < 120 ? cadRaw * 2 : cadRaw) : null,
        watts: Number.isFinite(watts) && watts > 0 ? watts : null
      });
    }
  } else {
    const trkpts = Array.from(doc.getElementsByTagName("trkpt"));
    let prevLat = null;
    let prevLon = null;
    for (const pt of trkpts) {
      const lat = Number(pt.getAttribute("lat"));
      const lon = Number(pt.getAttribute("lon"));
      if (prevLat !== null && Number.isFinite(lat) && Number.isFinite(lon)) {
        totalDistM += haversineMeters(prevLat, prevLon, lat, lon);
      }
      prevLat = lat;
      prevLon = lon;
      const timeStr = pt.getElementsByTagName("time")[0]?.textContent?.trim();
      const ts = timeStr ? Date.parse(timeStr) : NaN;
      const alt = Number(pt.getElementsByTagName("ele")[0]?.textContent || NaN);
      const allChildren = Array.from(pt.getElementsByTagName("*"));
      const findTagNum = (names) => {
        for (const el of allChildren) {
          const local = (el.localName || el.tagName || "").toLowerCase();
          if (names.includes(local)) {
            const v = Number(el.textContent);
            if (Number.isFinite(v)) return v;
          }
        }
        return null;
      };
      const hr = findTagNum(["hr", "heartrate"]);
      const cadRaw = findTagNum(["cad", "cadence", "runcadence"]);
      const watts = findTagNum(["power", "watts"]);
      points.push({
        ts: Number.isFinite(ts) ? ts : null,
        distM: totalDistM,
        alt: Number.isFinite(alt) ? alt : null,
        hr: hr && hr > 35 ? hr : null,
        cadence: cadRaw && cadRaw > 0 ? (cadRaw < 120 ? cadRaw * 2 : cadRaw) : null,
        watts: watts && watts > 0 ? watts : null
      });
    }
  }

  if (points.length < 2 || totalDistM < 100) {
    throw new Error("El archivo GPX/TCX no contiene suficientes puntos de carrera.");
  }

  const validTimes = points.filter((p) => p.ts !== null).map((p) => p.ts);
  const startTs = validTimes.length > 0 ? validTimes[0] : Date.now();
  const endTs = validTimes.length > 1 ? validTimes[validTimes.length - 1] : startTs + Math.round((totalDistM / 1000) * 300 * 1000);
  const movingSec = Math.max(60, Math.round((endTs - startTs) / 1000));

  const hrs = points.map((p) => p.hr).filter((v) => v !== null);
  const cads = points.map((p) => p.cadence).filter((v) => v !== null);
  const wattsArr = points.map((p) => p.watts).filter((v) => v !== null);
  const alts = points.map((p) => p.alt).filter((v) => v !== null);

  let elevGain = 0;
  for (let i = 1; i < alts.length; i += 1) {
    const diff = alts[i] - alts[i - 1];
    if (diff > 0.4) elevGain += diff;
  }

  // Splits por km
  const splits = [];
  let nextKm = 1;
  let splitStartIdx = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].distM >= nextKm * 1000 || i === points.length - 1) {
      const segDistKm = (points[i].distM - points[splitStartIdx].distM) / 1000;
      const segTimeSec = points[i].ts && points[splitStartIdx].ts
        ? Math.max(1, (points[i].ts - points[splitStartIdx].ts) / 1000)
        : (segDistKm / (totalDistM / 1000)) * movingSec;
      const segHrs = points.slice(splitStartIdx, i + 1).map((p) => p.hr).filter((v) => v !== null);
      const startAlt = points[splitStartIdx].alt;
      const endAlt = points[i].alt;
      if (segDistKm >= 0.15) {
        splits.push({
          split: nextKm,
          distance_km: Number(segDistKm.toFixed(2)),
          moving_time_sec: Math.round(segTimeSec),
          pace_sec_km: Number((segTimeSec / segDistKm).toFixed(1)),
          avg_hr: segHrs.length ? Math.round(segHrs.reduce((a, b) => a + b, 0) / segHrs.length) : null,
          elev_diff: startAlt !== null && endAlt !== null ? Number((endAlt - startAlt).toFixed(1)) : null
        });
      }
      nextKm += 1;
      splitStartIdx = i;
    }
  }

  // Downsample a ~100 puntos para streams_json
  const step = Math.max(1, Math.floor(points.length / 100));
  const sDist = [];
  const sPace = [];
  const sHr = [];
  const sWatts = [];
  const sCad = [];
  const sAlt = [];
  for (let i = 0; i < points.length; i += step) {
    const p = points[i];
    const prev = points[Math.max(0, i - step)];
    sDist.push(Number((p.distM / 1000).toFixed(2)));
    let pace = null;
    if (i > 0 && p.ts && prev.ts && p.ts > prev.ts && p.distM > prev.distM) {
      const speed = (p.distM - prev.distM) / ((p.ts - prev.ts) / 1000);
      if (speed > 0.8) pace = Number((1000 / speed).toFixed(1));
    }
    sPace.push(pace && pace < 720 ? pace : null);
    sHr.push(p.hr ? Math.round(p.hr) : null);
    sWatts.push(p.watts ? Math.round(p.watts) : null);
    sCad.push(p.cadence ? Math.round(p.cadence) : null);
    sAlt.push(p.alt !== null ? Number(p.alt.toFixed(1)) : null);
  }

  const nameNode = doc.getElementsByTagName("name")[0]?.textContent?.trim();
  return {
    name: nameNode || fileName.replace(/\.(gpx|tcx)$/i, "") || "Entreno GPX",
    activity_date: new Date(startTs).toISOString(),
    distance_km: Number((totalDistM / 1000).toFixed(3)),
    moving_time_sec: movingSec,
    avg_hr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null,
    max_hr: hrs.length ? Math.round(Math.max(...hrs)) : null,
    avg_watts: wattsArr.length ? Math.round(wattsArr.reduce((a, b) => a + b, 0) / wattsArr.length) : null,
    max_watts: wattsArr.length ? Math.round(Math.max(...wattsArr)) : null,
    avg_cadence: cads.length ? Math.round(cads.reduce((a, b) => a + b, 0) / cads.length) : null,
    elevation_gain: alts.length ? Math.round(elevGain) : null,
    elev_high: alts.length ? Math.round(Math.max(...alts)) : null,
    elev_low: alts.length ? Math.round(Math.min(...alts)) : null,
    splits_json: splits,
    streams_json: {
      distance_km: sDist,
      pace_sec_km: sPace,
      hr: sHr,
      watts: sWatts,
      cadence: sCad,
      altitude: sAlt
    },
    source: isTcx ? "tcx_import" : "gpx_import"
  };
}

function openConnectStravaModal() {
  openModal(
    "Conectar Strava API (gratis)",
    `
    <div class="stack-form">
      <div class="ai-reason-box">
        Sincroniza automáticamente tus carreras del Apple Watch (potencia, cadencia, FC, altitud y splits).
        Activa en la app Strava de tu iPhone: <strong>Ajustes → Gestionar apps → Salud → Subidas automáticas</strong>.
      </div>
      <form id="m-strava-cfg-form" class="stack-form">
        <div class="field-row">
          <div class="field"><label for="m-st-cid">Client ID</label><input id="m-st-cid" type="text" required placeholder="Ej. 123456" /></div>
          <div class="field"><label for="m-st-csec">Client Secret</label><input id="m-st-csec" type="password" required placeholder="Tu Client Secret" /></div>
        </div>
        <button id="m-st-auth-link-btn" class="btn btn-secondary btn-sm" type="button">1. Abrir autorización Strava ↗</button>
        <div class="field">
          <label for="m-st-code">2. Pega el parámetro <code>code=...</code> de la URL devuelta (o tu Refresh Token)</label>
          <input id="m-st-code" type="text" required placeholder="Pega el code o refresh_token" />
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
    const authUrl = `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(cid)}&response_type=code&redirect_uri=http://localhost/exchange_token&approval_prompt=force&scope=activity:read_all`;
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
      const val = document.getElementById("m-st-code").value.trim();
      const isRt = document.getElementById("m-st-is-rt").checked;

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
    if (/strava|credenciales|conecta/i.test(String(err.message || ""))) {
      openConnectStravaModal();
    } else {
      showToast(err.message);
    }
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
      actsEl.innerHTML = '<div class="empty-box">Sin carreras registradas. Pulsa <strong>↻ Strava</strong>, <strong>⚡ Intervals</strong> o <strong>📂 GPX/TCX</strong> para importarlas.</div>';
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

  const gpxInput = document.getElementById("run-gpx-input");
  document.getElementById("run-gpx-btn")?.addEventListener("click", () => gpxInput?.click());
  gpxInput?.addEventListener("change", async () => {
    const file = gpxInput.files?.[0];
    gpxInput.value = "";
    if (!file) return;
    showToast("Importando archivo GPX/TCX...");
    try {
      const text = await file.text();
      const parsed = parseWorkoutFileXml(text, file.name);
      const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
        mode: "save_run",
        ...parsed,
        adapt_plan: true
      });
      if (res.next_workout) renderNextWorkoutGuideCard(res.next_workout);
      showToast(res.coach_summary || "Carrera GPX/TCX importada con telemetría.");
      await loadRunning();
    } catch (err) {
      showToast(err.message);
    }
  });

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
