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
    running: "San Silvestre Sub 45",
    prices: "Radar Chollómetro",
    crypto: "Alertas Crypto"
  };

  const els = {
    authBoot: document.getElementById("auth-boot"),
    loginView: document.getElementById("login-view"),
    appShell: document.getElementById("app-shell"),
    configWarning: document.getElementById("config-warning"),
    loginForm: document.getElementById("login-form"),
    loginEmail: document.getElementById("login-email"),
    loginPassword: document.getElementById("login-password"),
    loginRemember: document.getElementById("login-remember"),
    loginError: document.getElementById("login-error"),
    topbarTitle: document.getElementById("topbar-title"),
    userEmailLabel: document.getElementById("user-email-label"),
    newChatBtn: document.getElementById("new-chat-btn"),
    pushBtn: document.getElementById("push-btn"),
    logoutBtn: document.getElementById("logout-btn"),
    mainScroll: document.getElementById("main-scroll"),
    dailyDateLabel: document.getElementById("daily-date-label"),
    dailyBriefingBtn: document.getElementById("daily-briefing-btn"),
    dailyToggleBtn: document.getElementById("daily-toggle-btn"),
    dailyDetails: document.getElementById("daily-details"),
    dailyEventsPreview: document.getElementById("daily-events-preview"),
    dailyNotesPreview: document.getElementById("daily-notes-preview"),
    dailyBriefingOutput: document.getElementById("daily-briefing-output"),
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
    syncCalBtn: document.getElementById("sync-cal-btn"),
    calSyncStatus: document.getElementById("cal-sync-status"),
    agendaList: document.getElementById("agenda-list"),
    notesList: document.getElementById("notes-list"),
    addAgendaFab: document.getElementById("add-agenda-fab"),
    addNoteFab: document.getElementById("add-note-fab"),
    raceCountdownLabel: document.getElementById("race-countdown-label"),
    nextWorkoutGuide: document.getElementById("next-workout-guide"),
    trainingPlanList: document.getElementById("training-plan-list"),
    runningActivitiesList: document.getElementById("running-activities-list"),
    instantDealForm: document.getElementById("instant-deal-form"),
    instantDealInput: document.getElementById("instant-deal-input"),
    instantDealBtn: document.getElementById("instant-deal-btn"),
    scanDealsBtn: document.getElementById("scan-deals-btn"),
    dealTipsBox: document.getElementById("deal-tips-box"),
    dealFindingsList: document.getElementById("deal-findings-list"),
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

  // ============================================================================
  // ALMACENAMIENTO PERSISTENTE MULTI-CAPA PARA iOS PWA (localStorage + IDB + Cookie)
  // ============================================================================
  const PROJECT_REF = (() => {
    try {
      return new URL(CONFIG.SUPABASE_URL).hostname.split(".")[0] || "gemelo";
    } catch {
      return "gemelo";
    }
  })();
  const AUTH_STORAGE_KEY = `sb-${PROJECT_REF}-auth-token`;
  const SAVED_EMAIL_KEY = "gemelo_saved_email";
  const CHAT_STORAGE_KEY = "gemelo_chat_history_v2";
  const DAILY_COLLAPSED_KEY = "gemelo_daily_collapsed";
  const NEXT_WORKOUT_KEY = "gemelo_next_workout_v2";

  const IDB_NAME = "gemelo_digital_auth_db";
  const IDB_STORE = "kv";

  function openAuthIdb() {
    return new Promise((resolve) => {
      if (!("indexedDB" in window)) {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbGet(key) {
    const db = await openAuthIdb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbSet(key, value) {
    const db = await openAuthIdb();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, "readwrite");
        if (value === null || value === undefined) {
          tx.objectStore(IDB_STORE).delete(key);
        } else {
          tx.objectStore(IDB_STORE).put(value, key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  function setBackupCookie(name, value) {
    try {
      const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
      if (!value) {
        document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; SameSite=Lax${secureFlag}`;
        return;
      }
      const encoded = encodeURIComponent(value);
      if (encoded.length <= 3600) {
        document.cookie = `${encodeURIComponent(name)}=${encoded}; Path=/; Max-Age=31536000; SameSite=Lax${secureFlag}`;
      }
    } catch {
      // Ignore cookie write errors
    }
  }

  function getBackupCookie(name) {
    try {
      const prefix = `${encodeURIComponent(name)}=`;
      const hit = document.cookie.split("; ").find((row) => row.startsWith(prefix));
      return hit ? decodeURIComponent(hit.slice(prefix.length)) : null;
    } catch {
      return null;
    }
  }

  const persistentAuthStorage = {
    getItem(key) {
      try {
        return window.localStorage.getItem(key) || getBackupCookie(key);
      } catch {
        return getBackupCookie(key);
      }
    },
    setItem(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignore quota errors
      }
      setBackupCookie(key, value);
      idbSet(key, value);
    },
    removeItem(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore
      }
      setBackupCookie(key, "");
      idbSet(key, null);
    }
  };

  async function restorePersistedAuthBeforeInit() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
      }
    } catch {
      // Ignore
    }

    let existing = null;
    try {
      existing = window.localStorage.getItem(AUTH_STORAGE_KEY);
    } catch {
      existing = null;
    }

    if (!existing) {
      const fromIdb = await idbGet(AUTH_STORAGE_KEY);
      const fromCookie = getBackupCookie(AUTH_STORAGE_KEY);
      const restored = fromIdb || fromCookie;
      if (restored) {
        try {
          window.localStorage.setItem(AUTH_STORAGE_KEY, restored);
        } catch {
          // Ignore
        }
      }
    } else {
      idbSet(AUTH_STORAGE_KEY, existing);
      setBackupCookie(AUTH_STORAGE_KEY, existing);
    }
  }

  const supabaseClient =
    window.supabase && isConfigured
      ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storageKey: AUTH_STORAGE_KEY,
            storage: persistentAuthStorage
          }
        })
      : null;

  let currentSession = null;
  let toastTimer = null;
  let chatHistory = [];
  let currentAgendaSubtab = "calendar";
  let currentNoteFilter = "all";
  let lastGoogleSyncAt = 0;
  let syncInProgress = false;
  let currentNextWorkout = null;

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
    }, 3400);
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

  function getLocalYmd(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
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

  async function ensureFreshSession() {
    if (!supabaseClient) return null;
    const { data } = await supabaseClient.auth.getSession();
    let session = data?.session || currentSession;
    if (session && session.expires_at && session.expires_at * 1000 < Date.now() + 90 * 1000) {
      const { data: refreshed } = await supabaseClient.auth.refreshSession();
      if (refreshed?.session) session = refreshed.session;
    }
    if (session) currentSession = session;
    return session;
  }

  async function callEdgeFunction(fnName, body) {
    let session = await ensureFreshSession();
    if (!session) throw new Error("Sesión no iniciada.");

    const invoke = async (token) => {
      const response = await fetch(
        `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${fnName}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: CONFIG.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(body)
        }
      );
      let data = {};
      try {
        data = await response.json();
      } catch {
        data = { ok: false, error: `HTTP ${response.status}` };
      }
      return { response, data };
    };

    let { response, data } = await invoke(session.access_token);
    if (response.status === 401 && supabaseClient) {
      const { data: refreshed } = await supabaseClient.auth.refreshSession();
      if (refreshed?.session?.access_token) {
        currentSession = refreshed.session;
        ({ response, data } = await invoke(refreshed.session.access_token));
      }
    }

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

    if (tabName === "agenda" && currentSession) {
      syncGoogleCalendarAuto({ silent: true });
    }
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
  const urlParams = new URLSearchParams(window.location.search);
  const requestedTab = urlParams.get("tab");
  if (requestedTab && VALID_TABS.has(requestedTab)) {
    switchTab(requestedTab);
  }

  // ============================================================================
  // AUTENTICACIÓN PERSISTENTE (SIN VOLVER A PEDIR CONTRASEÑA)
  // ============================================================================
  try {
    const savedEmail = window.localStorage.getItem(SAVED_EMAIL_KEY);
    if (savedEmail && !els.loginEmail.value) {
      els.loginEmail.value = savedEmail;
    }
  } catch {
    // Ignore
  }

  function setAuthenticatedUI(session) {
    currentSession = session;
    const isLoggedIn = Boolean(session && session.user);
    if (els.authBoot) els.authBoot.classList.add("hidden");
    els.loginView.classList.toggle("hidden", isLoggedIn);
    els.appShell.classList.toggle("hidden", !isLoggedIn);

    if (isLoggedIn) {
      const email = session.user.email || "Conectado";
      els.userEmailLabel.textContent = email;
      try {
        window.localStorage.setItem(SAVED_EMAIL_KEY, email);
      } catch {
        // Ignore
      }
      restoreSavedChat();
      refreshAllData();
      updatePushButtonState();
      syncGoogleCalendarAuto({ silent: true });
      if (urlParams.get("briefing") === "1") {
        loadAiDailyBriefing({ silentErrors: true });
      }
    }
  }

  async function initAuth() {
    if (!supabaseClient) {
      if (els.authBoot) els.authBoot.classList.add("hidden");
      els.loginView.classList.remove("hidden");
      return;
    }
    await restorePersistedAuthBeforeInit();
    const { data } = await supabaseClient.auth.getSession();
    setAuthenticatedUI(data?.session || null);

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      setAuthenticatedUI(session);
    });

    const handleResume = async () => {
      if (document.visibilityState === "hidden") return;
      const fresh = await ensureFreshSession();
      if (fresh && currentSession) {
        syncGoogleCalendarAuto({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("pageshow", handleResume);
    window.addEventListener("focus", handleResume);
  }

  els.loginForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    els.loginError.textContent = "";
    const email = els.loginEmail.value.trim();
    const password = els.loginPassword.value;
    const submitBtn = document.getElementById("login-submit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Entrando...";
    }
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Entrar";
    }
    if (error) {
      els.loginError.textContent = error.message;
    } else {
      try {
        window.localStorage.setItem(SAVED_EMAIL_KEY, email);
      } catch {
        // Ignore
      }
    }
  });

  els.logoutBtn.addEventListener("click", async () => {
    if (supabaseClient) await supabaseClient.auth.signOut();
  });

  // ============================================================================
  // WEB PUSH (NOTIFICACIONES + ESTADO DETALLADO)
  // ============================================================================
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
        openModal(
          "Notificaciones Push activas",
          `
          <div class="stack-form">
            <div class="ai-reason-box">
              <strong>Estado:</strong> Suscrito en este dispositivo.<br>
              • <strong>08:00</strong> Resumen diario de tu día<br>
              • <strong>Cada 30 min</strong> Recordatorios de citas y notas<br>
              • <strong>Cada 3 h</strong> Chollos detectados (Chollómetro)<br>
              • <strong>Cada 30 min / 6 h</strong> Alertas Crypto y Strava Coach
            </div>
            <button id="resync-push-btn" class="btn btn-secondary btn-block" type="button">Refrescar suscripción en Supabase</button>
            <button id="disable-push-btn" class="btn btn-danger btn-block" type="button">Desactivar Push en este dispositivo</button>
          </div>
          `
        );

        document.getElementById("resync-push-btn").addEventListener("click", async () => {
          const subJson = existing.toJSON();
          const { error } = await supabaseClient.from("push_subscriptions").upsert(
            {
              endpoint: subJson.endpoint,
              p256dh: subJson.keys?.p256dh || "",
              auth: subJson.keys?.auth || ""
            },
            { onConflict: "endpoint" }
          );
          closeModal();
          showToast(error ? `Error: ${error.message}` : "Suscripción Push verificada.");
        });

        document.getElementById("disable-push-btn").addEventListener("click", async () => {
          const endpoint = existing.endpoint;
          await existing.unsubscribe();
          await supabaseClient.from("push_subscriptions").delete().eq("endpoint", endpoint);
          els.pushBtn.textContent = "Activar Push";
          els.pushBtn.classList.remove("is-on");
          closeModal();
          showToast("Push desactivado en este dispositivo.");
        });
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
  // RESUMEN DIARIO EN HOME
  // ============================================================================
  function applyDailyCollapsedState() {
    let collapsed = false;
    try {
      collapsed = window.localStorage.getItem(DAILY_COLLAPSED_KEY) === "1";
    } catch {
      collapsed = false;
    }
    els.dailyDetails.classList.toggle("hidden", collapsed);
    els.dailyToggleBtn.textContent = collapsed ? "▸" : "▾";
  }

  applyDailyCollapsedState();

  els.dailyToggleBtn.addEventListener("click", () => {
    const willCollapse = !els.dailyDetails.classList.contains("hidden");
    els.dailyDetails.classList.toggle("hidden", willCollapse);
    els.dailyToggleBtn.textContent = willCollapse ? "▸" : "▾";
    try {
      window.localStorage.setItem(DAILY_COLLAPSED_KEY, willCollapse ? "1" : "0");
    } catch {
      // Ignore
    }
  });

  async function loadAiDailyBriefing({ silentErrors = false } = {}) {
    els.dailyBriefingBtn.disabled = true;
    els.dailyBriefingBtn.textContent = "Generando...";
    els.dailyDetails.classList.remove("hidden");
    els.dailyToggleBtn.textContent = "▾";
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
      const data = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "daily_briefing",
        timezone
      });
      els.dailyBriefingOutput.innerHTML = formatSimpleMarkdown(data.briefing_markdown || data.headline || "");
      els.dailyBriefingOutput.classList.remove("hidden");
    } catch (err) {
      if (!silentErrors) showToast(`Error briefing: ${err.message}`);
    } finally {
      els.dailyBriefingBtn.disabled = false;
      els.dailyBriefingBtn.textContent = "✨ Briefing IA";
    }
  }

  els.dailyBriefingBtn.addEventListener("click", () => loadAiDailyBriefing());

  function renderDailySummaryPreview(events, notes, plans) {
    const todayYmd = getLocalYmd();
    els.dailyDateLabel.textContent = new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(new Date());

    const todayEvents = (events || []).filter((e) => getLocalYmd(new Date(e.event_date)) === todayYmd);
    if (todayEvents.length > 0) {
      els.dailyEventsPreview.innerHTML =
        `<strong>Citas hoy (${todayEvents.length}):</strong>` +
        todayEvents
          .slice(0, 4)
          .map((e) => `<div class="daily-line">• <strong>${escapeHtml(formatTimeOnly(e.event_date))}</strong> ${escapeHtml(e.title)}</div>`)
          .join("");
    } else {
      els.dailyEventsPreview.innerHTML = `<strong>Citas hoy:</strong> Sin eventos en calendario.`;
    }

    const pendingNotes = (notes || []).filter((n) => !n.done);
    if (pendingNotes.length > 0) {
      els.dailyNotesPreview.innerHTML =
        `<strong>Pendientes (${pendingNotes.length}):</strong>` +
        pendingNotes
          .slice(0, 4)
          .map(
            (n) => `
            <label class="daily-line">
              <input type="checkbox" data-action="quick-toggle-note" data-id="${escapeHtml(n.id)}" />
              <span>${escapeHtml(n.content)}</span>
            </label>`
          )
          .join("");
    } else {
      els.dailyNotesPreview.innerHTML = `<strong>Pendientes:</strong> Todo al día.`;
    }

    const nextPlan = (plans || []).find((p) => p.status === "planned" || p.status === "adapted");
    if (nextPlan) {
      const isToday = nextPlan.planned_date === todayYmd;
      const prefix = isToday ? "Entreno HOY" : `Próx (${formatDateOnly(nextPlan.planned_date)})`;
      els.summaryNextRun.textContent = `${isToday ? "HOY" : formatDateOnly(nextPlan.planned_date)} · ${nextPlan.target_distance_km ?? "?"} km`;
      els.dailyNotesPreview.innerHTML += `<div class="daily-line">🏃 <strong>${escapeHtml(prefix)}:</strong> ${escapeHtml(nextPlan.session_type)} (${nextPlan.target_distance_km ?? "?"} km)</div>`;
    }
  }

  els.dailyNotesPreview.addEventListener("change", async (ev) => {
    const cb = ev.target.closest("input[data-action='quick-toggle-note']");
    if (!cb || !supabaseClient) return;
    await supabaseClient.from("inbox_notes").update({ done: cb.checked }).eq("id", cb.getAttribute("data-id"));
    await loadAgendaAndNotes();
  });

  // ============================================================================
  // CHAT CON GEMINI + GRABACIÓN DE VOZ + HISTORIAL PERSISTENTE
  // ============================================================================
  function scrollChatToBottom() {
    els.mainScroll.scrollTop = els.mainScroll.scrollHeight;
  }

  function hideWelcomeIfNeeded() {
    const welcome = els.chatThread.querySelector(".chat-welcome");
    if (welcome) welcome.classList.add("hidden");
  }

  function saveChatHistory() {
    try {
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatHistory.slice(-16)));
    } catch {
      // Ignore
    }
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
    if (item.type === "delete_agenda_event") {
      return `Cita borrada: ${rec.title || "Evento"}`;
    }
    if (item.type === "price_radar") {
      return `Chollo vigilado: ${rec.product_name}`;
    }
    if (item.type === "crypto_alert") {
      return `Crypto: ${rec.symbol} ${rec.condition} ${rec.threshold ?? ""}`;
    }
    if (item.type === "inbox_note") {
      return `Nota [${rec.category || "general"}]`;
    }
    if (item.type === "complete_note") {
      return `Hecha: ${rec.content || "Nota"}`;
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

  function restoreSavedChat() {
    if (els.chatThread.querySelectorAll(".msg-row").length > 0) return;
    try {
      const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved) || saved.length === 0) return;
      chatHistory = saved.slice(-16);
      for (const msg of chatHistory) {
        if (msg.role === "user") {
          appendUserBubble(msg.content);
        } else {
          const row = appendTypingBubble();
          renderAiReplyIntoRow(row, { reply: msg.content, executed: msg.executed || [] });
        }
      }
    } catch {
      chatHistory = [];
    }
  }

  els.newChatBtn.addEventListener("click", () => {
    chatHistory = [];
    saveChatHistory();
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
        history: chatHistory.slice(-14)
      });

      if (data.transcript && !text) {
        userRow.querySelector(".msg-bubble").textContent = data.transcript;
      }

      renderAiReplyIntoRow(typingRow, data);

      chatHistory.push({ role: "user", content: data.transcript || displayUserText });
      chatHistory.push({
        role: "assistant",
        content: data.reply || data.summary || "",
        executed: data.executed || []
      });
      saveChatHistory();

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

  // Grabación directa de audio con MediaRecorder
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
  // AGENDA & NOTAS (SINCRONIZACIÓN BIDIRECCIONAL AUTOMÁTICA GOOGLE CALENDAR)
  // ============================================================================
  async function syncGoogleCalendarAuto({ force = false, silent = false } = {}) {
    if (!currentSession || syncInProgress) return;
    if (!force && Date.now() - lastGoogleSyncAt < 5 * 60 * 1000) return;

    syncInProgress = true;
    els.syncCalBtn.disabled = true;
    els.syncCalBtn.textContent = "↻ Sinc...";
    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "sync_from_google" });
      lastGoogleSyncAt = Date.now();
      const nowTime = formatTimeOnly(new Date().toISOString());

      if (res.needs_apps_script_update) {
        els.calSyncStatus.textContent = `Subidos: ${res.pushed_count || 0} · Falta actualizar Apps Script v2 para importar eventos desde Google.`;
        els.calSyncStatus.classList.remove("hidden");
        if (!silent) showToast("Actualiza el webhook de Google Apps Script (calendar_webhook.gs) para importar citas.");
      } else {
        els.calSyncStatus.textContent = `Google Calendar sincronizado a las ${nowTime} (+${res.pulled_count || 0} importados, ${res.pushed_count || 0} subidos).`;
        els.calSyncStatus.classList.remove("hidden");
        if (!silent) showToast("Google Calendar sincronizado.");
      }
      await loadAgendaAndNotes();
    } catch (err) {
      if (!silent) showToast(`Sync Google Cal: ${err.message}`);
    } finally {
      syncInProgress = false;
      els.syncCalBtn.disabled = false;
      els.syncCalBtn.textContent = "↻ Sync";
    }
  }

  els.syncCalBtn.addEventListener("click", () => syncGoogleCalendarAuto({ force: true, silent: false }));

  let cachedPlans = [];

  async function loadAgendaAndNotes() {
    if (!supabaseClient) return;
    const yesterdayIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

    const [agendaRes, notesRes] = await Promise.all([
      supabaseClient
        .from("agenda_events")
        .select("*")
        .gte("event_date", yesterdayIso)
        .order("event_date", { ascending: true })
        .limit(50),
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
      ? `${formatTimeOnly(upcomingEvent.event_date)} · ${upcomingEvent.title}`
      : "Despejada";

    if (agendaRes.error) {
      els.agendaList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(agendaRes.error.message)}</div>`;
    } else if (events.length === 0) {
      els.agendaList.innerHTML = '<div class="empty-box">No tienes citas próximas. Pulsa <strong>+ Evento</strong>, <strong>↻ Sync</strong> o pídeselo a Gemini.</div>';
    } else {
      els.agendaList.innerHTML = events
        .map((evItem) => {
          const parts = formatDateParts(evItem.event_date);
          const calBadge = evItem.synced_google_cal
            ? '<span class="badge badge-success">Google Cal</span>'
            : '<span class="badge badge-warning">Pend. sync</span>';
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

    renderDailySummaryPreview(events, allNotes, cachedPlans);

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
                    ${note.remind_at ? ` · ⏰ ${escapeHtml(formatDateTime(note.remind_at))}` : ""}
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
  // RUNNING (SAN SILVESTRE VALLECANA SUB 45 + ADAPTACIÓN IA)
  // ============================================================================
  function renderNextWorkoutGuideCard(nextWorkout) {
    if (!nextWorkout) {
      els.nextWorkoutGuide.classList.add("hidden");
      els.nextWorkoutGuide.innerHTML = "";
      return;
    }
    els.nextWorkoutGuide.classList.remove("hidden");
    els.nextWorkoutGuide.innerHTML = `
      <div class="item-top">
        <div>
          <span class="badge badge-accent">Pautas próximo entreno · ${escapeHtml(formatDateOnly(nextWorkout.planned_date))}</span>
          <h3 class="item-title" style="margin-top:6px;">${escapeHtml(nextWorkout.session_type)}</h3>
        </div>
        <span class="badge badge-success">${escapeHtml(String(nextWorkout.target_distance_km ?? "?"))} km</span>
      </div>
      <div class="item-meta">
        <strong>Calentamiento:</strong> ${escapeHtml(nextWorkout.warmup)}<br>
        <strong>Bloque principal:</strong> ${escapeHtml(nextWorkout.main_block)}<br>
        <strong>Enfriamiento:</strong> ${escapeHtml(nextWorkout.cooldown)}
      </div>
      <div class="metrics-row">
        <span class="metric-pill">Ritmo obj.: <strong>${escapeHtml(nextWorkout.target_pace)}</strong></span>
        <span class="metric-pill">Foco: <strong>${escapeHtml(nextWorkout.key_focus)}</strong></span>
      </div>
      ${nextWorkout.adaptation_reason ? `<div class="ai-reason-box"><strong>Criterio Coach IA:</strong> ${escapeHtml(nextWorkout.adaptation_reason)}</div>` : ""}
    `;
  }

  try {
    const savedGuide = window.localStorage.getItem(NEXT_WORKOUT_KEY);
    if (savedGuide) {
      currentNextWorkout = JSON.parse(savedGuide);
      renderNextWorkoutGuideCard(currentNextWorkout);
    }
  } catch {
    currentNextWorkout = null;
  }

  function updateRaceCountdown() {
    const raceMs = new Date("2026-12-31T17:30:00+01:00").getTime();
    const diffDays = Math.max(0, Math.ceil((raceMs - Date.now()) / (24 * 3600 * 1000)));
    els.raceCountdownLabel.textContent = `2 días/sem (Martes y Domingo) · 4:30–4:32/km · Faltan ${diffDays} días`;
  }

  async function loadRunning() {
    if (!supabaseClient) return;
    updateRaceCountdown();
    const todayIso = getLocalYmd();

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
    cachedPlans = plans;
    const nextPlan = plans.find((p) => p.status === "planned" || p.status === "adapted");
    els.summaryNextRun.textContent = nextPlan
      ? `${formatDateOnly(nextPlan.planned_date)} · ${nextPlan.target_distance_km ?? "?"} km`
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
        '<div class="empty-box">Aún no hay carreras registradas. Pulsa <strong>Apple Fitness</strong> o <strong>+ Carrera</strong> para añadir una.</div>';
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

  document.getElementById("strategy-modal-btn").addEventListener("click", () => {
    openModal(
      "Zonas y Estrategia San Silvestre 10K",
      `
      <div class="stack-form">
        <div class="ai-reason-box">
          <strong>Referencia:</strong> MM Móstoles 5:01/km (95%) · <strong>Objetivo:</strong> Sub 45:00 (4:30–4:32/km) · <strong>Estructura:</strong> Martes calidad + Domingo tirada larga (~25 km/sem).
        </div>
        <div>
          <strong style="font-size:13px;">Zonas de ritmo</strong>
          <table class="mini-table">
            <thead><tr><th>Zona</th><th>Ritmo</th><th>Uso</th></tr></thead>
            <tbody>
              <tr><td><strong>Z2 Fácil</strong></td><td>5:30–5:50/km</td><td>Tirada larga, cal/enfr</td></tr>
              <tr><td><strong>Z3 Controlado</strong></td><td>4:55–5:10/km</td><td>Ritmo MM y progresivos</td></tr>
              <tr><td><strong>Z4 Umbral</strong></td><td>4:38–4:45/km</td><td>Bloques largos y Tempo</td></tr>
              <tr><td><strong>Ritmo 10K</strong></td><td>4:30–4:36/km</td><td>Series y carrera</td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <strong style="font-size:13px;">Estrategia Km a Km (31 dic)</strong>
          <table class="mini-table">
            <thead><tr><th>Tramo</th><th>Plan A (45:15)</th><th>Plan B (44:55)</th></tr></thead>
            <tbody>
              <tr><td>Km 1–2 (Salida/falso llano)</td><td>4:38 / 4:35</td><td>4:35 / 4:32</td></tr>
              <tr><td>Km 3–7 (Bajada y llano)</td><td>4:25–4:28</td><td>4:23–4:26</td></tr>
              <tr><td>Km 8–9 (Subida Albufera)</td><td>4:36 / 4:44</td><td>4:34 / 4:42</td></tr>
              <tr><td>Km 10 (Meta a tope)</td><td>4:30 (45:15)</td><td>4:31 (44:55)</td></tr>
            </tbody>
          </table>
        </div>
        <div class="item-meta">
          <strong>Fuerza (Mié/Jue 25–30 min):</strong> Sentadilla/zancada 3×10, Peso muerto rumano 3×10, Gemelo 3×15, Plancha lateral 3×30s.<br>
          <strong>Plan B:</strong> Si solo sales 1 día, prioriza Martes. Si juegas pádel en semana de carga, recorta 2–3 km el domingo.<br>
          <strong>Semáforo:</strong> Verde (&le;3/10) -15–20% Z2 · Ámbar (4–5/10) bici/elíptica · Rojo parar.
        </div>
      </div>
      `
    );
  });

  document.getElementById("apple-fitness-btn").addEventListener("click", () => {
    const endpoint = `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${CONFIG.APPLE_HEALTH_FUNCTION}`;
    openModal(
      "Conectar Apple Fitness (Atajos iPhone)",
      `
      <div class="stack-form">
        <p class="item-meta" style="margin:0;">
          Con la app nativa <strong>Atajos (Shortcuts)</strong> tu Apple Watch enviará cada carrera automáticamente al terminar:
        </p>
        <ol class="steps-list">
          <li>Abre <strong>Atajos -> Automatización -> + -> Entreno</strong> (Cuando finalice: <em>Correr</em>, Ejecutar de inmediato).</li>
          <li>Añade <strong>Buscar muestras de Salud</strong> o <strong>Obtener detalles de Entreno</strong> (Distancia, Duración, FC media).</li>
          <li>Añade <strong>Obtener contenido de URL</strong> con método <strong>POST</strong> hacia:</li>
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

  document.getElementById("adapt-plan-btn").addEventListener("click", () => {
    openModal(
      "Pautas y adaptación del siguiente entreno",
      `
      <form id="modal-adapt-form" class="stack-form">
        <div class="field">
          <label for="m-adapt-context">¿Alguna novedad o sensación hoy? (opcional)</label>
          <textarea id="m-adapt-context" rows="3" placeholder="Ej. Ayer jugué pádel / piernas frescas / leve carga en gemelo (2/10) / solo puedo salir un día"></textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Generar pautas y adaptar plan</button>
      </form>
      `
    );

    document.getElementById("modal-adapt-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Analizando...";
      try {
        const userContext = document.getElementById("m-adapt-context").value.trim();
        const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
          mode: "next_workout",
          user_context: userContext
        });
        if (res.next_workout) {
          currentNextWorkout = res.next_workout;
          try {
            window.localStorage.setItem(NEXT_WORKOUT_KEY, JSON.stringify(currentNextWorkout));
          } catch {
            // Ignore
          }
          renderNextWorkoutGuideCard(currentNextWorkout);
        }
        closeModal();
        showToast(res.coach_summary || "Pautas actualizadas por Gemini.");
        await loadRunning();
      } catch (err) {
        showToast(`Error IA: ${err.message}`);
        btn.disabled = false;
        btn.textContent = "Generar pautas y adaptar plan";
      }
    });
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
            <input id="m-run-dist" type="number" step="0.01" min="0.1" required placeholder="10.0" />
          </div>
          <div class="field">
            <label for="m-run-min">Duración (min)</label>
            <input id="m-run-min" type="number" step="0.5" min="1" required placeholder="48" />
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-run-hr">FC media (ppm)</label>
            <input id="m-run-hr" type="number" min="50" max="220" placeholder="152" />
          </div>
          <div class="field">
            <label for="m-run-elev">Desnivel + (m)</label>
            <input id="m-run-elev" type="number" min="0" placeholder="65" />
          </div>
        </div>
        <div class="field">
          <label for="m-run-rpe">Sensaciones (opcional)</label>
          <input id="m-run-rpe" type="text" placeholder="Ej. Ritmo cómodo, piernas bien" />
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
        if (res.next_workout) {
          currentNextWorkout = res.next_workout;
          try {
            window.localStorage.setItem(NEXT_WORKOUT_KEY, JSON.stringify(currentNextWorkout));
          } catch {
            // Ignore
          }
          renderNextWorkoutGuideCard(currentNextWorkout);
        }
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
  // CHOLLÓMETRO (PRODUCTO / CATEGORÍA + ANÁLISIS EN VIVO)
  // ============================================================================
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

  function renderDealFindings(deals, tips = []) {
    if (Array.isArray(tips) && tips.length > 0) {
      els.dealTipsBox.innerHTML = tips.map((t) => `• ${escapeHtml(t)}`).join("<br>");
      els.dealTipsBox.classList.remove("hidden");
    } else {
      els.dealTipsBox.classList.add("hidden");
    }

    if (!deals || deals.length === 0) {
      els.dealFindingsList.innerHTML =
        '<div class="empty-box">Pulsa <strong>🔥 Buscar chollos</strong> o escribe un producto/categoría arriba para analizar Chollómetro al instante.</div>';
      return;
    }

    els.dealFindingsList.innerHTML = deals
      .map((deal) => {
        const temp = Number(deal.temperature || 0);
        const tempClass = temp >= 150 ? "temp-pill" : "temp-pill is-warm";
        const priceLabel = deal.price_text || (deal.price ? `${deal.price} €` : "Ver precio");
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
                  <span class="${tempClass}">🔥 ${temp}°</span>
                </div>
                <div class="item-meta">
                  <strong>${escapeHtml(priceLabel)}</strong>
                  ${deal.store ? ` · ${escapeHtml(deal.store)}` : ""}
                  ${deal.category ? ` · <span class="badge badge-accent">${escapeHtml(deal.category)}</span>` : ""}
                </div>
              </div>
            </div>
            ${deal.ai_verdict ? `<div class="ai-reason-box">${escapeHtml(deal.ai_verdict)}</div>` : ""}
            <div class="item-actions">
              <a class="btn btn-primary btn-sm" href="${escapeHtml(sanitizeUrl(deal.url))}" target="_blank" rel="noopener noreferrer">Ver chollo</a>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function loadPrices() {
    if (!supabaseClient) return;
    const [radarRes, findingsRes] = await Promise.all([
      supabaseClient
        .from("price_radar")
        .select("*")
        .order("active", { ascending: false })
        .order("product_name", { ascending: true }),
      supabaseClient
        .from("deal_findings")
        .select("*")
        .order("found_at", { ascending: false })
        .limit(12)
    ]);

    if (!findingsRes.error) {
      renderDealFindings(findingsRes.data || [], []);
    } else {
      renderDealFindings([], []);
    }

    const data = radarRes.data || [];
    if (radarRes.error) {
      els.pricesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(radarRes.error.message)}</div>`;
      return;
    }
    if (data.length === 0) {
      els.pricesList.innerHTML = '<div class="empty-box">Sin productos o categorías vigiladas. Pulsa <strong>+ Vigilar</strong> o pídeselo a Gemini.</div>';
      return;
    }

    els.pricesList.innerHTML = data
      .map((row) => {
        const meta = parseRadarMeta(row);
        const badge = !row.active
          ? '<span class="badge badge-warning">Pausado</span>'
          : '<span class="badge badge-accent">Vigilando</span>';
        return `
          <article class="item-card">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(row.product_name)}</h3>
                <div class="item-meta">Cat: ${escapeHtml(meta.category)} · Temp ≥ ${meta.minTemp}° · Rev: ${escapeHtml(formatDateTime(row.last_checked_at))}</div>
              </div>
              ${badge}
            </div>
            <div class="metrics-row">
              <span class="metric-pill">Tope: <strong>${meta.maxPrice ? `${meta.maxPrice} €` : "Sin límite"}</strong></span>
              <span class="metric-pill">Último chollo: <strong>${row.last_price ? `${row.last_price} €` : "—"}</strong></span>
            </div>
            <div class="item-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-action="scan-one-deal" data-query="${escapeHtml(row.product_name)}" data-cat="${escapeHtml(meta.category)}">Buscar ahora</button>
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

  async function runChollometroScan({ query = null, category = null } = {}) {
    els.scanDealsBtn.disabled = true;
    els.instantDealBtn.disabled = true;
    els.scanDealsBtn.textContent = "Analizando...";
    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "scan_deals",
        ...(query ? { query } : {}),
        ...(category ? { category } : {})
      });
      renderDealFindings(res.deals || [], res.tips || []);
      showToast(`Analizados ${res.scanned_total || 0} chollos reales (${(res.deals || []).length} coincidencias).`);
      if (!query) await loadPrices();
    } catch (err) {
      showToast(`Error Chollómetro: ${err.message}`);
    } finally {
      els.scanDealsBtn.disabled = false;
      els.instantDealBtn.disabled = false;
      els.scanDealsBtn.textContent = "🔥 Buscar chollos";
    }
  }

  els.instantDealForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = els.instantDealInput.value.trim();
    if (!q) return;
    await runChollometroScan({ query: q });
  });

  els.scanDealsBtn.addEventListener("click", () => runChollometroScan());

  document.getElementById("add-price-fab").addEventListener("click", () => {
    openModal(
      "Vigilar producto o categoría",
      `
      <form id="modal-price-form" class="stack-form">
        <div class="field">
          <label for="m-price-name">Producto o categoría a rastrear</label>
          <input id="m-price-name" type="text" required placeholder="Ej. Garmin Forerunner 265, TV OLED, Zapatillas running" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-price-cat">Categoría Chollómetro</label>
            <select id="m-price-cat">
              <option value="todas">Todas</option>
              <option value="electronica">Electrónica / Tech</option>
              <option value="telefonia">Telefonía</option>
              <option value="moda">Deportes / Moda / Zapatillas</option>
              <option value="videojuegos">Videojuegos / Gaming</option>
              <option value="hogar">Hogar y Bricolaje</option>
              <option value="viajes">Viajes y Ocio</option>
            </select>
          </div>
          <div class="field">
            <label for="m-price-temp">Temperatura mín. (°)</label>
            <input id="m-price-temp" type="number" min="0" step="25" value="100" />
          </div>
        </div>
        <div class="field">
          <label for="m-price-target">Precio máximo opcional (€)</label>
          <input id="m-price-target" type="number" step="1" min="1" placeholder="Opcional (ej. 250)" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">Empezar a vigilar</button>
      </form>
      `
    );

    document.getElementById("modal-price-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawTarget = document.getElementById("m-price-target").value.trim();
      try {
        await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
          mode: "save_price_watch",
          product_name: document.getElementById("m-price-name").value.trim(),
          category: document.getElementById("m-price-cat").value,
          min_temp: Number(document.getElementById("m-price-temp").value) || 100,
          target_price: rawTarget ? Number(rawTarget) : null
        });
        closeModal();
        showToast("Añadido al radar Chollómetro.");
        await loadPrices();
      } catch (err) {
        showToast(`Error: ${err.message}`);
      }
    });
  });

  els.pricesList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const action = btn.getAttribute("data-action");
    if (action === "scan-one-deal") {
      await runChollometroScan({
        query: btn.getAttribute("data-query"),
        category: btn.getAttribute("data-cat")
      });
    } else if (action === "toggle-price") {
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
    await loadRunning();
    await Promise.all([loadAgendaAndNotes(), loadPrices(), loadCrypto()]);
  }

  initAuth();
})();
