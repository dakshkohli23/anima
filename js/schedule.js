import { esc } from "./common.js";

/* Estimated airing schedule for the next 7 days (AniList), shown in the viewer's own time zone.
   Titles that exist in the library link to their page. */
const DAYS = 7, FIRST = 7;
const Q = "query($a:Int,$b:Int,$p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage}airingSchedules(airingAt_greater:$a,airingAt_lesser:$b,sort:TIME){airingAt episode media{id isAdult countryOfOrigin title{romaji english}}}}}";
const cache = new Map();
let sel = 0, expanded = false, days = [], byAl = new Map(), root;

const pad = (n) => String(n).padStart(2, "0");
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
function gmt() { const o = -new Date().getTimezoneOffset(), s = o < 0 ? "-" : "+"; return `GMT${s}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`; }

async function loadDay(i) {
  if (cache.has(i)) return cache.get(i);
  const from = Math.floor(days[i].getTime() / 1000) - 1, to = from + 86401, out = [];
  for (let p = 1; p <= 5; p++) {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: Q, variables: { a: from, b: to, p } }) });
    if (!r.ok) throw new Error("AniList " + r.status);
    const pg = (await r.json())?.data?.Page;
    (pg?.airingSchedules || []).forEach((s) => { if (s.media && !s.media.isAdult && s.media.countryOfOrigin === "JP") out.push(s); });
    if (!pg?.pageInfo?.hasNextPage) break;
  }
  cache.set(i, out); return out;
}

function tabs() {
  return days.map((d, i) => `<button class="sc-day${i === sel ? " on" : ""}" data-day="${i}" role="tab" aria-selected="${i === sel}"><b>${d.toLocaleDateString("en-US", { weekday: "short" })}</b><small>${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small></button>`).join("");
}
function listHtml(items) {
  if (items === null) return '<div class="sc-load"><div class="spin"></div></div>';
  if (items === false) return '<p class="sc-empty">Couldn\'t load the schedule right now. Try again in a moment.</p>';
  if (!items.length) return '<p class="sc-empty">Nothing scheduled for this day.</p>';
  const show = expanded ? items : items.slice(0, FIRST);
  return show.map((s) => {
    const t = new Date(s.airingAt * 1000), name = s.media.title.english || s.media.title.romaji, lib = byAl.get(s.media.id);
    const nm = lib ? `<a href="anime.html?id=${encodeURIComponent(lib)}">${esc(name)}</a>` : `<span>${esc(name)}</span>`;
    return `<li><time>${pad(t.getHours())}:${pad(t.getMinutes())}</time><div class="nm">${nm}${lib ? '<i class="bi bi-check-circle-fill inlib" title="In your library" aria-hidden="true"></i>' : ""}</div><div class="ep"><i class="fa-solid fa-caret-right" aria-hidden="true"></i> Episode ${s.episode}</div></li>`;
  }).join("") + (items.length > FIRST ? `<button class="sc-more" data-more>${expanded ? "Show less" : "Show more"}</button>` : "");
}
async function paint() {
  root.querySelector(".sc-days").innerHTML = tabs();
  const ul = root.querySelector(".sc-list"), want = sel;
  const have = cache.get(sel);
  ul.innerHTML = listHtml(have ?? null);
  if (have) return;
  try { const items = await loadDay(want); if (sel === want) ul.innerHTML = listHtml(items); }
  catch { if (sel === want) ul.innerHTML = listHtml(false); }
}
function tick() {
  const el = root && root.querySelector(".sc-clock");
  if (!el || !document.body.contains(el)) return clearInterval(tick.t);
  const n = new Date();
  el.textContent = `(${gmt()}) ${n.toLocaleDateString("en-US")} ${n.toLocaleTimeString("en-US")}`;
}

export function mountSchedule(el, lib) {
  root = el; sel = 0; expanded = false;
  const t0 = startOfDay(new Date());
  days = Array.from({ length: DAYS }, (_, i) => new Date(t0.getTime() + i * 86400000 + 3600000 * 0)).map((d, i) => { const x = new Date(t0); x.setDate(t0.getDate() + i); return x; });
  byAl = new Map((lib || []).filter((c) => c.anilistId).map((c) => [Number(c.anilistId), c.animeId]));
  el.innerHTML = `<section class="schedule"><div class="head"><div class="title"><i class="bi bi-calendar-week" aria-hidden="true"></i> Estimated Schedule</div><span class="sc-clock"></span></div>
    <div class="sc-nav"><button class="sc-arrow" data-dir="-1" aria-label="Previous days"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button><div class="sc-days" role="tablist"></div><button class="sc-arrow" data-dir="1" aria-label="Next days"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button></div>
    <ul class="sc-list"></ul></section>`;
  el.onclick = (e) => {
    const d = e.target.closest("[data-day]"); if (d) { sel = Number(d.dataset.day); expanded = false; return paint(); }
    const a = e.target.closest("[data-dir]"); if (a) { const s = el.querySelector(".sc-days"); return s.scrollBy({ left: Number(a.dataset.dir) * s.clientWidth * 0.8, behavior: "smooth" }); }
    if (e.target.closest("[data-more]")) { expanded = !expanded; paint(); }
  };
  clearInterval(tick.t); tick(); tick.t = setInterval(tick, 1000);
  paint();
}
