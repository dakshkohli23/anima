import { $, esc, safeUrl, init, loadLibrary, fail } from "./common.js";

const LAST = "AniPulseLast";
const get = () => { try { return JSON.parse(localStorage.getItem(LAST)) || {}; } catch { return {}; } };
const ago = (t) => { const d = Math.max(0, (Date.now() - t) / 1000); if (d < 90) return "just now"; if (d < 3600) return Math.floor(d / 60) + " min ago"; if (d < 86400) return Math.floor(d / 3600) + " h ago"; if (d < 172800) return "yesterday"; return Math.floor(d / 86400) + " days ago"; };

(async function main() {
  const ctx = await init();
  let lib = [];
  try { lib = await loadLibrary(ctx); } catch (e) { fail("history", e); $("content").innerHTML = '<p class="err" role="alert">Couldn\'t load the library.</p>'; return; }
  const byId = new Map(lib.map((c) => [c.animeId, c]));
  const render = () => {
    const rows = Object.entries(get()).map(([id, v]) => ({ c: byId.get(id), id, ep: v.ep, t: v.t })).filter((x) => x.c).sort((a, b) => b.t - a.t);
    $("content").innerHTML = `<section class="browse"><div class="head"><div class="title"><i class="icon-history" aria-hidden="true"></i> Watch history</div><span class="count">${rows.length} title${rows.length === 1 ? "" : "s"}</span>${rows.length ? '<button class="btn o" id="hclear"><i class="icon-trash-2" aria-hidden="true"></i> Clear all</button>' : ""}</div>
      ${rows.length ? `<div class="hlist">${rows.map((x) => `<div class="hit"><a class="him" href="watch?id=${encodeURIComponent(x.id)}&ep=${x.ep}">${safeUrl(x.c.imgUrl) ? `<img src="${esc(x.c.imgUrl)}" alt="" loading="lazy">` : ""}<span class="hplay"><i class="icon-play"></i></span></a>
        <div class="hin"><a class="hname" href="anime?id=${encodeURIComponent(x.id)}">${esc(x.c.name)}</a><div class="hmeta"><span class="cc"><i class="icon-clapperboard"></i>Episode ${esc(x.ep)}</span><span class="hago"><i class="icon-clock"></i> ${esc(ago(x.t))}</span></div></div>
        <a class="btn p" href="watch?id=${encodeURIComponent(x.id)}&ep=${x.ep}"><i class="icon-play"></i> Continue</a><button class="hrm" data-rm="${esc(x.id)}" aria-label="Remove ${esc(x.c.name)} from history"><i class="icon-x"></i></button></div>`).join("")}</div>`
      : '<div class="empty"><h2>Nothing here yet</h2><p>Episodes you watch will show up here so you can pick up where you left off.</p><p style="margin-top:16px"><a class="btn p" href="home"><i class="icon-house"></i> Browse the library</a></p></div>'}</section>`;
  };
  render();
  document.addEventListener("click", (e) => {
    const r = e.target.closest("[data-rm]");
    if (r) { const m = get(); delete m[r.dataset.rm]; localStorage.setItem(LAST, JSON.stringify(m)); return render(); }
    if (e.target.closest("#hclear") && confirm("Clear your watch history?")) { localStorage.removeItem(LAST); render(); }
  });
})();
