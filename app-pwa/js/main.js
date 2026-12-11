// ============================================================================
// PUNTO DE ENTRADA PRINCIPAL DE LA PWA (GEMELO DIGITAL v6.0)
// ============================================================================

import { STORAGE_KEYS, state } from "./config.js";
import { autoResyncPushSubscription, initAuth, updatePushButtonState } from "./auth.js";
import { checkCloudHealthBanner, initUiShell, loadHabitsAndMemory, switchTab } from "./ui.js";
import { initChat, restoreSavedChat, sendToGemini, startNewChat, updateGreetingHeader } from "./chat.js";
import { initVoice } from "./voice.js";
import {
  initAgenda,
  loadAgendaAndNotes,
  openAgendaEventModal,
  openReminderModal,
  syncGoogleCalendarAuto
} from "./agenda.js";
import { initRunning, loadRunning, syncStravaAction } from "./running.js";
import { initDeals, loadPrices, openPriceWatchModal } from "./deals.js";
import { initCrypto, loadCryptoX } from "./crypto.js";
import { initAspecto, loadAspectNotes, openAspectNoteModal } from "./aspecto.js";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service Worker error:", err);
    });
  });
}

function hydrateOfflineCache() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.DATA_CACHE);
    if (!raw) return;
    const snap = JSON.parse(raw);
    if (!snap || typeof snap !== "object") return;
    if (Array.isArray(snap.events)) state.cachedEvents = snap.events;
    if (Array.isArray(snap.notes)) state.cachedNotes = snap.notes;
    if (Array.isArray(snap.plans)) state.cachedPlans = snap.plans;
    if (Array.isArray(snap.memories)) state.cachedMemories = snap.memories;
    if (Array.isArray(snap.radars)) state.cachedRadars = snap.radars;
  } catch {
    // Ignore invalid cache
  }
}

function saveOfflineCache() {
  try {
    window.localStorage.setItem(
      STORAGE_KEYS.DATA_CACHE,
      JSON.stringify({
        events: (state.cachedEvents || []).slice(0, 60),
        notes: (state.cachedNotes || []).slice(0, 60),
        plans: (state.cachedPlans || []).slice(0, 15),
        memories: (state.cachedMemories || []).slice(0, 50),
        radars: (state.cachedRadars || []).slice(0, 20)
      })
    );
  } catch {
    // Ignore quota errors
  }
}

async function refreshAllData() {
  await loadRunning();
  await Promise.all([
    loadAgendaAndNotes(),
    loadHabitsAndMemory(),
    loadPrices(),
    loadCryptoX(),
    loadAspectNotes()
  ]);
  saveOfflineCache();
}

let syncTimerId = null;

state.hooks.refreshAllData = refreshAllData;
state.hooks.switchTab = switchTab;

state.hooks.onTabActivated = (tabName) => {
  if (!state.currentSession) return;
  if (tabName === "agenda") syncGoogleCalendarAuto({ silent: true });
  else if (tabName === "running" && state.stravaConnected && Date.now() - state.lastStravaSyncAt > 15 * 60 * 1000) {
    syncStravaAction({ resyncRecent: false, silent: true });
  }
  else if (tabName === "prices") loadPrices();
  else if (tabName === "crypto") loadCryptoX();
  else if (tabName === "aspecto") loadAspectNotes();
};

state.hooks.onTopbarAction = (tabName) => {
  if (tabName === "voice") {
    startNewChat();
  } else if (tabName === "agenda") {
    if (state.currentAgendaSubtab === "reminders") openReminderModal(null, state.selectedCalDate);
    else openAgendaEventModal(null, state.selectedCalDate);
  } else if (tabName === "prices") {
    openPriceWatchModal(null, null);
  } else if (tabName === "crypto") {
    document.querySelector('#crypto-subtab-switch [data-cryptosub="profiles"]')?.click();
    document.getElementById("crypto-handle-input")?.focus();
  } else if (tabName === "aspecto") {
    openAspectNoteModal(null);
  }
};

state.hooks.onAuthReady = () => {
  updateGreetingHeader();
  restoreSavedChat();
  hydrateOfflineCache();
  refreshAllData();
  updatePushButtonState();
  autoResyncPushSubscription();
  syncGoogleCalendarAuto({ silent: true });
  checkCloudHealthBanner();

  if (!syncTimerId) {
    syncTimerId = setInterval(() => {
      if (document.visibilityState !== "hidden" && state.currentSession) {
        updateGreetingHeader();
        syncGoogleCalendarAuto({ silent: true });
      }
    }, 10 * 60 * 1000);
  }
};

initUiShell();
initChat();
initVoice({
  sendToGemini,
  syncComposerButtons: () => {
    const voiceText = document.getElementById("voice-text");
    const sendBtn = document.getElementById("send-voice-btn");
    const micBtn = document.getElementById("mic-btn");
    const liveBtn = document.getElementById("live-voice-btn");
    const hasContent = Boolean((voiceText?.value || "").trim()) || Boolean(state.pendingImageAttachment);
    if (sendBtn) sendBtn.classList.toggle("hidden", !hasContent);
    if (micBtn) micBtn.classList.toggle("hidden", hasContent);
    if (liveBtn) liveBtn.classList.toggle("hidden", hasContent);
  }
});
initAgenda();
initRunning();
initDeals();
initCrypto();
initAspecto();

const VALID_TABS = new Set(["voice", "agenda", "running", "prices", "crypto", "aspecto"]);
const urlParams = new URLSearchParams(window.location.search);
const requestedTab = urlParams.get("tab");
if (requestedTab && VALID_TABS.has(requestedTab)) {
  switchTab(requestedTab);
} else {
  switchTab("voice");
}

initAuth();
