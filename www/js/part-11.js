/* =========================================
   POLARB APP INTEGRATION — artist links, related queue, queue sheet
   ========================================= */
let polarbQueueMode = localStorage.getItem("polarb_queue_mode") || "normal";
let polarbRelatedRequest = 0;
let polarbQueueDrag = null;
let polarbQueueCloseTimer = 0;
let polarbQueueSeed = [];
let polarbPreviousTracks = [];
const polarbArtistCache = new Map();
const POLARB_ARTIST_CACHE_TTL = 300000;
function polarbImageUrl(value, targetSize = 640) {
  if (typeof value === "string") return polarbUpgradeImage(safeImage(value), targetSize);
  if (!value || typeof value !== "object") return "";
  const direct = value.url || value.src || value.thumbnail?.url || value.thumbnail?.thumbnails?.at?.(-1)?.url;
  if (direct) return polarbUpgradeImage(safeImage(direct), targetSize);
  const list = Array.isArray(value) ? value : (value.thumbnails || value.avatar?.thumbnails || value.thumbnail?.thumbnails || []);
  const best = Array.isArray(list) ? list.filter(item => item?.url).sort((a,b)=>((b.width||0)*(b.height||0))-((a.width||0)*(a.height||0)))[0] : null;
  return best?.url ? polarbUpgradeImage(safeImage(best.url), targetSize) : "";
}
function polarbUpgradeImage(url, size = 640) {
  if (!url || !/^https?:/i.test(url)) return url;
  return url.replace(/=w\d+-h\d+[^?#]*/i, "=s" + size + "-c-k-c0x00ffffff-no-rj");
}
const polarbNormalizeArtist = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function polarbArtistMatches(track, name, browseId) {
  const artists = Array.isArray(track?.artists) ? track.artists : [];
  if (browseId) {
    const identified = artists.filter(item => item?.browseId);
    if (identified.length) return identified.some(item => item.browseId === browseId);
  }
  const target = polarbNormalizeArtist(name);
  if (!target) return false;
  if (artists.length) return artists.some(item => polarbNormalizeArtist(item.name) === target);
  return String(track?.artist || track?.metadata || "").split(/\s[,·•&]\s|\s+and\s+/i).map(polarbNormalizeArtist).includes(target);
}

const polarbShuffle = list => {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

function polarbTrack(item) {
  if (!item) return null;
  const id = item.videoId || item.id;
  if (!id) return null;
  const seconds = parseDuration(item.duration || item.durationText || "");
  const artists = Array.isArray(item.artists) ? item.artists.filter(a => a?.name) : [];
  const artist = item.artistText || artists.map(a => a.name).join(", ") || item.artist || "Unknown artist";
  const thumbnail = typeof item.thumbnail === "string" ? item.thumbnail : item.thumbnail?.url || "";
  return {
    id, title: item.title || "Unknown title", artist, artists,
    thumb: thumbnail,
    fallbackThumb: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
    duration: seconds, durationText: seconds ? formatTime(seconds) : "",
    metadata: artist, playsText: item.playsText || null
  };
}

function polarbWorker(path, payload, timeout = 16000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  return fetch(new URL(path, WORKER_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(payload),
    signal: controller.signal
  }).then(async response => {
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.detail || data.error || "PolarB Worker request failed");
    return data;
  }).finally(() => clearTimeout(timer));
}

function parseMusicItem(item) {
  const columns = item?.flexColumns || [];
  const title = textOf(columns[0]);
  const metadata = textOf(columns[1]);
  const extra = textOf(columns[2]);
  const id = getVideoId(item);
  if (!id || !title) return null;
  const runs = columns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const artists = [];
  const seen = new Set();
  for (const run of runs) {
    const name = String(run?.text || "").trim();
    const browseId = run?.navigationEndpoint?.browseEndpoint?.browseId || "";
    if (!name || !browseId.startsWith("UC") || seen.has(browseId)) continue;
    seen.add(browseId);
    artists.push({ name, browseId });
  }
  const parts = metadata.split(/\s[•·]\s/).map(value => value.trim()).filter(Boolean);
  const artist = artists.length ? artists.map(a => a.name).join(", ") : parts[0] || "Unknown artist";
  const duration = parseDuration(metadata + " " + extra);
  const musicVideoType = item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
    ?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
    ?.watchEndpointMusicConfig?.musicVideoType || "";
  return {
    id, title, artist, artists, thumb: getThumbnail(item),
    fallbackThumb: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`,
    duration, durationText: duration ? formatTime(duration) : "",
    musicVideoType, metadata
  };
}

function polarbArtistLinks(container, track, className = "artist-link") {
  container.replaceChildren();
  const artists = track?.artists?.length ? track.artists : [{ name: track?.artist || "Unknown artist", browseId: "" }];
  artists.forEach((artist, index) => {
    if (index) container.append(document.createTextNode(", "));
    const link = document.createElement("button");
    link.type = "button";
    link.className = className;
    link.textContent = artist.name;
    link.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      openArtistPage(artist.name, track, artist.browseId || "");
    });
    container.append(link);
  });
}

function polarbSyncPlayingCards(track = playlist[currentIndex]) {
  const currentId = track?.id || "";
  document.querySelectorAll(".music-card[data-track-id]").forEach(card => {
    const playing = !!currentId && card.dataset.trackId === currentId;
    card.classList.toggle("playing", playing);
    if (playing) card.setAttribute("aria-current", "true");
    else card.removeAttribute("aria-current");
  });
}

function makeCard(track, type) {
  const card = document.createElement("article");
  card.className = "music-card" + (isCurrent(track) ? " playing" : "");
  card.dataset.trackId = track.id;
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", "Play " + track.title + " by " + track.artist);

  const art = document.createElement("div");
  art.className = "art";
  const img = document.createElement("img");
  bindArtwork(img, track);
  const mark = document.createElement("span");
  mark.className = "playing-mark";
  mark.innerHTML = '<span class="equalizer"><i></i><i></i><i></i></span> PLAYING';
  art.append(img);

  const info = document.createElement("div");
  info.className = "track-info";
  const title = document.createElement("div");
  title.className = "track-name";
  title.textContent = track.title;
  const artist = document.createElement("div");
  artist.className = "track-artist artist-links";
  polarbArtistLinks(artist, track);
  info.append(mark, title, artist);

  const play = document.createElement("span");
  play.className = "art-play";
  play.innerHTML = ICON.play;
  const time = document.createElement("div");
  time.className = "track-duration";
  time.textContent = track.duration ? formatTime(track.duration) : "Duration unavailable";
  card.append(art, info, play, time);

  const playTrack = () => {
    if (type === "playlist") playPlaylistTrack(track);
    else if (type === "video") playVideo(track);
    else playSong(track);
  };
  card.addEventListener("click", event => { if (event.target.closest("button.artist-link")) return; playTrack(); });
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      playTrack();
    }
  });
  return card;
}

function fillArtistReleaseGrid(gridId, emptyId, items, label) {
  const grid = $(gridId);
  const empty = $(emptyId);
  grid.replaceChildren();
  empty.hidden = items.length > 0;
  if (!items.length) empty.textContent = "No " + label + " found.";
  const fragment = document.createDocumentFragment();
  for (const album of items) {
    const card = document.createElement("a");
    card.className = "music-card artist-album-card";
    card.href = album.url || (album.browseId ? "https://music.youtube.com/browse/" + encodeURIComponent(album.browseId) : "https://music.youtube.com/search?q=" + encodeURIComponent(album.title || ""));
    card.target = "_blank";
    card.rel = "noopener noreferrer";
    const art = document.createElement("div");
    art.className = "art";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = "";
    img.src = polarbImageUrl(album.thumbnail) || polarbImageUrl(album.thumbnails) || FALLBACK_ART;
    img.onerror = () => { img.onerror = null; img.src = FALLBACK_ART; };
    art.append(img);
    const info = document.createElement("div");
    info.className = "track-info";
    const title = document.createElement("div");
    title.className = "track-name";
    title.textContent = album.title || "Untitled release";
    const meta = document.createElement("div");
    meta.className = "track-artist";
    meta.textContent = album.subtitleText || album.artistText || album.year || label;
    info.append(title, meta);
    card.append(art, info);
    fragment.append(card);
  }
  grid.append(fragment);
}

function fillArtistReleases(fallback) {
  const albums = Array.isArray(fallback?.albums) ? fallback.albums : [];
  const singles = Array.isArray(fallback?.singles) ? fallback.singles : [];
  fillArtistReleaseGrid("artistAlbumsGrid", "artistAlbumsEmpty", albums, "albums");
  fillArtistReleaseGrid("artistSinglesGrid", "artistSinglesEmpty", singles, "singles");
}

async function fillRelatedArtists(items) {
  const grid = $("relatedArtistsGrid");
  const empty = $("relatedArtistsEmpty");
  grid.replaceChildren();
  const unique = [];
  const seen = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const id = item?.browseId || item?.id || "";
    const name = String(item?.name || item?.title || "").trim();
    if (!name || seen.has(id || name.toLowerCase())) continue;
    seen.add(id || name.toLowerCase());
    unique.push({ ...item, name, browseId: id });
  }
  empty.hidden = unique.length > 0;
  if (!unique.length) empty.textContent = "No related artists found.";
  const fragment = document.createDocumentFragment();
  for (const artist of unique) {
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
    img.src = polarbImageUrl(artist.thumbnail) || polarbImageUrl(artist.thumbnails) || FALLBACK_ART;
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
  }
  grid.append(fragment);
  const missing = unique.filter(item => !(item.thumbnail?.url || item.thumbnails?.length)).slice(0, 8);
  await Promise.allSettled(missing.map(async artist => {
    const key = artist.browseId || polarbNormalizeArtist(artist.name);
    const cached = polarbArtistCache.get(key);
    const data = cached && cached.expires > Date.now() ? cached.data : await polarbWorker("/artist", { name: artist.name, browseId: artist.browseId || "" }, 10000);
    if (!cached) polarbArtistCache.set(key, { data, expires: Date.now() + POLARB_ARTIST_CACHE_TTL });
    const best = polarbImageUrl(data?.artist?.avatar) || polarbImageUrl(data?.artist?.thumbnail) || polarbImageUrl(data?.artist?.thumbnails);
    if (best) {
      const image = [...grid.querySelectorAll(".related-artist-card")].find(node => node.querySelector(".track-name")?.textContent === artist.name)?.querySelector("img");
      if (image) image.src = best;
    }
  }));
}
async function openArtistPage(name, sourceTrack = null, browseId = "") {
  const artistName = String(name || "").trim();
  if (!artistName || artistName === "Unknown artist") return;
  const matchedArtist = sourceTrack?.artists?.find(a => a.name === artistName);
  browseId = browseId || matchedArtist?.browseId || "";
  const request = ++artistSequence;
  artistReturnPage = activePageId === "artistPage" ? artistReturnPage : activePageId;
  // Artist is a destination, not a layer behind the player.
  if ($("expandedPlayer")?.classList.contains("show")) closePlayer();
  navigate("artistPage");
  $("artistName").textContent = artistName;
  $("artistBio").textContent = "Loading artist profile…";
  $("artistYoutubeLink").href = browseId
    ? "https://music.youtube.com/channel/" + encodeURIComponent(browseId)
    : "https://music.youtube.com/search?q=" + encodeURIComponent(artistName);
  $("artistAvatar").src = FALLBACK_ART;
  $("artistAvatar").classList.add("artwork-ready");
  $("artistSongsGrid").replaceChildren();
  $("artistVideosGrid").replaceChildren();
  $("artistAlbumsGrid").replaceChildren();$("artistSinglesGrid").replaceChildren();$("relatedArtistsGrid").replaceChildren();
  $("artistAlbumsEmpty").hidden = false;$("artistSinglesEmpty").hidden = false;$("relatedArtistsEmpty").hidden = false;
  $("artistAlbumsEmpty").textContent = "Loading albums…";$("artistSinglesEmpty").textContent = "Loading singles…";$("relatedArtistsEmpty").textContent = "Discovering related artists…";
  $("artistSongsEmpty").hidden = false;
  $("artistVideosEmpty").hidden = false;
  $("artistSongsEmpty").textContent = "Loading artist songs…";
  $("artistVideosEmpty").textContent = "Loading artist videos…";

  try {
    const cacheKey = browseId || polarbNormalizeArtist(artistName);
    const cached = polarbArtistCache.get(cacheKey);
    const data = cached && cached.expires > Date.now() ? cached.data : await polarbWorker("/artist", { name: artistName, browseId }, 12000);
    if (!cached || cached.expires <= Date.now()) polarbArtistCache.set(cacheKey, { data, expires: Date.now() + POLARB_ARTIST_CACHE_TTL });
    if (request !== artistSequence) return;
    const profile = data.artist || {};
    const avatar = polarbImageUrl(profile.avatar) || polarbImageUrl(profile.thumbnail) || polarbImageUrl(profile.thumbnails);
    const banner = polarbImageUrl(profile.banner || profile.header || profile.background, 1920);
    const hero = document.querySelector(".artist-hero");
    if (hero && banner) {
      const bannerImage = new Image();
      bannerImage.onload = () => { if (request === artistSequence) hero.style.setProperty("--artist-banner", "url(" + JSON.stringify(banner) + ")"); };
      bannerImage.onerror = () => hero.style.removeProperty("--artist-banner");
      bannerImage.src = banner;
    } else if (hero) hero.style.removeProperty("--artist-banner");
    if (avatar) {
      const avatarImage = $("artistAvatar");
      avatarImage.onload = () => avatarImage.classList.add("artwork-ready");
      avatarImage.onerror = () => { avatarImage.onerror = null; avatarImage.src = FALLBACK_ART; avatarImage.classList.add("artwork-ready"); };
      avatarImage.src = avatar;
    } else {
      $("artistAvatar").src = FALLBACK_ART;
      $("artistAvatar").classList.add("artwork-ready");
    }
    if (profile.browseId) {
      $("artistYoutubeLink").href = "https://music.youtube.com/channel/" + encodeURIComponent(profile.browseId);
    }
    const rawSongs = (Array.isArray(data.fallback?.songs) ? data.fallback.songs : data.items?.songs || []).map(polarbTrack).filter(Boolean);
    const foundSongs = rawSongs.filter(track => polarbArtistMatches(track, artistName, profile.browseId || browseId));
    const foundVideos = (Array.isArray(data.fallback?.videos) ? data.fallback.videos : data.items?.videos || []).map(polarbTrack).filter(track => polarbArtistMatches(track, artistName, profile.browseId || browseId));
    const foundAlbums = data.fallback || {};
    artistTracks = foundSongs;
    const bio = String(profile.description || "").trim();
    $("artistBio").textContent = bio || "No artist biography is available yet.";
    $("artistBio").classList.remove("artist-bio-expanded");
    const bioToggle = $("artistBioToggle");
    if (bioToggle) {
      bioToggle.hidden = bio.length <= 220;
      bioToggle.textContent = "See more";
      bioToggle.onclick = () => {
        const expanded = $("artistBio").classList.toggle("artist-bio-expanded");
        bioToggle.textContent = expanded ? "See less" : "See more";
      };
    }
    const stats = $("artistStats");
    if (stats) stats.textContent = profile.subscriberCountText || (profile.profileAvailable ? "Artist profile" : "Artist discovery");
    if (!foundSongs.length) $("artistSongsEmpty").textContent = rawSongs.length ? "No verified tracks for this artist were returned." : "No artist songs found.";
    $("artistBio").textContent = bio || `${foundSongs.length} songs · ${foundVideos.length} videos${profile.profileAvailable ? "" : " · Search-based results"}`;
    fillGrid("artistSongsGrid", "artistSongsEmpty", foundSongs, "artistSong");
    fillGrid("artistVideosGrid", "artistVideosEmpty", foundVideos, "video");
    fillArtistReleases(foundAlbums);
    fillRelatedArtists(data.fallback?.relatedArtists||[]);
  } catch (error) {
    if (request !== artistSequence) return;
    $("artistBio").textContent = "Could not load this artist. " + error.message;
    $("artistSongsEmpty").textContent = "Artist songs unavailable.";
    $("artistVideosEmpty").textContent = "Artist videos unavailable.";
    $("artistAlbumsEmpty").textContent = "Artist albums unavailable.";$("artistSinglesEmpty").textContent = "Artist singles unavailable.";$("relatedArtistsEmpty").textContent = "Related artists unavailable.";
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
  polarbQueueMode = mode;
  localStorage.setItem("polarb_queue_mode", mode);
  const current = playlist[currentIndex];
  const upcoming = playlist.slice(currentIndex + 1);
  if (mode === "normal") {
    playlist = [current, ...polarbQueueSeed.filter(item => item.id !== current?.id)];
  } else {
    playlist = [current, ...polarbShuffle(upcoming.length ? upcoming : polarbQueueSeed.filter(item => item.id !== current?.id))];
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
  panel.innerHTML = '<div class="queue-grab-area" id="queueGrabArea" aria-label="Drag down to close"><div class="queue-grab"></div></div><div class="queue-sheet-head"><div><div class="queue-eyebrow">YOUR LISTENING SESSION</div><h2>Queue</h2><p id="queueSummary">Up next</p></div><button type="button" class="queue-close" id="queueClose" aria-label="Close queue">×</button></div><div class="queue-modes"><button type="button" data-queue-mode="normal">Normal</button><button type="button" data-queue-mode="shuffle">Shuffle</button><button type="button" data-queue-mode="shuffle-song">Shuffle-song</button></div><div class="queue-section-label">PLAYING NEXT</div><div id="queueList"></div>';
  $("queueClose").addEventListener("click", closeQueueSheet);
  const grab = $("queueGrabArea");
  const dragSurface = grab;
  const resetDrag = () => {
    polarbQueueDrag = null;
    grab.classList.remove("queue-grab-active");
    panel.classList.remove("queue-dragging");
  };
  dragSurface.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (panel.hidden || !panel.classList.contains("queue-sheet-open")) return;
    event.preventDefault();
    polarbQueueDrag = { y: event.clientY, lastY: event.clientY, pointerId: event.pointerId };
    grab.classList.add("queue-grab-active");
    panel.classList.add("queue-dragging");
    try { dragSurface.setPointerCapture(event.pointerId); } catch {}
  });
  dragSurface.addEventListener("pointermove", event => {
    if (!polarbQueueDrag || event.pointerId !== polarbQueueDrag.pointerId) return;
    event.preventDefault();
    const distance = Math.max(0, event.clientY - polarbQueueDrag.y);
    polarbQueueDrag.lastY = event.clientY;
    panel.style.setProperty("--queue-drag", distance + "px");
  });
  const end = event => {
    if (!polarbQueueDrag || (event.pointerId !== undefined && event.pointerId !== polarbQueueDrag.pointerId)) return;
    const distance = Math.max(0, (event.clientY ?? polarbQueueDrag.lastY) - polarbQueueDrag.y);
    resetDrag();
    if (distance > 90) closeQueueSheet();
    else panel.style.removeProperty("--queue-drag");
  };
  dragSurface.addEventListener("pointerup", end);
  dragSurface.addEventListener("lostpointercapture", () => {
    if (polarbQueueDrag) {
      const distance = Math.max(0, polarbQueueDrag.lastY - polarbQueueDrag.y);
      resetDrag();
      if (distance > 90) closeQueueSheet();
      else panel.style.removeProperty("--queue-drag");
    }
  });
  dragSurface.addEventListener("pointercancel", () => {
    resetDrag();
    panel.style.removeProperty("--queue-drag");
  });
  panel.querySelectorAll("[data-queue-mode]").forEach(button => {
    button.addEventListener("click", () => polarbSetQueueMode(button.dataset.queueMode));
  });
}

function closeQueueSheet() {
  const panel = $("queuePanel");
  if (panel.hidden) return;
  clearTimeout(polarbQueueCloseTimer);
  panel.classList.remove("queue-sheet-open", "queue-dragging");
  $("queueToggle").setAttribute("aria-expanded", "false");
  panel.style.removeProperty("--queue-drag");
  polarbQueueCloseTimer = setTimeout(() => {
    if (!panel.classList.contains("queue-sheet-open")) panel.hidden = true;
  }, 350);
}

function toggleQueue() {
  const panel = $("queuePanel");
  if (!panel.classList.contains("queue-sheet")) polarbQueueMarkup();
  if (!panel.hidden && panel.classList.contains("queue-sheet-open")) {
    closeQueueSheet();
    return;
  }
  clearTimeout(polarbQueueCloseTimer);
  panel.hidden = false;
  $("queueToggle").setAttribute("aria-expanded", "true");
  renderQueue();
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
      const next = playlist[index];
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
    const data = await polarbWorker("/related", { videoId: track.id, title: track.title, artist: track.artist });
    if (request !== polarbRelatedRequest || playlist[currentIndex]?.id !== track.id) return;
    const related = (data.items || []).map(polarbTrack).filter(Boolean);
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
  $("expandedPlayer").classList.remove("show");
  document.body.classList.remove("player-open");
}

function handleAppBack() {
  if (!$("queuePanel").hidden) {
    closeQueueSheet();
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
