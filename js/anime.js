import { $, esc, safeUrl, fmtDate, getWL, setWL, slugOk, genresOf, card, init, loadLibrary, bumpView, waShare } from "./common.js";

const HOME_PAGE = "home", WATCH_PAGE = "watch";   // watch?id=<animeId>&ep=<number>
let ctx, anime = null, all = [];

(async function boot() {
  ctx = await init();
  await load(ctx.isAdmin);
})();

function msg(t, p) { $("main").innerHTML = `<div class="wrap"><div class="empty"><h2 class="serif">${esc(t)}</h2><p>${esc(p || "")}</p><p style="margin-top:16px"><a class="btn p" href="${HOME_PAGE}"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Back to library</a></p></div></div>`; }

async function load(isAdmin) {
  const id = new URLSearchParams(location.search).get("id") || "";
  if (!slugOk(id)) return msg("Anime not found.", "This link doesn't point to a title.");
  $("main").innerHTML = '<div class="wrap" style="padding:60px 0;display:grid;place-items:center"><div class="spin"></div></div>';
  try {
    const snap = await ctx.F.getDoc(ctx.F.doc(ctx.db, "anime", id));
    anime = snap.exists() ? { animeId: snap.id, ...snap.data() } : null;
    all = await loadLibrary(ctx);
  } catch (e) { return msg("Couldn't load this title.", "Try again in a moment. (" + (e.code || "error") + ")"); }
  if (!anime || (anime.hidden && !isAdmin)) return msg("Anime not found.", "It may have been removed.");
  document.title = anime.name + " · AniPulse";
  render();
  nextEpisode();
  const el = document.getElementById("av"), vp = document.getElementById("vp");
  try { el.textContent = Number(await bumpView(ctx, anime.animeId)).toLocaleString("en-US"); }
  catch (e) { el.textContent = "–"; vp.classList.add("bad"); vp.title = "Views error: " + (e.code || e.message); vp.querySelector("small").textContent = e.code || "error"; console.warn("views failed", e); }
}

const isAdultTag = (a) => /adult|hentai|18/i.test(String(a.rating || a.isAdult || "")) || a.isAdult === true;
function render() {
  const a = anime, g = genresOf(a);
  const cover = safeUrl(a.cover) || safeUrl(a.imgUrl);
  const eps = (Array.isArray(a.episodes) ? a.episodes : []).slice().sort((x, y) => x.number - y.number);
  const playable = eps.filter((e) => e.server1 || e.server2);
  const first = playable[0];
  const inWL = getWL().includes(a.animeId);
  const facts = [
    ["Score", a.score ? { html: '<i class="bi bi-star-fill" aria-hidden="true"></i> ' + esc(a.score) } : ""], ["Status", String(a.status || "").replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())],
    ["Episodes", [a.sub || (eps.length || ""), a.totalEpisodes].filter(Boolean).join(" / ")], ["Duration", a.duration ? a.duration + " min" : ""],
    ["Country", a.country || ""], ["Premiered", [a.season ? a.season[0] + a.season.slice(1).toLowerCase() : "", a.releaseDate].filter(Boolean).join(" ")],
    ["Aired", a.startDate ? fmtDate(a.startDate) + " to " + (a.endDate ? fmtDate(a.endDate) : "?") : ""], ["Studios", (a.studios || []).join(", ")],
  ].filter((r) => r[1]);
  const factsHtml = facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${v && v.html ? v.html : esc(v)}</b></div>`).join("");
  const desc = String(a.description || "");
  const rel = all.filter((c) => c.animeId !== a.animeId).map((c) => ({ c, n: genresOf(c).filter((x) => g.includes(x)).length })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).slice(0, 12).map((x) => x.c);

  const poster = safeUrl(a.imgUrl), st = String(a.status || "").toUpperCase();
  const stLabel = st === "RELEASING" ? "Airing" : st === "FINISHED" ? "Completed" : st === "NOT_YET_RELEASED" ? "Upcoming" : String(a.status || "").replace("_", " ");
  const ring = a.score ? `<span class="ring" style="--p:${Math.max(0, Math.min(100, Number(a.score) || 0))}"><b>${esc(Math.round(Number(a.score) || 0))}</b><small>%</small></span>` : "";
  const dl = (a.characters || []);
  $("main").innerHTML = `
    <section class="a3">
      <div class="a3-bg${cover && safeUrl(a.cover) ? "" : " soft"}" ${cover ? `style="background-image:url('${esc(cover)}')"` : ""}></div>
      <div class="wrap a3-grid">
        <div class="a3-poster">${poster ? `<img src="${esc(poster)}" alt="${esc(a.name)}">` : '<div class="pimg"></div>'}${stLabel ? `<span class="a3-st ${st === "RELEASING" ? "live" : ""}">${esc(stLabel)}</span>` : ""}</div>
        <div class="a3-info">
          <div class="a3-kick"><span class="k1">${esc(String(a.type || "Anime").toUpperCase())}</span>${a.releaseDate ? `<span>${esc(a.releaseDate)}</span>` : ""}${a.duration ? `<span>${esc(a.duration)} min</span>` : ""}${isAdultTag(a) ? '<span class="k18">18+</span>' : ""}</div>
          <h1>${esc(a.name)}</h1>
          ${a.jname && a.jname !== a.name ? `<p class="syn2">${esc([a.jname, ...(a.synonyms || [])].join("  ·  "))}</p>` : ""}
          <div class="a3-meta">${ring}<span class="vstat" id="vp" title="Total views"><i class="bi bi-eye-fill" aria-hidden="true"></i><b id="av">–</b><small>views</small></span><div class="chips"><span class="pill">HD</span>${a.sub ? `<span class="pill sub"><i class="bi bi-badge-cc-fill" aria-hidden="true"></i> Sub ${esc(a.sub)}</span>` : ""}${a.dub ? `<span class="pill dub"><i class="bi bi-mic-fill" aria-hidden="true"></i> Dub ${esc(a.dub)}</span>` : ""}${a.hindi ? `<span class="pill hindi"><i class="bi bi-translate" aria-hidden="true"></i> Hindi ${esc(a.hindi)}</span>` : ""}</div></div>
          ${g.length ? `<div class="genres">${g.map((x) => `<a href="browse?genre=${encodeURIComponent(x)}">${esc(x)}</a>`).join("")}</div>` : ""}
          <div id="next"></div>
          <div class="btns">
            ${first ? `<a class="btn p big" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${first.number}"><i class="fa-solid fa-play" aria-hidden="true"></i> Watch now</a>` : `<span class="btn p big off"><i class="fa-solid fa-clock" aria-hidden="true"></i> Episodes coming soon</span>`}
            <button class="btn s ${inWL ? "on" : ""}" id="wl">${inWL ? "<i class='fa-solid fa-check' aria-hidden='true'></i> In Watch list" : "<i class='fa-solid fa-plus' aria-hidden='true'></i> Watch list"}</button>
            <a class="btn s" id="share" target="_blank" rel="noopener" href="${esc(waShare("Watch " + a.name + " online in HD with Sub/Dub free on AniPulse"))}"><i class="bi bi-whatsapp" aria-hidden="true"></i> Share</a>
          </div>
        </div>
      </div>
    </section>
    <div class="wrap a3-body">
      <div class="a3-main">
        ${desc ? `<section class="a3-card"><div class="rh"><h2 class="serif"><i class="bi bi-card-text" aria-hidden="true"></i> Synopsis</h2></div><p class="overview clamp" id="ov">${esc(desc)}</p>${desc.length > 380 ? '<button class="lnk" id="ov-t">+ More</button>' : ""}</section>` : ""}
        <div class="m-facts a3-card"><div class="rh"><h2 class="serif"><i class="bi bi-info-circle" aria-hidden="true"></i> Details</h2></div><div class="facts">${factsHtml}</div></div>
        ${eps.length ? `<section class="a3-card"><div class="rh"><h2 class="serif"><i class="bi bi-collection-play-fill" aria-hidden="true"></i> Episodes</h2><span>${eps.length} episode${eps.length === 1 ? "" : "s"}</span></div>
          <div class="eps${eps.some((e) => safeUrl(e.image)) ? " with-img" : ""}">${eps.map((e) => { const ok = e.server1 || e.server2; const im = safeUrl(e.image), inner = `${im ? `<span class="eth"><img src="${esc(im)}" alt="" loading="lazy" onerror="this.parentNode.remove()"></span>` : ""}<span class="n">${esc(e.number)}</span><span class="t">${esc(e.title || "Episode " + e.number)}${ok ? "" : "<small>Coming soon</small>"}</span>${ok ? '<i class="fa-solid fa-play pl" aria-hidden="true"></i>' : ""}`;
            return ok ? `<a class="epc${im ? " has-img" : ""}" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${e.number}">${inner}</a>` : `<div class="epc soon${im ? " has-img" : ""}">${inner}</div>`; }).join("")}</div></section>` : ""}
        ${dl.length ? `<section class="a3-card"><div class="rh"><h2 class="serif"><i class="bi bi-person-badge" aria-hidden="true"></i> Characters</h2><span>${dl.length}</span></div><div class="chars">${dl.map((c) => `<div class="ch">${safeUrl(c.image) ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : "<img alt=''>"}<b>${esc(c.name)}</b><span>${esc(String(c.role || "").toLowerCase())}</span></div>`).join("")}</div></section>` : ""}
      </div>
      <aside class="a3-side"><div class="a3-card"><div class="rh"><h2 class="serif"><i class="bi bi-info-circle" aria-hidden="true"></i> Details</h2></div><div class="facts">${factsHtml}</div></div></aside>
    </div>
    ${rel.length ? `<div class="wrap"><section class="rail"><div class="rh"><h2 class="serif"><i class="bi bi-hdd-stack-fill" aria-hidden="true"></i> You may also like</h2></div><div class="grid-all">${rel.map(card).join("")}</div></section></div>` : ""}`;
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
      if (left <= 0) { $("next").innerHTML = `<span class="next"><i class="fa-solid fa-bell" aria-hidden="true"></i> Episode ${n.episode} is now airing!</span>`; return clearInterval(t); }
      const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
      $("next").innerHTML = `<span class="next"><i class="fa-solid fa-bell" aria-hidden="true"></i> Episode ${n.episode} airs in ${d}d ${h}h ${m}m ${s}s</span>`; left--;
    };
    tick(); const t = setInterval(tick, 1000);
  } catch {}
}

function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); }

document.addEventListener("click", (e) => {
  if (e.target.closest("#wl")) {
    const l = getWL(), i = l.indexOf(anime.animeId);
    if (i >= 0) l.splice(i, 1); else l.push(anime.animeId);
    setWL(l);
    const on = i < 0; $("wl").classList.toggle("on", on); $("wl").innerHTML = on ? "<i class='fa-solid fa-check'></i> In Watch list" : "<i class='bi bi-plus-square-dotted'></i> Watch list";
    return toast(on ? "Added to Watch list" : "Removed from Watch list");
  }
  if (e.target.closest("#ov-t")) { const o = $("ov").classList.toggle("clamp"); $("ov-t").textContent = o ? "+ More" : "− Less"; return; }
});
