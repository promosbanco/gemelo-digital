// ============================================================================
// CHOLLOS MULTI-WEB (BÚSQUEDA 2 CAPAS INSTANTÁNEA + ALERTAS + GUARDADOS)
// ============================================================================

import { CONFIG, STORAGE_KEYS, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import { escapeHtml, formatDateTime, formatRelativeScanTime, sanitizeUrl } from "./utils.js";
import { closeModal, openModal, showToast } from "./ui.js";

function switchDealsSubtab(subtab) {
  state.currentDealsSubtab = subtab;
  document.querySelectorAll("#deals-subtab-switch .seg-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-dealsub") === subtab);
  });
  document.getElementById("subpanel-deals-explore")?.classList.toggle("hidden", subtab !== "explore");
  document.getElementById("subpanel-deals-alerts")?.classList.toggle("hidden", subtab !== "alerts");
}

function parseRadarMeta(row) {
  let category = row.category || "todas";
  let minTemp = row.min_temp ?? 100;
  const storeRaw = String(row.store || "");
  if (storeRaw.startsWith("chollometro:")) {
    const [catPart, tempPart] = storeRaw.replace("chollometro:", "").split("|");
    if (catPart && category === "todas") category = catPart;
    if (tempPart && !row.min_temp) minTemp = Number(tempPart) || 100;
  }
  const maxPrice = row.target_price !== null && Number(row.target_price) < 90000 ? Number(row.target_price) : null;
  return { category, minTemp, maxPrice };
}

function dealMatchesSourceFilter(deal, filter) {
  if (filter === "all") return true;
  const hay = `${deal.source_site || ""} ${deal.store || ""} ${deal.external_guid || ""}`.toLowerCase();
  if (filter === "tech") return /(xataka|applesfera|ofertaman|vidaextra|3djuegos)/.test(hay);
  return hay.includes(filter.toLowerCase());
}

function sortDeals(list, sortBy) {
  const arr = list.slice();
  if (sortBy === "price_asc") {
    return arr.sort((a, b) => (Number(a.price) || 999999) - (Number(b.price) || 999999));
  }
  if (sortBy === "temp_desc") {
    return arr.sort((a, b) => (Number(b.temperature) || 0) - (Number(a.temperature) || 0));
  }
  if (sortBy === "recent") {
    return arr.sort((a, b) => String(b.published_at || b.found_at || "").localeCompare(String(a.published_at || a.found_at || "")));
  }
  return arr;
}

function paintDealCardsList(deals, queryLabel = null) {
  const listEl = document.getElementById("deal-findings-list");
  if (!listEl) return;

  const base = state.currentDealSourceFilter === "saved"
    ? Object.values(state.savedDealMap)
    : (deals || []).filter((d) => dealMatchesSourceFilter(d, state.currentDealSourceFilter));
  const sorted = sortDeals(base, state.currentDealSort);

  if (!sorted || sorted.length === 0) {
    listEl.innerHTML = state.currentDealSourceFilter === "saved"
      ? '<div class="empty-box">No tienes chollos guardados. Pulsa ☆ en cualquier oferta.</div>'
      : queryLabel
      ? '<div class="empty-box">Sin coincidencias exactas hoy. Arriba tienes la recomendación de precio para crear tu alerta.</div>'
      : '<div class="empty-box">Sin ofertas en este filtro. Prueba «Todas» o pulsa <strong>↻ Actualizar</strong>.</div>';
    return;
  }

  const ratingLabels = { chollazo: "🔥 Chollazo", buen_precio: "👍 Buen precio", correcto: "⚖️ Correcto" };

  listEl.innerHTML = sorted
    .map((deal) => {
      const key = String(deal.external_guid || deal.url || deal.title);
      const isFav = Boolean(state.savedDealMap[key]);
      const temp = Number(deal.temperature || 0);
      const isChollo = /choll[oó]metro/i.test(String(deal.source_site || deal.store || ""));
      const topBadge = isChollo
        ? `<span class="badge ${temp >= 150 ? "badge-danger" : "badge-warning"}">🔥 ${temp}°</span>`
        : `<span class="badge badge-accent">${escapeHtml(deal.source_site || "Web")}</span>`;
      const priceLabel = deal.price_text || (deal.price ? `${deal.price} €` : "Ver oferta");
      const ratingKey = deal.deal_rating || (deal.is_hot ? "chollazo" : "buen_precio");
      const typicalHtml = deal.typical_price_est ? `<span class="price-strike">${escapeHtml(deal.typical_price_est)}</span>` : "";
      const imgHtml = deal.image_url
        ? `<img class="deal-thumb" src="${escapeHtml(sanitizeUrl(deal.image_url))}" alt="" loading="lazy" />`
        : "";

      return `
        <article class="item-card ${deal.is_hot ? "is-highlight" : ""}">
          <div class="deal-card-row">
            ${imgHtml}
            <div style="flex:1; min-width:0;">
              <div class="item-top">
                <h3 class="item-title">${escapeHtml(deal.title)}</h3>
                ${topBadge}
              </div>
              <div class="item-meta">
                <strong>${escapeHtml(priceLabel)}</strong>${typicalHtml}
                ${deal.store ? ` · ${escapeHtml(deal.store)}` : ""}
              </div>
              <div class="metrics-row" style="margin-top:6px;">
                <span class="badge badge-neutral">${escapeHtml(ratingLabels[ratingKey] || "Oferta")}</span>
                ${deal.category ? `<span class="badge badge-neutral">${escapeHtml(deal.category)}</span>` : ""}
              </div>
            </div>
          </div>
          ${deal.ai_verdict ? `<div class="ai-reason-box">${escapeHtml(deal.ai_verdict)}</div>` : ""}
          <div class="deal-card-actions">
            <div class="btn-group">
              <button class="ghost-pill-btn" type="button" data-action="toggle-fav-deal" data-key="${escapeHtml(key)}">${isFav ? "⭐ Guardado" : "☆ Guardar"}</button>
              <button class="ghost-pill-btn" type="button" data-action="watch-like-deal" data-title="${escapeHtml(deal.title)}">🔔 Vigilar</button>
            </div>
            <a class="btn btn-primary btn-sm" href="${escapeHtml(sanitizeUrl(deal.url))}" target="_blank" rel="noopener noreferrer">Ir ↗</a>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderDealFindings(deals, tips = [], marketSummary = "", suggestedMaxPrice = null, queryLabel = null) {
  state.currentRenderedDeals = Array.isArray(deals) ? deals : [];
  const marketCard = document.getElementById("deal-market-card");
  const marketSum = document.getElementById("deal-market-summary");
  const watchBtn = document.getElementById("deal-market-watch-btn");
  const tipsBox = document.getElementById("deal-tips-box");

  if (marketCard && marketSum && watchBtn) {
    if (marketSummary) {
      marketSum.textContent = marketSummary;
      marketCard.classList.remove("hidden");
      if (queryLabel) {
        state.lastSearchContext = { query: queryLabel, suggestedMaxPrice };
        watchBtn.textContent = suggestedMaxPrice
          ? `🔔 Vigilar «${queryLabel}» (≤ ${suggestedMaxPrice} €)`
          : `🔔 Vigilar «${queryLabel}»`;
        watchBtn.classList.remove("hidden");
      } else {
        state.lastSearchContext = null;
        watchBtn.classList.add("hidden");
      }
    } else {
      marketCard.classList.add("hidden");
      watchBtn.classList.add("hidden");
    }
  }

  if (tipsBox) {
    if (Array.isArray(tips) && tips.length > 0) {
      tipsBox.innerHTML = tips.map((t) => `• ${escapeHtml(t)}`).join("<br>");
      tipsBox.classList.remove("hidden");
    } else {
      tipsBox.classList.add("hidden");
    }
  }

  paintDealCardsList(state.currentRenderedDeals, queryLabel);
}

export async function runDealsSearch({ query = null, category = null, browseHot = false, forceLive = false, silent = false } = {}) {
  switchDealsSubtab("explore");
  const searchBtn = document.getElementById("instant-deal-btn");
  const refreshBtn = document.getElementById("refresh-deals-now-btn");
  const scanBtn = document.getElementById("scan-deals-btn");
  const listEl = document.getElementById("deal-findings-list");
  const statusEl = document.getElementById("deals-status-bar");

  if (searchBtn) searchBtn.disabled = true;
  if (refreshBtn) refreshBtn.disabled = true;
  if (scanBtn) scanBtn.disabled = true;
  if (listEl) listEl.innerHTML = '<div class="empty-box">Buscando ofertas...</div>';

  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
      mode: "scan_deals",
      ...(query ? { query } : {}),
      ...(category ? { category } : {}),
      ...(browseHot ? { browse_hot: true } : {}),
      ...(forceLive ? { force_live: true } : {})
    });
    state.lastDealsScanAt = Date.now();
    const srcCount = Array.isArray(res.sources_scanned) ? res.sources_scanned.length : 0;
    if (statusEl) {
      const modeTag = res.cache_only ? "Índice instantáneo" : "Barrido en vivo";
      const aiTag = res.ai_degraded ? " · Sin resumen IA" : "";
      statusEl.textContent = `${modeTag} · ${res.scanned_total || 0} ofertas en ${srcCount || 1} webs${aiTag}`;
    }
    renderDealFindings(
      res.deals || [],
      res.tips || [],
      res.market_summary || "",
      res.suggested_max_price || null,
      query || null
    );
    if (!silent) showToast(`${(res.deals || []).length} chollos encontrados.`);
    if (!query && !browseHot) await loadPrices();
  } catch (err) {
    if (listEl) listEl.innerHTML = `<div class="empty-box">${escapeHtml(err.message)}</div>`;
    if (!silent) showToast(err.message);
  } finally {
    if (searchBtn) searchBtn.disabled = false;
    if (refreshBtn) refreshBtn.disabled = false;
    if (scanBtn) scanBtn.disabled = false;
  }
}

export async function loadPrices() {
  if (!supabaseClient) return;
  const [radarRes, findingsRes] = await Promise.all([
    supabaseClient.from("price_radar").select("*").order("active", { ascending: false }).order("product_name", { ascending: true }),
    supabaseClient.from("deal_findings").select("*").order("found_at", { ascending: false }).limit(45)
  ]);

  const cachedDeals = !findingsRes.error ? (findingsRes.data || []) : [];
  const statusEl = document.getElementById("deals-status-bar");
  if (statusEl && state.lastDealsScanAt === 0) {
    const newest = cachedDeals[0]?.found_at;
    statusEl.textContent = newest
      ? `Último barrido: ${formatRelativeScanTime(newest)} · Cada 6h`
      : "Pulsa ↻ Actualizar para escanear";
  }

  const listEl = document.getElementById("deal-findings-list");
  if (cachedDeals.length > 0 && state.lastDealsScanAt === 0) {
    renderDealFindings(cachedDeals, [], "", null, null);
  } else if (cachedDeals.length === 0 && state.lastDealsScanAt === 0 && listEl) {
    listEl.innerHTML = '<div class="empty-box">Pulsa <strong>↻ Actualizar</strong> o elige una categoría arriba.</div>';
  }

  const data = radarRes.data || [];
  state.cachedRadars = data;
  const badge = document.getElementById("alerts-count-badge");
  if (badge) badge.textContent = String(data.filter((r) => r.active).length);

  const pricesListEl = document.getElementById("prices-list");
  if (!pricesListEl) return;
  if (radarRes.error) {
    pricesListEl.innerHTML = `<div class="empty-box">Error: ${escapeHtml(radarRes.error.message)}</div>`;
    return;
  }
  if (data.length === 0) {
    pricesListEl.innerHTML = '<div class="empty-box">Sin alertas guardadas. Busca un producto y pulsa 🔔 Vigilar.</div>';
    return;
  }

  pricesListEl.innerHTML = data
    .map((row) => {
      const meta = parseRadarMeta(row);
      return `
        <article class="item-card">
          <div class="item-top">
            <div>
              <h3 class="item-title">${escapeHtml(row.product_name)}</h3>
              <div class="item-meta">Tope: <strong>${meta.maxPrice ? `${meta.maxPrice} €` : "Sin límite"}</strong> · Último: ${row.last_price ? `${row.last_price} €` : "—"} · ${escapeHtml(formatDateTime(row.last_checked_at))}</div>
            </div>
            <span class="badge ${row.active ? "badge-accent" : "badge-warning"}">${row.active ? "Activa" : "Pausada"}</span>
          </div>
          <div class="deal-card-actions">
            <button class="ghost-pill-btn" type="button" data-action="scan-one-deal" data-query="${escapeHtml(row.product_name)}" data-cat="${escapeHtml(meta.category)}">Buscar ahora</button>
            <div class="btn-group">
              <button class="ghost-pill-btn" type="button" data-action="edit-price" data-id="${escapeHtml(row.id)}">Editar</button>
              <button class="ghost-pill-btn" type="button" data-action="toggle-price" data-id="${escapeHtml(row.id)}" data-active="${row.active}">${row.active ? "Pausar" : "Activar"}</button>
              <button class="ghost-pill-btn" type="button" data-action="delete-price" data-id="${escapeHtml(row.id)}">✕</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

export function openPriceWatchModal(existingWatch = null, prefill = null) {
  const meta = existingWatch ? parseRadarMeta(existingWatch) : null;
  const initName = existingWatch?.product_name || prefill?.product_name || "";
  const initCat = meta?.category || "todas";
  const initTemp = meta?.minTemp ?? 100;
  const initPrice = meta?.maxPrice ?? prefill?.target_price ?? "";

  openModal(
    existingWatch ? "Editar alerta de chollo" : "Vigilar producto",
    `
    <form id="modal-price-form" class="stack-form">
      <div class="field">
        <label for="m-price-name">Producto o búsqueda</label>
        <input id="m-price-name" type="text" required value="${escapeHtml(initName)}" placeholder="Ej. Garmin Forerunner 265, TV OLED" />
      </div>
      <div class="field-row">
        <div class="field">
          <label for="m-price-cat">Categoría</label>
          <select id="m-price-cat">
            ${[
              ["todas", "Todas"],
              ["electronica", "Electrónica"],
              ["telefonia", "Telefonía"],
              ["moda", "Deportes / Zapatillas"],
              ["videojuegos", "Gaming"],
              ["hogar", "Hogar"],
              ["viajes", "Viajes"]
            ]
              .map(([v, l]) => `<option value="${v}" ${initCat === v ? "selected" : ""}>${l}</option>`)
              .join("")}
          </select>
        </div>
        <div class="field">
          <label for="m-price-target">Precio máx (€)</label>
          <input id="m-price-target" type="number" step="1" min="1" value="${escapeHtml(String(initPrice))}" placeholder="Opcional" />
        </div>
      </div>
      <div class="field">
        <label for="m-price-temp">Temperatura mín. Chollómetro (°)</label>
        <input id="m-price-temp" type="number" min="0" step="25" value="${escapeHtml(String(initTemp))}" />
      </div>
      <button class="btn btn-primary btn-block" type="submit">${existingWatch ? "Guardar cambios" : "Empezar a vigilar"}</button>
    </form>
    `
  );

  document.getElementById("modal-price-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const rawTarget = document.getElementById("m-price-target").value.trim();
    const productName = document.getElementById("m-price-name").value.trim();
    const cat = document.getElementById("m-price-cat").value;
    const minTemp = Number(document.getElementById("m-price-temp").value) || 100;
    const targetPrice = rawTarget ? Number(rawTarget) : null;

    try {
      if (existingWatch) {
        const { error } = await supabaseClient
          .from("price_radar")
          .update({
            product_name: productName,
            category: cat,
            min_temp: minTemp,
            target_price: targetPrice ?? 99999,
            store: `chollometro:${cat}|${minTemp}`
          })
          .eq("id", existingWatch.id);
        if (error) throw error;
      } else {
        await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
          mode: "save_price_watch",
          product_name: productName,
          category: cat,
          min_temp: minTemp,
          target_price: targetPrice
        });
      }
      closeModal();
      showToast("Alerta guardada.");
      await loadPrices();
    } catch (err) {
      showToast(err.message);
    }
  });
}

export function initDeals() {
  document.querySelectorAll("#deals-subtab-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchDealsSubtab(btn.getAttribute("data-dealsub")));
  });

  document.getElementById("instant-deal-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = document.getElementById("instant-deal-input")?.value.trim();
    if (!q) return;
    document.querySelectorAll("#deal-browse-pills .filter-pill").forEach((el) => el.classList.remove("is-active"));
    await runDealsSearch({ query: q });
  });

  document.getElementById("refresh-deals-now-btn")?.addEventListener("click", () => {
    runDealsSearch({ category: "todas", browseHot: true, forceLive: true });
  });

  document.getElementById("scan-deals-btn")?.addEventListener("click", () => {
    runDealsSearch({ forceLive: true });
  });

  document.getElementById("deal-market-watch-btn")?.addEventListener("click", () => {
    if (!state.lastSearchContext?.query) return;
    openPriceWatchModal(null, {
      product_name: state.lastSearchContext.query,
      target_price: state.lastSearchContext.suggestedMaxPrice
    });
  });

  document.getElementById("deal-browse-pills")?.addEventListener("click", async (ev) => {
    const pill = ev.target.closest(".filter-pill");
    if (!pill) return;
    document.querySelectorAll("#deal-browse-pills .filter-pill").forEach((el) => el.classList.toggle("is-active", el === pill));
    const q = pill.getAttribute("data-browse-query");
    const cat = pill.getAttribute("data-browse-cat");
    if (q) {
      document.getElementById("instant-deal-input").value = q;
      await runDealsSearch({ query: q });
    } else if (cat) {
      await runDealsSearch({ category: cat, browseHot: true });
    }
  });

  document.getElementById("deal-source-pills")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-source]");
    if (!pill) return;
    state.currentDealSourceFilter = pill.getAttribute("data-source") || "all";
    document.querySelectorAll("#deal-source-pills .filter-pill").forEach((el) => el.classList.toggle("is-active", el === pill));
    paintDealCardsList(state.currentRenderedDeals, state.lastSearchContext?.query || null);
  });

  document.getElementById("deal-sort-select")?.addEventListener("change", (ev) => {
    state.currentDealSort = ev.target.value || "relevance";
    paintDealCardsList(state.currentRenderedDeals, state.lastSearchContext?.query || null);
  });

  document.getElementById("deal-findings-list")?.addEventListener("click", (ev) => {
    const favBtn = ev.target.closest("button[data-action='toggle-fav-deal']");
    if (favBtn) {
      const key = favBtn.getAttribute("data-key");
      if (state.savedDealMap[key]) {
        delete state.savedDealMap[key];
        showToast("Quitado de guardados.");
      } else {
        const hit = state.currentRenderedDeals.find((d) => String(d.external_guid || d.url || d.title) === key);
        if (hit) {
          state.savedDealMap[key] = hit;
          showToast("Guardado en ⭐ Guardados.");
        }
      }
      try {
        window.localStorage.setItem(STORAGE_KEYS.SAVED_DEALS, JSON.stringify(state.savedDealMap));
      } catch {}
      paintDealCardsList(state.currentRenderedDeals, state.lastSearchContext?.query || null);
      return;
    }

    const watchBtn = ev.target.closest("button[data-action='watch-like-deal']");
    if (watchBtn) {
      const rawTitle = watchBtn.getAttribute("data-title") || "";
      const shortQuery = rawTitle.split(/[:\-–|,(]/)[0].trim().split(/\s+/).slice(0, 4).join(" ");
      openPriceWatchModal(null, { product_name: shortQuery });
    }
  });

  document.getElementById("prices-list")?.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const act = btn.getAttribute("data-action");
    if (act === "scan-one-deal") {
      await runDealsSearch({ query: btn.getAttribute("data-query"), category: btn.getAttribute("data-cat") });
    } else if (act === "edit-price") {
      const w = state.cachedRadars.find((r) => r.id === id);
      if (w) openPriceWatchModal(w, null);
    } else if (act === "toggle-price") {
      const cur = btn.getAttribute("data-active") === "true";
      await supabaseClient.from("price_radar").update({ active: !cur }).eq("id", id);
      await loadPrices();
    } else if (act === "delete-price") {
      await supabaseClient.from("price_radar").delete().eq("id", id);
      await loadPrices();
    }
  });
}
