/* =========================================
   YOUTUBE IFRAME PLAYER
   ========================================= */

window.onYouTubeIframeAPIReady = function () {
  if (!window.YT?.Player) return;
  player = new YT.Player("youtubePlayer", {
    width: "2", height: "2", videoId: "",
    playerVars: { playsinline: 1, controls: 0, rel: 0, enablejsapi: 1 },
    events: {
      onReady: () => {
        playerReady = true;
        player.setVolume(80);
        console.log("PolarB player ready");
      },
      onStateChange: event => {
        if (event.data === YT.PlayerState.PLAYING) {
          isPlaying = true; updatePlayButtons(); startProgressLoop();
        }
        if (event.data === YT.PlayerState.PAUSED) {
          isPlaying = false; updatePlayButtons(); stopProgressLoop();
        }
        if (event.data === YT.PlayerState.ENDED) {
          isPlaying = false; updatePlayButtons(); nextSong();
        }
        if (event.data === YT.PlayerState.BUFFERING) setPlaybackState("loading");
      },
      onError: event => {
        const errors = {
          2: "Invalid video ID", 5: "HTML5 playback error",
          100: "Video unavailable", 101: "Embedding disabled",
          150: "Embedding disabled", 153: "Player origin / Referer error"
        };
        isPlaying = false;
        updatePlayButtons();
        toast(errors[event.data] || "YouTube playback error");
      }
    }
  });
};

function setPlaybackState() {
  const track = playlist[currentIndex];
  $("dockArtist").textContent = track?.artist || "Choose a song to start.";
  $("miniPlayer").removeAttribute("data-state");
}

const polarbPaletteCache = new Map();
let polarbBackdropActive = "A";
let polarbBackdropRequest = 0;
function polarbSetPlayerBackdrop(url, track) {
  if (!url || !isCurrent(track)) return;
  const request = ++polarbBackdropRequest;
  const nextKey = polarbBackdropActive === "A" ? "B" : "A";
  const next = $("playerBackdrop" + nextKey);
  const preload = new Image();
  preload.decoding = "async";
  preload.onload = async () => {
    try { if (preload.decode) await preload.decode(); } catch {}
    if (request !== polarbBackdropRequest || !isCurrent(track)) return;
    next.src = preload.src;
    next.classList.add("is-active");
    $("playerBackdrop" + polarbBackdropActive).classList.remove("is-active");
    polarbBackdropActive = nextKey;
  };
  preload.onerror = () => {};
  preload.src = url;
}
function polarbColorFromRgb(r, g, b) {
  const lift = value => Math.max(0, Math.min(255, Math.round(value)));
  return "rgb(" + lift(r) + " " + lift(g) + " " + lift(b) + ")";
}
async function polarbExtractArtworkPalette(url) {
  if (!url) return null;
  if (polarbPaletteCache.has(url)) return polarbPaletteCache.get(url);
  const result = await new Promise(resolve => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 24;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return resolve(null);
        context.drawImage(image, 0, 0, 24, 24);
        const pixels = context.getImageData(0, 0, 24, 24).data;
        const buckets = new Map();
        let totalR = 0, totalG = 0, totalB = 0, count = 0;
        for (let i = 0; i < pixels.length; i += 16) {
          const alpha = pixels[i + 3] / 255;
          if (alpha < .65) continue;
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          if (max < 24 || max > 246 || max - min < 12) continue;
          const key = [r >> 5, g >> 5, b >> 5].join(":");
          const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0, score: 0 };
          bucket.r += r; bucket.g += g; bucket.b += b; bucket.n++;
          bucket.score += (max - min) * .55 + max * .18;
          buckets.set(key, bucket);
          totalR += r; totalG += g; totalB += b; count++;
        }
        if (!count) return resolve(null);
        const ranked = [...buckets.values()].sort((a,b) => b.score - a.score);
        const first = ranked[0];
        const second = ranked.find(item => Math.abs(item.r / item.n - first.r / first.n) + Math.abs(item.g / item.n - first.g / first.n) + Math.abs(item.b / item.n - first.b / first.n) > 72) || ranked[1] || first;
        resolve({
          primary: polarbColorFromRgb(first.r / first.n, first.g / first.n, first.b / first.n),
          secondary: polarbColorFromRgb(second.r / second.n, second.g / second.n, second.b / second.n),
          average: polarbColorFromRgb(totalR / count, totalG / count, totalB / count)
        });
      } catch { resolve(null); }
    };
    image.onerror = () => resolve(null);
    image.src = url;
  });
  if (result) {
    polarbPaletteCache.set(url, result);
    if (polarbPaletteCache.size > 48) polarbPaletteCache.delete(polarbPaletteCache.keys().next().value);
  }
  return result;
}
function setTrackInfo(track) {
  $("dockTitle").textContent = track.title;
  const primaryArtist = track.artists?.[0] || { name: track.artist, browseId: "" };
  $("dockArtist").textContent = track.artist;
  $("dockArtist").onclick = event => {
    event.stopPropagation();
    openArtistPage(primaryArtist.name || track.artist, track, primaryArtist.browseId || "");
  };
  $("bigTitle").textContent = track.title;
  $("bigArtist").textContent = primaryArtist.name || track.artist;
  $("bigArtist").onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    openArtistPage(primaryArtist.name || track.artist, track, primaryArtist.browseId || "");
  };
  $("bigArtist").style.cursor = "pointer";
  $("bigArtist").setAttribute("aria-label", `Open artist ${primaryArtist.name || track.artist}`);
  $("bigCover").alt = "";
  $("dockCover").alt = "";
  // Update artwork ambience only after a current-track image has loaded and decoded.
  const applyArtworkAmbience = artwork => {
    if (!isCurrent(track)) return;
    const safe = safeImage(artwork || FALLBACK_ART);
    const value = `url("${safe}")`;
    $("miniPlayer").style.setProperty("--dock-artwork", value);
    $("expandedPlayer").style.setProperty("--player-artwork", value);
    $("appContent").style.setProperty("--ambient-artwork", value);
    polarbSetPlayerBackdrop(safe, track);
    void polarbExtractArtworkPalette(safe).then(palette => {
      if (!palette || !isCurrent(track)) return;
      for (const element of [$("miniPlayer"), $("expandedPlayer"), $("appContent")]) {
        element.style.setProperty("--artwork-primary", palette.primary);
        element.style.setProperty("--artwork-secondary", palette.secondary);
        element.style.setProperty("--artwork-average", palette.average);
      }
    });
  };
  bindArtwork($("dockCover"), track, true, applyArtworkAmbience);
  bindArtwork($("bigCover"), track, true);
  $("totalTime").textContent = formatTime(track.duration);
  $("currentTime").textContent = "0:00";
  $("dockProgress").style.transform = "scaleX(0)";
  $("seekBar").value = 0;
  updateLikeButton();
}

function addHistory(track) {
  history = [track, ...history.filter(item => item.id !== track.id)].slice(0, 40);
  playCounts[track.id] = (Number(playCounts[track.id]) || 0) + 1;
  saveStore("polarb_history", history);
  saveStore("polarb_play_counts", playCounts);
  renderAll();
}

function startTrack(track) {
  if (!track) return;
  setTrackInfo(track);
  duration = track.duration || 0;
  isSeeking = false;
  addHistory(track);
  isPlaying = false;
  setPlaybackState("loading");
  updatePlayButtons();
  if (!playerReady) {
    toast("YouTube player is still loading.");
    return;
  }
  player.loadVideoById({ videoId: track.id });
}

function playSong(track) {
  playlist = songs.slice();
  currentIndex = playlist.findIndex(item => item.id === track.id);
  if (currentIndex < 0) { playlist = [track]; currentIndex = 0; }
  startTrack(playlist[currentIndex]);
  renderAll();
}

function playArtistSong(track) {
  const list = artistTracks.length ? artistTracks : [track];
  playlist = list.slice();
  currentIndex = playlist.findIndex(item => item.id === track.id);
  if (currentIndex < 0) { playlist = [track]; currentIndex = 0; }
  startTrack(playlist[currentIndex]);
  renderQueueIfOpen();
}

function playVideo(track) {
  playlist = [track]; currentIndex = 0;
  startTrack(track);
  renderAll();
}

function playPlaylist(pl) {
  playlist = (pl.tracks || []).slice();
  if (!playlist.length) { toast("This playlist is empty."); return; }
  currentIndex = 0;
  startTrack(playlist[0]);
  renderQueueIfOpen();
}

function playPlaylistTrack(track) {
  const pl = playlists.find(item => item.tracks?.some(song => song.id === track.id));
  if (!pl) { playSong(track); return; }
  playlist = pl.tracks.slice();
  currentIndex = playlist.findIndex(item => item.id === track.id);
  startTrack(playlist[currentIndex]);
  renderQueueIfOpen();
}

function togglePlay() {
  if (currentIndex < 0 || !playlist[currentIndex]) { toast("Choose a track first."); return; }
  if (!playerReady) { toast("YouTube player is still loading."); return; }
  if (isPlaying) player.pauseVideo();
  else player.playVideo();
}

function nextSong() {
  if (!playlist.length) return;
  currentIndex = (currentIndex + 1) % playlist.length;
  startTrack(playlist[currentIndex]);
  renderQueueIfOpen();
}

function previousSong() {
  if (!playlist.length) return;
  if (playerReady && player.getCurrentTime() > 3) {
    player.seekTo(0, true);
    return;
  }
  currentIndex = (currentIndex - 1 + playlist.length) % playlist.length;
  startTrack(playlist[currentIndex]);
  renderQueueIfOpen();
}

function reskip() {
  if (!playerReady) return;
  player.seekTo(Math.max(0, player.getCurrentTime() - 10), true);
}

function skipForward() {
  if (!playerReady) return;
  const max = player.getDuration() || 0;
  player.seekTo(Math.min(player.getCurrentTime() + 10, max), true);
}

function updatePlayButtons() {
  setPlaybackState();
  const html = isPlaying ? ICON.pause : ICON.play;
  $("dockPlay").innerHTML = html;
  $("bigPlay").innerHTML = html;
  const label = isPlaying ? "Pause" : "Play";
  $("dockPlay").setAttribute("aria-label", label);
  $("bigPlay").setAttribute("aria-label", label);
}
