/* =========================================
   INNERTUBE RESPONSE PARSER
   ========================================= */

function textOf(column) {
  return column?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
    ?.map(run => run.text || "").join("").trim() || "";
}

function getVideoId(item) {
  return (
    item?.playlistItemData?.videoId ||
    item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    item?.navigationEndpoint?.watchEndpoint?.videoId ||
    item?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
      ?.find(run => run.navigationEndpoint?.watchEndpoint?.videoId)
      ?.navigationEndpoint?.watchEndpoint?.videoId || ""
  );
}

function getThumbnail(item) {
  const candidates = [];
  const seen = new Set();

  function walk(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 12) return;
    if (Array.isArray(node)) {
      node.forEach(value => walk(value, depth + 1));
      return;
    }
    if (Array.isArray(node.thumbnails)) {
      for (const thumbnail of node.thumbnails) {
        if (!thumbnail?.url || seen.has(thumbnail.url)) continue;
        seen.add(thumbnail.url);
        candidates.push({
          url: thumbnail.url,
          width: Number(thumbnail.width) || 0,
          height: Number(thumbnail.height) || 0
        });
      }
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === "object") walk(value, depth + 1);
    }
  }

  walk(item);
  candidates.sort((a, b) => (b.width * b.height) - (a.width * a.height) || b.width - a.width);
  if (!candidates.length) return "";

  let url = candidates[0].url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("googleusercontent.com")) {
      parsed.pathname = parsed.pathname.replace(/=w\d+-h\d+[^/]*/, "");
      parsed.search = "";
      url = parsed.href + "=w1000-h1000-l90-rj";
    }
  } catch {}
  return url;
}

function parseMusicItem(item) {
  const columns = item.flexColumns || [];
  const title = textOf(columns[0]);
  const metadata = textOf(columns[1]);
  const extra = textOf(columns[2]);
  const id = getVideoId(item);
  const parts = metadata.split(/\s[•·]\s/).map(value => value.trim()).filter(Boolean);
  const duration = parseDuration(metadata + " " + extra);
  const artist = parts[0] || "Unknown artist";
  const musicVideoType = item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
    ?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs
    ?.watchEndpointMusicConfig?.musicVideoType || "";
  if (!id || !title) return null;
  return {
    id, title, artist, thumb: getThumbnail(item),
    fallbackThumb: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`,
    duration, durationText: duration ? formatTime(duration) : "",
    musicVideoType, metadata
  };
}

function parseInnerTube(data) {
  const found = [];
  const seen = new Set();
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.musicResponsiveListItemRenderer) {
      const track = parseMusicItem(node.musicResponsiveListItemRenderer);
      if (track && !seen.has(track.id)) { seen.add(track.id); found.push(track); }
    }
    if (Array.isArray(node)) node.forEach(walk);
    else {
      for (const [key, value] of Object.entries(node)) {
        if (key !== "musicResponsiveListItemRenderer" && value && typeof value === "object") walk(value);
      }
    }
  }
  walk(data);
  return found;
}
