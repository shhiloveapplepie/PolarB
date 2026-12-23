/* =========================================
   POLARB APP INTEGRATION — artist links, related queue, queue sheet
   ========================================= */
let polarbQueueMode = localStorage.getItem("polarb_queue_mode") || "normal";
let polarbRelatedRequest = 0;
let polarbQueueCloseTimer = 0;
let polarbQueueSeed = [];
let polarbPreviousTracks = [];
const polarbArtistCache = new Map();
const polarbArtistRequests = new Map();
const POLARB_ARTIST_CACHE_TTL = 300000;

// All artist images pass through this resolver. Track artwork is never used as an artist PFP.
function polarbImageUrl(value, targetSize = 1024, crop = true) {
  const candidates = [];
  const visited = new Set();
  const collect = (node, depth = 0) => {
    if (!node || depth > 5 || visited.has(node)) return;
    if (typeof node === "string") {
      if (/^https?:/i.test(node)) candidates.push({ url: node, width: 0, height: 0 });
      return;
    }
    if (typeof node !== "object") return;
    visited.add(node);
    if (Array.isArray(node)) { node.forEach(item => collect(item, depth + 1)); return; }
    if (typeof node.url === "string") candidates.push(node);
    if (typeof node.src === "string") candidates.push({ url: node.src, width: node.width || 0, height: node.height || 0 });
    for (const key of ["thumbnails", "thumbnail", "avatar", "images", "image", "sources"]) {
      if (node[key]) collect(node[key], depth + 1);
    }
  };
  collect(value);
  const valid = candidates.filter(item => typeof item.url === "string" && /^https?:/i.test(item.url));
  valid.sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)));
  if (!valid[0]) return "";
  const url = safeImage(valid[0].url).replace(/^https?:\/\/lh\d+\.googleusercontent\.com\//i, "https://yt3.googleusercontent.com/");
  return polarbUpgradeImage(url, targetSize, crop);
}

function polarbUpgradeImage(url, size = 1024, crop = true) {
  if (!url || !/^https?:/i.test(url)) return url;
  const suffix = crop ? "=s" + size + "-c-k-c0x00ffffff-no-rj" : "=w" + size + "-h" + Math.round(size * 5 / 12) + "-p-l90-rj";
  return url.replace(/=(?:w\d+-h\d+|s\d+)(?:-[^?&#]*)?/i, suffix);
}

function polarbArtistPhotoUrl(profile = {}, size = 1600) {
  const source = profile.banner || profile.avatar || "";
  if (!source) return "";
  const url = safeImage(typeof source === "string" ? source : "");
  if (!url || url === FALLBACK_ART) return "";
  const normalized = url.replace(/^https?:\/\/lh\d+\.googleusercontent\.com\//i, "https://yt3.googleusercontent.com/");
  return normalized.replace(/=(?:w\d+-h\d+|s\d+)(?:-[^?&#]*)?/i, "=s" + size);
}
const polarbNormalizeArtist = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();

async function polarbGetArtistData(name, browseId = "", timeout = 12000) {
  const key = browseId || polarbNormalizeArtist(name);
  const cached = polarbArtistCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  if (polarbArtistRequests.has(key)) return polarbArtistRequests.get(key);
  const request = (async () => {
    let data;
    if (browseId) {
      data = await innerTubeArtistBrowse(browseId, timeout);
    } else {
      const artist = await innerTubeFindArtist(name, timeout);
      if (!artist) throw new Error("Artist profile not found.");
      data = await innerTubeArtistBrowse(artist.browseId, timeout);
      if (!data.artist.name) data.artist.name = artist.name;
    }
    polarbArtistCache.set(key, { data, expires: Date.now() + POLARB_ARTIST_CACHE_TTL });
    const resolvedId = data?.artist?.browseId;
    if (resolvedId && resolvedId !== key) polarbArtistCache.set(resolvedId, { data, expires: Date.now() + POLARB_ARTIST_CACHE_TTL });
    return data;
  })().finally(() => polarbArtistRequests.delete(key));
  polarbArtistRequests.set(key, request);
  return request;
}

const polarbShuffle = list => {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

function fillArtistReleaseGrid(gridId, emptyId, items, label) {
  const grid = $(gridId);
  const empty = $(emptyId);
  grid.replaceChildren();
  empty.hidden = items.length > 0;
  empty.textContent = items.length ? "" : "No " + label + " found.";
  const fragment = document.createDocumentFragment();
  items.forEach(item => {
    const card = document.createElement("a");
    card.className = "music-card artist-album-card";
    card.href = item.url || (item.browseId
      ? "https://music.youtube.com/browse/" + encodeURIComponent(item.browseId)
      : "https://music.youtube.com/search?q=" + encodeURIComponent(item.title || label));
    card.target = "_blank";
    card.rel = "noopener noreferrer";
    const art = document.createElement("div");
    art.className = "art";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = "";
    img.src = item.thumb ? polarbImageUrl(item.thumb) : FALLBACK_ART;
    img.onerror = () => { img.onerror = null; img.src = FALLBACK_ART; };
    art.append(img);
    const info = document.createElement("div");
    info.className = "track-info";
    const title = document.createElement("div");
    title.className = "track-name";
    title.textContent = item.title || "Untitled release";
    const meta = document.createElement("div");
    meta.className = "track-artist";
    meta.textContent = item.subtitleText || label;
    info.append(title, meta);
    card.append(art, info);
    fragment.append(card);
  });
  grid.append(fragment);
}

function fillArtistReleases(albums, singles) {
  fillArtistReleaseGrid("artistAlbumsGrid", "artistAlbumsEmpty", Array.isArray(albums) ? albums : [], "albums");
  fillArtistReleaseGrid("artistSinglesGrid", "artistSinglesEmpty", Array.isArray(singles) ? singles : [], "singles");
}

function fillRelatedArtists(items) {
  const grid = $("relatedArtistsGrid");
  const empty = $("relatedArtistsEmpty");
  grid.replaceChildren();
  const seen = new Set();
  const unique = [];
  (Array.isArray(items) ? items : []).forEach(item => {
    const browseId = item?.browseId || "";
    const name = String(item?.name || "").trim();
    const key = browseId || polarbNormalizeArtist(name);
    if (!name || seen.has(key)) return;
    seen.add(key);
    unique.push({ name, browseId, thumb: item.thumb || "" });
  });
  empty.hidden = unique.length > 0;
  empty.textContent = unique.length ? "" : "No related artists found.";
  const fragment = document.createDocumentFragment();
  unique.forEach(artist => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "music-card related-artist-card";
    button.addEventListener("click", () => openArtistPage(artist.name, null, artist.browseId));
    const art = document.createElement("div");
    art.className = "art";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = "";
    img.src = artist.thumb ? polarbImageUrl(artist.thumb, 512) : FALLBACK_ART;
    img.onerror = () => { img.onerror = null; img.src = FALLBACK_ART; };
    art.append(img);
    const info = document.createElement("div");
    info.className = "track-info";
    const title = document.createElement("div");
    title.className = "track-name";
    title.textContent = artist.name;
    const meta = document.createElement("div");
    meta.className = "track-artist";
    meta.textContent = "Artist";
    info.append(title, meta);
    button.append(art, info);
    fragment.append(button);
  });
  grid.append(fragment);
}

async function openArtistPage(name, sourceTrack = null, browseId = "") {
  const artistName = String(name || "").trim();
  if (!artistName || artistName === "Unknown artist") return;
  const matchedArtist = sourceTrack?.artists?.find(artist => artist.name === artistName);
  browseId = browseId || matchedArtist?.browseId || "";
  const request = ++artistSequence;
  artistReturnPage = activePageId === "artistPage" ? artistReturnPage : activePageId;
  if ($("expandedPlayer")?.classList.contains("show")) closePlayer();
  navigate("artistPage");

  $("artistName").textContent = artistName;
  $("artistBio").textContent = "Loading artist profile…";
  $("artistBio").classList.remove("artist-bio-expanded");
  $("artistBioToggle").hidden = true;
  $("artistYoutubeLink").href = browseId
    ? "https://music.youtube.com/channel/" + encodeURIComponent(browseId)
    : "https://music.youtube.com/search?q=" + encodeURIComponent(artistName);
  const artistAvatar = $("artistAvatar");
  const hero = document.querySelector(".artist-hero");
  artistAvatar.onload = null;
  artistAvatar.onerror = null;
  artistAvatar.src = FALLBACK_ART;
  artistAvatar.classList.add("artwork-ready");
  if (hero) hero.style.removeProperty("--artist-banner");
  $("artistStats").textContent = "Artist profile";
  ["artistSongsGrid", "artistVideosGrid", "artistAlbumsGrid", "artistSinglesGrid", "relatedArtistsGrid"]
    .forEach(id => { const node = $(id); if (node) node.replaceChildren(); });
  const loadingText = {
    artistSongsEmpty: "Loading artist songs…",
    artistVideosEmpty: "Loading artist videos…",
    artistAlbumsEmpty: "Loading albums…",
    artistSinglesEmpty: "Loading singles…",
    relatedArtistsEmpty: "Discovering related artists…"
  };
  Object.entries(loadingText).forEach(([id, text]) => { const node = $(id); if (node) { node.hidden = false; node.textContent = text; } });

  try {
    const data = await polarbGetArtistData(artistName, browseId, 12000);
    if (request !== artistSequence) return;
    const profile = data.artist || {};
    const resolvedId = profile.browseId || browseId;
    if (profile.name) $("artistName").textContent = profile.name;
    if (resolvedId) $("artistYoutubeLink").href = "https://music.youtube.com/channel/" + encodeURIComponent(resolvedId);

    const photo = polarbArtistPhotoUrl(profile, 1600);
    const rawFallback = safeImage(profile.avatar || profile.banner || "");
    const fallbackPhoto = rawFallback && rawFallback !== FALLBACK_ART && rawFallback !== photo ? rawFallback : "";
    const avatarImage = artistAvatar;
    const markAvatarReady = () => { if (request === artistSequence) avatarImage.classList.add("artwork-ready"); };
    const setBanner = url => {
      if (!hero || request !== artistSequence) return;
      if (url) hero.style.setProperty("--artist-banner", "url(" + JSON.stringify(url) + ")");
      else hero.style.removeProperty("--artist-banner");
    };
    const loadPhoto = (url, retryUrl = "") => {
      if (!url) {
        avatarImage.onload = null;
        avatarImage.onerror = null;
        avatarImage.src = FALLBACK_ART;
        markAvatarReady();
        setBanner("");
        return;
      }
      avatarImage.loading = "eager";
      avatarImage.decoding = "async";
      avatarImage.onload = async () => {
        try { if (avatarImage.decode) await avatarImage.decode(); } catch {}
        if (request !== artistSequence) return;
        setBanner(url);
        markAvatarReady();
      };
      avatarImage.onerror = () => {
        if (request !== artistSequence) return;
        if (retryUrl && retryUrl !== url) { loadPhoto(retryUrl); return; }
        avatarImage.onerror = null;
        avatarImage.src = FALLBACK_ART;
        markAvatarReady();
        setBanner("");
      };
      if (avatarImage.src !== url) avatarImage.src = url;
    };
    loadPhoto(photo, fallbackPhoto);

    const songs = Array.isArray(data.songs) ? data.songs : [];
    const videos = Array.isArray(data.videos) ? data.videos : [];
    artistTracks = songs;
    const bio = String(profile.description || "").trim();
    $("artistBio").textContent = bio || `${songs.length} songs · ${videos.length} videos`;
    const bioToggle = $("artistBioToggle");
    if (bioToggle) {
      bioToggle.hidden = bio.length <= 220;
      bioToggle.textContent = "See more";
      bioToggle.onclick = () => {
        const expanded = $("artistBio").classList.toggle("artist-bio-expanded");
        bioToggle.textContent = expanded ? "See less" : "See more";
      };
    }
    $("artistStats").textContent = profile.subscriberCountText || "Artist profile";
    if (!songs.length) $("artistSongsEmpty").textContent = "No artist songs found.";
    if (!videos.length) $("artistVideosEmpty").textContent = "No artist videos found.";
    fillGrid("artistSongsGrid", "artistSongsEmpty", songs, "artistSong");
    fillGrid("artistVideosGrid", "artistVideosEmpty", videos, "video");
    fillArtistReleases(data.albums, data.singles);
    fillRelatedArtists(data.relatedArtists);
  } catch (error) {
    if (request !== artistSequence) return;
    $("artistBio").textContent = "Could not load this artist. " + error.message;
    $("artistSongsEmpty").hidden = false;
    $("artistVideosEmpty").hidden = false;
    $("artistAlbumsEmpty").hidden = false;
    $("artistSinglesEmpty").hidden = false;
    $("relatedArtistsEmpty").hidden = false;
    $("artistSongsEmpty").textContent = "Artist songs unavailable.";
    $("artistVideosEmpty").textContent = "Artist videos unavailable.";
    $("artistAlbumsEmpty").textContent = "Artist albums unavailable.";
    $("artistSinglesEmpty").textContent = "Artist singles unavailable.";
    $("relatedArtistsEmpty").textContent = "Related artists unavailable.";
  }
}

function addHistory(track) {
  history = [track, ...history.filter(item => item.id !== track.id)].slice(0, 40);
  playCounts[track.id] = (Number(playCounts[track.id]) || 0) + 1;
  saveStore("polarb_history", history);
  saveStore("polarb_play_counts", playCounts);
  // Persist immediately; render only the visible history-dependent screen.
  if (activePageId === "libraryPage") fillGrid("historyGrid", "historyEmpty", history, "song");
  if (activePageId === "homePage") {
    const recent = history.slice(0, 5);
    $("continueSection").hidden = !recent.length;
    $("continueGrid").replaceChildren(...recent.map(item => makeCard(item, "song")));
    const picks = [...history, ...liked]
      .filter((item, index, array) => array.findIndex(other => other.id === item.id) === index)
      .slice(0, 10);
    $("quickGrid").replaceChildren(...picks.map(item => makeCard(item, "song")));
    $("quickEmpty").hidden = picks.length > 0;
  }
}

function startTrack(track) {
  if (!track) return;
  setTrackInfo(track);
  duration = track.duration || 0;
  isSeeking = false;
  addHistory(track);
  isPlaying = false;
  updatePlayButtons();
  polarbSyncPlayingCards(track);
  const artistButton = $("bigArtist");
  const primaryArtist = track.artists?.[0] || { name: track.artist, browseId: "" };
  artistButton.textContent = primaryArtist.name || track.artist;
  artistButton.onclick = () => openArtistPage(primaryArtist.name || track.artist, track, primaryArtist.browseId || "");
  if (!playerReady) {
    toast("YouTube player is still loading.");
    return;
  }
  player.loadVideoById({ videoId: track.id });
  renderQueueIfOpen();
}

function polarbSetQueueMode(mode) {
  if (!["normal", "shuffle", "shuffle-song"].includes(mode)) return;
  const current = playlist[currentIndex];
  if (!current) return;
  polarbQueueMode = mode;
  localStorage.setItem("polarb_queue_mode", mode);
  const upcoming = playlist.slice(currentIndex + 1);
  if (mode === "normal") {
    playlist = [current, ...polarbQueueSeed.filter(item => item.id !== current.id)];
  } else {
    playlist = [current, ...polarbShuffle(upcoming.length ? upcoming : polarbQueueSeed.filter(item => item.id !== current.id))];
  }
  currentIndex = 0;
  renderQueue();
  document.querySelectorAll("[data-queue-mode]").forEach(button => {
    button.classList.toggle("active", button.dataset.queueMode === mode);
  });
}

function polarbQueueMarkup() {
  const panel = $("queuePanel");
  panel.classList.add("queue-sheet");
  // Queue is intentionally not draggable: close it with the X button or system Back.
  panel.innerHTML = '<div class="queue-sheet-head"><div><div class="queue-eyebrow">YOUR LISTENING SESSION</div><h2>Queue</h2><p id="queueSummary">Up next</p></div><button type="button" class="queue-close" id="queueClose" aria-label="Close queue">×</button></div><div class="queue-modes"><button type="button" data-queue-mode="normal">Normal</button><button type="button" data-queue-mode="shuffle">Shuffle</button><button type="button" data-queue-mode="shuffle-song">Shuffle-song</button></div><div class="queue-section-label">PLAYING NEXT</div><div id="queueList"></div>';
  $("queueClose").addEventListener("click", closeQueueSheet);
  panel.querySelectorAll("[data-queue-mode]").forEach(button => {
    button.addEventListener("click", () => polarbSetQueueMode(button.dataset.queueMode));
  });
}
function closeQueueSheet() {
  const panel = $("queuePanel");
  if (panel.hidden) return;
  clearTimeout(polarbQueueCloseTimer);
  panel.classList.add("queue-sheet-closing");
  panel.classList.remove("queue-sheet-open");
  $("queueToggle").setAttribute("aria-expanded", "false");
  polarbQueueCloseTimer = setTimeout(() => {
    if (!panel.classList.contains("queue-sheet-open")) panel.hidden = true;
    panel.classList.remove("queue-sheet-closing");
  }, 360);
}

function toggleQueue() {
  const panel = $("queuePanel");
  if (!panel.classList.contains("queue-sheet")) polarbQueueMarkup();
  if (!panel.hidden && panel.classList.contains("queue-sheet-open")) {
    closeQueueSheet();
    return;
  }
  clearTimeout(polarbQueueCloseTimer);
  const opening = panel.hidden || !panel.classList.contains("queue-sheet-open");
  panel.hidden = false;
  panel.classList.remove("queue-sheet-closing");
  $("queueToggle").setAttribute("aria-expanded", "true");
  renderQueue();
  if (opening) historyPush("queue");
  // Flush the closed (off-screen) state before adding the open class so the slide-up always animates.
  void panel.offsetHeight;
  requestAnimationFrame(() => panel.classList.add("queue-sheet-open"));
}

function renderQueue() {
  const list = $("queueList");
  if (!list) return;
  const current = playlist[currentIndex] || null;
  const upcoming = playlist.slice(currentIndex + 1);
  $("queueSummary").textContent = (current ? current.title + " · " : "") + upcoming.length + " songs up next";
  list.replaceChildren();
  const entries = [...(current ? [{ track: current, index: currentIndex, current: true }] : []),
    ...upcoming.map((track, offset) => ({ track, index: currentIndex + 1 + offset, current: false }))];
  entries.forEach(({ track, index, current: isCurrentTrack }) => {
    const row = document.createElement("div");
    row.className = "queue-item" + (isCurrentTrack ? " queue-current" : "");
    row.tabIndex = 0;
    row.setAttribute("role", "group");
    const img = document.createElement("img");
    bindArtwork(img, track);
    const info = document.createElement("div");
    info.className = "queue-item-info";
    const title = document.createElement("div");
    title.className = "queue-item-title";
    title.textContent = track.title;
    const artists = document.createElement("div");
    artists.className = "queue-item-artist artist-links";
    polarbArtistLinks(artists, track, "queue-artist-link");
    info.append(title, artists);
    const state = document.createElement("span");
    state.className = "queue-item-state";
    state.textContent = isCurrentTrack ? "NOW" : "";
    const play = document.createElement("button");
    play.type = "button";
    play.className = "queue-row-play";
    play.setAttribute("aria-label", "Play " + track.title);
    play.textContent = "▶";
    const selectQueueTrack = () => {
      if (index === currentIndex) return;
      const next = playlist[index];
      if (!next) return;
      const remaining = playlist.slice(index + 1);
      polarbPreviousTracks.push(playlist[currentIndex]);
      playlist = [next, ...remaining];
      currentIndex = 0;
      if (polarbQueueMode === "shuffle-song") playlist = [next, ...polarbShuffle(remaining)];
      startTrack(next);
      renderQueue();
    };
    row.addEventListener("click", event => { if (event.target.closest("button.artist-link, button.queue-artist-link")) return; selectQueueTrack(); });
    row.addEventListener("keydown", event => { if ((event.key === "Enter" || event.key === " ") && !event.target.closest("button.artist-link, button.queue-artist-link")) { event.preventDefault(); selectQueueTrack(); } });
    play.addEventListener("click", event => { event.stopPropagation(); selectQueueTrack(); });
    row.append(img, info, state, play);
    list.append(row);
  });
}

function renderQueueIfOpen() {
  const panel = $("queuePanel");
  if (panel && !panel.hidden && panel.classList.contains("queue-sheet-open")) renderQueue();
}

function polarbSetNewQueue(track, related = []) {
  const unique = [];
  const seen = new Set([track.id]);
  for (const item of related) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  polarbQueueSeed = [track, ...unique];
  const next = polarbQueueMode === "normal" ? unique
    : polarbShuffle(unique);
  playlist = [track, ...next];
  currentIndex = 0;
  renderQueueIfOpen();
}

async function polarbLoadRelated(track) {
  const request = ++polarbRelatedRequest;
  try {
    const related = await innerTubeRelated(track.id);
    if (request !== polarbRelatedRequest || playlist[currentIndex]?.id !== track.id) return;
    polarbSetNewQueue(track, related);
  } catch (error) {
    if (request === polarbRelatedRequest && playlist[currentIndex]?.id === track.id) {
      polarbSetNewQueue(track, []);
      toast("Related queue is unavailable for this track.");
    }
  }
}

function playSong(track) {
  polarbPreviousTracks = [];
  polarbSetNewQueue(track, []);
  startTrack(track);
  polarbLoadRelated(track);
}

function playArtistSong(track) {
  playSong(track);
}

function playVideo(track) {
  playSong(track);
}

function playPlaylist(pl) {
  const tracks = (pl.tracks || []).slice();
  if (!tracks.length) {
    toast("This playlist is empty.");
    return;
  }
  polarbRelatedRequest++;
  polarbPreviousTracks = [];
  polarbQueueSeed = tracks.slice();
  playlist = polarbQueueMode === "normal" ? tracks : [tracks[0], ...polarbShuffle(tracks.slice(1))];
  currentIndex = 0;
  startTrack(playlist[0]);
  renderQueueIfOpen();
}

function playPlaylistTrack(track) {
  const pl = playlists.find(item => item.tracks?.some(song => song.id === track.id));
  if (!pl) {
    playSong(track);
    return;
  }
  const index = pl.tracks.findIndex(item => item.id === track.id);
  const tracks = pl.tracks.slice(index);
  polarbRelatedRequest++;
  polarbPreviousTracks = [];
  polarbQueueSeed = tracks.slice();
  playlist = polarbQueueMode === "normal" ? tracks : [tracks[0], ...polarbShuffle(tracks.slice(1))];
  currentIndex = 0;
  startTrack(playlist[0]);
  renderQueueIfOpen();
}

function nextSong() {
  if (!playlist.length) return;
  const nextIndex = currentIndex + 1;
  if (nextIndex >= playlist.length) {
    toast("You've reached the end of this queue.");
    return;
  }
  const current = playlist[currentIndex];
  const next = playlist[nextIndex];
  const remaining = playlist.slice(nextIndex + 1);
  polarbPreviousTracks.push(current);
  if (polarbQueueMode === "shuffle-song") {
    playlist = [next, ...polarbShuffle(remaining)];
    currentIndex = 0;
  } else {
    currentIndex = nextIndex;
    if (polarbQueueMode === "shuffle" && remaining.length > 1) {
      playlist = [...playlist.slice(0, currentIndex + 1), ...polarbShuffle(remaining)];
    }
  }
  startTrack(playlist[currentIndex]);
  renderQueueIfOpen();
}

function previousSong() {
  if (playerReady && player.getCurrentTime() > 3) {
    player.seekTo(0, true);
    return;
  }
  const previous = polarbPreviousTracks.pop();
  if (previous) {
    playlist = [previous, ...playlist.slice(currentIndex + 1)];
    currentIndex = 0;
    startTrack(previous);
    renderQueueIfOpen();
    return;
  }
  if (currentIndex > 0) {
    currentIndex--;
    startTrack(playlist[currentIndex]);
    renderQueueIfOpen();
  }
}

function closePlayer() {
  closeQueueSheet();
  const panel = $("expandedPlayer");
  panel.classList.remove("show", "player-dragging");
  panel.style.removeProperty("--player-drag");
  document.body.classList.remove("player-open");
}

function handleAppBack() {
  if (window.PolarBCloseDialog?.()) return true;
  if (!$("queuePanel").hidden) {
    closeQueueSheet();
    return true;
  }
  if ($("expandedPlayer").classList.contains("show")) {
    closePlayer();
    return true;
  }
  if (activePageId === "settingsPage") {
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
  window.PolarBCloseDialog?.();
  const state = event.state || {};
  if (!$("queuePanel").hidden) { closeQueueSheet(); return; }
  if ($("expandedPlayer").classList.contains("show")) { closePlayer(); return; }
  if (state.polarbView === "page" && state.pageId) navigate(state.pageId, true);
  else if (activePageId !== "homePage") navigate("homePage", true);
});

document.addEventListener("DOMContentLoaded", () => {
  if (!$("queuePanel").classList.contains("queue-sheet")) polarbQueueMarkup();
  document.querySelectorAll(".nav-btn").forEach(button => {
    button.addEventListener("click", () => {
      requestAnimationFrame(() => {
        if (button.dataset.page === "libraryPage") fillGrid("historyGrid", "historyEmpty", history, "song");
        if (button.dataset.page === "homePage") {
          const recent = history.slice(0, 5);
          $("continueSection").hidden = !recent.length;
          $("continueGrid").replaceChildren(...recent.map(item => makeCard(item, "song")));
          const picks = [...history, ...liked].filter((item, index, array) => array.findIndex(other => other.id === item.id) === index).slice(0, 10);
          $("quickGrid").replaceChildren(...picks.map(item => makeCard(item, "song")));
          $("quickEmpty").hidden = picks.length > 0;
        }
      });
    });
  });
});
