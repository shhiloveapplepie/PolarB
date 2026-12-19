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

function bindArtwork(img, track, preserveCurrent = false) {
  const candidates = [];
  if (track?.thumb) candidates.push(safeImage(track.thumb));
  if (track?.fallbackThumb) candidates.push(track.fallbackThumb);
  if (track?.id) {
    candidates.push(
      `https://i.ytimg.com/vi/${encodeURIComponent(track.id)}/sddefault.jpg`,
      `https://i.ytimg.com/vi/${encodeURIComponent(track.id)}/hqdefault.jpg`
    );
  }

  const unique = [...new Set(candidates.filter(url => url && url !== FALLBACK_ART))];
  const requestId = Number(img.dataset.artworkRequest || 0) + 1;
  img.dataset.artworkRequest = String(requestId);
  img.loading = preserveCurrent ? "eager" : "lazy";
  img.decoding = "async";
  img.onerror = null;

  // Player artwork is swapped only after the new image has loaded. This keeps
  // the previous cover visible while the next one is downloading and prevents
  // stale image requests from replacing a newer track's artwork.
  if (preserveCurrent) {
    const choices = [...unique, FALLBACK_ART];
    let index = 0;
    const loadNext = () => {
      if (img.dataset.artworkRequest !== String(requestId)) return;
      const candidate = choices[index++];
      if (!candidate) return;
      const loader = new Image();
      loader.decoding = "async";
      loader.onload = () => {
        if (img.dataset.artworkRequest !== String(requestId)) return;
        img.src = loader.src;
        img.classList.add("artwork-ready");
      };
      loader.onerror = loadNext;
      loader.src = candidate;
    };
    loadNext();
    return;
  }

  let index = 0;
  img.onerror = () => {
    if (img.dataset.artworkRequest !== String(requestId)) return;
    index++;
    if (index < unique.length) img.src = unique[index];
    else { img.onerror = null; img.src = FALLBACK_ART; }
  };
  img.src = unique[0] || FALLBACK_ART;
}

function isCurrent(track) {
  return !!track && playlist[currentIndex]?.id === track.id;
}
