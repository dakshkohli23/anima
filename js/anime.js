import { firebaseConfig } from "./config.js";

const LOGIN_PAGE = "index.html", HOME_PAGE = "home.html", WATCH_PAGE = "watch.html";   // watch.html?id=<animeId>&ep=<number>

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : "");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = (d) => (d && d.year ? [d.month ? MONTHS[d.month - 1] : "", d.day || "", d.year].filter(Boolean).join(" ").replace(/(\w{3}) (\d+) (\d+)/, "$1 $2, $3") : "?");
const WL_KEY = "AniPulseWatchList";
const getWL = () => { try { return JSON.parse(localStorage.getItem(WL_KEY)) || []; } catch { return []; } };

const V = "13.4.0";
let A, F, auth, db, anime = null, all = [];

(async function boot() {
  try {
    const [app, a, f] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    ]);
    A = a; F = f;
    const fb = app.initializeApp(firebaseConfig);
    auth = A.getAuth(fb); db = F.getFirestore(fb);
  } catch { document.body.classList.remove("gated"); $("main").innerHTML = `<div class="wrap"><p class="err" role="alert">Couldn't load. Check your connection and refresh.</p></div>`; return; }

  A.onAuthStateChanged(auth, async (user) => {
    if (!user) return location.replace(LOGIN_PAGE);
    document.body.classList.remove("gated");
    const name = user.displayName || user.email.split("@")[0];
    $("avatar").textContent = name.trim().charAt(0).toUpperCase();
    $("who-name").textContent = name; $("who-mail").textContent = user.email;
    let isAdmin = false;
    try { isAdmin = (await F.getDoc(F.doc(db, "admins", user.uid))).exists(); } catch {}
    if (isAdmin) $("admin-link").hidden = false;
    if (!isAdmin) {
      try { const m = await F.getDoc(F.doc(db, "members", user.email.toLowerCase())); if (!m.exists() || m.data().active !== true) return msg("Your account isn't approved yet.", "Ask the administrator to approve " + user.email + "."); }
      catch (e) { return msg("Couldn't verify your access.", "Try again in a moment. (" + (e.code || "error") + ")"); }
    }
    await load(isAdmin);
  });
})();

function msg(t, p) { $("main").innerHTML = `<div class="wrap"><div class="empty"><h2 class="serif">${esc(t)}</h2><p>${esc(p || "")}</p><p style="margin-top:16px"><a class="btn p" href="${HOME_PAGE}">← Back to library</a></p></div></div>`; }

async function load(isAdmin) {
  const id = new URLSearchParams(location.search).get("id") || "";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) return msg("Anime not found.", "This link doesn't point to a title.");
  $("main").innerHTML = '<div class="wrap" style="padding:60px 0;display:grid;place-items:center"><div class="spin"></div></div>';
  try {
    const snap = await F.getDocs(F.collection(db, "anime"));
    all = snap.docs.map((d) => ({ animeId: d.id, ...d.data() })).filter((c) => !c.hidden && c.name);
    const own = snap.docs.find((d) => d.id === id);
    anime = own ? { animeId: own.id, ...own.data() } : null;
  } catch (e) { return msg("Couldn't load this title.", "Try again in a moment. (" + (e.code || "error") + ")"); }
  if (!anime || (anime.hidden && !isAdmin)) return msg("Anime not found.", "It may have been removed.");
  document.title = anime.name + " · AniPulse";
  render();
  nextEpisode();
}

function genresOf(c) { return Array.isArray(c.genres) ? c.genres : []; }

function render() {
  const a = anime, g = genresOf(a);
  const cover = safeUrl(a.cover) || safeUrl(a.imgUrl);
  const eps = (Array.isArray(a.episodes) ? a.episodes : []).slice().sort((x, y) => x.number - y.number);
  const playable = eps.filter((e) => e.server1 || e.server2);
  const first = playable[0];
  const inWL = getWL().includes(a.animeId);
  const facts = [
    ["Score", a.score ? "★ " + a.score : ""], ["Status", String(a.status || "").replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())],
    ["Episodes", [a.sub || (eps.length || ""), a.totalEpisodes].filter(Boolean).join(" / ")], ["Duration", a.duration ? a.duration + " min" : ""],
    ["Country", a.country || ""], ["Premiered", [a.season ? a.season[0] + a.season.slice(1).toLowerCase() : "", a.releaseDate].filter(Boolean).join(" ")],
    ["Aired", a.startDate ? fmtDate(a.startDate) + " to " + (a.endDate ? fmtDate(a.endDate) : "?") : ""], ["Studios", (a.studios || []).join(", ")],
  ].filter((r) => r[1]);
  const factsHtml = facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");
  const desc = String(a.description || "");
  const rel = all.filter((c) => c.animeId !== a.animeId).map((c) => ({ c, n: genresOf(c).filter((x) => g.includes(x)).length })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).slice(0, 12).map((x) => x.c);

  $("main").innerHTML = `
    <div class="banner" ${cover ? `style="background-image:url('${esc(cover)}')"` : ""}></div>
    <div class="wrap">
      <div class="ainfo">
        <div class="side">${safeUrl(a.imgUrl) ? `<img class="pimg" src="${esc(a.imgUrl)}" alt="${esc(a.name)}">` : '<div class="pimg"></div>'}
          <div class="facts">${factsHtml}</div></div>
        <div class="main-info">
          <h1 class="serif">${esc(a.name)}</h1>
          ${a.jname && a.jname !== a.name ? `<p class="syn2">${esc([a.jname, ...(a.synonyms || [])].join("  ·  "))}</p>` : ""}
          ${g.length ? `<div class="genres">${g.map((x) => `<a href="${HOME_PAGE}?q=${encodeURIComponent(x)}">${esc(x)}</a>`).join("")}</div>` : ""}
          <div class="chips"><span class="pill">HD</span>${a.sub ? `<span class="pill sub">Sub ${esc(a.sub)}</span>` : ""}${a.dub ? `<span class="pill dub">Dub ${esc(a.dub)}</span>` : ""}${a.hindi ? `<span class="pill hindi">Hindi ${esc(a.hindi)}</span>` : ""}${a.isAdult === true ? '<span class="pill adult">18+</span>' : ""}
            <span class="dot"></span>${esc(String(a.type || "").toUpperCase())}${a.duration ? `<span class="dot"></span>${esc(a.duration)} min` : ""}${a.releaseDate ? `<span class="dot"></span>${esc(a.releaseDate)}` : ""}</div>
          <div id="next"></div>
          ${desc ? `<p class="overview clamp" id="ov">${esc(desc)}</p>${desc.length > 380 ? '<button class="lnk" id="ov-t">+ More</button>' : ""}` : ""}
          <div class="btns">
            ${first ? `<a class="btn p" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${first.number}">▶ Watch now</a>` : `<span class="btn p off">▶ Episodes coming soon</span>`}
            <button class="btn s ${inWL ? "on" : ""}" id="wl">${inWL ? "✓ In Watch list" : "+ Watch list"}</button>
          </div>
          <div class="m-facts"><div class="facts">${factsHtml}</div></div>
        </div>
      </div>
      ${eps.length ? `<section class="rail"><div class="rh"><h2 class="serif">Episodes</h2><span>${eps.length} episode${eps.length === 1 ? "" : "s"}</span></div>
        <div class="eps">${eps.map((e) => { const ok = e.server1 || e.server2; const inner = `<span class="n">${esc(e.number)}</span><span class="t">${esc(e.title || "Episode " + e.number)}${ok ? "" : "<small>Coming soon</small>"}</span>`;
          return ok ? `<a class="epc" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${e.number}">${inner}</a>` : `<div class="epc soon">${inner}</div>`; }).join("")}</div></section>` : ""}
      ${(a.characters || []).length ? `<section class="rail"><div class="rh"><h2 class="serif">Characters</h2></div><div class="chars">${a.characters.map((c) => `<div class="ch">${safeUrl(c.image) ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : "<img alt=''>"}<div><b>${esc(c.name)}</b><span>${esc(String(c.role || "").toLowerCase())}</span></div></div>`).join("")}</div></section>` : ""}
      ${rel.length ? `<section class="rail"><div class="rh"><h2 class="serif">You may also like</h2></div><div class="grid-all">${rel.map(card).join("")}</div></section>` : ""}
    </div>`;
}

function card(c) {
  const b = [];
  if (c.sub) b.push(`<span class="sub">${esc(c.sub)}</span>`);
  if (c.dub) b.push(`<span class="dub">${esc(c.dub)}</span>`);
  if (c.hindi) b.push(`<span class="hindi">${esc(c.hindi)}</span>`);
  if (c.totalEpisodes) b.push(`<span class="ep">${esc(c.totalEpisodes)}</span>`);
  const img = safeUrl(c.imgUrl);
  return `<a class="card" href="anime.html?id=${encodeURIComponent(c.animeId)}" title="${esc(c.name)}"><div class="poster">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ""}${c.isAdult === true ? '<span class="adult">18+</span>' : ""}</div>
    <div class="info" style="display:flex;margin:0;gap:6px;padding:8px 10px 0;align-items:center;justify-content:space-between"><div class="stat">${b.join("")}</div><span class="type ${esc(String(c.type || "").toLowerCase())}">${esc(c.type || "")}</span></div><h3>${esc(c.name)}</h3></a>`;
}

/* live next-episode countdown from AniList (only for airing shows) */
async function nextEpisode() {
  const a = anime;
  if (!a.anilistId || String(a.status).toUpperCase() === "FINISHED" || String(a.status).toUpperCase() === "CANCELLED") return;
  try {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: "query($id:Int){Media(id:$id,type:ANIME){nextAiringEpisode{episode timeUntilAiring}}}", variables: { id: Number(a.anilistId) } }) });
    const n = (await r.json())?.data?.Media?.nextAiringEpisode;
    if (!n || !$("next")) return;
    let left = n.timeUntilAiring;
    const tick = () => {
      if (!$("next")) return clearInterval(t);
      if (left <= 0) { $("next").innerHTML = `<span class="next">🔔 Episode ${n.episode} is now airing!</span>`; return clearInterval(t); }
      const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
      $("next").innerHTML = `<span class="next">🔔 Episode ${n.episode} airs in ${d}d ${h}h ${m}m ${s}s</span>`; left--;
    };
    tick(); const t = setInterval(tick, 1000);
  } catch {}
}

function toast(m) { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200); }

document.addEventListener("click", (e) => {
  if (e.target.closest("#wl")) {
    const l = getWL(), i = l.indexOf(anime.animeId);
    if (i >= 0) l.splice(i, 1); else l.push(anime.animeId);
    try { localStorage.setItem(WL_KEY, JSON.stringify(l)); } catch {}
    const on = i < 0; $("wl").classList.toggle("on", on); $("wl").textContent = on ? "✓ In Watch list" : "+ Watch list";
    return toast(on ? "Added to Watch list" : "Removed from Watch list");
  }
  if (e.target.closest("#ov-t")) { const o = $("ov").classList.toggle("clamp"); $("ov-t").textContent = o ? "+ More" : "− Less"; return; }
  if (e.target.closest("#avatar")) { const o = $("pop").classList.toggle("open"); $("avatar").setAttribute("aria-expanded", String(o)); return; }
  if (!e.target.closest("#pop")) { $("pop").classList.remove("open"); $("avatar").setAttribute("aria-expanded", "false"); }
});
document.addEventListener("keydown", (e) => e.key === "Escape" && $("pop").classList.remove("open"));
$("signout").addEventListener("click", async () => { try { await A.signOut(auth); } finally { location.replace(LOGIN_PAGE); } });
