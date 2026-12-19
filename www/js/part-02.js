/* =========================================
   UTILITIES
   ========================================= */

function toast(message) {
  const element = $("toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function safeImage(url) {
  try {
    const parsed = new URL(url);
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : FALLBACK_ART;
  } catch { return FALLBACK_ART; }
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  seconds = Math.floor(seconds);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function parseDuration(value) {
  const matches = String(value || "").match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g) || [];
  for (const match of matches) {
    const parts = match.split(":").map(Number);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  return 0;
}

function setApiStatus(message, success = false) {
  $("apiStatus").textContent = message;
  $("apiStatus").style.color = success ? "#22b982" : "var(--coral)";
}

function normalizeText(value = "") {
  return String(value).toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function containsPhrase(text, phrase) {
  return (" " + text + " ").includes(" " + phrase + " ");
}
