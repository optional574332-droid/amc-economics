/* js/config.js — Supabase connection + global variables */
// ============================================================
// CONFIG
// ============================================================
const SUPABASE_URL = 'https://zalzlqabfbpxnavbxchx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_O3FCdhsMo4gviKn_B6_XLg_5tA-V5S0';
// Admin auth is memory-only; page/browser reopen requires fresh credentials.
// Browser password managers can save credentials independently.
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
});

let currentTeacher = null;
let currentStudent = null;
let currentPinSession = null;
let liveChannel = null;
let pinTimerInterval = null;
let activeSessionCheckInterval = null;
let pendingConfirmation = null;
let liveReportInterval = null;
let scheduledBannerInterval = null;

let currentRoutineData = null;
let currentRoutineContext = null;

let deviceId = localStorage.getItem('amc_device_id');
if (!deviceId) {
  deviceId = 'dev_' + Math.random().toString(36).slice(2) + Date.now();
  localStorage.setItem('amc_device_id', deviceId);
}

// Load Day Summary after all application scripts have initialized. This keeps
// the existing Teacher tab flow intact while replacing only its summary view.
const loadDaySummaryEnhancement = () => {
  const script = document.createElement('script');
  script.src = 'js/day-summary.js';
  script.onerror = () => console.error('Could not load the Day Summary enhancement.');
  document.body.appendChild(script);
};
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', loadDaySummaryEnhancement, { once: true });
} else {
  loadDaySummaryEnhancement();
}
