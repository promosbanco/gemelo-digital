// ============================================================================
// ALERTAS PERSONALIZADAS DE PRODUCTO MULTI-WEB (IDEALO, AMAZON, MEDIAMARKT, PCCOMPONENTES...)
// ============================================================================

import { CONFIG, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import { escapeHtml, formatRelativeScanTime, sanitizeUrl } from "./utils.js";
import { closeModal, openModal, showToast } from "./ui.js";

function parseMaxPrice(row) {
  return row.target_price !== null && row.target_price !== undefined && Number(row.target_price) < 90000
    ? Number(row.target_price)
    : null;
}

function renderOfferRow(offer, maxPrice) {
  const priceNum = offer.price !== null && offer.price !== undefined ? Number(offer.price) : null;
  const priceLabel = offer.price_text || (priceNum ? `${priceNum} €` : "Ver oferta");
  const underTarget = Boolean(maxPrice && priceNum && priceNum <= maxPrice);
  const temp = Number(offer.temperature) || 0;
  const isChollometro = String(offer.url || "").includes("chollometro.com");
  const imgHtml = offer.image_url
    ? `<img class="alert-offer-thumb" src="${escapeHtml(sanitizeUrl(offer.image_url))}" alt="" loading="lazy" />`
    : "";

  return `
    <a class="alert-offer-row ${underTarget ? "is-target-hit" : ""}" href="${escapeHtml(sanitizeUrl(offer.url))}" target="_blank" rel="noopener noreferrer">
      ${imgHtml}
      <div style="flex:1; min-width:0;">
        <div class="alert-offer-title">${escapeHtml(offer.title)}</div>
        <div class="alert-offer-meta">
          ${isChollometro ? '<span class="badge badge-success">Chollómetro</span>' : ""}
          <span class="badge badge-neutral">${escapeHtml(offer.store || offer.source_site || "Tienda")}</span>
          ${temp > 0 ? `<span class="badge ${temp >= 200 ? "badge-warning" : "badge-accent"}">🔥 ${temp}°</span>` : ""}
          ${underTarget ? '<span class="badge badge-success">En objetivo</span>' : ""}
        </div>
        ${offer.ai_verdict ? `<div class="alert-offer-verdict">${escapeHtml(offer.ai_verdict)}</div>` : ""}
      </div>
      <div class="alert-offer-price">
        <strong>${escapeHtml(priceLabel)}</strong>
        <span>Ver ↗</span>
      </div>
    </a>
  `;
}

function renderAlertsList() {
  const listEl = document.getElementById("prices-list");
  if (!listEl) return;

  const radars = state.cachedRadars || [];
  if (radars.length === 0) {
    listEl.innerHTML = `
      <div class="empty-box">
        Aún no vigilas ningún producto.<br>
        Escribe arriba uno concreto (ej. <strong>Televisión 65 pulgadas LG</strong>) y lo buscaré en todas las webs.
      </div>
    `;
    return;
  }

  listEl.innerHTML = radars
    .map((row) => {
      const maxPrice = parseMaxPrice(row);
      const offers = (state.cachedFindingsByRadar[row.id] || [])
        .slice()
        .sort((a, b) => (Number(a.price) || 999999) - (Number(b.price) || 999999))
        .slice(0, 6);
      const bestOfferPrice = offers[0]?.price ? Number(offers[0].price) : (row.last_price ? Number(row.last_price) : null);
      const hitTarget = Boolean(maxPrice && bestOfferPrice && bestOfferPrice <= maxPrice);

      const offersHtml = offers.length > 0
        ? `<div class="alert-offers-list">${offers.map((o) => renderOfferRow(o, maxPrice)).join("")}</div>`
        : `<div class="item-meta" style="margin-top:8px;">Pulsa <strong>🔍 Buscar en Chollómetro y tiendas</strong> para ver precios actuales.</div>`;

      return `
        <article class="item-card ${hitTarget ? "is-highlight" : ""}">
          <div class="item-top">
            <div style="min-width:0; flex:1;">
              <h3 class="item-title">${escapeHtml(row.product_name)}</h3>
              <div class="item-meta">
                Tope: <strong>${maxPrice ? `${maxPrice} €` : "Sin tope"}</strong>
                ${bestOfferPrice ? ` · Mejor hoy: <strong>${bestOfferPrice} €</strong>` : ""}
                · ${escapeHtml(formatRelativeScanTime(row.last_checked_at))}
              </div>
            </div>
            <span class="badge ${hitTarget ? "badge-success" : row.active ? "badge-accent" : "badge-warning"}">
              ${hitTarget ? "🎯 En precio" : row.active ? "Activa" : "Pausada"}
            </span>
          </div>

          <div class="deal-card-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="scan-one-deal" data-id="${escapeHtml(row.id)}">🔍 Buscar en Chollómetro y tiendas</button>
            <div class="btn-group">
              <button class="ghost-pill-btn" type="button" data-action="edit-price" data-id="${escapeHtml(row.id)}">Editar</button>
              <button class="ghost-pill-btn" type="button" data-action="toggle-price" data-id="${escapeHtml(row.id)}" data-active="${row.active}">${row.active ? "Pausar" : "Activar"}</button>
              <button class="ghost-pill-btn" type="button" data-action="delete-price" data-id="${escapeHtml(row.id)}">✕</button>
            </div>
          </div>

          ${offersHtml}
        </article>
      `;
    })
    .join("");
}

export async function loadPrices() {
  if (!supabaseClient) return;
  const [radarRes, findingsRes] = await Promise.all([
    supabaseClient.from("price_radar").select("*").order("active", { ascending: false }).order("product_name", { ascending: true }),
    supabaseClient.from("deal_findings").select("*").not("radar_id", "is", null).order("price", { ascending: true }).limit(80)
  ]);

  if (radarRes.error) {
    const listEl = document.getElementById("prices-list");
    if (listEl) listEl.innerHTML = `<div class="empty-box">Error: ${escapeHtml(radarRes.error.message)}</div>`;
    return;
  }

  const radars = radarRes.data || [];
  state.cachedRadars = radars;

  const grouped = {};
  if (!findingsRes.error) {
    for (const f of findingsRes.data || []) {
      const rid = f.radar_id;
      if (!rid) continue;
      if (!grouped[rid]) grouped[rid] = [];
      grouped[rid].push(f);
    }
  }
  state.cachedFindingsByRadar = grouped;

  const statusEl = document.getElementById("deals-status-bar");
  if (statusEl && state.lastDealsScanAt === 0) {
    const checkedTimes = radars.map((r) => r.last_checked_at).filter(Boolean).sort().reverse();
    statusEl.textContent = checkedTimes[0]
      ? `Último rastreo: ${formatRelativeScanTime(checkedTimes[0])} · Chollómetro + Idealo + Kelkoo`
      : "Chollómetro (verificado) + Idealo y Kelkoo";
  }

  renderAlertsList();
}

export async function scanAlertNow(watch = null) {
  const scanAllBtn = document.getElementById("scan-deals-btn");
  const statusEl = document.getElementById("deals-status-bar");
  const marketCard = document.getElementById("deal-market-card");
  const marketSum = document.getElementById("deal-market-summary");
  const marketBest = document.getElementById("deal-market-best");

  if (scanAllBtn) scanAllBtn.disabled = true;
  if (statusEl) {
    statusEl.textContent = watch
      ? `Buscando «${watch.product_name}» en todas las webs...`
      : "Escaneando todas tus alertas en todas las webs...";
  }

  try {
    const payload = watch
      ? {
          mode: "scan_deals",
          query: watch.product_name,
          radar_id: watch.id,
          max_price: parseMaxPrice(watch)
        }
      : { mode: "scan_deals" };

    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, payload);
    state.lastDealsScanAt = Date.now();
    const offers = res.deals || [];
    const sourcesCount = Array.isArray(res.sources_scanned) ? res.sources_scanned.length : 0;

    if (statusEl) {
      statusEl.textContent = `${offers.length} ofertas encontradas en ${sourcesCount || 3} buscadores/tiendas`;
    }

    if (marketCard && marketSum && marketBest) {
      if (res.market_summary) {
        marketSum.textContent = res.market_summary;
        const minOffer = offers.find((o) => o.price > 0);
        if (minOffer?.price_text) {
          marketBest.textContent = `Desde ${minOffer.price_text}`;
          marketBest.classList.remove("hidden");
        } else {
          marketBest.classList.add("hidden");
        }
        marketCard.classList.remove("hidden");
      } else {
        marketCard.classList.add("hidden");
      }
    }

    await loadPrices();
    showToast(`${offers.length} ofertas actualizadas.`);
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message;
    showToast(err.message);
  } finally {
    if (scanAllBtn) scanAllBtn.disabled = false;
  }
}

export function openPriceWatchModal(existingWatch = null, prefill = null) {
  const initName = existingWatch?.product_name || prefill?.product_name || "";
  const initPrice = existingWatch ? (parseMaxPrice(existingWatch) ?? "") : (prefill?.target_price ?? "");

  openModal(
    existingWatch ? "Editar alerta de producto" : "Vigilar producto en todas las webs",
    `
    <form id="modal-price-form" class="stack-form">
      <div class="field">
        <label for="m-price-name">Producto exacto</label>
        <input id="m-price-name" type="text" required value="${escapeHtml(initName)}" placeholder="Ej. Televisión 65 pulgadas LG, Garmin Forerunner 265" />
      </div>
      <div class="field">
        <label for="m-price-target">Precio máximo objetivo (€, opcional)</label>
        <input id="m-price-target" type="number" step="1" min="1" value="${escapeHtml(String(initPrice))}" placeholder="Ej. 750" />
      </div>
      <button class="btn btn-primary btn-block" type="submit">${existingWatch ? "Guardar y buscar" : "Crear alerta y buscar"}</button>
    </form>
    `
  );

  document.getElementById("modal-price-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const productName = document.getElementById("m-price-name").value.trim();
    const rawTarget = document.getElementById("m-price-target").value.trim();
    const targetPrice = rawTarget ? Number(rawTarget) : null;
    if (!productName) return;

    try {
      let savedWatch = existingWatch;
      if (existingWatch) {
        const { data, error } = await supabaseClient
          .from("price_radar")
          .update({
            product_name: productName,
            category: "producto",
            min_temp: 0,
            target_price: targetPrice ?? 99999,
            store: "multiweb"
          })
          .eq("id", existingWatch.id)
          .select("*")
          .single();
        if (error) throw error;
        savedWatch = data;
      } else {
        const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
          mode: "save_price_watch",
          product_name: productName,
          target_price: targetPrice
        });
        savedWatch = res.record;
      }
      closeModal();
      showToast("Buscando en todas las webs...");
      await scanAlertNow(savedWatch);
    } catch (err) {
      showToast(err.message);
    }
  });
}

export function initDeals() {
  document.getElementById("add-alert-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nameInput = document.getElementById("alert-product-input");
    const maxInput = document.getElementById("alert-max-input");
    const btn = document.getElementById("add-alert-btn");
    const productName = nameInput?.value.trim();
    const rawMax = maxInput?.value.trim();
    const targetPrice = rawMax ? Number(rawMax) : null;
    if (!productName) return;

    if (btn) btn.disabled = true;
    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "save_price_watch",
        product_name: productName,
        target_price: targetPrice
      });
      if (nameInput) nameInput.value = "";
      if (maxInput) maxInput.value = "";
      showToast(`Vigilando «${productName}». Buscando precios...`);
      await scanAlertNow(res.record);
    } catch (err) {
      showToast(err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById("scan-deals-btn")?.addEventListener("click", () => {
    scanAlertNow(null);
  });

  document.getElementById("prices-list")?.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const act = btn.getAttribute("data-action");
    const watch = state.cachedRadars.find((r) => r.id === id);

    if (act === "scan-one-deal" && watch) {
      btn.disabled = true;
      btn.textContent = "Buscando...";
      await scanAlertNow(watch);
    } else if (act === "edit-price" && watch) {
      openPriceWatchModal(watch, null);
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
