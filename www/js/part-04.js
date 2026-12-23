/* =========================================
   YOUTUBE MUSIC INNERTUBE CLIENT
   ========================================= */

const INNERTUBE_BASE = "https://music.youtube.com/youtubei/v1/";
const INNERTUBE_CLIENT = {
  clientName: "WEB_REMIX",
  clientVersion: "1.20241210.01.00",
  hl: "en",
  gl: "US"
};
const INNERTUBE_HEADERS = {
  "Content-Type": "application/json",
  "Accept": "application/json",
  "X-Goog-Api-Key": "AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30",
  "X-YouTube-Client-Name": "67",
  "X-YouTube-Client-Version": INNERTUBE_CLIENT.clientVersion
};
const INNERTUBE_FILTERS = {
  songs: "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D",
  videos: "EgWKAQIQAWoKEAkQChAFEAMQBA%3D%3D",
  artists: "EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D"
};

async function innerTubeRequest(endpoint, payload = {}, timeout = 15000) {
  const url = INNERTUBE_BASE + endpoint + "?prettyPrint=false";
  const body = JSON.stringify({ context: { client: INNERTUBE_CLIENT }, ...payload });
  const nativeHttp = window.Capacitor?.Plugins?.CapacitorHttp;

  if (nativeHttp?.request) {
    let result;
    try {
      result = await nativeHttp.request({
        url,
        method: "POST",
        headers: INNERTUBE_HEADERS,
        data: body,
        connectTimeout: timeout,
        readTimeout: timeout
      });
    } catch {
      throw new Error("YouTube Music is unreachable. Check your connection and try again.");
    }
    if (!result || result.status < 200 || result.status >= 300) {
      throw new Error("YouTube Music returned HTTP " + (result?.status || "error") + ".");
    }
    let data = result.data;
    if (data == null || data === "") throw new Error("YouTube Music returned an empty response.");
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch { throw new Error("YouTube Music returned an invalid response."); }
    }
    if (!data || typeof data !== "object") throw new Error("YouTube Music returned an empty response.");
    return data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: INNERTUBE_HEADERS,
      body,
      signal: controller.signal
    });
    if (!response.ok) throw new Error("YouTube Music returned HTTP " + response.status + ".");
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Music request timed out. Try again.");
    if (error?.name === "TypeError") {
      throw new Error("Direct YouTube Music requests need the Android app. Browser previews are blocked by CORS.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function innerTubeSearch(query, filter = "songs", timeout = 15000) {
  const params = INNERTUBE_FILTERS[filter] || INNERTUBE_FILTERS.songs;
  const data = await innerTubeRequest("search", { query: String(query || ""), params }, timeout);
  const seen = new Set();
  return parseInnerTube(data).filter(track => {
    if (!track.id || seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}

async function innerTubeSearchArtists(query, timeout = 15000) {
  const data = await innerTubeRequest("search", { query: String(query || ""), params: INNERTUBE_FILTERS.artists }, timeout);
  const artists = [];
  const seen = new Set();
  for (const item of collectRenderers(data, "musicResponsiveListItemRenderer")) {
    const name = textOf(item.flexColumns?.[0]);
    const browseId = item.navigationEndpoint?.browseEndpoint?.browseId
      || item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || "";
    if (!name || !browseId.startsWith("UC") || seen.has(browseId)) continue;
    seen.add(browseId);
    artists.push({ name, browseId, subtitle: textOf(item.flexColumns?.[1]), thumb: getThumbnail(item) });
  }
  return artists;
}

async function innerTubeFindArtist(name, timeout = 15000) {
  const artists = await innerTubeSearchArtists(name, timeout);
  if (!artists.length) return null;
  const target = normalizeText(name);
  return artists.find(artist => normalizeText(artist.name) === target) || artists[0];
}

function parseTwoRowItem(item) {
  const browse = item?.navigationEndpoint?.browseEndpoint;
  return {
    title: runsText(item?.title),
    subtitle: runsText(item?.subtitle),
    browseId: browse?.browseId || "",
    videoId: item?.navigationEndpoint?.watchEndpoint?.videoId || "",
    pageType: browse?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || "",
    thumb: bestThumbnail(item?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails)
  };
}

function parseArtistBrowse(data, browseId, fallbackName = "") {
  const immersive = collectRenderers(data, "musicImmersiveHeaderRenderer")[0] || null;
  const micro = data?.microformat?.microformatDataRenderer || null;
  const name = runsText(immersive?.title) || micro?.title || fallbackName || "Artist";
  const description = runsText(immersive?.description) || micro?.description || "";
  const subscribers = runsText(immersive?.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText)
    || runsText(immersive?.subscriptionButton?.subscribeButtonRenderer?.longSubscriberCountText);
  const monthly = runsText(immersive?.monthlyListenerCount);
  const subscriberCountText = [subscribers ? subscribers + " subscribers" : "", monthly].filter(Boolean).join(" · ");
  const avatar = bestThumbnail(micro?.thumbnail?.thumbnails);
  const banner = bestThumbnail(immersive?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails);

  const shelves = collectRenderers(data, "musicShelfRenderer");
  const topSongs = shelves.find(shelf => /top songs|popular/i.test(runsText(shelf.title))) || shelves[0];
  const seenSongs = new Set();
  const songs = (topSongs?.contents || [])
    .map(content => content?.musicResponsiveListItemRenderer)
    .filter(Boolean)
    .map(parseMusicItem)
    .filter(track => {
      if (!track || seenSongs.has(track.id)) return false;
      seenSongs.add(track.id);
      return true;
    });

  const carousels = collectRenderers(data, "musicCarouselShelfRenderer").map(shelf => ({
    title: runsText(shelf.header?.musicCarouselShelfBasicHeaderRenderer?.title),
    items: (shelf.contents || [])
      .map(content => content?.musicTwoRowItemRenderer)
      .filter(Boolean)
      .map(parseTwoRowItem)
      .filter(item => item.title)
  }));

  const section = pattern => carousels.filter(carousel => pattern.test(carousel.title)).flatMap(carousel => carousel.items);
  const toRelease = item => ({
    title: item.title,
    subtitleText: item.subtitle,
    browseId: item.browseId,
    url: item.browseId ? "https://music.youtube.com/browse/" + encodeURIComponent(item.browseId) : "",
    thumb: item.thumb
  });

  const seenVideos = new Set();
  const videos = section(/^(videos|live performances)$/i)
    .filter(item => item.videoId && !seenVideos.has(item.videoId))
    .map(item => {
      seenVideos.add(item.videoId);
      const seconds = parseDuration(item.subtitle);
      return {
        id: item.videoId,
        title: item.title,
        artist: name,
        artists: [{ name, browseId }],
        thumb: item.thumb,
        fallbackThumb: `https://i.ytimg.com/vi/${encodeURIComponent(item.videoId)}/maxresdefault.jpg`,
        duration: seconds,
        durationText: seconds ? formatTime(seconds) : "",
        metadata: item.subtitle
      };
    });

  const relatedArtists = section(/fans might also like|related|similar/i)
    .filter(item => item.browseId.startsWith("UC"))
    .map(item => ({ name: item.title, browseId: item.browseId, thumb: item.thumb }));

  return {
    artist: { name, browseId, description, avatar, banner, subscriberCountText, profileAvailable: true },
    songs,
    videos,
    albums: section(/^albums$/i).map(toRelease),
    singles: section(/^singles/i).map(toRelease),
    relatedArtists
  };
}

async function innerTubeArtistBrowse(browseId, timeout = 12000) {
  const data = await innerTubeRequest("browse", { browseId }, timeout);
  return parseArtistBrowse(data, browseId);
}

async function innerTubeRelated(videoId, timeout = 15000) {
  const data = await innerTubeRequest("next", { videoId, playlistId: "RDAMVM" + videoId }, timeout);
  const tracks = [];
  const seen = new Set([videoId]);
  for (const item of collectRenderers(data, "playlistPanelVideoRenderer")) {
    const id = item.videoId || "";
    const title = runsText(item.title);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const runs = item.longBylineText?.runs || [];
    const artists = [];
    for (const run of runs) {
      const artistName = String(run?.text || "").trim();
      const artistBrowseId = run?.navigationEndpoint?.browseEndpoint?.browseId || "";
      if (!artistName || !artistBrowseId.startsWith("UC") || artists.some(artist => artist.browseId === artistBrowseId)) continue;
      artists.push({ name: artistName, browseId: artistBrowseId });
    }
    const artist = artists.length ? artists.map(item => item.name).join(", ") : String(runs[0]?.text || "").trim() || "Unknown artist";
    const seconds = parseDuration(runsText(item.lengthText));
    tracks.push({
      id,
      title,
      artist,
      artists,
      thumb: getThumbnail(item),
      fallbackThumb: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`,
      duration: seconds,
      durationText: seconds ? formatTime(seconds) : "",
      metadata: runs.map(run => run.text || "").join("")
    });
  }
  return tracks;
}

async function innerTubeEngineStatus(timeout = 8000) {
  await innerTubeRequest("visitor_id", {}, timeout);
  return true;
}
