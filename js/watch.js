import { $, esc, safeUrl, plain, genresOf, card, row, init, loadLibrary, slugOk, fail, bumpView, waShare } from "./common.js";

const CHUNK = 100;
const qs = new URLSearchParams(location.search);
let ctx, a, eps = [], cfg = {}, ep = 1, server = 1, range = 0;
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
  eps = (Array.isArray(a.episodes) ? a.episodes : []).slice().sort((x, y) => x.number - y.number);
  if (!eps.length) return msg("No episodes yet.", "Episodes for this title haven't been added.");
  ep = Number(qs.get("ep")) || (eps.find((e) => e.server1 || e.server2) || eps[0]).number;
  if (!eps.some((e) => e.number === ep)) ep = eps[0].number;
  range = Math.floor(eps.findIndex((e) => e.number === ep) / CHUNK);
  document.title = `Watch ${a.name} · AniPulse`;
  layout(lib);
  play(ep);
})();

function msg(t, p) { $("content").innerHTML = `<div class="empty"><h2>${esc(t)}</h2><p>${esc(p || "")}</p><p style="margin-top:16px"><a class="btn p" href="home"><i class="icon-arrow-left" aria-hidden="true"></i> Back to library</a></p></div>`; }

function layout(lib) {
  const g = genresOf(a);
  const picks = lib.filter((c) => c.editorPick && c.animeId !== a.animeId).slice(0, 8);
  const rel = lib.filter((c) => c.animeId !== a.animeId).map((c) => ({ c, n: genresOf(c).filter((x) => g.includes(x)).length })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).slice(0, 12).map((x) => x.c);
  const meta = [["Type", a.type], ["Studios", (a.studios || []).join(", ")], ["Season", [a.season, a.releaseDate].filter(Boolean).join(" ")], ["Status", String(a.status || "").replace("_", " ")], ["Episodes", [a.sub, a.totalEpisodes].filter(Boolean).join("/")], ["Rating", a.score ? a.score + "%" : ""], ["Duration", a.duration ? a.duration + " mins" : ""]].filter((r) => r[1]);
  $("content").innerHTML = `
  <div class="aside-wrapper"><aside class="main">
    <div class="anime_name"><h2 class="title-h">${esc(a.name)}</h2></div>
    <div id="w-media"><div id="w-player"><div id="player"><iframe id="video1" allow="autoplay; fullscreen" allowfullscreen referrerpolicy="no-referrer" title="Player"></iframe><div id="pmsg" class="pmsg" hidden></div></div>
      <div id="controls"><div class="left"><button class="ctrl" id="light"><i class="icon-lightbulb" aria-hidden="true"></i> Light</button><button class="ctrl" id="dl"><i class="icon-download" aria-hidden="true"></i> Download</button><a class="ctrl" id="share" target="_blank" rel="noopener" href="${esc(waShare("Watch " + a.name + " online in HD with Sub/Dub free on AniPulse"))}"><i class="icon-message-circle" aria-hidden="true"></i> Share</a>${safeUrl(cfg.telegramUrl) ? `<a class="ctrl" id="report" target="_blank" rel="noopener" href="${esc(cfg.telegramUrl)}"><i class="icon-send" aria-hidden="true"></i> Report</a>` : ""}</div>
      <div class="right"><button class="ctrl" id="auto" aria-pressed="false" title="Auto-play next episode (timer based)"><i class="icon-skip-forward" aria-hidden="true"></i> Auto-next</button><button class="ctrl" id="prev" aria-label="Previous episode"><i class="icon-chevron-left" aria-hidden="true"></i></button><button class="ctrl" id="next" aria-label="Next episode"><i class="icon-chevron-right" aria-hidden="true"></i></button></div></div></div></div>
    <div class="player-servers"><div class="ps-status"><strong>You're watching <b id="ep-name"></b></strong><strong>Views <b><i class="icon-eye" aria-hidden="true"></i> <span id="views">–</span></b></strong></div>
      <div class="servers" id="servers"></div></div>
    <div id="episodes"><div class="ep-section"><div class="head"><div class="range">${eps.length > CHUNK ? '<button id="rprev" aria-label="Previous range">‹</button>' : ""}<select id="range" aria-label="Episode range"></select>${eps.length > CHUNK ? '<button id="rnext" aria-label="Next range">›</button>' : ""}</div>
      <form id="goto"><label for="gn">Go to episode</label><input id="gn" inputmode="numeric" maxlength="5" placeholder="${ep}"><button class="btn p" type="submit">GO</button></form></div>
      <ul class="episodes" id="eplist"></ul></div></div>
    <div class="info-box"><div class="info-img">${safeUrl(a.imgUrl) ? `<img src="${esc(a.imgUrl)}" alt="${esc(a.name)}">` : ""}</div>
      <div class="info-content"><h2 class="title-h">${esc(a.name)}</h2>
        ${a.jname && a.jname !== a.name ? `<div class="alias">${esc([a.jname, ...(a.synonyms || [])].join(", "))}</div>` : ""}
        <div class="film-stats"><span class="tick">HD</span>${a.sub ? '<span class="tick sub"><i class="icon-captions" aria-hidden="true"></i> SUB</span>' : ""}${a.dub ? '<span class="tick dub"><i class="icon-mic" aria-hidden="true"></i> DUB</span>' : ""}${a.hindi ? '<span class="tick hindi"><i class="icon-languages" aria-hidden="true"></i> HINDI</span>' : ""}<span>${esc(a.type || "")}</span>${a.duration ? `<span>${esc(a.duration)}m</span>` : ""}</div>
        <p class="film-description">${esc(plain(a.description))}</p>
        <div class="meta">${meta.map(([k, v]) => `<div>${esc(k)}: <b>${esc(v)}</b></div>`).join("")}${g.length ? `<div class="g">Genre: ${g.map((x) => `<a href="browse?genre=${encodeURIComponent(x)}">${esc(x)}</a>`).join("")}</div>` : ""}</div>
        <p style="margin-top:14px"><a class="btn s" href="anime?id=${encodeURIComponent(a.animeId)}"><i class="icon-book-open" aria-hidden="true"></i> View Anime Details</a></p></div></div>
  </aside>
  <aside class="sidebar">${picks.length ? `<section id="editor-choice"><div class="head"><div class="title"><i class="icon-award" aria-hidden="true"></i> Editor Choice</div></div><div class="side-items">${picks.map((c) => row(c)).join("")}</div></section>` : ""}</aside></div>
  ${rel.length ? `<section class="block-seasons"><div class="head"><div class="title"><i class="icon-layers" aria-hidden="true"></i> You may also like</div></div><div class="grid-all">${rel.map(card).join("")}</div></section>` : ""}`;
  fillRange();
}

function fillRange() {
  const n = Math.ceil(eps.length / CHUNK);
  $("range").innerHTML = Array.from({ length: n }, (_, i) => { const lo = eps[i * CHUNK].number, hi = eps[Math.min((i + 1) * CHUNK, eps.length) - 1].number; return `<option value="${i}">${lo}-${hi}</option>`; }).join("");
  $("range").value = String(range);
  const seenSet = seen();
  $("eplist").innerHTML = eps.slice(range * CHUNK, (range + 1) * CHUNK).map((e) => {
    const ok = e.server1 || e.server2;
    return `<li><button class="ep${e.number === ep ? " active" : ""}${seenSet.has(a.animeId + ":" + e.number) ? " visited" : ""}${ok ? "" : " soon"}" data-ep="${e.number}" title="${esc(e.title || "Episode " + e.number)}${ok ? "" : " (coming soon)"}">${e.number}</button></li>`;
  }).join("");
}

const base = (u) => { u = String(u || "").trim(); return /^https:\/\//i.test(u) ? u.replace(/\/*$/, "/") : ""; };
function srcFor(e, s) { const id = s === 2 ? e.server2 : e.server1, b = base(s === 2 ? cfg.server2Api : cfg.server1Api); return id && b ? `${b}e/${encodeURIComponent(id)}.html` : ""; }

function play(n, s) {
  ep = n; if (s) server = s;
  const e = eps.find((x) => x.number === n); if (!e) return;
  if (!(server === 1 ? e.server1 : e.server2) && (server === 1 ? e.server2 : e.server1)) server = server === 1 ? 2 : 1;
  const src = srcFor(e, server);
  const msgBox = $("pmsg"), fr = $("video1");
  if (src) { msgBox.hidden = true; fr.hidden = false; if (fr.getAttribute("src") !== src) fr.src = src; }
  else { fr.hidden = true; fr.removeAttribute("src"); msgBox.hidden = false; msgBox.textContent = !base(server === 2 ? cfg.server2Api : cfg.server1Api) && (e.server1 || e.server2) ? "Player servers are not configured yet (Admin panel → Settings)." : "This episode isn't available yet."; }
  $("ep-name").textContent = `Ep ${n}${e.title ? " - " + e.title : ""}`;
  $("servers").innerHTML = [1, 2].filter((s2) => e["server" + s2]).map((s2) => `<button class="srv${server === s2 ? " active" : ""}" data-srv="${s2}">Server ${s2}</button>`).join("");
  const i = eps.indexOf(e); $("prev").hidden = i === 0; $("next").hidden = i === eps.length - 1;
  document.querySelectorAll("#eplist .ep").forEach((b) => b.classList.toggle("active", Number(b.dataset.ep) === n));
  if (src) markSeen(a.animeId, n);
  const u = new URL(location.href); u.searchParams.set("ep", n); history.replaceState(null, "", u);
  countView();
  armAuto();
}
let counted = false;
async function countView() {
  if (counted) return; counted = true;
  const el = $("views");
  try { el.textContent = String(await bumpView(ctx, a.animeId)); }
  catch (e) { el.textContent = "–"; el.title = "Views error: " + (e.code || e.message); console.warn("views failed", e); }
}
/* Auto-next: the players are third-party iframes that do not report "ended", so this is timer based.
   When on, a "Next episode in 15s" prompt appears shortly before the usual episode length is over. */
let autoOn = localStorage.getItem("AniPulseAuto") === "1", autoT = null, autoC = null;
function clearAuto() { clearTimeout(autoT); clearInterval(autoC); const b = $("autob"); if (b) b.remove(); }
function armAuto() {
  clearAuto();
  const btn = $("auto"); if (btn) { btn.setAttribute("aria-pressed", String(autoOn)); btn.classList.toggle("on", autoOn); }
  const i = eps.findIndex((x) => x.number === ep);
  if (!autoOn || !eps[i + 1] || !(eps[i + 1].server1 || eps[i + 1].server2)) return;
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
const step = (d) => { const i = eps.findIndex((x) => x.number === ep) + d; if (eps[i]) { range = Math.floor(i / CHUNK); fillRange(); play(eps[i].number); } };

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ep]"); if (b) return play(Number(b.dataset.ep));
  const s = e.target.closest("[data-srv]"); if (s) return play(ep, Number(s.dataset.srv));
  if (e.target.closest("#prev")) return step(-1);
  if (e.target.closest("#auto")) { autoOn = !autoOn; localStorage.setItem("AniPulseAuto", autoOn ? "1" : "0"); return armAuto(); }
  if (e.target.closest("#next")) return step(1);
  if (e.target.closest("#rprev")) { range = Math.max(0, range - 1); return fillRange(); }
  if (e.target.closest("#rnext")) { range = Math.min(Math.ceil(eps.length / CHUNK) - 1, range + 1); return fillRange(); }
  if (e.target.closest("#light")) { const on = document.body.classList.toggle("lights-off"); $("light").innerHTML = on ? '<i class="icon-lightbulb"></i> Light on' : '<i class="icon-lightbulb"></i> Light'; return; }
  if (e.target.closest("#dl")) { const src = $("video1").getAttribute("src"); if (src) window.open(src.replace("/e/", "/d/"), "_blank", "noopener"); return; }
  if (document.body.classList.contains("lights-off") && !e.target.closest("#w-media")) { document.body.classList.remove("lights-off"); $("light").innerHTML = '<i class="icon-lightbulb"></i> Light'; }
});
document.addEventListener("change", (e) => { if (e.target.id === "range") { range = Number(e.target.value); fillRange(); } });
document.addEventListener("submit", (e) => {
  if (e.target.id !== "goto") return; e.preventDefault();
  const n = parseInt($("gn").value, 10), i = eps.findIndex((x) => x.number === n);
  if (i >= 0) { range = Math.floor(i / CHUNK); fillRange(); play(n); } $("gn").value = "";
});
