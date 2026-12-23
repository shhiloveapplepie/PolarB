"use strict";

/* =========================================
   POLARB MUSIC PLAYER
   ========================================= */

/* Keep the app frame fixed: block pinch zoom, multi-touch pan and sideways
   swipes outside intentional horizontal scrollers and sliders. */
(function lockViewportGestures() {
  let startX = 0, startY = 0, tracking = false;
  const allowsHorizontal = target => !!target && typeof target.closest === "function" &&
    !!target.closest("#continueGrid, input[type='range'], .big-range, [data-horizontal-scroll]");
  document.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) { tracking = false; return; }
    tracking = true;
    startX = event.touches[0].clientX;
    startY = event.touches[0].clientY;
  }, { passive: true });
  document.addEventListener("touchmove", event => {
    if (event.touches.length !== 1) { event.preventDefault(); return; }
    if (!tracking) return;
    const touch = event.touches[0];
    const dx = Math.abs(touch.clientX - startX);
    const dy = Math.abs(touch.clientY - startY);
    if (dx < 8 && dy < 8) return;
    if (allowsHorizontal(event.target)) return;
    if (dx > dy) event.preventDefault();
  }, { passive: false });
  document.addEventListener("touchend", event => { if (!event.touches.length) tracking = false; }, { passive: true });
  document.addEventListener("touchcancel", () => { tracking = false; }, { passive: true });
  document.addEventListener("gesturestart", event => event.preventDefault());
})();

const $ = id => document.getElementById(id);
const FALLBACK_ART = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Cdefs%3E%3ClinearGradient id='g' x2='1' y2='1'%3E%3Cstop stop-color='%237657e8'/%3E%3Cstop offset='1' stop-color='%23fb8b78'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='400' height='400' fill='url(%23g)'/%3E%3Cpath d='M165 110v155a45 45 0 1 1-22-39V145l130-28v128a45 45 0 1 1-22-39V90z' fill='white' opacity='.88'/%3E%3C/svg%3E";
const ICON = {
  play: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="m11.596 8.697-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393"/></svg>',
  pause: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 3.5A1.5 1.5 0 0 1 7 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5m5 0A1.5 1.5 0 0 1 12 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5"/></svg>'
};

let songs = [];
let videos = [];
let liked = [];
let history = [];
let playCounts = (() => { try { const value = JSON.parse(localStorage.getItem("polarb_play_counts") || "{}"); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; } catch { return {}; } })();
let searchBaseSongs = [];
let songSortMode = "relevance";
let artistSequence = 0;
let artistReturnPage = "homePage";
let artistTracks = [];
let playlists = [];
let playlist = [];
let currentIndex = -1;
let player = null;
let playerReady = false;
let isPlaying = false;
let isSeeking = false;
let duration = 0;
let searchSequence = 0;
let toastTimer = null;
let activeResultTab = "songs";
let rafId = 0;
let themePreference = (() => {
  const saved = localStorage.getItem("polarb_theme") || localStorage.getItem("fuckit_theme") || "system";
  return ["system", "dark", "light"].includes(saved) ? saved : "system";
})();

/* =========================================
   STORAGE
   ========================================= */

function loadStore(key, fallback = []) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return Array.isArray(value) ? value : fallback;
  } catch { return fallback; }
}

liked = loadStore("polarb_liked", loadStore("fuckit_liked"));
history = loadStore("polarb_history", loadStore("fuckit_history"));
playlists = loadStore("polarb_playlists", loadStore("fuckit_playlists"));

function saveStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast("Storage is full. Some changes could not be saved.");
    return false;
  }
}

function persistAll() {
  saveStore("polarb_liked", liked);
  saveStore("polarb_history", history);
  saveStore("polarb_playlists", playlists);
}

/* =========================================
   THEME
   ========================================= */

const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme() {
  const theme = themePreference === "system" ? (systemTheme.matches ? "dark" : "light") : themePreference;
  document.documentElement.dataset.theme = theme;
  $("themeColor").content = theme === "dark" ? "#090d12" : "#f5f7fa";
  document.querySelectorAll("[data-theme-choice]").forEach(button => {
    button.classList.toggle("active", button.dataset.themeChoice === themePreference);
  });
}

function setTheme(value) {
  themePreference = value;
  localStorage.setItem("polarb_theme", value);
  applyTheme();
}

systemTheme.addEventListener?.("change", () => {
  if (themePreference === "system") applyTheme();
});
