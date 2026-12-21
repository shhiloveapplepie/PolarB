/* =========================================
   PLAYBACK PROGRESS
   ========================================= */

function updateSeekFill(value = Number($("seekBar").value)) {
  const percent = Math.max(0, Math.min(100, value / 1000 * 100));
  $("seekBar").style.setProperty("--p", percent + "%");
}

function updateProgress() {
  if (!playerReady || !player || !isPlaying) return;
  try {
    const total = player.getDuration() || 0;
    const current = player.getCurrentTime() || 0;
    if (total <= 0) return;
    duration = total;
    if (!isSeeking) {
      $("seekBar").value = Math.min(1000, current / total * 1000);
      updateSeekFill();
      $("currentTime").textContent = formatTime(current);
    }
    $("totalTime").textContent = formatTime(total);
    $("dockProgress").style.transform = `scaleX(${Math.max(0, Math.min(1, current / total))})`;
  } catch {}
}

function progressFrame() {
  updateProgress();
  if (isPlaying && !document.hidden) rafId = requestAnimationFrame(progressFrame);
  else rafId = 0;
}

function startProgressLoop() {
  if (rafId || document.hidden) return;
  rafId = requestAnimationFrame(progressFrame);
}

function stopProgressLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopProgressLoop();
  else if (isPlaying) startProgressLoop();
});

$("seekBar").addEventListener("input", () => {
  isSeeking = true;
  updateSeekFill();
  const total = playerReady ? (player.getDuration() || duration) : duration;
  if (total > 0) $("currentTime").textContent = formatTime(total * Number($("seekBar").value) / 1000);
});

let seekReleaseTimer = 0;
$("seekBar").addEventListener("change", () => {
  if (playerReady) {
    const total = player.getDuration() || duration;
    if (total > 0) player.seekTo(total * Number($("seekBar").value) / 1000, true);
  }
  if (seekReleaseTimer) clearTimeout(seekReleaseTimer);
  // Hold the preview briefly while the embedded player catches up to the seek.
  seekReleaseTimer = setTimeout(() => {
    isSeeking = false;
    updateSeekFill();
    seekReleaseTimer = 0;
  }, 260);
});

/* =========================================
   EXPANDED PLAYER AND QUEUE
   ========================================= */

function openPlayer() {
  const panel = $("expandedPlayer");
  if (!playlist[currentIndex] && playlist.length) currentIndex = 0;
  if (!playlist[currentIndex]) {
    toast("Choose a song first to open the player.");
    return;
  }
  if (!panel.classList.contains("show")) historyPush("player");
  panel.hidden = false;
  panel.classList.add("show");
  document.body.classList.add("player-open");
  requestAnimationFrame(() => panel.scrollTo({ top: 0, behavior: "instant" }));
}

function closePlayer() {
  const panel = $("expandedPlayer");
  panel.classList.remove("show", "player-dragging");
  panel.style.removeProperty("--player-drag");
  document.body.classList.remove("player-open");
  $("queuePanel").hidden = true;
  $("queueToggle").setAttribute("aria-expanded", "false");
}

// Full player follows the finger while swiping down, then dismisses on release.
(() => {
  const panel = $("expandedPlayer");
  const grab = panel?.querySelector(".expanded-header");
  if (!panel || !grab) return;
  let drag = null;
  grab.style.touchAction = "none";
  grab.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest("button")) return;
    if (!panel.classList.contains("show")) return;
    drag = { id: event.pointerId, y: event.clientY, lastY: event.clientY };
    panel.classList.add("player-dragging");
    try { grab.setPointerCapture(event.pointerId); } catch {}
  });
  grab.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    const distance = Math.max(0, event.clientY - drag.y);
    drag.lastY = event.clientY;
    panel.style.setProperty("--player-drag", distance + "px");
  });
  const finish = event => {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.id)) return;
    const distance = Math.max(0, (event.clientY ?? drag.lastY) - drag.y);
    drag = null;
    panel.classList.remove("player-dragging");
    if (distance > 115) closePlayer();
    else panel.style.removeProperty("--player-drag");
  };
  grab.addEventListener("pointerup", finish);
  grab.addEventListener("pointercancel", finish);
})();

function historyPush(view) {
  try { window.history.pushState({ polarbView: view, pageId: activePageId }, ""); } catch {}
}

function toggleQueue() {
  const panel = $("queuePanel");
  const opening = panel.hidden;
  if (opening) historyPush("queue");
  panel.hidden = !opening;
  $("queueToggle").setAttribute("aria-expanded", String(opening));
  if (opening) {
    renderQueue();
    panel.classList.remove("queue-enter");
    requestAnimationFrame(() => panel.classList.add("queue-enter"));
  } else {
    panel.classList.remove("queue-enter");
  }
}

function openLyrics() {
  toast("Lyrics view is coming soon.");
}

function handleAppBack() {
  if (!$("queuePanel").hidden) {
    $("queuePanel").hidden = true;
    $("queueToggle").setAttribute("aria-expanded", "false");
    $("queuePanel").classList.remove("queue-enter");
    return true;
  }
  if ($("expandedPlayer").classList.contains("show")) {
    closePlayer();
    return true;
  }
  if ($("settingsModal").classList.contains("show")) {
    closeSettings();
    return true;
  }
  if (activePageId === "artistPage") {
    navigate(artistReturnPage || "homePage", true);
    return true;
  }
  if (activePageId !== "homePage") {
    navigate("homePage", true);
    return true;
  }
  return false;
}
window.PolarBHandleBack = handleAppBack;

window.addEventListener("popstate", event => {
  if (event.state?.pageId && event.state.pageId !== activePageId) {
    navigate(event.state.pageId, true);
    return;
  }
  handleAppBack();
});

function renderQueueIfOpen() {
  if (!$("queuePanel").hidden) renderQueue();
}

function renderQueue() {
  const list = $("queueList");
  list.replaceChildren();
  playlist.forEach((track, index) => {
    const element = document.createElement("div");
    element.className = "queue-item";
    element.tabIndex = 0;
    element.setAttribute("role", "button");
    element.setAttribute("aria-label", `Play ${track.title} by ${track.artist}`);
    const img = document.createElement("img");
    img.alt = "";
    bindArtwork(img, track);
    const info = document.createElement("div");
    info.style.cssText = "min-width:0;flex:1";
    const title = document.createElement("div");
    title.className = "queue-item-title";
    title.textContent = track.title;
    const artist = document.createElement("div");
    artist.className = "queue-item-artist";
    artist.textContent = track.artist;
    info.append(title, artist);
    element.append(img, info);
    if (index === currentIndex) {
      element.classList.add("queue-current");
      element.setAttribute("aria-current", "true");
    }
    const selectTrack = () => {
      currentIndex = index;
      startTrack(track);
      renderQueue();
    };
    element.addEventListener("click", selectTrack);
    element.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectTrack();
      }
    });
    list.appendChild(element);
  });
}

/* =========================================
   LIKED SONGS
   ========================================= */

function updateLikeButton() {
  const track = playlist[currentIndex];
  const isLiked = !!track && liked.some(item => item.id === track.id);
  $("likeButton").classList.toggle("liked", isLiked);
  $("likeButton").textContent = isLiked ? "♥" : "♡";
}

function toggleLike() {
  const track = playlist[currentIndex];
  if (!track) return;
  const exists = liked.some(item => item.id === track.id);
  const updated = exists ? liked.filter(item => item.id !== track.id) : [...liked, track];
  if (!saveStore("polarb_liked", updated)) return;
  liked = updated;
  updateLikeButton();
  renderAll();
  toast(exists ? "Removed from your library" : "Added to your library");
}
