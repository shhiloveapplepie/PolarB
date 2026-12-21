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

function setPlaybackState(state) {
  const dock = $("miniPlayer");
  dock.dataset.state = state;
  const track = playlist[currentIndex];
  const label = state === "playing" ? "PLAYING" : state === "loading" ? "LOADING" : "STOPPED";
  $("dockArtist").textContent = track ? `${label} · ${track.artist}` : "Choose a song to start.";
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
  $("bigArtist").onclick = () => openArtistPage(primaryArtist.name || track.artist, track, primaryArtist.browseId || "");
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
  const state = isPlaying ? "playing" : ($("miniPlayer").dataset.state === "loading" ? "loading" : "stopped");
  setPlaybackState(state);
  const html = state === "loading" ? '<span class="play-spinner" aria-hidden="true"></span>' : (isPlaying ? ICON.pause : ICON.play);
  $("dockPlay").innerHTML = html;
  $("bigPlay").innerHTML = html;
  const label = state === "loading" ? "Loading" : (isPlaying ? "Pause" : "Play");
  $("dockPlay").setAttribute("aria-label", label);
  $("bigPlay").setAttribute("aria-label", label);
}
