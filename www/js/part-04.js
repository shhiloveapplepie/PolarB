/* =========================================
   WORKER SEARCH
   ========================================= */

/*
 Expected request:
 POST WORKER_URL/ with JSON { query, filter }

 The Worker should return InnerTube JSON.
*/

async function innerTubeSearch(query, filter) {
  const url = new URL(WORKER_SEARCH_PATH, WORKER_URL);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url.href, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query, filter }),
      signal: controller.signal
    });

    if (!response.ok) throw new Error(`Worker returned HTTP ${response.status}`);
    const data = await response.json();
    if (data.error) throw new Error(typeof data.error === "string" ? data.error : "Worker search failed");

    const payload = data.data || data.response || data.results || data;
    let tracks = Array.isArray(payload)
      ? payload.filter(item => item?.id && item?.title)
      : parseInnerTube(payload);

    const seen = new Set();
    return tracks.filter(track => {
      if (!track.id || seen.has(track.id)) return false;
      seen.add(track.id);
      return true;
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Search timed out. Try again.");
    if (error instanceof TypeError) {
      throw new Error("Failed to fetch Worker. Check Worker URL and CORS settings.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
