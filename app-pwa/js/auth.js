// ============================================================================
// AUTENTICACIÓN PERSISTENTE TRIPLE CAPA (iOS PWA) + EDGE CALLS + WEB PUSH
// ============================================================================

import { CONFIG, isConfigured, STORAGE_KEYS, state } from "./config.js";
import { urlBase64ToUint8Array } from "./utils.js";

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

export function persistCompactRefreshBackup(session) {
  if (!session || !session.refresh_token) return;
  const compact = JSON.stringify({
    access_token: session.access_token || "",
    refresh_token: session.refresh_token
  });
  try {
    window.localStorage.setItem(STORAGE_KEYS.COMPACT_RT, compact);
  } catch {
    // Ignore
  }
  setBackupCookie(STORAGE_KEYS.COMPACT_RT, compact);
  idbSet(STORAGE_KEYS.COMPACT_RT, compact);
}

export function clearCompactRefreshBackup() {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.COMPACT_RT);
  } catch {
    // Ignore
  }
  setBackupCookie(STORAGE_KEYS.COMPACT_RT, "");
  idbSet(STORAGE_KEYS.COMPACT_RT, null);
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
    existing = window.localStorage.getItem(STORAGE_KEYS.AUTH);
  } catch {
    existing = null;
  }
  if (!existing) {
    const fromIdb = await idbGet(STORAGE_KEYS.AUTH);
    const fromCookie = getBackupCookie(STORAGE_KEYS.AUTH);
    const restored = fromIdb || fromCookie;
    if (restored) {
      try {
        window.localStorage.setItem(STORAGE_KEYS.AUTH, restored);
      } catch {
        // Ignore
      }
    }
  } else {
    idbSet(STORAGE_KEYS.AUTH, existing);
    setBackupCookie(STORAGE_KEYS.AUTH, existing);
  }
}

export const supabaseClient =
  window.supabase && isConfigured
    ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: STORAGE_KEYS.AUTH,
          storage: persistentAuthStorage
        }
      })
    : null;

export async function ensureFreshSession() {
  if (!supabaseClient) return null;
  const { data } = await supabaseClient.auth.getSession();
  let session = data?.session || state.currentSession;
  if (session && session.expires_at && session.expires_at * 1000 < Date.now() + 90 * 1000) {
    const { data: refreshed } = await supabaseClient.auth.refreshSession();
    if (refreshed?.session) session = refreshed.session;
  }
  if (session) {
    state.currentSession = session;
    persistCompactRefreshBackup(session);
  }
  return session;
}

export async function callEdgeFunction(fnName, body) {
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
      state.currentSession = refreshed.session;
      persistCompactRefreshBackup(refreshed.session);
      ({ response, data } = await invoke(refreshed.session.access_token));
    }
  }

  if (response.status === 401) {
    clearCompactRefreshBackup();
    if (supabaseClient) await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
    setAuthenticatedUI(null);
    const loginError = document.getElementById("login-error");
    if (loginError) {
      loginError.textContent = "Tu sesión anterior caducó. Inicia sesión de nuevo.";
    }
    const authErr = new Error("Sesión caducada. Inicia sesión de nuevo.");
    authErr.code = "AUTH_EXPIRED";
    throw authErr;
  }

  if (!response.ok || !data.ok) {
    const rawErr = String(data.error || `HTTP ${response.status}`);
    throw new Error(rawErr);
  }
  return data;
}

export function setAuthenticatedUI(session) {
  state.currentSession = session;
  const isLoggedIn = Boolean(session && session.user);
  const authBoot = document.getElementById("auth-boot");
  const loginView = document.getElementById("login-view");
  const appShell = document.getElementById("app-shell");
  const userEmailLabel = document.getElementById("user-email-label");

  if (authBoot) authBoot.classList.add("hidden");
  if (loginView) loginView.classList.toggle("hidden", isLoggedIn);
  if (appShell) appShell.classList.toggle("hidden", !isLoggedIn);

  if (isLoggedIn) {
    persistCompactRefreshBackup(session);
    const email = session.user.email || "Conectado";
    if (userEmailLabel) userEmailLabel.textContent = email;
    try {
      window.localStorage.setItem(STORAGE_KEYS.SAVED_EMAIL, email);
    } catch {
      // Ignore
    }
    if (state.hooks.onAuthReady) {
      state.hooks.onAuthReady(session);
    }
  }
}

export async function initAuth() {
  const authBoot = document.getElementById("auth-boot");
  const loginView = document.getElementById("login-view");
  const loginForm = document.getElementById("login-form");
  const loginEmail = document.getElementById("login-email");
  const loginPassword = document.getElementById("login-password");
  const loginRemember = document.getElementById("login-remember");
  const loginError = document.getElementById("login-error");
  const configWarning = document.getElementById("config-warning");

  if (!isConfigured && configWarning) {
    configWarning.classList.remove("hidden");
  }

  try {
    const savedEmail = window.localStorage.getItem(STORAGE_KEYS.SAVED_EMAIL);
    if (savedEmail && loginEmail && !loginEmail.value) {
      loginEmail.value = savedEmail;
    }
  } catch {
    // Ignore
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!supabaseClient) return;
      if (loginError) loginError.textContent = "";
      const email = loginEmail.value.trim();
      const password = loginPassword.value;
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
        if (loginError) loginError.textContent = error.message;
      } else {
        if (data?.session && loginRemember?.checked !== false) {
          persistCompactRefreshBackup(data.session);
        }
        try {
          window.localStorage.setItem(STORAGE_KEYS.SAVED_EMAIL, email);
        } catch {
          // Ignore
        }
      }
    });
  }

  const bootGuard = setTimeout(() => {
    if (authBoot && !authBoot.classList.contains("hidden") && !state.currentSession) {
      authBoot.classList.add("hidden");
      if (loginView) loginView.classList.remove("hidden");
    }
  }, 5000);

  if (!supabaseClient) {
    clearTimeout(bootGuard);
    if (authBoot) authBoot.classList.add("hidden");
    if (loginView) loginView.classList.remove("hidden");
    return;
  }

  await restorePersistedAuthBeforeInit();
  let { data } = await supabaseClient.auth.getSession();
  let session = data?.session || null;

  if (!session) {
    try {
      const rawBackup =
        window.localStorage.getItem(STORAGE_KEYS.COMPACT_RT) ||
        getBackupCookie(STORAGE_KEYS.COMPACT_RT) ||
        (await idbGet(STORAGE_KEYS.COMPACT_RT));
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
    await ensureFreshSession();
  };
  document.addEventListener("visibilitychange", handleResume);
  window.addEventListener("pageshow", handleResume);
  window.addEventListener("focus", handleResume);
}

export async function logoutUser() {
  clearCompactRefreshBackup();
  if (supabaseClient) await supabaseClient.auth.signOut();
}

export async function updatePushButtonState() {
  const pushBtn = document.getElementById("push-btn");
  if (!pushBtn) return;
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    pushBtn.textContent = "🔔 Push (no disp.)";
    pushBtn.disabled = true;
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    pushBtn.textContent = sub ? "🔔 Push Activo" : "🔔 Activar Push";
  } catch {
    pushBtn.textContent = "🔔 Activar Push";
  }
}

export async function autoResyncPushSubscription() {
  if (!supabaseClient || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return;
  }
  if (Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    const subJson = sub.toJSON();
    if (!subJson?.endpoint) return;
    await supabaseClient.from("push_subscriptions").upsert(
      { endpoint: subJson.endpoint, p256dh: subJson.keys?.p256dh || "", auth: subJson.keys?.auth || "" },
      { onConflict: "endpoint" }
    );
  } catch {
    // Silent background resync
  }
}

export async function subscribeOrManagePush(openModal, closeModal, showToast) {
  if (!supabaseClient) return;
  if (!("Notification" in window) || !("PushManager" in window)) {
    showToast("En iPhone abre la app desde tu Pantalla de Inicio.");
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) {
      let inDb = false;
      try {
        const { data } = await supabaseClient
          .from("push_subscriptions")
          .select("id")
          .eq("endpoint", existing.endpoint)
          .limit(1);
        inDb = Array.isArray(data) && data.length > 0;
      } catch {
        inDb = false;
      }
      openModal(
        "Notificaciones Push activas",
        `
        <div class="stack-form">
          <div class="ai-reason-box">
            <strong>Estado:</strong> Suscrito en este dispositivo (${inDb ? "sincronizado con la nube" : "pendiente de sincronizar"}).<br>
            • <strong>Mañana (~08:00) y Noche (~21:00)</strong> Resumen del día<br>
            • <strong>Cada 20 min</strong> Recordatorios de agenda y avisos<br>
            • <strong>Cada 6 h</strong> Alertas de producto multi-web y Strava
          </div>
          <button id="test-local-push-btn" class="btn btn-primary btn-block" type="button">🧪 Probar notificación local</button>
          <button id="resync-push-btn" class="btn btn-secondary btn-block" type="button">Refrescar suscripción en nube</button>
          <button id="disable-push-btn" class="btn btn-danger btn-block" type="button">Desactivar Push</button>
        </div>
        `
      );
      document.getElementById("test-local-push-btn").addEventListener("click", async () => {
        try {
          await reg.showNotification("Gemelo Digital · Prueba", {
            body: "Las notificaciones funcionan correctamente en este dispositivo.",
            tag: "test-local-push"
          });
          showToast("Notificación de prueba enviada.");
        } catch (err) {
          showToast(`No se pudo mostrar: ${err.message || err}`);
        }
      });
      document.getElementById("resync-push-btn").addEventListener("click", async () => {
        const subJson = existing.toJSON();
        const { error } = await supabaseClient.from("push_subscriptions").upsert(
          { endpoint: subJson.endpoint, p256dh: subJson.keys?.p256dh || "", auth: subJson.keys?.auth || "" },
          { onConflict: "endpoint" }
        );
        closeModal();
        showToast(error ? `Error: ${error.message}` : "Suscripción Push verificada.");
      });
      document.getElementById("disable-push-btn").addEventListener("click", async () => {
        const endpoint = existing.endpoint;
        await existing.unsubscribe();
        await supabaseClient.from("push_subscriptions").delete().eq("endpoint", endpoint);
        await updatePushButtonState();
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
      { endpoint: subJson.endpoint, p256dh: subJson.keys?.p256dh || "", auth: subJson.keys?.auth || "" },
      { onConflict: "endpoint" }
    );
    if (error) throw error;
    await updatePushButtonState();
    showToast("Notificaciones Push activadas.");
  } catch (err) {
    showToast(`Error Push: ${err.message || err}`);
  }
}
