/* =========================================
   POLARB PLAYBACK + ARTIST + QUEUE INTEGRATION
   ========================================= */
let polarbQueueMode = localStorage.getItem("polarb_queue_mode") || "normal";
let polarbRelatedRequest = 0;
let polarbQueueDrag = null;
const polarbShuffle = list => { const out=list.slice(); for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out; };
function polarbTrack(item){
  if(!item)return null;
  const id=item.videoId||item.id;
  const duration=parseDuration(item.duration||item.durationText||"");
  return {id,title:item.title||"Unknown title",artist:item.artistText||item.artists?.map(a=>a.name).join(", ")||item.artist||"Unknown artist",artists:item.artists||[],thumb:item.thumbnail?.url||item.thumbnail||item.thumb||"",fallbackThumb:id?`https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`:"",duration,durationText:duration?formatTime(duration):"",metadata:item.artistText||item.artist||"",playsText:item.playsText||null};
}
function polarbWorker(path,payload){
  return fetch(new URL(path,"https://polarb.ayolahbisa13.workers.dev"),{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(payload)}).then(async r=>{const d=await r.json();if(!r.ok||d.error)throw new Error(d.detail||d.error||"PolarB Worker request failed");return d;});
}
function parseMusicItem(item){
  const columns=item.flexColumns||[],title=textOf(columns[0]),metadata=textOf(columns[1]),extra=textOf(columns[2]),id=getVideoId(item),parts=metadata.split(/\s[•·]\s/).map(v=>v.trim()).filter(Boolean),duration=parseDuration(metadata+" "+extra);
  const runs=columns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs||[];
  const artists=runs.filter(r=>r.text&&r.navigationEndpoint?.browseEndpoint?.browseId?.startsWith("UC")).map(r=>({name:r.text.trim(),browseId:r.navigationEndpoint.browseEndpoint.browseId}));
  const musicVideoType=item?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType||"";
  if(!id||!title)return null;
  return {id,title,artist:artists.map(a=>a.name).join(", ")||parts[0]||"Unknown artist",artists,thumb:getThumbnail(item),fallbackThumb:`https://i.ytimg.com/vi/${encodeURIComponent(id)}/maxresdefault.jpg`,duration,durationText:duration?formatTime(duration):"",musicVideoType,metadata};
}
function makeCard(track,type){
  const card=document.createElement("article");card.className="music-card"+(isCurrent(track)?" playing":"");card.tabIndex=0;card.setAttribute("role","button");card.setAttribute("aria-label","Play "+track.title+" by "+track.artist);
  const art=document.createElement("div");art.className="art";const img=document.createElement("img");img.alt="";bindArtwork(img,track);
  const mark=document.createElement("span");mark.className="playing-mark";mark.innerHTML='<span class="equalizer"><i></i><i></i><i></i></span> PLAYING';art.append(img);
  const info=document.createElement("div");info.className="track-info";const title=document.createElement("div");title.className="track-name";title.textContent=track.title;info.append(mark,title);
  const artistNames=Array.isArray(track.artists)&&track.artists.length?track.artists:[{name:track.artist,browseId:track.artistBrowseId||""}];
  const artistLine=document.createElement("div");artistLine.className="track-artist artist-links";
  artistNames.forEach((entry,index)=>{if(index)artistLine.append(document.createTextNode(", "));const b=document.createElement("button");b.type="button";b.className="artist-link";b.textContent=entry.name;b.addEventListener("click",e=>{e.stopPropagation();openArtistPage(entry.name,track,entry.browseId);});artistLine.append(b);});
  info.append(artistLine);
  const play=document.createElement("span");play.className="art-play";play.innerHTML=ICON.play;const time=document.createElement("div");time.className="track-duration";time.textContent=track.duration?formatTime(track.duration):"Duration unavailable";
  card.append(art,info,play,time);
  const playTrack=()=>{if(type==="playlist")playPlaylistTrack(track);else if(type==="artistSong")playArtistSong(track);else if(type==="video")playVideo(track);else playSong(track);};
  card.addEventListener("click",playTrack);card.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();playTrack();}});return card;
}
async function openArtistPage(name,sourceTrack=null,browseId=""){
  const artistName=String(name||"").trim();if(!artistName||artistName==="Unknown artist")return;
  const match=sourceTrack?.artists?.find(a=>a.name===artistName);browseId=browseId||match?.browseId||"";
  const request=++artistSequence;artistReturnPage=activePageId==="artistPage"?artistReturnPage:activePageId;navigate("artistPage");
  $("artistName").textContent=artistName;$("artistBio").textContent="Loading artist profile…";$("artistYoutubeLink").href=browseId?"https://music.youtube.com/channel/"+encodeURIComponent(browseId):"https://music.youtube.com/search?q="+encodeURIComponent(artistName);
  $("artistAvatar").src=FALLBACK_ART;$("artistAvatar").classList.add("artwork-ready");$("artistSongsGrid").replaceChildren();$("artistVideosGrid").replaceChildren();$("artistSongsEmpty").hidden=false;$("artistVideosEmpty").hidden=false;$("artistSongsEmpty").textContent="Loading artist songs…";$("artistVideosEmpty").textContent="Loading artist videos…";
  try{
    const data=await polarbWorker("/artist",{name:artistName,browseId});
    if(request!==artistSequence)return;
    const profile=data.artist||{};const avatar=profile.thumbnails?.slice?.().sort((a,b)=>(b.width||0)-(a.width||0))[0]?.url;
    if(avatar){$("artistAvatar").src=avatar;$("artistAvatar").classList.add("artwork-ready");}
    if(profile.browseId)$("artistYoutubeLink").href="https://music.youtube.com/channel/"+encodeURIComponent(profile.browseId);
    const foundSongs=(data.fallback?.songs||[]).map(polarbTrack).filter(Boolean),foundVideos=(data.fallback?.videos||[]).map(polarbTrack).filter(Boolean);
    artistTracks=foundSongs;
    $("artistBio").textContent=[profile.subscriberCountText,profile.description].filter(Boolean).join(" · ")||((foundSongs.length+" songs · "+foundVideos.length+" videos")+(profile.profileAvailable?"":" · Search-based artist results"));
    fillGrid("artistSongsGrid","artistSongsEmpty",foundSongs,"artistSong");fillGrid("artistVideosGrid","artistVideosEmpty",foundVideos,"video");
  }catch(error){if(request!==artistSequence)return;$("artistBio").textContent="Could not load this artist. "+error.message;$("artistSongsEmpty").textContent="Artist songs unavailable.";$("artistVideosEmpty").textContent="Artist videos unavailable.";}
}
function polarbSetQueueMode(mode){
  polarbQueueMode=mode;localStorage.setItem("polarb_queue_mode",mode);
  if(mode==="shuffle"&&playlist.length>currentIndex+1){const current=playlist[currentIndex];playlist=[...playlist.slice(0,currentIndex+1),...polarbShuffle(playlist.slice(currentIndex+1))];}
  if(mode==="shuffle-song"&&playlist.length>currentIndex+1){const current=playlist[currentIndex];playlist=[current,...polarbShuffle(playlist.slice(currentIndex+1))];currentIndex=0;}
  renderQueue();document.querySelectorAll("[data-queue-mode]").forEach(b=>b.classList.toggle("active",b.dataset.queueMode===mode));
}
function polarbQueueMarkup(){
  const panel=$("queuePanel");panel.classList.add("queue-sheet");panel.innerHTML='<div class="queue-grab-area" id="queueGrabArea"><div class="queue-grab"></div></div><div class="queue-sheet-head"><div><div class="queue-eyebrow">YOUR LISTENING SESSION</div><h2>Queue</h2><p id="queueSummary">Up next</p></div><button type="button" class="queue-close" id="queueClose" aria-label="Close queue">×</button></div><div class="queue-modes"><button type="button" data-queue-mode="normal">Normal</button><button type="button" data-queue-mode="shuffle">Shuffle</button><button type="button" data-queue-mode="shuffle-song">Shuffle-song</button></div><div class="queue-section-label">PLAYING NEXT</div><div id="queueList"></div>';
  $("queueClose").addEventListener("click",closeQueueSheet);
  const grab=$("queueGrabArea");grab.addEventListener("pointerdown",e=>{polarbQueueDrag={y:e.clientY,last:e.clientY};grab.setPointerCapture?.(e.pointerId);});
  grab.addEventListener("pointermove",e=>{if(!polarbQueueDrag)return;const dy=Math.max(0,e.clientY-polarbQueueDrag.y);panel.style.setProperty("--queue-drag",dy+"px");});
  const end=()=>{if(!polarbQueueDrag)return;const dy=polarbQueueDrag.last-polarbQueueDrag.y;polarbQueueDrag=null;panel.style.removeProperty("--queue-drag");if(dy>75)closeQueueSheet();};
  grab.addEventListener("pointerup",e=>{if(polarbQueueDrag)polarbQueueDrag.last=e.clientY;end();});grab.addEventListener("pointercancel",end);
  panel.querySelectorAll("[data-queue-mode]").forEach(b=>b.addEventListener("click",()=>polarbSetQueueMode(b.dataset.queueMode)));
}
function closeQueueSheet(){const panel=$("queuePanel");panel.classList.remove("queue-sheet-open");panel.hidden=true;$("queueToggle").setAttribute("aria-expanded","false");panel.style.removeProperty("--queue-drag");}
function toggleQueue(){
  const panel=$("queuePanel");if(!panel.classList.contains("queue-sheet"))polarbQueueMarkup();
  const opening=panel.hidden;panel.hidden=!opening;$("queueToggle").setAttribute("aria-expanded",String(opening));
  if(opening){renderQueue();requestAnimationFrame(()=>panel.classList.add("queue-sheet-open"));}
  else closeQueueSheet();
}
function renderQueue(){
  const list=$("queueList");if(!list)return;list.replaceChildren();
  const next=playlist.slice(currentIndex+1);const current=playlist[currentIndex];
  $("queueSummary").textContent=(current?current.title+" · ":"")+next.length+" songs up next";
  document.querySelectorAll("[data-queue-mode]").forEach(b=>b.classList.toggle("active",b.dataset.queueMode===polarbQueueMode));
  const items=[...(current?[{track:current,index:currentIndex,current:true}]:[]),...next.map((track,i)=>({track,index:currentIndex+1+i}))];
  items.forEach(({track,index,current:isCurrentItem})=>{
    const el=document.createElement("div");el.className="queue-item"+(isCurrentItem?" queue-current":"");el.tabIndex=0;el.setAttribute("role","button");
    const img=document.createElement("img");img.alt="";bindArtwork(img,track);const info=document.createElement("div");info.className="queue-item-info";
    const title=document.createElement("div");title.className="queue-item-title";title.textContent=track.title;
    const artist=document.createElement("div");artist.className="queue-item-artist";artist.textContent=track.artist;info.append(title,artist);
    const badge=document.createElement("span");badge.className="queue-item-state";badge.textContent=isCurrentItem?"NOW":"";
    el.append(img,info,badge);const select=()=>{currentIndex=index;startTrack(track);renderQueue();};
    el.addEventListener("click",select);el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select();}});list.append(el);
  });
}
function renderQueueIfOpen(){if(!$("queuePanel").hidden)renderQueue();}
function playSong(track){playlist=[track];currentIndex=0;startTrack(track);renderAll();polarbLoadRelated(track);}
function playArtistSong(track){playSong(track);}
function playVideo(track){playSong(track);}
function playPlaylist(pl){playlist=(pl.tracks||[]).slice();if(!playlist.length){toast("This playlist is empty.");return;}currentIndex=0;startTrack(playlist[0]);renderQueueIfOpen();}
function playPlaylistTrack(track){const pl=playlists.find(item=>item.tracks?.some(song=>song.id===track.id));if(!pl){playSong(track);return;}playlist=pl.tracks.slice();currentIndex=playlist.findIndex(item=>item.id===track.id);startTrack(playlist[currentIndex]);renderQueueIfOpen();}
function startTrack(track){
  if(!track)return;setTrackInfo(track);duration=track.duration||0;isSeeking=false;addHistory(track);isPlaying=false;setPlaybackState("loading");updatePlayButtons();
  if(!playerReady){toast("YouTube player is still loading.");return;}player.loadVideoById({videoId:track.id});$("bigArtist").onclick=()=>openArtistPage(track.artists?.[0]?.name||track.artist,track,track.artists?.[0]?.browseId||"");renderQueueIfOpen();
}
async function polarbLoadRelated(track){
  const request=++polarbRelatedRequest;
  try{
    const data=await polarbWorker("/related",{videoId:track.id,title:track.title,artist:track.artist});
    if(request!==polarbRelatedRequest||playlist[currentIndex]?.id!==track.id)return;
    const related=(data.items||[]).map(polarbTrack).filter(t=>t&&t.id!==track.id);
    const unique=[...new Map(related.map(t=>[t.id,t])).values()].slice(0,35);
    playlist=[track,...(polarbQueueMode==="shuffle-song"?polarbShuffle(unique):unique)];
    currentIndex=0;renderQueueIfOpen();
  }catch(error){if(request===polarbRelatedRequest)toast("Couldn't load related tracks for this song.");}
}
function nextSong(){
  if(!playlist.length)return;
  if(currentIndex+1>=playlist.length){toast("You've reached the end of this queue.");return;}
  const upcoming=playlist.slice(currentIndex+1);const next=upcoming[0];
  const rest=upcoming.slice(1);
  if(polarbQueueMode==="shuffle-song"){playlist=[next,...polarbShuffle(rest)];currentIndex=0;}
  else{currentIndex++;if(polarbQueueMode==="shuffle"&&rest.length){const current=playlist[currentIndex];playlist=[...playlist.slice(0,currentIndex+1),...polarbShuffle(playlist.slice(currentIndex+1))];}}
  startTrack(playlist[currentIndex]);renderQueueIfOpen();
}
function closePlayer(){closeQueueSheet();$("expandedPlayer").classList.remove("show");document.body.classList.remove("player-open");}
function handleAppBack(){
  if(!$("queuePanel").hidden){closeQueueSheet();return true;}
  if($("expandedPlayer").classList.contains("show")){closePlayer();return true;}
  if($("settingsModal").classList.contains("show")){closeSettings();return true;}
  if(activePageId==="artistPage"){navigate(artistReturnPage||"homePage",true);return true;}
  if(activePageId!=="homePage"){navigate("homePage",true);return true;}return false;
}
window.PolarBHandleBack=handleAppBack;
document.addEventListener("DOMContentLoaded",()=>{if(!$("queuePanel").classList.contains("queue-sheet"))polarbQueueMarkup();});
