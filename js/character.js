/* Character detail — live from AniList. */
import { $, esc, safeUrl, init, loadLibrary, fail, MONTHS } from "./common.js";

const Q = `query($id:Int){Character(id:$id){id name{full native alternative alternativeSpoiler} image{large} description(asHtml:false) gender age dateOfBirth{year month day} bloodType favourites siteUrl
  media(perPage:50,sort:POPULARITY_DESC){edges{characterRole voiceActors(sort:RELEVANCE){id languageV2 name{full native} image{medium}} node{id type format seasonYear isAdult title{romaji english} coverImage{large}}}}}}`;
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
  /* split description into "Label: value" attributes + biography */
  const raw = String(c.description || "").replace(/~!.*?!~/gs, "").replace(/<[^>]*>/g, "").replace(/~~~/g, "");
  const attrs = [], bioLines = [];
  for (const ln of raw.split(/\n/)) {
    const m = /^\s*(?:__|\*\*)\s*([^_*:]{2,32}?)\s*:?\s*(?:__|\*\*)\s*:?\s*(.*)$/.exec(ln);
    if (m && m[2].trim() && m[2].length < 220) attrs.push([m[1].trim(), m[2].replace(/__|\*\*/g, "").trim()]); else bioLines.push(ln);
  }
  const bio = esc(bioLines.join("\n").trim()).replace(/__(.+?)__/g, "<b>$1</b>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n{2,}/g, "<br><br>").replace(/\n/g, "<br>");
  const aIcon = (k) => { k = k.toLowerCase(); return /occupation|job|profession|class|title/.test(k) ? "briefcase" : /affiliation|team|group|clan|family|organi|school|guild|member/.test(k) ? "users" : /grade|rank|level|tier|position/.test(k) ? "medal" : /technique|ability|abilities|power|skill|magic|quirk|style|weapon/.test(k) ? "sparkles" : /height/.test(k) ? "ruler" : /weight/.test(k) ? "weight" : /species|race|origin|nationality|home|birthplace|residence|location/.test(k) ? "map-pin" : /status|alias|nickname|epithet|codename/.test(k) ? "shield" : "info"; };
  const mainN = edges.filter((e) => e.characterRole === "MAIN").length, suppN = edges.filter((e) => e.characterRole === "SUPPORTING").length;
  const mangaE = (c.media?.edges || []).filter((e) => e.node && !e.node.isAdult && e.node.type === "MANGA");
  /* voice actors grouped by language */
  const vaLang = {}; for (const e of edges) for (const v of e.voiceActors || []) { const L = v.languageV2 || "Other"; (vaLang[L] = vaLang[L] || new Map()).set(v.id, v); }
  const langs = ["Japanese", "English", ...Object.keys(vaLang).filter((l) => l !== "Japanese" && l !== "English")].filter((l) => vaLang[l]).slice(0, 4);
  const img = safeUrl(c.image?.large);
  box.innerHTML = `<section class="browse chp">
    <a class="back" href="top-characters"><i class="icon-arrow-left" aria-hidden="true"></i> Top 100 Characters</a>
    <div class="chhero">
      ${img ? `<div class="chbg" style="background-image:url('${esc(img)}')"></div>` : ""}
      <div class="chpic">${img ? `<img src="${esc(img)}" alt="${esc(c.name.full)}">` : ""}<span class="chrk"><i class="icon-heart" aria-hidden="true"></i> ${fmtN(c.favourites || 0)}</span></div>
      <div class="chinfo">
        <p class="eyebrow"><i class="icon-crown" aria-hidden="true"></i> Character</p>
        <h1>${esc(c.name.full)}</h1>
        ${c.name.native ? `<p class="chjp">${esc(c.name.native)}</p>` : ""}
        <div class="chstats">
          <div><i class="icon-heart" aria-hidden="true"></i><b>${fmtN(c.favourites || 0)}</b><span>Favourites</span></div>
          <div><i class="icon-clapperboard" aria-hidden="true"></i><b>${edges.length}</b><span>Anime</span></div>
          <div><i class="icon-star" aria-hidden="true"></i><b>${mainN}</b><span>Main role${mainN === 1 ? "" : "s"}</span></div>
          <div><i class="icon-mic" aria-hidden="true"></i><b>${vas.length}</b><span>Voice actor${vas.length === 1 ? "" : "s"}</span></div>
        </div>
        <div class="chchips">${facts.map((f) => { const k = f[0], ic = k === "Gender" ? (/^f/i.test(f[1]) ? "venus" : /^m/i.test(f[1]) ? "mars" : "user") : k === "Age" ? "hourglass" : k === "Birthday" ? "cake" : "droplet"; return `<span class="chip"><i class="icon-${ic}" aria-hidden="true"></i><small>${esc(k)}</small> ${esc(f[1])}</span>`; }).join("")}</div>
        ${alts.length ? `<p class="chalt"><i class="icon-tag" aria-hidden="true"></i> <b>Also known as</b> ${alts.map(esc).join(" · ")}</p>` : ""}
        ${safeUrl(c.siteUrl) ? `<a class="chlink" href="${esc(c.siteUrl)}" target="_blank" rel="noopener noreferrer"><i class="icon-external-link" aria-hidden="true"></i> View on AniList</a>` : ""}
      </div>
    </div>
    ${attrs.length ? `<h2 class="chh"><i class="icon-id-card" aria-hidden="true"></i> Profile</h2>
    <div class="chattrs">${attrs.map(([k, v]) => `<div class="at"><span class="ai"><i class="icon-${aIcon(k)}" aria-hidden="true"></i></span><div><small>${esc(k)}</small><b>${esc(v)}</b></div></div>`).join("")}</div>` : ""}
    ${bio ? `<h2 class="chh"><i class="icon-book-open" aria-hidden="true"></i> Biography</h2>
    <div class="chbio gl"><div class="chdesc" id="chdesc">${bio}</div><button type="button" class="chmore" id="chmore" hidden>Read more</button></div>` : (attrs.length ? "" : '<p class="chalt">No description available.</p>')}
    ${edges.length ? `<h2 class="chh"><i class="icon-clapperboard" aria-hidden="true"></i> Appears in <span>${edges.length}</span></h2>
    <div class="topgrid chmedia">${edges.map((e) => { const n = e.node, t = n.title.english || n.title.romaji, lc = byAl.get(String(n.id)), r = role(e.characterRole);
      const inner = `<div class="tcp">${safeUrl(n.coverImage?.large) ? `<img src="${esc(n.coverImage.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${r ? `<span class="rtag ${esc(e.characterRole.toLowerCase())}">${r}</span>` : ""}${lc ? '<span class="inlib"><i class="icon-play" aria-hidden="true"></i> Watch</span>' : ""}</div><div class="tcb"><b class="tn">${esc(t)}</b><span class="tj">${esc([FMT[n.format] || n.format, n.seasonYear].filter(Boolean).join(" · "))}</span></div>`;
      return lc ? `<a class="tc lib" href="anime?id=${encodeURIComponent(lc.animeId)}" title="${esc(t)}">${inner}</a>` : `<div class="tc off" title="${esc(t)} — not in library">${inner}</div>`; }).join("")}</div>` : ""}
    ${langs.length ? `<h2 class="chh"><i class="icon-mic" aria-hidden="true"></i> Voice actors</h2>
    ${langs.map((l) => `<p class="chlang">${esc(l)}</p><div class="vagrid">${[...vaLang[l].values()].slice(0, 6).map((v) => `<div class="va">${safeUrl(v.image?.medium) ? `<img src="${esc(v.image.medium)}" alt="" loading="lazy" onerror="this.remove()">` : "<i></i>"}<div><b>${esc(v.name.full)}</b>${v.name.native ? `<span>${esc(v.name.native)}</span>` : ""}</div></div>`).join("")}</div>`).join("")}` : ""}
    ${mangaE.length ? `<h2 class="chh"><i class="icon-scroll" aria-hidden="true"></i> Also in manga &amp; novels <span>${mangaE.length}</span></h2>
    <div class="mgrow">${mangaE.slice(0, 14).map((e) => `<div class="mg" title="${esc(e.node.title.english || e.node.title.romaji)}">${safeUrl(e.node.coverImage?.large) ? `<img src="${esc(e.node.coverImage.large)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<b>${esc(e.node.title.english || e.node.title.romaji)}</b></div>`).join("")}</div>` : ""}
    <p class="tsrc">Data from AniList</p>
  </section>`;
  const dd = $("chdesc"), mb = $("chmore");
  if (dd && mb) { if (dd.scrollHeight > dd.clientHeight + 4) mb.hidden = false; mb.onclick = () => { const o = dd.classList.toggle("open"); mb.textContent = o ? "Show less" : "Read more"; }; }
})();
