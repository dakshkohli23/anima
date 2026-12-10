import { $, esc, card, init, loadLibrary, fail } from "./common.js";

(async function main() {
  const ctx = await init();
  let lib = [];
  try { lib = await loadLibrary(ctx); } catch (e) { fail("editorpick", e); $("content").innerHTML = `<p class="err" role="alert">Couldn't load the library.</p>`; return; }
  const list = lib.filter((c) => c.editorPick);
  $("content").innerHTML = `<section class="browse"><div class="head"><div class="title"><i class="bi bi-award-fill" aria-hidden="true"></i> Editor's Pick</div><span class="count">${list.length} title${list.length === 1 ? "" : "s"}</span></div>
    ${list.length ? `<div class="grid-all">${list.map(card).join("")}</div>` : `<div class="empty"><h2>No picks yet</h2><p>Titles chosen in the admin panel (Editor's Pick) will show up here.</p></div>`}</section>`;
})();
