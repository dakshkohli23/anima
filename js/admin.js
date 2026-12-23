import { firebaseConfig } from "./config.js";

const LOGIN_PAGE = "./";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const httpsOk = (u) => /^https:\/\/\S+$/i.test(u);
const toast = (m) => { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); };

/* ---- persistent progress panel (stays until finished; shows %, done/total, remaining, ETA) ---- */
const prog = (() => {
  let el, t0 = 0, hide = 0;
  const mk = () => { if (el) return el; el = document.createElement("div"); el.id = "prog"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
    el.innerHTML = '<div class="pg-h"><b class="pg-t"></b><span class="pg-p">0%</span><button type="button" class="pg-x" aria-label="Close">×</button></div><div class="pg-bar"><i></i></div><div class="pg-s"></div>';
    el.querySelector(".pg-x").onclick = () => el.classList.remove("show"); document.body.appendChild(el); return el; };
  const q = (c) => mk().querySelector(c);
  const fmt = (ms) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? s + "s" : Math.floor(s / 60) + "m " + (s % 60) + "s"; };
  return {
    start(title) { clearTimeout(hide); t0 = Date.now(); const e = mk(); e.classList.remove("done"); e.classList.add("show"); q(".pg-t").textContent = title; this.set(0, "Starting…"); },
    /* frac 0..1 overall, detail = text line (e.g. "Dub check · 12 of 40 · 28 remaining") */
    set(frac, detail, st) {
      const f = Math.max(0, Math.min(1, frac)); q(".pg-p").textContent = Math.round(f * 100) + "%"; q(".pg-bar i").style.width = (f * 100) + "%";
      const el2 = Date.now() - (st ? st.t : t0), g = st ? st.f : f, eta = g > 0 && g < 1 && (st || f > 0.04) ? " · about " + fmt(el2 / g * (1 - g)) + " left" : "";
      q(".pg-s").textContent = detail + eta;
    },
    end(msg, autoHide) { const e = mk(); e.classList.add("show", "done"); q(".pg-p").textContent = "100%"; q(".pg-bar i").style.width = "100%"; q(".pg-s").textContent = msg + " · took " + fmt(Date.now() - t0); clearTimeout(hide); if (autoHide) hide = setTimeout(() => e.classList.remove("show"), 5000); },
    fail(msg) { const e = mk(); e.classList.add("show", "done"); q(".pg-s").textContent = msg; }
  };
})();
const adultOf = (c) => c.isAdult === true || String(c.isAdult).toUpperCase() === "TRUE";
const genresOf = (c) => { if (Array.isArray(c.genres)) return c.genres; try { const g = JSON.parse(c.genres); return Array.isArray(g) ? g : []; } catch { return []; } };

let A, F, auth, db, fbApp, appMod;
let settings = {}, heroItems = [], heroExists = false, hq = "";
let view = "dash", q = "", srcFilter = "all", shown = 50;
let api = [], apiPicks = [], custom = new Map(), members = [], loadErr = "";

/* ---------------- boot ---------------- */
const V = "13.4.0";
(async function boot() {
  try {
    [appMod, A, F] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    ]);
    fbApp = appMod.initializeApp(firebaseConfig);
    auth = A.getAuth(fbApp); db = F.getFirestore(fbApp);
  } catch {
    document.body.classList.remove("gated");
    document.body.innerHTML = '<div class="center"><p class="banner">Couldn\'t load. Check your connection and refresh.</p></div>';
    return;
  }
  A.onAuthStateChanged(auth, async (user) => {
    if (!user) return location.replace(LOGIN_PAGE);
    document.body.classList.remove("gated");
    let ok = false;
    try { ok = (await F.getDoc(F.doc(db, "admins", user.uid))).exists(); } catch {}
    if (!ok) { $("app").style.display = "none"; $("denied").style.display = "grid"; return; }
    $("me").textContent = user.email;
    await loadAll();
    autoCounts();
  });
})();

const okJson = (r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };

async function loadAll() {
  $("main").innerHTML = '<div class="center" style="min-height:50vh"><div class="spin"></div></div>';
  loadErr = "";
  const [an, mm, st, hr] = await Promise.allSettled([F.getDocs(F.collection(db, "anime")), F.getDocs(F.collection(db, "members")), F.getDoc(F.doc(db, "config", "site")), F.getDoc(F.doc(db, "config", "hero"))]);
  heroExists = hr.status === "fulfilled" && hr.value.exists();
  heroItems = heroExists && Array.isArray(hr.value.data().items) ? hr.value.data().items.map((x) => ({ animeId: String(x.animeId || ""), label: String(x.label || ""), banner: String(x.banner || "") })) : [];
  settings = st.status === "fulfilled" && st.value.exists() ? st.value.data() : {};
  api = []; apiPicks = [];
  custom = new Map(); members = [];
  const errs = [];
  if (an.status === "fulfilled") an.value.docs.forEach((d) => custom.set(d.id, { animeId: d.id, ...d.data() })); else errs.push("Firestore 'anime': " + (an.reason.code || an.reason.message));
  if (mm.status === "fulfilled") members = mm.value.docs.map((d) => ({ id: d.id, ...d.data() })); else errs.push("Firestore 'members': " + (mm.reason.code || mm.reason.message));
  if (errs.length) loadErr = errs.join(" ") + " → Create the Firestore database and publish firestore.rules (see the guide).";
  render();
}

/* ---------------- requests ---------------- */
let reqRows = null, reqErr = "";
async function loadReqs() {
  reqRows = null; reqErr = "";
  try { const snap = await F.getDocs(F.collection(db, "requests")); reqRows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)); }
  catch (e) { reqErr = e.code || e.message; reqRows = []; }
  if (view === "requests") render();
}
function vRequests() {
  const open = (reqRows || []).filter((r) => r.status === "open").length;
  const body = reqRows === null ? '<tr><td colspan="5"><div class="spin" style="margin:18px auto"></div></td></tr>'
    : reqRows.length ? reqRows.map((r) => `<tr><td><b>${esc(r.name)}</b>${r.note ? `<br><small>${esc(r.note)}</small>` : ""}</td><td>${esc(r.email || "")}</td><td>${r.createdAt?.seconds ? new Date(r.createdAt.seconds * 1000).toLocaleDateString() : ""}</td><td><b>${esc(r.status)}</b></td><td style="white-space:nowrap"><button class="btn o" data-act="reqset" data-id="${esc(r.id)}" data-i="done">Added</button> <button class="btn o" data-act="reqset" data-id="${esc(r.id)}" data-i="rejected">Reject</button> <button class="btn o" data-act="reqdel" data-id="${esc(r.id)}">Delete</button></td></tr>`).join("")
    : '<tr><td colspan="5">No requests yet.</td></tr>';
  return `<div class="top"><div><h1>Requests</h1><p class="sub">Anime requested by members. ${reqRows ? open + " pending of " + reqRows.length + "." : ""}</p></div><button class="btn o" data-act="reqrefresh"><i class="icon-refresh-cw" aria-hidden="true"></i> Refresh</button></div>
    ${reqErr ? `<div class="banner" role="alert">Couldn't read requests: ${esc(reqErr)} (publish the latest firestore.rules)</div>` : ""}
    <div class="box"><div class="tablewrap"><table class="eptab"><thead><tr><th>Anime</th><th>Member</th><th style="width:110px">Date</th><th style="width:100px">Status</th><th style="width:260px">Action</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
}

/* ---------------- views database ---------------- */
let viewsRows = null, viewsErr = "", viewsSort = "views";
async function loadViews() {
  viewsRows = null; viewsErr = "";
  try { const snap = await F.getDocs(F.collection(db, "views")); viewsRows = snap.docs.map((d) => ({ id: d.id, count: Number(d.data().count) || 0 })); }
  catch (e) { viewsErr = e.code || e.message; viewsRows = []; }
  if (view === "views") render();
}
function vViews() {
  const names = new Map(rows().map((r) => [r.animeId, r.name]));
  const list = (viewsRows || []).map((r) => ({ ...r, name: names.get(r.id) || "" }));
  list.sort((a, b) => viewsSort === "name" ? String(a.name || a.id).localeCompare(String(b.name || b.id)) : b.count - a.count);
  const total = list.reduce((n, r) => n + r.count, 0);
  const body = viewsRows === null ? '<tr><td colspan="4"><div class="spin" style="margin:18px auto"></div></td></tr>'
    : list.length ? list.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.name || "(removed title)")}</b></td><td><code>${esc(r.id)}</code></td><td><b>${r.count.toLocaleString()}</b></td></tr>`).join("")
    : '<tr><td colspan="4">No views recorded yet.</td></tr>';
  return `<div class="top"><div><h1>Views</h1><p class="sub">Total views per title (anime page + watch page). ${viewsRows ? list.length + " titles, " + total.toLocaleString() + " views in total." : ""}</p></div>
    <div style="display:flex;gap:8px"><button class="btn o" data-act="viewsort">Sort: ${viewsSort === "views" ? "Most viewed" : "A-Z"}</button><button class="btn o" data-act="viewsrefresh"><i class="icon-refresh-cw" aria-hidden="true"></i> Refresh</button></div></div>
    ${viewsErr ? `<div class="banner" role="alert">Couldn't read views: ${esc(viewsErr)}</div>` : ""}
    <div class="box"><div class="tablewrap"><table class="eptab"><thead><tr><th style="width:60px">#</th><th>Title</th><th>Anime ID</th><th style="width:120px"><i class="icon-eye" aria-hidden="true"></i> Views</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
}

/* ---------------- views ---------------- */
function render() {
  try { sessionStorage.removeItem("ap_lib_v3"); } catch {}   // members' cached library refreshes after admin changes
  document.querySelectorAll("aside .nav[data-view]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.view === view)));
  const banner = loadErr ? `<div class="banner" role="alert">${esc(loadErr)}</div>` : "";
  $("main").innerHTML = banner + (({ dash: vDash, add: vAdd, anime: vAnime, eps: vEps, picks: vPicks, members: vMembers, settings: vSettings, hero: vHero, views: vViews, requests: vRequests }[view] || vDash)());
}

function rows() {
  const apiMap = new Map(api.map((c) => [c.animeId, c]));
  const ids = new Set([...apiMap.keys(), ...custom.keys()]);
  const out = [];
  ids.forEach((id) => {
    const a = apiMap.get(id), c = custom.get(id);
    const m = { ...(a || {}), ...(c || {}), animeId: id };
    m.source = c && a ? (c.stub ? "api" : "override") : c ? "custom" : "api";
    m.isHidden = !!(c && c.hidden);
    out.push(m);
  });
  return out.sort((x, y) => (y.source === "custom") - (x.source === "custom") || (y.createdAt || 0) - (x.createdAt || 0) || String(x.name).localeCompare(String(y.name)));
}

function vDash() {
  const r = rows();
  const active = members.filter((m) => m.active).length;
  return `<div class="top"><div><h1>Dashboard</h1><p class="sub">Manage the whole AniPulse library from here.</p></div>
    <div style="display:flex;gap:8px"><button class="btn" data-act="add">+ Add anime</button><button class="btn o" data-act="import"><i class="icon-download" aria-hidden="true"></i> Import from API</button><button class="btn o" data-act="reload"><i class="icon-refresh-cw" aria-hidden="true"></i> Refresh</button></div></div>
    <div class="stats">
      <div class="stat"><b>${r.length}</b><span>Titles in library</span></div>
      <div class="stat"><b>${r.filter((x) => x.source === "custom").length}</b><span>Live on the site</span></div>
      <div class="stat"><b>${r.filter((x) => x.isHidden).length}</b><span>Hidden</span></div>
      <div class="stat"><b>${apiPicks.length + [...custom.values()].filter((c) => c.editorPick && !c.hidden).length}</b><span>Editor's picks</span></div>
      <div class="stat"><b>${active}<small style="font-size:16px;color:var(--mute)"> / ${members.length}</small></b><span>Active members</span></div>
    </div>
    <div class="box"><h2>How it works</h2><ul>
      <li><b>Everything lives in your private Firestore</b> — titles, episodes, editor's picks and members. Nothing is stored in the website's code.</li>
      <li><b>Import from API</b> copies your old API's titles into Firestore once. After that you can make the API repo private.</li>
      <li><b>Members</b> must be approved here before they can see anything — even if their login exists.</li></ul></div>`;
}

function srcChip(m) {
  return m.isHidden ? '<span class="chip r">Hidden</span>' : m.source === "custom" ? '<span class="chip g">Live</span>' : m.source === "override" ? '<span class="chip y">Edited</span>' : '<span class="chip">API</span>';
}

function vAnime() {
  const ql = q.trim().toLowerCase();
  let r = rows();
  if (srcFilter !== "all") r = r.filter((x) => srcFilter === "hidden" ? x.isHidden : !!x.editorPick);
  if (ql) r = r.filter((x) => `${x.name || ""} ${x.jname || ""} ${x.animeId}`.toLowerCase().includes(ql));
  const page = r.slice(0, shown);
  return `<div class="top"><div><h1>Anime</h1><p class="sub">${r.length} title${r.length === 1 ? "" : "s"}</p></div><div style="display:flex;gap:8px"><button class="btn o" data-act="counts" title="Refresh Sub and Dub episode numbers shown on cards"><i class="icon-refresh-cw" aria-hidden="true"></i> Update counts</button><button class="btn o" data-act="import"><i class="icon-download" aria-hidden="true"></i> Import from API</button><button class="btn" data-act="add">+ Add anime</button></div></div>
    <div class="tools"><input type="search" id="q" placeholder="Search title or ID…" value="${esc(q)}" aria-label="Search">
      <select id="srcf" aria-label="Filter"><option value="all">All</option><option value="hidden">Hidden</option><option value="pick">Editor's picks</option></select></div>
    <div class="tablewrap"><table><thead><tr><th></th><th>Title</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>
    ${page.map((m) => `<tr>
      <td style="width:50px">${httpsOk(m.imgUrl || "") ? `<img class="thumb" src="${esc(m.imgUrl)}" alt="" loading="lazy">` : '<span class="thumb"></span>'}</td>
      <td><div class="nm" title="${esc(m.name)}">${esc(m.name)}</div><div class="idl">${esc(m.animeId)}</div></td>
      <td>${esc(String(m.type || "").toUpperCase())}</td>
      <td>${srcChip(m)}${m.editorPick ? '<span class="chip"><i class="icon-star"></i> Pick</span>' : ""}${adultOf(m) ? '<span class="chip r">18+</span>' : ""}</td>
      <td class="act">
        <button class="btn o sm" data-act="edit" data-id="${esc(m.animeId)}">Edit</button>
        ${m.anilistId ? `<button class="btn o sm" data-act="sync" data-id="${esc(m.animeId)}" title="Refresh info from AniList"><i class="icon-refresh-cw" aria-hidden="true"></i> Sync</button>` : ""}
        ${m.isHidden ? `<button class="btn o sm" data-act="unhide" data-id="${esc(m.animeId)}">Unhide</button>` : `<button class="btn o sm" data-act="hide" data-id="${esc(m.animeId)}">Hide</button>`}
        ${m.source === "custom" ? `<button class="btn d sm" data-act="del" data-id="${esc(m.animeId)}">Delete</button>` : m.source === "override" ? `<button class="btn d sm" data-act="del" data-id="${esc(m.animeId)}">Reset</button>` : ""}
      </td></tr>`).join("") || '<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--mute)">Nothing found.</td></tr>'}
    </tbody></table></div>
    ${r.length > shown ? '<button class="btn o more" data-act="more">Show more</button>' : ""}`;
}

function vSettings() {
  return `<div class="top"><div><h1>Settings</h1><p class="sub">Private site settings, stored in Firestore (config/site) — never in the website's code.</p></div></div>
    <div class="box"><h2>Player servers</h2>
      <p class="sub" style="margin-bottom:12px">Base URL of each video host (https, ending with <code>/</code>). The watch page opens <code>&lt;base&gt;e/&lt;episode id&gt;.html</code>, using the Server 1 / Server 2 IDs from the Episodes tab.</p>
      <form id="sform" class="inline" novalidate>
        <div><label for="s-1">Server 1 base URL</label><input id="s-1" value="${esc(settings.server1Api || "")}" placeholder="https://example.com/" maxlength="200" autocomplete="off"></div>
        <div><label for="s-t">Telegram / Report link (optional)</label><input id="s-t" value="${esc(settings.telegramUrl || "")}" placeholder="https://t.me/yourchannel" maxlength="200" autocomplete="off"></div>
        <div><label for="s-2">Server 2 base URL</label><input id="s-2" value="${esc(settings.server2Api || "")}" placeholder="https://example.org/" maxlength="200" autocomplete="off"></div>
        <div><label for="s-z">ZokoAnime base URL (optional)</label><input id="s-z" value="${esc(settings.zokoBase || "")}" placeholder="https://..." maxlength="200" autocomplete="off"></div>
        <button class="btn" id="s-save" type="submit">Save</button>
      </form><p class="err" id="s-err" hidden></p></div>`;
}

function vMembers() {
  const list = [...members].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return `<div class="top"><div><h1>Members</h1><p class="sub">Only approved emails can open the library.</p></div></div>
    <div class="box"><h2>Approve a member</h2>
      <form id="mform" class="inline" novalidate>
        <div><label for="m-email">Email</label><input id="m-email" type="email" autocomplete="off" placeholder="friend@example.com"></div>
        <div><label for="m-pw">Password <span class="idl">(optional — creates the login)</span></label><input id="m-pw" type="text" autocomplete="off" placeholder="min 8 characters"></div>
        <button class="btn" type="submit" id="m-save">Approve</button>
      </form>
      <p class="hint">Leave the password empty if you already created the user in Firebase → Authentication. To create the login from here, “Enable create (sign-up)” must be ON in Firebase → Authentication → Settings → User actions — the library stays private anyway because unapproved emails can't read anything.</p>
      <p class="ferr" id="m-err" role="alert" hidden></p></div>
    <div class="tablewrap"><table><thead><tr><th>Email</th><th>Status</th><th>Added</th><th></th></tr></thead><tbody>
    ${list.map((m) => `<tr><td><b>${esc(m.email || m.id)}</b></td>
      <td>${m.active ? '<span class="chip g">Active</span>' : '<span class="chip r">Disabled</span>'}</td>
      <td class="idl">${m.createdAt ? new Date(m.createdAt).toLocaleDateString() : "—"}</td>
      <td class="act">
        <button class="btn o sm" data-act="toggle" data-id="${esc(m.id)}">${m.active ? "Disable" : "Enable"}</button>
        <button class="btn o sm" data-act="reset" data-id="${esc(m.id)}">Reset password</button>
        <button class="btn d sm" data-act="rmmem" data-id="${esc(m.id)}">Remove</button></td></tr>`).join("") || '<tr><td colspan="4" style="text-align:center;padding:30px;color:var(--mute)">No members yet. Approve someone above.</td></tr>'}
    </tbody></table></div>
    <p class="hint" style="margin-top:10px">Removing a member revokes access to the library. To also delete their login, remove the user in Firebase → Authentication.</p>`;
}

/* ---------------- anime form ---------------- */
const dlg = $("dlg"); let editingId = null;
const fld = (id) => $("f-" + id);
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);

function openForm(id) {
  editingId = id || null;
  const m = id ? rows().find((x) => x.animeId === id) : null;
  $("dlg-title").textContent = id ? "Edit anime" : "Add anime";
  $("f-err").hidden = true;
  $("form").reset();
  fld("id").disabled = !!id;
  if (m) {
    fld("name").value = m.name || ""; fld("jname").value = m.jname || ""; fld("id").value = m.animeId;
    fld("type").value = String(m.type || "tv").toLowerCase();
    fld("sub").value = m.sub || ""; fld("dub").value = m.dub || ""; fld("hindi").value = m.hindi || ""; fld("total").value = m.totalEpisodes || "";
    fld("year").value = m.releaseDate || ""; fld("genres").value = genresOf(m).join(", ");
    fld("img").value = m.imgUrl || ""; fld("cover").value = m.cover || ""; fld("desc").value = m.description || "";
    fld("eps").value = (Array.isArray(m.episodes) ? m.episodes : []).map((e) => [e.number, e.title, e.server1, e.server2, e.image, e.video].map((x) => x ?? "").join(" | ").replace(/( \| )+$/, "")).join("\n");
    fld("alid").value = m.anilistId || ""; fld("pick").checked = !!m.editorPick; fld("adult").checked = adultOf(m); fld("hidden").checked = !!m.isHidden;
  }
  dlg.showModal();
  fld("name").focus();
}

fld("name").addEventListener("input", () => { if (!editingId && !fld("id").dataset.touched) fld("id").value = slugify(fld("name").value); });
fld("id").addEventListener("input", () => { fld("id").dataset.touched = "1"; });

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = (m) => { $("f-err").textContent = m; $("f-err").hidden = false; };
  const id = editingId || fld("id").value.trim();
  const name = fld("name").value.trim();
  if (!name) return err("Title is required.");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) return err("Anime ID: small letters, numbers and single dashes only.");
  if (!editingId && rows().some((x) => x.animeId === id)) return err("This Anime ID already exists. Edit it instead, or pick another ID.");
  const img = fld("img").value.trim(), cover = fld("cover").value.trim();
  if (!httpsOk(img)) return err("Poster image must be a full https:// link.");
  if (cover && !httpsOk(cover)) return err("Cover must be a full https:// link (or leave empty).");
  const nums = ["sub", "dub", "hindi", "total", "year"].map((k) => fld(k).value.trim());
  if (nums.some((n) => n && !/^\d{1,6}$/.test(n))) return err("Episode counts and year must be numbers.");
  const episodes = [];
  for (const line of fld("eps").value.split("\n")) {
    if (!line.trim()) continue;
    const p = line.split("|").map((x) => x.trim());
    const n = parseInt(p[0], 10);
    if (!(n > 0)) return err(`Episode line not understood: “${line.slice(0, 40)}”. Start each line with the episode number.`);
    if (p[4] && !/^https:\/\/\S+$/i.test(p[4])) return err(`Episode ${n}: the image link must start with https://`);
    if (p[5] && !/^https:\/\/\S+$/i.test(p[5])) return err(`Episode ${n}: the video link must start with https://`);
    episodes.push({ number: n, title: p[1] || "", server1: p[2] || "", server2: p[3] || "", ...(p[4] ? { image: p[4] } : {}), ...(p[5] ? { video: p[5] } : {}) });
  }
  const prev = custom.get(id);
  const alid = fld("alid").value.trim();
  if (alid && !/^\d{1,9}$/.test(alid)) return err("AniList ID must be a number.");
  const data = {
    animeId: id, name, jname: fld("jname").value.trim(), type: fld("type").value,
    sub: nums[0], dub: nums[1], hindi: nums[2], totalEpisodes: nums[3], releaseDate: nums[4],
    genres: fld("genres").value.split(",").map((g) => g.trim()).filter(Boolean),
    imgUrl: img, cover, description: fld("desc").value.trim(), episodes,
    isAdult: fld("adult").checked, editorPick: fld("pick").checked, hidden: fld("hidden").checked,
    anilistId: alid ? Number(alid) : null,
    createdAt: prev?.createdAt || Date.now(), updatedAt: Date.now(),
  };
  $("f-save").disabled = true;
  try {
    const full = { ...(prev || {}), ...data };
    await F.setDoc(F.doc(db, "anime", id), full);
    custom.set(id, full); dlg.close(); toast("Saved"); render();
  } catch (ex) { err("Couldn't save: " + (ex.code || ex.message)); }
  finally { $("f-save").disabled = false; }
});
$("dlg-x").onclick = $("f-cancel").onclick = () => dlg.close();

/* ---------------- one-time import from your old API ---------------- */
async function importApi() {
  const base = (prompt("Paste your API base URL — the folder that contains getAllAnime/az-list and editor-pick.\n(It is used once and is NOT saved anywhere.)") || "").trim().replace(/\/+$/, "");
  if (!base) return;
  if (!/^https:\/\//i.test(base)) return toast("The URL must start with https://");
  toast("Reading API…");
  let list, picks;
  try { [list, picks] = await Promise.all([fetch(base + "/getAllAnime/az-list").then(okJson), fetch(base + "/editor-pick").then(okJson).catch(() => [])]); }
  catch (ex) { return toast("Couldn't read the API: " + ex.message); }
  if (!Array.isArray(list)) return toast("That doesn't look like your az-list.");
  const str = (v) => (v == null ? "" : String(v));
  const docs = new Map();
  for (const c of list) {
    if (!c || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(str(c.animeId)) || custom.has(c.animeId)) continue;
    docs.set(c.animeId, { animeId: c.animeId, name: str(c.name), jname: str(c.jname), type: str(c.type).toLowerCase() || "tv", sub: str(c.sub), dub: str(c.dub), hindi: str(c.hindi), totalEpisodes: str(c.totalEpisodes),
      releaseDate: "", genres: genresOf(c), imgUrl: httpsOk(str(c.imgUrl)) ? c.imgUrl : "", cover: "", description: "", episodes: [], isAdult: adultOf(c), editorPick: false, hidden: false, createdAt: 1, updatedAt: Date.now() });
  }
  for (const p of Array.isArray(picks) ? picks : []) {
    const d = docs.get(p.animeId);
    if (!d) continue;
    d.editorPick = true; d.cover = httpsOk(str(p.cover)) ? p.cover : ""; d.description = str(p.description).replace(/<[^>]*>/g, ""); d.releaseDate = str(p.releaseDate);
    if (genresOf(p).length) d.genres = genresOf(p);
  }
  if (!docs.size) return toast("Nothing new to import.");
  if (!confirm("Import " + docs.size + " titles into your private library? Titles you already have are skipped.")) return;
  try {
    const arr = [...docs.values()];
    for (let i = 0; i < arr.length; i += 400) {
      const b = F.writeBatch(db);
      arr.slice(i, i + 400).forEach((d) => b.set(F.doc(db, "anime", d.animeId), d));
      await b.commit();
    }
    toast("Imported " + docs.size + " titles"); await loadAll();
  } catch (ex) { toast("Import failed: " + (ex.code || ex.message)); }
}

const FORMAT = { TV: "tv", TV_SHORT: "tv", MOVIE: "movie", OVA: "ova", ONA: "ona", SPECIAL: "special", MUSIC: "special" };
const trailerUrl = (t) => t && /^[\w-]{3,40}$/.test(t.id || "") ? (t.site === "youtube" ? "https://www.youtube.com/watch?v=" + t.id : t.site === "dailymotion" ? "https://www.dailymotion.com/video/" + t.id : "") : "";
const MEDIA_Q = `query($id:Int){Media(id:$id,type:ANIME){id title{romaji english native} synonyms format status description(asHtml:false) duration episodes season seasonYear
  startDate{year month day} endDate{year month day} averageScore genres isAdult countryOfOrigin coverImage{extraLarge large} bannerImage studios(isMain:true){nodes{name}}
  nextAiringEpisode{episode} characters(perPage:12,sort:ROLE){edges{role node{name{full} image{large}}}} streamingEpisodes{title thumbnail} trailer{id site}}}`;
const SEARCH_Q = `query($s:String){Page(perPage:12){media(search:$s,type:ANIME,sort:SEARCH_MATCH){id title{romaji english} format status seasonYear episodes coverImage{medium} isAdult}}}`;

async function anilist(query, variables) {
  const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new Error("AniList rate limit — wait a minute and try again.");
  if (!r.ok || j.errors) throw new Error(j.errors?.[0]?.message || "AniList error (HTTP " + r.status + ")");
  return j.data;
}

function mapMedia(m) {
  const clean = (t) => String(t || "").replace(/<br\s*\/?>/gi, "\n").replace(/~!.*?!~/gs, "").replace(/<[^>]*>/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const released = m.status === "FINISHED" ? (m.episodes || 0) : m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : (m.episodes || 0);
  const date = (d) => (d && d.year ? { year: d.year, month: d.month || null, day: d.day || null } : null);
  const https = (u) => (httpsOk(u || "") ? u : "");
  return {
    anilistId: m.id,
    name: m.title.english || m.title.romaji || m.title.native || "Untitled", jname: m.title.romaji || "",
    type: FORMAT[m.format] || "tv",
    totalEpisodes: m.episodes ? String(m.episodes) : "", sub: released > 0 ? String(released) : "",
    releaseDate: m.seasonYear ? String(m.seasonYear) : m.startDate?.year ? String(m.startDate.year) : "",
    genres: m.genres || [], description: clean(m.description),
    imgUrl: https(m.coverImage?.extraLarge || m.coverImage?.large), cover: https(m.bannerImage || m.coverImage?.extraLarge),
    isAdult: !!m.isAdult, status: m.status || "", score: m.averageScore ?? null, duration: m.duration ?? null,
    trailer: trailerUrl(m.trailer), season: m.season || "", country: m.countryOfOrigin || "", synonyms: (m.synonyms || []).slice(0, 8),
    studios: (m.studios?.nodes || []).map((n) => n.name), startDate: date(m.startDate), endDate: date(m.endDate),
    characters: (m.characters?.edges || []).filter((e) => e.node?.image?.large).slice(0, 12).map((e) => ({ name: e.node.name.full, role: e.role || "", image: e.node.image.large })),
  };
}
function epsFrom(m, existing = []) {
  const count = Math.min(m.episodes || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0) || 0, 2000);
  const titles = new Map();
  (m.streamingEpisodes || []).forEach((s) => { const x = /Episode\s+(\d+)\s*[-–:]?\s*(.*)/i.exec(s.title || ""); if (x && x[2]) titles.set(Number(x[1]), x[2].trim()); });
  const thumbs = new Map();
  (m.streamingEpisodes || []).forEach((s) => { const x = /Episode\s+(\d+)/i.exec(s.title || ""); if (x && s.thumbnail && /^https:\/\//i.test(s.thumbnail)) thumbs.set(Number(x[1]), s.thumbnail); });
  const have = new Set(existing.map((e) => Number(e.number)));
  const out = existing.map((e) => (e.image || !thumbs.has(Number(e.number)) ? e : { ...e, image: thumbs.get(Number(e.number)) }));
  for (let n = 1; n <= count; n++) if (!have.has(n)) out.push({ number: n, title: titles.get(n) || "Episode " + n, server1: "", server2: "", ...(thumbs.has(n) ? { image: thumbs.get(n) } : {}) });
  return out.sort((a, b) => a.number - b.number);
}

let alQ = "", alRes = [], alMsg = "", alBusy = false;
const alMeta = (m) => [String(m.format || "").replace("_", " "), m.seasonYear, m.episodes ? m.episodes + " eps" : "", m.status ? m.status.toLowerCase().replace("_", " ") : ""].filter(Boolean).join(" · ");

function vAdd() {
  const added = new Set([...custom.values()].map((c) => c.anilistId).filter(Boolean));
  return `<div class="top"><div><h1>Add from AniList</h1><p class="sub">Type a name, an AniList ID, or paste an anilist.co link — all the info is filled in automatically.</p></div></div>
    <div class="box"><form id="alform" class="tools" style="margin:0" novalidate>
      <input id="al-q" type="search" placeholder="e.g. Solo Leveling  ·  151807  ·  https://anilist.co/anime/151807" value="${esc(alQ)}" style="max-width:none;flex:1" aria-label="AniList search">
      <button class="btn" type="submit" ${alBusy ? "disabled" : ""}>${alBusy ? "Searching…" : "Search"}</button></form>
      <div class="aopt"><label><input type="checkbox" id="al-pick"> Add as Editor's Pick</label><label><input type="checkbox" id="al-draft"> Add as hidden draft</label></div>
      ${alMsg ? `<p class="hint" style="margin-top:10px" role="status">${esc(alMsg)}</p>` : ""}</div>
    <div class="res">${alRes.map((m) => `<div class="rc">${httpsOk(m.coverImage?.medium || "") ? `<img src="${esc(m.coverImage.medium)}" alt="" loading="lazy">` : "<img alt=''>"}
      <div class="grow"><div class="t">${esc(m.title.english || m.title.romaji)}</div><div class="m">${esc(m.title.romaji !== (m.title.english || m.title.romaji) ? m.title.romaji + " · " : "")}${esc(alMeta(m))}${m.isAdult ? " · 18+" : ""} · #${m.id}</div>
      ${added.has(m.id) ? '<span class="chip g">Added <i class="icon-check" aria-hidden="true"></i></span>' : `<button class="btn sm" data-act="aladd" data-id="${m.id}">+ Add to library</button>`}</div></div>`).join("")}</div>`;
}

async function alSearch(text) {
  alQ = text.trim(); alRes = []; alMsg = "";
  if (!alQ) return render();
  alBusy = true; render();
  try {
    const link = /anilist\.co\/anime\/(\d+)/i.exec(alQ);
    const id = link ? Number(link[1]) : /^\d+$/.test(alQ) ? Number(alQ) : 0;
    if (id) { const d = await anilist(MEDIA_Q, { id }); alRes = d.Media ? [d.Media] : []; }
    else { const d = await anilist(SEARCH_Q, { s: alQ }); alRes = d.Page.media || []; }
    if (!alRes.length) alMsg = "Nothing found on AniList for that.";
  } catch (ex) { alMsg = ex.message.includes("Not Found") ? "No anime with that ID on AniList." : ex.message; }
  alBusy = false; render();
}

const slugify2 = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
async function alAdd(id) {
  const pick = $("al-pick")?.checked, draft = $("al-draft")?.checked;
  if ([...custom.values()].some((c) => c.anilistId === id)) return toast("Already in your library");
  toast("Fetching full details…");
  const m = (await anilist(MEDIA_Q, { id })).Media;
  const d = mapMedia(m);
  let slug = slugify2(m.title.english || m.title.romaji) || "anime-" + id;
  if (custom.has(slug)) slug = (slug + "-" + (m.seasonYear || id)).slice(0, 120);
  if (custom.has(slug)) slug = slug + "-" + id;
  const doc = { ...d, animeId: slug, dub: "", hindi: "", episodes: epsFrom(m), editorPick: !!pick, hidden: !!draft, createdAt: Date.now(), updatedAt: Date.now() };
  await F.setDoc(F.doc(db, "anime", slug), doc);
  custom.set(slug, doc);
  toast(`Added “${doc.name}”` + (draft ? " (hidden)" : "")); render();
}


/* ---------------- episode counts (cards) ---------------- */
/* Sub = episodes released on AniList. Dub = highest episode with a working dub on ZokoAnime (found by hidden player checks). */
async function updateCounts(withDub, quiet, onlyEmptyDub, force) {
  /* Titles marked "done" (AniList FINISHED + every episode dubbed) never change again, so they are skipped completely. Shift-click "Update counts" to force a full re-check. */
  const all = [...custom.values()].filter((m) => m.anilistId);
  const list = force ? all : all.filter((m) => !m.done);
  const skipped = all.length - list.length;
  if (!list.length) { prog.start("Episode counts"); prog.end(`Nothing to check · ${skipped} finished titles are fully dubbed`, quiet); return { changed: 0, dubbed: 0, total: 0 }; }
  prog.start(quiet ? "Auto-updating episode counts" : "Updating episode counts");
  const W1 = withDub ? 0.3 : 1; /* share of the bar used by the AniList stage */
  const info = new Map();
  for (let i = 0; i < list.length; i += 50) {
    prog.set(W1 * 0.5 * (i / list.length), `Step 1 · Reading AniList · ${Math.min(i + 50, list.length)} of ${list.length} titles`);
    const ids = list.slice(i, i + 50).map((m) => Number(m.anilistId));
    const d = await anilist("query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id idMal status episodes nextAiringEpisode{episode}}}}", { ids });
    for (const x of d.Page.media) info.set(x.id, x);
  }
  let changed = 0, wi = 0;
  for (const m of list) {
    prog.set(W1 * (0.5 + 0.5 * (wi++ / list.length)), `Step 1 · Saving sub counts · ${wi} of ${list.length} titles · ${list.length - wi} remaining`);
    const x = info.get(Number(m.anilistId)); if (!x) continue;
    m._mal = x.idMal || 0;
    const rel = x.status === "FINISHED" ? (x.episodes || 0) : x.nextAiringEpisode ? x.nextAiringEpisode.episode - 1 : (x.episodes || 0);
    const sub = rel > 0 ? String(rel) : "", tot = x.episodes ? String(x.episodes) : "";
    const fin = x.status === "FINISHED", upd = {};
    if (sub && (sub !== String(m.sub || "") || tot !== String(m.totalEpisodes || ""))) { upd.sub = sub; upd.totalEpisodes = tot; }
    if (fin !== !!m.fin) upd.fin = fin;
    const subNow = upd.sub || String(m.sub || ""), totNow = upd.totalEpisodes || String(m.totalEpisodes || "");
    if (fin && subNow && subNow === totNow && Number(m.dub) >= Number(subNow) && !m.done) upd.done = true; /* finished and fully dubbed: never check again */
    if (Object.keys(upd).length) {
      try { await F.updateDoc(F.doc(db, "anime", m.animeId), { ...upd, updatedAt: Date.now() }); const sc = !!upd.sub; Object.assign(m, upd); if (sc) changed++; } catch (e) { console.warn("counts", m.animeId, e); }
    }
  }
  let dubbed = 0;
  const zb = String(settings.zokoBase || "").trim().replace(/\/*$/, "/");
  if (withDub && /^https:\/\/[^\s]+\/$/i.test(zb)) {
    let o = ""; try { o = new URL(zb).origin; } catch {}
    let malWorks = false;
    const probe = (srcName, id, n) => new Promise((ok) => {
      const f = document.createElement("iframe"); f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.allow = "";
      f.style.cssText = "position:fixed;left:-9999px;top:0;width:320px;height:180px;border:0;opacity:0;pointer-events:none";
      let done = false, iv = 0;
      const fin = (v) => { if (done) return; done = true; clearInterval(iv); clearTimeout(tm); removeEventListener("message", on); f.remove(); ok(v); };
      const on = (ev) => { if (ev.source !== f.contentWindow) return; const d = ev.data; if (!d || d.channel !== "zokoanime") return; if (d.type === "error") return fin(false); if (Number(d.duration) > 0) fin(true); };
      const tm = setTimeout(() => fin(false), 7000);
      addEventListener("message", on);
      f.src = `${zb}stream/${srcName}/${id}/${n}/dub?autoplay=0&muted=1`;
      f.onload = () => { iv = setInterval(() => { try { f.contentWindow.postMessage({ channel: "zokoanime", type: "state" }, o); } catch {} }, 1000); };
      document.body.appendChild(f);
    });
    const has = async (m, n) => {
      if (m._mal && await probe("mal", m._mal, n)) { malWorks = true; return true; }
      if (malWorks) return false;
      return await probe("anilist", m.anilistId, n);
    };
    /* finished titles with a partial or missing dub are re-probed at most once a week; fully dubbed ones are "done" and already excluded */
    const WEEK = 7 * 864e5;
    const jobs = list.filter((m) => Number(m.sub) > 0 && !m.done && (!onlyEmptyDub || !m.dub) && !(m.fin && m.dubAt && Date.now() - m.dubAt < WEEK));
    let k = 0, doneN = 0;
    const t2 = Date.now();
    prog.set(W1, `Step 2 · Checking dubs · 0 of ${jobs.length} titles · calculating time…`, { f: 0, t: t2 });
    const worker = async () => {
      while (k < jobs.length) {
        const m = jobs[k++], n = Number(m.sub);
        try {
          let best = 0;
          const known = Number(m.dub) || 0; /* a dub never disappears, so start from what we already found */
          if (await has(m, n)) best = n;
          else {
            let lo = known > 0 ? Math.min(known, n) : ((await has(m, 1)) ? 1 : 0);
            if (lo > 0) { let hi = n; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (await has(m, mid)) lo = mid; else hi = mid; } best = lo; }
          }
          const upd = {};
          if (best > 0 && String(best) !== String(m.dub || "")) upd.dub = String(best);
          if (m.fin) { upd.dubAt = Date.now(); if (best >= n && String(n) === String(m.totalEpisodes || "")) upd.done = true; }
          if (Object.keys(upd).length) { await F.updateDoc(F.doc(db, "anime", m.animeId), { ...upd, updatedAt: Date.now() }); if (upd.dub) dubbed++; Object.assign(m, upd); }
        } catch (e) { console.warn("dub check", m.animeId, e); }
        ++doneN; prog.set(W1 + (1 - W1) * (doneN / jobs.length), `Step 2 · Checking dubs · ${doneN} of ${jobs.length} titles · ${jobs.length - doneN} remaining`, { f: doneN / jobs.length, t: t2 });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }
  prog.end(`Done · sub updated on ${changed}, dub updated on ${dubbed} (checked ${list.length} titles${skipped ? `, skipped ${skipped} finished & fully dubbed` : ""})`, quiet);
  return { changed, dubbed, total: list.length };
}
async function autoCounts() {
  try {
    const last = Number(localStorage.getItem("AniPulseCnt")) || 0;
    if (Date.now() - last < 6 * 3600 * 1000) return;
    localStorage.setItem("AniPulseCnt", String(Date.now()));
    const r = await updateCounts(true, true, true);
    if (r.changed || r.dubbed) { toast("Updated sub/dub counts on " + (r.changed + r.dubbed) + " titles"); render(); }
  } catch (e) { console.warn("auto counts", e); prog.fail("Counts update stopped: " + (e.message || e)); }
}

async function alSync(id) {
  const c = custom.get(id);
  if (!c?.anilistId) return toast("Add an AniList ID in Edit first.");
  toast("Syncing…");
  const m = (await anilist(MEDIA_Q, { id: c.anilistId })).Media;
  const d = mapMedia(m);
  const full = { ...c, ...d, name: c.name, jname: c.jname || d.jname, sub: d.sub || c.sub || "", dub: c.dub || "", hindi: c.hindi || "", episodes: epsFrom(m, c.episodes || []), updatedAt: Date.now() };
  await F.setDoc(F.doc(db, "anime", id), full); custom.set(id, full); toast("Synced from AniList"); render();
}

let epId = "", epDraft = [];
function vEps() {
  const list = rows().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const opts = list.map((m) => `<option value="${esc(m.animeId)}" ${m.animeId === epId ? "selected" : ""}>${esc(m.name)}</option>`).join("");
  let body = '<p class="sub">Choose an anime to manage its episodes and player server IDs.</p>';
  if (epId && custom.has(epId)) {
    body = `<div class="tools" style="margin-top:14px"><button class="btn o sm" data-act="epadd">+ Add episode</button><button class="btn o sm" data-act="epfill">Fill 1…N</button><button class="btn sm" data-act="epsave">Save episodes</button><span class="sub" style="align-self:center">${epDraft.length} episode${epDraft.length === 1 ? "" : "s"}</span></div>
      <div class="tablewrap"><table class="eptab"><thead><tr><th style="width:80px">#</th><th>Title</th><th>Server 1 ID</th><th>Server 2 ID</th><th>Image URL (optional)</th><th>Video URL (.m3u8 / .mp4)</th><th></th></tr></thead><tbody>
      ${epDraft.map((e, i) => `<tr><td><input type="number" min="1" data-i="${i}" data-f="number" value="${esc(e.number)}" aria-label="Episode number"></td>
        <td><input data-i="${i}" data-f="title" value="${esc(e.title)}" maxlength="200" aria-label="Title"></td>
        <td><input data-i="${i}" data-f="server1" value="${esc(e.server1)}" maxlength="120" aria-label="Server 1"></td>
        <td><input data-i="${i}" data-f="server2" value="${esc(e.server2)}" maxlength="120" aria-label="Server 2"></td>
        <td><input data-i="${i}" data-f="image" value="${esc(e.image || "")}" maxlength="400" placeholder="https://..." aria-label="Episode image"></td>
        <td><input data-i="${i}" data-f="video" value="${esc(e.video || "")}" maxlength="600" placeholder="https://.../index.m3u8" aria-label="Video URL"></td>
        <td><button class="btn d sm" data-act="epdel" data-i="${i}" aria-label="Delete episode">×</button></td></tr>`).join("") || '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--mute)">No episodes yet. Use “Fill 1…N” or “Add episode”.</td></tr>'}
      </tbody></table></div>`;
  }
  return `<div class="top"><div><h1>Episodes</h1></div></div><div class="tools"><select id="ep-sel" style="max-width:420px" aria-label="Anime"><option value="">Choose anime…</option>${opts}</select></div>${body}`;
}

let pq = "";
function vHero() {
  const all = rows(), byId = new Map(all.map((m) => [m.animeId, m]));
  const used = new Set(heroItems.map((x) => x.animeId));
  const ql = hq.trim().toLowerCase();
  const cand = all.filter((m) => !m.isHidden && !used.has(m.animeId) && (!ql || `${m.name} ${m.jname || ""}`.toLowerCase().includes(ql))).slice(0, 15);
  const slide = (x, i) => { const m = byId.get(x.animeId);
    return `<div class="rc">${m && httpsOk(m.imgUrl || "") ? `<img src="${esc(m.imgUrl)}" alt="" loading="lazy">` : "<img alt=''>"}<div class="grow">
      <div class="t">${i + 1}. ${esc(m ? m.name : x.animeId + " (missing)")}</div><div class="m">${m ? esc(String(m.type || "").toUpperCase()) : "Not in library — it will be skipped"}</div>
      <input data-hi="${i}" data-hf="label" value="${esc(x.label)}" placeholder="Label (default: Spotlight #${i + 1})" maxlength="40" aria-label="Label" style="margin-bottom:6px">
      <input data-hi="${i}" data-hf="banner" value="${esc(x.banner)}" placeholder="Custom banner image https://… (optional)" maxlength="400" aria-label="Banner URL" style="margin-bottom:6px">
      <div class="tools"><button class="btn o sm" data-act="heroup" data-i="${i}" ${i ? "" : "disabled"} aria-label="Move up"><i class="icon-arrow-up" aria-hidden="true"></i></button><button class="btn o sm" data-act="herodn" data-i="${i}" ${i < heroItems.length - 1 ? "" : "disabled"} aria-label="Move down"><i class="icon-arrow-down"></i></button><button class="btn d sm" data-act="herorm" data-i="${i}">Remove</button></div></div></div>`; };
  return `<div class="top"><div><h1>Hero Slider</h1><p class="sub">The big slider at the top of the home page. Pick the titles, set the order, and optionally a custom label / banner. ${heroExists ? "" : "<b>Not customised yet</b> — the home page currently shows your Editor's Picks."}</p></div>
    <div style="display:flex;gap:8px"><button class="btn" data-act="herosave">Save slider</button><button class="btn o" data-act="heroreset">Use Editor's Picks</button></div></div>
    <div class="box"><h2>Slides (${heroItems.length})</h2><div class="res">${heroItems.map(slide).join("") || '<p class="sub">No slides yet — add titles below. (Saving an empty slider hides it.)</p>'}</div></div>
    <div class="box"><h2>Add a slide</h2><div class="tools" style="margin-top:8px"><input type="search" id="hq" placeholder="Search your library…" value="${esc(hq)}"></div>
    <div class="res">${cand.map((m) => `<div class="rc">${httpsOk(m.imgUrl || "") ? `<img src="${esc(m.imgUrl)}" alt="" loading="lazy">` : "<img alt=''>"}<div class="grow"><div class="t">${esc(m.name)}</div><div class="m">${esc(String(m.type || "").toUpperCase())}</div><button class="btn sm" data-act="heroadd" data-id="${esc(m.animeId)}">+ Add to slider</button></div></div>`).join("")}</div></div>`;
}
async function saveHero() {
  const items = heroItems.filter((x) => x.animeId).map((x) => ({ animeId: x.animeId, label: x.label.trim().slice(0, 40), banner: httpsOk(x.banner.trim()) ? x.banner.trim() : "" }));
  await F.setDoc(F.doc(db, "config", "hero"), { items, updatedAt: Date.now() });
  heroItems = items; heroExists = true; toast("Hero slider saved"); render();
}

function vPicks() {
  const all = rows();
  const picks = all.filter((m) => m.editorPick && !m.isHidden);
  const ql = pq.trim().toLowerCase();
  const cand = all.filter((m) => !m.editorPick && !m.isHidden && (!ql || `${m.name} ${m.jname || ""}`.toLowerCase().includes(ql))).slice(0, 15);
  const item = (m, btn) => `<div class="rc">${httpsOk(m.imgUrl || "") ? `<img src="${esc(m.imgUrl)}" alt="" loading="lazy">` : "<img alt=''>"}<div class="grow"><div class="t">${esc(m.name)}</div><div class="m">${esc(String(m.type || "").toUpperCase())} · ${m.cover ? "has banner" : "no banner (poster used)"}</div>${btn}</div></div>`;
  return `<div class="top"><div><h1>Editor's Pick</h1><p class="sub">These titles rotate in the big banner at the top of the home page.</p></div></div>
    <div class="box"><h2>Current picks (${picks.length})</h2><div class="res">${picks.map((m) => item(m, `<button class="btn d sm" data-act="pickrm" data-id="${esc(m.animeId)}">Remove</button>`)).join("") || '<p class="sub">No picks yet — add some below.</p>'}</div></div>
    <div class="box"><h2>Add a pick</h2><div class="tools" style="margin-top:8px"><input type="search" id="pq" placeholder="Search your library…" value="${esc(pq)}"></div>
    <div class="res">${cand.map((m) => item(m, `<button class="btn sm" data-act="pickadd" data-id="${esc(m.animeId)}"><i class="icon-star" aria-hidden="true"></i> Make pick</button>`)).join("")}</div></div>`;
}
async function setPick(id, v) {
  const c = custom.get(id); const full = { ...c, editorPick: v, updatedAt: Date.now() };
  await F.setDoc(F.doc(db, "anime", id), full); custom.set(id, full); toast(v ? "Added to Editor's Pick" : "Removed"); render();
}

/* ---------------- actions ---------------- */
async function act(a, id, b_i) {
  try {
    if (a === "viewsort") { viewsSort = viewsSort === "views" ? "name" : "views"; return render(); }
    if (a === "viewsrefresh") return loadViews().then(render);
    if (a === "reqrefresh") return loadReqs().then(render);
    if (a === "reqset") { await F.updateDoc(F.doc(db, "requests", id), { status: b_i }); const r = reqRows.find((x) => x.id === id); if (r) r.status = b_i; return render(); }
    if (a === "reqdel") { if (!confirm("Delete this request?")) return; await F.deleteDoc(F.doc(db, "requests", id)); reqRows = reqRows.filter((x) => x.id !== id); return render(); }
    if (a === "add") return openForm();
    if (a === "edit") return openForm(id);
    if (a === "reload") return loadAll();
    if (a === "import") return importApi();
    if (a === "aladd") return await alAdd(Number(id));
    if (a === "counts") { let r; try { r = await updateCounts(true, false, false, shiftHeld); } catch (ex) { prog.fail("Counts update failed: " + (ex.message || ex)); throw ex; } localStorage.setItem("AniPulseCnt", String(Date.now())); try { sessionStorage.removeItem("ap_lib_v3"); } catch {} return render(); }
    if (a === "sync") return await alSync(id);
    if (a === "heroadd") { heroItems.push({ animeId: id, label: "", banner: "" }); return render(); }
    if (a === "herorm") { heroItems.splice(Number(b_i), 1); return render(); }
    if (a === "heroup" || a === "herodn") { const i = Number(b_i), k = a === "heroup" ? i - 1 : i + 1; if (heroItems[k]) { [heroItems[i], heroItems[k]] = [heroItems[k], heroItems[i]]; } return render(); }
    if (a === "herosave") return await saveHero();
    if (a === "heroreset") { if (!confirm("Remove the custom slider and show Editor's Picks on the home page again?")) return; await F.deleteDoc(F.doc(db, "config", "hero")); heroItems = []; heroExists = false; toast("Slider reset"); return render(); }
    if (a === "pickadd") return await setPick(id, true);
    if (a === "pickrm") return await setPick(id, false);
    if (a === "epadd") { const n = epDraft.reduce((x, e) => Math.max(x, Number(e.number) || 0), 0) + 1; epDraft.push({ number: n, title: "Episode " + n, server1: "", server2: "" }); return render(); }
    if (a === "epdel") { epDraft.splice(Number(b_i), 1); return render(); }
    if (a === "epfill") {
      const n = parseInt(prompt("Create episodes 1 to … (how many?)") || "", 10);
      if (!(n > 0 && n <= 2000)) return;
      const have = new Set(epDraft.map((e) => Number(e.number)));
      for (let i = 1; i <= n; i++) if (!have.has(i)) epDraft.push({ number: i, title: "Episode " + i, server1: "", server2: "" });
      epDraft.sort((x, y) => x.number - y.number); return render();
    }
    if (a === "epsave") {
      const nums = epDraft.map((e) => Number(e.number));
      if (nums.some((n) => !(n > 0)) || new Set(nums).size !== nums.length) return toast("Episode numbers must be unique and above 0.");
      const eps = epDraft.map((e) => ({ number: Number(e.number), title: String(e.title || "").trim(), server1: String(e.server1 || "").trim(), server2: String(e.server2 || "").trim(), ...(/^https:\/\/\S+$/i.test(String(e.image || "").trim()) ? { image: String(e.image).trim() } : {}), ...(/^https:\/\/\S+$/i.test(String(e.video || "").trim()) ? { video: String(e.video).trim() } : {}) })).sort((x, y) => x.number - y.number);
      const full = { ...custom.get(epId), episodes: eps, updatedAt: Date.now() };
      await F.setDoc(F.doc(db, "anime", epId), full); custom.set(epId, full); epDraft = eps.map((e) => ({ ...e })); return toast("Episodes saved");
    }
    if (a === "more") { shown += 50; return render(); }
    if (a === "hide") {
      const ex = custom.get(id);
      const d = ex ? { ...ex, hidden: true } : { animeId: id, hidden: true, stub: true, createdAt: Date.now() };
      await F.setDoc(F.doc(db, "anime", id), d); custom.set(id, d); toast("Hidden"); return render();
    }
    if (a === "unhide") {
      const ex = custom.get(id);
      if (ex && ex.stub) { await F.deleteDoc(F.doc(db, "anime", id)); custom.delete(id); }
      else { const d = { ...ex, hidden: false }; await F.setDoc(F.doc(db, "anime", id), d); custom.set(id, d); }
      toast("Visible again"); return render();
    }
    if (a === "del") {
      const isOv = api.some((c) => c.animeId === id);
      if (!confirm(isOv ? "Reset this title back to your API's version?" : "Delete this title permanently?")) return;
      await F.deleteDoc(F.doc(db, "anime", id)); custom.delete(id); toast(isOv ? "Reset" : "Deleted"); return render();
    }
    if (a === "toggle") {
      const m = members.find((x) => x.id === id); const active = !m.active;
      await F.setDoc(F.doc(db, "members", id), { email: m.email || id, active, createdAt: m.createdAt || Date.now() }); m.active = active; toast(active ? "Enabled" : "Disabled"); return render();
    }
    if (a === "reset") { await A.sendPasswordResetEmail(auth, id); return toast("Reset email sent"); }
    if (a === "rmmem") {
      if (!confirm("Remove " + id + "? They will lose access to the library.")) return;
      await F.deleteDoc(F.doc(db, "members", id)); members = members.filter((x) => x.id !== id); toast("Removed"); return render();
    }
  } catch (ex) { console.error(ex); toast("Failed: " + (ex.code || ex.message)); }
}

let shiftHeld = false;
document.addEventListener("click", (e) => {
  shiftHeld = !!e.shiftKey;
  const n = e.target.closest("aside [data-view]");
  if (n) { view = n.dataset.view; shown = 50; if (view === "views") loadViews(); if (view === "requests") loadReqs(); return render(); }
  const b = e.target.closest("[data-act]");
  if (b) act(b.dataset.act, b.dataset.id, b.dataset.i);
});
document.addEventListener("input", (e) => {
  if (e.target.id === "q") { q = e.target.value; clearTimeout(document._t); document._t = setTimeout(() => { shown = 50; const pos = e.target.selectionStart; render(); const el = $("q"); el.focus(); el.setSelectionRange(pos, pos); }, 250); }
});
document.addEventListener("change", (e) => { if (e.target.id === "srcf") { srcFilter = e.target.value; shown = 50; render(); $("srcf").value = srcFilter; } });
document.addEventListener("change", (e) => {
  if (e.target.id === "ep-sel") { epId = e.target.value; epDraft = epId ? (custom.get(epId)?.episodes || []).map((x) => ({ ...x })).sort((a, b) => a.number - b.number) : []; render(); }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.f && t.dataset.i != null && epDraft[t.dataset.i]) epDraft[t.dataset.i][t.dataset.f] = t.value;
  if (t.dataset && t.dataset.hi != null && heroItems[t.dataset.hi]) heroItems[t.dataset.hi][t.dataset.hf] = t.value;
  if (t.id === "hq") { hq = t.value; clearTimeout(document._h); document._h = setTimeout(() => { const pos = t.selectionStart; render(); const el = $("hq"); el.focus(); el.setSelectionRange(pos, pos); }, 250); }
  if (t.id === "pq") { pq = t.value; clearTimeout(document._p); document._p = setTimeout(() => { const pos = t.selectionStart; render(); const el = $("pq"); el.focus(); el.setSelectionRange(pos, pos); }, 250); }
});
$("signout").onclick = async () => { try { await A.signOut(auth); } finally { location.replace(LOGIN_PAGE); } };

/* approve member (+ optionally create the login with a secondary app so the admin stays signed in) */
document.addEventListener("submit", async (e) => {
  if (e.target.id === "alform") { e.preventDefault(); return alSearch($("al-q").value); }
  if (e.target.id === "sform") {
    e.preventDefault();
    const u = (id) => { const v = $(id).value.trim(); return v ? v.replace(/\/*$/, "/") : ""; };
    const v1 = u("s-1"), v2 = u("s-2"), vz = u("s-z"), err = $("s-err"); err.hidden = true;
    if ((v1 && !/^https:\/\/[^\s]+$/i.test(v1)) || (v2 && !/^https:\/\/[^\s]+$/i.test(v2)) || (vz && !/^https:\/\/[^\s]+$/i.test(vz))) { err.textContent = "URLs must start with https://"; err.hidden = false; return; }
    const tg = $("s-t").value.trim(); if (tg && !/^https:\/\/[^\s]+$/i.test(tg)) { err.textContent = "Telegram link must start with https://"; err.hidden = false; return; }
    try { settings = { ...settings, server1Api: v1, server2Api: v2, zokoBase: vz, telegramUrl: tg, updatedAt: Date.now() }; await F.setDoc(F.doc(db, "config", "site"), settings); toast("Settings saved"); render(); }
    catch (x) { err.textContent = "Couldn't save: " + (x.code || x.message); err.hidden = false; }
    return;
  }
  if (e.target.id !== "mform") return;
  e.preventDefault();
  const err = $("m-err"); err.hidden = true;
  const email = $("m-email").value.trim().toLowerCase(), pw = $("m-pw").value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Enter a valid email."; err.hidden = false; return; }
  if (pw && pw.length < 8) { err.textContent = "Password must be at least 8 characters."; err.hidden = false; return; }
  $("m-save").disabled = true;
  try {
    let note = "";
    if (pw) {
      let sec;
      try {
        sec = appMod.initializeApp(firebaseConfig, "creator-" + Date.now());
        await A.createUserWithEmailAndPassword(A.getAuth(sec), email, pw);
        note = " · login created";
      } catch (ex) {
        if (ex.code === "auth/email-already-in-use") note = " · login already existed";
        else { err.textContent = ex.code === "auth/admin-restricted-operation" ? "Sign-up is switched off in Firebase, so I couldn't create the login. Create the user in Firebase → Authentication → Users, then approve the email here without a password." : "Couldn't create login: " + (ex.code || ex.message); err.hidden = false; return; }
      } finally { if (sec) { try { await A.signOut(A.getAuth(sec)); } catch {} } }
    }
    const rec = { email, active: true, createdAt: members.find((m) => m.id === email)?.createdAt || Date.now() };
    await F.setDoc(F.doc(db, "members", email), rec);
    const i = members.findIndex((m) => m.id === email); if (i >= 0) members[i] = { id: email, ...rec }; else members.push({ id: email, ...rec });
    toast("Approved" + note); render();
  } catch (ex) { err.textContent = "Couldn't save: " + (ex.code || ex.message); err.hidden = false; }
  finally { const s = $("m-save"); if (s) s.disabled = false; }
});
