// Shared header (menu) + footer, injected into every signed-in page.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : "");

const TYPE_LABEL = { TV: "TV Series", MOVIE: "Movies", OVA: "OVA", ONA: "ONA", SPECIAL: "Specials" };
const LETTERS = ["0-9", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const genresOf = (c) => { if (Array.isArray(c.genres)) return c.genres; try { const g = JSON.parse(c.genres); return Array.isArray(g) ? g : []; } catch { return []; } };
const letterOf = (c) => { const ch = String(c.name || "?").trim().charAt(0).toUpperCase(); return /[0-9]/.test(ch) ? "0-9" : /[A-Z]/.test(ch) ? ch : ""; };

const ICON = {
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};

let index = [];      // slim library for live search
let facets = { types: [], genres: [], letters: [] };   // everything below is generated from the library

export function setIndex(lib) {
  index = lib;
  const types = new Map(), genres = new Set(), letters = new Set();
  for (const c of lib) {
    const t = String(c.type || "").toUpperCase(); if (t) types.set(t, TYPE_LABEL[t] || t);
    for (const g of genresOf(c)) if (g) genres.add(g);
    const l = letterOf(c); if (l) letters.add(l);
  }
  facets = { types: [...types].sort((a, b) => a[1].localeCompare(b[1])), genres: [...genres].sort((a, b) => a.localeCompare(b)), letters: LETTERS.filter((l) => letters.has(l)) };
  paintFacets();
}

const typeLinks = () => facets.types.map(([k, l]) => `<a href="browse?type=${encodeURIComponent(k)}">${esc(l)}</a>`).join("");
const genreLinks = () => facets.genres.map((g) => `<a href="browse?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join("");
const azLinks = () => facets.letters.map((l) => `<a href="browse?az=${encodeURIComponent(l)}">${l}</a>`).join("");

/* fill (or hide) every Types / Genres / A-Z spot. Nothing in the library -> the spot is removed. */
function paintFacets() {
  const set = (id, html, hideEl) => { const el = document.getElementById(id); if (el) el.innerHTML = html; const h = document.getElementById(hideEl || id + "-w"); if (h) h.hidden = !html; };
  set("dd-types", typeLinks()); set("dd-genres", genreLinks());
  set("mm-types", typeLinks()); set("mm-genres", genreLinks());
  set("ft-types", typeLinks()); set("ft-genres", genreLinks());
  set("ft-az", azLinks() ? `<a href="browse?az=*">All</a>${azLinks()}` : "");
  const az = document.getElementById("nav-az"); if (az) az.hidden = !index.length;
}

export function renderLayout(ctx) {
  const { user, isAdmin } = ctx;
  const name = user.displayName || user.email.split("@")[0];
  const here = (location.pathname.split("/").pop() || "home").replace(/\.html$/, "");
  const cur = (f) => (here === f ? ' aria-current="page"' : "");
  const params = new URLSearchParams(location.search);
  const q = params.get("q") || "";

  document.getElementById("site-header").innerHTML = `
  <header class="king-header">
    <div class="container hbar">
      <button class="king-leftmenu-toggle" id="mtoggle" aria-expanded="false" aria-controls="mmenu" aria-label="Open menu"></button>
      <a class="brand" href="home" aria-label="AniPulse home"><i></i>ANIPULSE</a>
      <nav class="king-head-nav" aria-label="Primary"><ul>
        <li><a class="king-head-nav-a" href="home"${cur("home")}><i class="icon-house" aria-hidden="true"></i> Home</a></li>
        <li class="has-dd" id="dd-types-w" hidden><a class="king-head-nav-a" href="browse" aria-haspopup="true"><i class="icon-clapperboard" aria-hidden="true"></i> Types <small><i class="icon-chevron-down" aria-hidden="true"></i></small></a>
          <div class="king-nav-dropdown"><div class="cols" id="dd-types"></div></div></li>
        <li class="has-dd" id="dd-genres-w" hidden><a class="king-head-nav-a" href="browse" aria-haspopup="true"><i class="icon-tags" aria-hidden="true"></i> Genres <small><i class="icon-chevron-down" aria-hidden="true"></i></small></a>
          <div class="king-nav-dropdown"><div class="cols" id="dd-genres"></div></div></li>
        <li id="nav-az" hidden><a class="king-head-nav-a" href="browse?az=*"${here === "browse" && params.get("az") ? ' aria-current="page"' : ""}><i class="icon-arrow-down-a-z" aria-hidden="true"></i> A-Z List</a></li>
        <li><a class="king-head-nav-a" href="editor-pick"><i class="icon-award" aria-hidden="true"></i> Editor's Pick</a></li>
        <li><a class="king-head-nav-a" href="top-anime"${cur("top-anime")}><i class="icon-trophy" aria-hidden="true"></i> Top 100 Anime</a></li>
        <li><a class="king-head-nav-a" href="top-characters"${cur("top-characters")}><i class="icon-crown" aria-hidden="true"></i> Top 100 Characters</a></li>
      </ul></nav>
      <div class="sp"></div>
      <button class="hsearch" id="hsbtn" type="button" aria-label="Search anime" aria-haspopup="dialog"><i class="icon-search" aria-hidden="true"></i><span>Search</span><kbd>Ctrl K</kbd></button>
      <a class="hicon" href="watchlist" aria-label="Watchlist" title="Watchlist"${cur("watchlist")}><i class="icon-heart" aria-hidden="true"></i></a>
      <div class="menu">
        <button class="avatar header-login" id="avatar" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu">${esc(name.trim().charAt(0).toUpperCase())}</button>
        <div class="pop" id="pop" role="menu">
          <div class="who"><b>${esc(name)}</b><span>${esc(user.email)}</span></div>
          <a role="menuitem" href="watchlist"><i class="icon-heart" aria-hidden="true"></i> My watchlist</a><a role="menuitem" href="history"><i class="icon-history" aria-hidden="true"></i> Watch history</a><a role="menuitem" href="request"><i class="icon-send" aria-hidden="true"></i> Request an anime</a>
          ${isAdmin ? '<a role="menuitem" href="admin">Admin panel</a>' : ""}
          <button role="menuitem" id="signout">Sign out</button>
        </div>
      </div>
    </div>
    <nav class="king-leftmenu" id="mmenu" aria-label="Menu" hidden>
      <a href="home">Home</a><a href="browse?az=*">A-Z List</a><a href="editor-pick">Editor's Pick</a><a href="top-anime">Top 100 Anime</a><a href="top-characters">Top 100 Characters</a><a href="watchlist">Watchlist</a><a href="history">History</a><a href="request">Request</a>
      <div id="mm-types-w" hidden><h5>Types</h5><div class="chips" id="mm-types"></div></div>
      <div id="mm-genres-w" hidden><h5>Genres</h5><div class="chips" id="mm-genres"></div></div>
    </nav>
  </header>
  <nav class="bnav" aria-label="Quick navigation">
    <a href="home"${cur("home")}><i class="icon-house" aria-hidden="true"></i><span>Home</span></a>
    <a href="browse"${cur("browse")}><i class="icon-compass" aria-hidden="true"></i><span>Browse</span></a>
    <button type="button" id="bsearch"><i class="icon-search" aria-hidden="true"></i><span>Search</span></button>
    <a href="watchlist"${cur("watchlist")}><i class="icon-heart" aria-hidden="true"></i><span>Watchlist</span></a>
    <button type="button" id="bmenu" aria-label="Open menu"><i class="icon-menu" aria-hidden="true"></i><span>Menu</span></button>
  </nav>
  <div class="sov" id="sov" hidden role="dialog" aria-modal="true" aria-label="Search anime">
    <div class="sov-card gl">
      <form class="king-search-top" action="browse" role="search" autocomplete="off">
        <div class="king-search" id="ksearch">
          <span class="si">${ICON.search}</span>
          <label for="q" class="vh">Search anime</label>
          <input id="q" name="q" type="search" placeholder="Search anime, movies..." maxlength="80" value="${esc(q)}">
          <div class="king-search-results" id="sres" hidden></div>
        </div>
      </form>
      <p class="sov-hint"><kbd>Esc</kbd> to close · <kbd>Enter</kbd> to see all results</p>
    </div>
  </div>`;
  document.getElementById("bmenu").onclick = () => document.getElementById("mtoggle").click();
  const sov = document.getElementById("sov");
  const openS = () => { sov.hidden = false; document.body.classList.add("sov-open"); setTimeout(() => document.getElementById("q").focus(), 30); };
  const closeS = () => { sov.hidden = true; document.body.classList.remove("sov-open"); document.getElementById("sres").hidden = true; };
  document.getElementById("bsearch").onclick = openS; document.getElementById("hsbtn").onclick = openS;
  sov.addEventListener("click", (e) => { if (!e.target.closest(".sov-card")) closeS(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !sov.hidden) closeS();
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); sov.hidden ? openS() : closeS(); }
  });

  document.getElementById("site-footer").innerHTML = `
  <footer>
    <div class="container">
      <div class="logos"><a class="brand" href="home"><i></i>ANIPULSE</a></div>
      <div class="inline-links" id="ft-az-w" hidden><label>A-Z List</label><div id="ft-az" class="ft-list"></div></div>
      <div class="inline-links" id="ft-types-w" hidden><label>Types</label><div id="ft-types" class="ft-list"></div></div>
      <div class="inline-links" id="ft-genres-w" hidden><label>Genres</label><div id="ft-genres" class="ft-list"></div></div>
      <div class="foot-links"><a href="home">Home</a><a href="watchlist">Watchlist</a><a href="request">Request</a><a href="editor-pick">Editor's Pick</a><a href="top-anime">Top 100 Anime</a><a href="top-characters">Top 100 Characters</a><a target="_blank" rel="noopener" href="https://api.whatsapp.com/send?text=${encodeURIComponent("Watch anime in HD on AniPulse\n\n" + location.origin + location.pathname.replace(/[^/]*$/, ""))}"><i class="icon-message-circle" aria-hidden="true"></i> Share AniPulse</a></div>
      <p class="disclaimer">AniPulse is a private, invite-only library. Titles are shown to approved members only.</p>
      <p class="copyright">© ${new Date().getFullYear()} AniPulse · members only</p>
    </div>
  </footer>`;

  wire(ctx);
  try { const c = JSON.parse(sessionStorage.getItem('ap_lib_v3')); if (c && Array.isArray(c.d)) setIndex(c.d.filter((x) => x.name && (ctx.isAdmin || !x.hidden))); } catch {}   // instant menu from the session cache
}

function wire(ctx) {
  const $ = (id) => document.getElementById(id);
  document.addEventListener("click", (e) => {
    if (e.target.closest("#avatar")) { const o = $("pop").classList.toggle("open"); $("avatar").setAttribute("aria-expanded", String(o)); return; }
    if (!e.target.closest("#pop")) { $("pop")?.classList.remove("open"); $("avatar")?.setAttribute("aria-expanded", "false"); }
    if (!e.target.closest("#ksearch")) $("sres").hidden = true;
    const t = e.target.closest("#mtoggle");
    if (t) { const open = t.getAttribute("aria-expanded") !== "true"; t.setAttribute("aria-expanded", String(open)); $("mmenu").hidden = !open; return; }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { $("pop").classList.remove("open"); $("sres").hidden = true; } });
  $("signout").addEventListener("click", async () => { try { await ctx.A.signOut(ctx.auth); } finally { location.replace("./"); } });

  let timer;
  $("q").addEventListener("input", (ev) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s = ev.target.value.trim().toLowerCase();
      const box = $("sres");
      if (s.length < 2 || !index.length) { box.hidden = true; return; }
      const hits = index.filter((c) => `${c.name || ""} ${c.jname || ""}`.toLowerCase().includes(s)).slice(0, 6);
      box.innerHTML = hits.length
        ? hits.map((c) => `<a class="item" href="anime?id=${encodeURIComponent(c.animeId)}"><span class="poster-s">${safeUrl(c.imgUrl) ? `<img src="${esc(c.imgUrl)}" alt="" loading="lazy">` : ""}</span><span class="info"><b>${esc(c.name)}</b><small>${esc([c.type, c.releaseDate].filter(Boolean).join(" · "))}</small></span></a>`).join("") + `<button class="all" type="submit">View all results</button>`
        : `<p class="none">No anime found.</p>`;
      box.hidden = false;
    }, 180);
  });
}
