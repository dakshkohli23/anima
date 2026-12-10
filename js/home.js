import { mountSchedule } from "./schedule.js";
import { $, esc, safeUrl, genresOf, plain, card, row, init, loadLibrary, fail, getWL } from "./common.js";

const PAGE = 36;
let lib = [], picks = [], tab = "ALL", shown = PAGE, slide = 0, timer;
const TABS = [["ALL", "All"], ["TV", "TV"], ["MOVIE", "Movies"], ["OVA", "OVA"], ["ONA", "ONA"], ["SPECIAL", "Special"]];
const byScore = (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0);
const status = (c) => String(c.status || "").toUpperCase();

(async function main() {
  const ctx = await init();
  $("content").innerHTML = `<div class="grid-all" style="padding-top:28px" aria-busy="true">${Array.from({ length: 12 }, () => '<div class="sk"></div>').join("")}</div>`;
  try { lib = await loadLibrary(ctx); }
  catch (e) { fail("home", e); $("content").innerHTML = `<p class="err" role="alert">Couldn't load the library. Try again in a moment.<br><small>${esc(e.code || "unknown")}</small></p>`; return; }
  picks = await heroSlides(ctx);
  if (!lib.length) { $("content").innerHTML = `<div class="empty"><p class="eyebrow">Library</p><h2>Nothing here yet.</h2><p>Add anime from the Admin panel.</p></div>`; return; }
  renderSpotlight(); renderBody();
})();

/* ---------- slides: admin-controlled (config/hero); falls back to Editor's Picks until customised ---------- */
async function heroSlides(ctx) {
  let cfg = null;
  try { const d = await ctx.F.getDoc(ctx.F.doc(ctx.db, "config", "hero")); if (d.exists()) cfg = d.data(); } catch {}
  if (!cfg || !Array.isArray(cfg.items)) return lib.filter((c) => c.editorPick).slice(0, 10);
  const byId = new Map(lib.map((c) => [c.animeId, c]));
  return cfg.items.slice(0, 15).map((x) => { const c = byId.get(x.animeId); return c ? { ...c, _label: String(x.label || ""), _banner: safeUrl(x.banner) } : null; }).filter(Boolean);
}

/* ---------- spotlight slider ---------- */
function renderSpotlight() {
  const box = $("hero");
  if (!picks.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<section id="spotlight-anime" aria-label="Spotlight"><div class="swiper">
    ${picks.map((c, i) => {
      const bg = c._banner || safeUrl(c.cover) || safeUrl(c.imgUrl), img = safeUrl(c.imgUrl) || bg;
      const tags = [c.type, c.duration ? c.duration + "m" : "", c.releaseDate, genresOf(c).slice(0, 3).join(", ")].filter(Boolean);
      return `<div class="slide${i === 0 ? " on" : ""}" data-i="${i}" ${i ? 'aria-hidden="true"' : ""}>
        <div class="bg" ${bg ? `style="background-image:url('${esc(bg)}')"` : ""}></div>
        <div class="container inner"><div class="info">
          <span class="spot">${esc(c._label || "Spotlight #" + (i + 1))}</span>
          <h2 class="title">${esc(c.name)}</h2>
          <div class="tags">${tags.map((t) => `<span>${esc(t)}</span>`).join("")}${c.sub ? `<span class="sub">SUB ${esc(c.sub)}</span>` : ""}${c.dub ? `<span class="dub">DUB ${esc(c.dub)}</span>` : ""}</div>
          <p class="desc">${esc(plain(c.description).slice(0, 240))}</p>
          <div class="bottom"><a class="btn p" href="watch.html?id=${encodeURIComponent(c.animeId)}&ep=1"><i class="bi bi-collection-play" aria-hidden="true"></i> Watch now</a><a class="btn s" href="anime.html?id=${encodeURIComponent(c.animeId)}"><i class="bi bi-info-square" aria-hidden="true"></i> Get Info</a></div>
        </div>${img ? `<img class="swiper-poster" src="${esc(img)}" alt="">` : ""}</div></div>`;
    }).join("")}
    ${picks.length > 1 ? `<button class="nav prev" aria-label="Previous">‹</button><button class="nav next" aria-label="Next">›</button>
    <div class="dots">${picks.map((_, i) => `<button data-d="${i}" aria-label="Slide ${i + 1}" ${i === 0 ? 'aria-current="true"' : ""}></button>`).join("")}</div>` : ""}
  </div></section>`;
  if (picks.length > 1) { start(); box.addEventListener("mouseenter", () => clearInterval(timer)); box.addEventListener("mouseleave", start); }
}
const start = () => { clearInterval(timer); timer = setInterval(() => go(slide + 1), 6000); };
function go(n) {
  slide = (n + picks.length) % picks.length;
  document.querySelectorAll("#hero .slide").forEach((s, i) => { s.classList.toggle("on", i === slide); s.setAttribute("aria-hidden", String(i !== slide)); });
  document.querySelectorAll("#hero .dots button").forEach((b, i) => b.toggleAttribute("aria-current", i === slide));
}

/* ---------- body: main column + sidebar + top tables ---------- */
function renderBody() {
  const list = tab === "ALL" ? lib : lib.filter((c) => String(c.type || "").toUpperCase() === tab);
  const page = list.slice(0, shown);
  const top = [...lib].sort(byScore).filter((c) => c.score).slice(0, 10);
  const newest = lib.slice(0, 10);
  const airing = lib.filter((c) => status(c) === "RELEASING").sort(byScore).slice(0, 6);
  const popular = [...lib].sort(byScore).filter((c) => c.score).slice(0, 6);
  const done = lib.filter((c) => status(c) === "FINISHED").sort(byScore).slice(0, 6);
  const genreCount = new Map();
  for (const c of lib) for (const g of genresOf(c)) genreCount.set(g, (genreCount.get(g) || 0) + 1);
  const genres = [...genreCount].sort((a, b) => b[1] - a[1]).slice(0, 24);

  $("content").innerHTML = `
  <div class="aside-wrapper">
    <aside class="main">
      <section id="recent-update">
        <div class="head"><div class="title"><i class="fa-solid fa-fire" aria-hidden="true"></i> Recently Added</div>
          <div class="text-tabs">${TABS.map(([k, l]) => `<button class="tab${tab === k ? " active" : ""}" data-tab="${k}">${l}</button>`).join("")}</div></div>
        ${page.length ? `<div class="grid-all">${page.map(card).join("")}</div>${list.length > shown ? '<button class="more" id="more">Load more</button>' : ""}` : '<div class="empty"><h2>No titles here yet.</h2></div>'}
      </section>
    </aside>
    <aside class="sidebar">
      <section id="top-anime">
        <div class="head"><div class="title"><i class="fa-solid fa-trophy" aria-hidden="true"></i> Top Anime</div>
          <div class="text-tabs"><button class="tab active" data-side="top">Top Rated</button><button class="tab" data-side="new">New</button></div></div>
        <div class="side-items" id="side-list">${top.length ? top.map((c) => row(c, true)).join("") : newest.map((c) => row(c, true)).join("")}</div>
      </section>
      ${genres.length ? `<section id="genres"><div class="head"><div class="title"><i>#</i> Genres</div></div>
        <div class="genre-chips">${genres.map(([g, n]) => `<a href="browse.html?genre=${encodeURIComponent(g)}">${esc(g)} <small>${n}</small></a>`).join("")}</div></section>` : ""}
    </aside>
  </div>
  <div class="top-tables">
    ${[["Top Airing", airing], ["Most Popular", popular], ["Completed", done]].map(([t, l]) => `<section><div class="head"><div class="title">${t}</div></div>
      <div class="side-items">${l.length ? l.map((c) => row(c)).join("") : '<p class="muted">Nothing yet.</p>'}</div></section>`).join("")}
  </div>`;
  continueRow();
  if (!document.querySelector("#schedule .schedule")) mountSchedule($("schedule"), lib);
  window._side = { top: top.length ? top : newest, new: newest };
}

/* Continue Watching: last episode opened per title, stored in this browser */
function lastMap() { try { return JSON.parse(localStorage.getItem("AniPulseLast")) || {}; } catch { return {}; } }
function continueRow() {
  const box = $("continue"), m = lastMap(), byId = new Map(lib.map((c) => [c.animeId, c]));
  const items = Object.entries(m).filter(([id]) => byId.has(id)).sort((a, b) => b[1].t - a[1].t).slice(0, 12);
  if (!items.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<section class="cw"><div class="head"><div class="title"><i class="bi bi-clock-history" aria-hidden="true"></i> Continue Watching</div></div>
    <div class="cw-row">${items.map(([id, v]) => { const c = byId.get(id), img = safeUrl(c.imgUrl || c.cover);
      return `<div class="cw-item"><a class="cw-card" href="watch.html?id=${encodeURIComponent(id)}&ep=${Number(v.ep) || 1}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<span class="cw-play"><i class="fa-solid fa-play" aria-hidden="true"></i></span><span class="cw-info"><b>${esc(c.name)}</b><small>Episode ${Number(v.ep) || 1}</small></span></a><button class="cw-rm" data-cwrm="${esc(id)}" aria-label="Remove ${esc(c.name)} from Continue Watching"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`; }).join("")}</div></section>`;
}

document.addEventListener("click", (e) => {
  const rm = e.target.closest("[data-cwrm]");
  if (rm) { const m = lastMap(); delete m[rm.dataset.cwrm]; try { localStorage.setItem("AniPulseLast", JSON.stringify(m)); } catch {} continueRow(); return; }
  const t = e.target.closest("[data-tab]"); if (t) { tab = t.dataset.tab; shown = PAGE; renderBody(); return; }
  const s = e.target.closest("[data-side]");
  if (s) { const k = s.dataset.side; s.parentElement.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === s)); $("side-list").innerHTML = (k === "top" ? window._side.top : window._side.new).map((c) => row(c, true)).join(""); return; }
  if (e.target.closest("#more")) { shown += PAGE; renderBody(); return; }
  if (e.target.closest(".swiper .next")) { go(slide + 1); return; }
  if (e.target.closest(".swiper .prev")) { go(slide - 1); return; }
  const d = e.target.closest("[data-d]"); if (d) go(Number(d.dataset.d));
});
