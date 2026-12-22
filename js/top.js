/* Top 100 Anime / Top 100 Characters — live from AniList, cached 1 hour. */
import { $, esc, safeUrl, init, loadLibrary, fail, MONTHS } from "./common.js";

const here = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
const CHARS = here === "top-characters";
const Q_ANIME = `query($p:Int,$s:[MediaSort]){Page(page:$p,perPage:50){media(type:ANIME,sort:$s,isAdult:false){id format episodes duration season seasonYear averageScore popularity favourites genres status studios(isMain:true){nodes{name}} title{romaji english native} coverImage{large color}}}}`;
const Q_CHAR = `query($p:Int){Page(page:$p,perPage:50){characters(sort:FAVOURITES_DESC){id favourites name{full native} image{large} gender age bloodType dateOfBirth{month day} media(perPage:1,sort:POPULARITY_DESC){edges{characterRole voiceActors(language:JAPANESE,sort:RELEVANCE){name{full}} node{id title{romaji english}}}}}}}`;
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
  const skeleton = () => `<section class="browse top">${head("Loading…")}<div class="topgrid">${Array.from({ length: 12 }, () => '<div class="tc sk"></div>').join("")}</div></section>`;

  async function show() {
    box.innerHTML = skeleton();
    let items;
    try {
      items = CHARS ? await getList("chars2", async (p) => (await gql(Q_CHAR, { p })).Page.characters)
        : await getList("anime2_" + sort, async (p) => (await gql(Q_ANIME, { p, s: [SORTS[sort][0]] })).Page.media);
    } catch (e) { fail("top", e); box.innerHTML = `<section class="browse top">${head("")}<div class="empty"><h2>Couldn't load the list</h2><p>AniList isn't reachable right now. Please try again in a minute.</p><p style="margin-top:16px"><button class="btn p" id="retry">Try again</button></p></div></section>`; return; }
    const tabs = CHARS ? "" : `<div class="ttabs" role="tablist">${Object.entries(SORTS).map(([k, v]) => `<button type="button" role="tab" data-sort="${k}" aria-selected="${k === sort}" class="${k === sort ? "on" : ""}">${v[1]}</button>`).join("")}</div>`;
    const medal = (i) => (i < 3 ? " m" + (i + 1) : "");
    const rows = CHARS ? items.map((c, i) => {
      const e0 = c.media?.edges?.[0], m = e0?.node, mt = m ? (m.title.english || m.title.romaji) : "", va = e0?.voiceActors?.[0]?.name?.full || "";
      const g = String(c.gender || "").toLowerCase(), gi = g.startsWith("f") ? "venus" : g.startsWith("m") ? "mars" : "user";
      const gl = [c.gender, c.age ? c.age + " yrs" : ""].filter(Boolean).join(" · "), bd = c.dateOfBirth?.month ? MONTHS[c.dateOfBirth.month - 1] + (c.dateOfBirth.day ? " " + c.dateOfBirth.day : "") : "";
      const line = (ic, txt, cls = "") => txt ? `<span class="dl ${cls}"><i class="icon-${ic}" aria-hidden="true"></i><em>${esc(txt)}</em></span>` : "";
      const role = e0?.characterRole === "MAIN" ? "Main" : e0?.characterRole === "SUPPORTING" ? "Supporting" : "";
      return `<a class="tc ch${medal(i)}" href="character?id=${c.id}" title="${esc(c.name.full)}"><div class="tcp">${safeUrl(c.image?.large) ? `<img src="${esc(c.image.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<span class="rk">${i + 1}</span>${role ? `<span class="rtag">${role}</span>` : ""}<span class="fav"><i class="icon-heart" aria-hidden="true"></i>${fmt(c.favourites || 0)}</span></div>
        <div class="tcb"><b class="tn">${esc(c.name.full)}</b>${c.name.native ? `<span class="tj">${esc(c.name.native)}</span>` : ""}<div class="dls">${line("clapperboard", mt, "an")}${line("mic", va)}${line(gi, gl)}${line("cake", bd)}</div></div></a>`;
    }) : items.map((a, i) => {
      const t = a.title.english || a.title.romaji, lc = byAl.get(String(a.id)), sc = a.averageScore ? (a.averageScore / 10).toFixed(1) : "–";
      const line = (ic, txt, cls = "") => txt ? `<span class="dl ${cls}"><i class="icon-${ic}" aria-hidden="true"></i><em>${esc(txt)}</em></span>` : "";
      const fm = FMT[a.format] || a.format || "", fmeta = [fm, a.episodes ? a.episodes + " ep" : "", a.duration ? a.duration + " min" : ""].filter(Boolean).join(" · ");
      const se = [a.season ? a.season[0] + a.season.slice(1).toLowerCase() : "", a.seasonYear || ""].filter(Boolean).join(" ");
      const studio = a.studios?.nodes?.[0]?.name || "";
      const st = a.status === "RELEASING" ? ["Airing", "live"] : a.status === "NOT_YET_RELEASED" ? ["Upcoming", "soon"] : a.status === "FINISHED" ? ["Finished", "done"] : null;
      const gen = (a.genres || []).slice(0, 2);
      const inner = `<div class="tcp">${safeUrl(a.coverImage?.large) ? `<img src="${esc(a.coverImage.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<span class="rk">${i + 1}</span>${st ? `<span class="rtag st ${st[1]}">${st[1] === "live" ? "<s></s>" : ""}${st[0]}</span>` : ""}<span class="fav sc"><i class="icon-star" aria-hidden="true"></i>${sc}</span>${lc ? '<span class="inlib"><i class="icon-play" aria-hidden="true"></i> Watch</span>' : ""}</div>
        <div class="tcb"><b class="tn">${esc(t)}</b>${a.title.native ? `<span class="tj">${esc(a.title.native)}</span>` : ""}<div class="dls">${line("tv", fmeta, "an")}${line("calendar", se)}${line("building-2", studio)}${line("users", a.popularity ? fmt(a.popularity) + " members" : "")}${line("heart", a.favourites ? fmt(a.favourites) + " favourites" : "", "hf")}</div>${gen.length ? `<div class="gens">${gen.map((g) => `<span>${esc(g)}</span>`).join("")}</div>` : ""}</div>`;
      return lc ? `<a class="tc${medal(i)} lib" href="anime?id=${encodeURIComponent(lc.animeId)}" title="${esc(t)}">${inner}</a>` : `<div class="tc${medal(i)} off" title="${esc(t)} — not in library">${inner}</div>`;
    });
    const inLib = CHARS ? 0 : items.filter((a) => byAl.has(String(a.id))).length;
    box.innerHTML = `<section class="browse top">${head(CHARS ? "by AniList favourites" : `${inLib} in your library`)}${tabs}<div class="topgrid">${rows.join("")}</div><p class="tsrc">Data from AniList · refreshed hourly</p></section>`;
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-sort]"); if (t && t.dataset.sort !== sort) { sort = t.dataset.sort; show(); }
    if (e.target.closest("#retry")) show();
  });
  show();
})();
