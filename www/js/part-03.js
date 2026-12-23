/* =========================================
   INNERTUBE RESPONSE PARSER
   ========================================= */

function textOf(column) {
  return column?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
    ?.map(run => run.text || "").join("").trim() || "";
}

function runsText(value) {
  if (typeof value === "string") return value.trim();
  if (!value) return "";
  if (typeof value.simpleText === "string") return value.simpleText.trim();
  return (value.runs || []).map(run => run.text || "").join("").trim();
}

function collectRenderers(node, key, limit = 240) {
  const found = [];
  const walk = current => {
    if (!current || typeof current !== "object" || found.length >= limit) return;
    if (current[key]) found.push(current[key]);
    for (const value of Array.isArray(current) ? current : Object.values(current)) {
      if (value && typeof value === "object") walk(value);
    }
  };
  walk(node);
  return found;
}

function bestThumbnail(thumbnails) {
  const list = (Array.isArray(thumbnails) ? thumbnails : []).filter(item => item?.url);
  list.sort((a, b) => ((Number(b.width) || 0) * (Number(b.height) || 0)) - ((Number(a.width) || 0) * (Number(a.height) || 0)));
  return list[0]?.url || "";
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

function parseInnerTube(data) {
  const found = [];
  const seen = new Set();
  for (const item of collectRenderers(data, "musicResponsiveListItemRenderer")) {
    const track = parseMusicItem(item);
    if (track && !seen.has(track.id)) { seen.add(track.id); found.push(track); }
  }
  return found;
}
