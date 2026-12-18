import { applyCachedTitles, fetchEpisodeTitles } from "./eptitles.js";
import { $, esc, safeUrl, fmtDate, getWL, setWL, slugOk, genresOf, card, init, loadLibrary, bumpView, waShare } from "./common.js";

const HOME_PAGE = "home", WATCH_PAGE = "watch";   // watch?id=<animeId>&ep=<number>
let ctx, anime = null, all = [];

(async function boot() {
  ctx = await init();
  await load(ctx.isAdmin);
})();

function msg(t, p) { $("main").innerHTML = `<div class="wrap"><div class="empty"><h2 class="serif">${esc(t)}</h2><p>${esc(p || "")}</p><p style="margin-top:16px"><a class="btn p" href="${HOME_PAGE}"><i class="icon-arrow-left" aria-hidden="true"></i> Back to library</a></p></div></div>`; }

async function load(isAdmin) {
  const id = new URLSearchParams(location.search).get("id") || "";
  if (!slugOk(id)) return msg("Anime not found.", "This link doesn't point to a title.");
  $("main").innerHTML = '<div class="wrap" style="padding:60px 0;display:grid;place-items:center"><div class="spin"></div></div>';
  try {
    const snap = await ctx.F.getDoc(ctx.F.doc(ctx.db, "anime", id));
    anime = snap.exists() ? { animeId: snap.id, ...snap.data() } : null;
    all = await loadLibrary(ctx);
    try { const c = await ctx.F.getDoc(ctx.F.doc(ctx.db, "config", "site")); zokoOn = c.exists() && /^https:\/\//i.test(String(c.data().zokoBase || "")) && /^\d+$/.test(String(anime && anime.anilistId || "")); } catch { zokoOn = false; }
  } catch (e) { return msg("Couldn't load this title.", "Try again in a moment. (" + (e.code || "error") + ")"); }
  if (!anime || (anime.hidden && !isAdmin)) return msg("Anime not found.", "It may have been removed.");
  document.title = anime.name + " · AniPulse";
  applyCachedTitles(anime);
  render();
  fetchEpisodeTitles(anime).then((ch) => { if (ch) render(); }).catch(() => {});
  nextEpisode();
  const el = document.getElementById("av"), vp = document.getElementById("vp");
  try { el.textContent = Number(await bumpView(ctx, anime.animeId)).toLocaleString("en-US"); }
  catch (e) { el.textContent = "–"; vp.classList.add("bad"); vp.title = "Views error: " + (e.code || e.message); vp.querySelector("small").textContent = e.code || "error"; console.warn("views failed", e); }
}

let zokoOn = false;
const isAdultTag = (a) => /adult|hentai|18/i.test(String(a.rating || a.isAdult || "")) || a.isAdult === true;
function render() {
  const a = anime, g = genresOf(a);
  const cover = safeUrl(a.cover) || safeUrl(a.imgUrl);
  const eps = (Array.isArray(a.episodes) ? a.episodes : []).slice().sort((x, y) => x.number - y.number);
  const playable = eps.filter((e) => e.server1 || e.server2 || e.video || zokoOn);
  const lastEp = (() => { try { return (JSON.parse(localStorage.getItem("AniPulseLast")) || {})[a.animeId]?.ep; } catch { return null; } })();
  const seenSet = (() => { try { return new Set(JSON.parse(localStorage.getItem("AniPulseSeen")) || []); } catch { return new Set(); } })();
  const resume = lastEp && playable.find((e) => e.number === lastEp);
  const first = resume || playable[0];
  const inWL = getWL().includes(a.animeId);
  const FI = { Score: "star", Status: "activity", Episodes: "tv", Duration: "clock", Country: "globe", Premiered: "calendar-days", Aired: "calendar-range", Studios: "building-2" };
  const facts = [
    ["Score", a.score ? a.score + " / 100" : ""], ["Status", String(a.status || "").replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())],
    ["Episodes", [a.sub || (eps.length || ""), a.totalEpisodes].filter(Boolean).join(" / ")], ["Duration", a.duration ? a.duration + " min" : ""],
    ["Country", a.country || ""], ["Premiered", [a.season ? a.season[0] + a.season.slice(1).toLowerCase() : "", a.releaseDate].filter(Boolean).join(" ")],
    ["Aired", a.startDate ? fmtDate(a.startDate) + " to " + (a.endDate ? fmtDate(a.endDate) : "?") : ""], ["Studios", (a.studios || []).join(", ")],
  ].filter((r) => r[1]);
  const factsHtml = facts.map(([k, v]) => `<div class="dr"><span><i class="icon-${FI[k] || "info"}" aria-hidden="true"></i>${esc(k)}</span><b>${v && v.html ? v.html : esc(v)}</b></div>`).join("");
  const desc = String(a.description || "");
  const rel = all.filter((c) => c.animeId !== a.animeId).map((c) => ({ c, n: genresOf(c).filter((x) => g.includes(x)).length })).filter((x) => x.n > 0).sort((x, y) => y.n - x.n).slice(0, 12).map((x) => x.c);

  const poster = safeUrl(a.imgUrl), st = String(a.status || "").toUpperCase();
  const stLabel = st === "RELEASING" ? "Airing" : st === "FINISHED" ? "Completed" : st === "NOT_YET_RELEASED" ? "Upcoming" : String(a.status || "").replace("_", " ");
  const ring = a.score ? `<span class="ring" style="--p:${Math.max(0, Math.min(100, Number(a.score) || 0))}"><b>${esc(Math.round(Number(a.score) || 0))}</b><small>%</small></span>` : "";
  const dl = (a.characters || []);
  const seasonTxt = [a.season ? a.season[0] + String(a.season).slice(1).toLowerCase() : "", a.releaseDate].filter(Boolean).join(" ");
  const epCount = a.totalEpisodes || a.sub || eps.length || "";
  const chipsHtml = [
    a.score ? `<span class="cc sc"><i class="icon-star" aria-hidden="true"></i>${esc((Number(a.score) / 10).toFixed(1))}</span>` : "",
    stLabel ? `<span class="cc st ${st === "RELEASING" ? "live" : ""}"><i class="dot" aria-hidden="true"></i>${esc(stLabel)}</span>` : "",
    epCount ? `<span class="cc"><i class="icon-tv" aria-hidden="true"></i>${esc(epCount)} eps</span>` : "",
    seasonTxt ? `<span class="cc"><i class="icon-calendar-days" aria-hidden="true"></i>${esc(seasonTxt)}</span>` : "",
    a.duration ? `<span class="cc"><i class="icon-clock" aria-hidden="true"></i>${esc(a.duration)} min</span>` : "",
  ].join("");
  const langHtml = `<span class="cc hd">HD</span>${a.sub ? `<span class="cc l-sub"><i class="icon-captions" aria-hidden="true"></i>Sub ${esc(a.sub)}</span>` : ""}${a.dub ? `<span class="cc l-dub"><i class="icon-mic" aria-hidden="true"></i>Dub ${esc(a.dub)}</span>` : ""}${a.hindi ? `<span class="cc l-hin"><i class="icon-languages" aria-hidden="true"></i>Hindi ${esc(a.hindi)}</span>` : ""}`;
  const viewsHtml = `<span class="cc vw" id="vp" title="Total views"><i class="icon-eye" aria-hidden="true"></i><b id="av">–</b><small>views</small></span>`;
  const descShort = String(a.description || "").replace(/\s+/g, " ").trim();
  const trailer = safeUrl(a.trailer) ? a.trailer : "";
  $("main").innerHTML = `
    <section class="a3">
      <div class="a3-bg${cover && safeUrl(a.cover) ? "" : " soft"}" ${cover ? `style="background-image:url('${esc(cover)}')"` : ""}></div>
      <div class="wrap a3-grid">
        <div class="a3-poster">${poster ? `<img src="${esc(poster)}" alt="${esc(a.name)}">` : '<div class="pimg"></div>'}${stLabel ? `<span class="a3-st ${st === "RELEASING" ? "live" : ""}">${esc(stLabel)}</span>` : ""}</div>
        <div class="a3-info">
          <div class="a3-kick"><span class="k1">${esc(String(a.type || "Anime").toUpperCase())}</span>${isAdultTag(a) ? '<span class="k18">18+</span>' : ""}</div>
          <h1>${esc(a.name)}</h1>
          ${a.jname && a.jname !== a.name ? `<p class="syn2">${esc([a.jname, ...(a.synonyms || [])].join("  ·  "))}</p>` : ""}
          <div class="a3-chips">${chipsHtml}</div>
          <div class="a3-chips two">${langHtml}${viewsHtml}</div>
          
          ${g.length ? `<div class="genres">${g.map((x) => `<a href="browse?genre=${encodeURIComponent(x)}">${esc(x)}</a>`).join("<i>•</i>")}</div>` : ""}
          <div id="next"></div>
          <div class="btns">
            ${first ? `<a class="btn p big" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${first.number}"><i class="icon-play" aria-hidden="true"></i> ${resume ? "Continue Ep " + first.number : "Watch now"}</a>` : `<span class="btn p big off"><i class="icon-clock" aria-hidden="true"></i> Coming soon</span>`}
            <button class="btn s ${inWL ? "on" : ""}" id="wl">${inWL ? "<i class='icon-check' aria-hidden='true'></i> In List" : "<i class='icon-bookmark-plus' aria-hidden='true'></i> Add to List"}</button>
            <a class="btn s ic" id="share" title="Share" aria-label="Share" target="_blank" rel="noopener" href="${esc(waShare("Watch " + a.name + " online in HD with Sub/Dub free on AniPulse"))}"><i class="icon-share-2" aria-hidden="true"></i></a>
            ${trailer ? `<a class="btn s" id="trailer" target="_blank" rel="noopener noreferrer" href="${esc(trailer)}"><i class="icon-external-link" aria-hidden="true"></i> Trailer</a>` : ""}
          </div>
        </div>
      </div>
    </section>
    <div class="wrap a3-body">
      <div class="a3-main">
        ${eps.length ? `<section class="a3-card" id="epsec">
          <div class="rh"><h2 class="serif"><i class="icon-clapperboard" aria-hidden="true"></i> Episodes</h2><span>${playable.length} available${eps.length !== playable.length ? " · " + (eps.length - playable.length) + " soon" : ""}</span></div>
          ${resume ? `<a class="resume" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${first.number}"><span class="rp"><i class="icon-play" aria-hidden="true"></i></span><span class="rt"><small>Continue watching</small><b>Episode ${esc(first.number)}${first.title ? " · " + esc(first.title) : ""}</b></span><i class="icon-chevron-right" aria-hidden="true"></i></a>` : ""}
          <div class="eptools">
            <div class="seg" id="epview" role="group" aria-label="Episode layout"><button type="button" data-v="grid" class="on" title="Numbers"><i class="icon-layout-grid"></i></button><button type="button" data-v="list" title="List"><i class="icon-list"></i></button>${eps.some((e) => safeUrl(e.image)) ? '<button type="button" data-v="thumb" title="Thumbnails"><i class="icon-images"></i></button>' : ""}</div>
            <label class="jump"><i class="icon-search" aria-hidden="true"></i><input id="epq" type="search" inputmode="numeric" placeholder="Jump to episode…" autocomplete="off"></label>
            <div class="rng" id="eprng"></div>
          </div>
          <div class="eplist grid" id="eplist"></div>
        </section>` : ""}
        ${desc ? `<section class="a3-card"><div class="rh"><h2 class="serif"><i class="icon-align-left" aria-hidden="true"></i> Story</h2></div><p class="overview clamp" id="ov">${esc(desc)}</p>${desc.length > 300 ? '<button class="lnk" id="ov-t">Read more <i class="icon-chevron-down" aria-hidden="true"></i></button>' : ""}</section>` : ""}
        <section class="a3-card" id="castsec"${dl.length ? "" : " hidden"}></section>
        <section class="a3-card" id="relsec" hidden></section>
      </div>
      <aside class="a3-side">
        <section class="a3-card"><div class="rh"><h2 class="serif"><i class="icon-info" aria-hidden="true"></i> Details</h2></div><div class="dl">${factsHtml}</div></section>
        ${g.length ? `<section class="a3-card"><div class="rh"><h2 class="serif"><i class="icon-tags" aria-hidden="true"></i> Genres</h2></div><div class="gchips">${g.map((x) => `<a href="browse?genre=${encodeURIComponent(x)}">${esc(x)}</a>`).join("")}</div></section>` : ""}
      </aside>
    </div>
    ${rel.length ? `<div class="wrap"><section class="a3-card morelike"><div class="rh"><h2 class="serif"><i class="icon-sparkles" aria-hidden="true"></i> More like this</h2><span class="arrows"><button type="button" id="mlp" aria-label="Previous"><i class="icon-chevron-left"></i></button><button type="button" id="mln" aria-label="Next"><i class="icon-chevron-right"></i></button></span></div><div class="mlrow" id="mlrow">${rel.map(card).join("")}</div></section></div>` : ""}`;
  wireUi(eps, a, seenSet, lastEp);
  renderCast(dl);
  aniExtras(a);
}

/* episodes: layout toggle, jump box, ranges, watched marks; story toggle; "more like this" arrows */
function wireUi(eps, a, seenSet, lastEp) {
  const list = $("eplist");
  if (list) {
    const CH = 50; let view = "grid", rng = 0, q = "";
    const row = (e) => {
      const ok = e.server1 || e.server2 || e.video || zokoOn, im = safeUrl(e.image), done = seenSet.has(a.animeId + ":" + e.number), cur = lastEp === e.number;
      const cls = "ep" + (ok ? "" : " soon") + (done ? " seen" : "") + (cur ? " cur" : "");
      const inner = view === "grid" ? `<b>${esc(e.number)}</b>` : view === "thumb" ? `${im ? `<span class="eth"><img src="${esc(im)}" alt="" loading="lazy" onerror="this.parentNode.remove()"></span>` : '<span class="eth"></span>'}<span class="n">${esc(e.number)}</span><span class="t">${esc(e.title || "Episode " + e.number)}</span>${done ? '<i class="icon-check" aria-hidden="true"></i>' : ""}` : `<span class="n">${esc(e.number)}</span><span class="t">${esc(e.title || "Episode " + e.number)}${ok ? "" : "<small>Coming soon</small>"}</span>${done ? '<i class="icon-check" aria-hidden="true"></i>' : '<i class="icon-play pl" aria-hidden="true"></i>'}`;
      return ok ? `<a class="${cls}" title="${esc(e.title || "Episode " + e.number)}" href="${WATCH_PAGE}?id=${encodeURIComponent(a.animeId)}&ep=${e.number}">${inner}</a>` : `<div class="${cls}">${inner}</div>`;
    };
    const draw = () => {
      let rows = eps;
      if (q) rows = eps.filter((e) => String(e.number).startsWith(q) || String(e.title || "").toLowerCase().includes(q.toLowerCase()));
      else if (eps.length > CH) rows = eps.slice(rng * CH, rng * CH + CH);
      list.className = "eplist " + view + (view === "thumb" ? "" : "");
      list.innerHTML = rows.map(row).join("") || '<p class="none">No episode matches.</p>';
      const r = $("eprng");
      r.innerHTML = eps.length > CH && !q ? Array.from({ length: Math.ceil(eps.length / CH) }, (_, i) => `<button type="button" data-r="${i}" class="${i === rng ? "on" : ""}">${eps[i * CH].number}-${eps[Math.min(eps.length, i * CH + CH) - 1].number}</button>`).join("") : "";
    };
    if (lastEp) { const ix = eps.findIndex((e) => e.number === lastEp); if (ix >= 0) rng = Math.floor(ix / CH); }
    draw();
    $("epview").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; view = b.dataset.v; [...$("epview").children].forEach((x) => x.classList.toggle("on", x === b)); draw(); });
    $("eprng").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; rng = Number(b.dataset.r); draw(); });
    $("epq").addEventListener("input", (e) => { q = e.target.value.trim(); draw(); });
  }
  const t = $("ov-t");
  if (t) t.addEventListener("click", () => { const o = $("ov"); const open = o.classList.toggle("clamp") === false; t.innerHTML = open ? 'Show less <i class="icon-chevron-up" aria-hidden="true"></i>' : 'Read more <i class="icon-chevron-down" aria-hidden="true"></i>'; });
  const row = $("mlrow");
  if (row) { const by = (d) => row.scrollBy({ left: d * row.clientWidth * 0.85, behavior: "smooth" }); $("mlp").onclick = () => by(-1); $("mln").onclick = () => by(1); }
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
      if (left <= 0) { $("next").innerHTML = `<span class="next"><i class="dot" aria-hidden="true"></i> Ep ${n.episode} is airing now!</span>`; return clearInterval(t); }
      const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
      $("next").innerHTML = `<span class="next"><i class="dot" aria-hidden="true"></i> Ep ${n.episode} in ${d}d ${h}h ${m}m est.</span>`; left--;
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
    const on = i < 0; $("wl").classList.toggle("on", on); $("wl").innerHTML = on ? "<i class='icon-check'></i> In List" : "<i class='icon-bookmark-plus'></i> Add to List";
    return toast(on ? "Added to Watch list" : "Removed from Watch list");
  }
});


/* ---- cast (no limit) + relations, both from AniList ---- */
const RELNAME = { PREQUEL: "Prequel", SEQUEL: "Sequel", PARENT: "Parent story", SIDE_STORY: "Side story", SPIN_OFF: "Spin-off", ALTERNATIVE: "Alternative", SUMMARY: "Summary", CHARACTER: "Shared characters", OTHER: "Related", COMPILATION: "Compilation", CONTAINS: "Contains" };
function renderCast(list) {
  const sec = $("castsec"); if (!sec) return;
  if (!list.length) { sec.hidden = true; return; }
  sec.hidden = false;
  const SHOW = 16; let all = false;
  const draw = () => {
    const rows = all ? list : list.slice(0, SHOW);
    sec.innerHTML = `<div class="rh"><h2 class="serif"><i class="icon-users" aria-hidden="true"></i> Cast</h2><span>${list.length}</span></div>
      <div class="chars grid">${rows.map((c) => `<div class="ch" tabindex="0">${safeUrl(c.image) ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : "<img alt=''>"}<b>${esc(c.name)}</b><span>${esc(String(c.role || "").toLowerCase())}</span></div>`).join("")}</div>
      ${list.length > SHOW ? `<button type="button" class="lnk" id="castmore">${all ? 'Show less <i class="icon-chevron-up"></i>' : `Show all ${list.length} <i class="icon-chevron-down"></i>`}</button>` : ""}`;
    const b = $("castmore"); if (b) b.onclick = () => { all = !all; draw(); };
  };
  draw();
}
async function aniExtras(a) {
  if (!a.anilistId) return;
  const key = "ap_ext_" + a.anilistId;
  let d = null;
  try { d = JSON.parse(sessionStorage.getItem(key)); } catch {}
  const gql = async (query, variables) => { const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) }); return (await r.json())?.data; };
  try {
    if (!d) {
      const first = await gql("query($id:Int){Media(id:$id,type:ANIME){relations{edges{relationType(version:2) node{id type format status episodes seasonYear title{romaji english} coverImage{large}}}}}}", { id: Number(a.anilistId) });
      const rels = (first?.Media?.relations?.edges || []).filter((e) => e.node && e.node.type === "ANIME").map((e) => ({ rel: e.relationType, id: e.node.id, format: e.node.format, status: e.node.status, eps: e.node.episodes, year: e.node.seasonYear, name: e.node.title.english || e.node.title.romaji, img: e.node.coverImage?.large || "" }));
      const cast = [];
      for (let pg = 1; pg <= 10; pg++) {
        const r = await gql("query($id:Int,$p:Int){Media(id:$id,type:ANIME){characters(sort:[ROLE,RELEVANCE],perPage:25,page:$p){pageInfo{hasNextPage} edges{role node{name{full} image{large}}}}}}", { id: Number(a.anilistId), p: pg });
        const ch = r?.Media?.characters; if (!ch) break;
        ch.edges.forEach((e) => { if (e.node?.image?.large) cast.push({ name: e.node.name.full, role: e.role || "", image: e.node.image.large }); });
        if (!ch.pageInfo.hasNextPage) break;
      }
      d = { rels, cast };
      try { sessionStorage.setItem(key, JSON.stringify(d)); } catch {}
    }
  } catch { d = null; }
  if (!d) return;
  if (d.cast && d.cast.length > (a.characters || []).length) renderCast(d.cast);
  const sec = $("relsec");
  if (sec && d.rels && d.rels.length) {
    const byAl = new Map(all.filter((c) => c.anilistId).map((c) => [Number(c.anilistId), c]));
    const order = ["PARENT", "PREQUEL", "SEQUEL", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY", "OTHER"];
    const rels = d.rels.slice().sort((x, y) => (order.indexOf(x.rel) + 99) % 99 - (order.indexOf(y.rel) + 99) % 99);
    sec.hidden = false;
    sec.innerHTML = `<div class="rh"><h2 class="serif"><i class="icon-git-branch" aria-hidden="true"></i> Related anime</h2><span>${rels.length}</span></div>
      <div class="rels">${rels.map((r) => { const own = byAl.get(r.id), img = safeUrl(r.img), href = own ? "anime?id=" + encodeURIComponent(own.animeId) : "https://anilist.co/anime/" + r.id;
        return `<a class="rel${own ? "" : " ext"}" href="${esc(href)}"${own ? "" : ' target="_blank" rel="noopener noreferrer"'}><span class="rimg">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ""}<em>${esc(RELNAME[r.rel] || "Related")}</em></span><span class="rinfo"><b>${esc(r.name)}</b><small>${esc([String(r.format || "").replace("_", " "), r.year, r.eps ? r.eps + " eps" : ""].filter(Boolean).join(" · "))}</small><i class="rs">${own ? '<i class="icon-play"></i> Watch here' : '<i class="icon-external-link"></i> On AniList'}</i></span></a>`; }).join("")}</div>`;
  }
}
