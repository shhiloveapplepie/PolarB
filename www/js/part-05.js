/* =========================================
   SEARCH FILTER AND RANKING
   ========================================= */

const FILTER_VARIANT_GROUPS = [
  ["speed up", "sped up"], ["slowed reverb", "slowed"], ["nightcore"],
  ["remix"], ["karaoke"], ["instrumental"], ["8d audio"], ["cover"],
  ["live"], ["acoustic"], ["piano version"], ["lyrics"],
  ["official audio"], ["official video"]
];

const FILTER_NOISE = [
  "reaction", "reaction video", "fanmade", "mashup", "tutorial", "how to", "gameplay"
];

function rankResults(items, query) {
  const q = normalizeText(query);
  if (!q || !items.length) return items;
  const queryWords = q.split(" ").filter(Boolean);

  const requestedVariantGroups = FILTER_VARIANT_GROUPS.filter(group =>
    group.some(variant => containsPhrase(q, normalizeText(variant)))
  );
  const requestedNoise = FILTER_NOISE.filter(word =>
    containsPhrase(q, normalizeText(word))
  );

  const ranked = items.map((item, index) => {
    const title = normalizeText(item.title);
    const artist = normalizeText(item.artist);
    const metadata = normalizeText(item.metadata || "");
    const fullText = normalizeText(item.title + " " + item.artist + " " + (item.metadata || ""));
    const titleWords = title.split(" ");
    const artistWords = artist.split(" ");
    const matchedTitleWords = queryWords.filter(word => titleWords.includes(word));
    const matchedArtistWords = queryWords.filter(word => artistWords.includes(word));
    const matchedAllWords = queryWords.filter(word => fullText.includes(word));
    let score = 0;

    if (title === q) score += 150;
    else if (containsPhrase(title, q)) score += 110;
    else if (title.startsWith(q)) score += 90;
    score += matchedTitleWords.length * 20;

    if (artist === q) score += 120;
    else if (containsPhrase(artist, q)) score += 100;
    score += matchedArtistWords.length * 18;
    score += matchedAllWords.length * 8;
    if (containsPhrase(fullText, q)) score += 35;

    for (const group of requestedVariantGroups) {
      if (group.some(variant => containsPhrase(fullText, normalizeText(variant)))) score += 55;
    }
    for (const group of FILTER_VARIANT_GROUPS) {
      const requested = requestedVariantGroups.includes(group);
      if (!requested && group.some(variant => containsPhrase(fullText, normalizeText(variant)))) score -= 30;
    }
    for (const noise of FILTER_NOISE) {
      if (!requestedNoise.includes(noise) && containsPhrase(fullText, normalizeText(noise))) score -= 55;
    }
    if (metadata.includes(q)) score += 15;
    if (!item.duration) score -= 3;
    return { ...item, _score: score, _index: index };
  });

  const filtered = ranked.filter(item => {
    const title = normalizeText(item.title);
    const artist = normalizeText(item.artist);
    const fullText = normalizeText(item.title + " " + item.artist + " " + (item.metadata || ""));
    const hasTitleMatch = queryWords.some(word => title.includes(word));
    const hasArtistMatch = queryWords.some(word => artist.includes(word));
    const hasFullMatch = queryWords.some(word => fullText.includes(word));
    return hasFullMatch && (hasTitleMatch || hasArtistMatch || item._score >= 15);
  });

  return filtered.sort((a, b) => b._score - a._score || a._index - b._index);
}

/* =========================================
   ARTWORK
   ========================================= */

const artworkLoadCache = new Map();

function artworkCandidates(track) {
  if (track?.thumb === FALLBACK_ART || track?.fallbackThumb === FALLBACK_ART) return [FALLBACK_ART];
  const values = [];
  const upgrade = value => {
    const url = safeImage(value);
    if (!url || url === FALLBACK_ART) return "";
    return typeof polarbUpgradeImage === "function" ? polarbUpgradeImage(url, 1280) : url;
  };
  // Prefer full-size YouTube thumbnails before small API-provided previews.
  if (track?.id) values.push(
    "https://i.ytimg.com/vi/" + encodeURIComponent(track.id) + "/maxresdefault.jpg",
    upgrade(track?.thumb),
    upgrade(track?.fallbackThumb),
    "https://i.ytimg.com/vi/" + encodeURIComponent(track.id) + "/sddefault.jpg",
    "https://i.ytimg.com/vi/" + encodeURIComponent(track.id) + "/hqdefault.jpg"
  );
  else values.push(upgrade(track?.thumb), upgrade(track?.fallbackThumb));
  return [...new Set(values.filter(url => url && url !== FALLBACK_ART))];
}

function testArtwork(url, timeout = 6500) {
  if (!url) return Promise.resolve(false);
  if (artworkLoadCache.has(url)) return artworkLoadCache.get(url);
  const promise = new Promise(resolve => {
    const image = new Image();
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeout);
    image.onload = async () => {
      try { if (image.decode) await image.decode(); } catch {}
      finish(image.naturalWidth > 24 && image.naturalHeight > 24);
    };
    image.onerror = () => finish(false);
    image.src = url;
  });
  artworkLoadCache.set(url, promise);
  promise.then(ok => { if (!ok && artworkLoadCache.get(url) === promise) artworkLoadCache.delete(url); });
  return promise;
}

async function resolveArtwork(track) {
  for (const url of artworkCandidates(track)) {
    if (await testArtwork(url)) return url;
  }
  return FALLBACK_ART;
}

async function prepareSearchArtwork(items, requestId) {
  let completed = 0;
  const total = items.length;
  const results = await Promise.all(items.map(async track => {
    const artwork = await resolveArtwork(track);
    completed++;
    if (requestId === searchSequence) {
      $("searchCaption").textContent = `Loading artwork · ${completed}/${total}`;
    }
    return { ...track, thumb: artwork, fallbackThumb: artwork };
  }));
  return results;
}

function bindArtwork(img, track, preserveCurrent = false, onReady = null) {
  const candidates = [...artworkCandidates(track), FALLBACK_ART];
  const requestId = Number(img.dataset.artworkRequest || 0) + 1;
  img.dataset.artworkRequest = String(requestId);
  img.loading = preserveCurrent ? "eager" : "lazy";
  img.decoding = "async";
  img.alt = "";
  if (!img.getAttribute("src")) img.src = FALLBACK_ART;
  const hadArtwork = img.classList.contains("artwork-ready");
  img.onerror = null;

  let index = 0;
  const tryCandidate = () => {
    if (img.dataset.artworkRequest !== String(requestId)) return;
    if (index >= candidates.length) {
      img.src = FALLBACK_ART;
      img.classList.add("artwork-ready", "artwork-failed");
      onReady?.(FALLBACK_ART, false);
      return;
    }
    const url = candidates[index++];
    const loader = new Image();
    loader.decoding = "async";
    let settled = false;
    const timer = setTimeout(() => finish(false), 5200);
    const finish = async ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) {
        try { if (loader.decode) await loader.decode(); } catch {}
      }
      if (img.dataset.artworkRequest !== String(requestId)) return;
      if (ok && loader.naturalWidth > 24 && loader.naturalHeight > 24) {
        img.src = loader.src;
        img.classList.add("artwork-ready");
        img.classList.remove("artwork-failed");
        onReady?.(loader.src, true);
      } else {
        tryCandidate();
      }
    };
    loader.onload = () => finish(true);
    loader.onerror = () => finish(false);
    loader.src = url;
  };

  // Never clear the visible cover during rapid track changes. A timed candidate
  // fallback prevents a stalled image request from leaving the old cover forever.
  if (!preserveCurrent || !hadArtwork) img.classList.remove("artwork-failed");
  tryCandidate();
}

function isCurrent(track) {
  return !!track && playlist[currentIndex]?.id === track.id;
}
