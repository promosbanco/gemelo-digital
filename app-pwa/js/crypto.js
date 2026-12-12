// ============================================================================
// RADAR CRYPTO X (TWITTER): RESUMEN DIARIO IA + PERFILES (@)
// ============================================================================

import { CONFIG, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import { escapeHtml, formatDateTime, formatRelativeScanTime, sanitizeUrl } from "./utils.js";
import { closeDrawer, showToast } from "./ui.js";
import { sendToGemini } from "./chat.js";

function normalizeCryptoCategory(ticker) {
  const t = String(ticker || "").toUpperCase();
  if (t.includes("BTC") || t.includes("BITCOIN")) return "BTC";
  if (t.includes("ETH") || t.includes("ETHEREUM")) return "ETH";
  if (t.includes("MACRO") || t.includes("FED") || t.includes("DXY") || t.includes("MERCADO")) return "Macro";
  return "Altcoins";
}

function formatAuthorHandles(raw) {
  return String(raw || "")
    .split(",")
    .map((part) => part.trim().replace(/^@/, ""))
    .filter(Boolean)
    .map((h) => `@${escapeHtml(h)}`)
    .join(", ");
}

function formatUsdTickerPrice(price) {
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return "$" + new Intl.NumberFormat("en-US", {
    maximumFractionDigits: n >= 1000 ? 0 : 2
  }).format(n);
}

function renderCryptoLiveTicker() {
  const el = document.getElementById("crypto-live-ticker");
  if (!el) return;
  const quotes = state.cryptoQuotes || {};
  const symbols = ["BTC", "ETH"];
  el.innerHTML = symbols
    .map((sym) => {
      const q = quotes[sym];
      const priceTxt = q?.price ? formatUsdTickerPrice(q.price) : "···";
      const chg = Number(q?.change_24h);
      let chgCls = "is-flat";
      let chgTxt = "— 24h";
      if (q && Number.isFinite(chg)) {
        if (chg > 0.02) {
          chgCls = "is-up";
          chgTxt = `▲ +${chg.toFixed(1)}%`;
        } else if (chg < -0.02) {
          chgCls = "is-down";
          chgTxt = `▼ ${chg.toFixed(1)}%`;
        } else {
          chgTxt = "0.0%";
        }
      }
      return `
        <div class="crypto-ticker-pill" role="button" tabindex="0" title="Toca para actualizar ${sym}">
          <div class="crypto-ticker-left">
            <span class="crypto-ticker-sym">${sym}</span>
            <span class="crypto-ticker-price">${escapeHtml(priceTxt)}</span>
          </div>
          <span class="crypto-ticker-chg ${chgCls}">${escapeHtml(chgTxt)}</span>
        </div>
      `;
    })
    .join("");
}

export async function loadCryptoLiveTicker({ force = false } = {}) {
  if (!state.currentSession) return;
  if (!force && state.cryptoQuotes && Date.now() - state.lastCryptoQuotesAt < 60 * 1000) {
    renderCryptoLiveTicker();
    return;
  }
  renderCryptoLiveTicker();
  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
      mode: "crypto_prices",
      symbols: ["BTC", "ETH"]
    });
    if (res?.quotes) {
      state.cryptoQuotes = res.quotes;
      state.lastCryptoQuotesAt = Date.now();
      renderCryptoLiveTicker();
    }
  } catch {
    // Keep last known quotes or placeholder silently
  }
}

function switchCryptoSubtab(subtab) {
  state.currentCryptoSubtab = subtab;
  document.querySelectorAll("#crypto-subtab-switch .seg-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-cryptosub") === subtab);
  });
  document.getElementById("subpanel-crypto-digest")?.classList.toggle("hidden", subtab !== "digest");
  document.getElementById("subpanel-crypto-profiles")?.classList.toggle("hidden", subtab !== "profiles");
}

function renderCryptoDigestView() {
  const statusEl = document.getElementById("crypto-status-bar");
  const pillsEl = document.getElementById("crypto-filter-pills");
  const containerEl = document.getElementById("crypto-digest-container");
  if (!pillsEl || !containerEl) return;

  const digests = state.cryptoDigests || [];
  if (digests.length === 0) {
    if (statusEl) statusEl.textContent = "Actualización automática 11:00 y 21:00 UTC";
    pillsEl.innerHTML = "";
    containerEl.innerHTML = `
      <div class="empty-box">
        Aún no hay predicciones generadas.<br>
        Pulsa <strong>↻ Actualizar</strong> arriba para analizar las últimas señales de tus perfiles de X.
      </div>
    `;
    return;
  }

  const digest = digests[0];
  const sentimentMap = {
    alcista: { label: "🟢 Alcista", cls: "badge-success" },
    bajista: { label: "🔴 Bajista", cls: "badge-danger" },
    mixto: { label: "🟡 Mixto", cls: "badge-warning" },
    neutral: { label: "⚪ Neutral", cls: "badge-neutral" }
  };
  const sent = sentimentMap[digest.market_sentiment] || sentimentMap.neutral;

  if (statusEl) {
    const updatedLabel = formatRelativeScanTime(digest.updated_at || digest.created_at);
    statusEl.textContent = `Actualizado ${updatedLabel} · Auto 11:00 y 21:00 UTC · ${digest.posts_analyzed || 0} señales`;
  }

  const bullets = Array.isArray(digest.bullets) ? digest.bullets : [];
  const predictions = Array.isArray(digest.predictions) ? digest.predictions : [];
  const byProfile = Array.isArray(digest.by_profile) ? digest.by_profile : [];

  const availableGroups = ["all"];
  for (const p of predictions) {
    const grp = normalizeCryptoCategory(p.ticker);
    if (!availableGroups.includes(grp)) availableGroups.push(grp);
  }
  if (!availableGroups.includes(state.cryptoFilter)) {
    state.cryptoFilter = "all";
  }

  const filterLabels = { all: "Todas", BTC: "BTC", ETH: "ETH", Altcoins: "Altcoins", Macro: "Macro" };
  pillsEl.innerHTML = predictions.length > 0
    ? availableGroups
        .map((grp) => {
          const active = state.cryptoFilter === grp;
          return `<button type="button" class="filter-pill ${active ? "is-active" : ""}" data-crypto-filter="${escapeHtml(grp)}">${escapeHtml(filterLabels[grp] || grp)}</button>`;
        })
        .join("")
    : "";

  const filteredPredictions = state.cryptoFilter === "all"
    ? predictions
    : predictions.filter((p) => normalizeCryptoCategory(p.ticker) === state.cryptoFilter);

  const bulletsHtml = bullets.length > 0
    ? `<ul class="digest-bullets">${bullets
        .map((b) => {
          const formatted = escapeHtml(b).replace(/(^|\s)(@[A-Za-z0-9_]+)/g, '$1<strong>$2</strong>');
          return `<li>${formatted}</li>`;
        })
        .join("")}</ul>`
    : '<div class="item-meta">Sin síntesis disponible.</div>';

  const predictionsHtml = filteredPredictions.length > 0
    ? `
      <div class="soft-card">
        <div class="row-between" style="margin-bottom:8px;">
          <span class="micro-label">🔮 Predicciones próximas a acontecer</span>
          <span class="micro-label">${filteredPredictions.length} escenarios</span>
        </div>
        <div class="prediction-grid">
          ${filteredPredictions
            .map((p) => {
              const biasCls = p.bias === "alcista" ? "badge-success" : p.bias === "bajista" ? "badge-danger" : "badge-neutral";
              const biasLabel = p.bias === "alcista" ? "🟢 Alcista" : p.bias === "bajista" ? "🔴 Bajista" : "⚪ Neutral";
              const safeUrl = sanitizeUrl(p.source_url);
              const hasStatusUrl = safeUrl !== "#" && /\/status\/\d+/.test(safeUrl);
              const scenarioHtml = p.scenario
                ? `<div class="prediction-scenario">${escapeHtml(p.scenario)}</div>`
                : "";
              const catalystHtml = p.catalyst
                ? `<div class="prediction-catalyst">⚡ ${escapeHtml(p.catalyst)}</div>`
                : "";
              const invalidationHtml = p.invalidation
                ? `<div class="prediction-invalidation">🛡️ Invalidación: ${escapeHtml(p.invalidation)}</div>`
                : "";
              const authorsHtml = formatAuthorHandles(p.author_handle) || "@radar";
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
                  <div class="item-meta" style="margin-top:6px;">🎯 Niveles clave: <strong>${escapeHtml(p.target_or_levels || "—")}</strong></div>
                  ${catalystHtml}
                  ${invalidationHtml}
                  <div class="item-meta" style="font-size:11.5px; margin-top:7px;">
                    Respaldo: ${authorsHtml}
                    ${p.confidence ? ` · Confianza ${escapeHtml(p.confidence)}` : ""}
                    ${hasStatusUrl ? ` · <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">Fuente ↗</a>` : ""}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `
    : `<div class="empty-box">No hay predicciones en esta categoría ahora mismo.</div>`;

  const byProfileHtml = byProfile.length > 0
    ? `
      <details class="soft-card details-block">
        <summary>Sesgo por perfil seguido (${byProfile.length})</summary>
        <div class="list-stack" style="margin-top:10px;">
          ${byProfile
            .map((bp) => {
              const safeUrl = sanitizeUrl(bp.top_tweet_url);
              return `
                <div class="soft-card" style="background:var(--bg-elevated); padding:10px 12px;">
                  <div class="row-between">
                    <strong>@${escapeHtml(String(bp.handle || "").replace(/^@/, ""))}</strong>
                    ${safeUrl !== "#" ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:12px; color:var(--accent); text-decoration:none;">Perfil/Post ↗</a>` : ""}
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
        <span class="micro-label">${digest.posts_analyzed || 0} señales analizadas</span>
      </div>
      <div class="micro-label" style="margin-top:10px;">Qué se espera ahora en el mercado</div>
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
      text: `Profundiza en las predicciones Crypto actuales ("${digest.headline}"). Dame escenario alcista, escenario bajista, niveles de invalidación y catalizadores clave a vigilar ahora en BTC, ETH y altcoins.`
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
  loadCryptoLiveTicker();
  const [digRes, profRes] = await Promise.all([
    supabaseClient.from("crypto_daily_digests").select("*").order("updated_at", { ascending: false }).limit(1),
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
    btn.textContent = "Actualizando...";
  }
  if (containerEl && state.cryptoDigests.length === 0) {
    containerEl.innerHTML = '<div class="empty-box">Leyendo señales en X y generando predicciones con Gemini...</div>';
  }
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
    loadCryptoLiveTicker({ force: true });
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "refresh_crypto_x", timezone });
    state.cryptoFilter = "all";
    await loadCryptoX();
    if (Array.isArray(res.warnings) && res.warnings.length > 0) {
      showToast(`Predicciones actualizadas (${res.posts_analyzed || 0} señales). Aviso: ${res.warnings[0]}`);
    } else {
      showToast(`Predicciones actualizadas (${res.posts_analyzed || 0} señales analizadas).`);
    }
  } catch (err) {
    showToast(err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "↻ Actualizar";
    }
  }
}

export function initCrypto() {
  document.querySelectorAll("#crypto-subtab-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchCryptoSubtab(btn.getAttribute("data-cryptosub")));
  });

  document.getElementById("crypto-live-ticker")?.addEventListener("click", () => {
    loadCryptoLiveTicker({ force: true });
  });

  document.getElementById("refresh-crypto-x-btn")?.addEventListener("click", refreshCryptoXNow);
  document.getElementById("drawer-sync-cryptox-btn")?.addEventListener("click", () => {
    closeDrawer();
    refreshCryptoXNow();
  });

  document.getElementById("crypto-filter-pills")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-crypto-filter]");
    if (!pill) return;
    state.cryptoFilter = pill.getAttribute("data-crypto-filter") || "all";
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
