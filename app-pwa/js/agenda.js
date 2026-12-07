// ============================================================================
// AGENDA INTUITIVA: TIRA SEMANAL + MES EXPANDIBLE + TIMELINE UNIFICADO + TAREAS + COMPRA
// ============================================================================

import { CONFIG, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import {
  addDaysYmd,
  escapeHtml,
  formatDateOnly,
  formatDateTime,
  formatRelativeEventTime,
  formatTimeOnly,
  getLocalYmd,
  toDatetimeLocalInput
} from "./utils.js";
import { closeDrawer, closeModal, openModal, renderCompactHabitsStrip, showToast } from "./ui.js";

let focusInterval = null;
let focusRemainingSec = 25 * 60;
let focusPresetMins = 25;
let focusRunning = false;

export function switchAgendaSubtab(subtab) {
  state.currentAgendaSubtab = subtab;
  document.querySelectorAll("#tab-agenda .seg-btn[data-subtab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-subtab") === subtab);
  });
  document.getElementById("subpanel-calendar")?.classList.toggle("hidden", subtab !== "calendar");
  document.getElementById("subpanel-notes")?.classList.toggle("hidden", subtab !== "notes");
  document.getElementById("subpanel-shopping")?.classList.toggle("hidden", subtab !== "shopping");
  document.getElementById("sync-cal-btn")?.classList.toggle("hidden", subtab !== "calendar");
}

export async function syncGoogleCalendarAuto({ force = false, silent = false } = {}) {
  if (!state.currentSession || state.syncInProgress) return;
  if (!force && Date.now() - state.lastGoogleSyncAt < 5 * 60 * 1000) return;

  const syncBtn = document.getElementById("sync-cal-btn");
  const statusEl = document.getElementById("cal-sync-status");
  state.syncInProgress = true;
  if (syncBtn) {
    syncBtn.disabled = true;
    syncBtn.textContent = "↻ ...";
  }

  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "sync_from_google" });
    state.lastGoogleSyncAt = Date.now();
    const nowTime = formatTimeOnly(new Date().toISOString());
    if (statusEl) {
      if (res.needs_apps_script_update) {
        statusEl.textContent = "Actualiza Apps Script para sincronización bidireccional.";
        statusEl.classList.remove("hidden");
        statusEl.classList.add("is-warn");
      } else {
        statusEl.textContent = `Google Calendar al día (${nowTime})`;
        statusEl.classList.remove("hidden", "is-warn");
      }
    }
    if (!silent) showToast("Google Calendar sincronizado.");
    await loadAgendaAndNotes();
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = err.message;
      statusEl.classList.remove("hidden");
      statusEl.classList.add("is-warn");
    }
    if (!silent) showToast(err.message);
  } finally {
    state.syncInProgress = false;
    if (syncBtn) {
      syncBtn.disabled = false;
      syncBtn.textContent = "↻ Sync";
    }
  }
}

export async function runGmailSync() {
  if (!state.currentSession) return;
  closeDrawer();
  showToast("Escaneando correos recientes en Gmail...");
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "sync_gmail", timezone });
    const count = (res.imported_events || 0) + (res.imported_notes || 0);
    showToast(count > 0 ? `Gmail: ${count} elementos importados.` : res.message || "Gmail revisado sin novedades.");
    if (count > 0) await loadAgendaAndNotes();
  } catch (err) {
    showToast(`Gmail: ${err.message}`);
  }
}

function getCalendarMarkers() {
  const eventDays = new Set((state.cachedEvents || []).map((e) => getLocalYmd(new Date(e.event_date))));
  const planDays = new Set((state.cachedPlans || []).map((p) => String(p.planned_date || "").slice(0, 10)));
  const taskDays = new Set();
  for (const n of state.cachedNotes || []) {
    if (n.done || n.is_shopping) continue;
    if (n.due_date) taskDays.add(String(n.due_date).slice(0, 10));
    if (n.remind_at) taskDays.add(getLocalYmd(new Date(n.remind_at)));
  }
  return { eventDays, planDays, taskDays };
}

function buildDayCellHtml(cellDate, referenceMonth, todayYmd, markers) {
  const ymd = getLocalYmd(cellDate);
  const isOut = referenceMonth !== null && cellDate.getMonth() !== referenceMonth;
  const isToday = ymd === todayYmd;
  const isSelected = ymd === state.selectedCalDate;
  const dots = [];
  if (markers.eventDays.has(ymd)) dots.push('<i class="dot dot-blue"></i>');
  if (markers.planDays.has(ymd)) dots.push('<i class="dot dot-green"></i>');
  if (markers.taskDays.has(ymd)) dots.push('<i class="dot dot-amber"></i>');

  const cls = ["cal-cell", isOut ? "is-out" : "", isToday ? "is-today" : "", isSelected ? "is-selected" : ""]
    .filter(Boolean)
    .join(" ");
  return `
    <button type="button" class="${cls}" data-calday="${ymd}">
      <span class="cal-cell-num">${cellDate.getDate()}</span>
      <span class="cal-cell-dots">${dots.join("")}</span>
    </button>
  `;
}

export function renderCalendarView() {
  const weekStripEl = document.getElementById("cal-week-strip");
  const monthGridEl = document.getElementById("cal-month-grid");
  const periodTitleEl = document.getElementById("cal-period-title");
  const dayTitleEl = document.getElementById("cal-day-title");
  const dayItemsEl = document.getElementById("cal-day-items");
  if (!weekStripEl || !monthGridEl || !dayItemsEl) return;

  const todayYmd = getLocalYmd();
  const markers = getCalendarMarkers();

  // Tira semanal centrada en la semana de selectedCalDate (Lunes a Domingo)
  const selObj = new Date(`${state.selectedCalDate}T12:00:00`);
  const dowMonday = (selObj.getDay() + 6) % 7;
  const monday = new Date(selObj.getFullYear(), selObj.getMonth(), selObj.getDate() - dowMonday);

  if (periodTitleEl) {
    const refDate = state.calMonthExpanded
      ? new Date(state.calCursorDate.getFullYear(), state.calCursorDate.getMonth(), 1)
      : selObj;
    periodTitleEl.textContent = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(refDate);
  }

  const weekCells = [];
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    weekCells.push(buildDayCellHtml(dt, null, todayYmd, markers));
  }
  weekStripEl.innerHTML = weekCells.join("");

  weekStripEl.classList.toggle("hidden", state.calMonthExpanded);
  monthGridEl.classList.toggle("hidden", !state.calMonthExpanded);

  if (state.calMonthExpanded) {
    const y = state.calCursorDate.getFullYear();
    const m = state.calCursorDate.getMonth();
    const first = new Date(y, m, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const gridStart = new Date(y, m, 1 - startOffset);
    const monthCells = [];
    for (let i = 0; i < 42; i += 1) {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      monthCells.push(buildDayCellHtml(dt, m, todayYmd, markers));
    }
    monthGridEl.innerHTML = monthCells.join("");
  }

  // Timeline unificado del día seleccionado
  if (dayTitleEl) {
    const label = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "short" }).format(selObj);
    const prefix = state.selectedCalDate === todayYmd ? "Hoy · " : "";
    dayTitleEl.textContent = `${prefix}${label}`;
  }

  const dayEvents = (state.cachedEvents || []).filter((e) => getLocalYmd(new Date(e.event_date)) === state.selectedCalDate);
  const dayPlans = (state.cachedPlans || []).filter((p) => String(p.planned_date || "").slice(0, 10) === state.selectedCalDate);
  const dayTasks = (state.cachedNotes || []).filter((n) => {
    if (n.done || n.is_shopping) return false;
    const dueMatch = n.due_date && String(n.due_date).slice(0, 10) === state.selectedCalDate;
    const remMatch = n.remind_at && getLocalYmd(new Date(n.remind_at)) === state.selectedCalDate;
    return dueMatch || remMatch;
  });

  const timeline = [];
  for (const evItem of dayEvents) {
    timeline.push({
      kind: "event",
      sortKey: new Date(evItem.event_date).getTime(),
      timeLabel: formatTimeOnly(evItem.event_date),
      item: evItem
    });
  }
  for (const plan of dayPlans) {
    timeline.push({
      kind: "plan",
      sortKey: new Date(`${state.selectedCalDate}T08:00:00`).getTime(),
      timeLabel: "Run",
      item: plan
    });
  }
  for (const task of dayTasks) {
    const timeLabel = task.remind_at ? formatTimeOnly(task.remind_at) : "Día";
    const sortKey = task.remind_at
      ? new Date(task.remind_at).getTime()
      : new Date(`${state.selectedCalDate}T23:00:00`).getTime();
    timeline.push({ kind: "task", sortKey, timeLabel, item: task });
  }
  timeline.sort((a, b) => a.sortKey - b.sortKey);

  if (timeline.length === 0) {
    dayItemsEl.innerHTML = '<div class="empty-box">Día despejado. Toca <strong>+ Añadir</strong> o pídeselo a Gemini.</div>';
    return;
  }

  dayItemsEl.innerHTML = timeline
    .map((entry) => {
      if (entry.kind === "event") {
        const ev = entry.item;
        const rel = formatRelativeEventTime(ev.event_date);
        return `
          <article class="item-card is-clickable" data-open-event="${escapeHtml(ev.id)}">
            <div class="timeline-row">
              <div class="timeline-time">${escapeHtml(entry.timeLabel)}</div>
              <div class="timeline-bar"></div>
              <div style="flex:1; min-width:0;">
                <h3 class="item-title">${escapeHtml(ev.title)}</h3>
                <div class="item-meta">${rel ? `${escapeHtml(rel)}` : "Cita"}${ev.notes ? ` · ${escapeHtml(ev.notes)}` : ""}</div>
              </div>
              <span class="badge ${ev.synced_google_cal ? "badge-success" : "badge-warning"}">${ev.synced_google_cal ? "Google" : "Local"}</span>
            </div>
          </article>
        `;
      }
      if (entry.kind === "plan") {
        const p = entry.item;
        return `
          <article class="item-card is-highlight">
            <div class="timeline-row">
              <div class="timeline-time" style="color:var(--success);">🏃</div>
              <div class="timeline-bar is-run"></div>
              <div style="flex:1; min-width:0;">
                <h3 class="item-title">${escapeHtml(p.session_type)}</h3>
                <div class="item-meta">${p.target_distance_km ?? "?"} km · ${escapeHtml(p.target_pace || "Libre")} · ${escapeHtml(p.description)}</div>
              </div>
              <span class="badge badge-success">Entreno</span>
            </div>
          </article>
        `;
      }
      const t = entry.item;
      return `
        <article class="item-card is-clickable" data-open-note="${escapeHtml(t.id)}">
          <div class="timeline-row">
            <div class="timeline-time" style="color:var(--warning);">${escapeHtml(entry.timeLabel)}</div>
            <div class="timeline-bar is-task"></div>
            <div style="flex:1; min-width:0;">
              <h3 class="item-title">${escapeHtml(t.content)}</h3>
              <div class="item-meta">${escapeHtml(t.project || "personal")}${t.priority === "alta" ? " · 🔥 Prioridad alta" : ""}</div>
            </div>
            <input type="checkbox" data-quick-toggle-note="${escapeHtml(t.id)}" aria-label="Completar tarea" />
          </div>
        </article>
      `;
    })
    .join("");
}

function renderTasksAndShopping() {
  const notesListEl = document.getElementById("notes-list");
  const doneSecEl = document.getElementById("notes-done-section");
  const doneBtnEl = document.getElementById("toggle-done-notes-btn");
  const doneListEl = document.getElementById("notes-done-list");
  const shopListEl = document.getElementById("shopping-list");
  const shopDoneEl = document.getElementById("shopping-done-list");
  const shopClearBtn = document.getElementById("shopping-clear-done-btn");
  const focusSelect = document.getElementById("focus-task-select");

  const allNotes = state.cachedNotes || [];
  const tasksAll = allNotes.filter((n) => !n.is_shopping);
  const shoppingAll = allNotes.filter((n) => Boolean(n.is_shopping));

  const priorityRank = { alta: 0, normal: 1, baja: 2 };
  const sortTasks = (arr) =>
    arr.slice().sort((a, b) => {
      const pa = priorityRank[a.priority || "normal"] ?? 1;
      const pb = priorityRank[b.priority || "normal"] ?? 1;
      if (pa !== pb) return pa - pb;
      return (a.due_date || "9999-12-31").localeCompare(b.due_date || "9999-12-31");
    });

  const pendingTasks = sortTasks(tasksAll.filter((n) => !n.done));
  const doneTasks = tasksAll.filter((n) => n.done);
  const pendingShop = shoppingAll.filter((n) => !n.done);
  const doneShop = shoppingAll.filter((n) => n.done);

  if (focusSelect) {
    const prev = focusSelect.value;
    focusSelect.innerHTML =
      '<option value="">Sesión libre</option>' +
      pendingTasks
        .slice(0, 15)
        .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(String(t.content || "").slice(0, 56))}</option>`)
        .join("");
    if (prev) focusSelect.value = prev;
  }

  const todayYmd = getLocalYmd();
  const filterArr = (arr) => {
    if (state.currentNoteFilter === "all") return arr;
    if (state.currentNoteFilter === "today") return arr.filter((n) => n.due_date === todayYmd);
    if (state.currentNoteFilter === "alta") return arr.filter((n) => n.priority === "alta");
    return arr.filter((n) => (n.project || n.category || "personal").toLowerCase() === state.currentNoteFilter);
  };

  const filteredPending = filterArr(pendingTasks);
  const filteredDone = filterArr(doneTasks);

  const renderTaskCard = (note) => {
    const metaParts = [note.project || note.category || "personal"];
    if (note.due_date) metaParts.push(`📅 ${formatDateOnly(note.due_date)}`);
    if (note.remind_at) metaParts.push(`⏰ ${formatTimeOnly(note.remind_at)}`);
    return `
      <article class="item-card is-clickable" data-open-note="${escapeHtml(note.id)}">
        <div class="note-row">
          <input type="checkbox" data-quick-toggle-note="${escapeHtml(note.id)}" ${note.done ? "checked" : ""} />
          <div style="flex:1; min-width:0;">
            <div class="item-title ${note.done ? "note-done" : ""}">${note.priority === "alta" ? "🔥 " : ""}${escapeHtml(note.content)}</div>
            <div class="item-meta">${escapeHtml(metaParts.join(" · "))}</div>
          </div>
        </div>
      </article>
    `;
  };

  if (notesListEl) {
    notesListEl.innerHTML = filteredPending.length > 0
      ? filteredPending.map(renderTaskCard).join("")
      : '<div class="empty-box">No hay tareas pendientes aquí.</div>';
  }
  if (doneSecEl && doneBtnEl && doneListEl) {
    if (filteredDone.length > 0) {
      doneSecEl.classList.remove("hidden");
      const hidden = doneListEl.classList.contains("hidden");
      doneBtnEl.textContent = `${hidden ? "Ver" : "Ocultar"} completadas (${filteredDone.length})`;
      doneListEl.innerHTML = filteredDone.map(renderTaskCard).join("");
    } else {
      doneSecEl.classList.add("hidden");
      doneListEl.innerHTML = "";
    }
  }

  if (shopListEl && shopDoneEl && shopClearBtn) {
    const renderShop = (it) => `
      <article class="item-card">
        <div class="item-top">
          <label class="note-row" style="cursor:pointer;">
            <input type="checkbox" data-quick-toggle-note="${escapeHtml(it.id)}" ${it.done ? "checked" : ""} />
            <span class="item-title ${it.done ? "note-done" : ""}">${escapeHtml(it.content)}</span>
          </label>
          <button class="icon-soft-btn" type="button" data-delete-note="${escapeHtml(it.id)}" aria-label="Borrar">✕</button>
        </div>
      </article>
    `;
    shopListEl.innerHTML = pendingShop.length > 0
      ? pendingShop.map(renderShop).join("")
      : '<div class="empty-box">Lista de la compra vacía.</div>';
    shopDoneEl.innerHTML = doneShop.map(renderShop).join("");
    shopClearBtn.classList.toggle("hidden", doneShop.length === 0);
  }
}

export async function loadAgendaAndNotes() {
  if (!supabaseClient) return;
  const pastIso = new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString();
  const futureIso = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();

  const [evRes, notesRes] = await Promise.all([
    supabaseClient
      .from("agenda_events")
      .select("*")
      .gte("event_date", pastIso)
      .lte("event_date", futureIso)
      .order("event_date", { ascending: true })
      .limit(150),
    supabaseClient
      .from("inbox_notes")
      .select("*")
      .order("done", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(100)
  ]);

  if (!evRes.error) state.cachedEvents = evRes.data || [];
  if (!notesRes.error) state.cachedNotes = notesRes.data || [];

  renderCompactHabitsStrip();
  renderCalendarView();
  renderTasksAndShopping();
}

export function openAgendaEventModal(existingEvent = null, prefillYmd = null) {
  const baseYmd = existingEvent
    ? getLocalYmd(new Date(existingEvent.event_date))
    : (prefillYmd || state.selectedCalDate || getLocalYmd());
  const baseTime = existingEvent
    ? toDatetimeLocalInput(existingEvent.event_date).slice(11, 16)
    : "10:00";

  openModal(
    existingEvent ? "Editar cita" : "Nueva cita",
    `
    <form id="modal-agenda-form" class="stack-form">
      <div class="field">
        <label for="m-agenda-title">Título</label>
        <input id="m-agenda-title" type="text" required value="${escapeHtml(existingEvent?.title || "")}" placeholder="Ej. Dentista, Reunión, Revisión coche..." />
      </div>

      <div class="field">
        <label>Fecha rápida</label>
        <div class="filter-row" id="m-agenda-date-chips">
          <button type="button" class="filter-pill" data-date="${getLocalYmd()}">Hoy</button>
          <button type="button" class="filter-pill" data-date="${addDaysYmd(getLocalYmd(), 1)}">Mañana</button>
          <button type="button" class="filter-pill" data-date="${addDaysYmd(getLocalYmd(), 2)}">Pasado</button>
        </div>
        <input id="m-agenda-date" type="date" required value="${escapeHtml(baseYmd)}" />
      </div>

      <div class="field-row">
        <div class="field">
          <label for="m-agenda-time">Hora</label>
          <input id="m-agenda-time" type="time" required value="${escapeHtml(baseTime)}" />
        </div>
        <div class="field">
          <label for="m-agenda-dur">Duración</label>
          <select id="m-agenda-dur">
            <option value="30">30 min</option>
            <option value="60" selected>1 hora</option>
            <option value="90">1h 30m</option>
            <option value="120">2 horas</option>
          </select>
        </div>
      </div>
      <div class="filter-row" id="m-agenda-time-chips">
        ${["09:00", "12:00", "17:00", "19:00"].map((h) => `<button type="button" class="filter-pill" data-time="${h}">${h}</button>`).join("")}
      </div>

      <div class="field">
        <label for="m-agenda-notes">Notas (opcional)</label>
        <input id="m-agenda-notes" type="text" value="${escapeHtml(existingEvent?.notes || "")}" placeholder="Dirección o detalles..." />
      </div>

      <div class="btn-group">
        <button class="btn btn-primary" style="flex:1;" type="submit">${existingEvent ? "Guardar cambios" : "Guardar en Google Cal"}</button>
        ${existingEvent ? '<button id="m-agenda-del" class="btn btn-danger" type="button">Borrar</button>' : ""}
      </div>
    </form>
    `
  );

  document.getElementById("m-agenda-date-chips")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-date]");
    if (b) document.getElementById("m-agenda-date").value = b.getAttribute("data-date");
  });
  document.getElementById("m-agenda-time-chips")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-time]");
    if (b) document.getElementById("m-agenda-time").value = b.getAttribute("data-time");
  });

  document.getElementById("m-agenda-del")?.addEventListener("click", async () => {
    try {
      await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "delete_calendar", event_id: existingEvent.id });
      closeModal();
      showToast("Cita borrada.");
      await loadAgendaAndNotes();
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("modal-agenda-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector("button[type='submit']");
    btn.disabled = true;
    btn.textContent = "Guardando...";
    try {
      const ymd = document.getElementById("m-agenda-date").value;
      const hm = document.getElementById("m-agenda-time").value || "10:00";
      const iso = new Date(`${ymd}T${hm}:00`).toISOString();
      await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: existingEvent ? "update_calendar" : "sync_calendar",
        ...(existingEvent ? { event_id: existingEvent.id } : {}),
        title: document.getElementById("m-agenda-title").value.trim(),
        event_date: iso,
        duration_min: Number(document.getElementById("m-agenda-dur").value) || 60,
        notes: document.getElementById("m-agenda-notes").value.trim() || null
      });
      state.selectedCalDate = ymd;
      closeModal();
      showToast(existingEvent ? "Cita actualizada." : "Cita guardada y sincronizada.");
      await loadAgendaAndNotes();
    } catch (err) {
      showToast(err.message);
      btn.disabled = false;
      btn.textContent = "Guardar";
    }
  });
}

export function openNoteModal(existingNote = null) {
  openModal(
    existingNote ? "Editar tarea" : "Nueva tarea",
    `
    <form id="modal-note-form" class="stack-form">
      <div class="field">
        <label for="m-note-content">Tarea</label>
        <input id="m-note-content" type="text" required value="${escapeHtml(existingNote?.content || "")}" placeholder="¿Qué hay que hacer?" />
      </div>
      <div class="field-row">
        <div class="field">
          <label for="m-note-prio">Prioridad</label>
          <select id="m-note-prio">
            <option value="normal" ${(existingNote?.priority || "normal") === "normal" ? "selected" : ""}>Normal</option>
            <option value="alta" ${existingNote?.priority === "alta" ? "selected" : ""}>🔥 Alta</option>
            <option value="baja" ${existingNote?.priority === "baja" ? "selected" : ""}>Baja</option>
          </select>
        </div>
        <div class="field">
          <label for="m-note-proj">Proyecto</label>
          <select id="m-note-proj">
            ${["personal", "trabajo", "casa", "familia", "viajes"]
              .map((p) => `<option value="${p}" ${(existingNote?.project || "personal") === p ? "selected" : ""}>${p[0].toUpperCase() + p.slice(1)}</option>`)
              .join("")}
          </select>
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="m-note-due">Fecha límite</label>
          <input id="m-note-due" type="date" value="${escapeHtml(existingNote?.due_date || "")}" />
        </div>
        <div class="field">
          <label for="m-note-rem">Aviso Push</label>
          <input id="m-note-rem" type="datetime-local" value="${escapeHtml(existingNote?.remind_at ? toDatetimeLocalInput(existingNote.remind_at) : "")}" />
        </div>
      </div>
      <div class="btn-group">
        <button class="btn btn-primary" style="flex:1;" type="submit">Guardar</button>
        ${existingNote ? '<button id="m-note-del" class="btn btn-danger" type="button">Borrar</button>' : ""}
      </div>
    </form>
    `
  );

  document.getElementById("m-note-del")?.addEventListener("click", async () => {
    await supabaseClient.from("inbox_notes").delete().eq("id", existingNote.id);
    closeModal();
    await loadAgendaAndNotes();
  });

  document.getElementById("modal-note-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const remRaw = document.getElementById("m-note-rem").value;
    const proj = document.getElementById("m-note-proj").value;
    const payload = {
      content: document.getElementById("m-note-content").value.trim(),
      priority: document.getElementById("m-note-prio").value,
      project: proj,
      category: proj,
      due_date: document.getElementById("m-note-due").value || null,
      remind_at: remRaw ? new Date(remRaw).toISOString() : null,
      is_shopping: false
    };
    const q = existingNote
      ? supabaseClient.from("inbox_notes").update(payload).eq("id", existingNote.id)
      : supabaseClient.from("inbox_notes").insert({ ...payload, done: false });
    const { error } = await q;
    if (error) {
      showToast(error.message);
      return;
    }
    closeModal();
    showToast("Tarea guardada.");
    await loadAgendaAndNotes();
  });
}

function renderFocusClock() {
  const disp = document.getElementById("focus-timer-display");
  const startBtn = document.getElementById("focus-start-btn");
  if (!disp) return;
  const mins = Math.floor(focusRemainingSec / 60);
  const secs = focusRemainingSec % 60;
  disp.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  if (startBtn) startBtn.textContent = focusRunning ? "⏸ Pausar" : "▶ Iniciar";
}

export function initAgenda() {
  document.querySelectorAll("#tab-agenda .seg-btn[data-subtab]").forEach((btn) => {
    btn.addEventListener("click", () => switchAgendaSubtab(btn.getAttribute("data-subtab")));
  });

  document.getElementById("sync-cal-btn")?.addEventListener("click", () => syncGoogleCalendarAuto({ force: true }));
  document.getElementById("drawer-sync-cal-btn")?.addEventListener("click", () => {
    closeDrawer();
    syncGoogleCalendarAuto({ force: true });
  });
  document.getElementById("drawer-sync-gmail-btn")?.addEventListener("click", runGmailSync);

  document.getElementById("cal-toggle-month-btn")?.addEventListener("click", () => {
    state.calMonthExpanded = !state.calMonthExpanded;
    const btn = document.getElementById("cal-toggle-month-btn");
    if (btn) {
      btn.textContent = state.calMonthExpanded ? "Semana ▴" : "Mes ▾";
      btn.setAttribute("aria-expanded", String(state.calMonthExpanded));
    }
    renderCalendarView();
  });

  document.getElementById("cal-prev-period")?.addEventListener("click", () => {
    if (state.calMonthExpanded) {
      state.calCursorDate = new Date(state.calCursorDate.getFullYear(), state.calCursorDate.getMonth() - 1, 1);
    } else {
      state.selectedCalDate = addDaysYmd(state.selectedCalDate, -7);
    }
    renderCalendarView();
  });

  document.getElementById("cal-next-period")?.addEventListener("click", () => {
    if (state.calMonthExpanded) {
      state.calCursorDate = new Date(state.calCursorDate.getFullYear(), state.calCursorDate.getMonth() + 1, 1);
    } else {
      state.selectedCalDate = addDaysYmd(state.selectedCalDate, 7);
    }
    renderCalendarView();
  });

  document.getElementById("cal-today-btn")?.addEventListener("click", () => {
    state.calCursorDate = new Date();
    state.selectedCalDate = getLocalYmd();
    renderCalendarView();
  });

  const handleDaySelect = (ev) => {
    const cell = ev.target.closest("[data-calday]");
    if (!cell) return;
    state.selectedCalDate = cell.getAttribute("data-calday");
    const [y, m] = state.selectedCalDate.split("-").map(Number);
    state.calCursorDate = new Date(y, m - 1, 1);
    renderCalendarView();
  };
  document.getElementById("cal-week-strip")?.addEventListener("click", handleDaySelect);
  document.getElementById("cal-month-grid")?.addEventListener("click", handleDaySelect);

  document.getElementById("cal-day-add-btn")?.addEventListener("click", () => {
    openAgendaEventModal(null, state.selectedCalDate);
  });

  // Click delegation on day timeline, tasks and shopping
  document.getElementById("tab-agenda")?.addEventListener("click", async (ev) => {
    const toggleCb = ev.target.closest("input[data-quick-toggle-note]");
    if (toggleCb) {
      ev.stopPropagation();
      const id = toggleCb.getAttribute("data-quick-toggle-note");
      await supabaseClient.from("inbox_notes").update({ done: toggleCb.checked }).eq("id", id);
      await loadAgendaAndNotes();
      return;
    }

    const delNoteBtn = ev.target.closest("[data-delete-note]");
    if (delNoteBtn) {
      await supabaseClient.from("inbox_notes").delete().eq("id", delNoteBtn.getAttribute("data-delete-note"));
      await loadAgendaAndNotes();
      return;
    }

    const evCard = ev.target.closest("[data-open-event]");
    if (evCard) {
      const found = state.cachedEvents.find((x) => x.id === evCard.getAttribute("data-open-event"));
      if (found) openAgendaEventModal(found);
      return;
    }

    const noteCard = ev.target.closest("[data-open-note]");
    if (noteCard) {
      const found = state.cachedNotes.find((x) => x.id === noteCard.getAttribute("data-open-note"));
      if (found) openNoteModal(found);
    }
  });

  document.getElementById("notes-quick-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const input = document.getElementById("notes-quick-input");
    const content = input?.value.trim();
    if (!content || !supabaseClient) return;
    input.value = "";
    const proj = ["trabajo", "casa", "familia", "personal"].includes(state.currentNoteFilter) ? state.currentNoteFilter : "personal";
    const prio = state.currentNoteFilter === "alta" ? "alta" : "normal";
    const due = state.currentNoteFilter === "today" ? getLocalYmd() : null;
    await supabaseClient.from("inbox_notes").insert({
      content,
      category: proj,
      project: proj,
      priority: prio,
      due_date: due,
      is_shopping: false,
      done: false
    });
    await loadAgendaAndNotes();
  });

  document.getElementById("notes-filters")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-cat]");
    if (!pill) return;
    state.currentNoteFilter = pill.getAttribute("data-cat") || "all";
    document.querySelectorAll("#notes-filters .filter-pill").forEach((el) => {
      el.classList.toggle("is-active", el === pill);
    });
    renderTasksAndShopping();
  });

  document.getElementById("toggle-done-notes-btn")?.addEventListener("click", () => {
    const list = document.getElementById("notes-done-list");
    const btn = document.getElementById("toggle-done-notes-btn");
    if (!list || !btn) return;
    list.classList.toggle("hidden");
    btn.textContent = `${list.classList.contains("hidden") ? "Ver" : "Ocultar"} completadas (${list.children.length})`;
  });

  document.getElementById("shopping-quick-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const input = document.getElementById("shopping-quick-input");
    const raw = input?.value.trim();
    if (!raw || !supabaseClient) return;
    input.value = "";
    const rows = raw.split(",").map((s) => s.trim()).filter(Boolean).map((content) => ({
      content,
      category: "compras",
      project: "compras",
      priority: "normal",
      is_shopping: true,
      done: false
    }));
    await supabaseClient.from("inbox_notes").insert(rows);
    await loadAgendaAndNotes();
  });

  document.getElementById("shopping-clear-done-btn")?.addEventListener("click", async () => {
    await supabaseClient.from("inbox_notes").delete().eq("is_shopping", true).eq("done", true);
    await loadAgendaAndNotes();
  });

  // Focus timer
  document.getElementById("focus-timer-toggle-btn")?.addEventListener("click", () => {
    document.getElementById("focus-timer-bar")?.classList.toggle("hidden");
  });
  document.querySelectorAll(".focus-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      focusPresetMins = Number(btn.getAttribute("data-mins")) || 25;
      focusRemainingSec = focusPresetMins * 60;
      focusRunning = false;
      clearInterval(focusInterval);
      document.querySelectorAll(".focus-preset").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderFocusClock();
    });
  });
  document.getElementById("focus-start-btn")?.addEventListener("click", () => {
    if (focusRunning) {
      focusRunning = false;
      clearInterval(focusInterval);
      renderFocusClock();
      return;
    }
    focusRunning = true;
    renderFocusClock();
    focusInterval = setInterval(() => {
      focusRemainingSec -= 1;
      if (focusRemainingSec <= 0) {
        clearInterval(focusInterval);
        focusRunning = false;
        focusRemainingSec = focusPresetMins * 60;
        showToast("¡Bloque de enfoque completado!");
      }
      renderFocusClock();
    }, 1000);
  });
  document.getElementById("focus-reset-btn")?.addEventListener("click", () => {
    focusRunning = false;
    clearInterval(focusInterval);
    focusRemainingSec = focusPresetMins * 60;
    renderFocusClock();
  });
}
