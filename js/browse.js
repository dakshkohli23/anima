// Search / Type / Genre / A-Z list — one page, driven by the URL (?q= ?type= ?genre= ?az=)
import { $, esc, genresOf, letterOf, card, init, loadLibrary, fail } from "./common.js";

const PAGE = 48;
const p = new URLSearchParams(location.search);
let q = p.get("q") || "", type = (p.get("type") || "").toUpperCase(), genre = p.get("genre") || "", az = p.get("az") || "";
let lib = [], shown = PAGE;
const LABEL = { TV: "TV", MOVIE: "Movies", OVA: "OVA", ONA: "ONA", SPECIAL: "Special" };
let TYPES = [["", "All"]];   // only the types that exist in the library
const LETTERS = ["0-9", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

(async function main() {
  const ctx = await init();
  $("content").innerHTML = `<div class="grid-all" style="padding-top:28px" aria-busy="true">${Array.from({ length: 12 }, () => '<div class="sk"></div>').join("")}</div>`;
  try { lib = await loadLibrary(ctx); }
  catch (e) { fail("browse", e); $("content").innerHTML = `<p class="err" role="alert">Couldn't load the library.<br><small>${esc(e.code || "unknown")}</small></p>`; return; }
  TYPES = [["", "All"], ...[...new Set(lib.map((c) => String(c.type || "").toUpperCase()).filter(Boolean))].sort().map((t) => [t, LABEL[t] || t])];
  render();
})();

function render() {
  let list = lib;
  if (type) list = list.filter((c) => String(c.type || "").toUpperCase() === type);
  if (genre) list = list.filter((c) => genresOf(c).some((g) => g.toLowerCase() === genre.toLowerCase()));
  if (az && az !== "*") list = list.filter((c) => letterOf(c) === az);
  const s = q.trim().toLowerCase();
  if (s) list = list.filter((c) => `${c.name || ""} ${c.jname || ""}`.toLowerCase().includes(s));
  if (az) list = [...list].sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const title = s ? `<i class="bi bi-eyeglasses"></i> Anime Search : ${esc(q.trim())}` : genre ? `Genre: ${esc(genre)}` : az ? '<i class="bi bi-list-stars"></i> A-Z Anime List' : type ? (TYPES.find((t) => t[0] === type) || [, esc(type)])[1] : "All anime";
  document.title = title.replace(/&[a-z#0-9]+;/g, "") + " · AniPulse";
  const filters = `<div class="text-tabs" role="group" aria-label="Type">${TYPES.map(([k, l]) => `<button class="tab${type === k ? " active" : ""}" data-type="${k}">${l}</button>`).join("")}</div>`;
  const letters = az ? `<div class="az" role="group" aria-label="Letter"><button data-az="*" aria-pressed="${az === "*"}">All</button>${LETTERS.map((l) => `<button data-az="${l}" aria-pressed="${az === l}">${l}</button>`).join("")}</div>` : "";
  const page = list.slice(0, shown);
  $("content").innerHTML = `<section class="browse"><div class="head"><div class="title">${title}</div><span class="count">${list.length} title${list.length === 1 ? "" : "s"}</span></div>
    ${TYPES.length > 2 ? filters : ""}${letters}
    ${page.length ? `<div class="grid-all">${page.map(card).join("")}</div>${list.length > shown ? '<button class="more" id="more">Load more</button>' : ""}`
      : `<div class="search-error-box empty"><h2><i class="bi bi-emoji-dizzy-fill"></i> No anime found</h2><p>Try another search, type, genre or letter.</p></div>`}</section>`;
}

function sync() {
  const n = new URLSearchParams();
  if (q) n.set("q", q); if (type) n.set("type", type); if (genre) n.set("genre", genre); if (az) n.set("az", az);
  history.replaceState(null, "", location.pathname + (n.toString() ? "?" + n : ""));
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-type]"); if (t) { type = t.dataset.type; shown = PAGE; sync(); render(); return; }
  const l = e.target.closest("[data-az]"); if (l) { az = l.dataset.az; shown = PAGE; sync(); render(); return; }
  if (e.target.closest("#more")) { shown += PAGE; render(); }
});
