import { mountSchedule } from "./schedule.js";
import { mountWeather } from "./weather.js";
import { $, esc, safeUrl, genresOf, plain, card, row, init, loadLibrary, fail, getWL, setWL } from "./common.js";

const PAGE = 36;
let lib = [], picks = [], tab = "ALL", shown = PAGE, slide = 0;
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

/* ---------- hero v3: trending showcase (3D poster carousel + big type), auto-rotates ---------- */
const TYPE_ICON = { TV: "tv", MOVIE: "film", OVA: "disc-3", ONA: "wifi", SPECIAL: "sparkles" };
const wlHas = (id) => getWL().includes(id);
function offsetOf(i) { const n = picks.length; let o = ((i - slide) % n + n) % n; if (o > n / 2) o -= n; return o; }
function placeCards() {
  document.querySelectorAll("#hero .cf-card").forEach((el, i) => { const o = offsetOf(i), ao = Math.abs(o); el.style.setProperty("--o", o); el.style.setProperty("--ao", Math.min(ao, 3)); el.style.zIndex = String(20 - ao); el.classList.toggle("far", ao > 2); el.classList.toggle("act", o === 0); el.tabIndex = o === 0 ? 0 : -1; });
}
function renderSpotlight() {
  const box = $("hero");
  const genreCount = new Map();
  for (const c of lib) for (const g of genresOf(c)) genreCount.set(g, (genreCount.get(g) || 0) + 1);
  const gtop = [...genreCount].sort((x, y) => y[1] - x[1]).slice(0, 6);
  const quick = `<div class="container quick-wrap"><div class="quick gl">
      <div class="wx" id="wx"></div>
      <p class="eyebrow">${lib.length} titles • ${genreCount.size} genres</p>
      <h2>What are we watching today?</h2>
      <form class="qform" action="browse" role="search"><i class="icon-search" aria-hidden="true"></i><input name="q" type="search" placeholder="Search anime, movies, genres..." maxlength="80" aria-label="Search anime" autocomplete="off"><button class="btn p" type="submit">Search</button></form>
      <div class="qchips">${gtop.map(([g]) => `<a href="browse?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join("")}<button type="button" class="surprise" id="surprise"><i class="icon-dices" aria-hidden="true"></i> Surprise me</button></div>
    </div></div>`;
  if (!picks.length) { box.innerHTML = quick; mountWeather($("wx")); return; }
  const n = picks.length, pad = (x) => String(x).padStart(2, "0");
  const ring = (s) => { const p = Math.max(0, Math.min(100, Number(s) || 0)); return `<span class="ring" style="--p:${p}"><b>${p}</b><small>%</small></span>`; };
  box.innerHTML = `<section id="spotlight-anime" aria-label="Trending spotlight"><div class="swiper hero3" tabindex="-1">
    ${picks.map((c, i) => { const bg = c._banner || safeUrl(c.cover), poster = safeUrl(c.imgUrl);
      return `<div class="slide${i === 0 ? " on" : ""}" data-i="${i}" ${i ? 'aria-hidden="true"' : ""}><div class="bg${bg ? "" : " soft"}" style="background-image:url('${esc(bg || poster || "")}')"></div></div>`; }).join("")}
    <div class="h3-orb o1"></div><div class="h3-orb o2"></div>
    <div class="container h3-grid">
      <div class="h3-left">
        ${picks.map((c, i) => { const tags = genresOf(c).slice(0, 3);
          return `<article class="h3-info${i === 0 ? " on" : ""}" data-i="${i}" ${i ? 'aria-hidden="true"' : ""}>
            <span class="spot"><i class="icon-flame" aria-hidden="true"></i> ${esc(c._label || "Trending #" + (i + 1))}</span>
            <h2 class="title">${esc(c.name)}</h2>
            <div class="h3-meta cl">${[c.score ? `<span class="cc sc"><i class="icon-star"></i>${(Number(c.score) / 10).toFixed(1)}</span>` : "", c.status ? `<span class="cc st${/releasing/i.test(c.status) ? " live" : ""}"><i class="dot"></i>${/releasing/i.test(c.status) ? "Airing" : /finished/i.test(c.status) ? "Completed" : esc(String(c.status).replace("_", " "))}</span>` : "", c.type ? `<span class="cc"><i class="icon-tv"></i>${esc(String(c.type).toUpperCase())}</span>` : "", c.releaseDate ? `<span class="cc"><i class="icon-calendar-days"></i>${esc(c.releaseDate)}</span>` : "", c.duration ? `<span class="cc"><i class="icon-clock"></i>${esc(c.duration)} min</span>` : ""].join("")}</div>
            <div class="h3-meta cl">${c.sub ? `<span class="cc l-sub"><i class="icon-captions"></i>Sub ${esc(c.sub)}</span>` : ""}${c.dub ? `<span class="cc l-dub"><i class="icon-mic"></i>Dub ${esc(c.dub)}</span>` : ""}${c.hindi ? `<span class="cc l-hin"><i class="icon-languages"></i>Hindi ${esc(c.hindi)}</span>` : ""}</div>
            ${tags.length ? `<div class="h3-tags">${tags.map((g) => `<a href="browse?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join("<i>•</i>")}</div>` : ""}
            <p class="desc">${esc(plain(c.description).slice(0, 170))}</p>
            <div class="bottom"><a class="btn p big" href="watch?id=${encodeURIComponent(c.animeId)}&ep=1"><i class="icon-play" aria-hidden="true"></i> Watch now</a><a class="btn s" href="anime?id=${encodeURIComponent(c.animeId)}"><i class="icon-info" aria-hidden="true"></i> Details</a><button class="btn s icon" data-wl="${esc(c.animeId)}" aria-label="Add to watch list" aria-pressed="${wlHas(c.animeId)}"><i class="${wlHas(c.animeId) ? "icon-check" : "icon-plus"}" aria-hidden="true"></i></button></div>
          </article>`; }).join("")}
      </div>
      <div class="h3-right"><div class="cf" aria-label="Trending posters">
        ${picks.map((c, i) => { const p = safeUrl(c.imgUrl) || safeUrl(c.cover);
          return `<div class="cf-card" data-go="${i}" role="button" aria-label="${esc(c.name)}">${p ? `<img src="${esc(p)}" alt="" loading="${i < 3 ? "eager" : "lazy"}">` : ""}<span class="rk">${pad(i + 1)}</span><a class="cf-open" href="anime?id=${encodeURIComponent(c.animeId)}" aria-label="Open ${esc(c.name)}"><i class="icon-play" aria-hidden="true"></i></a></div>`; }).join("")}
      </div></div>
    </div>
    ${n > 1 ? `<div class="h3-ctrl"><button class="nav prev" aria-label="Previous"><i class="icon-arrow-left" aria-hidden="true"></i></button><div class="cnt"><b id="h3n">01</b><span>/ ${pad(n)}</span></div><div class="bar"><span class="fill"></span></div><button class="nav next" aria-label="Next"><i class="icon-arrow-right" aria-hidden="true"></i></button></div>` : ""}
  </div></section>${quick}`;
  mountWeather($("wx"));
  const st = box.querySelector(".swiper");
  placeCards();
  if (matchMedia("(hover:hover)").matches) { const cf = box.querySelector(".cf"); st.addEventListener("mousemove", (e) => { const r = st.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; cf.style.transform = `perspective(1200px) rotateY(${x * -8}deg) rotateX(${y * 6}deg)`; }); st.addEventListener("mouseleave", () => { cf.style.transform = ""; }); }
  if (n > 1) {
    st.querySelector(".fill").addEventListener("animationend", () => go(slide + 1));
    let x0 = null;
    st.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    st.addEventListener("touchend", (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) go(slide + (dx < 0 ? 1 : -1)); });
  }
}
function go(n) {
  slide = (n + picks.length) % picks.length;
  document.querySelectorAll("#hero .slide").forEach((s, i) => { s.classList.toggle("on", i === slide); s.setAttribute("aria-hidden", String(i !== slide)); });
  document.querySelectorAll("#hero .h3-info").forEach((s, i) => { s.classList.toggle("on", i === slide); s.setAttribute("aria-hidden", String(i !== slide)); });
  const f = document.querySelector("#hero .h3-ctrl .fill"); if (f) { f.style.animation = "none"; void f.offsetWidth; f.style.animation = ""; }
  const c = document.getElementById("h3n"); if (c) c.textContent = String(slide + 1).padStart(2, "0");
  placeCards();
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

  const typeCount = new Map();
  for (const c of lib) { const t = String(c.type || "").toUpperCase(); if (t) typeCount.set(t, (typeCount.get(t) || 0) + 1); }
  const tiles = [...typeCount].sort((x, y) => y[1] - x[1]);
  const gnames = genres.map((x) => x[0]), gpick = gnames.length ? gnames[Math.floor(Date.now() / 864e5) % Math.min(gnames.length, 8)] : "";
  const glist = gpick ? lib.filter((c) => genresOf(c).includes(gpick)).slice(0, 12) : [];
  const t10 = (top.length >= 5 ? top : newest).slice(0, 10);
  $("content").innerHTML = `
  ${tiles.length > 1 ? `<section class="tiles" aria-label="Browse by type"><div class="head"><div class="title"><i class="icon-layout-grid" aria-hidden="true"></i> Browse by Type</div></div>
    <div class="tile-row">${tiles.map(([t, n]) => `<a class="tile" href="browse?type=${encodeURIComponent(t)}"><i class="icon-${TYPE_ICON[t] || "clapperboard"}" aria-hidden="true"></i><b>${esc({ TV: "TV Series", MOVIE: "Movies" }[t] || t)}</b><small>${n} title${n === 1 ? "" : "s"}</small></a>`).join("")}</div></section>` : ""}
  <div class="aside-wrapper">
    <aside class="main">
      <section id="recent-update">
        <div class="head"><div class="title"><i class="icon-flame" aria-hidden="true"></i> Recently Added</div>
          <div class="text-tabs">${TABS.map(([k, l]) => `<button class="tab${tab === k ? " active" : ""}" data-tab="${k}">${l}</button>`).join("")}</div></div>
        ${page.length ? `<div class="grid-all">${page.map(card).join("")}</div>${list.length > shown ? '<button class="more" id="more">Load more</button>' : ""}` : '<div class="empty"><h2>No titles here yet.</h2></div>'}
      </section>
    </aside>
    <aside class="sidebar">
      <section id="top-anime">
        <div class="head"><div class="title"><i class="icon-trophy" aria-hidden="true"></i> Top Anime</div>
          <div class="text-tabs"><button class="tab active" data-side="top">Top Rated</button><button class="tab" data-side="new">New</button></div></div>
        <div class="side-items" id="side-list">${top.length ? top.map((c) => row(c, true)).join("") : newest.map((c) => row(c, true)).join("")}</div>
      </section>
      ${genres.length ? `<section id="genres"><div class="head"><div class="title"><i>#</i> Genres</div></div>
        <div class="genre-chips">${genres.map(([g, n]) => `<a href="browse?genre=${encodeURIComponent(g)}">${esc(g)} <small>${n}</small></a>`).join("")}</div></section>` : ""}
    </aside>
  </div>
  <section class="t10"><div class="head"><div class="title"><i class="icon-trophy" aria-hidden="true"></i> Top 10</div></div>
    <div class="t10-row">${t10.map((c, i) => `<div class="t10-item"><span class="n">${i + 1}</span>${card(c)}</div>`).join("")}</div></section>
  ${gpick ? `<section class="grail"><div class="head"><div class="title"><i class="icon-zap" aria-hidden="true"></i> Today's Genre: ${esc(gpick)}</div><a class="count" href="browse?genre=${encodeURIComponent(gpick)}">View all <i class="icon-arrow-right" aria-hidden="true"></i></a></div>
    <div class="t10-row g-row">${glist.map((c) => `<div class="g-item">${card(c)}</div>`).join("")}</div></section>` : ""}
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
  box.innerHTML = `<section class="cw"><div class="head"><div class="title"><i class="icon-history" aria-hidden="true"></i> Continue Watching</div></div>
    <div class="cw-row">${items.map(([id, v]) => { const c = byId.get(id), img = safeUrl(c.imgUrl || c.cover);
      return `<div class="cw-item"><a class="cw-card" href="watch?id=${encodeURIComponent(id)}&ep=${Number(v.ep) || 1}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<span class="cw-play"><i class="icon-play" aria-hidden="true"></i></span><span class="cw-info"><b>${esc(c.name)}</b><small>Episode ${Number(v.ep) || 1}</small></span></a><button class="cw-rm" data-cwrm="${esc(id)}" aria-label="Remove ${esc(c.name)} from Continue Watching"><i class="icon-x" aria-hidden="true"></i></button></div>`; }).join("")}</div></section>`;
}

document.addEventListener("click", (e) => {
  const rm = e.target.closest("[data-cwrm]");
  if (rm) { const m = lastMap(); delete m[rm.dataset.cwrm]; try { localStorage.setItem("AniPulseLast", JSON.stringify(m)); } catch {} continueRow(); return; }
  const t = e.target.closest("[data-tab]"); if (t) { tab = t.dataset.tab; shown = PAGE; renderBody(); return; }
  const s = e.target.closest("[data-side]");
  if (s) { const k = s.dataset.side; s.parentElement.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === s)); $("side-list").innerHTML = (k === "top" ? window._side.top : window._side.new).map((c) => row(c, true)).join(""); return; }
  if (e.target.closest("#more")) { shown += PAGE; renderBody(); return; }
  if (e.target.closest("#surprise")) { const c = lib[Math.floor(Math.random() * lib.length)]; if (c) location.href = "anime?id=" + encodeURIComponent(c.animeId); return; }
  if (e.target.closest(".swiper .next")) { go(slide + 1); return; }
  if (e.target.closest(".swiper .prev")) { go(slide - 1); return; }
  const cf = e.target.closest("[data-go]");
  if (cf) { const i = Number(cf.dataset.go); if (i !== slide) { e.preventDefault(); go(i); } else if (!e.target.closest(".cf-open")) { location.href = "anime?id=" + encodeURIComponent(picks[i].animeId); } return; }
  const w = e.target.closest("[data-wl]");
  if (w) { const id = w.dataset.wl, on = getWL().includes(id); setWL(on ? getWL().filter((x) => x !== id) : [...getWL(), id]); w.setAttribute("aria-pressed", String(!on)); w.querySelector("i").className = on ? "icon-plus" : "icon-check"; return; }
});
