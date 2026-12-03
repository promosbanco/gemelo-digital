// ============================================================================
// CONFIGURACIÓN EDITABLE DE LA PWA
// Sustituye estos valores por los de tu proyecto Supabase y tu clave pública VAPID.
// ============================================================================
const CONFIG = {
  SUPABASE_URL: "https://gzjyfandcewujfepuvfe.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6anlmYW5kY2V3dWpmZXB1dmZlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTM4MDYsImV4cCI6MjExMTg4OTgwNn0.JB_KdkEAK3xWYFc---0YXs-2zrzveT_EpGnKxtkF-Zg",
  VAPID_PUBLIC_KEY: "BPsNwpWUsJR1wEpCQ5KicQBPl1nRK9EfCfLl4c60PviwFr9SPrpW5dKe9xj4zxUzTtP6SiZSAb5VpShBgL4GSS8",
  EDGE_FUNCTION_NAME: "ingest-voice"
};

(function () {
  const isConfigured =
    CONFIG.SUPABASE_URL.startsWith("https://") &&
    !CONFIG.SUPABASE_URL.includes("tu-proyecto") &&
    CONFIG.SUPABASE_ANON_KEY &&
    !CONFIG.SUPABASE_ANON_KEY.includes("tu_supabase_anon_key");

  const els = {
    loginView: document.getElementById("login-view"),
    appShell: document.getElementById("app-shell"),
    configWarning: document.getElementById("config-warning"),
    loginForm: document.getElementById("login-form"),
    loginEmail: document.getElementById("login-email"),
    loginPassword: document.getElementById("login-password"),
    loginError: document.getElementById("login-error"),
    userEmailLabel: document.getElementById("user-email-label"),
    pushBtn: document.getElementById("push-btn"),
    logoutBtn: document.getElementById("logout-btn"),
    micBtn: document.getElementById("mic-btn"),
    voiceStatus: document.getElementById("voice-status"),
    voiceForm: document.getElementById("voice-form"),
    voiceText: document.getElementById("voice-text"),
    sendVoiceBtn: document.getElementById("send-voice-btn"),
    clearVoiceBtn: document.getElementById("clear-voice-btn"),
    aiResultCard: document.getElementById("ai-result-card"),
    aiSummaryText: document.getElementById("ai-summary-text"),
    aiActionsList: document.getElementById("ai-actions-list"),
    priceForm: document.getElementById("price-form"),
    pricesList: document.getElementById("prices-list"),
    cryptoForm: document.getElementById("crypto-form"),
    cryptoList: document.getElementById("crypto-list"),
    trainingPlanList: document.getElementById("training-plan-list"),
    runningActivitiesList: document.getElementById("running-activities-list"),
    agendaForm: document.getElementById("agenda-form"),
    agendaList: document.getElementById("agenda-list"),
    noteForm: document.getElementById("note-form"),
    notesList: document.getElementById("notes-list"),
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
  let recognition = null;
  let isListening = false;
  let toastTimer = null;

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
    if (hrs > 0) {
      return `${hrs}h ${String(mins).padStart(2, "0")}m`;
    }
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

  // Registro del Service Worker
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("No se pudo registrar el Service Worker:", err);
      });
    });
  }

  // Navegación inferior por pestañas
  function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== `tab-${tabName}`);
    });
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-tab") === tabName);
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchTab(btn.getAttribute("data-tab"));
    });
  });

  const VALID_TABS = new Set(["voice", "prices", "crypto", "running", "agenda"]);
  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  if (requestedTab && VALID_TABS.has(requestedTab)) {
    switchTab(requestedTab);
  }

  // Autenticación Supabase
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
    if (!supabaseClient) {
      els.loginError.textContent = "Configura primero SUPABASE_URL y SUPABASE_ANON_KEY en app.js.";
      return;
    }
    els.loginError.textContent = "";
    const email = els.loginEmail.value.trim();
    const password = els.loginPassword.value;
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      els.loginError.textContent = error.message;
    }
  });

  els.logoutBtn.addEventListener("click", async () => {
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
  });

  // Web Push (iOS 16.4+ requiere estar instalada en pantalla de inicio)
  async function updatePushButtonState() {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      els.pushBtn.textContent = "Push no disp.";
      els.pushBtn.disabled = true;
      return;
    }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      els.pushBtn.textContent = sub ? "🔔 Push Activo" : "🔔 Activar Push";
    } catch {
      els.pushBtn.textContent = "🔔 Activar Push";
    }
  }

  els.pushBtn.addEventListener("click", async () => {
    if (!supabaseClient) return;
    if (!("Notification" in window) || !("PushManager" in window)) {
      showToast("En iPhone abre la app desde Pantalla de Inicio (Safari -> Compartir -> Añadir).");
      return;
    }
    if (!CONFIG.VAPID_PUBLIC_KEY || CONFIG.VAPID_PUBLIC_KEY.includes("tu_vapid_public_key")) {
      showToast("Falta configurar VAPID_PUBLIC_KEY en app.js.");
      return;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        await supabaseClient.from("push_subscriptions").delete().eq("endpoint", endpoint);
        els.pushBtn.textContent = "🔔 Activar Push";
        showToast("Notificaciones Push desactivadas en este dispositivo.");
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

      els.pushBtn.textContent = "🔔 Push Activo";
      showToast("Notificaciones Push activadas correctamente.");
    } catch (err) {
      showToast(`Error activando Push: ${err.message || err}`);
    }
  });

  // Voz (Web Speech API) + Edge Function ingest-voice
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function stopListening() {
    isListening = false;
    els.micBtn.classList.remove("is-listening");
    els.voiceStatus.textContent = "Pulsa el micrófono para dictar o escribe abajo";
  }

  els.micBtn.addEventListener("click", () => {
    if (!SpeechRecognition) {
      els.voiceStatus.textContent = "Dictado directo no soportado aquí; usa el teclado de iOS en el cuadro inferior.";
      els.voiceText.focus();
      return;
    }
    if (isListening && recognition) {
      recognition.stop();
      stopListening();
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = "es-ES";
    recognition.interimResults = true;
    recognition.continuous = false;

    const baseText = els.voiceText.value.trim();
    isListening = true;
    els.micBtn.classList.add("is-listening");
    els.voiceStatus.textContent = "Escuchando en español... pulsa para detener";

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      els.voiceText.value = baseText ? `${baseText} ${transcript.trim()}` : transcript.trim();
    };

    recognition.onerror = (event) => {
      stopListening();
      showToast(`Error de micrófono: ${event.error}`);
    };

    recognition.onend = () => {
      stopListening();
    };

    recognition.start();
  });

  document.querySelectorAll(".example-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      els.voiceText.value = chip.getAttribute("data-example") || "";
      els.voiceText.focus();
    });
  });

  els.clearVoiceBtn.addEventListener("click", () => {
    els.voiceText.value = "";
    els.aiResultCard.classList.add("hidden");
  });

  function describeExecutedAction(item) {
    const rec = item.record || {};
    if (item.type === "agenda_event") {
      return {
        section: "Agenda",
        detail: `${rec.title || "Evento"} — ${formatDateTime(rec.event_date)}`
      };
    }
    if (item.type === "price_radar") {
      return {
        section: "Radar de Precios",
        detail: `${rec.product_name || "Producto"} (objetivo: ${rec.target_price} €)`
      };
    }
    if (item.type === "crypto_alert") {
      return {
        section: "Alertas Crypto",
        detail: `${rec.symbol || ""} (${rec.condition || ""} ${rec.threshold ?? ""})`
      };
    }
    if (item.type === "inbox_note") {
      return {
        section: "Notas",
        detail: `[${rec.category || "general"}] ${rec.content || ""}`
      };
    }
    if (item.type === "running_rpe") {
      return {
        section: item.fallback ? "Notas (Running)" : "Running Strava",
        detail: rec.rpe_notes || rec.content || "Sensaciones guardadas"
      };
    }
    return { section: item.table || "Sistema", detail: JSON.stringify(rec) };
  }

  els.voiceForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient || !currentSession) return;
    const text = els.voiceText.value.trim();
    if (!text) return;

    els.sendVoiceBtn.disabled = true;
    els.sendVoiceBtn.textContent = "Procesando...";

    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
      const response = await fetch(
        `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${CONFIG.EDGE_FUNCTION_NAME}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: CONFIG.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${currentSession.access_token}`
          },
          body: JSON.stringify({ text, timezone })
        }
      );

      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      els.aiSummaryText.textContent = data.summary || "Acciones procesadas correctamente.";
      const executed = Array.isArray(data.executed) ? data.executed : [];
      const errors = Array.isArray(data.errors) ? data.errors : [];

      let html = executed
        .map((item) => {
          const info = describeExecutedAction(item);
          return `<div class="ai-result-item"><strong>${escapeHtml(info.section)}</strong>${escapeHtml(info.detail)}</div>`;
        })
        .join("");

      if (errors.length > 0) {
        html += errors
          .map(
            (e) =>
              `<div class="ai-result-item" style="border-left-color: var(--danger);"><strong>Error parcial</strong>${escapeHtml(e.error)}</div>`
          )
          .join("");
      }

      els.aiActionsList.innerHTML = html || '<div class="item-meta">Sin acciones nuevas registradas.</div>';
      els.aiResultCard.classList.remove("hidden");
      els.voiceText.value = "";
      showToast(`Guardadas ${executed.length} acciones.`);
      await refreshAllData();
    } catch (err) {
      showToast(`Error IA: ${err.message || err}`);
    } finally {
      els.sendVoiceBtn.disabled = false;
      els.sendVoiceBtn.textContent = "Procesar con IA";
    }
  });

  // ============================================================================
  // PILAR 1: RADAR DE PRECIOS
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
      els.pricesList.innerHTML = '<div class="empty-box">No hay productos en vigilancia.</div>';
      return;
    }

    els.pricesList.innerHTML = data
      .map((row) => {
        const hit = row.last_price !== null && Number(row.last_price) <= Number(row.target_price);
        const statusBadge = !row.active
          ? '<span class="badge badge-warning">Pausado</span>'
          : hit
          ? '<span class="badge badge-success">¡En objetivo!</span>'
          : '<span class="badge badge-accent">Vigilando</span>';

        return `
          <article class="item-card">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(row.product_name)}</h3>
                <div class="item-meta">${escapeHtml(row.store || "Tienda web")} · Últ. rev: ${escapeHtml(formatDateTime(row.last_checked_at))}</div>
              </div>
              ${statusBadge}
            </div>
            <div class="metrics-row">
              <span class="metric-pill">Objetivo: <strong>${escapeHtml(row.target_price)} €</strong></span>
              <span class="metric-pill">Último: <strong>${row.last_price !== null ? `${escapeHtml(row.last_price)} €` : "Pendiente"}</strong></span>
            </div>
            <div class="item-actions">
              <a class="btn btn-secondary btn-sm" href="${escapeHtml(sanitizeUrl(row.url))}" target="_blank" rel="noopener noreferrer">Abrir enlace</a>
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

  els.priceForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    const payload = {
      product_name: document.getElementById("price-name").value.trim(),
      url: document.getElementById("price-url").value.trim(),
      target_price: Number(document.getElementById("price-target").value),
      store: document.getElementById("price-store").value.trim() || null,
      active: true
    };
    const { error } = await supabaseClient.from("price_radar").insert(payload);
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    els.priceForm.reset();
    showToast("Producto añadido al radar.");
    await loadPrices();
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

  document.getElementById("refresh-prices-btn").addEventListener("click", loadPrices);

  // ============================================================================
  // PILAR 2: ALERTAS CRYPTO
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
      els.cryptoList.innerHTML = '<div class="empty-box">No hay alertas crypto configuradas.</div>';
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

  els.cryptoForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    const symbol = document.getElementById("crypto-symbol").value.trim().toUpperCase();
    const condition = document.getElementById("crypto-condition").value;
    const rawThreshold = document.getElementById("crypto-threshold").value;
    const threshold = rawThreshold === "" ? null : Number(rawThreshold);

    const { error } = await supabaseClient.from("crypto_alerts").insert({
      symbol,
      condition,
      threshold,
      active: true
    });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    els.cryptoForm.reset();
    showToast("Alerta crypto creada.");
    await loadCrypto();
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

  document.getElementById("refresh-crypto-btn").addEventListener("click", loadCrypto);

  // ============================================================================
  // PILAR 5: RUNNING ADAPTATIVO (STRAVA + TRAINING PLAN)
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
        .limit(14),
      supabaseClient
        .from("running_activities")
        .select("*")
        .order("activity_date", { ascending: false })
        .limit(10)
    ]);

    if (planRes.error) {
      els.trainingPlanList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(planRes.error.message)}</div>`;
    } else if (!planRes.data || planRes.data.length === 0) {
      els.trainingPlanList.innerHTML = '<div class="empty-box">No hay sesiones futuras planificadas en training_plan.</div>';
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

      els.trainingPlanList.innerHTML = planRes.data
        .map((row) => {
          const reasonHtml = row.ai_adaptation_reason
            ? `<div class="ai-reason-box"><strong>Ajuste IA:</strong> ${escapeHtml(row.ai_adaptation_reason)}</div>`
            : "";
          return `
            <article class="item-card">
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

    if (actRes.error) {
      els.runningActivitiesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(actRes.error.message)}</div>`;
    } else if (!actRes.data || actRes.data.length === 0) {
      els.runningActivitiesList.innerHTML = '<div class="empty-box">Aún no hay carreras sincronizadas desde Strava.</div>';
    } else {
      els.runningActivitiesList.innerHTML = actRes.data
        .map((act) => {
          const notesHtml = act.rpe_notes
            ? `<div class="item-meta"><strong>Sensaciones:</strong> ${escapeHtml(act.rpe_notes)}</div>`
            : '<div class="item-meta">Sin notas de sensaciones registradas.</div>';
          return `
            <article class="item-card">
              <div class="item-top">
                <div>
                  <h3 class="item-title">${escapeHtml(act.name)}</h3>
                  <div class="item-meta">${escapeHtml(formatDateTime(act.activity_date))}</div>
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
                  Editar sensaciones
                </button>
              </div>
            </article>
          `;
        })
        .join("");
    }
  }

  els.trainingPlanList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='plan-status']");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const status = btn.getAttribute("data-status");
    const { error } = await supabaseClient.from("training_plan").update({ status }).eq("id", id);
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    await loadRunning();
  });

  els.runningActivitiesList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='edit-rpe']");
    if (!btn || !supabaseClient) return;
    const id = btn.getAttribute("data-id");
    const current = btn.getAttribute("data-current") || "";
    const updated = window.prompt("Sensaciones / fatiga de este entreno:", current);
    if (updated === null) return;
    const { error } = await supabaseClient
      .from("running_activities")
      .update({ rpe_notes: updated.trim() || null })
      .eq("id", id);
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    showToast("Sensaciones actualizadas.");
    await loadRunning();
  });

  document.getElementById("refresh-running-btn").addEventListener("click", loadRunning);

  // ============================================================================
  // PILARES 3 y 4: AGENDA Y BANDEJA DE NOTAS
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

    if (agendaRes.error) {
      els.agendaList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(agendaRes.error.message)}</div>`;
    } else if (!agendaRes.data || agendaRes.data.length === 0) {
      els.agendaList.innerHTML = '<div class="empty-box">Tu agenda está despejada.</div>';
    } else {
      els.agendaList.innerHTML = agendaRes.data
        .map(
          (evItem) => `
          <article class="item-card">
            <div class="item-top">
              <div>
                <h3 class="item-title">${escapeHtml(evItem.title)}</h3>
                <div class="item-meta">${escapeHtml(formatDateTime(evItem.event_date))}</div>
                ${evItem.notes ? `<div class="item-meta" style="margin-top:4px;">${escapeHtml(evItem.notes)}</div>` : ""}
              </div>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-event" data-id="${escapeHtml(evItem.id)}">Borrar</button>
            </div>
          </article>
        `
        )
        .join("");
    }

    if (notesRes.error) {
      els.notesList.innerHTML = `<div class="empty-box">Error: ${escapeHtml(notesRes.error.message)}</div>`;
    } else if (!notesRes.data || notesRes.data.length === 0) {
      els.notesList.innerHTML = '<div class="empty-box">No hay notas en la bandeja.</div>';
    } else {
      els.notesList.innerHTML = notesRes.data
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
                    ${note.remind_at ? ` · Recordar: ${escapeHtml(formatDateTime(note.remind_at))}` : ""}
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

  els.agendaForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    const title = document.getElementById("agenda-title").value.trim();
    const rawDate = document.getElementById("agenda-date").value;
    const notes = document.getElementById("agenda-notes").value.trim() || null;

    const { error } = await supabaseClient.from("agenda_events").insert({
      title,
      event_date: new Date(rawDate).toISOString(),
      notes
    });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    els.agendaForm.reset();
    showToast("Evento añadido a la agenda.");
    await loadAgendaAndNotes();
  });

  els.agendaList.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action='delete-event']");
    if (!btn || !supabaseClient) return;
    await supabaseClient.from("agenda_events").delete().eq("id", btn.getAttribute("data-id"));
    await loadAgendaAndNotes();
  });

  els.noteForm.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!supabaseClient) return;
    const content = document.getElementById("note-content").value.trim();
    const category = document.getElementById("note-category").value;
    const rawRemind = document.getElementById("note-remind").value;

    const { error } = await supabaseClient.from("inbox_notes").insert({
      content,
      category,
      remind_at: rawRemind ? new Date(rawRemind).toISOString() : null,
      done: false
    });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    els.noteForm.reset();
    showToast("Nota guardada.");
    await loadAgendaAndNotes();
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

  document.getElementById("refresh-agenda-btn").addEventListener("click", loadAgendaAndNotes);

  async function refreshAllData() {
    await Promise.all([loadPrices(), loadCrypto(), loadRunning(), loadAgendaAndNotes()]);
  }

  initAuth();
})();
