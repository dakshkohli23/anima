import { $, esc, card, init, loadLibrary, fail, getWL, setWL } from "./common.js";

(async function main() {
  const ctx = await init();
  let lib = [];
  try { lib = await loadLibrary(ctx); } catch (e) { fail("watchlist", e); $("content").innerHTML = `<p class="err" role="alert">Couldn't load the library.</p>`; return; }
  const byId = new Map(lib.map((c) => [c.animeId, c]));
  const render = () => {
    const ids = getWL(), list = ids.map((i) => byId.get(i)).filter(Boolean);
    $("content").innerHTML = `<section class="browse"><div class="head"><div class="title"><i><i class="fa-solid fa-heart" aria-hidden="true"></i></i> Watchlist</div><span class="count">${list.length} title${list.length === 1 ? "" : "s"}</span></div>
      ${list.length ? `<div class="grid-all wl">${list.map((c) => `<div class="wl-item">${card(c)}<button class="rm" data-rm="${esc(c.animeId)}" aria-label="Remove ${esc(c.name)} from watchlist"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("")}</div>`
        : `<div class="empty"><h2>Your watchlist is empty</h2><p>Open any anime and press <b>Watch list</b> to save it here. The list is stored in this browser.</p><p style="margin-top:16px"><a class="btn p" href="home.html">Browse anime</a></p></div>`}</section>`;
  };
  render();
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rm]"); if (!b) return;
    setWL(getWL().filter((i) => i !== b.dataset.rm)); render();
  });
})();
