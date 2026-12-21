/* =========================================
   SEARCH UI
   ========================================= */

function switchResultTab(tab) {
  activeResultTab = tab;
  document.querySelectorAll("[data-filter]").forEach(button => {
    const selected = button.dataset.filter === tab;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  $("songResults").hidden = tab === "videos";
  $("videoResults").hidden = tab === "songs";
}

function setLoading(on) {
  $("searchLoading").hidden = !on;
  if (on) {
    $("songsEmpty").hidden = false;
    $("videosEmpty").hidden = false;
    $("songsEmpty").textContent = "Searching YouTube Music…";
    $("videosEmpty").textContent = "Searching YouTube Music…";
    $("songsCount").textContent = "…";
    $("videosCount").textContent = "…";
  }
}

async function searchMusic() {
  const query = $("searchInput").value.trim();
  if (!query) { toast("Type a song or artist first."); return; }
  const requestId = ++searchSequence;
  navigate("searchPage");
  $("searchCaption").textContent = `Searching for “${query}”`;
  switchResultTab("songs");
  setLoading(true);
  setApiStatus("Searching…");

  try {
    const [songResult, videoResult] = await Promise.allSettled([
      innerTubeSearch(query, "songs"),
      innerTubeSearch(query, "videos")
    ]);
    if (requestId !== searchSequence) return;
    if (songResult.status === "rejected" && videoResult.status === "rejected") throw songResult.reason;

    const rawSongs = songResult.status === "fulfilled" ? rankResults(songResult.value, query) : [];
    const rawVideos = videoResult.status === "fulfilled" ? rankResults(videoResult.value, query) : [];
    const readyArtwork = await prepareSearchArtwork([...rawSongs, ...rawVideos], requestId);
    if (requestId !== searchSequence) return;
    songs = readyArtwork.slice(0, rawSongs.length);
    searchBaseSongs = songs.slice();
    songSortMode = "relevance";
    videos = readyArtwork.slice(rawSongs.length);
    setLoading(false);
    renderAll();

    $("songsSubtitle").textContent = songResult.status === "fulfilled"
      ? "Ranked by song and artist relevance" : "Songs request failed";
    $("videosSubtitle").textContent = videoResult.status === "fulfilled"
      ? "Music videos and performances" : "Videos request failed";
    $("searchCaption").textContent = `${songs.length} songs · ${videos.length} videos for “${query}”`;
    setApiStatus(`Connected · ${songs.length} songs · ${videos.length} videos`, true);

    if (songResult.status === "rejected" || videoResult.status === "rejected") {
      toast("One search filter failed. Showing available results.");
    } else if (!songs.length && !videos.length) {
      toast("No relevant results found.");
    }
  } catch (error) {
    if (requestId !== searchSequence) return;
    setLoading(false);
    songs = [];
    videos = [];
    renderAll();
    $("songsEmpty").textContent = error.message;
    $("videosEmpty").textContent = "Check your connection or try again.";
    setApiStatus("Search failed");
    toast(error.message);
    console.error("PolarB search error:", error);
  }
}

function toggleSongFilter() {
  const menu = $("songFilterMenu");
  const opening = menu.hidden;
  menu.hidden = !opening;
  $("songFilterButton").setAttribute("aria-expanded", String(opening));
}
function setSongSort(mode) {
  songSortMode = mode;
  const base = searchBaseSongs.slice();
  const likedIds = new Set(liked.map(track => track.id));
  const historyIds = new Set(history.map(track => track.id));
  const score = track => {
    const plays = Number(playCounts[track.id]) || 0;
    const like = likedIds.has(track.id) ? 1 : 0;
    return (plays + Number(historyIds.has(track.id))) * 3 + like * 8 + (Number(track._score) || 0) / 100;
  };
  if (mode === "popular") songs = base.sort((a,b) => score(b)-score(a));
  else if (mode === "liked") songs = base.sort((a,b) => Number(likedIds.has(b.id))-Number(likedIds.has(a.id)) || score(b)-score(a));
  else if (mode === "listened") songs = base.sort((a,b) => ((Number(playCounts[b.id])||0)+Number(historyIds.has(b.id)))-((Number(playCounts[a.id])||0)+Number(historyIds.has(a.id))) || score(b)-score(a));
  else if (mode === "artist") songs = base.sort((a,b) => a.artist.localeCompare(b.artist));
  else songs = base;
  document.querySelectorAll("[data-sort]").forEach(button => button.classList.toggle("active", button.dataset.sort === mode));
  $("songFilterMenu").hidden = true;
  $("songFilterButton").setAttribute("aria-expanded", "false");
  fillGrid("songsGrid", "songsEmpty", songs, "song");
}
document.addEventListener("click", event => {
  const wrap = $("songFilterButton")?.closest(".filter-wrap");
  if (wrap && !wrap.contains(event.target)) {
    $("songFilterMenu").hidden = true;
    $("songFilterButton").setAttribute("aria-expanded", "false");
  }
});

async function openArtistPage(name, sourceTrack = null) {
  const artist = String(name || "").trim();
  if (!artist || artist === "Unknown artist") return;
  const request = ++artistSequence;
  artistReturnPage = activePageId === "artistPage" ? artistReturnPage : activePageId;
  navigate("artistPage");
  $("artistName").textContent = artist;
  $("artistBio").textContent = "Finding songs and videos for this artist…";
  $("artistYoutubeLink").href = "https://www.youtube.com/results?search_query=" + encodeURIComponent(artist);
  $("artistAvatar").classList.remove("artwork-ready");
  if (sourceTrack) bindArtwork($("artistAvatar"), sourceTrack, false);
  else { $("artistAvatar").src = FALLBACK_ART; $("artistAvatar").classList.add("artwork-ready"); }
  $("artistSongsGrid").replaceChildren();
  $("artistVideosGrid").replaceChildren();
  $("artistSongsEmpty").hidden = false;
  $("artistVideosEmpty").hidden = false;
  $("artistSongsEmpty").textContent = "Loading artist songs…";
  $("artistVideosEmpty").textContent = "Loading artist videos…";
  try {
    const [songResult, videoResult] = await Promise.allSettled([
      innerTubeSearch(artist, "songs"),
      innerTubeSearch(artist, "videos")
    ]);
    if (request !== artistSequence) return;
    const foundSongs = songResult.status === "fulfilled" ? rankResults(songResult.value, artist).slice(0, 20) : [];
    const foundVideos = videoResult.status === "fulfilled" ? rankResults(videoResult.value, artist).slice(0, 12) : [];
    artistTracks = foundSongs;
    if (!sourceTrack && foundSongs[0]) bindArtwork($("artistAvatar"), foundSongs[0], false);
    fillGrid("artistSongsGrid", "artistSongsEmpty", foundSongs, "artistSong");
    fillGrid("artistVideosGrid", "artistVideosEmpty", foundVideos, "video");
    $("artistBio").textContent = "Artist discovery · " + foundSongs.length + " tracks · " + foundVideos.length + " videos. Verified biography and profile-photo metadata are not exposed by the current Worker yet.";
  } catch (error) {
    if (request !== artistSequence) return;
    $("artistBio").textContent = "Could not load this artist. Check your connection and try again.";
    $("artistSongsEmpty").textContent = error.message;
    $("artistVideosEmpty").textContent = "Artist videos unavailable.";
  }
}

let activePageId = "homePage";

function navigate(pageId, fromBack = false) {
  if (!$(pageId)) return;
  if (!fromBack && pageId !== activePageId) {
    try { window.history.pushState({ polarbView: "page", pageId }, ""); } catch {}
  }
  activePageId = pageId;
  document.querySelectorAll(".page").forEach(page => {
    page.classList.toggle("active", page.id === pageId);
  });
  document.querySelectorAll(".nav-btn").forEach(button => {
    const selected = button.dataset.page === pageId;
    button.classList.toggle("active", selected);
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const page = $(pageId);
  if (page) page.scrollTop = 0;
}

function goToSearch() {
  navigate("searchPage");
  // Keep the keyboard closed until the user taps the search field.
}

$("searchForm").addEventListener("submit", event => {
  event.preventDefault();
  searchMusic();
});
