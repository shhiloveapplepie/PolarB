/* =========================================
   PLAYLISTS AND DIALOGS
   ========================================= */

let polarbDialogResolve = null;
let polarbDialogReturnFocus = null;

function polarbFinishDialog(value) {
  const modal = $("polarbDialog");
  if (!modal || !modal.classList.contains("show")) return false;
  modal.classList.remove("show");
  modal.setAttribute("aria-hidden", "true");
  const resolve = polarbDialogResolve;
  polarbDialogResolve = null;
  const focus = polarbDialogReturnFocus;
  polarbDialogReturnFocus = null;
  if (focus && document.contains(focus)) { try { focus.focus({ preventScroll: true }); } catch {} }
  resolve?.(value);
  return true;
}
window.PolarBCloseDialog = () => polarbFinishDialog(null);

function polarbOpenDialog({ title, input = false, placeholder = "", value = "", okLabel = "Save", options = null }) {
  const modal = $("polarbDialog");
  if (!modal) return Promise.resolve(null);
  polarbFinishDialog(null);
  polarbDialogReturnFocus = document.activeElement;
  $("polarbDialogTitle").textContent = title;
  $("polarbDialogOk").textContent = okLabel;
  $("polarbDialogOk").hidden = !!options;
  $("polarbDialogInput").hidden = !input;
  $("polarbDialogInput").placeholder = placeholder;
  $("polarbDialogInput").value = input ? value : "";
  const list = $("polarbDialogList");
  list.hidden = !options;
  list.replaceChildren();
  (options || []).forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "playlist-option";
    const label = document.createElement("span");
    label.textContent = option.label;
    button.append(label);
    if (option.meta) {
      const meta = document.createElement("span");
      meta.textContent = option.meta;
      button.append(meta);
    }
    button.addEventListener("click", () => polarbFinishDialog(index));
    list.append(button);
  });
  $("polarbDialogOk").onclick = () => polarbFinishDialog(input ? $("polarbDialogInput").value.trim() : true);
  $("polarbDialogCancel").onclick = () => polarbFinishDialog(null);
  modal.hidden = false;
  modal.classList.add("show");
  modal.setAttribute("aria-hidden", "false");
  return new Promise(resolve => {
    polarbDialogResolve = resolve;
    requestAnimationFrame(() => {
      if (input) { $("polarbDialogInput").focus(); $("polarbDialogInput").select(); }
      else if (options?.length) list.querySelector("button")?.focus();
    });
  });
}

$("polarbDialog").addEventListener("click", event => {
  if (event.target === event.currentTarget) polarbFinishDialog(null);
});

document.addEventListener("keydown", event => {
  const modal = $("polarbDialog");
  if (!modal?.classList.contains("show")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    polarbFinishDialog(null);
  } else if (event.key === "Enter" && event.target === $("polarbDialogInput")) {
    event.preventDefault();
    polarbFinishDialog($("polarbDialogInput").value.trim());
  }
});

async function createPlaylist() {
  const name = await polarbOpenDialog({ title: "Name your playlist", input: true, placeholder: "Playlist name", okLabel: "Create" });
  if (typeof name !== "string" || !name) return null;
  const created = { id: Date.now().toString(), name, tracks: [] };
  playlists.push(created);
  saveStore("polarb_playlists", playlists);
  renderAll();
  toast("Playlist created.");
  return created;
}

function addTrackToPlaylist(target, track) {
  if (!target.tracks.some(item => item.id === track.id)) target.tracks.push(track);
  saveStore("polarb_playlists", playlists);
  renderAll();
  toast("Added to " + target.name);
}

async function addCurrentToPlaylist() {
  const track = playlist[currentIndex];
  if (!track) { toast("Play a track first."); return; }
  if (!playlists.length) {
    const created = await createPlaylist();
    if (created) addTrackToPlaylist(created, track);
    return;
  }
  const index = await polarbOpenDialog({
    title: "Add to playlist",
    options: playlists.map(pl => ({ label: pl.name, meta: (pl.tracks?.length || 0) + " tracks" }))
  });
  if (typeof index !== "number" || !playlists[index]) return;
  addTrackToPlaylist(playlists[index], track);
}

/* =========================================
   SETTINGS PAGE
   ========================================= */

let settingsReturnPage = "homePage";

function openSettings() {
  if (activePageId === "settingsPage") return;
  settingsReturnPage = activePageId || "homePage";
  navigate("settingsPage");
  refreshSettingsStatus();
}

function closeSettings() {
  if (activePageId === "settingsPage") navigate(settingsReturnPage || "homePage", true);
}

async function refreshSettingsStatus() {
  const label = $("settingsEngineStatus");
  if (!label) return;
  label.textContent = "Checking…";
  label.classList.remove("is-online", "is-offline");
  try {
    await innerTubeEngineStatus(8000);
    label.textContent = "Online";
    label.classList.add("is-online");
  } catch {
    label.textContent = "Unavailable";
    label.classList.add("is-offline");
  }
}

async function testMusicConnection() {
  const button = $("testConnectionButton");
  if (button) { button.disabled = true; button.textContent = "Testing connection…"; }
  await refreshSettingsStatus();
  const online = $("settingsEngineStatus")?.classList.contains("is-online");
  toast(online ? "YouTube Music is reachable." : "Could not reach YouTube Music.");
  if (button) { button.disabled = false; button.innerHTML = 'Test connection <span>↗</span>'; }
}

$("settingsButton").addEventListener("click", openSettings);

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && activePageId === "settingsPage") closeSettings();
});

/* =========================================
   INITIALIZATION
   ========================================= */

function init() {
  try { window.history.replaceState({ polarbView: "page", pageId: "homePage" }, ""); } catch {}
  applyTheme();
  // Give empty player artwork a real source so Android WebView never exposes
  // the browser's broken-image icon or the alt label.
  $("dockCover").alt = "";
  $("bigCover").alt = "";
  $("dockCover").src = FALLBACK_ART;
  $("bigCover").src = FALLBACK_ART;
  $("dockCover").classList.add("artwork-ready");
  $("bigCover").classList.add("artwork-ready");
  updatePlayButtons();

  const script = document.createElement("script");
  script.src = "https://www.youtube.com/iframe_api";
  script.async = true;
  script.onerror = () => toast("Could not load YouTube player API.");
  document.head.appendChild(script);
  renderAll();
  // Start only after fonts and layout are ready; pending CSS hides every animated item before first paint.
  const appSplash = $("appSplash");
  const pageLoaded = document.readyState === "complete"
    ? Promise.resolve()
    : new Promise(resolve => window.addEventListener("load", resolve, { once: true }));
  const fontsLoaded = Promise.race([
    Promise.resolve(document.fonts?.ready).catch(() => {}),
    new Promise(resolve => setTimeout(resolve, 3200))
  ]);
  Promise.all([pageLoaded, fontsLoaded]).then(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.documentElement.classList.remove("polarb-intro-pending");
      document.body.classList.add("intro-ready");
      appSplash?.classList.add("is-hidden");
      setTimeout(() => appSplash?.remove(), 260);
    }));
  });
  // Never leave the app behind the splash if a remote font or image stalls.
  setTimeout(() => {
    document.documentElement.classList.remove("polarb-intro-pending");
    appSplash?.classList.add("is-hidden");
    setTimeout(() => appSplash?.remove(), 260);
  }, 7000);
}

init();
