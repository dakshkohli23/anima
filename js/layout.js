// Shared header (menu) + footer, injected into every signed-in page.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : "");

export const TYPES = [["TV", "TV Series"], ["MOVIE", "Movies"], ["OVA", "OVA"], ["ONA", "ONA"], ["SPECIAL", "Specials"]];
export const BASE_GENRES = ["Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror", "Mahou Shoujo", "Mecha", "Music", "Mystery", "Psychological", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Supernatural", "Thriller"];
const LETTERS = ["0-9", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

const ICON = {
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};

let index = [];      // slim library for live search
let genres = BASE_GENRES;

export function setIndex(lib) {
  index = lib;
  const set = new Set(BASE_GENRES);
  for (const c of lib) for (const g of Array.isArray(c.genres) ? c.genres : []) if (g) set.add(g);
  genres = [...set].sort();
  const box = document.getElementById("dd-genres");
  if (box) box.innerHTML = genreLinks();
}

const genreLinks = () => genres.map((g) => `<a href="browse.html?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join("");
const typeLinks = () => TYPES.map(([k, l]) => `<a href="browse.html?type=${k}">${l}</a>`).join("");

export function renderLayout(ctx) {
  const { user, isAdmin } = ctx;
  const name = user.displayName || user.email.split("@")[0];
  const here = location.pathname.split("/").pop() || "home.html";
  const cur = (f) => (here === f ? ' aria-current="page"' : "");
  const params = new URLSearchParams(location.search);
  const q = params.get("q") || "";

  document.getElementById("site-header").innerHTML = `
  <header class="king-header">
    <div class="container hbar">
      <button class="king-leftmenu-toggle" id="mtoggle" aria-expanded="false" aria-controls="mmenu" aria-label="Open menu"></button>
      <a class="brand" href="home.html" aria-label="AniPulse home"><i></i>ANIPULSE</a>
      <nav class="king-head-nav" aria-label="Primary"><ul>
        <li><a class="king-head-nav-a" href="home.html"${cur("home.html")}>Home</a></li>
        <li class="has-dd"><a class="king-head-nav-a" href="browse.html?type=TV" aria-haspopup="true">Types <small>▾</small></a>
          <div class="king-nav-dropdown"><div class="cols">${typeLinks()}</div></div></li>
        <li class="has-dd"><a class="king-head-nav-a" href="browse.html" aria-haspopup="true">Genres <small>▾</small></a>
          <div class="king-nav-dropdown"><div class="cols" id="dd-genres">${genreLinks()}</div></div></li>
        <li><a class="king-head-nav-a" href="browse.html?az=*"${here === "browse.html" && params.get("az") ? ' aria-current="page"' : ""}>A-Z List</a></li>
        <li><a class="king-head-nav-a" href="home.html#editor">Editor's Pick</a></li>
        <li><a class="king-head-nav-a" href="watchlist.html"${cur("watchlist.html")}>Watchlist</a></li>
      </ul></nav>
      <div class="sp"></div>
      <form class="king-search-top" action="browse.html" role="search" autocomplete="off">
        <div class="king-search" id="ksearch">
          <span class="si">${ICON.search}</span>
          <label for="q" class="vh">Search anime</label>
          <input id="q" name="q" type="search" placeholder="Search anime..." maxlength="80" value="${esc(q)}">
          <div class="king-search-results" id="sres" hidden></div>
        </div>
      </form>
      <div class="menu">
        <button class="avatar header-login" id="avatar" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu">${esc(name.trim().charAt(0).toUpperCase())}</button>
        <div class="pop" id="pop" role="menu">
          <div class="who"><b>${esc(name)}</b><span>${esc(user.email)}</span></div>
          <a role="menuitem" href="watchlist.html">My watchlist</a>
          ${isAdmin ? '<a role="menuitem" href="admin.html">Admin panel</a>' : ""}
          <button role="menuitem" id="signout">Sign out</button>
        </div>
      </div>
    </div>
    <nav class="king-leftmenu" id="mmenu" aria-label="Menu" hidden>
      <a href="home.html">Home</a><a href="browse.html?az=*">A-Z List</a><a href="home.html#editor">Editor's Pick</a><a href="watchlist.html">Watchlist</a>
      <h5>Types</h5><div class="chips">${typeLinks()}</div>
      <h5>Genres</h5><div class="chips" id="mm-genres">${genreLinks()}</div>
    </nav>
  </header>`;

  document.getElementById("site-footer").innerHTML = `
  <footer>
    <div class="container">
      <div class="logos"><a class="brand" href="home.html"><i></i>ANIPULSE</a></div>
      <div class="inline-links"><label>A-Z List</label>
        <ul><li><a href="browse.html?az=*">All</a></li>${LETTERS.map((l) => `<li><a href="browse.html?az=${encodeURIComponent(l)}">${l}</a></li>`).join("")}</ul></div>
      <div class="foot-links"><a href="home.html">Home</a><a href="watchlist.html">Watchlist</a><a href="home.html#editor">Editor's Pick</a><a href="browse.html?type=MOVIE">Movies</a><a href="browse.html?type=TV">TV Series</a></div>
      <p class="disclaimer">AniPulse is a private, invite-only library. Titles are shown to approved members only.</p>
      <p class="copyright">© ${new Date().getFullYear()} AniPulse · members only</p>
    </div>
  </footer>`;

  wire(ctx);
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
  $("signout").addEventListener("click", async () => { try { await ctx.A.signOut(ctx.auth); } finally { location.replace("index.html"); } });

  let timer;
  $("q").addEventListener("input", (ev) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s = ev.target.value.trim().toLowerCase();
      const box = $("sres");
      if (s.length < 2 || !index.length) { box.hidden = true; return; }
      const hits = index.filter((c) => `${c.name || ""} ${c.jname || ""}`.toLowerCase().includes(s)).slice(0, 6);
      box.innerHTML = hits.length
        ? hits.map((c) => `<a class="item" href="anime.html?id=${encodeURIComponent(c.animeId)}"><span class="poster-s">${safeUrl(c.imgUrl) ? `<img src="${esc(c.imgUrl)}" alt="" loading="lazy">` : ""}</span><span class="info"><b>${esc(c.name)}</b><small>${esc([c.type, c.releaseDate].filter(Boolean).join(" · "))}</small></span></a>`).join("") + `<button class="all" type="submit">View all results</button>`
        : `<p class="none">No anime found.</p>`;
      box.hidden = false;
    }, 180);
  });
}
