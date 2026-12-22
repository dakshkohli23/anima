/* Character detail — live from AniList. */
import { $, esc, safeUrl, init, loadLibrary, fail, MONTHS } from "./common.js";

const Q = `query($id:Int){Character(id:$id){id name{full native alternative alternativeSpoiler} image{large} description(asHtml:false) gender age dateOfBirth{year month day} bloodType favourites siteUrl
  media(perPage:30,sort:POPULARITY_DESC){edges{characterRole voiceActors(language:JAPANESE,sort:RELEVANCE){id name{full native} image{medium}} node{id type format seasonYear isAdult title{romaji english} coverImage{large}}}}}}`;
const FMT = { TV: "TV", TV_SHORT: "TV Short", MOVIE: "Movie", OVA: "OVA", ONA: "ONA", SPECIAL: "Special", MUSIC: "Music", MANGA: "Manga", NOVEL: "Novel", ONE_SHOT: "One-shot" };
const fmtN = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + "K" : String(n);
/* AniList description → safe HTML: drop spoilers, keep bold labels + line breaks */
const desc = (t) => esc(String(t || "").replace(/~!.*?!~/gs, "").replace(/<[^>]*>/g, "").replace(/~~~/g, "").trim()).replace(/__(.+?)__/g, "<b>$1</b>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n{2,}/g, "<br><br>").replace(/\n/g, "<br>");

(async function main() {
  const ctx = await init(), box = $("content");
  const id = Number(new URLSearchParams(location.search).get("id"));
  if (!Number.isInteger(id) || id <= 0) { box.innerHTML = '<div class="empty"><h2>Character not found</h2><p><a class="btn p" href="top-characters">Top 100 Characters</a></p></div>'; return; }
  box.innerHTML = '<section class="browse chp"><div class="chsk"></div></section>';
  let lib = []; try { lib = await loadLibrary(ctx); } catch (e) { fail("character", e); }
  const byAl = new Map(lib.filter((c) => c.anilistId).map((c) => [String(c.anilistId), c]));
  let c;
  const ck = "ap_char_" + id;
  try { const k = JSON.parse(sessionStorage.getItem(ck)); if (k && Date.now() - k.at < 36e5) c = k.d; } catch {}
  if (!c) {
    try {
      const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: Q, variables: { id } }) });
      c = (await r.json())?.data?.Character; if (!c) throw new Error("not found");
      try { sessionStorage.setItem(ck, JSON.stringify({ at: Date.now(), d: c })); } catch {}
    } catch (e) { fail("character", e); box.innerHTML = '<div class="empty"><h2>Couldn\'t load this character</h2><p>AniList isn\'t reachable or the character doesn\'t exist.</p><p style="margin-top:16px"><a class="btn p" href="top-characters">Back to Top 100</a></p></div>'; return; }
  }
  document.title = c.name.full + " · AniPulse";
  const edges = (c.media?.edges || []).filter((e) => e.node && !e.node.isAdult && e.node.type === "ANIME");
  const dob = c.dateOfBirth && c.dateOfBirth.month ? `${MONTHS[c.dateOfBirth.month - 1]} ${c.dateOfBirth.day || ""}${c.dateOfBirth.year ? ", " + c.dateOfBirth.year : ""}`.replace("  ", " ").trim() : "";
  const facts = [["Gender", c.gender], ["Age", c.age], ["Birthday", dob], ["Blood type", c.bloodType]].filter((f) => f[1]);
  const alts = [...(c.name.alternative || [])].filter(Boolean).slice(0, 6);
  const vas = []; const seenVa = new Set();
  for (const e of edges) for (const v of e.voiceActors || []) if (!seenVa.has(v.id)) { seenVa.add(v.id); vas.push(v); }
  const role = (r) => r === "MAIN" ? "Main" : r === "SUPPORTING" ? "Supporting" : r === "BACKGROUND" ? "Background" : "";
  const d = desc(c.description);
  box.innerHTML = `<section class="browse chp">
    <a class="back" href="top-characters"><i class="icon-arrow-left" aria-hidden="true"></i> Top 100 Characters</a>
    <div class="chhero gl">
      <div class="chpic">${safeUrl(c.image?.large) ? `<img src="${esc(c.image.large)}" alt="${esc(c.name.full)}">` : ""}</div>
      <div class="chinfo">
        <p class="eyebrow"><i class="icon-crown" aria-hidden="true"></i> Character</p>
        <h1>${esc(c.name.full)}</h1>
        ${c.name.native ? `<p class="chjp">${esc(c.name.native)}</p>` : ""}
        <div class="chchips"><span class="chip chfav"><i class="icon-heart" aria-hidden="true"></i> ${fmtN(c.favourites || 0)} favourites</span>${facts.map((f) => `<span class="chip"><small>${esc(f[0])}</small> ${esc(f[1])}</span>`).join("")}</div>
        ${alts.length ? `<p class="chalt"><b>Also known as</b> ${alts.map(esc).join(" · ")}</p>` : ""}
        ${d ? `<div class="chdesc" id="chdesc">${d}</div><button type="button" class="chmore" id="chmore" hidden>Read more</button>` : '<p class="chalt">No description available.</p>'}
      </div>
    </div>
    ${edges.length ? `<h2 class="chh"><i class="icon-clapperboard" aria-hidden="true"></i> Appears in <span>${edges.length}</span></h2>
    <div class="topgrid chmedia">${edges.map((e) => { const n = e.node, t = n.title.english || n.title.romaji, lc = byAl.get(String(n.id)), r = role(e.characterRole);
      const inner = `<div class="tcp">${safeUrl(n.coverImage?.large) ? `<img src="${esc(n.coverImage.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${r ? `<span class="rtag">${r}</span>` : ""}${lc ? '<span class="inlib"><i class="icon-play" aria-hidden="true"></i> Watch</span>' : ""}</div><div class="tcb"><b class="tn">${esc(t)}</b><span class="tj">${esc([FMT[n.format] || n.format, n.seasonYear].filter(Boolean).join(" · "))}</span></div>`;
      return lc ? `<a class="tc lib" href="anime?id=${encodeURIComponent(lc.animeId)}" title="${esc(t)}">${inner}</a>` : `<div class="tc off" title="${esc(t)} — not in library">${inner}</div>`; }).join("")}</div>` : ""}
    ${vas.length ? `<h2 class="chh"><i class="icon-mic" aria-hidden="true"></i> Voice actors (Japanese) <span>${vas.length}</span></h2>
    <div class="vagrid">${vas.slice(0, 8).map((v) => `<div class="va">${safeUrl(v.image?.medium) ? `<img src="${esc(v.image.medium)}" alt="" loading="lazy" onerror="this.remove()">` : "<i></i>"}<div><b>${esc(v.name.full)}</b>${v.name.native ? `<span>${esc(v.name.native)}</span>` : ""}</div></div>`).join("")}</div>` : ""}
    <p class="tsrc">Data from AniList</p>
  </section>`;
  const dd = $("chdesc"), mb = $("chmore");
  if (dd && mb) { if (dd.scrollHeight > dd.clientHeight + 4) mb.hidden = false; mb.onclick = () => { const o = dd.classList.toggle("open"); mb.textContent = o ? "Show less" : "Read more"; }; }
})();
