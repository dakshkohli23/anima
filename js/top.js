/* Top 100 Anime / Top 100 Characters — live from AniList, cached 1 hour. */
import { $, esc, safeUrl, init, loadLibrary, fail } from "./common.js";

const here = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
const CHARS = here === "top-characters";
const Q_ANIME = `query($p:Int,$s:[MediaSort]){Page(page:$p,perPage:50){media(type:ANIME,sort:$s,isAdult:false){id format episodes seasonYear averageScore popularity genres status title{romaji english} coverImage{large color}}}}`;
const Q_CHAR = `query($p:Int){Page(page:$p,perPage:50){characters(sort:FAVOURITES_DESC){id favourites name{full native} image{large} gender media(perPage:1,sort:POPULARITY_DESC){nodes{id title{romaji english}}}}}}`;
const SORTS = { score: ["SCORE_DESC", "Top rated"], pop: ["POPULARITY_DESC", "Most popular"], trend: ["TRENDING_DESC", "Trending"] };
const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + "K" : String(n);
const FMT = { TV: "TV", TV_SHORT: "TV Short", MOVIE: "Movie", OVA: "OVA", ONA: "ONA", SPECIAL: "Special", MUSIC: "Music" };

async function gql(query, variables) {
  const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
  if (!r.ok) throw new Error("AniList " + r.status);
  const j = await r.json(); if (j.errors) throw new Error(j.errors[0]?.message || "AniList error"); return j.data;
}
async function getList(key, fetcher) {
  const ck = "ap_top_" + key;
  try { const c = JSON.parse(sessionStorage.getItem(ck)); if (c && Date.now() - c.at < 36e5 && c.d?.length) return c.d; } catch {}
  const [a, b] = await Promise.all([fetcher(1), fetcher(2)]);
  const d = [...a, ...b].slice(0, 100);
  try { sessionStorage.setItem(ck, JSON.stringify({ at: Date.now(), d })); } catch {}
  return d;
}

(async function main() {
  const ctx = await init();
  const box = $("content");
  let lib = [];
  try { lib = await loadLibrary(ctx); } catch (e) { fail("top", e); }
  const byAl = new Map(lib.filter((c) => c.anilistId).map((c) => [String(c.anilistId), c]));
  let sort = "score";
  const head = (sub) => `<div class="head"><div class="title"><i class="${CHARS ? "icon-crown" : "icon-trophy"}" aria-hidden="true"></i> ${CHARS ? "Top 100 Characters" : "Top 100 Anime"}</div><span class="count">${sub}</span></div>`;
  const skeleton = () => `<section class="browse top">${head("Loading…")}<div class="toplist">${Array.from({ length: 8 }, () => '<div class="tr sk"></div>').join("")}</div></section>`;

  async function show() {
    box.innerHTML = skeleton();
    let items;
    try {
      items = CHARS ? await getList("chars", async (p) => (await gql(Q_CHAR, { p })).Page.characters)
        : await getList("anime_" + sort, async (p) => (await gql(Q_ANIME, { p, s: [SORTS[sort][0]] })).Page.media);
    } catch (e) { fail("top", e); box.innerHTML = `<section class="browse top">${head("")}<div class="empty"><h2>Couldn't load the list</h2><p>AniList isn't reachable right now. Please try again in a minute.</p><p style="margin-top:16px"><button class="btn p" id="retry">Try again</button></p></div></section>`; return; }
    const tabs = CHARS ? "" : `<div class="ttabs" role="tablist">${Object.entries(SORTS).map(([k, v]) => `<button type="button" role="tab" data-sort="${k}" aria-selected="${k === sort}" class="${k === sort ? "on" : ""}">${v[1]}</button>`).join("")}</div>`;
    const rows = CHARS ? items.map((c, i) => {
      const m = c.media?.nodes?.[0], mt = m ? (m.title.english || m.title.romaji) : "", lc = m ? byAl.get(String(m.id)) : null;
      return `<div class="tr ch"><span class="rk r${i < 3 ? i + 1 : 0}">${i + 1}</span><div class="tp round">${safeUrl(c.image?.large) ? `<img src="${esc(c.image.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>
        <div class="tin"><b class="tn">${esc(c.name.full)}</b>${c.name.native ? `<span class="tj">${esc(c.name.native)}</span>` : ""}<div class="tm">${mt ? (lc ? `<a class="tag lib" href="anime?id=${encodeURIComponent(lc.animeId)}"><i class="icon-play" aria-hidden="true"></i> ${esc(mt)}</a>` : `<span class="tag">${esc(mt)}</span>`) : ""}</div></div>
        <div class="tsc"><i class="icon-heart" aria-hidden="true"></i><b>${fmt(c.favourites || 0)}</b><small>favourites</small></div></div>`;
    }) : items.map((a, i) => {
      const t = a.title.english || a.title.romaji, lc = byAl.get(String(a.id)), sc = a.averageScore ? (a.averageScore / 10).toFixed(1) : "–";
      const inner = `<div class="tp">${safeUrl(a.coverImage?.large) ? `<img src="${esc(a.coverImage.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>`;
      return `<div class="tr"><span class="rk r${i < 3 ? i + 1 : 0}">${i + 1}</span>${lc ? `<a class="tpl" href="anime?id=${encodeURIComponent(lc.animeId)}">${inner}</a>` : inner}
        <div class="tin">${lc ? `<a class="tn" href="anime?id=${encodeURIComponent(lc.animeId)}">${esc(t)}</a>` : `<b class="tn">${esc(t)}</b>`}
          <div class="tm"><span class="tag">${esc(FMT[a.format] || a.format || "")}</span>${a.seasonYear ? `<span class="tag">${a.seasonYear}</span>` : ""}${a.episodes ? `<span class="tag">${a.episodes} ep</span>` : ""}${(a.genres || []).slice(0, 3).map((g) => `<span class="tag g">${esc(g)}</span>`).join("")}</div></div>
        <div class="tsc">${lc ? `<a class="btn p sm" href="anime?id=${encodeURIComponent(lc.animeId)}"><i class="icon-play" aria-hidden="true"></i> Watch</a>` : '<span class="nolib">Not in library</span>'}<div class="sc"><i class="icon-star" aria-hidden="true"></i><b>${sc}</b></div></div></div>`;
    });
    const inLib = CHARS ? 0 : items.filter((a) => byAl.has(String(a.id))).length;
    box.innerHTML = `<section class="browse top">${head(CHARS ? "by AniList favourites" : `${inLib} in your library`)}${tabs}<div class="toplist">${rows.join("")}</div><p class="tsrc">Data from AniList · refreshed hourly</p></section>`;
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-sort]"); if (t && t.dataset.sort !== sort) { sort = t.dataset.sort; show(); }
    if (e.target.closest("#retry")) show();
  });
  show();
})();
