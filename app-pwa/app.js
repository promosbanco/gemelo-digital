// ============================================================================
// CONFIGURACIÓN EDITABLE DE LA PWA
// ============================================================================
const CONFIG = {
  SUPABASE_URL: "https://gzjyfandcewujfepuvfe.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6anlmYW5kY2V3dWpmZXB1dmZlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTM4MDYsImV4cCI6MjExMTg4OTgwNn0.JB_KdkEAK3xWYFc---0YXs-2zrzveT_EpGnKxtkF-Zg",
  VAPID_PUBLIC_KEY: "BPsNwpWUsJR1wEpCQ5KicQBPl1nRK9EfCfLl4c60PviwFr9SPrpW5dKe9xj4zxUzTtP6SiZSAb5VpShBgL4GSS8",
  EDGE_FUNCTION_NAME: "ingest-voice",
  APPLE_HEALTH_FUNCTION: "sync-apple-health"
};

(function () {
  const isConfigured =
    CONFIG.SUPABASE_URL.startsWith("https://") &&
    !CONFIG.SUPABASE_URL.includes("tu-proyecto") &&
    Boolean(CONFIG.SUPABASE_ANON_KEY);

  const TAB_TITLES = {
    voice: "Gemini",
    agenda: "Agenda y Notas",
    running: "Running & Apple Fitness",
    prices: "Radar de Precios",
    crypto: "Alertas Crypto"
  };

  const els = {
    loginView: document.getElementById("login-view"),
    appShell: document.getElementById("app-shell"),
    configWarning: document.getElementById("config-warning"),
    loginForm: document.getElementById("login-form"),
    loginEmail: document.getElementById("login-email"),
    loginPassword: document.getElementById("login-password"),
    loginError: document.getElementById("login-error"),
    topbarTitle: document.getElementById("topbar-title"),
    userEmailLabel: document.getElementById("user-email-label"),
    newChatBtn: document.getElementById("new-chat-btn"),
    pushBtn: document.getElementById("push-btn"),
    logoutBtn: document.getElementById("logout-btn"),
    mainScroll: document.getElementById("main-scroll"),
    chatThread: document.getElementById("chat-thread"),
    chatComposer: document.getElementById("chat-composer"),
    voiceForm: document.getElementById("voice-form"),
    voiceText: document.getElementById("voice-text"),
    micBtn: document.getElementById("mic-btn"),
    sendVoiceBtn: document.getElementById("send-voice-btn"),
    recordingPill: document.getElementById("recording-pill"),
    recordingTimer: document.getElementById("recording-timer"),
    cancelRecBtn: document.getElementById("cancel-rec-btn"),
    summaryNextEvent: document.getElementById("summary-next-event"),
    summaryNotesCount: document.getElementById("summary-notes-count"),
    summaryNextRun: document.getElementById("summary-next-run"),
    agendaList: document.getElementById("agenda-list"),
    notesList: document.getElementById("notes-list"),
    addAgendaFab: document.getElementById("add-agenda-fab"),
    addNoteFab: document.getElementById("add-note-fab"),
    trainingPlanList: document.getElementById("training-plan-list"),
    runningActivitiesList: document.getElementById("running-activities-list"),
    pricesList: document.getElementById("prices-list"),
    cryptoList: document.getElementById("crypto-list"),
    modalBackdrop: document.getElementById("modal-backdrop"),
    modalTitle: document.getElementById("modal-title"),
    modalBody: document.getElementById("modal-body"),
    modalClose: document.getElementById("modal-close"),
    toast: document.getElementById("toast")
  };

  if (!isConfigured) {
    els.configWarning.classList.remove("hidden");
  }

  const supabaseClient =
    window.supabase && isConfigured
      ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
      : null;

  let currentSession = null;
  let toastTimer = null;
  let chatHistory = [];
  let currentAgendaSubtab = "calendar";
  let currentNoteFilter = "all";

  // Estado de grabación rápida de audio
  let mediaRecorder = null;
  let audioStream = null;
  let audioChunks = [];
  let recordingCancelled = false;
  let recInterval = null;
  let recSeconds = 0;

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add("hidden");
    }, 3200);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSimpleMarkdown(text) {
    const safe = escapeHtml(text || "");
    return safe
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function sanitizeUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || ""));
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
    } catch {
      return "#";
    }
    return "#";
  }

  function formatDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat("es-ES", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    }).format(d);
  }

  function formatTimeOnly(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat("es-ES", {
      hour: "2-digit",
      minute: "2-digit"
    }).format(d);
  }

  function formatDateParts(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return { day: "—", month: "" };
    const day = new Intl.DateTimeFormat("es-ES", { day: "2-digit" }).format(d);
    const month = new Intl.DateTimeFormat("es-ES", { month: "short" }).format(d).replace(".", "");
    return { day, month };
  }

  function formatDateOnly(iso) {
    if (!iso) return "—";
    const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("es-ES", {
      weekday: "short",
      day: "2-digit",
      month: "short"
    }).format(d);
  }

  function formatPace(secPerKm) {
    const val = Number(secPerKm);
    if (!Number.isFinite(val) || val <= 0) return "—";
    const mins = Math.floor(val / 60);
    const secs = Math.round(val % 60);
    return `${mins}:${String(secs).padStart(2, "0")}/km`;
  }

  function formatDuration(totalSec) {
    const val = Number(totalSec);
    if (!Number.isFinite(val) || val <= 0) return "—";
    const hrs = Math.floor(val / 3600);
    const mins = Math.floor((val % 3600) / 60);
    const secs = Math.round(val % 60);
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || "");
        const commaIdx = res.indexOf(",");
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function callEdgeFunction(fnName, body) {
    if (!currentSession) throw new Error("Sesión no iniciada.");
    const response = await fetch(
      `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${fnName}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${currentSession.access_token}`
        },
        body: JSON.stringify(body)
      }
    );
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `HTTP ${response.status}`);
    }
    return data;
  }

  // Service Worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("Service Worker error:", err);
      });
    });
  }

  // Modales Bottom-Sheet
  function openModal(title, htmlContent) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = htmlContent;
    els.modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    els.modalBackdrop.classList.add("hidden");
    els.modalBody.innerHTML = "";
  }

  els.modalClose.addEventListener("click", closeModal);
  els.modalBackdrop.addEventListener("click", (ev) => {
    if (ev.target === els.modalBackdrop) closeModal();
  });

  // Navegación
  function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== `tab-${tabName}`);
    });
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-tab") === tabName);
    });
    els.topbarTitle.textContent = TAB_TITLES[tabName] || "Gemelo Digital";
    els.chatComposer.classList.toggle("hidden", tabName !== "voice");
    els.newChatBtn.classList.toggle("hidden", tabName !== "voice");
    els.mainScroll.scrollTop = 0;
  }

  function switchAgendaSubtab(subtab) {
    currentAgendaSubtab = subtab;
    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-subtab") === subtab);
    });
    document.getElementById("subpanel-calendar").classList.toggle("hidden", subtab !== "calendar");
    document.getElementById("subpanel-notes").classList.toggle("hidden", subtab !== "notes");
    els.addAgendaFab.classList.toggle("hidden", subtab !== "calendar");
    els.addNoteFab.classList.toggle("hidden", subtab !== "notes");
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
  });

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchAgendaSubtab(btn.getAttribute("data-subtab")));
  });

  document.getElementById("today-strip").addEventListener("click", (ev) => {
    const chip = ev.target.closest("[data-jump]");
    if (!chip) return;
    const target = chip.getAttribute("data-jump");
    if (target === "agenda") {
      switchTab("agenda");
      switchAgendaSubtab("calendar");
    } else if (target === "agenda-notes") {
      switchTab("agenda");
      switchAgendaSubtab("notes");
    } else if (target === "running") {
      switchTab("running");
    }
  });

  const VALID_TABS = new Set(["voice", "agenda", "running", "prices", "crypto"]);
  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  if (requestedTab && VALID_TABS.has(requestedTab)) {
    switchTab(requestedTab);
  }

  // Autenticación
  function setAuthenticatedUI(session) {
    currentSession = session;
    const isLoggedIn = Boolean(session && session.user);
    els.loginView.classList.toggle("hidden", isLoggedIn);
    els.appShell.classList.toggle("hidden", !isLoggedIn);

    if (isLoggedIn) {
      els.userEmailLabel.textContent = session.user.email || "Conectado";
      refreshAllData();
      updatePushButtonState();
    }
  }

  async function initAuth() {
    if (!supabaseClient) return;
    const { data } = await supabaseClient.auth.getSession();
    setAuthenticatedUI(data?.session || null);

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      setAuthenticatedUI(session);
    });
  }

  els.loginForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    els.loginError.textContent = "";
    const email = els.loginEmail.value.trim();
    const password = els.loginPassword.value;
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      els.loginError.textContent = error.message;
    }
  });

  els.logoutBtn.addEventListener("click", async () => {
    if (supabaseClient) await supabaseClient.auth.signOut();
  });

  // Web Push
  async function updatePushButtonState() {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      els.pushBtn.textContent = "Push n/d";
      els.pushBtn.disabled = true;
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      els.pushBtn.textContent = sub ? "Push Activo" : "Activar Push";
      els.pushBtn.classList.toggle("is-on", Boolean(sub));
    } catch {
      els.pushBtn.textContent = "Activar Push";
    }
  }

  els.pushBtn.addEventListener("click", async () => {
    if (!supabaseClient) return;
    if (!("Notification" in window) || !("PushManager" in window)) {
      showToast("En iPhone abre la app desde tu Pantalla de Inicio.");
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        await supabaseClient.from("push_subscriptions").delete().eq("endpoint", endpoint);
        els.pushBtn.textContent = "Activar Push";
        els.pushBtn.classList.remove("is-on");
        showToast("Push desactivado en este dispositivo.");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        showToast("Permiso de notificaciones denegado.");
        return;
      }

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(CONFIG.VAPID_PUBLIC_KEY)
      });

      const subJson = subscription.toJSON();
      const { error } = await supabaseClient.from("push_subscriptions").upsert(
        {
          endpoint: subJson.endpoint,
          p256dh: subJson.keys?.p256dh || "",
          auth: subJson.keys?.auth || ""
        },
        { onConflict: "endpoint" }
      );
      if (error) throw error;

      els.pushBtn.textContent = "Push Activo";
      els.pushBtn.classList.add("is-on");
      showToast("Notificaciones Push activadas.");
    } catch (err) {
      showToast(`Error Push: ${err.message || err}`);
    }
  });

  // ============================================================================
  // CHAT CON GEMINI + GRABACIÓN DE VOZ DIRECTA (SIN RETRASOS)
  // ============================================================================
  function scrollChatToBottom() {
    els.mainScroll.scrollTop = els.mainScroll.scrollHeight;
  }

  function hideWelcomeIfNeeded() {
    const welcome = els.chatThread.querySelector(".chat-welcome");
    if (welcome) welcome.classList.add("hidden");
  }

  function appendUserBubble(text) {
    hideWelcomeIfNeeded();
    const row = document.createElement("div");
    row.className = "msg-row is-user";
    row.innerHTML = `<div class="msg-bubble">${escapeHtml(text)}</div>`;
    els.chatThread.appendChild(row);
    scrollChatToBottom();
    return row;
  }

  function appendTypingBubble() {
    hideWelcomeIfNeeded();
    const row = document.createElement("div");
    row.className = "msg-row is-ai";
    row.innerHTML = `<div class="msg-bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div>`;
    els.chatThread.appendChild(row);
    scrollChatToBottom();
    return row;
  }

  function formatActionBadge(item) {
    const rec = item.record || {};
    if (item.type === "agenda_event") {
      const calLabel = item.google_synced ? " + Google Cal" : "";
      return `Agenda${calLabel}: ${rec.title || "Evento"}`;
    }
    if (item.type === "price_radar") {
      return `Radar: ${rec.product_name} (${rec.target_price} €)`;
    }
    if (item.type === "crypto_alert") {
      return `Crypto: ${rec.symbol} ${rec.condition} ${rec.threshold ?? ""}`;
    }
    if (item.type === "inbox_note") {
      return `Nota [${rec.category || "general"}]`;
    }
    if (item.type === "running_rpe") {
      return item.fallback ? "Nota Running guardada" : "Sensaciones guardadas";
    }
    return "Guardado";
  }

  function renderAiReplyIntoRow(row, data) {
    const transcriptHtml = data.transcript
      ? `<div class="msg-transcript">Escuchado: «${escapeHtml(data.transcript)}»</div>`
      : "";
    const executed = Array.isArray(data.executed) ? data.executed : [];
    const errors = Array.isArray(data.errors) ? data.errors : [];

    let actionsHtml = "";
    if (executed.length > 0 || errors.length > 0) {
      const okTags = executed
        .map((item) => `<span class="action-tag">✓ ${escapeHtml(formatActionBadge(item))}</span>`)
        .join("");
      const errTags = errors
        .map((err) => `<span class="action-tag is-err">! ${escapeHtml(err.error)}</span>`)
        .join("");
      actionsHtml = `<div class="msg-actions">${okTags}${errTags}</div>`;
    }

    row.innerHTML = `
      <div class="msg-bubble">
        ${transcriptHtml}
        <div>${formatSimpleMarkdown(data.reply || data.summary || "Listo.")}</div>
        ${actionsHtml}
      </div>
    `;
    scrollChatToBottom();
  }

  els.newChatBtn.addEventListener("click", () => {
    chatHistory = [];
    els.chatThread.querySelectorAll(".msg-row").forEach((el) => el.remove());
    const welcome = els.chatThread.querySelector(".chat-welcome");
    if (welcome) welcome.classList.remove("hidden");
  });

  els.chatThread.addEventListener("click", (ev) => {
    const chip = ev.target.closest(".quick-chip");
    if (!chip) return;
    const prompt = chip.getAttribute("data-prompt");
    if (prompt) sendToGemini({ text: prompt });
  });

  // Autoajuste del textarea
  els.voiceText.addEventListener("input", () => {
    els.voiceText.style.height = "auto";
    els.voiceText.style.height = `${Math.min(els.voiceText.scrollHeight, 110)}px`;
  });

  els.voiceText.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      els.voiceForm.requestSubmit();
    }
  });

  async function sendToGemini({ text = "", audioBase64 = null, audioMimeType = null }) {
    if (!currentSession) return;
    const displayUserText = text || "Nota de voz";
    const userRow = appendUserBubble(displayUserText);
    const typingRow = appendTypingBubble();

    els.sendVoiceBtn.disabled = true;
    els.micBtn.disabled = true;

    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
      const data = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        text,
        audioBase64,
        audioMimeType,
        timezone,
        history: chatHistory.slice(-8)
      });

      if (data.transcript && !text) {
        userRow.querySelector(".msg-bubble").textContent = data.transcript;
      }

      renderAiReplyIntoRow(typingRow, data);

      chatHistory.push({ role: "user", content: data.transcript || displayUserText });
      chatHistory.push({ role: "assistant", content: data.reply || data.summary || "" });

      if (Array.isArray(data.executed) && data.executed.length > 0) {
        refreshAllData();
      }
    } catch (err) {
      typingRow.innerHTML = `<div class="msg-bubble" style="color: var(--danger);">Error: ${escapeHtml(err.message || err)}</div>`;
    } finally {
      els.sendVoiceBtn.disabled = false;
      els.micBtn.disabled = false;
    }
  }

  els.voiceForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const text = els.voiceText.value.trim();
    if (!text) return;
    els.voiceText.value = "";
    els.voiceText.style.height = "auto";
    await sendToGemini({ text });
  });

  // Grabación directa de audio con MediaRecorder (ultrarrápida hacia Gemini en iOS/Desktop)
  function cleanupRecordingUI() {
    clearInterval(recInterval);
    recInterval = null;
    recSeconds = 0;
    els.micBtn.classList.remove("is-recording");
    els.recordingPill.classList.add("hidden");
    if (audioStream) {
      audioStream.getTracks().forEach((t) => t.stop());
      audioStream = null;
    }
  }

  function startSpeechFallback() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast("Usa el micrófono del teclado del iPhone o escribe tu mensaje.");
      els.voiceText.focus();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "es-ES";
    rec.interimResults = false;
    els.micBtn.classList.add("is-recording");
    rec.onresult = (e) => {
      const t = e.results?.[0]?.[0]?.transcript?.trim();
      if (t) sendToGemini({ text: t });
    };
    rec.onerror = () => showToast("No se pudo usar el micrófono.");
    rec.onend = () => els.micBtn.classList.remove("is-recording");
    rec.start();
  }

  els.cancelRecBtn.addEventListener("click", () => {
    recordingCancelled = true;
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    } else {
      cleanupRecordingUI();
    }
  });

  els.micBtn.addEventListener("click", async () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
      recordingCancelled = false;
      mediaRecorder.stop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      startSpeechFallback();
      return;
    }

    try {
      audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      mediaRecorder = mimeType ? new MediaRecorder(audioStream, { mimeType }) : new MediaRecorder(audioStream);
      audioChunks = [];
      recordingCancelled = false;

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunks.push(ev.data);
      };

      mediaRecorder.onstop = async () => {
        const finalMime = (mediaRecorder.mimeType || mimeType || "audio/mp4").split(";")[0];
        const blob = new Blob(audioChunks, { type: finalMime });
        cleanupRecordingUI();

        if (recordingCancelled || blob.size < 400) return;
        const base64 = await blobToBase64(blob);
        await sendToGemini({ audioBase64: base64, audioMimeType: finalMime });
      };

      mediaRecorder.start();
      recSeconds = 0;
      els.recordingTimer.textContent = "Grabando 0:00 · Toca el micro para enviar";
      els.micBtn.classList.add("is-recording");
      els.recordingPill.classList.remove("hidden");

      recInterval = setInterval(() => {
        recSeconds += 1;
        const mins = Math.floor(recSeconds / 60);
        const secs = String(recSeconds % 60).padStart(2, "0");
        els.recordingTimer.textContent = `Grabando ${mins}:${secs} · Toca el micro para enviar`;
        if (recSeconds >= 45 && mediaRecorder && mediaRecorder.state === "recording") {
          mediaRecorder.stop();
        }
      }, 1000);
    } catch {
      cleanupRecordingUI();
      startSpeechFallback();
    }
  });

  // ============================================================================
  // AGENDA & NOTAS (SINCRONIZADAS CON GOOGLE CALENDAR)
  // ============================================================================
  async function loadAgendaAndNotes() {
    if (!supabaseClient) return;

    const [agendaRes, notesRes] = await Promise.all([
      supabaseClient
        .from("agenda_events")
        .select("*")
        .order("event_date", { ascending: true })
        .limit(40),
      supabaseClient
        .from("inbox_notes")
        .select("*")
        .order("done", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(60)
    ]);

    const events = agendaRes.data || [];
    const upcomingEvent = events.find((e) => Date.parse(e.event_date) >= Date.now() - 3600 * 1000);
    els.summaryNextEvent.textContent = upcomingEvent
      ? `${upcomingEvent.title}`
      : "Despejada";

    if (agendaRes.error) {
      els.agendaList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(agendaRes.error.message)}</div>`;
    } else if (events.length === 0) {
      els.agendaList.innerHTML = '<div class="empty-box">No tienes citas próximas. Pulsa <strong>+ Evento</strong> o pídeselo a Gemini.</div>';
    } else {
      els.agendaList.innerHTML = events
        .map((evItem) => {
          const parts = formatDateParts(evItem.event_date);
          const calBadge = evItem.synced_google_cal
            ? '<span class="badge badge-success">Google Cal</span>'
            : '<span class="badge badge-warning">Solo local</span>';
          return `
            <article class="item-card">
              <div class="item-top">
                <div class="event-row">
                  <div class="date-box">
                    <strong>${escapeHtml(parts.day)}</strong>
                    <span>${escapeHtml(parts.month)}</span>
                  </div>
                  <div>
                    <h3 class="item-title">${escapeHtml(evItem.title)}</h3>
                    <div class="item-meta">${escapeHtml(formatTimeOnly(evItem.event_date))}${evItem.notes ? ` · ${escapeHtml(evItem.notes)}` : ""}</div>
                  </div>
                </div>
                ${calBadge}
              </div>
              <div class="item-actions">
                <button class="btn btn-danger btn-sm" type="button" data-action="delete-event" data-id="${escapeHtml(evItem.id)}">Borrar</button>
              </div>
            </article>
          `;
        })
        .join("");
    }

    const allNotes = notesRes.data || [];
    const pendingCount = allNotes.filter((n) => !n.done).length;
    els.summaryNotesCount.textContent = pendingCount === 1 ? "1 pendiente" : `${pendingCount} pendientes`;

    const filteredNotes =
      currentNoteFilter === "all"
        ? allNotes
        : allNotes.filter((n) => (n.category || "general").toLowerCase() === currentNoteFilter);

    if (notesRes.error) {
      els.notesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(notesRes.error.message)}</div>`;
    } else if (filteredNotes.length === 0) {
      els.notesList.innerHTML = '<div class="empty-box">No hay notas en esta categoría.</div>';
    } else {
      els.notesList.innerHTML = filteredNotes
        .map(
          (note) => `
          <article class="item-card">
            <div class="item-top">
              <div class="note-row">
                <input type="checkbox" data-action="toggle-note" data-id="${escapeHtml(note.id)}" ${note.done ? "checked" : ""} />
                <div>
                  <div class="item-title ${note.done ? "note-done" : ""}">${escapeHtml(note.content)}</div>
                  <div class="item-meta">
                    <span class="badge badge-accent">${escapeHtml(note.category || "general")}</span>
                    ${note.remind_at ? ` · ${escapeHtml(formatDateTime(note.remind_at))}` : ""}
                  </div>
                </div>
              </div>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-note" data-id="${escapeHtml(note.id)}">Borrar</button>
            </div>
          </article>
        `
        )
        .join("");
    }
  }

  document.getElementById("notes-filters").addEventListener("click", (ev) => {
    const pill = ev.target.closest("[data-cat]");
    if (!pill) return;
    currentNoteFilter = pill.getAttribute("data-cat") || "all";
    document.querySelectorAll("#notes-filters .filter-pill").forEach((el) => {
      el.classList.toggle("is-active", el.getAttribute("data-cat") === currentNoteFilter);
    });
    loadAgendaAndNotes();
  });

  els.addAgendaFab.addEventListener("click", () => {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    tomorrow.setMinutes(0, 0, 0);
    const localIso = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    openModal(
      "Nuevo evento en Google Calendar",
      `
      <form id="modal-agenda-form" class="stack-form">
        <div class="field">
          <label for="m-agenda-title">Título</label>
          <input id="m-agenda-title" type="text" required placeholder="Ej. Revisión coche" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-agenda-date">Fecha y hora</label>
            <input id="m-agenda-date" type="datetime-local" required value="${localIso}" />
          </div>
          <div class="field">
            <label for="m-agenda-dur">Duración (min)</label>
            <input id="m-agenda-dur" type="number" min="15" step="15" value="60" />
          </div>
        </div>
        <div class="field">
          <label for="m-agenda-notes">Notas (opcional)</label>
          <input id="m-agenda-notes" type="text" placeholder="Taller oficial / detalles" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">Guardar y sincronizar con Google</button>
      </form>
      `
    );

    document.getElementById("modal-agenda-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Sincronizando...";
      try {
        const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
          mode: "sync_calendar",
          title: document.getElementById("m-agenda-title").value.trim(),
          event_date: new Date(document.getElementById("m-agenda-date").value).toISOString(),
          duration_min: Number(document.getElementById("m-agenda-dur").value) || 60,
          notes: document.getElementById("m-agenda-notes").value.trim() || null
        });
        closeModal();
        showToast(res.google_synced ? "Guardado en tu Google Calendar." : "Guardado localmente en Agenda.");
        await loadAgendaAndNotes();
      } catch (err) {
        showToast(`Error: ${err.message}`);
        btn.disabled = false;
        btn.textContent = "Guardar y sincronizar con Google";
      }
    });
  });

  els.addNoteFab.addEventListener("click", () => {
    openModal(
      "Nueva nota rápida",
      `
      <form id="modal-note-form" class="stack-form">
        <div class="field">
          <label for="m-note-content">Contenido</label>
          <input id="m-note-content" type="text" required placeholder="Ej. Comprar pañales" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-note-cat">Categoría</label>
            <select id="m-note-cat">
              <option value="general">General</option>
              <option value="compras">Compras</option>
              <option value="familia">Familia</option>
              <option value="trabajo">Trabajo</option>
              <option value="salud">Salud</option>
              <option value="ideas">Ideas</option>
            </select>
          </div>
          <div class="field">
            <label for="m-note-remind">Recordar (opcional)</label>
            <input id="m-note-remind" type="datetime-local" />
          </div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Guardar nota</button>
      </form>
      `
    );

    document.getElementById("modal-note-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawRemind = document.getElementById("m-note-remind").value;
      const { error } = await supabaseClient.from("inbox_notes").insert({
        content: document.getElementById("m-note-content").value.trim(),
        category: document.getElementById("m-note-cat").value,
        remind_at: rawRemind ? new Date(rawRemind).toISOString() : null,
        done: false
      });
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      closeModal();
      showToast("Nota guardada.");
      await loadAgendaAndNotes();
    });
  });

  els.agendaList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='delete-event']");
    if (!btn || !supabaseClient) return;
    btn.disabled = true;
    try {
      await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "delete_calendar",
        event_id: btn.getAttribute("data-id")
      });
      showToast("Evento eliminado.");
      await loadAgendaAndNotes();
    } catch (err) {
      showToast(`Error: ${err.message}`);
      btn.disabled = false;
    }
  });

  els.notesList.addEventListener("change", async (ev) => {
    const checkbox = ev.target.closest("input[data-action='toggle-note']");
    if (!checkbox || !supabaseClient) return;
    await supabaseClient
      .from("inbox_notes")
      .update({ done: checkbox.checked })
      .eq("id", checkbox.getAttribute("data-id"));
    await loadAgendaAndNotes();
  });

  els.notesList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='delete-note']");
    if (!btn || !supabaseClient) return;
    await supabaseClient.from("inbox_notes").delete().eq("id", btn.getAttribute("data-id"));
    await loadAgendaAndNotes();
  });

  // ============================================================================
  // RUNNING (APPLE FITNESS + ENTRENADOR IA GEMINI)
  // ============================================================================
  async function loadRunning() {
    if (!supabaseClient) return;
    const todayIso = new Date().toISOString().slice(0, 10);

    const [planRes, actRes] = await Promise.all([
      supabaseClient
        .from("training_plan")
        .select("*")
        .gte("planned_date", todayIso)
        .order("planned_date", { ascending: true })
        .limit(12),
      supabaseClient
        .from("running_activities")
        .select("*")
        .order("activity_date", { ascending: false })
        .limit(12)
    ]);

    const plans = planRes.data || [];
    const nextPlan = plans.find((p) => p.status === "planned" || p.status === "adapted");
    els.summaryNextRun.textContent = nextPlan
      ? `${nextPlan.session_type} (${nextPlan.target_distance_km ?? "?"} km)`
      : "Sin sesiones";

    if (planRes.error) {
      els.trainingPlanList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(planRes.error.message)}</div>`;
    } else if (plans.length === 0) {
      els.trainingPlanList.innerHTML = '<div class="empty-box">No hay sesiones futuras planificadas.</div>';
    } else {
      const statusBadges = {
        planned: "badge-accent",
        adapted: "badge-warning",
        completed: "badge-success",
        skipped: "badge-danger"
      };
      const statusLabels = {
        planned: "Planificado",
        adapted: "Adaptado IA",
        completed: "Completado",
        skipped: "Saltado"
      };

      els.trainingPlanList.innerHTML = plans
        .map((row, idx) => {
          const reasonHtml = row.ai_adaptation_reason
            ? `<div class="ai-reason-box"><strong>Ajuste Gemini:</strong> ${escapeHtml(row.ai_adaptation_reason)}</div>`
            : "";
          return `
            <article class="item-card ${idx === 0 ? "is-highlight" : ""}">
              <div class="item-top">
                <div>
                  <h3 class="item-title">${escapeHtml(formatDateOnly(row.planned_date))} · ${escapeHtml(row.session_type)}</h3>
                  <div class="item-meta">${escapeHtml(row.description)}</div>
                </div>
                <span class="badge ${statusBadges[row.status] || "badge-accent"}">${escapeHtml(statusLabels[row.status] || row.status)}</span>
              </div>
              <div class="metrics-row">
                <span class="metric-pill">Distancia: <strong>${row.target_distance_km ?? "—"} km</strong></span>
                <span class="metric-pill">Ritmo obj.: <strong>${escapeHtml(row.target_pace || "Libre")}</strong></span>
              </div>
              ${reasonHtml}
              <div class="item-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-action="plan-status" data-id="${escapeHtml(row.id)}" data-status="completed">✓ Completado</button>
                <button class="btn btn-secondary btn-sm" type="button" data-action="plan-status" data-id="${escapeHtml(row.id)}" data-status="skipped">Saltar</button>
              </div>
            </article>
          `;
        })
        .join("");
    }

    const acts = actRes.data || [];
    if (actRes.error) {
      els.runningActivitiesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(actRes.error.message)}</div>`;
    } else if (acts.length === 0) {
      els.runningActivitiesList.innerHTML =
        '<div class="empty-box">Aún no hay carreras registradas. Pulsa <strong>Apple Fitness</strong> para conectar tu iPhone Watch o <strong>+ Carrera</strong> para añadir una.</div>';
    } else {
      const sourceNames = {
        apple_fitness: "Apple Fitness",
        manual: "Manual",
        strava: "Strava"
      };
      els.runningActivitiesList.innerHTML = acts
        .map((act) => {
          const srcLabel = sourceNames[act.source] || "Apple Fitness";
          const notesHtml = act.rpe_notes
            ? `<div class="item-meta"><strong>Sensaciones:</strong> ${escapeHtml(act.rpe_notes)}</div>`
            : '<div class="item-meta">Toca «Sensaciones» o díselo a Gemini para registrar cómo te encontraste.</div>';
          return `
            <article class="item-card">
              <div class="item-top">
                <div>
                  <h3 class="item-title">${escapeHtml(act.name)}</h3>
                  <div class="item-meta">${escapeHtml(formatDateTime(act.activity_date))} · ${escapeHtml(srcLabel)}</div>
                </div>
                <span class="badge badge-success">${Number(act.distance_km).toFixed(2)} km</span>
              </div>
              <div class="metrics-row">
                <span class="metric-pill">Ritmo: <strong>${escapeHtml(formatPace(act.avg_pace_sec_km))}</strong></span>
                <span class="metric-pill">Tiempo: <strong>${escapeHtml(formatDuration(act.moving_time_sec))}</strong></span>
                <span class="metric-pill">FC med/máx: <strong>${act.avg_hr ? Math.round(act.avg_hr) : "—"}/${act.max_hr ? Math.round(act.max_hr) : "—"}</strong></span>
                <span class="metric-pill">Desnivel: <strong>${act.elevation_gain ? `${Math.round(act.elevation_gain)} m` : "—"}</strong></span>
              </div>
              ${notesHtml}
              <div class="item-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-action="edit-rpe" data-id="${escapeHtml(act.id)}" data-current="${escapeHtml(act.rpe_notes || "")}">
                  Sensaciones
                </button>
              </div>
            </article>
          `;
        })
        .join("");
    }
  }

  document.getElementById("apple-fitness-btn").addEventListener("click", () => {
    const endpoint = `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${CONFIG.APPLE_HEALTH_FUNCTION}`;
    openModal(
      "Conectar Apple Fitness (Atajos iPhone)",
      `
      <div class="stack-form">
        <p class="item-meta" style="margin:0;">
          Apple no ofrece API web directa fuera del iPhone, pero con la app nativa <strong>Atajos (Shortcuts)</strong> tu Apple Watch enviará cada carrera automáticamente al terminar:
        </p>
        <ol class="steps-list">
          <li>Abre <strong>Atajos -> Automatización -> + -> Entreno</strong> (Cuando finalice: <em>Correr</em>, Ejecutar de inmediato).</li>
          <li>Añade la acción <strong>Buscar muestras de Salud</strong> o <strong>Obtener detalles de Entreno</strong> (Distancia, Duración, FC media).</li>
          <li>Añade la acción <strong>Obtener contenido de URL</strong> con método <strong>POST</strong> hacia:</li>
        </ol>
        <div class="code-box" id="af-endpoint-box">${escapeHtml(endpoint)}</div>
        <button id="copy-af-url" class="btn btn-secondary btn-sm" type="button">Copiar URL del webhook</button>
        <div class="code-box">Cabecera (Header):
x-apple-health-secret: TU_APPLE_HEALTH_SECRET

Cuerpo JSON:
{
  "name": "Carrera Apple Watch",
  "distance_km": [Distancia],
  "duration_min": [Duración en min],
  "avg_hr": [FC media],
  "source": "apple_fitness"
}</div>
      </div>
      `
    );

    document.getElementById("copy-af-url").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(endpoint);
        showToast("URL copiada al portapapeles.");
      } catch {
        showToast("Copia la URL manualmente del recuadro.");
      }
    });
  });

  document.getElementById("adapt-plan-btn").addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = "Analizando...";
    try {
      const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, { mode: "adapt_only" });
      showToast(res.coach_summary || "Plan actualizado por Gemini.");
      await loadRunning();
    } catch (err) {
      showToast(`Error IA: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "Adaptar con IA";
    }
  });

  document.getElementById("add-run-fab").addEventListener("click", () => {
    const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    openModal(
      "Registrar carrera de Apple Fitness",
      `
      <form id="modal-run-form" class="stack-form">
        <div class="field">
          <label for="m-run-name">Nombre de la sesión</label>
          <input id="m-run-name" type="text" required value="Carrera Apple Fitness" />
        </div>
        <div class="field">
          <label for="m-run-date">Fecha y hora</label>
          <input id="m-run-date" type="datetime-local" required value="${nowLocal}" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-run-dist">Distancia (km)</label>
            <input id="m-run-dist" type="number" step="0.01" min="0.1" required placeholder="8.5" />
          </div>
          <div class="field">
            <label for="m-run-min">Duración (min)</label>
            <input id="m-run-min" type="number" step="0.5" min="1" required placeholder="45" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-run-hr">FC media (ppm)</label>
            <input id="m-run-hr" type="number" min="50" max="220" placeholder="148" />
          </div>
          <div class="field">
            <label for="m-run-elev">Desnivel + (m)</label>
            <input id="m-run-elev" type="number" min="0" placeholder="65" />
          </div>
        </div>
        <div class="field">
          <label for="m-run-rpe">Sensaciones (opcional)</label>
          <input id="m-run-rpe" type="text" placeholder="Ej. Piernas algo cargadas al final" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">Guardar y adaptar plan con Gemini</button>
      </form>
      `
    );

    document.getElementById("modal-run-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Guardando y adaptando...";
      try {
        const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
          name: document.getElementById("m-run-name").value.trim(),
          activity_date: new Date(document.getElementById("m-run-date").value).toISOString(),
          distance_km: Number(document.getElementById("m-run-dist").value),
          duration_min: Number(document.getElementById("m-run-min").value),
          avg_hr: document.getElementById("m-run-hr").value ? Number(document.getElementById("m-run-hr").value) : null,
          elevation_gain: document.getElementById("m-run-elev").value ? Number(document.getElementById("m-run-elev").value) : null,
          rpe_notes: document.getElementById("m-run-rpe").value.trim() || null,
          source: "apple_fitness",
          adapt_plan: true
        });
        closeModal();
        showToast(res.coach_summary || "Entreno registrado.");
        await loadRunning();
      } catch (err) {
        showToast(`Error: ${err.message}`);
        btn.disabled = false;
        btn.textContent = "Guardar y adaptar plan con Gemini";
      }
    });
  });

  els.trainingPlanList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='plan-status']");
    if (!btn || !supabaseClient) return;
    await supabaseClient
      .from("training_plan")
      .update({ status: btn.getAttribute("data-status") })
      .eq("id", btn.getAttribute("data-id"));
    await loadRunning();
  });

  els.runningActivitiesList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='edit-rpe']");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const current = btn.getAttribute("data-current") || "";
    openModal(
      "Sensaciones del entreno",
      `
      <form id="modal-rpe-form" class="stack-form">
        <div class="field">
          <label for="m-rpe-text">¿Cómo te encontraste?</label>
          <textarea id="m-rpe-text" rows="3" placeholder="Ej. Buena energía, ritmo cómodo en Z2">${escapeHtml(current)}</textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Guardar sensaciones</button>
      </form>
      `
    );
    document.getElementById("modal-rpe-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = document.getElementById("m-rpe-text").value.trim() || null;
      await supabaseClient.from("running_activities").update({ rpe_notes: val }).eq("id", id);
      closeModal();
      showToast("Sensaciones guardadas.");
      await loadRunning();
    });
  });

  // ============================================================================
  // RADAR DE PRECIOS
  // ============================================================================
  async function loadPrices() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient
      .from("price_radar")
      .select("*")
      .order("active", { ascending: false })
      .order("product_name", { ascending: true });

    if (error) {
      els.pricesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(error.message)}</div>`;
      return;
    }
    if (!data || data.length === 0) {
      els.pricesList.innerHTML = '<div class="empty-box">No hay productos vigilados. Pulsa <strong>+ Vigilar</strong> o díselo a Gemini.</div>';
      return;
    }

    els.pricesList.innerHTML = data
      .map((row) => {
        const hit = row.last_price !== null && Number(row.last_price) <= Number(row.target_price);
        const badge = !row.active
          ? '<span class="badge badge-warning">Pausado</span>'
          : hit
          ? '<span class="badge badge-success">En objetivo</span>'
          : '<span class="badge badge-accent">Vigilando</span>';
        return `
          <article class="item-card">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(row.product_name)}</h3>
                <div class="item-meta">${escapeHtml(row.store || "Tienda web")} · Rev: ${escapeHtml(formatDateTime(row.last_checked_at))}</div>
              </div>
              ${badge}
            </div>
            <div class="metrics-row">
              <span class="metric-pill">Objetivo: <strong>${escapeHtml(row.target_price)} €</strong></span>
              <span class="metric-pill">Último: <strong>${row.last_price !== null ? `${escapeHtml(row.last_price)} €` : "Pendiente"}</strong></span>
            </div>
            <div class="item-actions">
              <a class="btn btn-secondary btn-sm" href="${escapeHtml(sanitizeUrl(row.url))}" target="_blank" rel="noopener noreferrer">Abrir</a>
              <button class="btn btn-secondary btn-sm" type="button" data-action="toggle-price" data-id="${escapeHtml(row.id)}" data-active="${row.active}">
                ${row.active ? "Pausar" : "Activar"}
              </button>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-price" data-id="${escapeHtml(row.id)}">Borrar</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  document.getElementById("add-price-fab").addEventListener("click", () => {
    openModal(
      "Vigilar precio",
      `
      <form id="modal-price-form" class="stack-form">
        <div class="field">
          <label for="m-price-name">Producto</label>
          <input id="m-price-name" type="text" required placeholder="Ej. Zapatillas Pegasus 41" />
        </div>
        <div class="field">
          <label for="m-price-url">URL del producto</label>
          <input id="m-price-url" type="url" required placeholder="https://www.amazon.es/..." />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-price-target">Precio objetivo (€)</label>
            <input id="m-price-target" type="number" step="0.01" min="0.01" required placeholder="99.90" />
          </div>
          <div class="field">
            <label for="m-price-store">Tienda (opcional)</label>
            <input id="m-price-store" type="text" placeholder="Amazon" />
          </div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Empezar a vigilar</button>
      </form>
      `
    );

    document.getElementById("modal-price-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const { error } = await supabaseClient.from("price_radar").insert({
        product_name: document.getElementById("m-price-name").value.trim(),
        url: document.getElementById("m-price-url").value.trim(),
        target_price: Number(document.getElementById("m-price-target").value),
        store: document.getElementById("m-price-store").value.trim() || null,
        active: true
      });
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      closeModal();
      showToast("Producto añadido al radar.");
      await loadPrices();
    });
  });

  els.pricesList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const action = btn.getAttribute("data-action");
    if (action === "toggle-price") {
      const current = btn.getAttribute("data-active") === "true";
      await supabaseClient.from("price_radar").update({ active: !current }).eq("id", id);
      await loadPrices();
    } else if (action === "delete-price") {
      await supabaseClient.from("price_radar").delete().eq("id", id);
      await loadPrices();
    }
  });

  // ============================================================================
  // ALERTAS CRYPTO
  // ============================================================================
  async function loadCrypto() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient
      .from("crypto_alerts")
      .select("*")
      .order("active", { ascending: false })
      .order("symbol", { ascending: true });

    if (error) {
      els.cryptoList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(error.message)}</div>`;
      return;
    }
    if (!data || data.length === 0) {
      els.cryptoList.innerHTML = '<div class="empty-box">No hay alertas crypto activas. Pulsa <strong>+ Alerta</strong> o pídeselo a Gemini.</div>';
      return;
    }

    const labels = { above: "Sube de", below: "Baja de", signal: "Variación 24h ≥" };
    els.cryptoList.innerHTML = data
      .map((row) => {
        const unit = row.condition === "signal" ? "%" : " USD";
        const condText = `${labels[row.condition] || row.condition} ${row.threshold ?? "—"}${row.threshold !== null ? unit : ""}`;
        return `
          <article class="item-card">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(row.symbol)} · ${escapeHtml(condText)}</h3>
                <div class="item-meta">Último aviso: ${escapeHtml(formatDateTime(row.last_triggered_at))}</div>
              </div>
              <span class="badge ${row.active ? "badge-accent" : "badge-warning"}">${row.active ? "Activa" : "Pausada"}</span>
            </div>
            <div class="item-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-action="toggle-crypto" data-id="${escapeHtml(row.id)}" data-active="${row.active}">
                ${row.active ? "Pausar" : "Activar"}
              </button>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-crypto" data-id="${escapeHtml(row.id)}">Borrar</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  document.getElementById("add-crypto-fab").addEventListener("click", () => {
    openModal(
      "Nueva alerta Crypto",
      `
      <form id="modal-crypto-form" class="stack-form">
        <div class="field-row">
          <div class="field">
            <label for="m-crypto-symbol">Símbolo</label>
            <input id="m-crypto-symbol" type="text" required placeholder="BTC, ETH, SOL" />
          </div>
          <div class="field">
            <label for="m-crypto-cond">Condición</label>
            <select id="m-crypto-cond">
              <option value="below">Baja de (≤)</option>
              <option value="above">Sube de (≥)</option>
              <option value="signal">Señal % 24h</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="m-crypto-threshold">Umbral (USD o %)</label>
          <input id="m-crypto-threshold" type="number" step="any" placeholder="Ej. 85000" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">Crear alerta</button>
      </form>
      `
    );

    document.getElementById("modal-crypto-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawThreshold = document.getElementById("m-crypto-threshold").value;
      const { error } = await supabaseClient.from("crypto_alerts").insert({
        symbol: document.getElementById("m-crypto-symbol").value.trim().toUpperCase(),
        condition: document.getElementById("m-crypto-cond").value,
        threshold: rawThreshold === "" ? null : Number(rawThreshold),
        active: true
      });
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      closeModal();
      showToast("Alerta crypto creada.");
      await loadCrypto();
    });
  });

  els.cryptoList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const action = btn.getAttribute("data-action");
    if (action === "toggle-crypto") {
      const current = btn.getAttribute("data-active") === "true";
      await supabaseClient.from("crypto_alerts").update({ active: !current }).eq("id", id);
      await loadCrypto();
    } else if (action === "delete-crypto") {
      await supabaseClient.from("crypto_alerts").delete().eq("id", id);
      await loadCrypto();
    }
  });

  async function refreshAllData() {
    await Promise.all([loadAgendaAndNotes(), loadRunning(), loadPrices(), loadCrypto()]);
  }

  initAuth();
})();
