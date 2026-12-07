// ============================================================================
// CONFIGURACIÓN Y ESTADO COMPARTIDO (GEMELO DIGITAL v6.0)
// ============================================================================

export const CONFIG = {
  SUPABASE_URL: "https://gzjyfandcewujfepuvfe.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6anlmYW5kY2V3dWpmZXB1dmZlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTM4MDYsImV4cCI6MjExMTg4OTgwNn0.JB_KdkEAK3xWYFc---0YXs-2zrzveT_EpGnKxtkF-Zg",
  VAPID_PUBLIC_KEY: "BPsNwpWUsJR1wEpCQ5KicQBPl1nRK9EfCfLl4c60PviwFr9SPrpW5dKe9xj4zxUzTtP6SiZSAb5VpShBgL4GSS8",
  EDGE_FUNCTION_NAME: "ingest-voice",
  APPLE_HEALTH_FUNCTION: "sync-apple-health",
  PWA_VERSION: "v6.0"
};

export const isConfigured =
  CONFIG.SUPABASE_URL.startsWith("https://") &&
  !CONFIG.SUPABASE_URL.includes("tu-proyecto") &&
  Boolean(CONFIG.SUPABASE_ANON_KEY);

export const PROJECT_REF = (() => {
  try {
    return new URL(CONFIG.SUPABASE_URL).hostname.split(".")[0] || "gemelo";
  } catch {
    return "gemelo";
  }
})();

export const STORAGE_KEYS = {
  AUTH: `sb-${PROJECT_REF}-auth-token`,
  COMPACT_RT: "gemelo_rt_v1",
  SAVED_EMAIL: "gemelo_saved_email",
  CHAT_HISTORY: "gemelo_chat_history_v3",
  ACTIVE_CONV_ID: "gemelo_active_conv_v1",
  NEXT_WORKOUT: "gemelo_next_workout_v2",
  THEME: "gemelo_theme_v1",
  MODEL_MODE: "gemelo_model_mode_v1",
  SAVED_DEALS: "gemelo_saved_deals_v1",
  DATA_CACHE: "gemelo_data_cache_v2"
};

export const TAB_TITLES = {
  voice: "Gemini",
  agenda: "Agenda",
  running: "Running",
  prices: "Chollos",
  crypto: "Crypto X"
};

function getLocalYmd(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const state = {
  currentSession: null,
  activeTab: "voice",
  currentModelMode: "auto",
  activeConversationId: null,
  conversations: [],
  chatHistory: [],
  pendingImageAttachment: null,

  // Agenda
  currentAgendaSubtab: "calendar",
  calMonthExpanded: false,
  calCursorDate: new Date(),
  selectedCalDate: getLocalYmd(),
  currentNoteFilter: "all",
  lastGoogleSyncAt: 0,
  syncInProgress: false,
  cachedEvents: [],
  cachedNotes: [],
  cachedPlans: [],
  cachedHabits: [],
  cachedHabitLogs: [],
  cachedMemories: [],

  // Running
  currentNextWorkout: null,
  cachedRuns: [],
  cachedHealthMetrics: [],

  // Chollos
  currentDealsSubtab: "explore",
  currentDealSourceFilter: "all",
  currentDealSort: "relevance",
  lastDealsScanAt: 0,
  lastSearchContext: null,
  currentRenderedDeals: [],
  cachedRadars: [],
  savedDealMap: {},

  // Crypto X
  currentCryptoSubtab: "digest",
  cryptoDigests: [],
  selectedDigestDate: null,
  cryptoProfiles: [],

  // Voz & Live
  isLiveVoiceOpen: false,
  liveVoiceMuted: false,

  // Callbacks registrados en main.js
  hooks: {
    onAuthReady: null,
    refreshAllData: null,
    switchTab: null,
    onTabActivated: null,
    onTopbarAction: null
  }
};

try {
  const rawSavedDeals = window.localStorage.getItem(STORAGE_KEYS.SAVED_DEALS);
  if (rawSavedDeals) state.savedDealMap = JSON.parse(rawSavedDeals) || {};
} catch {
  state.savedDealMap = {};
}
