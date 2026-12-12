// Shared helpers + Firebase boot + auth/invite gate used by every signed-in page.
import { firebaseConfig } from "./config.js";
import { renderLayout, setIndex } from "./layout.js";

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const safeUrl = (u) => (typeof u === "string" && /^https:\/\//i.test(u) ? u : "");
export const isAdult = (c) => c.isAdult === true || String(c.isAdult).toUpperCase() === "TRUE";
export const genresOf = (c) => { if (Array.isArray(c.genres)) return c.genres; try { const g = JSON.parse(c.genres); return Array.isArray(g) ? g : []; } catch { return []; } };
export const typeKey = (c) => String(c.type || "").toLowerCase();
export const letterOf = (c) => { const ch = String(c.name || "?").trim().charAt(0).toUpperCase(); return /[0-9]/.test(ch) ? "0-9" : /[A-Z]/.test(ch) ? ch : "#"; };
export const plain = (s) => String(s ?? "").replace(/<[^>]*>/g, "");
export const slugOk = (s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (d) => (d && d.year ? [d.month ? MONTHS[d.month - 1] : "", d.day || "", d.year].filter(Boolean).join(" ").replace(/(\w{3}) (\d+) (\d+)/, "$1 $2, $3") : "?");

/* ---------- watch list (stored in this browser) ---------- */
const WL_KEY = "AniPulseWatchList";
export const getWL = () => { try { const a = JSON.parse(localStorage.getItem(WL_KEY)); return Array.isArray(a) ? a : []; } catch { return []; } };
export const setWL = (a) => { try { localStorage.setItem(WL_KEY, JSON.stringify(a)); } catch {} };

/* ---------- card + list items ---------- */
export function waShare(text, url) {
  return "https://api.whatsapp.com/send?text=" + encodeURIComponent(text + "\n\n" + (url || location.href));
}
export function badges(c) {
  const b = [];
  if (c.sub) b.push(`<span class="sub"><i class="icon-captions" aria-hidden="true"></i> ${esc(c.sub)}</span>`);
  if (c.dub) b.push(`<span class="dub"><i class="icon-mic" aria-hidden="true"></i> ${esc(c.dub)}</span>`);
  if (c.hindi) b.push(`<span class="hindi"><i class="icon-languages" aria-hidden="true"></i> ${esc(c.hindi)}</span>`);
  if (c.totalEpisodes) b.push(`<span class="ep">${esc(c.totalEpisodes)}</span>`);
  return b.join("");
}
export function card(c) {
  const img = safeUrl(c.imgUrl), dur = c.duration ? String(c.duration).replace(/m$/i, "") + "m" : "";
  return `<a class="card" href="anime?id=${encodeURIComponent(c.animeId)}" title="${esc(c.name)}">
    <div class="poster">${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${isAdult(c) ? '<span class="adult">18+</span>' : ""}
      <button type="button" class="wlb${getWL().includes(c.animeId) ? " on" : ""}" data-wlc="${esc(c.animeId)}" title="Add to watchlist" aria-label="Add to watchlist"><i class="${getWL().includes(c.animeId) ? "icon-bookmark-check" : "icon-bookmark-plus"}" aria-hidden="true"></i></button><span class="cplay" aria-hidden="true"><i class="icon-play"></i></span><div class="stat">${badges(c)}</div></div>
    <h3>${esc(c.name)}</h3>
    <div class="info"><span class="type ${esc(typeKey(c))}">${esc(c.type || "")}</span>${dur ? `<span class="dot">•</span><span class="dur">${esc(dur)}</span>` : ""}</div></a>`;
}
/* compact row: poster + name + meta (used by sidebar / top lists). rank=true adds the big number */
export function row(c, rank) {
  const img = safeUrl(c.imgUrl);
  return `<a class="item" href="anime?id=${encodeURIComponent(c.animeId)}" title="${esc(c.name)}"><div class="inner">
    ${rank ? '<div class="rank"></div>' : ""}
    <div class="poster"><span>${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</span></div>
    <div class="info"><span class="name">${esc(c.name)}</span><div class="meta"><span class="ep-status stat">${badges(c) || `<span class="ep">${esc(c.type || "")}</span>`}</span>${c.score ? `<span class="score"><i class="icon-star" aria-hidden="true"></i> ${esc(c.score)}</span>` : ""}</div></div>
  </div></a>`;
}

/* ---------- Firebase boot + gate ---------- */
const V = "13.4.0";
/* keep the address bar clean: /anime.html?id=1 -> /anime?id=1 (GitHub Pages serves both) */
(function cleanUrl() {
  try {
    const p = location.pathname;
    if (/\.html$/.test(p)) history.replaceState(null, "", p.replace(/\/index\.html$/, "/").replace(/\.html$/, "") + location.search + location.hash);
  } catch {}
})();

export function init() {
  return new Promise(async (resolve) => {
    let app, A, F;
    try {
      [app, A, F] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
      ]);
    } catch {
      document.body.classList.remove("gated");
      document.body.innerHTML = '<div class="container"><p class="err" role="alert">Couldn\'t load. Check your connection and refresh.</p></div>';
      return;
    }
    const fb = app.initializeApp(firebaseConfig);
    const auth = A.getAuth(fb), db = F.getFirestore(fb);
    let done = false;
    A.onAuthStateChanged(auth, async (user) => {
      if (!user) return location.replace("./");
      if (done) return; done = true;
      let isAdmin = false;
      try { isAdmin = (await F.getDoc(F.doc(db, "admins", user.uid))).exists(); } catch {}
      const ctx = { A, F, auth, db, user, isAdmin };
      document.body.classList.remove("gated");
      renderLayout(ctx);
      if (!isAdmin) {
        try {
          const m = await F.getDoc(F.doc(db, "members", user.email.toLowerCase()));
          if (!m.exists() || m.data().active !== true) return blocked(`Ask the administrator to approve <b>${esc(user.email)}</b>.`, "Your account isn't approved yet.");
        } catch (e) { return blocked("Try again in a moment. (" + esc(e.code || "error") + ")", "Couldn't verify your access."); }
      }
      resolve(ctx);
    });
  });
}
function blocked(p, h) {
  const m = $("main");
  if (m) m.innerHTML = `<div class="container"><div class="empty"><p class="eyebrow">Private library</p><h2>${h}</h2><p>${p}</p></div></div>`;
}
export const fail = (where, e) => { console.error(`[${where}]`, e?.code, e?.message); };

/* ---------- library (slim copy cached for the browser session to save reads) ---------- */
const CK = "ap_lib_v3", TTL = 5 * 60 * 1000;
const SLIM = ["name", "jname", "type", "sub", "dub", "hindi", "totalEpisodes", "genres", "imgUrl", "cover", "isAdult", "status", "score", "releaseDate", "duration", "season", "editorPick", "hidden", "createdAt", "anilistId"];
export async function loadLibrary(ctx, force = false) {
  let list = null;
  try { const c = JSON.parse(sessionStorage.getItem(CK)); if (!force && c && Date.now() - c.t < TTL) list = c.d; } catch {}
  if (!list) {
    const snap = await ctx.F.getDocs(ctx.F.collection(ctx.db, "anime"));
    list = snap.docs.map((d) => {
      const x = d.data(), o = { animeId: d.id };
      for (const k of SLIM) if (x[k] !== undefined) o[k] = x[k];
      if (x.description) o.description = plain(x.description).slice(0, 320);
      return o;
    });
    try { sessionStorage.setItem(CK, JSON.stringify({ t: Date.now(), d: list })); } catch {}
  }
  const lib = list.filter((c) => c.name && (ctx.isAdmin || !c.hidden)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || String(a.name).localeCompare(String(b.name)));
  setIndex(lib);
  return lib;
}

/* view counter: +1 on every page load, returns the new number. Throws on Firestore errors. */
export async function bumpView(ctx, animeId) {
  const F = ctx.F, ref = F.doc(ctx.db, "views", animeId);
  const snap = await F.getDoc(ref);
  if (snap.exists()) { await F.updateDoc(ref, { count: F.increment(1) }); return (Number(snap.data().count) || 0) + 1; }
  await F.setDoc(ref, { count: 1 }); return 1;
}

/* one global handler for the add-to-watchlist button on cards */
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest(".wlb");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.wlc, on = getWL().includes(id);
  setWL(on ? getWL().filter((x) => x !== id) : [...getWL(), id]);
  b.classList.toggle("on", !on);
  b.title = on ? "Add to watchlist" : "In your watchlist";
  b.querySelector("i").className = on ? "icon-bookmark-plus" : "icon-bookmark-check";
}, true);
