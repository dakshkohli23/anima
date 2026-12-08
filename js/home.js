import { firebaseConfig } from "./config.js";

const LOGIN_PAGE = "index.html";
const ADMIN_PAGE = "admin.html";
const ANIME_PAGE = "anime.html";   // next page: anime.html?id=<animeId>

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : "");
const PAGE = 48;

let all = [];      // az-list
let picks = [];    // editor-pick
let tab = "home";  // home | TV | MOVIE | OVA | ONA | SPECIAL
let letter = "*";
let query = new URLSearchParams(location.search).get("q") || "";
let heroIdx = 0;
let shown = PAGE;

const V = "13.4.0";
let A, F, auth, db;
async function boot() {
  try {
    const [app, a, f] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    ]);
    A = a; F = f;
    const fbApp = app.initializeApp(firebaseConfig);
    auth = A.getAuth(fbApp); db = F.getFirestore(fbApp);
  } catch {
    document.body.classList.remove("gated");
    $("content").innerHTML = `<p class="err" role="alert">Couldn't load. Check your connection and refresh.</p>`;
    return;
  }
  A.onAuthStateChanged(auth, async (user) => {
    console.log("[home] auth state:", user ? "signed in as " + user.email : "signed out");
    if (!user) return location.replace(LOGIN_PAGE);
    document.body.classList.remove("gated");
    const name = user.displayName || user.email.split("@")[0];
    $("avatar").textContent = name.trim().charAt(0).toUpperCase();
    $("who-name").textContent = name;
    $("who-mail").textContent = user.email;
    let isAdmin = false;
    try { isAdmin = (await F.getDoc(F.doc(db, "admins", user.uid))).exists(); } catch {}
    if (isAdmin) $("admin-link").hidden = false;
    // invite-only gate: the administrator must approve each email (Admin panel → Members)
    if (!isAdmin) {
      try {
        const m = await F.getDoc(F.doc(db, "members", user.email.toLowerCase()));
        if (!m.exists() || m.data().active !== true) return blocked();
      } catch (e) {
        console.error("[home] member check failed:", e.code, e.message);
        $("content").innerHTML = `<p class="err" role="alert">Couldn't verify your access. Try again in a moment.<br><small>${esc(e.code || "unknown")}</small></p>`;
        return;
      }
    }
    await load();
  });
}

function blocked() {
  $("hero").innerHTML = "";
  $("content").innerHTML = `<div class="empty"><p class="eyebrow">Private library</p><h2 class="serif">Your account isn't approved yet.</h2><p>Ask the administrator to approve <b>${esc(auth.currentUser.email)}</b>.</p></div>`;
}

async function load() {
  $("content").innerHTML = `<div class="grid-all" style="padding-top:28px" aria-busy="true">${Array.from({ length: 12 }, () => '<div class="sk"></div>').join("")}</div>`;
  let docs = [];
  try {
    const snap = await F.getDocs(F.collection(db, "anime"));
    docs = snap.docs.map((d) => ({ animeId: d.id, ...d.data() }));
  } catch (e) {
    console.error("[home] library load failed:", e.code, e.message);
    $("hero").innerHTML = "";
    $("content").innerHTML = `<p class="err" role="alert">Couldn't load the library. Try again in a moment.<br><small>${esc(e.code || "unknown")}</small></p>`;
    return;
  }
  all = docs.filter((c) => !c.hidden && c.name).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || String(a.name).localeCompare(String(b.name)));
  picks = all.filter((c) => c.editorPick).map((c) => ({ ...c, cover: c.cover || c.imgUrl })).slice(0, 10);
  render();
}

const isAdult = (c) => c.isAdult === true || String(c.isAdult).toUpperCase() === "TRUE";
const genresOf = (c) => { if (Array.isArray(c.genres)) return c.genres; try { const g = JSON.parse(c.genres); return Array.isArray(g) ? g : []; } catch { return []; } };
const typeKey = (c) => String(c.type || "").toLowerCase();
const letterOf = (c) => { const ch = String(c.name || "?").trim().charAt(0).toUpperCase(); return /[0-9]/.test(ch) ? "0-9" : /[A-Z]/.test(ch) ? ch : "#"; };

function card(c) {
  const img = safeUrl(c.imgUrl);
  const b = [];
  if (c.sub) b.push(`<span class="sub">${esc(c.sub)}</span>`);
  if (c.dub) b.push(`<span class="dub">${esc(c.dub)}</span>`);
  if (c.hindi) b.push(`<span class="hindi">${esc(c.hindi)}</span>`);
  if (c.totalEpisodes) b.push(`<span class="ep">${esc(c.totalEpisodes)}</span>`);
  return `<a class="card" href="${ANIME_PAGE}?id=${encodeURIComponent(c.animeId)}" title="${esc(c.name)}">
    <div class="poster">${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${isAdult(c) ? '<span class="adult">18+</span>' : ""}</div>
    <div class="info"><div class="stat">${b.join("")}</div><span class="type ${esc(typeKey(c))}">${esc(c.type || "")}</span></div>
    <h3>${esc(c.name)}</h3></a>`;
}

function hero() {
  if (!picks.length) return "";
  const c = picks[heroIdx % picks.length];
  const bg = safeUrl(c.cover);
  const meta = [c.type ? `[${c.type}]` : "", c.releaseDate ? `[${c.releaseDate}]` : "", genresOf(c).slice(0, 3).join(", ")].filter(Boolean).join(" ");
  const desc = String(c.description || "").replace(/<[^>]*>/g, "").slice(0, 260);
  return `<div class="wrap"><section class="hero" aria-label="Editor's pick"><div class="hcard" ${bg ? `style="background-image:url('${esc(bg)}')"` : ""}>
    <div class="copy">
      <div class="badges"><span class="tag">Editor's Pick</span></div>
      <h1 class="serif">${esc(c.name)}</h1>
      <p class="meta">${esc(meta)}</p>
      ${desc ? `<p class="syn">${esc(desc)}</p>` : ""}
      <div class="cta"><a class="btn p" href="${ANIME_PAGE}?id=${encodeURIComponent(c.animeId)}">▶ Watch now</a></div>
      ${picks.length > 1 ? `<div class="dots" role="tablist" aria-label="Editor's picks">${picks.map((x, i) => `<button role="tab" aria-selected="${i === heroIdx % picks.length}" aria-label="Show ${esc(x.name)}" data-i="${i}"><span></span></button>`).join("")}</div>` : ""}
    </div></div></section></div>`;
}

function render() {
  const q = query.trim().toLowerCase();
  const tabs = [["home", "Home"], ["TV", "TV"], ["MOVIE", "Movies"], ["OVA", "OVA"], ["ONA", "ONA"], ["SPECIAL", "Special"]];
  const btns = tabs.map(([k, l]) => `<button data-tab="${k}" ${tab === k ? 'aria-current="true"' : ""}>${l}</button>`).join("");
  $("nav").innerHTML = btns; $("mnav").innerHTML = btns;

  if (all.length === 0) {
    $("hero").innerHTML = "";
    $("content").innerHTML = `<div class="empty"><p class="eyebrow">Library</p><h2 class="serif">Nothing here yet.</h2><p>Add anime from the Admin panel.</p></div>`;
    return;
  }

  let list = all;
  if (tab !== "home") list = list.filter((c) => String(c.type || "").toUpperCase() === tab);
  if (letter !== "*") list = list.filter((c) => letterOf(c) === letter);
  if (q) list = list.filter((c) => `${c.name || ""} ${c.jname || ""}`.toLowerCase().includes(q));

  $("hero").innerHTML = tab === "home" && !q && letter === "*" ? hero() : "";

  const letters = ["0-9", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const az = `<div class="az" role="group" aria-label="Filter by letter"><button data-l="*" aria-pressed="${letter === "*"}">All</button>${letters.map((l) => `<button data-l="${l}" aria-pressed="${letter === l}">${l}</button>`).join("")}</div>`;
  const title = q ? `Results for “${esc(query.trim())}”` : tab === "home" ? "All anime" : (tabs.find((t) => t[0] === tab) || [, ""])[1];

  if (!list.length) {
    $("content").innerHTML = `<section class="rail"><div class="rh"><h2 class="serif">${title}</h2></div>${az}<div class="empty"><h2 class="serif">No results.</h2><p>Try another search, letter or category.</p></div></section>`;
    return;
  }
  const page = list.slice(0, shown);
  $("content").innerHTML = `<section class="rail"><div class="rh"><h2 class="serif">${title}</h2><span>${list.length} title${list.length === 1 ? "" : "s"}</span></div>${az}
    <div class="grid-all">${page.map(card).join("")}</div>
    ${list.length > shown ? `<button class="more" id="more">Load more</button>` : ""}</section>`;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-tab]");
  if (t) { tab = t.dataset.tab; query = ""; letter = "*"; shown = PAGE; $("q").value = ""; render(); return; }
  const l = e.target.closest("[data-l]");
  if (l) { letter = l.dataset.l; shown = PAGE; render(); return; }
  const d = e.target.closest("[data-i]");
  if (d) { heroIdx = Number(d.dataset.i); render(); return; }
  if (e.target.closest("#more")) { shown += PAGE; render(); return; }
  if (e.target.closest("#avatar")) { const o = $("pop").classList.toggle("open"); $("avatar").setAttribute("aria-expanded", String(o)); return; }
  if (!e.target.closest("#pop")) { $("pop").classList.remove("open"); $("avatar").setAttribute("aria-expanded", "false"); }
});
document.addEventListener("keydown", (e) => e.key === "Escape" && $("pop").classList.remove("open"));
let timer; $("q").addEventListener("input", (ev) => { clearTimeout(timer); timer = setTimeout(() => { query = ev.target.value; shown = PAGE; render(); }, 200); });
$("q").value = query;
$("signout").addEventListener("click", async () => { try { await A.signOut(auth); } finally { location.replace(LOGIN_PAGE); } });

boot();
