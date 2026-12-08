// ============================================================================
// RADAR CRYPTO X (TWITTER): RESUMEN DIARIO IA + PERFILES (@)
// ============================================================================

import { CONFIG, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import { escapeHtml, formatDateOnly, formatDateTime, sanitizeUrl } from "./utils.js";
import { closeDrawer, showToast } from "./ui.js";
import { sendToGemini } from "./chat.js";

function switchCryptoSubtab(subtab) {
  state.currentCryptoSubtab = subtab;
  document.querySelectorAll("#crypto-subtab-switch .seg-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-cryptosub") === subtab);
  });
  document.getElementById("subpanel-crypto-digest")?.classList.toggle("hidden", subtab !== "digest");
  document.getElementById("subpanel-crypto-profiles")?.classList.toggle("hidden", subtab !== "profiles");
}

function renderCryptoDigestView() {
  const pillsEl = document.getElementById("crypto-date-pills");
  const containerEl = document.getElementById("crypto-digest-container");
  if (!pillsEl || !containerEl) return;

  const digests = state.cryptoDigests || [];
  if (digests.length === 0) {
    pillsEl.innerHTML = "";
    containerEl.innerHTML = `
      <div class="empty-box">
        Aún no hay resumen diario generado.<br>
        Pulsa <strong>↻ Analizar hoy</strong> arriba para analizar los últimos tweets de tus perfiles de X.
      </div>
    `;
    return;
  }

  if (!state.selectedDigestDate || !digests.some((d) => d.digest_date === state.selectedDigestDate)) {
    state.selectedDigestDate = digests[0].digest_date;
  }

  pillsEl.innerHTML = digests
    .map((d) => {
      const active = d.digest_date === state.selectedDigestDate;
      return `<button type="button" class="filter-pill ${active ? "is-active" : ""}" data-digest-date="${escapeHtml(d.digest_date)}">${escapeHtml(formatDateOnly(d.digest_date))}</button>`;
    })
    .join("");

  const digest = digests.find((d) => d.digest_date === state.selectedDigestDate) || digests[0];
  const sentimentMap = {
    alcista: { label: "🟢 Alcista", cls: "badge-success" },
    bajista: { label: "🔴 Bajista", cls: "badge-danger" },
    mixto: { label: "🟡 Mixto", cls: "badge-warning" },
    neutral: { label: "⚪ Neutral", cls: "badge-neutral" }
  };
  const sent = sentimentMap[digest.market_sentiment] || sentimentMap.neutral;

  const bullets = Array.isArray(digest.bullets) ? digest.bullets : [];
  const predictions = Array.isArray(digest.predictions) ? digest.predictions : [];
  const byProfile = Array.isArray(digest.by_profile) ? digest.by_profile : [];

  const bulletsHtml = bullets.length > 0
    ? `<ul class="digest-bullets">${bullets
        .map((b) => {
          const formatted = escapeHtml(b).replace(/(^|\s)(@[A-Za-z0-9_]+)/g, '$1<strong>$2</strong>');
          return `<li>${formatted}</li>`;
        })
        .join("")}</ul>`
    : '<div class="item-meta">Sin bullets generados.</div>';

  const predictionsHtml = predictions.length > 0
    ? `
      <div class="soft-card">
        <div class="row-between" style="margin-bottom:8px;">
          <span class="micro-label">🎯 Predicciones y qué puede pasar</span>
          <span class="micro-label">${predictions.length} escenarios</span>
        </div>
        <div class="prediction-grid">
          ${predictions
            .map((p) => {
              const biasCls = p.bias === "alcista" ? "badge-success" : p.bias === "bajista" ? "badge-danger" : "badge-neutral";
              const biasLabel = p.bias === "alcista" ? "🟢 Alcista" : p.bias === "bajista" ? "🔴 Bajista" : "⚪ Neutral";
              const safeUrl = sanitizeUrl(p.source_url);
              const scenarioHtml = p.scenario
                ? `<div class="prediction-scenario">${escapeHtml(p.scenario)}</div>`
                : "";
              const catalystHtml = p.catalyst
                ? `<div class="prediction-catalyst">⚡ ${escapeHtml(p.catalyst)}</div>`
                : "";
              return `
                <div class="prediction-card">
                  <div class="row-between">
                    <div class="btn-group">
                      <strong>${escapeHtml(p.ticker || "Mercado")}</strong>
                      ${p.timeframe ? `<span class="badge badge-neutral">${escapeHtml(p.timeframe)}</span>` : ""}
                    </div>
                    <span class="badge ${biasCls}">${biasLabel}</span>
                  </div>
                  ${scenarioHtml}
                  <div class="item-meta" style="margin-top:6px;">Niveles: <strong>${escapeHtml(p.target_or_levels || "—")}</strong></div>
                  ${catalystHtml}
                  <div class="item-meta" style="font-size:12px; margin-top:6px;">
                    @${escapeHtml(String(p.author_handle || "").replace(/^@/, ""))}
                    ${p.confidence ? ` · Confianza ${escapeHtml(p.confidence)}` : ""}
                    ${safeUrl !== "#" ? ` · <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Ver tweet ↗</a>` : ""}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `
    : "";

  const byProfileHtml = byProfile.length > 0
    ? `
      <details class="soft-card details-block">
        <summary>Desglose por perfil (${byProfile.length})</summary>
        <div class="list-stack" style="margin-top:10px;">
          ${byProfile
            .map((bp) => {
              const safeUrl = sanitizeUrl(bp.top_tweet_url);
              return `
                <div class="soft-card" style="background:var(--bg-elevated); padding:10px 12px;">
                  <div class="row-between">
                    <strong>@${escapeHtml(String(bp.handle || "").replace(/^@/, ""))}</strong>
                    ${safeUrl !== "#" ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:12px; color:var(--accent); text-decoration:none;">Tweet ↗</a>` : ""}
                  </div>
                  <div class="item-meta">${escapeHtml(bp.summary)}</div>
                </div>
              `;
            })
            .join("")}
        </div>
      </details>
    `
    : "";

  containerEl.innerHTML = `
    <article class="soft-card is-accent">
      <div class="row-between">
        <span class="badge ${sent.cls}">${sent.label}</span>
        <span class="micro-label">${digest.posts_analyzed || 0} posts analizados</span>
      </div>
      <div class="micro-label" style="margin-top:10px;">Previsión del mercado · Qué esperar</div>
      <h3 class="item-title" style="font-size:17px; margin-top:4px;">${escapeHtml(digest.headline)}</h3>
      ${bulletsHtml}
      <div style="margin-top:12px;">
        <button id="ask-gemini-crypto-btn" class="btn btn-primary btn-sm" type="button">✨ Profundizar escenarios con Gemini</button>
      </div>
    </article>
    ${predictionsHtml}
    ${byProfileHtml}
  `;

  document.getElementById("ask-gemini-crypto-btn")?.addEventListener("click", () => {
    sendToGemini({
      text: `Profundiza en las predicciones Crypto del ${digest.digest_date} ("${digest.headline}"). Dame escenario alcista, escenario bajista, niveles de invalidación y catalizadores clave a vigilar ahora en BTC, ETH y altcoins.`
    });
  });
}

function renderCryptoProfiles() {
  const listEl = document.getElementById("crypto-profiles-list");
  if (!listEl) return;
  const profiles = state.cryptoProfiles || [];
  if (profiles.length === 0) {
    listEl.innerHTML = '<div class="empty-box">No sigues perfiles aún. Añade arriba @RealAlphaWhale o @RoyalKane_X.</div>';
    return;
  }

  listEl.innerHTML = profiles
    .map(
      (p) => `
    <article class="item-card">
      <div class="item-top">
        <div>
          <h3 class="item-title">@${escapeHtml(p.display_name || p.handle)}</h3>
          <div class="item-meta">${escapeHtml(p.category || "Crypto")} · Última lectura: ${escapeHtml(formatDateTime(p.last_fetched_at))}</div>
          ${p.rss_url ? `<div class="item-meta" style="font-size:11.5px;">RSS: ${escapeHtml(p.rss_url)}</div>` : ""}
        </div>
        <span class="badge ${p.active ? "badge-accent" : "badge-warning"}">${p.active ? "Activo" : "Pausado"}</span>
      </div>
      <div class="deal-card-actions">
        <a class="ghost-pill-btn" href="${escapeHtml(sanitizeUrl(`https://x.com/${p.handle}`))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Abrir X ↗</a>
        <div class="btn-group">
          <button class="ghost-pill-btn" type="button" data-prof-act="toggle" data-id="${escapeHtml(p.id)}" data-active="${p.active}">${p.active ? "Pausar" : "Activar"}</button>
          <button class="ghost-pill-btn" type="button" data-prof-act="delete" data-id="${escapeHtml(p.id)}">✕</button>
        </div>
      </div>
    </article>`
    )
    .join("");
}

export async function loadCryptoX() {
  if (!supabaseClient) return;
  const [digRes, profRes] = await Promise.all([
    supabaseClient.from("crypto_daily_digests").select("*").order("digest_date", { ascending: false }).limit(7),
    supabaseClient.from("crypto_x_profiles").select("*").order("active", { ascending: false }).order("handle", { ascending: true })
  ]);

  if (!digRes.error) state.cryptoDigests = digRes.data || [];
  if (!profRes.error) state.cryptoProfiles = profRes.data || [];

  renderCryptoDigestView();
  renderCryptoProfiles();
}

export async function refreshCryptoXNow() {
  const btn = document.getElementById("refresh-crypto-x-btn");
  const containerEl = document.getElementById("crypto-digest-container");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Analizando...";
  }
  if (containerEl && state.cryptoDigests.length === 0) {
    containerEl.innerHTML = '<div class="empty-box">Leyendo tweets y generando resumen diario con Gemini...</div>';
  }
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "refresh_crypto_x", timezone });
    state.selectedDigestDate = res.digest?.digest_date || null;
    await loadCryptoX();
    if (Array.isArray(res.warnings) && res.warnings.length > 0) {
      showToast(`Análisis listo (${res.posts_analyzed || 0} posts). Aviso: ${res.warnings[0]}`);
    } else {
      showToast(`Resumen diario listo (${res.posts_analyzed || 0} posts analizados).`);
    }
  } catch (err) {
    showToast(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "↻ Analizar hoy";
    }
  }
}

export function initCrypto() {
  document.querySelectorAll("#crypto-subtab-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchCryptoSubtab(btn.getAttribute("data-cryptosub")));
  });

  document.getElementById("refresh-crypto-x-btn")?.addEventListener("click", refreshCryptoXNow);
  document.getElementById("drawer-sync-cryptox-btn")?.addEventListener("click", () => {
    closeDrawer();
    refreshCryptoXNow();
  });

  document.getElementById("crypto-date-pills")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-digest-date]");
    if (!pill) return;
    state.selectedDigestDate = pill.getAttribute("data-digest-date");
    renderCryptoDigestView();
  });

  document.getElementById("crypto-add-profile-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    const rawHandle = document.getElementById("crypto-handle-input")?.value.trim().replace(/^@/, "") || "";
    const category = document.getElementById("crypto-cat-input")?.value.trim() || "Crypto";
    const rssUrl = document.getElementById("crypto-rss-input")?.value.trim() || null;
    if (!rawHandle) return;
    const { error } = await supabaseClient.from("crypto_x_profiles").upsert(
      {
        handle: rawHandle.toLowerCase(),
        display_name: rawHandle,
        category,
        rss_url: rssUrl,
        active: true
      },
      { onConflict: "handle" }
    );
    if (error) {
      showToast(error.message);
      return;
    }
    document.getElementById("crypto-handle-input").value = "";
    document.getElementById("crypto-rss-input").value = "";
    showToast(`@${rawHandle} añadido al radar.`);
    await loadCryptoX();
  });

  document.getElementById("crypto-profiles-list")?.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-prof-act]");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const act = btn.getAttribute("data-prof-act");
    if (act === "toggle") {
      const cur = btn.getAttribute("data-active") === "true";
      await supabaseClient.from("crypto_x_profiles").update({ active: !cur }).eq("id", id);
    } else if (act === "delete") {
      await supabaseClient.from("crypto_x_profiles").delete().eq("id", id);
    }
    await loadCryptoX();
  });
}
