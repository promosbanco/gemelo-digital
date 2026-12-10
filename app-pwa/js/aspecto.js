// ============================================================================
// ASPECTO: NOTAS PERSONALES PRIVADAS (NOTA / RAYADA)
// ============================================================================

import { STORAGE_KEYS, state } from "./config.js";
import { supabaseClient } from "./auth.js";
import { addDaysYmd, escapeHtml, getLocalYmd } from "./utils.js";
import { closeModal, openModal, showToast } from "./ui.js";

const INTEGRATIONS_PROVIDER = "aspect_notes";

let storageMode = "table"; // "table" | "integrations" | "local"

function normalizeKind(kind) {
  return String(kind || "").trim().toLowerCase() === "rayada" ? "rayada" : "nota";
}

function kindLabel(kind) {
  return normalizeKind(kind) === "rayada" ? "Rayada" : "Nota";
}

function normalizeNoteDate(rawDate) {
  const str = String(rawDate || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  return getLocalYmd();
}

function normalizeNoteRecord(item) {
  if (!item || typeof item !== "object") return null;
  const nowIso = new Date().toISOString();
  return {
    id: String(item.id || generateUuid()),
    note_date: normalizeNoteDate(item.note_date),
    kind: normalizeKind(item.kind),
    content: String(item.content || ""),
    created_at: item.created_at || nowIso,
    updated_at: item.updated_at || item.created_at || nowIso
  };
}

function sortAspectNotes(items) {
  return [...items].sort((a, b) => {
    const dateCmp = String(b.note_date || "").localeCompare(String(a.note_date || ""));
    if (dateCmp !== 0) return dateCmp;
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  });
}

function generateUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "");
  const status = Number(err.status || 0);
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    status === 404 ||
    /does not exist|could not find|404/i.test(msg)
  );
}

function readLocalAspectNotes() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.ASPECT_NOTES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortAspectNotes(parsed.map(normalizeNoteRecord).filter(Boolean));
  } catch {
    return [];
  }
}

function writeLocalAspectNotes(items) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.ASPECT_NOTES, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function formatAspectDateShort(ymd) {
  const safeYmd = normalizeNoteDate(ymd);
  const todayYmd = getLocalYmd();
  const yesterdayYmd = addDaysYmd(todayYmd, -1);
  const dt = new Date(`${safeYmd}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return safeYmd;

  if (safeYmd === todayYmd) {
    const dayMonth = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(dt);
    return `Hoy · ${dayMonth}`;
  }
  if (safeYmd === yesterdayYmd) {
    const dayMonth = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(dt);
    return `Ayer · ${dayMonth}`;
  }

  const currentYear = new Date().getFullYear();
  const opts = { weekday: "short", day: "numeric", month: "short" };
  if (dt.getFullYear() !== currentYear) opts.year = "numeric";
  const formatted = new Intl.DateTimeFormat("es-ES", opts).format(dt);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatAspectDateFull(ymd) {
  const safeYmd = normalizeNoteDate(ymd);
  const dt = new Date(`${safeYmd}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return safeYmd;
  const formatted = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(dt);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function commitAspectNotes(items) {
  const normalized = sortAspectNotes(items.map(normalizeNoteRecord).filter(Boolean));
  state.cachedAspectNotes = normalized;
  writeLocalAspectNotes(normalized);
  renderAspectNotes();
  return normalized;
}

async function readFromIntegrations() {
  const { data, error } = await supabaseClient
    .from("app_integrations")
    .select("config")
    .eq("provider", INTEGRATIONS_PROVIDER)
    .maybeSingle();
  return { data, error };
}

async function writeToIntegrations(items, extraConfig = {}) {
  const cleanItems = sortAspectNotes(items.map(normalizeNoteRecord).filter(Boolean));
  const { error } = await supabaseClient
    .from("app_integrations")
    .upsert(
      {
        provider: INTEGRATIONS_PROVIDER,
        config: { ...extraConfig, items: cleanItems }
      },
      { onConflict: "provider" }
    );
  return { error, items: cleanItems };
}

export async function loadAspectNotes() {
  if (!state.cachedAspectNotes || state.cachedAspectNotes.length === 0) {
    const local = readLocalAspectNotes();
    if (local.length > 0) {
      state.cachedAspectNotes = local;
    }
    renderAspectNotes();
  }

  if (!supabaseClient || !state.currentSession) {
    renderAspectNotes();
    return state.cachedAspectNotes;
  }

  const tableRes = await supabaseClient
    .from("aspect_notes")
    .select("*")
    .order("note_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);

  if (!tableRes.error) {
    storageMode = "table";
    let rows = tableRes.data || [];

    if (rows.length === 0) {
      const integRes = await readFromIntegrations();
      const integConfig = integRes.data?.config;
      if (
        !integRes.error &&
        integConfig &&
        Array.isArray(integConfig.items) &&
        integConfig.items.length > 0 &&
        !integConfig.migrated
      ) {
        const toInsert = integConfig.items
          .map(normalizeNoteRecord)
          .filter((item) => item && item.content.trim())
          .map((item) => ({
            id: item.id,
            note_date: item.note_date,
            kind: item.kind,
            content: item.content,
            created_at: item.created_at,
            updated_at: item.updated_at
          }));

        if (toInsert.length > 0) {
          const migrateRes = await supabaseClient.from("aspect_notes").insert(toInsert);
          if (!migrateRes.error) {
            await writeToIntegrations(integConfig.items, { ...integConfig, migrated: true }).catch(() => {});
            const refreshed = await supabaseClient
              .from("aspect_notes")
              .select("*")
              .order("note_date", { ascending: false })
              .order("created_at", { ascending: false })
              .limit(300);
            if (!refreshed.error) rows = refreshed.data || rows;
          }
        }
      }
    }

    return commitAspectNotes(rows);
  }

  if (isMissingTableError(tableRes.error)) {
    const integRes = await readFromIntegrations();
    if (!integRes.error) {
      storageMode = "integrations";
      const items = Array.isArray(integRes.data?.config?.items) ? integRes.data.config.items : [];
      return commitAspectNotes(items);
    }

    if (isMissingTableError(integRes.error)) {
      storageMode = "local";
      return commitAspectNotes(readLocalAspectNotes());
    }
  }

  renderAspectNotes();
  return state.cachedAspectNotes;
}

async function saveAspectNote({ id = null, note_date, kind, content }) {
  const cleanContent = String(content || "").trim();
  if (!cleanContent) throw new Error("Escribe algo antes de guardar.");

  const safeDate = normalizeNoteDate(note_date);
  const safeKind = normalizeKind(kind);
  const nowIso = new Date().toISOString();

  if (supabaseClient && state.currentSession && storageMode === "table") {
    if (id) {
      const res = await supabaseClient
        .from("aspect_notes")
        .update({ note_date: safeDate, kind: safeKind, content: cleanContent, updated_at: nowIso })
        .eq("id", id)
        .select()
        .single();
      if (!res.error && res.data) {
        const next = (state.cachedAspectNotes || []).map((n) => (n.id === id ? res.data : n));
        return commitAspectNotes(next);
      }
      if (!isMissingTableError(res.error)) {
        throw new Error(res.error?.message || "No se pudo actualizar la nota.");
      }
      storageMode = "integrations";
    } else {
      const res = await supabaseClient
        .from("aspect_notes")
        .insert({ note_date: safeDate, kind: safeKind, content: cleanContent })
        .select()
        .single();
      if (!res.error && res.data) {
        const next = [res.data, ...(state.cachedAspectNotes || [])];
        return commitAspectNotes(next);
      }
      if (!isMissingTableError(res.error)) {
        throw new Error(res.error?.message || "No se pudo guardar la nota.");
      }
      storageMode = "integrations";
    }
  }

  const current = [...(state.cachedAspectNotes || [])];
  let nextList;
  if (id) {
    const existing = current.find((n) => n.id === id);
    const updated = normalizeNoteRecord({
      ...(existing || {}),
      id,
      note_date: safeDate,
      kind: safeKind,
      content: cleanContent,
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso
    });
    nextList = existing ? current.map((n) => (n.id === id ? updated : n)) : [updated, ...current];
  } else {
    const created = normalizeNoteRecord({
      id: generateUuid(),
      note_date: safeDate,
      kind: safeKind,
      content: cleanContent,
      created_at: nowIso,
      updated_at: nowIso
    });
    nextList = [created, ...current];
  }

  if (supabaseClient && state.currentSession && storageMode === "integrations") {
    const integWrite = await writeToIntegrations(nextList);
    if (!integWrite.error) {
      return commitAspectNotes(integWrite.items);
    }
    if (!isMissingTableError(integWrite.error)) {
      throw new Error(integWrite.error.message || "No se pudo guardar en la nube.");
    }
    storageMode = "local";
  }

  return commitAspectNotes(nextList);
}

async function deleteAspectNote(id) {
  if (!id) return;

  if (supabaseClient && state.currentSession && storageMode === "table") {
    const res = await supabaseClient.from("aspect_notes").delete().eq("id", id);
    if (!res.error) {
      const next = (state.cachedAspectNotes || []).filter((n) => n.id !== id);
      return commitAspectNotes(next);
    }
    if (!isMissingTableError(res.error)) {
      throw new Error(res.error.message || "No se pudo eliminar.");
    }
    storageMode = "integrations";
  }

  const nextList = (state.cachedAspectNotes || []).filter((n) => n.id !== id);

  if (supabaseClient && state.currentSession && storageMode === "integrations") {
    const integWrite = await writeToIntegrations(nextList);
    if (!integWrite.error) {
      return commitAspectNotes(integWrite.items);
    }
    if (!isMissingTableError(integWrite.error)) {
      throw new Error(integWrite.error.message || "No se pudo eliminar.");
    }
    storageMode = "local";
  }

  return commitAspectNotes(nextList);
}

export function renderAspectNotes() {
  const listEl = document.getElementById("aspect-notes-list");
  if (!listEl) return;

  const allNotes = state.cachedAspectNotes || [];
  const notaCount = allNotes.filter((n) => normalizeKind(n.kind) === "nota").length;
  const rayadaCount = allNotes.filter((n) => normalizeKind(n.kind) === "rayada").length;

  const allBadge = document.getElementById("aspect-count-all");
  const notaBadge = document.getElementById("aspect-count-nota");
  const rayadaBadge = document.getElementById("aspect-count-rayada");
  if (allBadge) allBadge.textContent = String(allNotes.length);
  if (notaBadge) notaBadge.textContent = String(notaCount);
  if (rayadaBadge) rayadaBadge.textContent = String(rayadaCount);

  document.querySelectorAll("#aspect-filter-switch .seg-btn[data-aspect-filter]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-aspect-filter") === state.aspectFilter);
  });

  const q = String(state.aspectSearchQuery || "").trim().toLowerCase();
  const filtered = allNotes.filter((note) => {
    const kind = normalizeKind(note.kind);
    if (state.aspectFilter !== "all" && kind !== state.aspectFilter) return false;
    if (!q) return true;
    const shortDate = formatAspectDateShort(note.note_date).toLowerCase();
    return (
      String(note.content || "").toLowerCase().includes(q) ||
      String(note.note_date || "").toLowerCase().includes(q) ||
      shortDate.includes(q) ||
      kind.includes(q)
    );
  });

  if (filtered.length === 0) {
    let emptyText = "Aún no tienes notas aquí. Toca <strong>+ Nueva</strong> para escribir la primera.";
    if (q) {
      emptyText = `No hay entradas que coincidan con «${escapeHtml(state.aspectSearchQuery.trim())}».`;
    } else if (state.aspectFilter === "nota") {
      emptyText = "No tienes ninguna entrada marcada como <strong>Nota</strong> todavía.";
    } else if (state.aspectFilter === "rayada") {
      emptyText = "No tienes ninguna entrada marcada como <strong>Rayada</strong> todavía.";
    }
    listEl.innerHTML = `<div class="empty-box">${emptyText}</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((note) => {
      const kind = normalizeKind(note.kind);
      const badgeCls = kind === "rayada" ? "aspect-badge-rayada" : "aspect-badge-nota";
      const dateLabel = formatAspectDateShort(note.note_date);
      return `
        <article class="aspect-card is-${kind}" data-aspect-id="${escapeHtml(note.id)}" tabindex="0" role="button">
          <div class="aspect-card-head">
            <time class="aspect-date" datetime="${escapeHtml(note.note_date)}">${escapeHtml(dateLabel)}</time>
            <span class="aspect-badge ${badgeCls}">${kindLabel(kind)}</span>
          </div>
          <div class="aspect-card-body">${escapeHtml(note.content)}</div>
        </article>
      `;
    })
    .join("");
}

export function openAspectReadModal(note) {
  if (!note) return;
  const kind = normalizeKind(note.kind);
  const badgeCls = kind === "rayada" ? "aspect-badge-rayada" : "aspect-badge-nota";

  openModal(
    formatAspectDateShort(note.note_date),
    `
    <div class="aspect-read-header">
      <span class="aspect-read-date">${escapeHtml(formatAspectDateFull(note.note_date))}</span>
      <span class="aspect-badge ${badgeCls}">${kindLabel(kind)}</span>
    </div>
    <div class="aspect-read-body">${escapeHtml(note.content)}</div>
    <div class="aspect-read-actions">
      <button id="aspect-read-delete-btn" class="btn btn-danger btn-sm" type="button">Eliminar</button>
      <button id="aspect-read-edit-btn" class="btn btn-primary btn-sm" type="button">Editar</button>
    </div>
    `
  );

  document.getElementById("aspect-read-edit-btn")?.addEventListener("click", () => {
    openAspectNoteModal(note);
  });

  document.getElementById("aspect-read-delete-btn")?.addEventListener("click", async () => {
    if (!window.confirm("¿Eliminar esta entrada?")) return;
    try {
      await deleteAspectNote(note.id);
      closeModal();
      showToast("Eliminada.");
    } catch (err) {
      showToast(err?.message || "No se pudo eliminar.");
    }
  });
}

function countWords(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function openAspectNoteModal(existingNote = null) {
  const isEdit = Boolean(existingNote);
  const defaultDate = existingNote?.note_date ? normalizeNoteDate(existingNote.note_date) : getLocalYmd();
  const defaultKind = normalizeKind(existingNote?.kind || "nota");
  const initialContent = existingNote?.content || "";
  const initialPlaceholder = defaultKind === "rayada" ? "Escribe lo que te ronda la cabeza..." : "Escribe tu nota...";
  const wordCount = countWords(initialContent);

  openModal(
    isEdit ? "Editar entrada" : "Nueva entrada",
    `
    <form id="aspect-note-form" class="stack-form">
      <div class="field-row aspect-editor-controls">
        <div class="field">
          <label for="aspect-note-date">Fecha</label>
          <input id="aspect-note-date" type="date" required value="${escapeHtml(defaultDate)}" />
        </div>
        <div class="field">
          <label for="aspect-note-kind">Tipo</label>
          <select id="aspect-note-kind">
            <option value="nota" ${defaultKind === "nota" ? "selected" : ""}>Nota</option>
            <option value="rayada" ${defaultKind === "rayada" ? "selected" : ""}>Rayada</option>
          </select>
        </div>
      </div>

      <div class="field">
        <textarea
          id="aspect-note-content"
          class="aspect-textarea"
          required
          placeholder="${escapeHtml(initialPlaceholder)}"
        >${escapeHtml(initialContent)}</textarea>
      </div>

      <div class="aspect-editor-footer">
        ${
          isEdit
            ? '<button id="aspect-editor-delete-btn" class="btn btn-danger btn-sm" type="button">Eliminar</button>'
            : `<span id="aspect-word-count" class="aspect-word-count">${wordCount} ${wordCount === 1 ? "palabra" : "palabras"}</span>`
        }
        <div class="btn-group">
          <button id="aspect-editor-cancel-btn" class="btn btn-secondary btn-sm" type="button">Cancelar</button>
          <button id="aspect-editor-save-btn" class="btn btn-primary btn-sm" type="submit">Guardar</button>
        </div>
      </div>
    </form>
    `
  );

  const form = document.getElementById("aspect-note-form");
  const dateEl = document.getElementById("aspect-note-date");
  const kindEl = document.getElementById("aspect-note-kind");
  const contentEl = document.getElementById("aspect-note-content");
  const wordCountEl = document.getElementById("aspect-word-count");
  const saveBtn = document.getElementById("aspect-editor-save-btn");

  setTimeout(() => contentEl?.focus(), 60);

  kindEl?.addEventListener("change", () => {
    if (!contentEl) return;
    contentEl.placeholder =
      normalizeKind(kindEl.value) === "rayada"
        ? "Escribe lo que te ronda la cabeza..."
        : "Escribe tu nota...";
  });

  contentEl?.addEventListener("input", () => {
    if (!wordCountEl) return;
    const count = countWords(contentEl.value);
    wordCountEl.textContent = `${count} ${count === 1 ? "palabra" : "palabras"}`;
  });

  document.getElementById("aspect-editor-cancel-btn")?.addEventListener("click", closeModal);

  document.getElementById("aspect-editor-delete-btn")?.addEventListener("click", async () => {
    if (!existingNote) return;
    if (!window.confirm("¿Eliminar esta entrada?")) return;
    try {
      await deleteAspectNote(existingNote.id);
      closeModal();
      showToast("Eliminada.");
    } catch (err) {
      showToast(err?.message || "No se pudo eliminar.");
    }
  });

  form?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const contentVal = contentEl?.value || "";
    if (!contentVal.trim()) {
      showToast("Escribe algo antes de guardar.");
      contentEl?.focus();
      return;
    }

    if (saveBtn) saveBtn.disabled = true;
    try {
      await saveAspectNote({
        id: existingNote?.id || null,
        note_date: dateEl?.value || getLocalYmd(),
        kind: kindEl?.value || "nota",
        content: contentVal
      });
      closeModal();
      showToast(isEdit ? "Actualizada." : "Guardada.");
    } catch (err) {
      showToast(err?.message || "No se pudo guardar.");
      if (saveBtn) saveBtn.disabled = false;
    }
  });
}

export function initAspecto() {
  state.cachedAspectNotes = readLocalAspectNotes();

  document.getElementById("aspect-filter-switch")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".seg-btn[data-aspect-filter]");
    if (!btn) return;
    state.aspectFilter = btn.getAttribute("data-aspect-filter") || "all";
    renderAspectNotes();
  });

  document.getElementById("aspect-new-btn")?.addEventListener("click", () => {
    openAspectNoteModal(null);
  });

  document.getElementById("aspect-search-input")?.addEventListener("input", (ev) => {
    state.aspectSearchQuery = ev.target.value || "";
    renderAspectNotes();
  });

  const listEl = document.getElementById("aspect-notes-list");
  listEl?.addEventListener("click", (ev) => {
    const card = ev.target.closest("[data-aspect-id]");
    if (!card) return;
    const id = card.getAttribute("data-aspect-id");
    const note = (state.cachedAspectNotes || []).find((n) => n.id === id);
    if (note) openAspectReadModal(note);
  });

  listEl?.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    const card = ev.target.closest("[data-aspect-id]");
    if (!card) return;
    ev.preventDefault();
    const id = card.getAttribute("data-aspect-id");
    const note = (state.cachedAspectNotes || []).find((n) => n.id === id);
    if (note) openAspectReadModal(note);
  });

  renderAspectNotes();
}
