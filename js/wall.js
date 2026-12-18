/* Login background: tilted anime poster wall. Public AniList trending covers (no sign-in needed), cached 1 day; gradient tiles if offline. */
const wall = document.getElementById("wall");
const KEY = "ap_wall1";
const COLS = 5, PER = 7;
function build(urls) {
  wall.innerHTML = "";
  for (let c = 0; c < COLS; c++) {
    const col = document.createElement("div"); col.className = "wcol" + (c % 2 ? " up" : " down"); col.style.setProperty("--d", (38 + c * 6) + "s");
    const inner = document.createElement("div"); inner.className = "wi";
    const mine = []; for (let i = 0; i < PER; i++) mine.push(urls[(c * PER + i) % Math.max(urls.length, 1)] || "");
    [...mine, ...mine].forEach((u, i) => {
      const t = document.createElement("span"); t.className = "pt t" + ((c * 3 + i) % 5);
      if (u) { const im = new Image(); im.alt = ""; im.decoding = "async"; im.onload = () => { t.style.backgroundImage = `url("${u}")`; t.classList.add("on"); }; im.src = u; }
      inner.appendChild(t);
    });
    col.appendChild(inner); wall.appendChild(col);
  }
}
build([]);
(async () => {
  let urls = [];
  try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && Date.now() - c.at < 864e5 && c.u?.length) urls = c.u; } catch {}
  if (!urls.length) {
    try {
      const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: "{Page(perPage:40){media(sort:TRENDING_DESC,type:ANIME,isAdult:false){coverImage{large}}}}" }) });
      const j = await r.json();
      urls = (j?.data?.Page?.media || []).map((m) => m.coverImage?.large).filter((u) => /^https:\/\//.test(u || ""));
      if (urls.length) try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), u: urls })); } catch {}
    } catch {}
  }
  if (urls.length) build(urls);
})();
