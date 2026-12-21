/* =========================================
   PLAYLIST CREATION
   ========================================= */

function createPlaylist() {
  const name = prompt("Name your playlist:");
  if (!name || !name.trim()) return;
  playlists.push({ id: Date.now().toString(), name: name.trim(), tracks: [] });
  saveStore("polarb_playlists", playlists);
  renderAll();
  toast("Playlist created.");
}

function addCurrentToPlaylist() {
  const track = playlist[currentIndex];
  if (!track) return;
  if (!playlists.length) {
    createPlaylist();
    if (!playlists.length) return;
  }
  const names = playlists.map((pl, index) => `${index + 1}. ${pl.name}`).join("\n");
  const choice = Number(prompt("Add to which playlist?\n" + names));
  const selected = playlists[choice - 1];
  if (!selected) return;
  if (!selected.tracks.some(item => item.id === track.id)) selected.tracks.push(track);
  saveStore("polarb_playlists", playlists);
  renderAll();
  toast("Added to " + selected.name);
}

/* =========================================
   SETTINGS
   ========================================= */

function openSettings() {
  if (!$("settingsModal").classList.contains("show")) historyPush("settings");
  $("settingsModal").classList.add("show");
}

function closeSettings() {
  $("settingsModal").classList.remove("show");
}

$("settingsButton").addEventListener("click", openSettings);
$("settingsModal").addEventListener("click", event => {
  if (event.target === $("settingsModal")) closeSettings();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeSettings();
    closePlayer();
  }
});

$("bigTitle").addEventListener("contextmenu", event => {
  event.preventDefault();
  addCurrentToPlaylist();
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
  setApiStatus(WORKER_URL ? "Worker configured" : "Worker URL missing", !!WORKER_URL);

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
