// ============================================================================
// CHAT CONVERSACIONAL ESTILO GEMINI + MULTI-CONVERSACIÓN + MARKDOWN ENRIQUECIDO
// ============================================================================

import { CONFIG, STORAGE_KEYS, state } from "./config.js";
import { callEdgeFunction, supabaseClient } from "./auth.js";
import {
  compressImageFileToJpegBase64,
  escapeHtml,
  formatDateOnly,
  formatTimeOnly,
  renderRichMarkdown
} from "./utils.js";
import { closeDrawer, showToast, switchTab } from "./ui.js";
import { speakText, unlockSpeechSynthesis } from "./voice.js";

const GEMINI_SPARK_SVG = `
  <svg viewBox="0 0 24 24" width="20" height="20">
    <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" fill="url(#gem-grad)" />
  </svg>
`;

function scrollChatToBottom() {
  const mainScroll = document.getElementById("main-scroll");
  if (mainScroll) mainScroll.scrollTop = mainScroll.scrollHeight;
}

function hideWelcome() {
  const w = document.querySelector("#chat-thread .chat-welcome");
  if (w) w.classList.add("hidden");
}

function showWelcome() {
  const w = document.querySelector("#chat-thread .chat-welcome");
  if (w) w.classList.remove("hidden");
}

export function updateGreetingHeader() {
  const el = document.getElementById("chat-greeting");
  if (!el) return;
  const h = new Date().getHours();
  const salute = h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  el.textContent = `${salute}, Miguel`;
}

function saveLocalChatSnapshot() {
  try {
    window.localStorage.setItem(STORAGE_KEYS.CHAT_HISTORY, JSON.stringify(state.chatHistory.slice(-20)));
    if (state.activeConversationId) {
      window.localStorage.setItem(STORAGE_KEYS.ACTIVE_CONV_ID, state.activeConversationId);
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.ACTIVE_CONV_ID);
    }
  } catch {
    // Ignore
  }
}

function formatActionBadge(item) {
  const rec = item.record || {};
  if (item.type === "agenda_event") {
    const calLabel = item.google_synced ? " + Google" : "";
    const dateStr = rec.local_date ? `${formatDateOnly(rec.local_date)} ` : "";
    const hhmm = rec.local_time || (rec.event_date ? formatTimeOnly(rec.event_date) : "");
    return `Agenda${calLabel}: ${rec.title || "Evento"}${dateStr || hhmm ? ` (${dateStr}${hhmm})` : ""}`;
  }
  if (item.type === "update_agenda_event") {
    const dateStr = rec.local_date ? `${formatDateOnly(rec.local_date)} ` : "";
    const hhmm = rec.local_time || (rec.event_date ? formatTimeOnly(rec.event_date) : "");
    return `Cita actualizada: ${rec.title || "Evento"}${dateStr || hhmm ? ` (${dateStr}${hhmm})` : ""}`;
  }
  if (item.type === "delete_agenda_event") return `Cita borrada: ${rec.title || "Evento"}`;
  if (item.type === "price_radar") return `Chollo vigilado: ${rec.product_name}`;
  if (item.type === "inbox_note") {
    const rDate = rec.local_remind_date || rec.due_date;
    const rTime = rec.local_remind_time;
    const when = rDate || rTime ? ` (${rDate ? formatDateOnly(rDate) : ""}${rDate && rTime ? " · " : ""}${rTime || ""})` : "";
    return `Recordatorio${when}: ${String(rec.content || "").slice(0, 32)}`;
  }
  if (item.type === "update_training_plan") {
    const dStr = rec.planned_date ? formatDateOnly(rec.planned_date) : "";
    return `Entreno actualizado${dStr ? ` (${dStr})` : ""}`;
  }
  if (item.type === "shopping_item") return `Compra: ${rec.content || "Artículo"}`;
  if (item.type === "complete_note") return `Hecha: ${rec.content || "Nota"}`;
  if (item.type === "save_memory") return `Memoria: ${rec.topic || "Dato"}`;
  if (item.type === "delete_memory") return "Memoria olvidada";
  if (item.type === "complete_habit") return `Hábito: ${rec.name || "Completado"}`;
  if (item.type === "create_habit") return `Nuevo hábito: ${rec.name || "Hábito"}`;
  if (item.type === "running_rpe") return "Sensaciones guardadas";
  if (item.type === "log_run") return `Carrera: ${rec.distance_km ?? "?"} km`;
  return "Guardado";
}

function appendUserBubble(text, imagePreviewUrl = null) {
  hideWelcome();
  const thread = document.getElementById("chat-thread");
  const row = document.createElement("div");
  row.className = "msg-row is-user";
  const imgHtml = imagePreviewUrl
    ? `<img class="msg-user-img" src="${escapeHtml(imagePreviewUrl)}" alt="Imagen adjunta" />`
    : "";
  row.innerHTML = `<div class="msg-bubble">${imgHtml}<span>${escapeHtml(text)}</span></div>`;
  thread.appendChild(row);
  scrollChatToBottom();
  return row;
}

function appendTypingBubble() {
  hideWelcome();
  const thread = document.getElementById("chat-thread");
  const row = document.createElement("div");
  row.className = "msg-row is-ai";
  row.innerHTML = `
    <div class="msg-ai-wrap">
      <div class="msg-ai-avatar is-thinking">${GEMINI_SPARK_SVG}</div>
      <div class="msg-ai-body">
        <div class="gemini-skeleton"><span></span><span></span><span></span></div>
      </div>
    </div>
  `;
  thread.appendChild(row);
  scrollChatToBottom();
  return row;
}

function renderAiReplyIntoRow(row, data) {
  const transcriptHtml = data.transcript
    ? `<div class="msg-transcript">Escuchado: «${escapeHtml(data.transcript)}»</div>`
    : "";
  const executed = Array.isArray(data.executed) ? data.executed : [];
  const errors = Array.isArray(data.errors) ? data.errors : [];
  const followUps = Array.isArray(data.follow_ups) ? data.follow_ups : [];
  const replyText = data.reply || data.summary || "Listo.";

  let actionsHtml = "";
  if (executed.length > 0 || errors.length > 0) {
    const okTags = executed.map((it) => `<span class="action-tag">✓ ${escapeHtml(formatActionBadge(it))}</span>`).join("");
    const errTags = errors.map((er) => `<span class="action-tag is-err">! ${escapeHtml(er.error)}</span>`).join("");
    actionsHtml = `<div class="msg-actions">${okTags}${errTags}</div>`;
  }

  const followUpsHtml = followUps.length > 0
    ? `<div class="msg-followups">${followUps
        .slice(0, 2)
        .map((q) => `<button type="button" class="followup-chip" data-prompt="${escapeHtml(q)}">${escapeHtml(q)}</button>`)
        .join("")}</div>`
    : "";

  const routeLabels = {
    "auto-pro": "Auto · Pro",
    "auto-fast": "Auto · Flash",
    "auto-smart": "Auto · Flash",
    fast: "Rápido",
    pro: "Pro · Gemini 4"
  };
  const routeText = routeLabels[data.auto_route] || (data.model_used ? data.model_used.replace("gemini-", "") : "");

  row.innerHTML = `
    <div class="msg-ai-wrap">
      <div class="msg-ai-avatar">${GEMINI_SPARK_SVG}</div>
      <div class="msg-ai-body">
        ${transcriptHtml}
        <div class="msg-reply-text">${renderRichMarkdown(replyText)}</div>
        ${actionsHtml}
        ${followUpsHtml}
        <div class="msg-ai-footer">
          <button type="button" class="msg-tool-btn" data-action="speak-msg">🔊 Escuchar</button>
          <button type="button" class="msg-tool-btn" data-action="copy-msg">📋 Copiar</button>
          ${routeText ? `<span class="msg-route-tag">${escapeHtml(routeText)}</span>` : ""}
        </div>
      </div>
    </div>
  `;
  const bodyEl = row.querySelector(".msg-ai-body");
  if (bodyEl) bodyEl.dataset.plainText = data.spoken_reply || replyText;
  scrollChatToBottom();
}

function renderChatMessagesIntoThread(messages) {
  const thread = document.getElementById("chat-thread");
  if (!thread) return;
  thread.querySelectorAll(".msg-row").forEach((el) => el.remove());
  if (!Array.isArray(messages) || messages.length === 0) {
    state.chatHistory = [];
    showWelcome();
    return;
  }
  state.chatHistory = messages.slice(-24);
  for (const msg of state.chatHistory) {
    if (msg.role === "user") {
      appendUserBubble(msg.content);
    } else {
      const row = appendTypingBubble();
      renderAiReplyIntoRow(row, { reply: msg.content, executed: msg.executed || [] });
    }
  }
}

export function renderDrawerConversations() {
  const container = document.getElementById("drawer-conversations");
  if (!container) return;
  if (!state.conversations || state.conversations.length === 0) {
    container.innerHTML = '<div style="padding:4px 10px; font-size:12.5px; color:var(--text-muted);">Sin chats recientes</div>';
    return;
  }
  container.innerHTML = state.conversations
    .slice(0, 12)
    .map((c) => {
      const active = c.id === state.activeConversationId;
      return `
        <div class="drawer-conv-row">
          <button type="button" class="drawer-conv-btn ${active ? "is-active" : ""}" data-conv-id="${escapeHtml(c.id)}">💬 ${escapeHtml(c.title || "Conversación")}</button>
          <button type="button" class="drawer-conv-del" data-conv-del="${escapeHtml(c.id)}" title="Borrar">✕</button>
        </div>
      `;
    })
    .join("");
}

export async function loadConversationsList() {
  if (!state.currentSession) return;
  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "list_conversations" });
    state.conversations = Array.isArray(res.conversations) ? res.conversations : [];
    renderDrawerConversations();
  } catch {
    // Ignore if v4 not deployed yet
  }
}

export function startNewChat() {
  state.activeConversationId = null;
  state.chatHistory = [];
  saveLocalChatSnapshot();
  renderChatMessagesIntoThread([]);
  renderDrawerConversations();
  if (state.activeTab !== "voice") {
    switchTab("voice");
  }
}

export async function openConversationById(convId) {
  if (!convId || !state.currentSession) return;
  state.activeConversationId = convId;
  saveLocalChatSnapshot();
  renderDrawerConversations();
  closeDrawer();
  if (state.activeTab !== "voice") switchTab("voice");
  try {
    const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
      mode: "get_conversation",
      conversation_id: convId
    });
    renderChatMessagesIntoThread(res.messages || []);
    saveLocalChatSnapshot();
  } catch (err) {
    showToast(err.message);
  }
}

export async function restoreSavedChat() {
  try {
    const savedConv = window.localStorage.getItem(STORAGE_KEYS.ACTIVE_CONV_ID);
    if (savedConv) state.activeConversationId = savedConv;
    const raw = window.localStorage.getItem(STORAGE_KEYS.CHAT_HISTORY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (Array.isArray(saved) && saved.length > 0) {
        renderChatMessagesIntoThread(saved);
      }
    }
  } catch {
    state.chatHistory = [];
  }

  if (!supabaseClient || !state.currentSession) return;
  await loadConversationsList();

  try {
    if (state.activeConversationId) {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "get_conversation",
        conversation_id: state.activeConversationId
      });
      if (Array.isArray(res.messages) && res.messages.length > 0) {
        renderChatMessagesIntoThread(res.messages);
        saveLocalChatSnapshot();
      }
    } else if (state.chatHistory.length === 0 && state.conversations.length > 0) {
      state.activeConversationId = state.conversations[0].id;
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "get_conversation",
        conversation_id: state.activeConversationId
      });
      if (Array.isArray(res.messages) && res.messages.length > 0) {
        renderChatMessagesIntoThread(res.messages);
        saveLocalChatSnapshot();
        renderDrawerConversations();
      }
    }
  } catch {
    // Keep local snapshot
  }
}

export function syncComposerButtons() {
  const voiceText = document.getElementById("voice-text");
  const sendBtn = document.getElementById("send-voice-btn");
  const micBtn = document.getElementById("mic-btn");
  const liveBtn = document.getElementById("live-voice-btn");
  const hasContent = Boolean((voiceText?.value || "").trim()) || Boolean(state.pendingImageAttachment);
  if (sendBtn) sendBtn.classList.toggle("hidden", !hasContent);
  if (micBtn) micBtn.classList.toggle("hidden", hasContent);
  if (liveBtn) liveBtn.classList.toggle("hidden", hasContent);
}

function clearPendingChatImage() {
  state.pendingImageAttachment = null;
  const preview = document.getElementById("chat-image-preview");
  const thumb = document.getElementById("chat-image-thumb");
  const input = document.getElementById("chat-image-input");
  if (preview) preview.classList.add("hidden");
  if (thumb) thumb.src = "";
  if (input) input.value = "";
  syncComposerButtons();
}

export async function sendToGemini({
  text = "",
  audioBase64 = null,
  audioMimeType = null,
  imageBase64 = null,
  imageMimeType = null,
  imagePreviewUrl = null
}) {
  if (!state.currentSession) return null;
  if (state.activeTab !== "voice") switchTab("voice");

  const displayUserText = text || (audioBase64 ? "🎙️ Mensaje de voz" : "📷 Imagen");
  const userRow = appendUserBubble(displayUserText, imagePreviewUrl);
  const typingRow = appendTypingBubble();

  const sendBtn = document.getElementById("send-voice-btn");
  const micBtn = document.getElementById("mic-btn");
  const liveBtn = document.getElementById("live-voice-btn");
  if (sendBtn) sendBtn.disabled = true;
  if (micBtn) micBtn.disabled = true;
  if (liveBtn) liveBtn.disabled = true;

  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
    const data = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
      text,
      audioBase64,
      audioMimeType,
      imageBase64,
      imageMimeType,
      model_mode: state.currentModelMode,
      conversation_id: state.activeConversationId,
      timezone,
      history: state.chatHistory.slice(-10)
    });

    if (data.conversation_id) {
      const isNew = data.conversation_id !== state.activeConversationId;
      state.activeConversationId = data.conversation_id;
      if (isNew) loadConversationsList();
    }

    if (data.transcript && !text) {
      const span = userRow.querySelector(".msg-bubble span");
      if (span) span.textContent = data.transcript;
    }

    renderAiReplyIntoRow(typingRow, data);

    state.chatHistory.push({ role: "user", content: data.transcript || displayUserText });
    state.chatHistory.push({
      role: "assistant",
      content: data.reply || data.summary || "",
      executed: data.executed || []
    });
    saveLocalChatSnapshot();

    if (Array.isArray(data.executed) && data.executed.length > 0 && state.hooks.refreshAllData) {
      state.hooks.refreshAllData();
    }
    return data;
  } catch (err) {
    typingRow.innerHTML = `<div class="msg-ai-wrap"><div class="msg-ai-avatar">${GEMINI_SPARK_SVG}</div><div class="msg-ai-body" style="color: var(--danger);">Error: ${escapeHtml(err.message || err)}</div></div>`;
    return null;
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    if (micBtn) micBtn.disabled = false;
    if (liveBtn) liveBtn.disabled = false;
    syncComposerButtons();
  }
}

export function initChat() {
  const voiceForm = document.getElementById("voice-form");
  const voiceText = document.getElementById("voice-text");
  const attachBtn = document.getElementById("attach-img-btn");
  const imageInput = document.getElementById("chat-image-input");
  const imageClear = document.getElementById("chat-image-clear");
  const chatThread = document.getElementById("chat-thread");
  const drawerNewChat = document.getElementById("drawer-new-chat-btn");
  const drawerConvs = document.getElementById("drawer-conversations");

  syncComposerButtons();

  attachBtn?.addEventListener("click", () => imageInput?.click());
  imageInput?.addEventListener("change", async () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileToJpegBase64(file, 1100);
      state.pendingImageAttachment = { ...compressed, name: file.name || "Imagen" };
      const thumb = document.getElementById("chat-image-thumb");
      const label = document.getElementById("chat-image-label");
      const preview = document.getElementById("chat-image-preview");
      if (thumb) thumb.src = compressed.dataUrl;
      if (label) label.textContent = state.pendingImageAttachment.name;
      if (preview) preview.classList.remove("hidden");
      syncComposerButtons();
    } catch (err) {
      showToast(err.message || "No se pudo adjuntar la imagen.");
      clearPendingChatImage();
    }
  });
  imageClear?.addEventListener("click", clearPendingChatImage);

  voiceText?.addEventListener("input", () => {
    voiceText.style.height = "auto";
    voiceText.style.height = `${Math.min(voiceText.scrollHeight, 110)}px`;
    syncComposerButtons();
  });

  voiceText?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      voiceForm?.requestSubmit();
    }
  });

  voiceForm?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const text = (voiceText?.value || "").trim();
    const img = state.pendingImageAttachment;
    if (!text && !img) return;
    if (voiceText) {
      voiceText.value = "";
      voiceText.style.height = "auto";
    }
    clearPendingChatImage();
    await sendToGemini({
      text,
      imageBase64: img?.base64 || null,
      imageMimeType: img?.mimeType || null,
      imagePreviewUrl: img?.dataUrl || null
    });
  });

  chatThread?.addEventListener("click", async (ev) => {
    const chip = ev.target.closest(".quick-chip, .followup-chip");
    if (chip) {
      const prompt = chip.getAttribute("data-prompt");
      if (prompt) sendToGemini({ text: prompt });
      return;
    }
    const toolBtn = ev.target.closest("button[data-action]");
    if (!toolBtn) return;
    const action = toolBtn.getAttribute("data-action");
    const bodyEl = toolBtn.closest(".msg-ai-body");
    const plainText = bodyEl?.dataset?.plainText || bodyEl?.querySelector(".msg-reply-text")?.textContent || "";
    if (action === "copy-msg" && plainText) {
      try {
        await navigator.clipboard.writeText(plainText);
        showToast("Respuesta copiada.");
      } catch {
        showToast("No se pudo copiar.");
      }
    } else if (action === "speak-msg" && plainText) {
      unlockSpeechSynthesis();
      speakText(plainText);
    }
  });

  drawerNewChat?.addEventListener("click", () => {
    closeDrawer();
    startNewChat();
  });

  drawerConvs?.addEventListener("click", async (ev) => {
    const delBtn = ev.target.closest("[data-conv-del]");
    if (delBtn) {
      const id = delBtn.getAttribute("data-conv-del");
      try {
        await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "delete_conversation", conversation_id: id });
        if (state.activeConversationId === id) startNewChat();
        await loadConversationsList();
      } catch (err) {
        showToast(err.message);
      }
      return;
    }
    const convBtn = ev.target.closest("[data-conv-id]");
    if (convBtn) {
      await openConversationById(convBtn.getAttribute("data-conv-id"));
    }
  });
}
