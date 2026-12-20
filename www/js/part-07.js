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

let activePageId = "homePage";

function navigate(pageId, fromBack = false) {
  if (!$(pageId)) return;
  if (!fromBack && pageId !== activePageId) {
    try { history.pushState({ polarbView: "page", pageId: activePageId }, ""); } catch {}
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
