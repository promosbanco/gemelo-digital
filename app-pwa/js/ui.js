// ============================================================================
// UI BASE: TOAST, MODALES, DRAWER, TEMA, NAVEGACIÓN, MEMORIA, HÁBITOS, DIAGNÓSTICO
// ============================================================================

import { CONFIG, STORAGE_KEYS, TAB_TITLES, state } from "./config.js";
import {
  callEdgeFunction,
  clearCompactRefreshBackup,
  logoutUser,
  setAuthenticatedUI,
  subscribeOrManagePush,
  supabaseClient
} from "./auth.js";
import { escapeHtml, getLocalYmd, renderRichMarkdown } from "./utils.js";

let toastTimer = null;

const NEW_CHAT_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const PLUS_SVG = `
  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2">
    <path d="M12 5v14M5 12h14" stroke-linecap="round" />
  </svg>
`;

export function showToast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add("hidden");
  }, 3600);
}

export function openModal(title, htmlContent) {
  const backdrop = document.getElementById("modal-backdrop");
  const titleEl = document.getElementById("modal-title");
  const bodyEl = document.getElementById("modal-body");
  if (!backdrop || !titleEl || !bodyEl) return;
  bodyEl.onclick = null;
  bodyEl.onsubmit = null;
  titleEl.textContent = title;
  bodyEl.innerHTML = htmlContent;
  backdrop.classList.remove("hidden");
}

export function closeModal() {
  const backdrop = document.getElementById("modal-backdrop");
  const bodyEl = document.getElementById("modal-body");
  if (!backdrop || !bodyEl) return;
  backdrop.classList.add("hidden");
  bodyEl.onclick = null;
  bodyEl.onsubmit = null;
  bodyEl.innerHTML = "";
}

export function openDrawer() {
  const backdrop = document.getElementById("drawer-backdrop");
  if (backdrop) {
    backdrop.classList.remove("hidden");
    backdrop.setAttribute("aria-hidden", "false");
  }
}

export function closeDrawer() {
  const backdrop = document.getElementById("drawer-backdrop");
  if (backdrop) {
    backdrop.classList.add("hidden");
    backdrop.setAttribute("aria-hidden", "true");
  }
}

export function applyTheme(theme) {
  const resolved = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", resolved);
  const meta = document.getElementById("meta-theme-color");
  if (meta) meta.setAttribute("content", resolved === "dark" ? "#131314" : "#ffffff");
  const themeBtn = document.getElementById("theme-toggle-btn");
  if (themeBtn) {
    themeBtn.textContent = resolved === "dark" ? "☀️ Cambiar a tema claro" : "🌙 Cambiar a tema oscuro";
  }
}

export function applyModelMode(mode) {
  const valid = ["auto", "fast", "pro"].includes(mode) ? mode : "auto";
  state.currentModelMode = valid;
  const labels = { auto: "Auto", fast: "Rápido", pro: "Pro" };
  const lbl = document.getElementById("model-picker-label");
  const menu = document.getElementById("model-picker-menu");
  if (lbl) lbl.textContent = labels[valid];
  if (menu) {
    menu.querySelectorAll(".model-opt").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.getAttribute("data-model") === valid);
    });
  }
  try {
    window.localStorage.setItem(STORAGE_KEYS.MODEL_MODE, valid);
  } catch {
    // Ignore
  }
}

export function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== `tab-${tabName}`);
  });
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-tab") === tabName);
  });

  const topbarTitle = document.getElementById("topbar-title");
  const modelWrap = document.getElementById("model-picker-wrap");
  const chatComposer = document.getElementById("chat-composer");
  const primaryBtn = document.getElementById("topbar-primary-btn");
  const mainScroll = document.getElementById("main-scroll");

  if (topbarTitle) topbarTitle.textContent = TAB_TITLES[tabName] || "Gemelo";
  if (modelWrap) modelWrap.classList.toggle("hidden", tabName !== "voice");
  if (chatComposer) chatComposer.classList.toggle("hidden", tabName !== "voice");
  if (primaryBtn) {
    primaryBtn.innerHTML = tabName === "voice" ? NEW_CHAT_SVG : PLUS_SVG;
    primaryBtn.title = tabName === "voice" ? "Nuevo chat" : "Añadir";
  }
  if (mainScroll) mainScroll.scrollTop = 0;

  if (state.hooks.onTabActivated) {
    state.hooks.onTabActivated(tabName);
  }
}

export function computeHabitStreak(habitId) {
  const set = new Set(
    (state.cachedHabitLogs || [])
      .filter((l) => l.habit_id === habitId && l.completed)
      .map((l) => l.log_date)
  );
  let streak = 0;
  const todayYmd = getLocalYmd();
  let offset = set.has(todayYmd) ? 0 : 1;
  while (offset < 45) {
    const ymd = getLocalYmd(new Date(Date.now() - offset * 24 * 3600 * 1000));
    if (!set.has(ymd)) break;
    streak += 1;
    offset += 1;
  }
  return { streak, doneDates: set };
}

export async function toggleHabitForToday(habitId, markDone) {
  if (!supabaseClient || !habitId) return;
  const todayYmd = getLocalYmd();
  if (markDone) {
    const { error } = await supabaseClient
      .from("habit_logs")
      .upsert({ habit_id: habitId, log_date: todayYmd, completed: true }, { onConflict: "habit_id,log_date" });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    showToast("Hábito registrado hoy.");
  } else {
    const { error } = await supabaseClient
      .from("habit_logs")
      .delete()
      .eq("habit_id", habitId)
      .eq("log_date", todayYmd);
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
  }
  await loadHabitsAndMemory();
}

export function renderCompactHabitsStrip() {
  const strip = document.getElementById("habits-compact-strip");
  if (!strip) return;
  if (!state.cachedHabits || state.cachedHabits.length === 0) {
    strip.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }
  const todayYmd = getLocalYmd();
  const doneSet = new Set(
    (state.cachedHabitLogs || [])
      .filter((l) => l.log_date === todayYmd && l.completed)
      .map((l) => l.habit_id)
  );
  strip.classList.remove("hidden");
  strip.innerHTML = state.cachedHabits
    .map((h) => {
      const done = doneSet.has(h.id);
      return `<button type="button" class="habit-chip ${done ? "is-done" : ""}" data-habit-id="${escapeHtml(h.id)}" data-done="${done ? "1" : "0"}">${done ? "✓ " : ""}${escapeHtml(h.icon || "✅")} ${escapeHtml(h.name)}</button>`;
    })
    .join("");
}

export async function loadHabitsAndMemory() {
  if (!supabaseClient) return;
  const lookbackYmd = getLocalYmd(new Date(Date.now() - 40 * 24 * 3600 * 1000));
  const [habRes, logRes, memRes] = await Promise.all([
    supabaseClient.from("habits").select("*").eq("active", true).order("sort_order", { ascending: true }),
    supabaseClient.from("habit_logs").select("*").gte("log_date", lookbackYmd).order("log_date", { ascending: false }),
    supabaseClient.from("twin_memory").select("*").order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(80)
  ]);

  if (!habRes.error) state.cachedHabits = habRes.data || [];
  if (!logRes.error) state.cachedHabitLogs = logRes.data || [];
  if (!memRes.error) state.cachedMemories = memRes.data || [];
  renderCompactHabitsStrip();
}

export function openMemoryManagerModal() {
  const renderList = (filterText = "") => {
    const q = filterText.trim().toLowerCase();
    const list = (state.cachedMemories || []).filter(
      (m) =>
        !q ||
        String(m.topic || "").toLowerCase().includes(q) ||
        String(m.content || "").toLowerCase().includes(q) ||
        String(m.category || "").toLowerCase().includes(q)
    );
    if (list.length === 0) {
      return '<div class="empty-box">Sin recuerdos guardados. Añade uno o dile a Gemini «recuerda que...».</div>';
    }
    return list
      .map(
        (m) => `
      <div class="soft-card ${m.pinned ? "is-accent" : ""}">
        <div class="item-top">
          <div style="min-width:0; flex:1;">
            <strong class="item-title">${m.pinned ? "📌 " : ""}${escapeHtml(m.topic)}</strong>
            <div class="item-meta">${escapeHtml(m.content)}</div>
          </div>
          <div class="btn-group">
            <button class="icon-soft-btn" type="button" data-mem-action="pin" data-id="${escapeHtml(m.id)}" data-pinned="${m.pinned ? "1" : "0"}" title="Fijar">${m.pinned ? "📌" : "📍"}</button>
            <button class="icon-soft-btn" type="button" data-mem-action="del" data-id="${escapeHtml(m.id)}" title="Borrar">✕</button>
          </div>
        </div>
      </div>`
      )
      .join("");
  };

  openModal(
    "Memoria del Gemelo",
    `
    <div class="stack-form">
      <form id="modal-mem-quick-form" class="soft-card stack-form">
        <div class="field-row">
          <div class="field"><input id="m-mem-topic" type="text" required placeholder="Tema (ej. Talla zapatillas)" /></div>
          <div class="field" style="flex:0 0 110px;">
            <select id="m-mem-cat">
              <option value="personal">Personal</option>
              <option value="running">Running</option>
              <option value="salud">Salud</option>
              <option value="familia">Familia</option>
              <option value="finanzas">Finanzas</option>
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field"><input id="m-mem-content" type="text" required placeholder="Detalle que Gemini recordará siempre..." /></div>
          <button class="btn btn-primary btn-sm" type="submit">Guardar</button>
        </div>
      </form>
      <div class="field"><input id="m-mem-filter" type="search" placeholder="Filtrar memoria..." /></div>
      <div id="m-mem-list" class="list-stack">${renderList("")}</div>
    </div>
    `
  );

  const listEl = document.getElementById("m-mem-list");
  const filterEl = document.getElementById("m-mem-filter");
  filterEl.addEventListener("input", () => {
    listEl.innerHTML = renderList(filterEl.value);
  });
  document.getElementById("modal-mem-quick-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const topic = document.getElementById("m-mem-topic").value.trim();
    const content = document.getElementById("m-mem-content").value.trim();
    const category = document.getElementById("m-mem-cat").value;
    if (!topic || !content) return;
    const { error } = await supabaseClient.from("twin_memory").insert({ topic, content, category, pinned: false });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    document.getElementById("m-mem-topic").value = "";
    document.getElementById("m-mem-content").value = "";
    await loadHabitsAndMemory();
    listEl.innerHTML = renderList(filterEl.value);
    showToast("Guardado en memoria.");
  });
  listEl.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-mem-action]");
    if (!btn) return;
    const id = btn.getAttribute("data-id");
    if (btn.getAttribute("data-mem-action") === "pin") {
      const pinned = btn.getAttribute("data-pinned") === "1";
      await supabaseClient.from("twin_memory").update({ pinned: !pinned }).eq("id", id);
    } else {
      await supabaseClient.from("twin_memory").delete().eq("id", id);
    }
    await loadHabitsAndMemory();
    listEl.innerHTML = renderList(filterEl.value);
  });
}

export function openHabitsManagerModal() {
  const renderHabits = () => {
    if (!state.cachedHabits || state.cachedHabits.length === 0) {
      return '<div class="empty-box">No tienes hábitos aún. Añade el primero arriba.</div>';
    }
    const todayYmd = getLocalYmd();
    return state.cachedHabits
      .map((h) => {
        const { streak, doneDates } = computeHabitStreak(h.id);
        const done = doneDates.has(todayYmd);
        return `
          <div class="soft-card ${done ? "is-accent" : ""}">
            <div class="item-top">
              <div>
                <strong class="item-title">${escapeHtml(h.icon || "✅")} ${escapeHtml(h.name)}</strong>
                <div class="item-meta">Meta ${h.target_per_week || 7}/sem · Racha 🔥 ${streak}d</div>
              </div>
              <div class="btn-group">
                <button class="btn ${done ? "btn-primary" : "btn-secondary"} btn-sm" type="button" data-hab-act="toggle" data-id="${escapeHtml(h.id)}" data-done="${done ? "1" : "0"}">${done ? "✓ Hoy" : "Marcar"}</button>
                <button class="icon-soft-btn" type="button" data-hab-act="del" data-id="${escapeHtml(h.id)}">✕</button>
              </div>
            </div>
          </div>`;
      })
      .join("");
  };

  openModal(
    "Hábitos diarios",
    `
    <div class="stack-form">
      <form id="m-hab-form" class="inline-quick-form">
        <input id="m-hab-icon" type="text" value="✅" style="max-width:34px; text-align:center;" />
        <input id="m-hab-name" type="text" required placeholder="Nuevo hábito (ej. Leer 20m)..." />
        <button class="btn btn-primary btn-sm" type="submit">+</button>
      </form>
      <div id="m-hab-list" class="list-stack">${renderHabits()}</div>
    </div>
    `
  );

  const listEl = document.getElementById("m-hab-list");
  document.getElementById("m-hab-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const name = document.getElementById("m-hab-name").value.trim();
    const icon = document.getElementById("m-hab-icon").value.trim() || "✅";
    if (!name) return;
    await supabaseClient.from("habits").insert({ name, icon, target_per_week: 7, active: true });
    document.getElementById("m-hab-name").value = "";
    await loadHabitsAndMemory();
    listEl.innerHTML = renderHabits();
  });
  listEl.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-hab-act]");
    if (!btn) return;
    const id = btn.getAttribute("data-id");
    if (btn.getAttribute("data-hab-act") === "toggle") {
      await toggleHabitForToday(id, btn.getAttribute("data-done") !== "1");
    } else {
      await supabaseClient.from("habits").update({ active: false }).eq("id", id);
      await loadHabitsAndMemory();
    }
    listEl.innerHTML = renderHabits();
  });
}

export function openGlobalSearchModal() {
  openModal(
    "Buscar en tu Gemelo",
    `
    <form id="m-search-form" class="search-pill-bar">
      <input id="m-search-input" type="search" required placeholder="Eventos, tareas, memoria, chollos, carreras..." />
      <button class="btn btn-primary btn-sm" type="submit">Buscar</button>
    </form>
    <div id="m-search-results" class="list-stack">
      <div class="empty-box">Escribe al menos 2 letras para buscar en toda tu información.</div>
    </div>
    `
  );
  const input = document.getElementById("m-search-input");
  const resultsEl = document.getElementById("m-search-results");
  setTimeout(() => input?.focus(), 60);

  document.getElementById("m-search-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = input.value.trim();
    if (q.length < 2) return;
    resultsEl.innerHTML = '<div class="empty-box">Buscando...</div>';
    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "global_search", query: q });
      const items = res.results || [];
      if (items.length === 0) {
        resultsEl.innerHTML = `<div class="empty-box">Sin resultados para «${escapeHtml(q)}».</div>`;
        return;
      }
      resultsEl.innerHTML = items
        .map(
          (it) => `
        <button type="button" class="soft-card item-card is-clickable" style="text-align:left; border:none;" data-jump-tab="${escapeHtml(it.tab || "voice")}">
          <div class="item-top">
            <strong class="item-title">${escapeHtml(it.title)}</strong>
            <span class="badge badge-accent">${escapeHtml(it.kind)}</span>
          </div>
          ${it.subtitle ? `<div class="item-meta">${escapeHtml(it.subtitle)}</div>` : ""}
        </button>`
        )
        .join("");
    } catch (err) {
      resultsEl.innerHTML = `<div class="empty-box">${escapeHtml(err.message)}</div>`;
    }
  });

  resultsEl.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-jump-tab]");
    if (!btn) return;
    closeModal();
    switchTab(btn.getAttribute("data-jump-tab"));
  });
}

export async function openDailyBriefingModal() {
  openModal("Briefing de hoy", '<div class="empty-box">Generando resumen con Gemini...</div>');
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "daily_briefing", timezone });
    document.getElementById("modal-body").innerHTML = `
      <div class="soft-card msg-reply-text">
        ${renderRichMarkdown(res.briefing_markdown || res.headline || "Sin novedades hoy.")}
      </div>
    `;
  } catch (err) {
    document.getElementById("modal-body").innerHTML = `<div class="empty-box">${escapeHtml(err.message)}</div>`;
  }
}

export async function openDiagnosticsModal() {
  openModal(
    `Diagnóstico · Gemelo ${CONFIG.PWA_VERSION}`,
    '<div class="empty-box">Comprobando Edge Functions, tablas SQL, Strava, Google y X...</div>'
  );
  let pushActive = false;
  try {
    const reg = await navigator.serviceWorker?.ready;
    pushActive = Boolean(await reg?.pushManager?.getSubscription());
  } catch {
    pushActive = false;
  }

  let st = {
    ok: false,
    version: "Error",
    google_cal_v2: false,
    gmail_v3: false,
    has_deal_findings_table: false,
    has_v3_tables: false,
    has_v4_tables: false,
    has_strava_config: false,
    has_intervals_config: false,
    has_apify_config: false
  };
  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "health" });
    st = { ...st, ...res, ok: true };
  } catch (err) {
    st.version = String(err?.message || "Error de conexión");
  }

  const row = (label, ok, detail, optional = false) => `
    <div class="diag-row">
      <div><strong>${escapeHtml(label)}</strong><small>${escapeHtml(detail)}</small></div>
      <span class="badge ${ok ? "badge-success" : optional ? "badge-neutral" : "badge-warning"}">${ok ? "OK" : optional ? "Opcional" : "Pendiente"}</span>
    </div>
  `;

  document.getElementById("modal-body").innerHTML = `
    <div class="stack-form">
      ${row(`PWA ${CONFIG.PWA_VERSION} & Sesión`, true, "Persistencia triple iOS activa")}
      ${row("Edge Functions Supabase", st.ok, st.ok ? `Versión activa: ${st.version}` : st.version)}
      ${row("Migración SQL v4", st.has_v4_tables, st.has_v4_tables ? "Conversaciones, Running completo y Crypto X listos" : "Ejecuta supabase/migration_v4.sql en SQL Editor")}
      ${row("Google Calendar & Gmail", st.google_cal_v2, st.gmail_v3 ? "Sync bidireccional + Gmail v3" : "Configurar Apps Script")}
      ${row("Strava API (Running completo)", st.has_strava_config, st.has_strava_config ? "Potencia, cadencia, FC y streams activos" : "Faltan credenciales Strava en Supabase")}
      ${row("Intervals.icu API", st.has_intervals_config, st.has_intervals_config ? "Sincronización avanzada activa" : "Añade INTERVALS_API_KEY si quieres métricas extra", true)}
      ${row("Apify Token (X / Twitter)", st.has_apify_config, st.has_apify_config ? "Lectura garantizada de perfiles X" : "Usando fallback X Syndication + RSS", true)}
      ${row("Notificaciones Push", pushActive, pushActive ? "Suscripción activa en este dispositivo" : "Actívalas en el menú lateral")}
      <button id="diag-relogin-btn" class="btn btn-secondary btn-sm" type="button">Reiniciar sesión local</button>
    </div>
  `;

  document.getElementById("diag-relogin-btn")?.addEventListener("click", async () => {
    clearCompactRefreshBackup();
    if (supabaseClient) await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
    closeModal();
    setAuthenticatedUI(null);
  });
}

export async function checkCloudHealthBanner() {
  const banner = document.getElementById("cloud-update-banner");
  if (!state.currentSession || !banner) return;
  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "health" });
    if (!res.has_v4_tables) {
      banner.textContent = "⚠️ Falta ejecutar supabase/migration_v4.sql en Supabase · Ver diagnóstico";
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  } catch {
    banner.classList.add("hidden");
  }
}

export function initUiShell() {
  // Tema inicial
  let savedTheme = null;
  try {
    savedTheme = window.localStorage.getItem(STORAGE_KEYS.THEME);
  } catch {
    savedTheme = null;
  }
  if (!savedTheme && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    savedTheme = "dark";
  }
  applyTheme(savedTheme || "light");

  // Modelo inicial
  try {
    applyModelMode(window.localStorage.getItem(STORAGE_KEYS.MODEL_MODE) || "auto");
  } catch {
    applyModelMode("auto");
  }

  // Modal close
  document.getElementById("modal-close")?.addEventListener("click", closeModal);
  document.getElementById("modal-backdrop")?.addEventListener("click", (ev) => {
    if (ev.target.id === "modal-backdrop") closeModal();
  });

  // Drawer open/close
  document.getElementById("drawer-open-btn")?.addEventListener("click", openDrawer);
  document.getElementById("drawer-close-btn")?.addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop")?.addEventListener("click", (ev) => {
    if (ev.target.id === "drawer-backdrop") closeDrawer();
  });

  // Model picker
  const pickerBtn = document.getElementById("model-picker-btn");
  const pickerMenu = document.getElementById("model-picker-menu");
  const pickerWrap = document.getElementById("model-picker-wrap");
  if (pickerBtn && pickerMenu) {
    pickerBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const willOpen = pickerMenu.classList.contains("hidden");
      pickerMenu.classList.toggle("hidden", !willOpen);
      pickerBtn.setAttribute("aria-expanded", String(willOpen));
    });
    pickerMenu.addEventListener("click", (ev) => {
      const opt = ev.target.closest(".model-opt");
      if (!opt) return;
      applyModelMode(opt.getAttribute("data-model") || "auto");
      pickerMenu.classList.add("hidden");
      pickerBtn.setAttribute("aria-expanded", "false");
    });
    document.addEventListener("click", (ev) => {
      if (pickerWrap && !pickerWrap.contains(ev.target)) {
        pickerMenu.classList.add("hidden");
        pickerBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  // Tabbar
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
  });

  // Topbar primary button
  document.getElementById("topbar-primary-btn")?.addEventListener("click", () => {
    if (state.hooks.onTopbarAction) state.hooks.onTopbarAction(state.activeTab);
  });

  // Drawer actions
  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEYS.THEME, next);
    } catch {
      // Ignore
    }
  });
  document.getElementById("push-btn")?.addEventListener("click", () => {
    closeDrawer();
    subscribeOrManagePush(openModal, closeModal, showToast);
  });
  document.getElementById("diag-btn")?.addEventListener("click", () => {
    closeDrawer();
    openDiagnosticsModal();
  });
  document.getElementById("cloud-update-banner")?.addEventListener("click", openDiagnosticsModal);
  document.getElementById("logout-btn")?.addEventListener("click", () => {
    closeDrawer();
    logoutUser();
  });
  document.getElementById("drawer-memory-btn")?.addEventListener("click", () => {
    closeDrawer();
    openMemoryManagerModal();
  });
  document.getElementById("drawer-habits-btn")?.addEventListener("click", () => {
    closeDrawer();
    openHabitsManagerModal();
  });
  document.getElementById("drawer-search-btn")?.addEventListener("click", () => {
    closeDrawer();
    openGlobalSearchModal();
  });
  document.getElementById("drawer-briefing-btn")?.addEventListener("click", () => {
    closeDrawer();
    openDailyBriefingModal();
  });

  // Habits strip click inside Agenda->Tareas
  document.getElementById("habits-compact-strip")?.addEventListener("click", async (ev) => {
    const chip = ev.target.closest("[data-habit-id]");
    if (!chip) return;
    await toggleHabitForToday(chip.getAttribute("data-habit-id"), chip.getAttribute("data-done") !== "1");
  });
}
