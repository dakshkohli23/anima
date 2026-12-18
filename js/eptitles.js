/* Auto episode titles: fills missing/generic titles (and thumbnails) from AniList (+ Jikan fallback). Cached 7 days. */
const GEN = /^\s*(episode|ep\.?)\s*\d+\s*$/i;
const KEY = (id) => "ap_ept2_" + id;
const needs = (e) => !e.title || GEN.test(String(e.title));
function apply(eps, map) {
  let ch = false;
  for (const e of eps) {
    const m = map[e.number]; if (!m) continue;
    if (needs(e) && m.t) { e.title = m.t; ch = true; }
    if (!e.image && m.i && /^https:\/\//.test(m.i)) { e.image = m.i; ch = true; }
  }
  return ch;
}
function cached(id) { try { const c = JSON.parse(localStorage.getItem(KEY(id))); if (c && Date.now() - c.at < (c.ok ? 6048e5 : 36e5)) return c.map; } catch {} return null; }
/* sync: apply cache only. returns true if anything changed */
export function applyCachedTitles(a) {
  const eps = Array.isArray(a.episodes) ? a.episodes : []; const id = a.anilistId;
  if (!eps.length || !/^\d+$/.test(String(id || ""))) return false;
  const c = cached(id); return c ? apply(eps, c) : false;
}
/* async: fetch when some titles are missing and no fresh cache. resolves true if anything changed */
export async function fetchEpisodeTitles(a) {
  const eps = Array.isArray(a.episodes) ? a.episodes : []; const id = a.anilistId;
  if (!eps.length || !/^\d+$/.test(String(id || "")) || !eps.some(needs)) return false;
  if (cached(id)) return false;
  const map = {}; let mal = null;
  try {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: "query($id:Int){Media(id:$id,type:ANIME){idMal streamingEpisodes{title thumbnail}}}", variables: { id: Number(id) } }) });
    const j = await r.json(); const m = j?.data?.Media; mal = m?.idMal || null;
    for (const s of m?.streamingEpisodes || []) {
      const x = /^\s*(?:episode|ep\.?|e)?\s*(\d+)\s*[-–—:.)]\s*(.+)$/i.exec(s.title || ""); if (!x) continue;
      const n = Number(x[1]); if (!map[n]) map[n] = { t: x[2].trim().slice(0, 120), i: s.thumbnail || "" };
    }
  } catch {}
  if (mal && eps.some((e) => needs(e) && !map[e.number])) {
    try {
      for (let p = 1; p <= 4; p++) {
        const r = await fetch(`https://api.jikan.moe/v4/anime/${mal}/episodes?page=${p}`); if (!r.ok) break;
        const j = await r.json();
        for (const d of j.data || []) if (d.mal_id && d.title && !map[d.mal_id]) map[d.mal_id] = { t: String(d.title).slice(0, 120), i: "" };
        if (!j.pagination?.has_next_page) break;
      }
    } catch {}
  }
  const ok = Object.keys(map).length > 0;
  try { localStorage.setItem(KEY(id), JSON.stringify({ at: Date.now(), ok, map })); } catch {}
  if (!ok) console.warn("[AniPulse] no episode titles found for AniList id", id, mal ? "(MAL " + mal + ")" : "(no MAL id / request blocked)");
  return apply(eps, map);
}
