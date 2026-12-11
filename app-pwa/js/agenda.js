// ============================================================================
// AGENDA INTUITIVA: CALENDARIO + PRÓXIMOS 7 DÍAS + RECORDATORIOS PUSH
// ============================================================================

import { CONFIG, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import {
  addDaysYmd,
  escapeHtml,
  formatDateOnly,
  formatRelativeEventTime,
  formatTimeOnly,
  getLocalYmd,
  toDatetimeLocalInput
} from "./utils.js";
import { closeDrawer, closeModal, openModal, showToast } from "./ui.js";

export function switchAgendaSubtab(subtab) {
  const normalized = subtab === "reminders" ? "reminders" : "calendar";
  state.currentAgendaSubtab = normalized;
  document.querySelectorAll("#tab-agenda .seg-btn[data-subtab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-subtab") === normalized);
  });
  document.getElementById("subpanel-calendar")?.classList.toggle("hidden", normalized !== "calendar");
  document.getElementById("subpanel-reminders")?.classList.toggle("hidden", normalized !== "reminders");
  document.getElementById("sync-cal-btn")?.classList.toggle("hidden", normalized !== "calendar");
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
        const syncedTotal = (state.cachedEvents || []).length;
        statusEl.textContent = `Google Calendar al día (${nowTime}) · ${syncedTotal} citas`;
        statusEl.classList.remove("hidden", "is-warn");
      }
    }
    if (!silent) showToast("Google Calendar sincronizado.");
    await loadAgendaAndNotes();
    if (statusEl && !res.needs_apps_script_update) {
      statusEl.textContent = `Google Calendar al día (${nowTime}) · ${(state.cachedEvents || []).length} citas`;
    }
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
  const reminderDays = new Set();
  for (const n of state.cachedNotes || []) {
    if (n.done || n.is_shopping) continue;
    if (n.due_date) reminderDays.add(String(n.due_date).slice(0, 10));
    if (n.remind_at) reminderDays.add(getLocalYmd(new Date(n.remind_at)));
  }
  return { eventDays, planDays, reminderDays };
}

function buildDayCellHtml(cellDate, referenceMonth, todayYmd, markers) {
  const ymd = getLocalYmd(cellDate);
  const isOut = referenceMonth !== null && cellDate.getMonth() !== referenceMonth;
  const isToday = ymd === todayYmd;
  const isSelected = ymd === state.selectedCalDate;
  const dots = [];
  if (markers.eventDays.has(ymd)) dots.push('<i class="dot dot-blue"></i>');
  if (markers.reminderDays.has(ymd)) dots.push('<i class="dot dot-amber"></i>');
  if (markers.planDays.has(ymd)) dots.push('<i class="dot dot-green"></i>');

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

function syncQuickJumpPills(todayYmd) {
  const tomorrowYmd = addDaysYmd(todayYmd, 1);
  document.querySelectorAll("#cal-quick-jump [data-jump]").forEach((pill) => {
    const jump = pill.getAttribute("data-jump");
    const active =
      (jump === "today" && state.selectedCalDate === todayYmd) ||
      (jump === "tomorrow" && state.selectedCalDate === tomorrowYmd);
    pill.classList.toggle("is-active", active);
  });
}

function renderTimelineCard(entry, showDayPrefix = false) {
  if (entry.kind === "event") {
    const ev = entry.item;
    const rel = entry.isAllDay ? "Todo el día" : formatRelativeEventTime(ev.event_date);
    const dayTag = showDayPrefix ? `${formatDateOnly(entry.ymd)} · ` : "";
    return `
      <article class="item-card is-clickable" data-open-event="${escapeHtml(ev.id)}">
        <div class="timeline-row">
          <div class="timeline-time">${escapeHtml(entry.timeLabel)}</div>
          <div class="timeline-bar"></div>
          <div style="flex:1; min-width:0;">
            <h3 class="item-title">${escapeHtml(ev.title)}</h3>
            <div class="item-meta">${escapeHtml(dayTag)}${rel ? escapeHtml(rel) : "Cita"}${ev.notes ? ` · ${escapeHtml(ev.notes)}` : ""}</div>
          </div>
          <span class="badge ${ev.synced_google_cal ? "badge-success" : "badge-warning"}">${ev.synced_google_cal ? "Google" : "Local"}</span>
        </div>
      </article>
    `;
  }
  if (entry.kind === "plan") {
    const p = entry.item;
    const dayTag = showDayPrefix ? `${formatDateOnly(entry.ymd)} · ` : "";
    return `
      <article class="item-card is-highlight">
        <div class="timeline-row">
          <div class="timeline-time" style="color:var(--success);">🏃</div>
          <div class="timeline-bar is-run"></div>
          <div style="flex:1; min-width:0;">
            <h3 class="item-title">${escapeHtml(p.session_type)}</h3>
            <div class="item-meta">${escapeHtml(dayTag)}${p.target_distance_km ?? "?"} km · ${escapeHtml(p.target_pace || "Libre")}</div>
          </div>
          <span class="badge badge-success">Entreno</span>
        </div>
      </article>
    `;
  }
  const r = entry.item;
  const dayTag = showDayPrefix ? `${formatDateOnly(entry.ymd)} · ` : "";
  return `
    <article class="item-card is-clickable" data-open-note="${escapeHtml(r.id)}">
      <div class="timeline-row">
        <div class="timeline-time" style="color:var(--warning);">${escapeHtml(entry.timeLabel)}</div>
        <div class="timeline-bar is-task"></div>
        <div style="flex:1; min-width:0;">
          <h3 class="item-title">${escapeHtml(r.content)}</h3>
          <div class="item-meta">${escapeHtml(dayTag)}${r.remind_at ? "Recordatorio Push" : "Recordatorio"}</div>
        </div>
        <input type="checkbox" class="rem-checkbox" data-quick-toggle-note="${escapeHtml(r.id)}" aria-label="Completar recordatorio" />
      </div>
    </article>
  `;
}

function buildDayTimelineEntries(targetYmd) {
  const dayEvents = (state.cachedEvents || []).filter((e) => getLocalYmd(new Date(e.event_date)) === targetYmd);
  const dayPlans = (state.cachedPlans || []).filter(
    (p) => String(p.planned_date || "").slice(0, 10) === targetYmd && p.status !== "skipped"
  );
  const dayReminders = (state.cachedNotes || []).filter((n) => {
    if (n.done || n.is_shopping) return false;
    const remYmd = n.remind_at ? getLocalYmd(new Date(n.remind_at)) : null;
    const dueYmd = n.due_date ? String(n.due_date).slice(0, 10) : null;
    return remYmd === targetYmd || dueYmd === targetYmd;
  });

  const timeline = [];
  for (const evItem of dayEvents) {
    const evDt = new Date(evItem.event_date);
    const isAllDay = evDt.getHours() === 0 && evDt.getMinutes() === 0;
    timeline.push({
      kind: "event",
      ymd: targetYmd,
      sortKey: isAllDay ? new Date(`${targetYmd}T00:00:00`).getTime() : evDt.getTime(),
      timeLabel: isAllDay ? "Todo el día" : formatTimeOnly(evItem.event_date),
      isAllDay,
      item: evItem
    });
  }
  for (const plan of dayPlans) {
    timeline.push({
      kind: "plan",
      ymd: targetYmd,
      sortKey: new Date(`${targetYmd}T08:00:00`).getTime(),
      timeLabel: "Run",
      item: plan
    });
  }
  for (const rem of dayReminders) {
    const timeLabel = rem.remind_at ? formatTimeOnly(rem.remind_at) : "Día";
    const sortKey = rem.remind_at
      ? new Date(rem.remind_at).getTime()
      : new Date(`${targetYmd}T23:00:00`).getTime();
    timeline.push({ kind: "reminder", ymd: targetYmd, sortKey, timeLabel, item: rem });
  }
  timeline.sort((a, b) => a.sortKey - b.sortKey);
  return timeline;
}

export function renderCalendarView() {
  const weekStripEl = document.getElementById("cal-week-strip");
  const monthGridEl = document.getElementById("cal-month-grid");
  const periodTitleEl = document.getElementById("cal-period-title");
  const dayTitleEl = document.getElementById("cal-day-title");
  const dayItemsEl = document.getElementById("cal-day-items");
  const upcomingSectionEl = document.getElementById("cal-upcoming-section");
  const upcomingListEl = document.getElementById("cal-upcoming-list");
  if (!weekStripEl || !monthGridEl || !dayItemsEl) return;

  const todayYmd = getLocalYmd();
  const tomorrowYmd = addDaysYmd(todayYmd, 1);
  syncQuickJumpPills(todayYmd);
  const markers = getCalendarMarkers();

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

  if (dayTitleEl) {
    const label = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "short" }).format(selObj);
    const prefix = state.selectedCalDate === todayYmd ? "Hoy · " : state.selectedCalDate === tomorrowYmd ? "Mañana · " : "";
    dayTitleEl.textContent = `${prefix}${label}`;
  }

  const timeline = buildDayTimelineEntries(state.selectedCalDate);
  if (timeline.length === 0) {
    dayItemsEl.innerHTML = '<div class="empty-box">Día libre. Toca <strong>+ Cita</strong> o <strong>+ Recordatorio</strong> arriba.</div>';
  } else {
    dayItemsEl.innerHTML = timeline.map((entry) => renderTimelineCard(entry, false)).join("");
  }

  // Próximos 30 días (excluyendo el día ya mostrado arriba)
  if (upcomingSectionEl && upcomingListEl) {
    const upcomingEntries = [];
    for (let d = 0; d <= 30; d += 1) {
      const ymd = addDaysYmd(todayYmd, d);
      if (ymd === state.selectedCalDate) continue;
      upcomingEntries.push(...buildDayTimelineEntries(ymd));
    }
    if (upcomingEntries.length === 0) {
      upcomingSectionEl.classList.add("hidden");
      upcomingListEl.innerHTML = "";
    } else {
      upcomingSectionEl.classList.remove("hidden");
      upcomingListEl.innerHTML = upcomingEntries
        .slice(0, 20)
        .map((entry) => renderTimelineCard(entry, true))
        .join("");
    }
  }
}

function getReminderYmd(note) {
  if (note.remind_at) return getLocalYmd(new Date(note.remind_at));
  if (note.due_date) return String(note.due_date).slice(0, 10);
  return null;
}

function getReminderSortMs(note) {
  if (note.remind_at) return Date.parse(note.remind_at);
  if (note.due_date) return Date.parse(`${String(note.due_date).slice(0, 10)}T23:59:00`);
  return Number.MAX_SAFE_INTEGER;
}

function renderReminderCard(note, todayYmd) {
  const remYmd = getReminderYmd(note);
  const isOverdue = !note.done && (
    (note.remind_at && Date.parse(note.remind_at) < Date.now()) ||
    (!note.remind_at && remYmd && remYmd < todayYmd)
  );
  let whenBadge = "";
  if (note.remind_at) {
    const label = `${formatDateOnly(note.remind_at)} · ${formatTimeOnly(note.remind_at)}`;
    whenBadge = `<span class="badge ${isOverdue ? "badge-danger" : "badge-accent"}">⏰ ${escapeHtml(label)}</span>`;
  } else if (note.due_date) {
    whenBadge = `<span class="badge ${isOverdue ? "badge-danger" : "badge-neutral"}">📅 ${escapeHtml(formatDateOnly(note.due_date))}</span>`;
  }

  return `
    <article class="item-card is-clickable" data-open-note="${escapeHtml(note.id)}">
      <div class="note-row">
        <input type="checkbox" class="rem-checkbox" data-quick-toggle-note="${escapeHtml(note.id)}" ${note.done ? "checked" : ""} aria-label="Marcar recordatorio" />
        <div style="flex:1; min-width:0;">
          <div class="item-title ${note.done ? "note-done" : ""}">${escapeHtml(note.content)}</div>
          ${whenBadge ? `<div class="metrics-row" style="margin-top:6px;">${whenBadge}</div>` : ""}
        </div>
        ${note.done ? `<button class="icon-soft-btn" type="button" data-delete-note="${escapeHtml(note.id)}" aria-label="Borrar">✕</button>` : ""}
      </div>
    </article>
  `;
}

export function renderRemindersView() {
  const listEl = document.getElementById("reminders-list");
  const badgeEl = document.getElementById("reminders-count-badge");
  if (!listEl) return;

  const remindersAll = (state.cachedNotes || []).filter((n) => !n.is_shopping);
  const pending = remindersAll.filter((n) => !n.done).sort((a, b) => getReminderSortMs(a) - getReminderSortMs(b));
  const done = remindersAll.filter((n) => n.done);

  if (badgeEl) badgeEl.textContent = String(pending.length);

  const todayYmd = getLocalYmd();
  const filter = state.currentReminderFilter || "pending";

  if (filter === "done") {
    listEl.innerHTML = done.length > 0
      ? done.slice(0, 30).map((n) => renderReminderCard(n, todayYmd)).join("")
      : '<div class="empty-box">No tienes recordatorios completados todavía.</div>';
    return;
  }

  if (filter === "scheduled") {
    const scheduled = pending.filter((n) => Boolean(n.remind_at || n.due_date));
    listEl.innerHTML = scheduled.length > 0
      ? scheduled.map((n) => renderReminderCard(n, todayYmd)).join("")
      : '<div class="empty-box">No hay recordatorios programados con fecha o aviso Push.</div>';
    return;
  }

  if (pending.length === 0) {
    listEl.innerHTML = '<div class="empty-box">Todo despejado. Añade arriba un recordatorio o pídeselo a Gemini.</div>';
    return;
  }

  const todayOrOverdue = [];
  const upcoming = [];
  const unscheduled = [];

  for (const n of pending) {
    const ymd = getReminderYmd(n);
    if (!ymd) {
      unscheduled.push(n);
    } else if (ymd <= todayYmd) {
      todayOrOverdue.push(n);
    } else {
      upcoming.push(n);
    }
  }

  const sections = [];
  if (todayOrOverdue.length > 0) {
    sections.push(`<div class="section-label">Hoy y vencidos (${todayOrOverdue.length})</div>`);
    sections.push(todayOrOverdue.map((n) => renderReminderCard(n, todayYmd)).join(""));
  }
  if (upcoming.length > 0) {
    sections.push(`<div class="section-label">Próximos (${upcoming.length})</div>`);
    sections.push(upcoming.map((n) => renderReminderCard(n, todayYmd)).join(""));
  }
  if (unscheduled.length > 0) {
    sections.push(`<div class="section-label">Sin fecha (${unscheduled.length})</div>`);
    sections.push(unscheduled.map((n) => renderReminderCard(n, todayYmd)).join(""));
  }
  listEl.innerHTML = sections.join("");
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
      .limit(120)
  ]);

  if (!evRes.error) state.cachedEvents = evRes.data || [];
  if (!notesRes.error) state.cachedNotes = notesRes.data || [];

  renderCalendarView();
  renderRemindersView();
}

export function openAgendaEventModal(existingEvent = null, prefillYmd = null) {
  const baseYmd = existingEvent
    ? getLocalYmd(new Date(existingEvent.event_date))
    : (prefillYmd || state.selectedCalDate || getLocalYmd());
  const baseTime = existingEvent
    ? toDatetimeLocalInput(existingEvent.event_date).slice(11, 16)
    : "10:00";

  const todayYmd = getLocalYmd();
  const tomYmd = addDaysYmd(todayYmd, 1);
  const afterTomYmd = addDaysYmd(todayYmd, 2);

  openModal(
    existingEvent ? "Editar cita" : "Nueva cita",
    `
    <form id="modal-agenda-form" class="stack-form">
      <div class="field">
        <label for="m-agenda-title">Título</label>
        <input id="m-agenda-title" type="text" required value="${escapeHtml(existingEvent?.title || "")}" placeholder="Ej. Dentista, Reunión, Revisión coche..." />
      </div>

      <div class="field">
        <label>Fecha</label>
        <div class="filter-row" id="m-agenda-date-chips">
          <button type="button" class="filter-pill ${baseYmd === todayYmd ? "is-active" : ""}" data-date="${todayYmd}">Hoy</button>
          <button type="button" class="filter-pill ${baseYmd === tomYmd ? "is-active" : ""}" data-date="${tomYmd}">Mañana</button>
          <button type="button" class="filter-pill ${baseYmd === afterTomYmd ? "is-active" : ""}" data-date="${afterTomYmd}">Pasado</button>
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
        ${["09:00", "12:00", "17:00", "19:00"].map((h) => `<button type="button" class="filter-pill ${baseTime === h ? "is-active" : ""}" data-time="${h}">${h}</button>`).join("")}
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

  const dateInput = document.getElementById("m-agenda-date");
  const timeInput = document.getElementById("m-agenda-time");

  const syncChips = () => {
    document.querySelectorAll("#m-agenda-date-chips [data-date]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-date") === dateInput.value);
    });
    document.querySelectorAll("#m-agenda-time-chips [data-time]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-time") === timeInput.value);
    });
  };

  document.getElementById("m-agenda-date-chips")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-date]");
    if (b) {
      dateInput.value = b.getAttribute("data-date");
      syncChips();
    }
  });
  document.getElementById("m-agenda-time-chips")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-time]");
    if (b) {
      timeInput.value = b.getAttribute("data-time");
      syncChips();
    }
  });
  dateInput?.addEventListener("change", syncChips);
  timeInput?.addEventListener("change", syncChips);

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
      const ymd = dateInput.value;
      const hm = timeInput.value || "10:00";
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

export function openReminderModal(existingNote = null, prefillYmd = null, prefillContent = "") {
  const todayYmd = getLocalYmd();
  const tomYmd = addDaysYmd(todayYmd, 1);
  const afterTomYmd = addDaysYmd(todayYmd, 2);

  const initContent = existingNote?.content || prefillContent || "";
  const initDate = existingNote?.remind_at
    ? getLocalYmd(new Date(existingNote.remind_at))
    : existingNote?.due_date
    ? String(existingNote.due_date).slice(0, 10)
    : (prefillYmd || "");
  const initTime = existingNote?.remind_at
    ? toDatetimeLocalInput(existingNote.remind_at).slice(11, 16)
    : (prefillYmd ? "09:00" : "");

  openModal(
    existingNote ? "Editar recordatorio" : "Nuevo recordatorio",
    `
    <form id="modal-reminder-form" class="stack-form">
      <div class="field">
        <label for="m-rem-content">¿Qué quieres recordar?</label>
        <input id="m-rem-content" type="text" required value="${escapeHtml(initContent)}" placeholder="Ej. Llamar al seguro, renovar DNI, enviar factura..." />
      </div>

      <div class="field">
        <label>Fecha</label>
        <div class="filter-row" id="m-rem-date-chips">
          <button type="button" class="filter-pill ${initDate === todayYmd ? "is-active" : ""}" data-date="${todayYmd}">Hoy</button>
          <button type="button" class="filter-pill ${initDate === tomYmd ? "is-active" : ""}" data-date="${tomYmd}">Mañana</button>
          <button type="button" class="filter-pill ${initDate === afterTomYmd ? "is-active" : ""}" data-date="${afterTomYmd}">Pasado</button>
          <button type="button" class="filter-pill ${!initDate ? "is-active" : ""}" data-date="">Sin fecha</button>
        </div>
        <input id="m-rem-date" type="date" value="${escapeHtml(initDate)}" />
      </div>

      <div class="field">
        <label for="m-rem-time">Hora de aviso Push (opcional)</label>
        <div class="filter-row" id="m-rem-time-chips">
          ${["09:00", "12:00", "17:00", "20:00"].map((h) => `<button type="button" class="filter-pill ${initTime === h ? "is-active" : ""}" data-time="${h}">${h}</button>`).join("")}
          <button type="button" class="filter-pill ${!initTime ? "is-active" : ""}" data-time="">Sin aviso</button>
        </div>
        <input id="m-rem-time" type="time" value="${escapeHtml(initTime)}" />
      </div>

      <div class="btn-group">
        <button class="btn btn-primary" style="flex:1;" type="submit">Guardar recordatorio</button>
        ${existingNote ? '<button id="m-rem-del" class="btn btn-danger" type="button">Borrar</button>' : ""}
      </div>
    </form>
    `
  );

  const dateEl = document.getElementById("m-rem-date");
  const timeEl = document.getElementById("m-rem-time");

  const syncChips = () => {
    document.querySelectorAll("#m-rem-date-chips [data-date]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-date") === dateEl.value);
    });
    document.querySelectorAll("#m-rem-time-chips [data-time]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-time") === timeEl.value);
    });
  };

  document.getElementById("m-rem-date-chips")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-date]");
    if (!b) return;
    dateEl.value = b.getAttribute("data-date");
    if (!dateEl.value) timeEl.value = "";
    syncChips();
  });

  document.getElementById("m-rem-time-chips")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-time]");
    if (!b) return;
    const t = b.getAttribute("data-time");
    timeEl.value = t;
    if (t && !dateEl.value) dateEl.value = todayYmd;
    syncChips();
  });

  dateEl?.addEventListener("change", syncChips);
  timeEl?.addEventListener("change", syncChips);

  document.getElementById("m-rem-del")?.addEventListener("click", async () => {
    await supabaseClient.from("inbox_notes").delete().eq("id", existingNote.id);
    closeModal();
    showToast("Recordatorio borrado.");
    await loadAgendaAndNotes();
  });

  document.getElementById("modal-reminder-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const content = document.getElementById("m-rem-content").value.trim();
    if (!content || !supabaseClient) return;

    const dVal = dateEl.value.trim();
    const tVal = timeEl.value.trim();
    let remindAt = null;
    if (dVal && tVal) {
      remindAt = new Date(`${dVal}T${tVal}:00`).toISOString();
    } else if (!dVal && tVal) {
      remindAt = new Date(`${todayYmd}T${tVal}:00`).toISOString();
    }

    const payload = {
      content,
      category: "recordatorio",
      project: "personal",
      priority: "normal",
      due_date: dVal || null,
      remind_at: remindAt,
      notified_at: null,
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
    if (dVal) state.selectedCalDate = dVal;
    closeModal();
    showToast(remindAt ? "Recordatorio con aviso Push guardado." : "Recordatorio guardado.");
    await loadAgendaAndNotes();
  });
}

function resolveReminderPreset(preset) {
  const now = new Date();
  const todayYmd = getLocalYmd(now);
  if (preset === "1h") {
    const dt = new Date(Date.now() + 60 * 60 * 1000);
    return { dueDate: getLocalYmd(dt), remindAt: dt.toISOString() };
  }
  if (preset === "today19") {
    let target = new Date(`${todayYmd}T19:00:00`);
    if (target.getTime() <= Date.now()) {
      const tom = addDaysYmd(todayYmd, 1);
      target = new Date(`${tom}T19:00:00`);
    }
    return { dueDate: getLocalYmd(target), remindAt: target.toISOString() };
  }
  if (preset === "tomorrow09") {
    const tom = addDaysYmd(todayYmd, 1);
    const target = new Date(`${tom}T09:00:00`);
    return { dueDate: tom, remindAt: target.toISOString() };
  }
  return { dueDate: null, remindAt: null };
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

  document.getElementById("cal-quick-jump")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-jump]");
    if (!pill) return;
    const jump = pill.getAttribute("data-jump");
    const todayYmd = getLocalYmd();
    if (jump === "today") {
      state.selectedCalDate = todayYmd;
      state.calCursorDate = new Date();
    } else if (jump === "tomorrow") {
      state.selectedCalDate = addDaysYmd(todayYmd, 1);
      const [y, m] = state.selectedCalDate.split("-").map(Number);
      state.calCursorDate = new Date(y, m - 1, 1);
    } else if (jump === "week") {
      state.calMonthExpanded = false;
      const toggleBtn = document.getElementById("cal-toggle-month-btn");
      if (toggleBtn) {
        toggleBtn.textContent = "Mes ▾";
        toggleBtn.setAttribute("aria-expanded", "false");
      }
      state.selectedCalDate = todayYmd;
      state.calCursorDate = new Date();
    }
    renderCalendarView();
  });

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
  document.getElementById("cal-day-add-rem-btn")?.addEventListener("click", () => {
    openReminderModal(null, state.selectedCalDate);
  });

  // Delegación en timeline, próximos días y recordatorios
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
      ev.stopPropagation();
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
      if (found) openReminderModal(found);
    }
  });

  document.getElementById("reminder-preset-chips")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-preset]");
    if (!pill) return;
    const preset = pill.getAttribute("data-preset") || "none";
    if (preset === "custom") {
      const input = document.getElementById("reminder-quick-input");
      const draft = input?.value.trim() || "";
      if (input) input.value = "";
      openReminderModal(null, state.selectedCalDate, draft);
      return;
    }
    state.reminderPreset = preset;
    document.querySelectorAll("#reminder-preset-chips .filter-pill").forEach((el) => {
      el.classList.toggle("is-active", el === pill);
    });
  });

  document.getElementById("reminder-quick-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const input = document.getElementById("reminder-quick-input");
    const content = input?.value.trim();
    if (!content || !supabaseClient) return;
    input.value = "";
    const { dueDate, remindAt } = resolveReminderPreset(state.reminderPreset || "none");
    const { error } = await supabaseClient.from("inbox_notes").insert({
      content,
      category: "recordatorio",
      project: "personal",
      priority: "normal",
      due_date: dueDate,
      remind_at: remindAt,
      is_shopping: false,
      done: false
    });
    if (error) {
      showToast(error.message);
      return;
    }
    showToast(remindAt ? "Recordatorio programado." : "Recordatorio guardado.");
    await loadAgendaAndNotes();
  });

  document.getElementById("reminders-filters")?.addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-remfilter]");
    if (!pill) return;
    state.currentReminderFilter = pill.getAttribute("data-remfilter") || "pending";
    document.querySelectorAll("#reminders-filters .filter-pill").forEach((el) => {
      el.classList.toggle("is-active", el === pill);
    });
    renderRemindersView();
  });
}
