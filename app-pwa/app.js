// ============================================================================
// CONFIGURACIÓN EDITABLE DE LA PWA (v3.1)
// ============================================================================
const CONFIG = {
  SUPABASE_URL: "https://gzjyfandcewujfepuvfe.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6anlmYW5kY2V3dWpmZXB1dmZlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTM4MDYsImV4cCI6MjExMTg4OTgwNn0.JB_KdkEAK3xWYFc---0YXs-2zrzveT_EpGnKxtkF-Zg",
  VAPID_PUBLIC_KEY: "BPsNwpWUsJR1wEpCQ5KicQBPl1nRK9EfCfLl4c60PviwFr9SPrpW5dKe9xj4zxUzTtP6SiZSAb5VpShBgL4GSS8",
  EDGE_FUNCTION_NAME: "ingest-voice",
  APPLE_HEALTH_FUNCTION: "sync-apple-health",
  PWA_VERSION: "v4.1"
};

(function () {
  const isConfigured =
    CONFIG.SUPABASE_URL.startsWith("https://") &&
    !CONFIG.SUPABASE_URL.includes("tu-proyecto") &&
    Boolean(CONFIG.SUPABASE_ANON_KEY);

  const TAB_TITLES = {
    voice: "Gemini",
    agenda: "Agenda & Vida",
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
    globalSearchBtn: document.getElementById("global-search-btn"),
    shortcutsBtn: document.getElementById("shortcuts-btn"),
    newChatBtn: document.getElementById("new-chat-btn"),
    pushBtn: document.getElementById("push-btn"),
    diagBtn: document.getElementById("diag-btn"),
    cloudUpdateBanner: document.getElementById("cloud-update-banner"),
    logoutBtn: document.getElementById("logout-btn"),
    mainScroll: document.getElementById("main-scroll"),
    chatGreeting: document.getElementById("chat-greeting"),
    dailyDateLabel: document.getElementById("daily-date-label"),
    dailyGmailBtn: document.getElementById("daily-gmail-btn"),
    dailyBriefingBtn: document.getElementById("daily-briefing-btn"),
    dailyToggleBtn: document.getElementById("daily-toggle-btn"),
    dailyDetails: document.getElementById("daily-details"),
    dailyEventsPreview: document.getElementById("daily-events-preview"),
    dailyHabitsStrip: document.getElementById("daily-habits-strip"),
    dailyNotesPreview: document.getElementById("daily-notes-preview"),
    dailyQuickNoteForm: document.getElementById("daily-quick-note-form"),
    dailyQuickNoteInput: document.getElementById("daily-quick-note-input"),
    dailyBriefingOutput: document.getElementById("daily-briefing-output"),
    chatThread: document.getElementById("chat-thread"),
    chatComposer: document.getElementById("chat-composer"),
    voiceForm: document.getElementById("voice-form"),
    voiceText: document.getElementById("voice-text"),
    micBtn: document.getElementById("mic-btn"),
    sendVoiceBtn: document.getElementById("send-voice-btn"),
    recordingPill: document.getElementById("recording-pill"),
    recordingTimer: document.getElementById("recording-timer"),
    sendRecBtn: document.getElementById("send-rec-btn"),
    cancelRecBtn: document.getElementById("cancel-rec-btn"),
    summaryNextEvent: document.getElementById("summary-next-event"),
    summaryNotesCount: document.getElementById("summary-notes-count"),
    summaryHabitsCount: document.getElementById("summary-habits-count"),
    summaryNextRun: document.getElementById("summary-next-run"),
    syncCalBtn: document.getElementById("sync-cal-btn"),
    calSyncStatus: document.getElementById("cal-sync-status"),
    calMonthWidget: document.getElementById("cal-month-widget"),
    calMonthTitle: document.getElementById("cal-month-title"),
    calPrevMonth: document.getElementById("cal-prev-month"),
    calNextMonth: document.getElementById("cal-next-month"),
    calTodayBtn: document.getElementById("cal-today-btn"),
    calGrid: document.getElementById("cal-grid"),
    calSelectedDayPanel: document.getElementById("cal-selected-day-panel"),
    calDayTitle: document.getElementById("cal-day-title"),
    calDayAddBtn: document.getElementById("cal-day-add-btn"),
    calDayItems: document.getElementById("cal-day-items"),
    agendaList: document.getElementById("agenda-list"),
    notesQuickForm: document.getElementById("notes-quick-form"),
    notesQuickInput: document.getElementById("notes-quick-input"),
    notesList: document.getElementById("notes-list"),
    notesDoneSection: document.getElementById("notes-done-section"),
    toggleDoneNotesBtn: document.getElementById("toggle-done-notes-btn"),
    notesDoneList: document.getElementById("notes-done-list"),
    shoppingQuickForm: document.getElementById("shopping-quick-form"),
    shoppingQuickInput: document.getElementById("shopping-quick-input"),
    shoppingClearDoneBtn: document.getElementById("shopping-clear-done-btn"),
    shoppingList: document.getElementById("shopping-list"),
    shoppingDoneList: document.getElementById("shopping-done-list"),
    habitsList: document.getElementById("habits-list"),
    memorySearchInput: document.getElementById("memory-search-input"),
    memoryList: document.getElementById("memory-list"),
    addAgendaFab: document.getElementById("add-agenda-fab"),
    addNoteFab: document.getElementById("add-note-fab"),
    addHabitFab: document.getElementById("add-habit-fab"),
    addMemoryFab: document.getElementById("add-memory-fab"),
    raceCountdownLabel: document.getElementById("race-countdown-label"),
    raceProgressBar: document.getElementById("race-progress-bar"),
    raceProgressText: document.getElementById("race-progress-text"),
    nextWorkoutGuide: document.getElementById("next-workout-guide"),
    healthMetricsCard: document.getElementById("health-metrics-card"),
    trainingPlanList: document.getElementById("training-plan-list"),
    runningActivitiesList: document.getElementById("running-activities-list"),
    instantDealForm: document.getElementById("instant-deal-form"),
    instantDealInput: document.getElementById("instant-deal-input"),
    instantDealBtn: document.getElementById("instant-deal-btn"),
    alertsCountBadge: document.getElementById("alerts-count-badge"),
    subpanelDealsExplore: document.getElementById("subpanel-deals-explore"),
    subpanelDealsAlerts: document.getElementById("subpanel-deals-alerts"),
    dealBrowsePills: document.getElementById("deal-browse-pills"),
    dealMarketCard: document.getElementById("deal-market-card"),
    dealMarketSummary: document.getElementById("deal-market-summary"),
    dealMarketWatchBtn: document.getElementById("deal-market-watch-btn"),
    scanDealsBtn: document.getElementById("scan-deals-btn"),
    dealTipsBox: document.getElementById("deal-tips-box"),
    dealFindingsList: document.getElementById("deal-findings-list"),
    pricesList: document.getElementById("prices-list"),
    refreshCryptoBtn: document.getElementById("refresh-crypto-btn"),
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
  // ALMACENAMIENTO PERSISTENTE MULTI-CAPA PARA iOS PWA
  // ============================================================================
  const PROJECT_REF = (() => {
    try {
      return new URL(CONFIG.SUPABASE_URL).hostname.split(".")[0] || "gemelo";
    } catch {
      return "gemelo";
    }
  })();
  const AUTH_STORAGE_KEY = `sb-${PROJECT_REF}-auth-token`;
  const COMPACT_RT_KEY = "gemelo_rt_v1";
  const SAVED_EMAIL_KEY = "gemelo_saved_email";
  const CHAT_STORAGE_KEY = "gemelo_chat_history_v2";
  const DAILY_COLLAPSED_KEY = "gemelo_daily_collapsed";
  const BRIEFING_CACHE_KEY = "gemelo_daily_briefing_cache";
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
      // Ignore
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

  function persistCompactRefreshBackup(session) {
    if (!session || !session.refresh_token) return;
    const compact = JSON.stringify({
      access_token: session.access_token || "",
      refresh_token: session.refresh_token
    });
    try {
      window.localStorage.setItem(COMPACT_RT_KEY, compact);
    } catch {
      // Ignore
    }
    setBackupCookie(COMPACT_RT_KEY, compact);
    idbSet(COMPACT_RT_KEY, compact);
  }

  function clearCompactRefreshBackup() {
    try {
      window.localStorage.removeItem(COMPACT_RT_KEY);
    } catch {
      // Ignore
    }
    setBackupCookie(COMPACT_RT_KEY, "");
    idbSet(COMPACT_RT_KEY, null);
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
        // Ignore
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
  let activeTab = "voice";
  let toastTimer = null;
  let chatHistory = [];
  let currentAgendaSubtab = "calendar";
  let currentCalView = "month";
  let calCursorDate = new Date();
  let selectedCalDate = getLocalYmd();
  let currentNoteFilter = "all";
  let currentDealsSubtab = "explore";
  let lastDealsScanAt = 0;
  let lastSearchContext = null;
  let cachedRadars = [];
  let lastGoogleSyncAt = 0;
  let syncInProgress = false;
  let currentNextWorkout = null;
  let cachedPlans = [];
  let cachedEvents = [];
  let cachedNotes = [];
  let cachedMemories = [];
  let cachedHabits = [];
  let cachedHabitLogs = [];
  let cachedHealthMetrics = [];
  let memoryFilterText = "";
  let cryptoQuotesCache = {};
  let syncTimerId = null;

  // Estado de dictado en vivo y grabación de audio fallback
  let speechRec = null;
  let isLiveDictating = false;
  let dictationCancelled = false;
  let baseTextBeforeDictation = "";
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
    }, 3600);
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
      .replace(/`([^`]+)`/g, '<code class="chat-code">$1</code>')
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/^\s*[-•]\s+/gm, "• ")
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

  function toDatetimeLocalInput(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function formatRelativeEventTime(iso) {
    const diffMin = Math.round((Date.parse(iso) - Date.now()) / 60000);
    if (Number.isNaN(diffMin)) return "";
    if (diffMin < -30) return "Pasado";
    if (diffMin <= 0) return "Ahora";
    if (diffMin < 60) return `En ${diffMin} min`;
    const hrs = Math.floor(diffMin / 60);
    if (hrs < 24) return `En ${hrs}h`;
    const days = Math.round(hrs / 24);
    return `En ${days}d`;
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
    if (session) {
      currentSession = session;
      persistCompactRefreshBackup(session);
    }
    return session;
  }

  async function callEdgeFunction(fnName, body) {
    const session = await ensureFreshSession();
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
        persistCompactRefreshBackup(refreshed.session);
        ({ response, data } = await invoke(refreshed.session.access_token));
      }
    }

    if (response.status === 401) {
      clearCompactRefreshBackup();
      if (supabaseClient) await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
      setAuthenticatedUI(null);
      if (els.loginError) {
        els.loginError.textContent = "Tu sesión anterior caducó. Inicia sesión de nuevo con tu contraseña actual.";
      }
      const authErr = new Error("Sesión caducada. Inicia sesión de nuevo.");
      authErr.code = "AUTH_EXPIRED";
      throw authErr;
    }

    if (!response.ok || !data.ok) {
      const rawErr = String(data.error || `HTTP ${response.status}`);
      const isLegacyV1 =
        !data.version &&
        body &&
        body.mode &&
        body.mode !== "assistant" &&
        response.status === 400 &&
        rawErr.includes("Envía 'text' o 'audioBase64'");
      if (isLegacyV1) {
        const v1Err = new Error("La Edge Function en Supabase sigue en v1. Ejecuta `bash scripts/deploy_supabase.sh` para activar v2.1.");
        v1Err.code = "EDGE_V1";
        throw v1Err;
      }
      throw new Error(rawErr);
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
    els.modalBody.onclick = null;
    els.modalBody.onsubmit = null;
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = htmlContent;
    els.modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    els.modalBackdrop.classList.add("hidden");
    els.modalBody.onclick = null;
    els.modalBody.onsubmit = null;
    els.modalBody.innerHTML = "";
  }

  els.modalClose.addEventListener("click", closeModal);
  els.modalBackdrop.addEventListener("click", (ev) => {
    if (ev.target === els.modalBackdrop) closeModal();
  });

  // Navegación
  function switchTab(tabName) {
    activeTab = tabName;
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
    } else if (tabName === "prices" && currentSession) {
      if (Date.now() - lastDealsScanAt > 10 * 60 * 1000) {
        runChollometroScan({ category: "todas", browseHot: true, silent: true });
      }
    } else if (tabName === "crypto" && currentSession) {
      loadCrypto({ withLivePrices: true });
    }
  }

  function switchAgendaSubtab(subtab) {
    currentAgendaSubtab = subtab;
    document.querySelectorAll("#tab-agenda .seg-btn[data-subtab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-subtab") === subtab);
    });
    document.getElementById("subpanel-calendar").classList.toggle("hidden", subtab !== "calendar");
    document.getElementById("subpanel-notes").classList.toggle("hidden", subtab !== "notes");
    document.getElementById("subpanel-shopping").classList.toggle("hidden", subtab !== "shopping");
    document.getElementById("subpanel-habits").classList.toggle("hidden", subtab !== "habits");
    document.getElementById("subpanel-memory").classList.toggle("hidden", subtab !== "memory");
    els.syncCalBtn.classList.toggle("hidden", subtab !== "calendar");
    els.addAgendaFab.classList.toggle("hidden", subtab !== "calendar");
    els.addNoteFab.classList.toggle("hidden", subtab !== "notes");
    if (els.addHabitFab) els.addHabitFab.classList.toggle("hidden", subtab !== "habits");
    if (els.addMemoryFab) els.addMemoryFab.classList.toggle("hidden", subtab !== "memory");
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
  });

  document.querySelectorAll("#tab-agenda .seg-btn[data-subtab]").forEach((btn) => {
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
    } else if (target === "agenda-habits") {
      switchTab("agenda");
      switchAgendaSubtab("habits");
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
  // AUTENTICACIÓN PERSISTENTE (TRIPLE CAPA + REFRESH TOKEN COMPACTO)
  // ============================================================================
  try {
    const savedEmail = window.localStorage.getItem(SAVED_EMAIL_KEY);
    if (savedEmail && !els.loginEmail.value) {
      els.loginEmail.value = savedEmail;
    }
  } catch {
    // Ignore
  }

  function updateGreetingHeader() {
    if (!els.chatGreeting) return;
    const h = new Date().getHours();
    const salute = h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
    els.chatGreeting.textContent = `${salute}, Miguel`;
  }

  function setAuthenticatedUI(session) {
    currentSession = session;
    const isLoggedIn = Boolean(session && session.user);
    if (els.authBoot) els.authBoot.classList.add("hidden");
    els.loginView.classList.toggle("hidden", isLoggedIn);
    els.appShell.classList.toggle("hidden", !isLoggedIn);

    if (isLoggedIn) {
      persistCompactRefreshBackup(session);
      const email = session.user.email || "Conectado";
      els.userEmailLabel.textContent = email;
      try {
        window.localStorage.setItem(SAVED_EMAIL_KEY, email);
      } catch {
        // Ignore
      }
      updateGreetingHeader();
      restoreSavedChat();
      restoreCachedBriefingForToday();
      refreshAllData();
      updatePushButtonState();
      syncGoogleCalendarAuto({ silent: true });
      checkCloudHealthBanner();
      if (!syncTimerId) {
        syncTimerId = setInterval(() => {
          if (document.visibilityState !== "hidden" && currentSession) {
            syncGoogleCalendarAuto({ silent: true });
          }
        }, 10 * 60 * 1000);
      }
      if (urlParams.get("briefing") === "1") {
        loadAiDailyBriefing({ silentErrors: true, force: true });
      }
    }
  }

  async function initAuth() {
    const bootGuard = setTimeout(() => {
      if (els.authBoot && !els.authBoot.classList.contains("hidden") && !currentSession) {
        els.authBoot.classList.add("hidden");
        els.loginView.classList.remove("hidden");
      }
    }, 5000);

    if (!supabaseClient) {
      clearTimeout(bootGuard);
      if (els.authBoot) els.authBoot.classList.add("hidden");
      els.loginView.classList.remove("hidden");
      return;
    }

    await restorePersistedAuthBeforeInit();
    let { data } = await supabaseClient.auth.getSession();
    let session = data?.session || null;

    if (!session) {
      try {
        const rawBackup =
          window.localStorage.getItem(COMPACT_RT_KEY) ||
          getBackupCookie(COMPACT_RT_KEY) ||
          (await idbGet(COMPACT_RT_KEY));
        if (rawBackup) {
          const parsed = JSON.parse(rawBackup);
          if (parsed?.access_token && parsed?.refresh_token) {
            const res = await supabaseClient.auth.setSession({
              access_token: parsed.access_token,
              refresh_token: parsed.refresh_token
            });
            if (res?.data?.session) {
              session = res.data.session;
            } else if (parsed.refresh_token) {
              const ref = await supabaseClient.auth.refreshSession({ refresh_token: parsed.refresh_token });
              if (ref?.data?.session) session = ref.data.session;
            }
          }
        }
      } catch {
        // Ignore
      }
    }

    clearTimeout(bootGuard);
    setAuthenticatedUI(session);

    supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      setAuthenticatedUI(nextSession);
    });

    const handleResume = async () => {
      if (document.visibilityState === "hidden") return;
      const fresh = await ensureFreshSession();
      if (fresh && currentSession) {
        updateGreetingHeader();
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
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Entrar";
    }
    if (error) {
      els.loginError.textContent = error.message;
    } else {
      if (data?.session && els.loginRemember?.checked !== false) {
        persistCompactRefreshBackup(data.session);
      }
      try {
        window.localStorage.setItem(SAVED_EMAIL_KEY, email);
      } catch {
        // Ignore
      }
    }
  });

  els.logoutBtn.addEventListener("click", async () => {
    clearCompactRefreshBackup();
    if (supabaseClient) await supabaseClient.auth.signOut();
  });

  // ============================================================================
  // DIAGNÓSTICO DE SISTEMA EN VIVO (⚙️ + BANNER AUTOMÁTICO)
  // ============================================================================
  async function checkCloudHealthBanner() {
    if (!currentSession || !els.cloudUpdateBanner) return;
    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "health" });
      const missing = [];
      if (!res.google_cal_v2) missing.push("Apps Script v2");
      if (!res.has_deal_findings_table) missing.push("SQL v2");
      if (missing.length > 0) {
        els.cloudUpdateBanner.textContent = `⚠️ Pendiente en la nube: ${missing.join(" + ")} · Toca para ver cómo activarlo`;
        els.cloudUpdateBanner.classList.remove("hidden");
      } else {
        els.cloudUpdateBanner.classList.add("hidden");
      }
    } catch (err) {
      if (err?.code === "AUTH_EXPIRED" || /sesión|401|jwt|expirad/i.test(String(err?.message || ""))) {
        els.cloudUpdateBanner.classList.add("hidden");
        return;
      }
      if (err?.code === "EDGE_V1") {
        els.cloudUpdateBanner.textContent = "⚠️ Supabase aún usa v1 · Toca para revisar el diagnóstico";
      } else {
        els.cloudUpdateBanner.textContent = "⚠️ No se pudo conectar con Supabase · Toca para reintentar";
      }
      els.cloudUpdateBanner.classList.remove("hidden");
    }
  }

  if (els.cloudUpdateBanner) {
    els.cloudUpdateBanner.addEventListener("click", () => els.diagBtn.click());
  }

  els.diagBtn.addEventListener("click", async () => {
    openModal(
      `Diagnóstico · Gemelo ${CONFIG.PWA_VERSION}`,
      `<div class="empty-box">Comprobando Edge Functions, Google Calendar, SQL y Push...</div>`
    );

    let pushActive = false;
    try {
      const reg = await navigator.serviceWorker?.ready;
      pushActive = Boolean(await reg?.pushManager?.getSubscription());
    } catch {
      pushActive = false;
    }

    let edgeStatus = {
      ok: false,
      version: "Error de conexión",
      isV1: false,
      isAuthError: false,
      google_cal_v2: false,
      gmail_v3: false,
      has_deal_findings_table: false,
      has_v3_tables: false,
      has_ios_shortcut_secret: false,
      has_google_cal_webhook: false
    };
    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "health" });
      edgeStatus = {
        ok: true,
        version: res.version || "v3.0",
        isV1: false,
        isAuthError: false,
        google_cal_v2: Boolean(res.google_cal_v2),
        gmail_v3: Boolean(res.gmail_v3),
        has_deal_findings_table: Boolean(res.has_deal_findings_table),
        has_v3_tables: Boolean(res.has_v3_tables),
        has_ios_shortcut_secret: Boolean(res.has_ios_shortcut_secret),
        has_google_cal_webhook: Boolean(res.has_google_cal_webhook)
      };
    } catch (err) {
      edgeStatus.version = String(err?.message || "Error de conexión");
      edgeStatus.isV1 = err?.code === "EDGE_V1";
      edgeStatus.isAuthError =
        err?.code === "AUTH_EXPIRED" || /sesión|401|jwt|expirad/i.test(edgeStatus.version);
    }

    const row = (label, ok, detail) => `
      <div class="diag-row">
        <div><strong>${escapeHtml(label)}</strong><small>${escapeHtml(detail)}</small></div>
        <span class="badge ${ok ? "badge-success" : "badge-warning"}">${ok ? "OK" : "Pendiente"}</span>
      </div>
    `;

    const deployCmd = "bash scripts/deploy_supabase.sh";
    let actionBlock = "";
    if (edgeStatus.isV1) {
      actionBlock = `
        <div class="code-box">${deployCmd}</div>
        <button id="copy-deploy-cmd" class="btn btn-primary btn-sm" type="button">Copiar comando de deploy</button>
      `;
    } else if (!edgeStatus.ok) {
      actionBlock = edgeStatus.isAuthError
        ? `<button id="diag-relogin-btn" class="btn btn-primary btn-sm" type="button">Volver a iniciar sesión</button>`
        : `<button id="diag-retry-btn" class="btn btn-primary btn-sm" type="button">Reintentar diagnóstico</button>`;
    }

    els.modalBody.innerHTML = `
      <div class="stack-form">
        ${row(`PWA ${CONFIG.PWA_VERSION} & Sesión`, true, "Persistencia triple (localStorage + IndexedDB + Cookie)")}
        ${row("Edge Functions Supabase", edgeStatus.ok, edgeStatus.ok ? `Versión activa: ${edgeStatus.version}` : edgeStatus.version)}
        ${row("Tablas v3 (Memoria, Hábitos, Chat, Salud)", edgeStatus.has_v3_tables, edgeStatus.has_v3_tables ? "Migración v3 aplicada" : "Ejecuta supabase/migration_v3.sql en Supabase")}
        ${row("Google Calendar Webhook v2", edgeStatus.google_cal_v2, edgeStatus.google_cal_v2 ? "Lectura bidireccional activa" : "Pega google-apps-script/calendar_webhook.gs")}
        ${row("Gmail Automático (Apps Script v3)", edgeStatus.gmail_v3, edgeStatus.gmail_v3 ? "Escaneo de Gmail activo" : "Actualiza Code.gs con v3 para activar Gmail")}
        ${row("Atajos iOS & Siri (Secreto)", edgeStatus.has_ios_shortcut_secret, edgeStatus.has_ios_shortcut_secret ? "Configurado (pulsa ⚡ en la barra superior)" : "Falta APPLE_HEALTH_SECRET en Supabase")}
        ${row("Tabla SQL deal_findings", edgeStatus.has_deal_findings_table, edgeStatus.has_deal_findings_table ? "Migración v2 aplicada" : "Ejecuta supabase/migration_v2.sql")}
        ${row("Notificaciones Push iOS", pushActive, pushActive ? "Suscripción activa en este dispositivo" : "Pulsa 'Activar Push' en la barra superior")}
        ${actionBlock}
      </div>
    `;

    const copyBtn = document.getElementById("copy-deploy-cmd");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(deployCmd);
          showToast("Comando copiado.");
        } catch {
          showToast(deployCmd);
        }
      });
    }

    const reloginBtn = document.getElementById("diag-relogin-btn");
    if (reloginBtn) {
      reloginBtn.addEventListener("click", async () => {
        clearCompactRefreshBackup();
        if (supabaseClient) await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
        closeModal();
        setAuthenticatedUI(null);
      });
    }

    const retryBtn = document.getElementById("diag-retry-btn");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => els.diagBtn.click());
    }
  });

  // ============================================================================
  // WEB PUSH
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

  function restoreCachedBriefingForToday() {
    try {
      const raw = window.localStorage.getItem(BRIEFING_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.date === getLocalYmd() && parsed?.markdown) {
        els.dailyBriefingOutput.innerHTML = formatSimpleMarkdown(parsed.markdown);
        els.dailyBriefingOutput.classList.remove("hidden");
      }
    } catch {
      // Ignore
    }
  }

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
      const md = data.briefing_markdown || data.headline || "";
      els.dailyBriefingOutput.innerHTML = formatSimpleMarkdown(md);
      els.dailyBriefingOutput.classList.remove("hidden");
      try {
        window.localStorage.setItem(
          BRIEFING_CACHE_KEY,
          JSON.stringify({ date: getLocalYmd(), markdown: md })
        );
      } catch {
        // Ignore
      }
    } catch (err) {
      if (!silentErrors) showToast(err.message);
    } finally {
      els.dailyBriefingBtn.disabled = false;
      els.dailyBriefingBtn.textContent = "✨ Briefing IA";
    }
  }

  els.dailyBriefingBtn.addEventListener("click", () => loadAiDailyBriefing());

  async function syncGmailNow(triggerBtn = null) {
    const btn = triggerBtn || els.dailyGmailBtn;
    const orig = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Gmail...";
    }
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "sync_gmail",
        timezone
      });
      if (res.needs_apps_script_v3) {
        showToast(res.message || "Actualiza Apps Script a v3 para escanear Gmail.");
      } else {
        const total = (res.imported_events || 0) + (res.imported_notes || 0);
        showToast(
          total > 0
            ? `Gmail: ${res.imported_events || 0} eventos y ${res.imported_notes || 0} tareas importadas.`
            : res.message || `Gmail escaneado (${res.scanned || 0} correos, sin novedades).`
        );
        if (total > 0) await refreshAllData();
      }
    } catch (err) {
      showToast(`Error Gmail: ${err.message}`);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = orig || "📧 Gmail";
      }
    }
  }

  if (els.dailyGmailBtn) {
    els.dailyGmailBtn.addEventListener("click", () => syncGmailNow(els.dailyGmailBtn));
  }

  async function openGlobalSearchModal() {
    openModal(
      "Buscador global",
      `
      <div class="stack-form">
        <input id="global-search-input" class="search-input-compact" type="search" autofocus placeholder="Buscar citas, tareas, compra, memoria, carreras o chollos..." />
        <div id="global-search-results" class="list-stack">
          <div class="empty-box">Escribe al menos 2 letras para buscar en todo tu Gemelo.</div>
        </div>
      </div>
      `
    );
    const input = document.getElementById("global-search-input");
    const box = document.getElementById("global-search-results");
    let debounceTimer = null;

    setTimeout(() => input?.focus(), 60);

    input.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      const q = input.value.trim();
      if (q.length < 2) {
        box.innerHTML = '<div class="empty-box">Escribe al menos 2 letras para buscar en todo tu Gemelo.</div>';
        return;
      }
      box.innerHTML = '<div class="empty-box">Buscando...</div>';
      debounceTimer = setTimeout(async () => {
        try {
          const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
            mode: "global_search",
            query: q
          });
          const items = res.results || [];
          if (items.length === 0) {
            box.innerHTML = `<div class="empty-box">Sin resultados para «${escapeHtml(q)}».</div>`;
            return;
          }
          const kindLabels = {
            evento: "📅 Evento",
            tarea: "✓ Tarea",
            compra: "🛒 Compra",
            memoria: "🧠 Memoria",
            habito: "🔥 Hábito",
            entreno: "🏃 Entreno",
            alerta: "🔔 Alerta",
            chollo: "🔥 Chollo"
          };
          box.innerHTML = items
            .map(
              (it) => `
              <button type="button" class="search-result-card" data-tab="${escapeHtml(it.tab || "agenda")}" data-kind="${escapeHtml(it.kind || "")}" data-url="${escapeHtml(it.url || "")}">
                <div style="min-width:0;">
                  <div class="item-title">${escapeHtml(it.title)}</div>
                  <div class="item-meta">${escapeHtml(it.subtitle || "")}</div>
                </div>
                <span class="badge badge-accent">${escapeHtml(kindLabels[it.kind] || it.kind)}</span>
              </button>
            `
            )
            .join("");
        } catch (err) {
          box.innerHTML = `<div class="empty-box">Error: ${escapeHtml(err.message)}</div>`;
        }
      }, 240);
    });

    box.addEventListener("click", (ev) => {
      const card = ev.target.closest(".search-result-card");
      if (!card) return;
      const extUrl = card.getAttribute("data-url");
      if (extUrl) {
        window.open(extUrl, "_blank", "noopener");
        return;
      }
      const tab = card.getAttribute("data-tab") || "agenda";
      const kind = card.getAttribute("data-kind") || "";
      closeModal();
      switchTab(tab);
      if (tab === "agenda") {
        if (kind === "tarea") switchAgendaSubtab("notes");
        else if (kind === "compra") switchAgendaSubtab("shopping");
        else if (kind === "habito") switchAgendaSubtab("habits");
        else if (kind === "memoria") switchAgendaSubtab("memory");
        else switchAgendaSubtab("calendar");
      }
    });
  }

  if (els.globalSearchBtn) {
    els.globalSearchBtn.addEventListener("click", openGlobalSearchModal);
  }

  async function openIosShortcutsModal(initialTab = "running") {
    let activeScTab = typeof initialTab === "string" ? initialTab : "running";
    openModal("Conectar iPhone y Atajos", '<div class="empty-box">Cargando URLs listas para usar...</div>');
    try {
      const [cfg, health] = await Promise.all([
        callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "shortcut_config" }),
        callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "health" }).catch(() => ({}))
      ]);
      const healthUrlReady =
        cfg.health_url_ready ||
        cfg.health_url ||
        `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${CONFIG.APPLE_HEALTH_FUNCTION}`;
      const ingestUrlReady =
        cfg.ingest_url_ready ||
        cfg.ingest_url ||
        `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${CONFIG.EDGE_FUNCTION_NAME}`;

      const copyText = async (val, label) => {
        try {
          await navigator.clipboard.writeText(val);
          showToast(`${label} copiado. Pégalo en Atajos.`);
        } catch {
          showToast(val);
        }
      };

      const fieldRow = (typeLabel, keyName, valueHint) => `
        <tr>
          <td><span class="badge badge-accent">${escapeHtml(typeLabel)}</span></td>
          <td><button type="button" class="sc-copy-pill" data-copy="${escapeHtml(keyName)}" data-label="Clave ${escapeHtml(keyName)}">${escapeHtml(keyName)} 📋</button></td>
          <td>${valueHint}</td>
        </tr>
      `;

      const runStatusText = cfg.last_apple_run
        ? `Última carrera Watch: <strong>${escapeHtml(cfg.last_apple_run.name)}</strong> (${Number(cfg.last_apple_run.distance_km).toFixed(2)} km · ${escapeHtml(formatDateOnly(cfg.last_apple_run.activity_date))})`
        : "Sin carreras recibidas desde Apple Watch todavía.";

      const hm = cfg.last_health_metric;
      const hmParts = [];
      if (hm?.steps != null) hmParts.push(`${hm.steps} pasos`);
      if (hm?.sleep_hours != null) hmParts.push(`${hm.sleep_hours}h sueño`);
      if (hm?.resting_hr != null) hmParts.push(`${hm.resting_hr} ppm`);
      if (hm?.weight_kg != null) hmParts.push(`${hm.weight_kg} kg`);
      const healthStatusText = hm
        ? `Último registro (${escapeHtml(formatDateOnly(hm.metric_date))}): <strong>${escapeHtml(hmParts.join(" · ") || "Guardado")}</strong>`
        : "Sin métricas diarias de Apple Health todavía.";

      const renderTabBody = () => {
        if (activeScTab === "running") {
          return `
            <div class="sc-status-pill">
              <span>${runStatusText}</span>
              <span class="badge ${cfg.last_apple_run ? "badge-success" : "badge-warning"}">${cfg.last_apple_run ? "Conectado" : "Pendiente"}</span>
            </div>

            <div class="sc-url-card">
              <div style="font-size:12.5px; color:var(--text-secondary);">
                <strong>Sin cabeceras ni JSON manuales:</strong> esta URL ya lleva tu clave dentro.
              </div>
              <div class="btn-group" style="flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="sc-copy-main-url" data-url="${escapeHtml(healthUrlReady)}" data-label="URL Running">📋 Copiar URL Running</button>
                <button type="button" class="btn btn-secondary btn-sm" id="sc-test-url" data-url="${escapeHtml(healthUrlReady)}">🧪 Probar conexión</button>
              </div>
              <div id="sc-test-result" class="item-meta hidden"></div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">1</span>
              <div>
                <strong>Crea la automatización automática al correr</strong><br>
                En iPhone abre <strong>Atajos</strong> → pestaña inferior <strong>Automatización</strong> → <strong>+</strong> → <strong>Entreno</strong> → elige <strong>Correr</strong>, marca <strong>Al finalizar</strong> y <strong>Ejecutar de inmediato</strong> → <em>Nueva automatización vacía</em>.
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">2</span>
              <div>
                <strong>Lee tu carrera recién terminada</strong><br>
                Pulsa <strong>Añadir acción</strong> → busca <strong>Buscar entrenos</strong> → Ordenar por: <strong>Fecha de inicio</strong> (<em>Más reciente primero</em>) → activa <strong>Límite</strong> = <strong>1</strong>.
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">3</span>
              <div style="width:100%; min-width:0;">
                <strong>Envíala con campos visuales (sin llaves {})</strong><br>
                Añade <strong>Obtener contenido de URL</strong> → pega arriba la <strong>URL Running</strong> → toca la flecha <strong>&gt;</strong> → Método: <strong>POST</strong> → Cuerpo: <strong>JSON</strong> → pulsa <strong>+ Añadir nuevo campo</strong> para cada fila (toca cada clave para copiarla):
                <table class="sc-field-table">
                  <thead><tr><th>Tipo</th><th>Clave (tocar copia)</th><th>Qué elegir en iPhone</th></tr></thead>
                  <tbody>
                    ${fieldRow("Texto", "distance_km", "Toca el hueco → elige <strong>Entrenos</strong> → <strong>Distancia</strong> (vale km o metros)")}
                    ${fieldRow("Texto", "duration_min", "Toca el hueco → elige <strong>Entrenos</strong> → <strong>Duración</strong> (acepta min o h:mm)")}
                    ${fieldRow("Texto", "name", "Escribe <code>Carrera Apple Watch</code>")}
                    ${fieldRow("Texto", "avg_hr", "<em>Opcional:</em> FC media si quieres")}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        }

        if (activeScTab === "health") {
          return `
            <div class="sc-status-pill">
              <span>${healthStatusText}</span>
              <span class="badge ${hm ? "badge-success" : "badge-warning"}">${hm ? "Conectado" : "Pendiente"}</span>
            </div>

            <div class="sc-url-card">
              <div style="font-size:12.5px; color:var(--text-secondary);">
                <strong>Fácil:</strong> empieza solo con <strong>Pasos</strong> y <strong>Sueño</strong> (el servidor suma las muestras solo aunque vengan separadas o en Español).
              </div>
              <div class="btn-group" style="flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="sc-copy-main-url" data-url="${escapeHtml(healthUrlReady)}" data-label="URL Salud">📋 Copiar URL Salud</button>
                <button type="button" class="btn btn-secondary btn-sm" id="sc-test-url" data-url="${escapeHtml(healthUrlReady)}">🧪 Probar conexión</button>
              </div>
              <div id="sc-test-result" class="item-meta hidden"></div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">1</span>
              <div>
                <strong>Automatización nocturna (22:30)</strong><br>
                App <strong>Atajos</strong> → <strong>Automatización</strong> → <strong>+</strong> → <strong>Momento del día</strong> (<strong>22:30</strong>, cada día, <strong>Ejecutar de inmediato</strong>).
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">2</span>
              <div>
                <strong>Añade las métricas de Salud que quieras</strong><br>
                Por cada métrica añade una acción <strong>Buscar muestras de Salud</strong>:<br>
                • Tipo <strong>Pasos</strong> → Filtro: <em>Fecha de inicio es hoy</em><br>
                • Tipo <strong>Análisis de sueño</strong> (opcional) → Filtro: <em>Últimos 1 día</em><br>
                • Tipo <strong>Frecuencia cardíaca en reposo</strong> o <strong>Peso</strong> (opcional) → Orden: <em>Más reciente</em>, Límite <strong>1</strong>.
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">3</span>
              <div style="width:100%; min-width:0;">
                <strong>Envíalas sin cabeceras manuales</strong><br>
                Añade <strong>Obtener contenido de URL</strong> → pega la <strong>URL Salud</strong> → toca <strong>&gt;</strong> → Método: <strong>POST</strong> → Cuerpo: <strong>JSON</strong> → añade estos campos con <strong>+ Añadir nuevo campo</strong>:
                <table class="sc-field-table">
                  <thead><tr><th>Tipo</th><th>Clave (tocar copia)</th><th>Valor</th></tr></thead>
                  <tbody>
                    ${fieldRow("Texto", "mode", 'Escribe <button type="button" class="sc-copy-pill" data-copy="daily_metrics" data-label="Valor daily_metrics">daily_metrics 📋</button>')}
                    ${fieldRow("Texto", "steps", "Variable mágica → <strong>Muestras de Salud</strong> (Pasos)")}
                    ${fieldRow("Texto", "sleep_hours", "<em>Opcional:</em> Variable → <strong>Sueño</strong>")}
                    ${fieldRow("Texto", "resting_hr", "<em>Opcional:</em> Variable → <strong>FC reposo</strong>")}
                    ${fieldRow("Texto", "weight_kg", "<em>Opcional:</em> Variable → <strong>Peso</strong>")}
                  </tbody>
                </table>
              </div>
            </div>

            <details class="sc-manual-details">
              <summary>📝 O anota tu salud de hoy aquí en 5 segundos</summary>
              <form id="sc-manual-health-form" class="stack-form" style="margin-top:10px;">
                <div class="field-row">
                  <div class="field"><label for="mh-steps">Pasos</label><input id="mh-steps" type="number" min="0" value="${hm?.steps ?? ""}" placeholder="9500" /></div>
                  <div class="field"><label for="mh-sleep">Sueño (horas)</label><input id="mh-sleep" type="number" step="0.1" min="0" value="${hm?.sleep_hours ?? ""}" placeholder="7.5" /></div>
                </div>
                <div class="field-row">
                  <div class="field"><label for="mh-hr">FC reposo (ppm)</label><input id="mh-hr" type="number" min="30" value="${hm?.resting_hr ?? ""}" placeholder="52" /></div>
                  <div class="field"><label for="mh-weight">Peso (kg)</label><input id="mh-weight" type="number" step="0.1" min="30" value="${hm?.weight_kg ?? ""}" placeholder="72.4" /></div>
                </div>
                <button class="btn btn-primary btn-sm" type="submit">Guardar métricas de hoy</button>
              </form>
            </details>
          `;
        }

        if (activeScTab === "siri") {
          return `
            <div class="sc-url-card">
              <div style="font-size:12.5px; color:var(--text-secondary);">
                Di <strong>«Oye Siri, Gemelo»</strong> o asígnalo al Botón de Acción del iPhone. Te escucha, guarda todo y te responde hablando.
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="sc-copy-main-url" data-url="${escapeHtml(ingestUrlReady)}" data-label="URL Siri/Voz">📋 Copiar URL Voz / Siri</button>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">1</span>
              <div>
                <strong>Crea el atajo «Gemelo»</strong><br>
                App <strong>Atajos</strong> → <strong>+</strong> → renómbralo arriba como <strong>Gemelo</strong>. Añade la acción <strong>Dictar texto</strong> (Español).
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">2</span>
              <div style="width:100%; min-width:0;">
                <strong>Conéctalo con Gemini</strong><br>
                Añade <strong>Obtener contenido de URL</strong> → pega la <strong>URL Voz / Siri</strong> → toca <strong>&gt;</strong> → Método: <strong>POST</strong> → Cuerpo: <strong>JSON</strong> → añade:
                <table class="sc-field-table">
                  <thead><tr><th>Tipo</th><th>Clave (tocar copia)</th><th>Valor</th></tr></thead>
                  <tbody>
                    ${fieldRow("Texto", "mode", '<button type="button" class="sc-copy-pill" data-copy="ios_shortcut" data-label="Valor ios_shortcut">ios_shortcut 📋</button>')}
                    ${fieldRow("Texto", "text", "Toca el hueco → elige <strong>Texto dictado</strong>")}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">3</span>
              <div>
                <strong>Haz que Siri te responda en voz alta</strong><br>
                Añade <strong>Obtener valor de diccionario</strong> con clave <button type="button" class="sc-copy-pill" data-copy="spoken_reply" data-label="Clave spoken_reply">spoken_reply 📋</button> en <em>Contenidos de URL</em> → añade <strong>Leer texto en voz alta</strong>.
              </div>
            </div>
          `;
        }

        if (activeScTab === "share") {
          return `
            <div class="sc-url-card">
              <div style="font-size:12.5px; color:var(--text-secondary);">
                Para enviar cualquier enlace (Amazon, Chollómetro, noticia) o texto directamente a tu Gemelo desde el botón <strong>Compartir</strong> de iPhone.
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="sc-copy-main-url" data-url="${escapeHtml(ingestUrlReady)}" data-label="URL Compartir">📋 Copiar URL Compartir</button>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">1</span>
              <div>
                <strong>Activa la Hoja de compartir</strong><br>
                App <strong>Atajos</strong> → <strong>+</strong> → toca la <strong>ⓘ</strong> inferior → activa <strong>Mostrar en hoja de compartir</strong>.
              </div>
            </div>

            <div class="sc-step-card">
              <span class="sc-step-num">2</span>
              <div style="width:100%; min-width:0;">
                <strong>Envía lo compartido a Gemini</strong><br>
                Añade <strong>Obtener contenido de URL</strong> → pega la <strong>URL Compartir</strong> → <strong>POST</strong> → Cuerpo <strong>JSON</strong>:
                <table class="sc-field-table">
                  <thead><tr><th>Tipo</th><th>Clave (tocar copia)</th><th>Valor</th></tr></thead>
                  <tbody>
                    ${fieldRow("Texto", "mode", '<button type="button" class="sc-copy-pill" data-copy="share_sheet" data-label="Valor share_sheet">share_sheet 📋</button>')}
                    ${fieldRow("Texto", "text", "Elige <strong>Entrada del atajo</strong>")}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        }

        return `
          <div class="sc-status-pill">
            <span><strong>Gmail Automático:</strong> ${health.gmail_v3 ? "v3 Activo (vuelos, citas, paquetes y facturas)" : "Falta pegar Apps Script v3 en Google"}</span>
            <span class="badge ${health.gmail_v3 ? "badge-success" : "badge-warning"}">${health.gmail_v3 ? "Activo" : "Pendiente v3"}</span>
          </div>

          <div class="btn-group">
            <button id="sc-gmail-sync" class="btn btn-primary btn-sm" type="button">📧 Sincronizar Gmail ahora</button>
          </div>

          <div class="sc-step-card">
            <span class="sc-step-num">1</span>
            <div>
              <strong>Cómo activar Gmail v3 (solo 1 vez)</strong><br>
              Abre <strong>script.google.com</strong> → abre tu proyecto de Gemelo Digital → sustituye <code>Code.gs</code> por el archivo <code>google-apps-script/calendar_webhook.gs</code> del repo → pulsa <strong>Implementar → Administrar implementaciones → Editar (lápiz) → Nueva versión → Implementar</strong> y acepta el permiso de Gmail.
            </div>
          </div>
        `;
      };

      const paintWizard = () => {
        const tabs = [
          { id: "running", label: "🏃 Running" },
          { id: "health", label: "❤️ Salud" },
          { id: "siri", label: "🎙️ Siri" },
          { id: "share", label: "📤 Compartir" },
          { id: "gmail", label: "📧 Gmail" }
        ];
        els.modalBody.innerHTML = `
          <div class="stack-form">
            <div class="sc-tabs" id="sc-tabs">
              ${tabs
                .map(
                  (t) =>
                    `<button type="button" class="sc-tab-btn ${activeScTab === t.id ? "is-active" : ""}" data-sctab="${t.id}">${t.label}</button>`
                )
                .join("")}
            </div>
            <div id="sc-tab-content" class="stack-form">${renderTabBody()}</div>
          </div>
        `;
      };

      paintWizard();

      els.modalBody.onclick = async (ev) => {
        const tabBtn = ev.target.closest(".sc-tab-btn");
        if (tabBtn) {
          activeScTab = tabBtn.getAttribute("data-sctab") || "running";
          paintWizard();
          return;
        }
        const copyMain = ev.target.closest("#sc-copy-main-url");
        if (copyMain) {
          await copyText(copyMain.getAttribute("data-url"), copyMain.getAttribute("data-label"));
          return;
        }
        const copyPill = ev.target.closest(".sc-copy-pill");
        if (copyPill) {
          await copyText(copyPill.getAttribute("data-copy"), copyPill.getAttribute("data-label"));
          return;
        }
        const testBtn = ev.target.closest("#sc-test-url");
        if (testBtn) {
          const outEl = document.getElementById("sc-test-result");
          testBtn.disabled = true;
          testBtn.textContent = "Probando...";
          try {
            const resp = await fetch(testBtn.getAttribute("data-url"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode: "ping" })
            });
            const data = await resp.json();
            if (resp.ok && data.ok) {
              outEl.classList.remove("hidden");
              outEl.style.color = "var(--success)";
              outEl.textContent = `✓ ${data.spoken_reply || "Conexión perfecta."} (versión ${data.version || ""})`;
            } else {
              throw new Error(data.error || `HTTP ${resp.status}`);
            }
          } catch (err) {
            outEl.classList.remove("hidden");
            outEl.style.color = "var(--danger)";
            outEl.textContent = `✕ Error: ${err.message}`;
          } finally {
            testBtn.disabled = false;
            testBtn.textContent = "🧪 Probar conexión";
          }
          return;
        }
        const gmailBtn = ev.target.closest("#sc-gmail-sync");
        if (gmailBtn) {
          await syncGmailNow(gmailBtn);
        }
      };

      els.modalBody.onsubmit = async (ev) => {
        if (ev.target.id !== "sc-manual-health-form") return;
        ev.preventDefault();
        const btn = ev.target.querySelector("button[type='submit']");
        btn.disabled = true;
        btn.textContent = "Guardando...";
        try {
          const res = await callEdgeFunction(CONFIG.APPLE_HEALTH_FUNCTION, {
            mode: "daily_metrics",
            steps: document.getElementById("mh-steps").value,
            sleep_hours: document.getElementById("mh-sleep").value,
            resting_hr: document.getElementById("mh-hr").value,
            weight_kg: document.getElementById("mh-weight").value,
            source: "manual_pwa"
          });
          showToast(res.spoken_reply || "Métricas de salud guardadas.");
          await loadRunning();
          closeModal();
        } catch (err) {
          showToast(`Error: ${err.message}`);
          btn.disabled = false;
          btn.textContent = "Guardar métricas de hoy";
        }
      };
    } catch (err) {
      els.modalBody.innerHTML = `<div class="empty-box">Error: ${escapeHtml(err.message)}</div>`;
    }
  }

  if (els.shortcutsBtn) {
    els.shortcutsBtn.addEventListener("click", () => openIosShortcutsModal("running"));
  }

  els.dailyQuickNoteForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const content = els.dailyQuickNoteInput.value.trim();
    if (!content || !supabaseClient) return;
    els.dailyQuickNoteInput.value = "";
    const { error } = await supabaseClient.from("inbox_notes").insert({
      content,
      category: "general",
      done: false
    });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    showToast("Tarea añadida.");
    await loadAgendaAndNotes();
  });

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

    const pendingNotes = (notes || []).filter((n) => !n.done && !n.is_shopping);
    const shoppingPending = (notes || []).filter((n) => !n.done && n.is_shopping);
    if (pendingNotes.length > 0) {
      els.dailyNotesPreview.innerHTML =
        `<strong>Tareas hoy / pendientes (${pendingNotes.length}):</strong>` +
        pendingNotes
          .slice(0, 4)
          .map(
            (n) => `
            <label class="daily-line">
              <input type="checkbox" data-action="quick-toggle-note" data-id="${escapeHtml(n.id)}" />
              <span>${n.priority === "alta" ? "🔥 " : ""}${escapeHtml(n.content)}</span>
            </label>`
          )
          .join("");
    } else {
      els.dailyNotesPreview.innerHTML = `<strong>Tareas:</strong> Todo al día${shoppingPending.length > 0 ? ` · 🛒 ${shoppingPending.length} en compra` : "."}`;
    }

    const nextPlan = (plans || []).find((p) => p.status === "planned" || p.status === "adapted");
    if (nextPlan) {
      const isToday = nextPlan.planned_date === todayYmd;
      const prefix = isToday ? "Entreno HOY" : `Próx (${formatDateOnly(nextPlan.planned_date)})`;
      els.summaryNextRun.textContent = `${isToday ? "HOY" : formatDateOnly(nextPlan.planned_date)} · ${nextPlan.target_distance_km ?? "?"} km`;
      els.dailyNotesPreview.innerHTML += `<div class="daily-line">🏃 <strong>${escapeHtml(prefix)}:</strong> ${escapeHtml(nextPlan.session_type)} (${nextPlan.target_distance_km ?? "?"} km)</div>`;
    }
  }

  function renderDailyHabitsStrip() {
    if (!els.dailyHabitsStrip || !els.summaryHabitsCount) return;
    const todayYmd = getLocalYmd();
    const active = cachedHabits || [];
    if (active.length === 0) {
      els.dailyHabitsStrip.classList.add("hidden");
      els.dailyHabitsStrip.innerHTML = "";
      els.summaryHabitsCount.textContent = "0/0";
      return;
    }
    const doneSet = new Set(
      (cachedHabitLogs || [])
        .filter((l) => l.log_date === todayYmd && l.completed)
        .map((l) => l.habit_id)
    );
    els.summaryHabitsCount.textContent = `${doneSet.size}/${active.length}`;
    els.dailyHabitsStrip.classList.remove("hidden");
    els.dailyHabitsStrip.innerHTML = active
      .map((h) => {
        const done = doneSet.has(h.id);
        return `<button type="button" class="habit-pill ${done ? "is-done" : ""}" data-action="quick-habit" data-id="${escapeHtml(h.id)}" data-done="${done ? "1" : "0"}">${done ? "✓ " : ""}${escapeHtml(h.icon || "✅")} ${escapeHtml(h.name)}</button>`;
      })
      .join("");
  }

  if (els.dailyHabitsStrip) {
    els.dailyHabitsStrip.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("button[data-action='quick-habit']");
      if (!btn) return;
      await toggleHabitForToday(btn.getAttribute("data-id"), btn.getAttribute("data-done") !== "1");
    });
  }

  els.dailyNotesPreview.addEventListener("change", async (ev) => {
    const cb = ev.target.closest("input[data-action='quick-toggle-note']");
    if (!cb || !supabaseClient) return;
    await supabaseClient.from("inbox_notes").update({ done: cb.checked }).eq("id", cb.getAttribute("data-id"));
    await loadAgendaAndNotes();
  });

  // ============================================================================
  // CHAT CON GEMINI + VOZ + HISTORIAL PERSISTENTE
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
      const dateStr = rec.local_date ? `${formatDateOnly(rec.local_date)} ` : "";
      const hhmm = rec.local_time || (rec.event_date ? formatTimeOnly(rec.event_date) : "");
      const when = dateStr || hhmm ? ` (${dateStr}${hhmm})` : "";
      return `Agenda${calLabel}: ${rec.title || "Evento"}${when}`;
    }
    if (item.type === "update_agenda_event") {
      const dateStr = rec.local_date ? `${formatDateOnly(rec.local_date)} ` : "";
      const hhmm = rec.local_time || (rec.event_date ? formatTimeOnly(rec.event_date) : "");
      const when = dateStr || hhmm ? ` (${dateStr}${hhmm})` : "";
      return `Cita actualizada: ${rec.title || "Evento"}${when}`;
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
      return `Tarea [${rec.project || rec.category || "general"}]`;
    }
    if (item.type === "shopping_item") {
      return `Compra: ${rec.content || "Artículo"}`;
    }
    if (item.type === "complete_note") {
      return `Hecha: ${rec.content || "Nota"}`;
    }
    if (item.type === "save_memory") {
      return `Memoria: ${rec.topic || "Dato"}`;
    }
    if (item.type === "delete_memory") {
      return "Memoria olvidada";
    }
    if (item.type === "complete_habit") {
      return `Hábito hoy: ${rec.name || "Completado"}`;
    }
    if (item.type === "create_habit") {
      return `Nuevo hábito: ${rec.name || "Hábito"}`;
    }
    if (item.type === "running_rpe") {
      return item.fallback ? "Nota Running guardada" : "Sensaciones guardadas";
    }
    if (item.type === "log_run") {
      return `Carrera registrada: ${rec.distance_km ?? "?"} km`;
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

  function renderChatMessagesIntoThread(messages) {
    if (!Array.isArray(messages) || messages.length === 0) return;
    els.chatThread.querySelectorAll(".msg-row").forEach((el) => el.remove());
    chatHistory = messages.slice(-20);
    for (const msg of chatHistory) {
      if (msg.role === "user") {
        appendUserBubble(msg.content);
      } else {
        const row = appendTypingBubble();
        renderAiReplyIntoRow(row, { reply: msg.content, executed: msg.executed || [] });
      }
    }
  }

  async function restoreSavedChat() {
    let loadedLocal = false;
    try {
      const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved) && saved.length > 0 && els.chatThread.querySelectorAll(".msg-row").length === 0) {
          renderChatMessagesIntoThread(saved);
          loadedLocal = true;
        }
      }
    } catch {
      chatHistory = [];
    }

    if (!supabaseClient || !currentSession) return;
    try {
      const { data, error } = await supabaseClient
        .from("chat_messages")
        .select("role, content, executed")
        .order("created_at", { ascending: false })
        .limit(24);
      if (!error && Array.isArray(data) && data.length > 0) {
        const cloudMsgs = data.reverse();
        renderChatMessagesIntoThread(cloudMsgs);
        saveChatHistory();
      } else if (!loadedLocal) {
        chatHistory = [];
      }
    } catch {
      // Keep local fallback
    }
  }

  els.newChatBtn.addEventListener("click", () => {
    chatHistory = [];
    saveChatHistory();
    els.chatThread.querySelectorAll(".msg-row").forEach((el) => el.remove());
    const welcome = els.chatThread.querySelector(".chat-welcome");
    if (welcome) welcome.classList.remove("hidden");
    if (currentSession) {
      callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, { mode: "clear_chat" }).catch(() => {});
    }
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
        await refreshAllData();
        const touchedAgenda = data.executed.some((it) =>
          it.type === "agenda_event" || it.type === "update_agenda_event" || it.type === "delete_agenda_event"
        );
        if (touchedAgenda) {
          syncGoogleCalendarAuto({ force: true, silent: true });
        }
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
    if (isLiveDictating && speechRec) {
      dictationCancelled = false;
      try {
        speechRec.stop();
      } catch {
        // Ignore
      }
      cleanupDictationUI();
    }
    const text = els.voiceText.value.trim();
    if (!text) return;
    els.voiceText.value = "";
    els.voiceText.style.height = "auto";
    await sendToGemini({ text });
  });

  // Dictado en vivo (transcripción inmediata al campo de texto) + fallback MediaRecorder
  function resizeComposerTextarea() {
    els.voiceText.style.height = "auto";
    els.voiceText.style.height = `${Math.min(els.voiceText.scrollHeight, 110)}px`;
    els.voiceText.scrollTop = els.voiceText.scrollHeight;
  }

  function cleanupDictationUI() {
    isLiveDictating = false;
    speechRec = null;
    els.micBtn.classList.remove("is-recording");
    els.recordingPill.classList.add("hidden");
  }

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

  async function startAudioBlobRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      showToast("Usa el micrófono del teclado del iPhone o escribe tu mensaje.");
      els.voiceText.focus();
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
      els.recordingTimer.textContent = "Grabando audio 0:00";
      els.sendRecBtn.classList.remove("hidden");
      els.micBtn.classList.add("is-recording");
      els.recordingPill.classList.remove("hidden");

      recInterval = setInterval(() => {
        recSeconds += 1;
        const mins = Math.floor(recSeconds / 60);
        const secs = String(recSeconds % 60).padStart(2, "0");
        els.recordingTimer.textContent = `Grabando audio ${mins}:${secs}`;
        if (recSeconds >= 45 && mediaRecorder && mediaRecorder.state === "recording") {
          mediaRecorder.stop();
        }
      }, 1000);
    } catch {
      cleanupRecordingUI();
      showToast("No se pudo acceder al micrófono.");
    }
  }

  els.sendRecBtn.addEventListener("click", () => {
    if (isLiveDictating && speechRec) {
      els.voiceForm.requestSubmit();
    } else if (mediaRecorder && mediaRecorder.state === "recording") {
      recordingCancelled = false;
      mediaRecorder.stop();
    }
  });

  els.cancelRecBtn.addEventListener("click", () => {
    if (isLiveDictating && speechRec) {
      dictationCancelled = true;
      try {
        speechRec.stop();
      } catch {
        // Ignore
      }
      els.voiceText.value = baseTextBeforeDictation;
      resizeComposerTextarea();
      cleanupDictationUI();
      return;
    }
    recordingCancelled = true;
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    } else {
      cleanupRecordingUI();
    }
  });

  els.micBtn.addEventListener("click", async () => {
    if (isLiveDictating && speechRec) {
      dictationCancelled = false;
      try {
        speechRec.stop();
      } catch {
        // Ignore
      }
      cleanupDictationUI();
      els.voiceText.focus();
      return;
    }

    if (mediaRecorder && mediaRecorder.state === "recording") {
      recordingCancelled = false;
      mediaRecorder.stop();
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      await startAudioBlobRecording();
      return;
    }

    let gotAnyTranscript = false;
    try {
      const rec = new SpeechRec();
      rec.lang = "es-ES";
      rec.interimResults = true;
      rec.continuous = true;
      speechRec = rec;
      isLiveDictating = true;
      dictationCancelled = false;
      baseTextBeforeDictation = els.voiceText.value.trim();

      els.recordingTimer.textContent = "Dictando en vivo · Toca Enviar o el micro al terminar";
      els.sendRecBtn.classList.remove("hidden");
      els.micBtn.classList.add("is-recording");
      els.recordingPill.classList.remove("hidden");

      rec.onresult = (event) => {
        if (dictationCancelled) return;
        let spoken = "";
        for (let i = 0; i < event.results.length; i += 1) {
          spoken += event.results[i][0].transcript;
        }
        const cleaned = spoken.trim();
        if (cleaned) gotAnyTranscript = true;
        els.voiceText.value = baseTextBeforeDictation
          ? `${baseTextBeforeDictation}${cleaned ? " " + cleaned : ""}`
          : cleaned;
        resizeComposerTextarea();
      };

      rec.onerror = async (ev) => {
        const errCode = ev?.error || "";
        cleanupDictationUI();
        if (!gotAnyTranscript && !dictationCancelled && errCode !== "aborted" && errCode !== "no-speech") {
          await startAudioBlobRecording();
        }
      };

      rec.onend = () => {
        if (isLiveDictating) cleanupDictationUI();
      };

      rec.start();
    } catch {
      cleanupDictationUI();
      await startAudioBlobRecording();
    }
  });

  // ============================================================================
  // AGENDA & NOTAS (SINCRONIZACIÓN BIDIRECCIONAL + EDICIÓN + AGRUPACIÓN)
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
        els.calSyncStatus.textContent = `Falta actualizar Google Apps Script (calendar_webhook.gs) para importar citas automáticamente desde Google Calendar.`;
        els.calSyncStatus.classList.remove("hidden");
        els.calSyncStatus.classList.add("is-warn");
        if (!silent) showToast("Actualiza Apps Script v2 (ver ⚙️ Diagnóstico).");
      } else {
        els.calSyncStatus.textContent = `Google Calendar sincronizado a las ${nowTime} (+${res.pulled_count || 0} importados, ${res.pushed_count || 0} subidos).`;
        els.calSyncStatus.classList.remove("hidden", "is-warn");
        if (!silent) showToast("Google Calendar sincronizado.");
      }
      await loadAgendaAndNotes();
    } catch (err) {
      els.calSyncStatus.textContent = err.message;
      els.calSyncStatus.classList.remove("hidden");
      els.calSyncStatus.classList.add("is-warn");
      if (!silent) showToast(err.message);
    } finally {
      syncInProgress = false;
      els.syncCalBtn.disabled = false;
      els.syncCalBtn.textContent = "↻ Sync";
    }
  }

  els.syncCalBtn.addEventListener("click", () => syncGoogleCalendarAuto({ force: true, silent: false }));

  function renderAgendaGrouped(events) {
    const todayYmd = getLocalYmd();
    const tomorrowYmd = getLocalYmd(new Date(Date.now() + 24 * 3600 * 1000));
    const groups = new Map();

    for (const evItem of events) {
      const ymd = getLocalYmd(new Date(evItem.event_date));
      if (!groups.has(ymd)) groups.set(ymd, []);
      groups.get(ymd).push(evItem);
    }

    const htmlParts = [];
    for (const [ymd, items] of groups.entries()) {
      const labelPrefix = ymd === todayYmd ? "HOY · " : ymd === tomorrowYmd ? "MAÑANA · " : "";
      htmlParts.push(`<div class="day-group-header">${escapeHtml(labelPrefix + formatDateOnly(ymd))}</div>`);
      for (const evItem of items) {
        const parts = formatDateParts(evItem.event_date);
        const rel = formatRelativeEventTime(evItem.event_date);
        const calBadge = evItem.synced_google_cal
          ? '<span class="badge badge-success">Google Cal</span>'
          : '<span class="badge badge-warning">Pend. sync</span>';
        htmlParts.push(`
          <article class="item-card">
            <div class="item-top">
              <div class="event-row">
                <div class="date-box">
                  <strong>${escapeHtml(parts.day)}</strong>
                  <span>${escapeHtml(parts.month)}</span>
                </div>
                <div>
                  <h3 class="item-title">${escapeHtml(evItem.title)}</h3>
                  <div class="item-meta">
                    <strong>${escapeHtml(formatTimeOnly(evItem.event_date))}</strong>${rel ? ` (${escapeHtml(rel)})` : ""}${evItem.notes ? ` · ${escapeHtml(evItem.notes)}` : ""}
                  </div>
                </div>
              </div>
              ${calBadge}
            </div>
            <div class="item-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-action="edit-event" data-id="${escapeHtml(evItem.id)}">Editar</button>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-event" data-id="${escapeHtml(evItem.id)}">Borrar</button>
            </div>
          </article>
        `);
      }
    }
    return htmlParts.join("");
  }

  function switchCalView(view) {
    currentCalView = view;
    document.querySelectorAll("#cal-view-switch .seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-calview") === view);
    });
    const isMonth = view === "month";
    els.calMonthWidget.classList.toggle("hidden", !isMonth);
    els.calSelectedDayPanel.classList.toggle("hidden", !isMonth);
    els.agendaList.classList.toggle("hidden", isMonth);
  }

  document.querySelectorAll("#cal-view-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchCalView(btn.getAttribute("data-calview")));
  });

  function renderMonthlyCalendar(events, notes, plans) {
    if (!els.calGrid) return;
    const year = calCursorDate.getFullYear();
    const month = calCursorDate.getMonth();
    const todayYmd = getLocalYmd();

    els.calMonthTitle.textContent = new Intl.DateTimeFormat("es-ES", {
      month: "long",
      year: "numeric"
    }).format(new Date(year, month, 1));

    const eventDays = new Set((events || []).map((e) => getLocalYmd(new Date(e.event_date))));
    const planDays = new Set((plans || []).map((p) => String(p.planned_date || "").slice(0, 10)));
    const noteDays = new Set(
      (notes || [])
        .filter((n) => !n.done && n.remind_at)
        .map((n) => getLocalYmd(new Date(n.remind_at)))
    );

    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Lunes = 0
    const gridStart = new Date(year, month, 1 - startOffset);

    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const ymd = getLocalYmd(cellDate);
      const isOut = cellDate.getMonth() !== month;
      const isToday = ymd === todayYmd;
      const isSelected = ymd === selectedCalDate;

      const dots = [];
      if (eventDays.has(ymd)) dots.push('<i class="dot dot-blue"></i>');
      if (planDays.has(ymd)) dots.push('<i class="dot dot-green"></i>');
      if (noteDays.has(ymd)) dots.push('<i class="dot dot-amber"></i>');

      const cls = [
        "cal-cell",
        isOut ? "is-out" : "",
        isToday ? "is-today" : "",
        isSelected ? "is-selected" : ""
      ]
        .filter(Boolean)
        .join(" ");

      cells.push(`
        <button type="button" class="${cls}" data-calday="${ymd}">
          <span class="cal-cell-num">${cellDate.getDate()}</span>
          <span class="cal-cell-dots">${dots.join("")}</span>
        </button>
      `);
    }
    els.calGrid.innerHTML = cells.join("");

    // Render Selected Day Panel
    const selObj = new Date(`${selectedCalDate}T12:00:00`);
    const dayTitle = new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(selObj);
    const prefix = selectedCalDate === todayYmd ? "HOY · " : "";
    els.calDayTitle.textContent = `${prefix}${dayTitle}`;

    const dayEvents = (events || []).filter((e) => getLocalYmd(new Date(e.event_date)) === selectedCalDate);
    const dayPlans = (plans || []).filter((p) => String(p.planned_date || "").slice(0, 10) === selectedCalDate);
    const dayNotes = (notes || []).filter((n) => !n.done && n.remind_at && getLocalYmd(new Date(n.remind_at)) === selectedCalDate);

    const dayHtml = [];
    for (const evItem of dayEvents) {
      const rel = formatRelativeEventTime(evItem.event_date);
      const calBadge = evItem.synced_google_cal
        ? '<span class="badge badge-success">Google Cal</span>'
        : '<span class="badge badge-warning">Pend. sync</span>';
      dayHtml.push(`
        <article class="item-card">
          <div class="item-top">
            <div>
              <h3 class="item-title">${escapeHtml(formatTimeOnly(evItem.event_date))} · ${escapeHtml(evItem.title)}</h3>
              <div class="item-meta">${rel ? `${escapeHtml(rel)}` : "Evento"}${evItem.notes ? ` · ${escapeHtml(evItem.notes)}` : ""}</div>
            </div>
            ${calBadge}
          </div>
          <div class="item-actions">
            <button class="btn btn-secondary btn-sm" type="button" data-action="edit-event" data-id="${escapeHtml(evItem.id)}">Editar</button>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-event" data-id="${escapeHtml(evItem.id)}">Borrar</button>
          </div>
        </article>
      `);
    }

    for (const p of dayPlans) {
      dayHtml.push(`
        <article class="item-card is-highlight">
          <div class="item-top">
            <div>
              <h3 class="item-title">🏃 ${escapeHtml(p.session_type)}</h3>
              <div class="item-meta">${escapeHtml(p.description)} (${p.target_distance_km ?? "?"} km · ${escapeHtml(p.target_pace || "Libre")})</div>
            </div>
            <span class="badge badge-success">Running</span>
          </div>
        </article>
      `);
    }

    for (const n of dayNotes) {
      dayHtml.push(`
        <article class="item-card">
          <div class="item-top">
            <div>
              <h3 class="item-title">⏰ ${escapeHtml(formatTimeOnly(n.remind_at))} · ${escapeHtml(n.content)}</h3>
              <div class="item-meta">Recordatorio [${escapeHtml(n.category || "general")}]</div>
            </div>
            <span class="badge badge-warning">Aviso</span>
          </div>
        </article>
      `);
    }

    els.calDayItems.innerHTML =
      dayHtml.length > 0
        ? dayHtml.join("")
        : '<div class="empty-box">Día libre. Toca <strong>+ Evento este día</strong> o pídeselo a Gemini.</div>';
  }

  els.calPrevMonth.addEventListener("click", () => {
    calCursorDate = new Date(calCursorDate.getFullYear(), calCursorDate.getMonth() - 1, 1);
    renderMonthlyCalendar(cachedEvents, cachedNotes, cachedPlans);
  });

  els.calNextMonth.addEventListener("click", () => {
    calCursorDate = new Date(calCursorDate.getFullYear(), calCursorDate.getMonth() + 1, 1);
    renderMonthlyCalendar(cachedEvents, cachedNotes, cachedPlans);
  });

  els.calTodayBtn.addEventListener("click", () => {
    calCursorDate = new Date();
    selectedCalDate = getLocalYmd();
    renderMonthlyCalendar(cachedEvents, cachedNotes, cachedPlans);
  });

  els.calGrid.addEventListener("click", (ev) => {
    const cell = ev.target.closest("[data-calday]");
    if (!cell) return;
    selectedCalDate = cell.getAttribute("data-calday");
    const [y, m] = selectedCalDate.split("-").map(Number);
    if (y !== calCursorDate.getFullYear() || m - 1 !== calCursorDate.getMonth()) {
      calCursorDate = new Date(y, m - 1, 1);
    }
    renderMonthlyCalendar(cachedEvents, cachedNotes, cachedPlans);
  });

  els.calDayAddBtn.addEventListener("click", () => openAgendaEventModal(null, selectedCalDate));

  async function loadAgendaAndNotes() {
    if (!supabaseClient) return;
    const pastWindowIso = new Date(Date.now() - 35 * 24 * 3600 * 1000).toISOString();
    const futureWindowIso = new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString();
    const listCutoffMs = Date.now() - 24 * 3600 * 1000;

    const [agendaRes, notesRes] = await Promise.all([
      supabaseClient
        .from("agenda_events")
        .select("*")
        .gte("event_date", pastWindowIso)
        .lte("event_date", futureWindowIso)
        .order("event_date", { ascending: true })
        .limit(150),
      supabaseClient
        .from("inbox_notes")
        .select("*")
        .order("done", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(80)
    ]);

    const events = agendaRes.data || [];
    cachedEvents = events;
    const upcomingEvents = events.filter((e) => Date.parse(e.event_date) >= listCutoffMs);
    const upcomingEvent = events.find((e) => Date.parse(e.event_date) >= Date.now() - 3600 * 1000);
    els.summaryNextEvent.textContent = upcomingEvent
      ? `${formatTimeOnly(upcomingEvent.event_date)} · ${upcomingEvent.title}`
      : "Despejada";

    if (agendaRes.error) {
      els.agendaList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(agendaRes.error.message)}</div>`;
    } else if (upcomingEvents.length === 0) {
      els.agendaList.innerHTML = '<div class="empty-box">No tienes citas próximas. Pulsa <strong>+ Evento</strong>, <strong>↻ Sync</strong> o pídeselo a Gemini.</div>';
    } else {
      els.agendaList.innerHTML = renderAgendaGrouped(upcomingEvents);
    }

    const allNotes = notesRes.data || [];
    cachedNotes = allNotes;
    const taskItemsAll = allNotes.filter((n) => !n.is_shopping);
    const shoppingItemsAll = allNotes.filter((n) => Boolean(n.is_shopping));

    const priorityRank = { alta: 0, normal: 1, baja: 2 };
    const sortTasks = (arr) =>
      arr.slice().sort((a, b) => {
        const pa = priorityRank[a.priority || "normal"] ?? 1;
        const pb = priorityRank[b.priority || "normal"] ?? 1;
        if (pa !== pb) return pa - pb;
        const da = a.due_date || "9999-12-31";
        const db = b.due_date || "9999-12-31";
        return da.localeCompare(db);
      });

    const pendingNotesAll = sortTasks(taskItemsAll.filter((n) => !n.done));
    const doneNotesAll = taskItemsAll.filter((n) => n.done);
    const pendingShopping = shoppingItemsAll.filter((n) => !n.done);
    const doneShopping = shoppingItemsAll.filter((n) => n.done);

    const shoppingSuffix = pendingShopping.length > 0 ? ` · ${pendingShopping.length} compra` : "";
    els.summaryNotesCount.textContent = `${pendingNotesAll.length} ${pendingNotesAll.length === 1 ? "tarea" : "tareas"}${shoppingSuffix}`;

    renderDailySummaryPreview(upcomingEvents, allNotes, cachedPlans);
    renderMonthlyCalendar(events, allNotes, cachedPlans);

    const todayYmd = getLocalYmd();
    const filterCat = (arr) => {
      if (currentNoteFilter === "all") return arr;
      if (currentNoteFilter === "today") return arr.filter((n) => n.due_date === todayYmd);
      if (currentNoteFilter === "alta") return arr.filter((n) => n.priority === "alta");
      return arr.filter((n) => (n.project || n.category || "personal").toLowerCase() === currentNoteFilter);
    };

    const filteredPending = filterCat(pendingNotesAll);
    const filteredDone = filterCat(doneNotesAll);

    const recLabels = { daily: "Diaria", weekly: "Semanal", monthly: "Mensual" };
    const renderNoteCard = (note) => {
      const prioHtml = note.priority === "alta"
        ? `<span class="badge priority-badge-alta">🔥 Alta</span>`
        : note.priority === "baja"
        ? `<span class="badge priority-badge-baja">Baja</span>`
        : "";
      const projLabel = note.project || note.category || "personal";
      const dueHtml = note.due_date ? ` · 📅 ${escapeHtml(formatDateOnly(note.due_date))}` : "";
      const recHtml = note.recurrence ? ` · 🔁 ${escapeHtml(recLabels[note.recurrence] || note.recurrence)}` : "";
      const remHtml = note.remind_at ? ` · ⏰ ${escapeHtml(formatDateTime(note.remind_at))}` : "";
      return `
      <article class="item-card">
        <div class="item-top">
          <div class="note-row">
            <input type="checkbox" data-action="toggle-note" data-id="${escapeHtml(note.id)}" ${note.done ? "checked" : ""} />
            <div>
              <div class="item-title ${note.done ? "note-done" : ""}">${escapeHtml(note.content)}</div>
              <div class="item-meta">
                ${prioHtml}
                <span class="badge badge-accent">${escapeHtml(projLabel)}</span>${dueHtml}${recHtml}${remHtml}
              </div>
            </div>
          </div>
          <div class="btn-group">
            <button class="btn btn-secondary btn-sm" type="button" data-action="edit-note" data-id="${escapeHtml(note.id)}">Editar</button>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-note" data-id="${escapeHtml(note.id)}">Borrar</button>
          </div>
        </div>
      </article>
    `;
    };

    if (notesRes.error) {
      els.notesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(notesRes.error.message)}</div>`;
    } else if (filteredPending.length === 0) {
      els.notesList.innerHTML = '<div class="empty-box">No hay tareas pendientes en este filtro.</div>';
    } else {
      els.notesList.innerHTML = filteredPending.map(renderNoteCard).join("");
    }

    if (filteredDone.length > 0) {
      els.notesDoneSection.classList.remove("hidden");
      const isHidden = els.notesDoneList.classList.contains("hidden");
      els.toggleDoneNotesBtn.textContent = `${isHidden ? "Ver" : "Ocultar"} completadas (${filteredDone.length})`;
      els.notesDoneList.innerHTML = filteredDone.map(renderNoteCard).join("");
    } else {
      els.notesDoneSection.classList.add("hidden");
      els.notesDoneList.innerHTML = "";
    }

    // Lista de la compra
    if (els.shoppingList && els.shoppingDoneList && els.shoppingClearDoneBtn) {
      const renderShopItem = (it) => `
        <article class="item-card">
          <div class="item-top">
            <label class="note-row" style="cursor:pointer; flex:1;">
              <input type="checkbox" data-action="toggle-note" data-id="${escapeHtml(it.id)}" ${it.done ? "checked" : ""} />
              <span class="item-title ${it.done ? "note-done" : ""}">${escapeHtml(it.content)}</span>
            </label>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-note" data-id="${escapeHtml(it.id)}">✕</button>
          </div>
        </article>
      `;
      els.shoppingList.innerHTML = pendingShopping.length > 0
        ? pendingShopping.map(renderShopItem).join("")
        : '<div class="empty-box">Tu lista de la compra está vacía. Añade cosas arriba o díselo a Gemini.</div>';
      els.shoppingDoneList.innerHTML = doneShopping.map(renderShopItem).join("");
      els.shoppingClearDoneBtn.classList.toggle("hidden", doneShopping.length === 0);
    }
  }

  els.toggleDoneNotesBtn.addEventListener("click", () => {
    els.notesDoneList.classList.toggle("hidden");
    const count = els.notesDoneList.children.length;
    const isHidden = els.notesDoneList.classList.contains("hidden");
    els.toggleDoneNotesBtn.textContent = `${isHidden ? "Ver" : "Ocultar"} completadas (${count})`;
  });

  els.notesQuickForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const content = els.notesQuickInput.value.trim();
    if (!content || !supabaseClient) return;
    els.notesQuickInput.value = "";
    const proj = ["trabajo", "casa", "familia", "personal"].includes(currentNoteFilter) ? currentNoteFilter : "personal";
    const prio = currentNoteFilter === "alta" ? "alta" : "normal";
    const due = currentNoteFilter === "today" ? getLocalYmd() : null;
    const { error } = await supabaseClient.from("inbox_notes").insert({
      content,
      category: proj,
      project: proj,
      priority: prio,
      due_date: due,
      is_shopping: false,
      done: false
    });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    showToast("Tarea guardada.");
    await loadAgendaAndNotes();
  });

  if (els.shoppingQuickForm) {
    els.shoppingQuickForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const raw = els.shoppingQuickInput.value.trim();
      if (!raw || !supabaseClient) return;
      els.shoppingQuickInput.value = "";
      const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
      const rows = (parts.length > 0 ? parts : [raw]).map((content) => ({
        content,
        category: "compras",
        project: "compras",
        priority: "normal",
        is_shopping: true,
        done: false
      }));
      const { error } = await supabaseClient.from("inbox_notes").insert(rows);
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      showToast(rows.length > 1 ? `${rows.length} productos añadidos.` : "Añadido a la compra.");
      await loadAgendaAndNotes();
    });
  }

  if (els.shoppingClearDoneBtn) {
    els.shoppingClearDoneBtn.addEventListener("click", async () => {
      if (!supabaseClient) return;
      await supabaseClient.from("inbox_notes").delete().eq("is_shopping", true).eq("done", true);
      showToast("Productos comprados limpiados.");
      await loadAgendaAndNotes();
    });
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

  function openAgendaEventModal(existingEvent = null, prefillYmd = null) {
    const defaultDate = existingEvent
      ? toDatetimeLocalInput(existingEvent.event_date)
      : prefillYmd
      ? `${prefillYmd}T10:00`
      : (() => {
          const t = new Date(Date.now() + 24 * 3600 * 1000);
          t.setHours(10, 0, 0, 0);
          return toDatetimeLocalInput(t.toISOString());
        })();

    openModal(
      existingEvent ? "Editar evento de Google Calendar" : "Nuevo evento en Google Calendar",
      `
      <form id="modal-agenda-form" class="stack-form">
        <div class="field">
          <label for="m-agenda-title">Título</label>
          <input id="m-agenda-title" type="text" required value="${escapeHtml(existingEvent?.title || "")}" placeholder="Ej. Revisión coche" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-agenda-date">Fecha y hora</label>
            <input id="m-agenda-date" type="datetime-local" required value="${escapeHtml(defaultDate)}" />
          </div>
          <div class="field">
            <label for="m-agenda-dur">Duración (min)</label>
            <input id="m-agenda-dur" type="number" min="15" step="15" value="60" />
          </div>
        </div>
        <div class="field">
          <label for="m-agenda-notes">Notas (opcional)</label>
          <input id="m-agenda-notes" type="text" value="${escapeHtml(existingEvent?.notes || "")}" placeholder="Taller oficial / detalles" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">${existingEvent ? "Guardar cambios y sincronizar" : "Guardar y sincronizar con Google"}</button>
      </form>
      `
    );

    document.getElementById("modal-agenda-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type='submit']");
      btn.disabled = true;
      btn.textContent = "Sincronizando...";
      try {
        const payload = {
          mode: existingEvent ? "update_calendar" : "sync_calendar",
          ...(existingEvent ? { event_id: existingEvent.id } : {}),
          title: document.getElementById("m-agenda-title").value.trim(),
          event_date: new Date(document.getElementById("m-agenda-date").value).toISOString(),
          duration_min: Number(document.getElementById("m-agenda-dur").value) || 60,
          notes: document.getElementById("m-agenda-notes").value.trim() || null
        };
        const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, payload);
        closeModal();
        showToast(res.google_synced ? "Sincronizado con Google Calendar." : "Guardado en Agenda.");
        await loadAgendaAndNotes();
        syncGoogleCalendarAuto({ force: true, silent: true });
      } catch (err) {
        showToast(`Error: ${err.message}`);
        btn.disabled = false;
        btn.textContent = existingEvent ? "Guardar cambios y sincronizar" : "Guardar y sincronizar con Google";
      }
    });
  }

  els.addAgendaFab.addEventListener("click", () => openAgendaEventModal(null));

  function openNoteModal(existingNote = null) {
    const remindVal = existingNote?.remind_at ? toDatetimeLocalInput(existingNote.remind_at) : "";
    const proj = existingNote?.project || existingNote?.category || "personal";
    const prio = existingNote?.priority || "normal";
    const due = existingNote?.due_date || "";
    const rec = existingNote?.recurrence || "";
    openModal(
      existingNote ? "Editar tarea / nota" : "Nueva tarea",
      `
      <form id="modal-note-form" class="stack-form">
        <div class="field">
          <label for="m-note-content">Contenido</label>
          <input id="m-note-content" type="text" required value="${escapeHtml(existingNote?.content || "")}" placeholder="Ej. Pedir cita dentista" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-note-proj">Proyecto / Área</label>
            <select id="m-note-proj">
              ${["personal", "trabajo", "casa", "familia", "viajes", "salud", "compras"]
                .map((c) => `<option value="${c}" ${proj === c ? "selected" : ""}>${c[0].toUpperCase() + c.slice(1)}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field">
            <label for="m-note-prio">Prioridad</label>
            <select id="m-note-prio">
              <option value="alta" ${prio === "alta" ? "selected" : ""}>🔥 Alta</option>
              <option value="normal" ${prio === "normal" ? "selected" : ""}>Normal</option>
              <option value="baja" ${prio === "baja" ? "selected" : ""}>Baja</option>
            </select>
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-note-due">Fecha límite (opcional)</label>
            <input id="m-note-due" type="date" value="${escapeHtml(due)}" />
          </div>
          <div class="field">
            <label for="m-note-rec">Recurrencia</label>
            <select id="m-note-rec">
              <option value="" ${rec === "" ? "selected" : ""}>Sin repetición</option>
              <option value="daily" ${rec === "daily" ? "selected" : ""}>Diaria</option>
              <option value="weekly" ${rec === "weekly" ? "selected" : ""}>Semanal</option>
              <option value="monthly" ${rec === "monthly" ? "selected" : ""}>Mensual</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="m-note-remind">Aviso Push (opcional)</label>
          <input id="m-note-remind" type="datetime-local" value="${escapeHtml(remindVal)}" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">${existingNote ? "Guardar cambios" : "Guardar tarea"}</button>
      </form>
      `
    );

    document.getElementById("modal-note-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawRemind = document.getElementById("m-note-remind").value;
      const projVal = document.getElementById("m-note-proj").value;
      const recVal = document.getElementById("m-note-rec").value || null;
      const dueVal = document.getElementById("m-note-due").value || null;
      const fields = {
        content: document.getElementById("m-note-content").value.trim(),
        category: projVal,
        project: projVal,
        priority: document.getElementById("m-note-prio").value,
        due_date: dueVal,
        recurrence: recVal,
        is_shopping: projVal === "compras" ? true : Boolean(existingNote?.is_shopping),
        remind_at: rawRemind ? new Date(rawRemind).toISOString() : null
      };
      const query = existingNote
        ? supabaseClient.from("inbox_notes").update(fields).eq("id", existingNote.id)
        : supabaseClient.from("inbox_notes").insert({ ...fields, done: false });
      const { error } = await query;
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      closeModal();
      showToast(existingNote ? "Tarea actualizada." : "Tarea guardada.");
      await loadAgendaAndNotes();
    });
  }

  els.addNoteFab.addEventListener("click", () => openNoteModal(null));

  const handleAgendaItemClick = async (ev) => {
    const editBtn = ev.target.closest("button[data-action='edit-event']");
    if (editBtn) {
      const evObj = cachedEvents.find((e) => e.id === editBtn.getAttribute("data-id"));
      if (evObj) openAgendaEventModal(evObj);
      return;
    }

    const delBtn = ev.target.closest("button[data-action='delete-event']");
    if (!delBtn || !supabaseClient) return;
    delBtn.disabled = true;
    try {
      await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "delete_calendar",
        event_id: delBtn.getAttribute("data-id")
      });
      showToast("Evento eliminado.");
      await loadAgendaAndNotes();
      syncGoogleCalendarAuto({ force: true, silent: true });
    } catch (err) {
      showToast(`Error: ${err.message}`);
      delBtn.disabled = false;
    }
  };

  els.agendaList.addEventListener("click", handleAgendaItemClick);
  els.calDayItems.addEventListener("click", handleAgendaItemClick);

  const handleNotesContainerClick = async (ev) => {
    const editBtn = ev.target.closest("button[data-action='edit-note']");
    if (editBtn) {
      const noteObj = cachedNotes.find((n) => n.id === editBtn.getAttribute("data-id"));
      if (noteObj) openNoteModal(noteObj);
      return;
    }
    const delBtn = ev.target.closest("button[data-action='delete-note']");
    if (delBtn && supabaseClient) {
      await supabaseClient.from("inbox_notes").delete().eq("id", delBtn.getAttribute("data-id"));
      await loadAgendaAndNotes();
    }
  };

  const shiftYmdRecurrence = (ymd, rec) => {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? new Date(`${ymd}T12:00:00Z`) : new Date();
    if (rec === "daily") d.setUTCDate(d.getUTCDate() + 1);
    else if (rec === "weekly") d.setUTCDate(d.getUTCDate() + 7);
    else if (rec === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
    return d.toISOString().slice(0, 10);
  };

  const handleNotesContainerChange = async (ev) => {
    const checkbox = ev.target.closest("input[data-action='toggle-note']");
    if (!checkbox || !supabaseClient) return;
    const noteId = checkbox.getAttribute("data-id");
    const existing = cachedNotes.find((n) => n.id === noteId);
    await supabaseClient.from("inbox_notes").update({ done: checkbox.checked }).eq("id", noteId);
    if (checkbox.checked && existing?.recurrence && !existing?.is_shopping) {
      const nextDue = shiftYmdRecurrence(existing.due_date || getLocalYmd(), existing.recurrence);
      let nextRemind = null;
      if (existing.remind_at) {
        const prevIso = new Date(existing.remind_at).toISOString();
        nextRemind = `${shiftYmdRecurrence(prevIso.slice(0, 10), existing.recurrence)}T${prevIso.slice(11)}`;
      }
      await supabaseClient.from("inbox_notes").insert({
        content: existing.content,
        category: existing.category || "personal",
        project: existing.project || "personal",
        priority: existing.priority || "normal",
        due_date: nextDue,
        recurrence: existing.recurrence,
        is_shopping: false,
        remind_at: nextRemind,
        done: false
      });
      showToast(`Siguiente repetición programada para ${formatDateOnly(nextDue)}.`);
    }
    await loadAgendaAndNotes();
  };

  els.notesList.addEventListener("click", handleNotesContainerClick);
  els.notesList.addEventListener("change", handleNotesContainerChange);
  els.notesDoneList.addEventListener("click", handleNotesContainerClick);
  els.notesDoneList.addEventListener("change", handleNotesContainerChange);
  if (els.shoppingList) {
    els.shoppingList.addEventListener("click", handleNotesContainerClick);
    els.shoppingList.addEventListener("change", handleNotesContainerChange);
  }
  if (els.shoppingDoneList) {
    els.shoppingDoneList.addEventListener("click", handleNotesContainerClick);
    els.shoppingDoneList.addEventListener("change", handleNotesContainerChange);
  }

  // ============================================================================
  // HÁBITOS DIARIOS & MEMORIA PERSISTENTE (FASE 1)
  // ============================================================================
  function computeHabitStreak(habitId) {
    const set = new Set(
      (cachedHabitLogs || [])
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

  async function toggleHabitForToday(habitId, markDone) {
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

  function renderHabitsList() {
    if (!els.habitsList) return;
    if (!cachedHabits || cachedHabits.length === 0) {
      els.habitsList.innerHTML = '<div class="empty-box">No tienes hábitos configurados. Pulsa <strong>+ Hábito</strong> para empezar.</div>';
      return;
    }
    const todayYmd = getLocalYmd();
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(Date.now() - (6 - i) * 24 * 3600 * 1000);
      return {
        ymd: getLocalYmd(dt),
        lbl: ["D", "L", "M", "X", "J", "V", "S"][dt.getDay()]
      };
    });

    els.habitsList.innerHTML = cachedHabits
      .map((h) => {
        const { streak, doneDates } = computeHabitStreak(h.id);
        const doneToday = doneDates.has(todayYmd);
        const dotsHtml = last7
          .map(
            (d) =>
              `<span class="habit-day-dot ${doneDates.has(d.ymd) ? "is-done" : ""}" title="${d.ymd}">${d.lbl}</span>`
          )
          .join("");
        return `
          <article class="item-card ${doneToday ? "is-highlight" : ""}">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(h.icon || "✅")} ${escapeHtml(h.name)}</h3>
                <div class="item-meta">Meta: ${h.target_per_week || 7} días/sem · Racha: <strong>🔥 ${streak} días</strong></div>
                <div class="habit-dots-row">${dotsHtml}</div>
              </div>
              <div class="btn-group" style="flex-direction:column; align-items:flex-end;">
                <button class="btn ${doneToday ? "btn-primary" : "btn-secondary"} btn-sm" type="button" data-action="toggle-habit-today" data-id="${escapeHtml(h.id)}" data-done="${doneToday ? "1" : "0"}">${doneToday ? "✓ Hecho hoy" : "Marcar hoy"}</button>
                <div class="btn-group">
                  <button class="btn btn-secondary btn-sm" type="button" data-action="edit-habit" data-id="${escapeHtml(h.id)}">Editar</button>
                  <button class="btn btn-danger btn-sm" type="button" data-action="delete-habit" data-id="${escapeHtml(h.id)}">✕</button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderMemoryList() {
    if (!els.memoryList) return;
    const q = memoryFilterText.trim().toLowerCase();
    const list = (cachedMemories || []).filter(
      (m) =>
        !q ||
        String(m.topic || "").toLowerCase().includes(q) ||
        String(m.content || "").toLowerCase().includes(q) ||
        String(m.category || "").toLowerCase().includes(q)
    );
    if (list.length === 0) {
      els.memoryList.innerHTML = q
        ? `<div class="empty-box">Sin recuerdos que coincidan con «${escapeHtml(memoryFilterText)}».</div>`
        : '<div class="empty-box">Tu bóveda de memoria está vacía. Pulsa <strong>+ Recuerdo</strong> o dile a Gemini «recuerda que...».</div>';
      return;
    }
    els.memoryList.innerHTML = list
      .map(
        (m) => `
        <article class="item-card ${m.pinned ? "is-highlight" : ""}">
          <div class="item-top">
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <h3 class="item-title" style="margin:0;">${escapeHtml(m.topic)}</h3>
                <span class="badge badge-accent">${escapeHtml(m.category || "personal")}</span>
              </div>
              <div class="item-meta" style="margin-top:4px; color:var(--text-primary);">${escapeHtml(m.content)}</div>
            </div>
            <div class="btn-group">
              <button class="memory-pin-btn" type="button" data-action="pin-memory" data-id="${escapeHtml(m.id)}" data-pinned="${m.pinned ? "1" : "0"}" title="Fijar">${m.pinned ? "📌" : "📍"}</button>
              <button class="btn btn-secondary btn-sm" type="button" data-action="edit-memory" data-id="${escapeHtml(m.id)}">Editar</button>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-memory" data-id="${escapeHtml(m.id)}">✕</button>
            </div>
          </div>
        </article>
      `
      )
      .join("");
  }

  async function loadHabitsAndMemory() {
    if (!supabaseClient) return;
    const lookbackYmd = getLocalYmd(new Date(Date.now() - 40 * 24 * 3600 * 1000));
    const [habRes, logRes, memRes] = await Promise.all([
      supabaseClient.from("habits").select("*").eq("active", true).order("sort_order", { ascending: true }),
      supabaseClient.from("habit_logs").select("*").gte("log_date", lookbackYmd).order("log_date", { ascending: false }),
      supabaseClient.from("twin_memory").select("*").order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(80)
    ]);

    if (!habRes.error) cachedHabits = habRes.data || [];
    if (!logRes.error) cachedHabitLogs = logRes.data || [];
    if (!memRes.error) cachedMemories = memRes.data || [];
    renderDailyHabitsStrip();
    renderHabitsList();
    renderMemoryList();
  }

  function openHabitModal(existing = null) {
    openModal(
      existing ? "Editar hábito" : "Nuevo hábito diario",
      `
      <form id="modal-habit-form" class="stack-form">
        <div class="field-row">
          <div class="field" style="flex:0 0 80px;">
            <label for="m-hab-icon">Icono</label>
            <input id="m-hab-icon" type="text" value="${escapeHtml(existing?.icon || "✅")}" />
          </div>
          <div class="field" style="flex:1;">
            <label for="m-hab-name">Nombre</label>
            <input id="m-hab-name" type="text" required value="${escapeHtml(existing?.name || "")}" placeholder="Ej. Leer 20 min" />
          </div>
        </div>
        <div class="field">
          <label for="m-hab-target">Objetivo días/semana (1-7)</label>
          <input id="m-hab-target" type="number" min="1" max="7" value="${existing?.target_per_week || 7}" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">${existing ? "Guardar cambios" : "Crear hábito"}</button>
      </form>
      `
    );
    document.getElementById("modal-habit-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fields = {
        icon: document.getElementById("m-hab-icon").value.trim() || "✅",
        name: document.getElementById("m-hab-name").value.trim(),
        target_per_week: Math.min(7, Math.max(1, Number(document.getElementById("m-hab-target").value) || 7)),
        active: true
      };
      const q = existing
        ? supabaseClient.from("habits").update(fields).eq("id", existing.id)
        : supabaseClient.from("habits").insert(fields);
      const { error } = await q;
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      closeModal();
      showToast(existing ? "Hábito actualizado." : "Hábito creado.");
      await loadHabitsAndMemory();
    });
  }

  if (els.addHabitFab) els.addHabitFab.addEventListener("click", () => openHabitModal(null));
  if (els.habitsList) {
    els.habitsList.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("button[data-action]");
      if (!btn || !supabaseClient) return;
      const action = btn.getAttribute("data-action");
      const id = btn.getAttribute("data-id");
      if (action === "toggle-habit-today") {
        await toggleHabitForToday(id, btn.getAttribute("data-done") !== "1");
      } else if (action === "edit-habit") {
        const h = cachedHabits.find((x) => x.id === id);
        if (h) openHabitModal(h);
      } else if (action === "delete-habit") {
        await supabaseClient.from("habits").update({ active: false }).eq("id", id);
        showToast("Hábito archivado.");
        await loadHabitsAndMemory();
      }
    });
  }

  function openMemoryModal(existing = null) {
    const cat = existing?.category || "personal";
    openModal(
      existing ? "Editar recuerdo" : "Guardar en Memoria del Gemelo",
      `
      <form id="modal-mem-form" class="stack-form">
        <div class="field-row">
          <div class="field" style="flex:1;">
            <label for="m-mem-topic">Tema / Clave</label>
            <input id="m-mem-topic" type="text" required value="${escapeHtml(existing?.topic || "")}" placeholder="Ej. Talla zapatillas, Póliza coche..." />
          </div>
          <div class="field" style="flex:0 0 130px;">
            <label for="m-mem-cat">Categoría</label>
            <select id="m-mem-cat">
              ${["personal", "salud", "familia", "vehiculo", "finanzas", "running", "preferencias"]
                .map((c) => `<option value="${c}" ${cat === c ? "selected" : ""}>${c[0].toUpperCase() + c.slice(1)}</option>`)
                .join("")}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="m-mem-content">Detalle que Gemini recordará siempre</label>
          <textarea id="m-mem-content" rows="3" required placeholder="Ej. 43 EU en Nike Pegasus / Asics Novablast">${escapeHtml(existing?.content || "")}</textarea>
        </div>
        <label class="remember-row">
          <input id="m-mem-pinned" type="checkbox" ${existing?.pinned ? "checked" : ""} />
          <span>Fijar como dato prioritario arriba del todo</span>
        </label>
        <button class="btn btn-primary btn-block" type="submit">${existing ? "Guardar cambios" : "Guardar en memoria"}</button>
      </form>
      `
    );
    document.getElementById("modal-mem-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fields = {
        topic: document.getElementById("m-mem-topic").value.trim(),
        category: document.getElementById("m-mem-cat").value,
        content: document.getElementById("m-mem-content").value.trim(),
        pinned: document.getElementById("m-mem-pinned").checked
      };
      const q = existing
        ? supabaseClient.from("twin_memory").update(fields).eq("id", existing.id)
        : supabaseClient.from("twin_memory").insert(fields);
      const { error } = await q;
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      closeModal();
      showToast("Guardado en la memoria del Gemelo.");
      await loadHabitsAndMemory();
    });
  }

  if (els.addMemoryFab) els.addMemoryFab.addEventListener("click", () => openMemoryModal(null));
  if (els.memorySearchInput) {
    els.memorySearchInput.addEventListener("input", () => {
      memoryFilterText = els.memorySearchInput.value || "";
      renderMemoryList();
    });
  }
  if (els.memoryList) {
    els.memoryList.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("button[data-action]");
      if (!btn || !supabaseClient) return;
      const action = btn.getAttribute("data-action");
      const id = btn.getAttribute("data-id");
      if (action === "pin-memory") {
        const pinned = btn.getAttribute("data-pinned") === "1";
        await supabaseClient.from("twin_memory").update({ pinned: !pinned }).eq("id", id);
        await loadHabitsAndMemory();
      } else if (action === "edit-memory") {
        const m = cachedMemories.find((x) => x.id === id);
        if (m) openMemoryModal(m);
      } else if (action === "delete-memory") {
        await supabaseClient.from("twin_memory").delete().eq("id", id);
        showToast("Eliminado de la memoria.");
        await loadHabitsAndMemory();
      }
    });
  }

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
      ${nextWorkout.race_readiness_note ? `<div class="item-meta"><strong>Estado Sub 45:</strong> ${escapeHtml(nextWorkout.race_readiness_note)}</div>` : ""}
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

    const [allPlanRes, planRes, actRes, healthRes] = await Promise.all([
      supabaseClient.from("training_plan").select("id, status"),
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
        .limit(15),
      supabaseClient
        .from("health_daily_metrics")
        .select("*")
        .order("metric_date", { ascending: false })
        .limit(1)
    ]);

    if (els.healthMetricsCard) {
      const hm = !healthRes.error && healthRes.data?.[0];
      cachedHealthMetrics = hm ? [hm] : [];
      if (hm) {
        const pills = [];
        if (hm.steps != null) pills.push(`<span class="metric-pill">👣 <strong>${Number(hm.steps).toLocaleString("es-ES")}</strong> pasos</span>`);
        if (hm.sleep_hours != null) pills.push(`<span class="metric-pill">😴 Sueño: <strong>${hm.sleep_hours} h</strong></span>`);
        if (hm.resting_hr != null) pills.push(`<span class="metric-pill">❤️ Reposo: <strong>${hm.resting_hr} ppm</strong></span>`);
        if (hm.hrv_ms != null) pills.push(`<span class="metric-pill">⚡ VFC: <strong>${hm.hrv_ms} ms</strong></span>`);
        if (hm.weight_kg != null) pills.push(`<span class="metric-pill">⚖️ <strong>${hm.weight_kg} kg</strong></span>`);
        els.healthMetricsCard.classList.toggle("hidden", pills.length === 0);
        els.healthMetricsCard.innerHTML = pills.length > 0
          ? `<div class="item-top"><strong class="item-title">Apple Health · ${escapeHtml(formatDateOnly(hm.metric_date))}</strong><span class="badge badge-accent">Auto iOS</span></div><div class="metrics-row">${pills.join("")}</div>`
          : "";
      } else {
        els.healthMetricsCard.classList.add("hidden");
        els.healthMetricsCard.innerHTML = "";
      }
    }

    const allPlanRows = allPlanRes.data || [];
    const totalCount = allPlanRows.length || 9;
    const completedCount = allPlanRows.filter((p) => p.status === "completed").length;
    const pct = Math.min(100, Math.round((completedCount / Math.max(1, totalCount)) * 100));
    els.raceProgressBar.style.width = `${pct}%`;
    els.raceProgressText.textContent = `${completedCount}/${totalCount} sesiones completadas (${pct}%)`;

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
          const actionBtns =
            row.status === "completed" || row.status === "skipped"
              ? `<button class="btn btn-secondary btn-sm" type="button" data-action="plan-status" data-id="${escapeHtml(row.id)}" data-status="planned">Deshacer</button>`
              : `
                <button class="btn btn-secondary btn-sm" type="button" data-action="plan-status" data-id="${escapeHtml(row.id)}" data-status="completed">✓ Completado</button>
                <button class="btn btn-secondary btn-sm" type="button" data-action="plan-status" data-id="${escapeHtml(row.id)}" data-status="skipped">Saltar</button>
              `;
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
              <div class="item-actions">${actionBtns}</div>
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
                <button class="btn btn-secondary btn-sm" type="button" data-action="edit-rpe" data-id="${escapeHtml(act.id)}" data-current="${escapeHtml(act.rpe_notes || "")}">Sensaciones</button>
                <button class="btn btn-danger btn-sm" type="button" data-action="delete-run" data-id="${escapeHtml(act.id)}">Borrar</button>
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
            <thead><tr><th>Zona</th><th>Ritmo</th><th>RPE / Uso</th></tr></thead>
            <tbody>
              <tr><td><strong>Z2 Fácil</strong></td><td>5:30–5:50/km</td><td>4–5/10 · Tirada larga, cal/enfr</td></tr>
              <tr><td><strong>Z3 Controlado</strong></td><td>4:55–5:10/km</td><td>6–7/10 · Ritmo MM y progresivos</td></tr>
              <tr><td><strong>Z4 Umbral</strong></td><td>4:38–4:45/km</td><td>7.5–8/10 · Bloques y Tempo</td></tr>
              <tr><td><strong>Ritmo 10K</strong></td><td>4:30–4:36/km</td><td>8.5–9/10 · Series y carrera</td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <strong style="font-size:13px;">Estrategia Km a Km (31 de diciembre)</strong>
          <table class="mini-table">
            <thead><tr><th>Km</th><th>Tramo</th><th>Plan A (45:15)</th><th>Plan B (44:55)</th></tr></thead>
            <tbody>
              <tr><td>Km 1</td><td>Salida / tráfico</td><td>4:38 (04:38)</td><td>4:35 (04:35)</td></tr>
              <tr><td>Km 2</td><td>Falso llano</td><td>4:35 (09:13)</td><td>4:32 (09:07)</td></tr>
              <tr><td>Km 3</td><td>Bajada suave</td><td>4:28 (13:41)</td><td>4:25 (13:32)</td></tr>
              <tr><td>Km 4</td><td>Bajada rápida</td><td>4:25 (18:06)</td><td>4:23 (17:55)</td></tr>
              <tr><td>Km 5</td><td>Llano / bajada</td><td>4:25 (22:31)</td><td>4:23 (22:18)</td></tr>
              <tr><td>Km 6</td><td>Bajada fluida</td><td>4:26 (26:57)</td><td>4:24 (26:42)</td></tr>
              <tr><td>Km 7</td><td>Llano rápido</td><td>4:28 (31:25)</td><td>4:26 (31:08)</td></tr>
              <tr><td>Km 8</td><td>Inicio subida</td><td>4:36 (36:01)</td><td>4:34 (35:42)</td></tr>
              <tr><td>Km 9</td><td>Cuesta Albufera</td><td>4:44 (40:45)</td><td>4:42 (40:24)</td></tr>
              <tr><td>Km 10</td><td>Meta a tope</td><td>4:30 (45:15)</td><td>4:31 (44:55)</td></tr>
              <tr><td><strong>META</strong></td><td><strong>10 km</strong></td><td><strong>45:15 (4:31)</strong></td><td><strong>44:55 (4:29)</strong></td></tr>
            </tbody>
          </table>
        </div>
        <div class="item-meta">
          <strong>Fuerza (Mié/Jue 25–30 min):</strong> Sentadilla/zancada 3×10, Peso muerto rumano 3×10, Gemelo 3×15, Plancha lateral 3×30s.<br>
          <strong>Plan B:</strong> Si solo sales 1 día, prioriza Martes. Si juegas pádel en semana de carga, recorta 2–3 km el domingo. Con lluvia/viento corre por RPE.<br>
          <strong>Semáforo:</strong> Verde (&le;3/10) -15–20% Z2 · Ámbar (4–5/10) bici/elíptica · Rojo parar.
        </div>
      </div>
      `
    );
  });

  document.getElementById("apple-fitness-btn").addEventListener("click", () => openIosShortcutsModal("running"));

  document.getElementById("adapt-plan-btn").addEventListener("click", () => {
    const quickTags = [
      { label: "🎾 Jugué pádel", text: "Jugué pádel esta semana; valora recortar 2–3 km si toca tirada larga." },
      { label: "🦵 Piernas cargadas", text: "Noto piernas cargadas del último esfuerzo." },
      { label: "🟡 Molestia 2-3/10", text: "Tengo una molestia leve (2-3/10) que cede al calentar." },
      { label: "🌧️ Lluvia/viento", text: "Hace viento/lluvia fuerte, mejor guiar por RPE." },
      { label: "1️⃣ Solo 1 día", text: "Esta semana solo puedo salir 1 día." },
      { label: "💪 Genial", text: "Me encuentro fresco y con buenas sensaciones para apretar según plan." }
    ];

    openModal(
      "Pautas y adaptación del siguiente entreno",
      `
      <form id="modal-adapt-form" class="stack-form">
        <div class="chip-select-row" id="adapt-quick-chips">
          ${quickTags
            .map((t) => `<button type="button" class="quick-chip" data-ctx="${escapeHtml(t.text)}">${escapeHtml(t.label)}</button>`)
            .join("")}
        </div>
        <div class="field">
          <label for="m-adapt-context">¿Alguna novedad o sensación hoy? (opcional)</label>
          <textarea id="m-adapt-context" rows="3" placeholder="Toca una etiqueta arriba o escribe cómo te encuentras..."></textarea>
        </div>
        <button class="btn btn-primary btn-block" type="submit">Generar pautas y adaptar plan</button>
      </form>
      `
    );

    document.getElementById("adapt-quick-chips").addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-ctx]");
      if (!btn) return;
      const box = document.getElementById("m-adapt-context");
      const snippet = btn.getAttribute("data-ctx") || "";
      box.value = box.value.trim() ? `${box.value.trim()} ${snippet}` : snippet;
    });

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
    const nowLocal = toDatetimeLocalInput(new Date().toISOString());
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
    const delBtn = ev.target.closest("button[data-action='delete-run']");
    if (delBtn && supabaseClient) {
      await supabaseClient.from("running_activities").delete().eq("id", delBtn.getAttribute("data-id"));
      showToast("Carrera eliminada.");
      await loadRunning();
      return;
    }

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
  // CHOLLÓMETRO INTELIGENTE (EXPLORADOR + ANÁLISIS DE MERCADO + MIS ALERTAS)
  // ============================================================================
  function switchDealsSubtab(subtab) {
    currentDealsSubtab = subtab;
    document.querySelectorAll("#deals-subtab-switch .seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-dealsub") === subtab);
    });
    els.subpanelDealsExplore.classList.toggle("hidden", subtab !== "explore");
    els.subpanelDealsAlerts.classList.toggle("hidden", subtab !== "alerts");
  }

  document.querySelectorAll("#deals-subtab-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchDealsSubtab(btn.getAttribute("data-dealsub")));
  });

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

  function renderDealFindings(deals, tips = [], marketSummary = "", suggestedMaxPrice = null, queryLabel = null) {
    if (marketSummary) {
      els.dealMarketSummary.textContent = marketSummary;
      els.dealMarketCard.classList.remove("hidden");
      if (queryLabel) {
        lastSearchContext = { query: queryLabel, suggestedMaxPrice };
        els.dealMarketWatchBtn.textContent = suggestedMaxPrice
          ? `🔔 Vigilar «${queryLabel}» (≤ ${suggestedMaxPrice} €)`
          : `🔔 Vigilar «${queryLabel}»`;
        els.dealMarketWatchBtn.classList.remove("hidden");
      } else {
        lastSearchContext = null;
        els.dealMarketWatchBtn.classList.add("hidden");
      }
    } else {
      els.dealMarketCard.classList.add("hidden");
      els.dealMarketWatchBtn.classList.add("hidden");
    }

    if (Array.isArray(tips) && tips.length > 0) {
      els.dealTipsBox.innerHTML = tips.map((t) => `• ${escapeHtml(t)}`).join("<br>");
      els.dealTipsBox.classList.remove("hidden");
    } else {
      els.dealTipsBox.classList.add("hidden");
    }

    if (!deals || deals.length === 0) {
      els.dealFindingsList.innerHTML = queryLabel
        ? '<div class="empty-box">No hay ofertas activas exactas en el feed de hoy, pero arriba tienes el análisis de precio objetivo para crear tu alerta en 1 toque.</div>'
        : '<div class="empty-box">Cargando chollos o toca una categoría arriba para explorar ofertas reales.</div>';
      return;
    }

    const ratingLabels = {
      chollazo: "🔥 Chollazo",
      buen_precio: "👍 Buen precio",
      correcto: "⚖️ Correcto"
    };

    els.dealFindingsList.innerHTML = deals
      .map((deal) => {
        const temp = Number(deal.temperature || 0);
        const tempClass = temp >= 150 ? "temp-pill" : "temp-pill is-warm";
        const priceLabel = deal.price_text || (deal.price ? `${deal.price} €` : "Ver precio");
        const ratingKey = deal.deal_rating || (deal.is_hot ? "chollazo" : "buen_precio");
        const ratingText = ratingLabels[ratingKey] || "👍 Buen precio";
        const typicalHtml = deal.typical_price_est
          ? `<span class="price-strike">${escapeHtml(deal.typical_price_est)}</span>`
          : "";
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
                  <strong>${escapeHtml(priceLabel)}</strong>${typicalHtml}
                  ${deal.store ? ` · ${escapeHtml(deal.store)}` : ""}
                </div>
                <div class="metrics-row" style="margin-top:5px;">
                  <span class="rating-pill rating-${escapeHtml(ratingKey)}">${escapeHtml(ratingText)}</span>
                  ${deal.category ? `<span class="badge badge-accent">${escapeHtml(deal.category)}</span>` : ""}
                </div>
              </div>
            </div>
            ${deal.ai_verdict ? `<div class="ai-reason-box">${escapeHtml(deal.ai_verdict)}</div>` : ""}
            <div class="item-actions">
              <a class="btn btn-primary btn-sm" href="${escapeHtml(sanitizeUrl(deal.url))}" target="_blank" rel="noopener noreferrer">Ir al chollo ↗</a>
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

    if (!findingsRes.error && (findingsRes.data || []).length > 0 && lastDealsScanAt === 0) {
      renderDealFindings(findingsRes.data || [], [], "Últimos chollos encontrados para tus alertas.", null, null);
    }

    const data = radarRes.data || [];
    cachedRadars = data;
    const activeCount = data.filter((r) => r.active).length;
    if (els.alertsCountBadge) els.alertsCountBadge.textContent = String(activeCount);

    if (radarRes.error) {
      els.pricesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(radarRes.error.message)}</div>`;
      return;
    }
    if (data.length === 0) {
      els.pricesList.innerHTML = '<div class="empty-box">Sin alertas guardadas. Busca cualquier producto arriba y pulsa <strong>🔔 Vigilar</strong> o usa <strong>+ Alerta</strong>.</div>';
      return;
    }

    els.pricesList.innerHTML = data
      .map((row) => {
        const meta = parseRadarMeta(row);
        const badge = !row.active
          ? '<span class="badge badge-warning">Pausada</span>'
          : '<span class="badge badge-accent">Activa</span>';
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
              <button class="btn btn-secondary btn-sm" type="button" data-action="edit-price" data-id="${escapeHtml(row.id)}">Editar</button>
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

  async function runChollometroScan({ query = null, category = null, browseHot = false, silent = false } = {}) {
    switchDealsSubtab("explore");
    els.scanDealsBtn.disabled = true;
    els.instantDealBtn.disabled = true;
    els.scanDealsBtn.textContent = "Analizando...";
    els.dealFindingsList.innerHTML = '<div class="empty-box">Analizando Chollómetro con Gemini...</div>';

    try {
      const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
        mode: "scan_deals",
        ...(query ? { query } : {}),
        ...(category ? { category } : {}),
        ...(browseHot ? { browse_hot: true } : {})
      });
      lastDealsScanAt = Date.now();
      renderDealFindings(
        res.deals || [],
        res.tips || [],
        res.market_summary || "",
        res.suggested_max_price || null,
        query || null
      );
      if (!silent) {
        showToast(`Analizados ${res.scanned_total || 0} chollos (${(res.deals || []).length} destacados).`);
      }
      if (!query && !browseHot) await loadPrices();
    } catch (err) {
      els.dealFindingsList.innerHTML = `<div class="empty-box">${escapeHtml(err.message)}</div>`;
      if (!silent) showToast(err.message);
    } finally {
      els.scanDealsBtn.disabled = false;
      els.instantDealBtn.disabled = false;
      els.scanDealsBtn.textContent = "🔥 Escanear alertas";
    }
  }

  els.instantDealForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = els.instantDealInput.value.trim();
    if (!q) return;
    document.querySelectorAll("#deal-browse-pills .filter-pill").forEach((el) => el.classList.remove("is-active"));
    await runChollometroScan({ query: q });
  });

  els.dealMarketWatchBtn.addEventListener("click", () => {
    if (!lastSearchContext?.query) return;
    openPriceWatchModal(null, {
      product_name: lastSearchContext.query,
      target_price: lastSearchContext.suggestedMaxPrice
    });
  });

  els.dealBrowsePills.addEventListener("click", async (ev) => {
    const pill = ev.target.closest(".filter-pill");
    if (!pill) return;
    document.querySelectorAll("#deal-browse-pills .filter-pill").forEach((el) => {
      el.classList.toggle("is-active", el === pill);
    });
    const q = pill.getAttribute("data-browse-query");
    const cat = pill.getAttribute("data-browse-cat");
    if (q) {
      els.instantDealInput.value = q;
      await runChollometroScan({ query: q });
    } else if (cat) {
      await runChollometroScan({ category: cat, browseHot: true });
    }
  });

  els.scanDealsBtn.addEventListener("click", () => runChollometroScan());

  function openPriceWatchModal(existingWatch = null, prefill = null) {
    const meta = existingWatch ? parseRadarMeta(existingWatch) : null;
    const initName = existingWatch?.product_name || prefill?.product_name || "";
    const initCat = meta?.category || "todas";
    const initTemp = meta?.minTemp ?? 100;
    const initPrice = meta?.maxPrice ?? prefill?.target_price ?? "";

    openModal(
      existingWatch ? "Editar alerta de chollo" : "Vigilar producto o categoría",
      `
      <form id="modal-price-form" class="stack-form">
        <div class="field">
          <label for="m-price-name">Producto o categoría a rastrear</label>
          <input id="m-price-name" type="text" required value="${escapeHtml(initName)}" placeholder="Ej. Garmin Forerunner 265, TV OLED, Zapatillas running" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="m-price-cat">Categoría Chollómetro</label>
            <select id="m-price-cat">
              ${[
                ["todas", "Todas"],
                ["electronica", "Electrónica / Tech"],
                ["telefonia", "Telefonía"],
                ["moda", "Deportes / Moda / Zapatillas"],
                ["videojuegos", "Videojuegos / Gaming"],
                ["hogar", "Hogar y Bricolaje"],
                ["viajes", "Viajes y Ocio"]
              ]
                .map(([val, lbl]) => `<option value="${val}" ${initCat === val ? "selected" : ""}>${lbl}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field">
            <label for="m-price-temp">Temperatura mín. (°)</label>
            <input id="m-price-temp" type="number" min="0" step="25" value="${escapeHtml(String(initTemp))}" />
          </div>
        </div>
        <div class="field">
          <label for="m-price-target">Precio máximo opcional (€)</label>
          <input id="m-price-target" type="number" step="1" min="1" value="${escapeHtml(String(initPrice))}" placeholder="Opcional (ej. 250)" />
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
          showToast("Alerta actualizada.");
        } else {
          await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
            mode: "save_price_watch",
            product_name: productName,
            category: cat,
            min_temp: minTemp,
            target_price: targetPrice
          });
          showToast("Añadido al radar Chollómetro.");
        }
        closeModal();
        await loadPrices();
      } catch (err) {
        showToast(`Error: ${err.message}`);
      }
    });
  }

  document.getElementById("add-price-fab").addEventListener("click", () => openPriceWatchModal(null, null));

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
    } else if (action === "edit-price") {
      const watch = cachedRadars.find((r) => r.id === id);
      if (watch) openPriceWatchModal(watch, null);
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
  // ALERTAS CRYPTO + PRECIOS EN VIVO
  // ============================================================================
  async function loadCrypto({ withLivePrices = false } = {}) {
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

    if (withLivePrices) {
      try {
        const syms = data.map((r) => r.symbol);
        const res = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
          mode: "crypto_prices",
          symbols: syms
        });
        cryptoQuotesCache = res.quotes || {};
      } catch {
        // Ignorar si v1 aún no tiene crypto_prices
      }
    }

    const labels = { above: "Sube de", below: "Baja de", signal: "Variación 24h ≥" };
    els.cryptoList.innerHTML = data
      .map((row) => {
        const unit = row.condition === "signal" ? "%" : " USD";
        const condText = `${labels[row.condition] || row.condition} ${row.threshold ?? "—"}${row.threshold !== null ? unit : ""}`;
        const q = cryptoQuotesCache[String(row.symbol || "").toUpperCase()];
        let liveHtml = "";
        if (q && q.price) {
          const pctCls = q.change_24h >= 0 ? "delta-up" : "delta-down";
          const pctSign = q.change_24h >= 0 ? "+" : "";
          let distHtml = "";
          if (row.condition !== "signal" && row.threshold) {
            const diffPct = ((Number(row.threshold) - q.price) / q.price) * 100;
            distHtml = ` · Dist. umbral: <strong>${diffPct >= 0 ? "+" : ""}${diffPct.toFixed(1)}%</strong>`;
          }
          liveHtml = `
            <div class="metrics-row">
              <span class="metric-pill">Actual (${escapeHtml(q.source)}): <strong>$${Number(q.price).toLocaleString("en-US", { maximumFractionDigits: 4 })}</strong></span>
              <span class="metric-pill">24h: <span class="${pctCls}">${pctSign}${Number(q.change_24h).toFixed(2)}%</span>${distHtml}</span>
            </div>
          `;
        }
        return `
          <article class="item-card">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(row.symbol)} · ${escapeHtml(condText)}</h3>
                <div class="item-meta">Último aviso: ${escapeHtml(formatDateTime(row.last_triggered_at))}</div>
              </div>
              <span class="badge ${row.active ? "badge-accent" : "badge-warning"}">${row.active ? "Activa" : "Pausada"}</span>
            </div>
            ${liveHtml}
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

  els.refreshCryptoBtn.addEventListener("click", async () => {
    els.refreshCryptoBtn.disabled = true;
    els.refreshCryptoBtn.textContent = "Actualizando...";
    await loadCrypto({ withLivePrices: true });
    els.refreshCryptoBtn.disabled = false;
    els.refreshCryptoBtn.textContent = "↻ Precios live";
  });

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
      await loadCrypto({ withLivePrices: true });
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
    await Promise.all([
      loadAgendaAndNotes(),
      loadHabitsAndMemory(),
      loadPrices(),
      loadCrypto({ withLivePrices: activeTab === "crypto" })
    ]);
  }

  initAuth();
})();

