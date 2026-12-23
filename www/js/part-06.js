/* =========================================
   MUSIC CARDS
   ========================================= */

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

function polarbSyncPlayingCards(track = playlist[currentIndex]) {
  const currentId = track?.id || "";
  document.querySelectorAll(".music-card[data-track-id]").forEach(card => {
    const playing = !!currentId && card.dataset.trackId === currentId;
    card.classList.toggle("playing", playing);
    if (playing) card.setAttribute("aria-current", "true");
    else card.removeAttribute("aria-current");
  });
}

function fillGrid(gridId, emptyId, items, type) {
  const grid = $(gridId);
  grid.replaceChildren();
  $(emptyId).hidden = items.length > 0;
  items.forEach(track => grid.appendChild(makeCard(track, type)));
}

/* =========================================
   RENDERING
   ========================================= */

function renderAll() {
  fillGrid("songsGrid", "songsEmpty", songs, "song");
  fillGrid("videosGrid", "videosEmpty", videos, "video");
  fillGrid("libraryGrid", "libraryEmpty", liked, "song");
  fillGrid("historyGrid", "historyEmpty", history, "song");

  $("songsCount").textContent = songs.length + " tracks";
  $("videosCount").textContent = videos.length + " videos";
  $("libraryCount").textContent = liked.length + " tracks";

  const recent = history.slice(0, 5);
  $("continueSection").hidden = !recent.length;
  $("continueGrid").replaceChildren();
  recent.forEach(track => $("continueGrid").appendChild(makeCard(track, "song")));

  const picks = [...history, ...liked]
    .filter((track, index, array) => array.findIndex(item => item.id === track.id) === index)
    .slice(0, 10);
  $("quickGrid").replaceChildren();
  $("quickEmpty").hidden = picks.length > 0;
  picks.forEach(track => $("quickGrid").appendChild(makeCard(track, "song")));

  $("playlistSection").hidden = !playlists.length;
  renderPlaylists();
}

function renderPlaylists() {
  const grid = $("playlistGrid");
  grid.replaceChildren();
  playlists.forEach(pl => {
    const card = document.createElement("article");
    card.className = "music-card";
    const art = document.createElement("div");
    art.className = "art";
    const img = document.createElement("img");
    img.alt = "";
    if (pl.tracks?.[0]) bindArtwork(img, pl.tracks[0]);
    else img.src = FALLBACK_ART;
    art.append(img);

    const name = document.createElement("div");
    name.className = "track-name";
    name.textContent = pl.name;
    const count = document.createElement("div");
    count.className = "track-artist";
    count.textContent = (pl.tracks?.length || 0) + " tracks";
    card.append(art, name, count);
    card.addEventListener("click", () => playPlaylist(pl));
    grid.appendChild(card);
  });
}
