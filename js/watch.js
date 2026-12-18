import { applyCachedTitles, fetchEpisodeTitles } from "./eptitles.js";
import { mountRating, mountComments } from "./social.js";
import { $, esc, safeUrl, plain, genresOf, card, row, init, loadLibrary, slugOk, fail, bumpView, waShare, getWL, setWL } from "./common.js";

const CHUNK = 100;
const qs = new URLSearchParams(location.search);
let ctx, a, eps = [], cfg = {}, ep = 1, server = 3, range = 0, zOn = false;
const ORDER = [3, 1, 2, "z:sub", "z:dub"];
const isZ = (s) => typeof s === "string" && s.startsWith("z:");
const srvName = (s) => s === 3 ? "Direct HD" : isZ(s) ? "ZokoAnime" : "Server " + s;
const SEEN = "AniPulseSeen";
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN)) || []); } catch { return new Set(); } };
const LAST = "AniPulseLast";
const markLast = (id, n) => { try { const m = JSON.parse(localStorage.getItem(LAST)) || {}; m[id] = { ep: n, t: Date.now() }; const keep = Object.entries(m).sort((x, y) => y[1].t - x[1].t).slice(0, 40); localStorage.setItem(LAST, JSON.stringify(Object.fromEntries(keep))); } catch {} };
const markSeen = (id, n) => { markLast(id, n); const s = seen(); s.add(id + ":" + n); try { localStorage.setItem(SEEN, JSON.stringify([...s].slice(-3000))); } catch {} };

(async function main() {
  ctx = await init();
  const id = qs.get("id") || "";
  if (!slugOk(id)) return msg("Anime not found.", "This link doesn't point to a title.");
  $("content").innerHTML = '<div style="padding:70px 0;display:grid;place-items:center"><div class="spin"></div></div>';
  let lib = [];
  try {
    const [d, c] = await Promise.all([ctx.F.getDoc(ctx.F.doc(ctx.db, "anime", id)), ctx.F.getDoc(ctx.F.doc(ctx.db, "config", "site")).catch(() => null)]);
    if (!d.exists()) return msg("Anime not found.", "It may have been removed.");
    a = { animeId: d.id, ...d.data() };
    cfg = c && c.exists() ? c.data() : {};
    lib = await loadLibrary(ctx);
  } catch (e) { fail("watch", e); return msg("Couldn't load this title.", "Try again in a moment. (" + (e.code || "error") + ")"); }
  if (a.hidden && !ctx.isAdmin) return msg("Anime not found.", "It may have been removed.");
  applyCachedTitles(a);
  eps = (Array.isArray(a.episodes) ? a.episodes : []).slice().sort((x, y) => x.number - y.number);
  if (!eps.length) return msg("No episodes yet.", "Episodes for this title haven't been added.");
  ep = Number(qs.get("ep")) || (eps.find((e) => e.server1 || e.server2 || e.video || zAny()) || eps[0]).number;
  if (!eps.some((e) => e.number === ep)) ep = eps[0].number;
  range = Math.floor(eps.findIndex((e) => e.number === ep) / CHUNK);
  document.title = `Watch ${a.name} · AniPulse`;
  await zResolve();
  layout(lib);
  play(ep);
})();

function msg(t, p) { $("content").innerHTML = `<div class="empty"><h2>${esc(t)}</h2><p>${esc(p || "")}</p><p style="margin-top:16px"><a class="btn p" href="home"><i class="icon-arrow-left" aria-hidden="true"></i> Back to library</a></p></div>`; }

function layout(lib) {
  document.body.classList.add("wpg");
  const g = genresOf(a);
  const picks = lib.filter((c) => c.editorPick && c.animeId !== a.animeId).slice(0, 10);
  const rel = lib.filter((c) => c.animeId !== a.animeId).map((c) => ({ c, n: genresOf(c).filter((x) => g.includes(x)).length })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).slice(0, 14).map((x) => x.c);
  const stt = String(a.status || "").toUpperCase(), stLabel = stt === "RELEASING" ? "Airing" : stt === "FINISHED" ? "Completed" : String(a.status || "").replace("_", " ");
  const dl = [["Type", a.type], ["Studios", (a.studios || []).join(", ")], ["Season", [a.season ? a.season[0] + String(a.season).slice(1).toLowerCase() : "", a.releaseDate].filter(Boolean).join(" ")], ["Status", stLabel], ["Episodes", [a.sub, a.totalEpisodes].filter(Boolean).join(" / ")], ["Score", a.score ? a.score + " / 100" : ""], ["Duration", a.duration ? a.duration + " min" : ""]].filter((r) => r[1]);
  const inWL = getWL().includes(a.animeId);
  const bg = safeUrl(a.cover) || safeUrl(a.imgUrl) || "";
  $("content").innerHTML = `
  <section class="wt">
    <div class="wt-bg"${bg ? ` style="background-image:url('${esc(bg)}')"` : ""}></div>
    <div class="wt-in">
      <div class="wt-top"><a class="crumb" href="anime?id=${encodeURIComponent(a.animeId)}"><i class="icon-chevron-left" aria-hidden="true"></i><span>${esc(a.name)}</span></a><span class="epcount" id="epcount"></span></div>
      <div class="wt-grid">
        <div class="wt-left">
          <div id="w-media"><div class="amb" id="amb"></div><div id="w-player"><div id="player"><iframe id="video1" allow="autoplay; fullscreen" allowfullscreen referrerpolicy="no-referrer" title="Player"></iframe><div id="dwrap" hidden></div><div id="pmsg" class="pmsg" hidden></div></div></div></div>
          <div class="ps-status"><span>You're watching <b id="ep-name"></b></span><span class="vw"><i class="icon-eye" aria-hidden="true"></i> <b id="views">–</b> views</span></div>
          <div class="pctl" id="pctl">
            <div class="prow"><span class="plbl">Audio</span>
              <div class="aud" id="audio" role="group" aria-label="Audio"></div>
              <span class="pmeta" id="srcn"></span>
              <div class="pic"><button class="ib" id="dl" type="button" title="Download" aria-label="Download"><i class="icon-download" aria-hidden="true"></i></button><button class="ib" id="reload" type="button" title="Reload player" aria-label="Reload player"><i class="icon-refresh-cw" aria-hidden="true"></i></button><a class="ib" id="share" target="_blank" rel="noopener" title="Share" aria-label="Share" href="${esc(waShare("Watch " + a.name + " online in HD with Sub/Dub free on AniPulse"))}"><i class="icon-share-2" aria-hidden="true"></i></a><a class="ib" id="report" target="_blank" rel="noopener" title="Report a problem" aria-label="Report a problem" href="${safeUrl(cfg.telegramUrl) ? esc(cfg.telegramUrl) : "request"}"><i class="icon-flag" aria-hidden="true"></i></a></div></div>
            <div class="prow"><span class="plbl">Server</span>
              <div class="ssel"><button class="srvsel" id="srvsel" type="button" aria-haspopup="listbox" aria-expanded="false"></button><div class="smenu" id="servers" role="listbox" hidden></div></div></div>
          </div>
          <div id="controls">
            <div class="grp"><button class="ctrl tg" id="auto" aria-pressed="false" title="Auto-play next episode"><i class="icon-skip-forward" aria-hidden="true"></i> Auto-next</button><button class="ctrl tg" id="askip" aria-pressed="false" title="Auto-skip intro / outro (ZokoAnime)"><i class="icon-fast-forward" aria-hidden="true"></i> Auto-skip</button><button class="ctrl tg" id="light" title="Dim the page (L)"><i class="icon-focus" aria-hidden="true"></i> Focus</button><button class="ctrl tg" id="theater" title="Wide player (T)"><i class="icon-monitor-play" aria-hidden="true"></i> Theater</button><button class="ctrl tg" id="ambtn" title="Ambient glow (M)"><i class="icon-wand-sparkles" aria-hidden="true"></i> Ambient</button></div>
            <div class="grp nav"><button class="ctrl" id="prev" aria-label="Previous episode"><i class="icon-skip-back" aria-hidden="true"></i> Prev</button><button class="ctrl nx" id="next" aria-label="Next episode">Next <i class="icon-skip-forward" aria-hidden="true"></i></button></div>
          </div>
          <div class="kbd" aria-label="Keyboard shortcuts"><i class="icon-keyboard" aria-hidden="true"></i> <kbd>N</kbd> next <kbd>P</kbd> prev <kbd>T</kbd> theater <kbd>L</kbd> focus <kbd>M</kbd> ambient</div>
        </div>
        <aside class="wt-eps" id="episodes">
          <div class="eh"><h2><i class="icon-clapperboard" aria-hidden="true"></i> Episodes <small>${eps.length} aired</small></h2>
            <div class="seg" id="epview" role="group" aria-label="Episode layout"><button type="button" data-v="grid"${matchMedia("(max-width:700px)").matches ? ' class="on"' : ""} title="Numbers"><i class="icon-layout-grid"></i></button><button type="button" data-v="list"${matchMedia("(max-width:700px)").matches ? "" : ' class="on"'} title="Names"><i class="icon-list"></i></button></div></div>
          <div class="etools"><form id="goto"><i class="icon-search" aria-hidden="true"></i><input id="gn" inputmode="numeric" maxlength="5" placeholder="Jump to episode…" aria-label="Go to episode"><button class="go" type="submit" aria-label="Go"><i class="icon-arrow-right"></i></button></form>
            <div class="range">${eps.length > CHUNK ? '<button id="rprev" aria-label="Previous range"><i class="icon-chevron-left"></i></button>' : ""}<select id="range" aria-label="Episode range"${eps.length > CHUNK ? "" : " hidden"}></select>${eps.length > CHUNK ? '<button id="rnext" aria-label="Next range"><i class="icon-chevron-right"></i></button>' : ""}</div></div>
          <ul class="episodes ${matchMedia("(max-width:700px)").matches ? "grid" : "list"}" id="eplist"></ul>
        </aside>
      </div>
    </div>
  </section>
  <div class="wt-body">
    <section class="wcard seasbar" id="eseas" hidden></section>
    <section class="wcard winfo"><div class="wposter">${safeUrl(a.imgUrl) ? `<img src="${esc(a.imgUrl)}" alt="${esc(a.name)}">` : ""}</div>
      <div class="wtext"><h1>${esc(a.name)}</h1>${a.jname && a.jname !== a.name ? `<div class="alias">${esc([a.jname, ...(a.synonyms || [])].join(", "))}</div>` : ""}
        <div class="a3-chips">${a.score ? `<span class="cc sc"><i class="icon-star"></i>${(Number(a.score) / 10).toFixed(1)}</span>` : ""}${stLabel ? `<span class="cc st${stt === "RELEASING" ? " live" : ""}"><i class="dot"></i>${esc(stLabel)}</span>` : ""}${a.type ? `<span class="cc"><i class="icon-tv"></i>${esc(String(a.type).toUpperCase())}</span>` : ""}${a.duration ? `<span class="cc"><i class="icon-clock"></i>${esc(a.duration)} min</span>` : ""}<span class="cc hd">HD</span>${a.sub ? `<span class="cc l-sub"><i class="icon-captions"></i>Sub ${esc(a.sub)}</span>` : ""}${a.dub ? `<span class="cc l-dub"><i class="icon-mic"></i>Dub ${esc(a.dub)}</span>` : ""}${a.hindi ? `<span class="cc l-hin"><i class="icon-languages"></i>Hindi ${esc(a.hindi)}</span>` : ""}</div>
        ${g.length ? `<div class="gchips">${g.map((x) => `<a href="browse?genre=${encodeURIComponent(x)}">${esc(x)}</a>`).join("")}</div>` : ""}
        <div class="wbtn"><button class="btn p" id="wl" type="button">${inWL ? '<i class="icon-check"></i> In List' : '<i class="icon-plus"></i> Add to List'}</button><a class="btn s" href="anime?id=${encodeURIComponent(a.animeId)}"><i class="icon-info" aria-hidden="true"></i> Anime page</a></div></div></section>
    <div class="wgrid2">
      <section class="wcard"><div class="rh"><h2 class="serif"><i class="icon-align-left" aria-hidden="true"></i> Story</h2></div><p class="film-description clampable" id="wdesc">${esc(plain(a.description)) || "No synopsis yet."}</p></section>
      <section class="wcard"><div class="rh"><h2 class="serif"><i class="icon-info" aria-hidden="true"></i> Details</h2></div><div class="wdl">${dl.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div></section>
    </div>
    <div class="wgrid3"><section class="wcard" id="cmts"></section><div class="wside"><section class="wcard" id="rate"></section><section class="wcard" id="seasons" hidden></section></div></div>
    ${picks.length ? `<section class="wcard"><div class="rh"><h2 class="serif"><i class="icon-award" aria-hidden="true"></i> Editor's Choice</h2></div><div class="wrow">${picks.map(card).join("")}</div></section>` : ""}
    ${rel.length ? `<section class="wcard"><div class="rh"><h2 class="serif"><i class="icon-sparkles" aria-hidden="true"></i> You may also like</h2></div><div class="wrow">${rel.map(card).join("")}</div></section>` : ""}
  </div>`;
  syncSkip();
  fillRange();
  fetchEpisodeTitles(a).then((ch) => { if (!ch) return; fillRange(); const e = eps.find((x) => x.number === ep), nm = $("ep-name"); if (e && nm) nm.textContent = `Ep ${ep}${e.title ? " - " + e.title : ""}`; const pt = document.querySelector(".pp-t"); if (e && pt) pt.textContent = `Ep ${ep}${e.title ? " · " + e.title : ""}`; }).catch(() => {});
  setAmbient(localStorage.getItem("AniPulseAmb") !== "0");
  mountRating(ctx, a); loadCmts = mountComments(ctx, a); loadCmts(ep);
  loadSeasons(lib);
}

function fillRange() {
  const n = Math.ceil(eps.length / CHUNK);
  $("range").innerHTML = Array.from({ length: n }, (_, i) => { const lo = eps[i * CHUNK].number, hi = eps[Math.min((i + 1) * CHUNK, eps.length) - 1].number; return `<option value="${i}">${lo}-${hi}</option>`; }).join("");
  $("range").value = String(range);
  const seenSet = seen();
  $("eplist").innerHTML = eps.slice(range * CHUNK, (range + 1) * CHUNK).map((e) => {
    const ok = e.server1 || e.server2 || e.video || zAny(), im = safeUrl(e.image), done = seenSet.has(a.animeId + ":" + e.number);
    return `<li><button class="ep${e.number === ep ? " active" : ""}${done ? " visited" : ""}${ok ? "" : " soon"}" data-ep="${e.number}" title="${esc(e.title || "Episode " + e.number)}${ok ? "" : " (coming soon)"}"><span class="n">${e.number}</span><span class="t">${esc(e.title || "Episode " + e.number)}${ok ? "" : " <small>soon</small>"}</span>${done ? '<i class="icon-check ck" aria-hidden="true"></i>' : '<i class="icon-play pl" aria-hidden="true"></i>'}</button></li>`;
  }).join("");
  const act = $("eplist").querySelector(".ep.active"); if (act && $("eplist").scrollTo) { const box = $("eplist"); box.scrollTop = Math.max(0, act.offsetTop - box.clientHeight / 2 + act.clientHeight / 2 - box.offsetTop); }
}

const base = (u) => { u = String(u || "").trim(); return /^https:\/\//i.test(u) ? u.replace(/\/*$/, "/") : ""; };
function srcFor(e, s) { const id = s === 2 ? e.server2 : e.server1, b = base(s === 2 ? cfg.server2Api : cfg.server1Api); return id && b ? `${b}e/${encodeURIComponent(id)}.html` : ""; }

/* Direct player: Plyr + hls.js (free, MIT) for .m3u8 / .mp4 / .webm links. Loaded only when needed. */
const POS = "AniPulsePos";
const posGet = (k) => { try { return Number((JSON.parse(localStorage.getItem(POS)) || {})[k]) || 0; } catch { return 0; } };
const posSet = (k, t) => { try { const m = JSON.parse(localStorage.getItem(POS)) || {}; if (t < 20) delete m[k]; else m[k] = Math.floor(t); const ks = Object.keys(m); if (ks.length > 120) delete m[ks[0]]; localStorage.setItem(POS, JSON.stringify(m)); } catch {} };
const directUrl = (e) => { const u = safeUrl(e && e.video); return u && /^https:\/\//i.test(u) ? u : ""; };
const loadJs = (src) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("load " + src)); document.head.appendChild(s); });
let dplyr = null, dhls = null, dtok = 0, libsP = null, dkey = "";
function libs() {
  if (!libsP) {
    if (!document.getElementById("plyr-css")) { const l = document.createElement("link"); l.id = "plyr-css"; l.rel = "stylesheet"; l.href = "css/vendor/plyr/plyr.css"; document.head.appendChild(l); }
    libsP = Promise.all([window.Plyr ? 0 : loadJs("js/vendor/plyr.min.js"), window.Hls ? 0 : loadJs("js/vendor/hls.min.js")]);
  }
  return libsP;
}
function stopDirect() {
  dtok++;
  try { if (dplyr) { const v = dplyr.media; if (v && v.currentTime) posSet(dkey, v.ended ? 0 : v.currentTime); dplyr.destroy(); } } catch {}
  try { if (dhls) dhls.destroy(); } catch {}
  dplyr = null; dhls = null;
  const w = $("dwrap"); if (w) { w.innerHTML = ""; w.hidden = true; }
}
async function playDirect(e, url) {
  stopDirect(); const tok = dtok, myEp = e.number, key = a.animeId + "__" + myEp; dkey = key;
  const wrap = $("dwrap"), msgBox = $("pmsg"); wrap.hidden = false; wrap.innerHTML = '<div class="dload">Loading player…</div>';
  try { await libs(); } catch { if (tok === dtok) { wrap.hidden = true; msgBox.hidden = false; msgBox.textContent = "Could not load the video player. Try another server."; } return; }
  if (tok !== dtok) return;
  wrap.innerHTML = '<video id="dv" playsinline controls preload="metadata"></video>';
  const v = $("dv"), isHls = /\.m3u8(\?|$)/i.test(url);
  const opts = { iconUrl: "css/vendor/plyr/plyr.svg", blankVideo: "", ratio: "16:9", keyboard: { focused: true, global: false }, tooltips: { controls: true, seek: true }, seekTime: 10, speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 2] }, controls: ["play-large", "rewind", "play", "fast-forward", "progress", "current-time", "duration", "mute", "volume", "captions", "settings", "pip", "airplay", "fullscreen"], settings: ["captions", "quality", "speed"] };
  const finish = () => {
    if (tok !== dtok) return;
    dplyr = new window.Plyr(v, opts);
    const t0 = posGet(key);
    dplyr.once("loadedmetadata", () => { if (t0 > 20 && v.duration && t0 < v.duration - 45) v.currentTime = t0; });
    let lastSave = 0;
    dplyr.on("timeupdate", () => { const n = Date.now(); if (n - lastSave > 5000) { lastSave = n; posSet(key, v.currentTime); } });
    dplyr.on("ended", () => { posSet(key, 0); const i = eps.findIndex((x) => x.number === myEp); if (autoOn && eps[i + 1] && (eps[i + 1].server1 || eps[i + 1].server2 || eps[i + 1].video || zAny())) step(1); });
    dplyr.on("error", () => { if (tok !== dtok) return; msgBox.hidden = false; msgBox.textContent = "This video could not be played. Try another server."; });
    dplyr.on("playing", () => { msgBox.hidden = true; });
    dplyr.play().catch(() => {});
  };
  if (isHls && window.Hls && window.Hls.isSupported()) {
    const h = dhls = new window.Hls({ maxBufferLength: 40, enableWorker: true });
    h.loadSource(url); h.attachMedia(v);
    h.on(window.Hls.Events.MANIFEST_PARSED, () => {
      const hs = [...new Set(h.levels.map((l) => l.height).filter(Boolean))].sort((x, y) => y - x);
      if (hs.length > 1) { opts.quality = { default: 0, options: [0, ...hs], forced: true, onChange: (q) => { h.currentLevel = q ? h.levels.findIndex((l) => l.height === q) : -1; } }; opts.i18n = { qualityLabel: { 0: "Auto" } }; }
      finish();
    });
    h.on(window.Hls.Events.ERROR, (_, d) => { if (d.fatal && tok === dtok) { msgBox.hidden = false; msgBox.textContent = "This video could not be played. Try another server."; } });
  } else { v.src = url; finish(); }
}

/* ZokoAnime embed: /stream/anilist/{id}/{episode}/{track}. Talks to the page via postMessage (ended, fullscreen). */
const zAny = () => !!base(cfg.zokoBase) && /^\d+$/.test(String(a.anilistId || ""));
const zBad = new Set((() => { try { return JSON.parse(sessionStorage.getItem("ap_zbad")) || []; } catch { return []; } })()); let zTok = 0, zGot = false;
const zBadSave = () => { try { sessionStorage.setItem("ap_zbad", JSON.stringify([...zBad].slice(-200))); } catch {} };
const hasSrv = (e, s2) => isZ(s2) ? !!zUrl(e, s2) : s2 === 3 ? !!directUrl(e) : !!(s2 === 2 ? e.server2 : e.server1);
/* If ZokoAnime answers with an error (JSON/plain text instead of the player page), show it here and move to the next server. */
async function zProbe(url, tok, n, s) {
  let txt = "";
  try {
    const r = await fetch(url, { credentials: "omit" });
    const ct = r.headers.get("content-type") || "";
    if (!/json|text\/plain/i.test(ct)) return;
    txt = (await r.text()).slice(0, 220);
  } catch { return; }
  if (tok !== zTok || ep !== n || server !== s) return;
  zFail(n, s, txt);
}
function zFail(n, s, txt) {
  const e = eps.find((x) => x.number === n), used = zPick(e, s), usedUrl = zUrl(e, s);
  if (used) { zBad.add(n + ":" + s + ":" + used); zBadSave(); }
  if (zPick(e, s)) return play(n, s);           // same server, other id type (MAL / AniList)
  const alt = ORDER.find((x) => x !== s && hasSrv(e, x));
  if (alt) return play(n, alt);
  const fr = $("video1"), box = $("pmsg"); fr.hidden = true; fr.removeAttribute("src"); box.hidden = false;
  let m = txt; try { const j = JSON.parse(txt); m = j.message || j.error || txt; } catch {}
  box.textContent = "ZokoAnime: " + m + "  [" + usedUrl + "]";
}
let zMal = 0;
const zPick = (e, s) => { const id = String(a.anilistId || ""); const src = [zMal ? "mal" : "", /^\d+$/.test(id) ? "anilist" : ""].filter(Boolean); return src.find((x) => !zBad.has(e.number + ":" + s + ":" + x)) || ""; };
function zUrl(e, s) {
  const b = base(cfg.zokoBase), src = b ? zPick(e, s) : ""; if (!src) return "";
  const id = src === "mal" ? zMal : a.anilistId;
  return `${b}stream/${src}/${id}/${encodeURIComponent(e.number)}/${s.slice(2)}?color=64cacc&asi=${asiOn ? 1 : 0}&autonext=${autoOn ? 1 : 0}`;
}
/* AniList -> MAL id (cached), so the embed can use the exact example format from the ZokoAnime docs. */
async function zResolve() {
  if (!zAny()) return;
  const k = "ap_mal_" + a.anilistId;
  try { const c = sessionStorage.getItem(k); if (c !== null) { zMal = Number(c) || 0; return; } } catch {}
  try {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: "query($id:Int){Media(id:$id,type:ANIME){idMal}}", variables: { id: Number(a.anilistId) } }) });
    const j = await r.json(); zMal = Number(j && j.data && j.data.Media && j.data.Media.idMal) || 0;
    try { sessionStorage.setItem(k, String(zMal)); } catch {}
  } catch {}
}
const zOrigin = () => { try { return new URL(base(cfg.zokoBase)).origin; } catch { return ""; } };
const zSend = (msg) => { const f = $("video1"), o = zOrigin(); if (f && f.contentWindow && o) f.contentWindow.postMessage({ channel: "zokoanime", ...msg }, o); };
const zTell = () => zSend({ type: "fullscreen", active: document.fullscreenElement === $("player") });
window.addEventListener("message", (ev) => {
  const o = zOrigin(); if (!o || ev.origin !== o || !zOn) return;
  const fw = $("video1"); if (!fw || ev.source !== fw.contentWindow) return;
  const m = ev.data; if (!m || m.channel !== "zokoanime") return;
  zGot = true;
  if (m.type === "ready") zTell();
  if (m.type === "fullscreen" && m.request === "enter") { const p = $("player"); if (p && p.requestFullscreen) p.requestFullscreen().then(zTell, zTell); }
  if (m.type === "fullscreen" && m.request === "exit" && document.fullscreenElement) document.exitFullscreen().then(zTell, zTell);
  if (m.type === "ended") { const i = eps.findIndex((x) => x.number === ep); if (autoOn && eps[i + 1]) step(1); }
});
document.addEventListener("fullscreenchange", () => { if (zOn) zTell(); });
/* Click-to-play poster: the page opens with a poster + play button; the player loads (and autoplays) on click. */
let gate = true;
function showPoster(e, n) {
  stopDirect(); zOn = isZ(server);
  const fr = $("video1"); fr.hidden = true; fr.removeAttribute("src"); $("pmsg").hidden = true;
  let p = $("pposter");
  if (!p) { p = document.createElement("button"); p.id = "pposter"; p.type = "button"; p.className = "pposter"; p.setAttribute("aria-label", "Play"); $("player").appendChild(p); }
  const im = safeUrl(e.image) || safeUrl(a.cover) || safeUrl(a.imgUrl) || "";
  p.style.backgroundImage = im ? `url('${im.replace(/'/g, "%27")}')` : "";
  p.innerHTML = `<span class="pp-btn"><i class="icon-play" aria-hidden="true"></i></span><span class="pp-t">Ep ${esc(n)}${e.title ? " · " + esc(e.title) : ""}</span>`;
  p.hidden = false;
}
const hidePoster = () => { const p = $("pposter"); if (p) p.hidden = true; };
function loadSource(e, n) {
  const msgBox = $("pmsg"), fr = $("video1");
  let src = "";
  zOn = isZ(server);
  if (zOn) {
    stopDirect(); src = zUrl(e, server); msgBox.hidden = true; fr.hidden = false; fr.referrerPolicy = "strict-origin-when-cross-origin"; fr.style.background = "#fff"; fr.style.colorScheme = "light"; if (fr.getAttribute("src") !== src) fr.src = src; { const t = ++zTok, sv = server; zGot = false; zProbe(src, t, n, sv);
      const chk = () => { if (t === zTok && !zGot && zOn && ep === n && server === sv) zFail(n, sv, "the player did not start (this episode or track may not be available)"); };
      fr.onload = () => setTimeout(chk, 4000);   // page loaded but the player never said "ready"
      setTimeout(chk, 9000); }
  } else if (server === 3) {
    fr.hidden = true; fr.removeAttribute("src"); msgBox.hidden = true;
    src = directUrl(e); playDirect(e, src);
  } else {
    stopDirect(); fr.referrerPolicy = "no-referrer"; fr.style.background = ""; fr.style.colorScheme = ""; src = srcFor(e, server);
    if (src) { msgBox.hidden = true; fr.hidden = false; if (fr.getAttribute("src") !== src) fr.src = src; }
    else { fr.hidden = true; fr.removeAttribute("src"); msgBox.hidden = false; msgBox.textContent = !base(server === 2 ? cfg.server2Api : cfg.server1Api) && (e.server1 || e.server2) ? "Player servers are not configured yet (Admin panel → Settings)." : "This episode isn't available yet."; }
  }
  return src;
}
let lastSub = 3;
function renderServers() {
  const e = eps.find((x) => x.number === ep); if (!e) return;
  const zOk = (s2) => hasSrv(e, s2) && (s2 === "z:sub" || s2 === server || zAvail.get(e.number + ":" + s2.slice(2)) === true);
  const subL = [3, 1, 2, "z:sub"].filter((s2) => s2 === "z:sub" ? zOk(s2) : hasSrv(e, s2)), dubL = ["z:dub"].filter(zOk);
  const isDub = server === "z:dub"; if (!isDub) lastSub = server;
  const list = isDub ? dubL : subL, n = list.length;
  $("audio").innerHTML = `<button type="button" data-aud="sub" class="${isDub ? "" : "on"}">Sub</button>${dubL.length || isDub ? `<button type="button" data-aud="dub" class="${isDub ? "on" : ""}">Dub</button>` : ""}`;
  $("srcn").textContent = n ? `${n} source${n > 1 ? "s" : ""}` : "";
  const badge = (s2) => s2 === 3 ? "HLS" : isZ(s2) ? "ZOKO" : "EMBED";
  $("srvsel").innerHTML = n ? `<i class="sdot"></i><span class="bd">${badge(server)}</span>${server === list[0] ? '<span class="pk"><i class="icon-star" aria-hidden="true"></i> Pick</span>' : ""}<b>${srvName(server)}</b><i class="icon-chevron-down chev" aria-hidden="true"></i>` : "<b>No server yet</b>";
  $("srvsel").disabled = !n;
  $("servers").innerHTML = list.map((s2) => `<button type="button" role="option" class="srv${server === s2 ? " active" : ""}" data-srv="${s2}"><i class="sdot"></i><span class="bd">${badge(s2)}</span>${s2 === list[0] ? '<span class="pk"><i class="icon-star" aria-hidden="true"></i> Pick</span>' : ""}<b>${srvName(s2)}</b></button>`).join("");
  $("servers").hidden = true; $("srvsel").setAttribute("aria-expanded", "false");
}
/* Dub button only appear once a hidden background check shows the track really has a video. */
const zAvail = new Map();
function zProbeOne(e, tr, srcName) {
  return new Promise((ok) => {
    const b = base(cfg.zokoBase), id = srcName === "mal" ? zMal : a.anilistId, o = zOrigin();
    if (!b || !id || !o) return ok(false);
    const f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.allow = ""; f.referrerPolicy = "strict-origin-when-cross-origin";
    f.style.cssText = "position:fixed;left:-9999px;top:0;width:320px;height:180px;border:0;opacity:0;pointer-events:none";
    let done = false, iv = 0;
    const fin = (v) => { if (done) return; done = true; clearInterval(iv); clearTimeout(tm); removeEventListener("message", on); f.remove(); ok(v); };
    const on = (ev) => { if (ev.source !== f.contentWindow) return; const m = ev.data; if (!m || m.channel !== "zokoanime") return; if (m.type === "error") return fin(false); if (Number(m.duration) > 0) return fin(true); };
    const tm = setTimeout(() => fin(false), 10000);
    addEventListener("message", on);
    f.src = `${b}stream/${srcName}/${id}/${encodeURIComponent(e.number)}/${tr}?autoplay=0&muted=1`;
    f.onload = () => { iv = setInterval(() => { try { f.contentWindow.postMessage({ channel: "zokoanime", type: "state" }, o); } catch {} }, 500); };
    document.body.appendChild(f);
  });
}
const zCacheGet = (k) => { try { const v = (JSON.parse(localStorage.getItem("ap_zav")) || {})[k]; return v && Date.now() - v[1] < 12 * 3600 * 1000 ? v[0] : undefined; } catch { return undefined; } };
const zCacheSet = (k, v) => { try { const m = JSON.parse(localStorage.getItem("ap_zav")) || {}; m[k] = [v, Date.now()]; const ks = Object.keys(m); if (ks.length > 400) delete m[ks[0]]; localStorage.setItem("ap_zav", JSON.stringify(m)); } catch {} };
let zMalWorks = false;
function zProbeAny(e, tr) {
  const names = zMalWorks ? ["mal"] : [zMal ? "mal" : "", "anilist"].filter(Boolean);
  return new Promise((ok) => {
    let left = names.length;
    names.forEach((sn) => zProbeOne(e, tr, sn).then((v) => { if (v) { if (sn === "mal") zMalWorks = true; ok(true); } else if (--left === 0) ok(false); }));
  });
}
/* Dub: known instantly from the stored dub count (admin "Update counts"); anything unknown is checked in the background, all tracks at once, and cached. */
function zProbeTracks(e) {
  if (!zAny()) return;
  const dubN = Number(a.dub);
  for (const tr of ["dub"]) {
    const key = e.number + ":" + tr; if (zAvail.has(key)) continue;
    if (tr === "dub" && dubN > 0 && e.number <= dubN) { zAvail.set(key, true); continue; }
    const ck = a.anilistId + ":" + key, c = zCacheGet(ck);
    if (c !== undefined) { zAvail.set(key, c); continue; }
    zAvail.set(key, false);
    zProbeAny(e, tr).then((good) => { zAvail.set(key, good); zCacheSet(ck, good); if (good && ep === e.number) renderServers(); });
  }
}

function play(n, s) {
  ep = n; if (s) server = s;
  const e = eps.find((x) => x.number === n); if (!e) return;
  const has = (s2) => hasSrv(e, s2);
  if (!has(server)) server = ORDER.find(has) || server;
  let src = "";
  if (gate) showPoster(e, n); else { hidePoster(); src = loadSource(e, n); }
  zProbeTracks(e);
  { const ec = $("epcount"); if (ec) ec.textContent = "Ep " + n + " / " + eps[eps.length - 1].number; }
  $("ep-name").textContent = `Ep ${n}${e.title ? " - " + e.title : ""}`;
  renderServers();
  const i = eps.indexOf(e); $("prev").hidden = i === 0; $("next").hidden = i === eps.length - 1;
  document.querySelectorAll("#eplist .ep").forEach((b) => b.classList.toggle("active", Number(b.dataset.ep) === n));
  if (src) markSeen(a.animeId, n);
  const u = new URL(location.href); u.searchParams.set("ep", n); history.replaceState(null, "", u);
  countView();
  armAuto();
  if (loadCmts && lastCmtEp !== n) { lastCmtEp = n; loadCmts(n); }
}
let loadCmts = null, lastCmtEp = 0;
let counted = false;
async function countView() {
  if (counted) return; counted = true;
  const el = $("views");
  try { el.textContent = String(await bumpView(ctx, a.animeId)); }
  catch (e) { el.textContent = "–"; el.title = "Views error: " + (e.code || e.message); console.warn("views failed", e); }
}
/* Auto-next: the players are third-party iframes that do not report "ended", so this is timer based.
   When on, a "Next episode in 15s" prompt appears shortly before the usual episode length is over. */
let asiOn = localStorage.getItem("AniPulseSkip") !== "0";
function syncSkip() { const b = $("askip"); if (b) { b.setAttribute("aria-pressed", String(asiOn)); b.classList.toggle("on", asiOn); } }
let autoOn = localStorage.getItem("AniPulseAuto") === "1", autoT = null, autoC = null;
function clearAuto() { clearTimeout(autoT); clearInterval(autoC); const b = $("autob"); if (b) b.remove(); }
function armAuto() {
  clearAuto();
  const btn = $("auto"); if (btn) { btn.setAttribute("aria-pressed", String(autoOn)); btn.classList.toggle("on", autoOn); }
  const i = eps.findIndex((x) => x.number === ep);
  if (dplyr || zOn) return;
  if (!autoOn || !eps[i + 1] || !(eps[i + 1].server1 || eps[i + 1].server2 || eps[i + 1].video || zAny())) return;
  const mins = Number(String(a.duration || "").replace(/\D/g, "")) || 24;
  autoT = setTimeout(() => {
    let left = 15;
    const box = document.createElement("div"); box.id = "autob"; box.className = "autob";
    const draw = () => { box.innerHTML = `<span><i class="icon-skip-forward" aria-hidden="true"></i> Next episode in <b>${left}s</b></span><button type="button" data-a="now">Play now</button><button type="button" data-a="stop">Cancel</button>`; };
    draw(); $("w-player").appendChild(box);
    autoC = setInterval(() => { left--; if (left <= 0) { clearAuto(); step(1); } else draw(); }, 1000);
    box.addEventListener("click", (e) => { const t = e.target.closest("[data-a]"); if (!t) return; if (t.dataset.a === "now") { clearAuto(); step(1); } else clearAuto(); });
  }, Math.max(30, mins * 60 - 75) * 1000);
}
const step = (d) => { gate = false; const i = eps.findIndex((x) => x.number === ep) + d; if (eps[i]) { range = Math.floor(i / CHUNK); fillRange(); play(eps[i].number); } };

document.addEventListener("click", (e) => {
  if (e.target.closest("#pposter")) { gate = false; return play(ep); }
  if (e.target.closest("[data-ep],[data-srv],[data-aud],#next,#prev,#reload")) gate = false;
  if (e.target.closest("#srvsel")) { const m = $("servers"), open = m.hidden; m.hidden = !open; $("srvsel").setAttribute("aria-expanded", String(open)); return; }
  if (!e.target.closest(".ssel")) { const m = $("servers"); if (m && !m.hidden) { m.hidden = true; $("srvsel").setAttribute("aria-expanded", "false"); } }
  { const ab = e.target.closest("[data-aud]"); if (ab) { if (ab.dataset.aud === "dub") return play(ep, "z:dub"); return play(ep, lastSub === "z:dub" ? 3 : lastSub); } }
  if (e.target.closest("#reload")) { try { $("video1").removeAttribute("src"); } catch {} return play(ep, server); }
  if (e.target.closest("#askip")) { asiOn = !asiOn; localStorage.setItem("AniPulseSkip", asiOn ? "1" : "0"); syncSkip(); if (isZ(server)) { try { $("video1").removeAttribute("src"); } catch {} gate = false; play(ep, server); } return; }
  const b = e.target.closest("[data-ep]"); if (b) return play(Number(b.dataset.ep));
  const s = e.target.closest("[data-srv]"); if (s) return play(ep, /^\d+$/.test(s.dataset.srv) ? Number(s.dataset.srv) : s.dataset.srv);
  if (e.target.closest("#prev")) return step(-1);
  if (e.target.closest("#auto")) { autoOn = !autoOn; localStorage.setItem("AniPulseAuto", autoOn ? "1" : "0"); return armAuto(); }
  if (e.target.closest("#next")) return step(1);
  if (e.target.closest("#rprev")) { range = Math.max(0, range - 1); return fillRange(); }
  if (e.target.closest("#rnext")) { range = Math.min(Math.ceil(eps.length / CHUNK) - 1, range + 1); return fillRange(); }
  if (e.target.closest("#light")) { const on = document.body.classList.toggle("lights-off"); $("light").classList.toggle("on", on); $("light").innerHTML = on ? '<i class="icon-focus"></i> Focus on' : '<i class="icon-focus"></i> Focus'; return; }
  if (e.target.closest("#theater")) { const on = document.body.classList.toggle("theater"); $("theater").classList.toggle("on", on); return; }
  if (e.target.closest("#epview")) { const b2 = e.target.closest("#epview button"); if (b2) { $("eplist").className = "episodes " + b2.dataset.v; [...$("epview").children].forEach((x) => x.classList.toggle("on", x === b2)); } return; }
  if (e.target.closest("#wl")) { const id = a.animeId, on = getWL().includes(id); setWL(on ? getWL().filter((x) => x !== id) : [...getWL(), id]); $("wl").innerHTML = on ? '<i class="icon-plus"></i> Add to List' : '<i class="icon-check"></i> In List'; return; }
  if (e.target.closest("#dl")) { if (zOn) return; if (dplyr) { const du = directUrl(eps.find((x) => x.number === ep)); if (du && !/\.m3u8(\?|$)/i.test(du)) window.open(du, "_blank", "noopener"); return; } const src = $("video1").getAttribute("src"); if (src) window.open(src.replace("/e/", "/d/"), "_blank", "noopener"); return; }
  if (document.body.classList.contains("lights-off") && !e.target.closest("#w-media")) { document.body.classList.remove("lights-off"); $("light").classList.remove("on"); $("light").innerHTML = '<i class="icon-focus"></i> Focus'; }
});
document.addEventListener("change", (e) => { if (e.target.id === "range") { range = Number(e.target.value); fillRange(); } });
document.addEventListener("submit", (e) => {
  if (e.target.id !== "goto") return; e.preventDefault();
  const n = parseInt($("gn").value, 10), i = eps.findIndex((x) => x.number === n);
  if (i >= 0) { range = Math.floor(i / CHUNK); fillRange(); play(n); } $("gn").value = "";
});

/* ambient glow behind the player */
function setAmbient(on) {
  const el = $("amb"), b = $("ambtn"); if (!el) return;
  const img = safeUrl(a.cover) || safeUrl(a.imgUrl) || "";
  el.style.backgroundImage = on && img ? `url('${img}')` : "none"; el.classList.toggle("on", on && !!img);
  if (b) b.classList.toggle("on", on);
  localStorage.setItem("AniPulseAmb", on ? "1" : "0");
}
document.addEventListener("click", (e) => { if (e.target.closest("#ambtn")) setAmbient(!$("ambtn").classList.contains("on")); });

/* keyboard shortcuts */
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ""))) return;
  const k = e.key.toLowerCase();
  if (k === "n") step(1); else if (k === "p") step(-1);
  else if (k === "t") $("theater") && $("theater").click();
  else if (k === "l") $("light") && $("light").click();
  else if (k === "m") $("ambtn") && $("ambtn").click();
});

/* seasons / movies from AniList relations (only titles that are in the library) */
async function loadSeasons(lib) {
  const box = $("seasons"); if (!box || !a.anilistId) return;
  const key = "ap_ext2_" + a.anilistId; let d = null;
  try { d = JSON.parse(sessionStorage.getItem(key)); } catch {}
  if (!d) {
    try {
      const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: "query($id:Int){Media(id:$id,type:ANIME){format seasonYear startDate{year} relations{edges{relationType(version:2) node{id type format status episodes seasonYear startDate{year} title{romaji english} coverImage{large}}}}}}", variables: { id: Number(a.anilistId) } }) });
      const md = (await r.json())?.data?.Media || {}, j = md.relations?.edges || [];
      d = { y: md.seasonYear || md.startDate?.year || 0, f: md.format || "", rels: j.filter((e) => e.node && e.node.type === "ANIME").map((e) => ({ rel: e.relationType, id: e.node.id, format: e.node.format, y: e.node.seasonYear || e.node.startDate?.year || 0, name: e.node.title.english || e.node.title.romaji })), cast: [] };
    } catch { return; }
  }
  const by = new Map(lib.filter((c) => c.anilistId).map((c) => [Number(c.anilistId), c]));
  const own = (d.rels || []).map((r) => ({ r, c: by.get(r.id) })).filter((x) => x.c);
  if (!own.length) return;
  seasonChips(own, d);
  box.hidden = false;
  box.innerHTML = `<div class="rh"><h2 class="serif"><i class="icon-layers" aria-hidden="true"></i> Seasons &amp; movies</h2><span>${own.length}</span></div><div class="slist">${own.map(({ r, c }) => `<a class="sl" href="watch?id=${encodeURIComponent(c.animeId)}">${safeUrl(c.imgUrl) ? `<img src="${esc(c.imgUrl)}" alt="" loading="lazy">` : "<span></span>"}<span class="st"><b>${esc(c.name)}</b><small>${esc((r.rel || "").replace("_", " ").toLowerCase())}${r.format ? " · " + esc(String(r.format).replace("_", " ")) : ""}</small></span><i class="icon-play"></i></a>`).join("")}</div>`;
}

/* keep the episodes panel exactly as tall as the player column (no dead space) */
(function () {
  const fit = () => {
    const l = document.querySelector(".wt-left"), p = $("episodes"); if (!l || !p) return;
    if (matchMedia("(min-width:1101px)").matches && !document.body.classList.contains("theater")) { p.style.height = l.offsetHeight + "px"; p.style.maxHeight = "none"; }
    else { p.style.height = ""; p.style.maxHeight = ""; }
  };
  const start = () => { const l = document.querySelector(".wt-left"); if (!l) return setTimeout(start, 300); fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(l); addEventListener("resize", fit); document.addEventListener("click", (e) => { if (e.target.closest("#theater")) setTimeout(fit, 50); }); };
  start();
})();

/* season chips above the episode list: S1, S2 … / Movie / OVA, current one highlighted */
function seasonChips(own, d) {
  const box = $("eseas"); if (!box) return;
  const seen = new Set(), items = [];
  [...own.map(({ r, c }) => ({ c, y: r.y || 0, f: r.format || "" })), { c: a, y: d.y || 0, f: d.f || "TV", cur: true }].forEach((x) => { if (seen.has(x.c.animeId)) return; seen.add(x.c.animeId); items.push(x); });
  if (items.length < 2) return;
  items.sort((p, q) => (p.y || 9999) - (q.y || 9999));
  let n = 0, mv = 0;
  items.forEach((x) => { const f = String(x.f).toUpperCase(); x.l = f === "TV" || f === "TV_SHORT" ? "S" + ++n : f === "MOVIE" ? (items.filter((z) => String(z.f).toUpperCase() === "MOVIE").length > 1 ? "Movie " + ++mv : "Movie") : f === "SPECIAL" ? "Special" : f || "Other"; });
  box.hidden = false;
  box.innerHTML = `<div class="rh"><h2 class="serif"><i class="icon-layers" aria-hidden="true"></i> Seasons</h2><span>${items.length}</span></div><div class="sch-row">` + items.map((x) => `<a class="sch${x.cur ? " on" : ""}" href="watch?id=${encodeURIComponent(x.c.animeId)}" title="${esc(x.c.name)}"${x.cur ? ' aria-current="true"' : ""}>${safeUrl(x.c.imgUrl) ? `<img src="${esc(x.c.imgUrl)}" alt="" loading="lazy">` : ""}<b>${esc(x.l)}</b></a>`).join("") + "</div>";
}
