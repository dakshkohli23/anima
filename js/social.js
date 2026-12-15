import { $, esc } from "./common.js";

const ago = (s) => { const d = Math.max(0, Date.now() / 1000 - s); if (d < 60) return "just now"; if (d < 3600) return Math.floor(d / 60) + "m ago"; if (d < 86400) return Math.floor(d / 3600) + "h ago"; if (d < 2592000) return Math.floor(d / 86400) + "d ago"; return new Date(s * 1000).toLocaleDateString(); };
const nameOf = (u) => String(u.displayName || (u.email || "member").split("@")[0]).slice(0, 40);

/* ---- reactions: Boring / Great / Amazing ---- */
export async function mountRating(ctx, a) {
  const box = $("rate"); if (!box) return;
  const { F, db, user } = ctx, mine = a.animeId + "__" + user.uid;
  const OPT = [[1, "frown", "Boring"], [2, "smile", "Great"], [3, "laugh", "Amazing"]];
  let counts = [0, 0, 0, 0], my = 0, err = "";
  const draw = () => {
    const tot = counts[1] + counts[2] + counts[3], like = tot ? Math.round(((counts[2] + counts[3]) / tot) * 100) : 0;
    box.innerHTML = `<div class="rh"><h2 class="serif"><i class="icon-star" aria-hidden="true"></i> What do you think?</h2><span>${tot} vote${tot === 1 ? "" : "s"}</span></div>
      <div class="rbar" aria-hidden="true"><i style="width:${like}%"></i></div><p class="rtxt">${tot ? `<b>${like}%</b> of members liked this anime` : "Be the first to react."}</p>
      <div class="ropts">${OPT.map(([v, ic, t]) => `<button type="button" data-v="${v}" class="${my === v ? "on" : ""}"><i class="icon-${ic}" aria-hidden="true"></i><b>${t}</b><small>${counts[v]}</small></button>`).join("")}</div>${err ? `<p class="rerr">${esc(err)}</p>` : ""}`;
  };
  const load = async () => {
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "ratings"), F.where("animeId", "==", a.animeId)));
      counts = [0, 0, 0, 0]; my = 0;
      snap.docs.forEach((d) => { const x = d.data(); if (x.v >= 1 && x.v <= 3) counts[x.v]++; if (d.id === mine) my = x.v; });
      err = "";
    } catch (e) { err = "Reactions unavailable (" + (e.code || "error") + ")."; }
    draw();
  };
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return; const v = Number(b.dataset.v);
    try {
      if (my === v) { await F.deleteDoc(F.doc(db, "ratings", mine)); counts[v]--; my = 0; }
      else { await F.setDoc(F.doc(db, "ratings", mine), { animeId: a.animeId, uid: user.uid, v }); if (my) counts[my]--; counts[v]++; my = v; }
      err = "";
    } catch (ex) { err = "Couldn't save (" + (ex.code || "error") + ")."; }
    draw();
  });
  draw(); load();
}

/* ---- comments (per episode) ---- */
export function mountComments(ctx, a) {
  const box = $("cmts"); if (!box) return () => {};
  const { F, db, user, isAdmin } = ctx;
  let ep = 0, rows = [], busy = false, sort = "new", err = "";
  const skel = () => {
    box.innerHTML = `<div class="rh"><h2 class="serif"><i class="icon-message-square" aria-hidden="true"></i> Comments <small id="ccount"></small></h2><div class="seg sm" id="csort"><button type="button" data-s="new" class="on">Newest</button><button type="button" data-s="top">Oldest</button></div></div>
      <form id="cform" autocomplete="off"><div class="av">${esc(nameOf(user)[0] || "?").toUpperCase()}</div><div class="cbox"><textarea id="ctext" maxlength="500" rows="2" placeholder="Share your thoughts on this episode…" aria-label="Write a comment"></textarea>
      <div class="cfoot"><label class="sp"><input type="checkbox" id="cspoil"> Spoiler</label><span class="cn" id="cn">0/500</span><button class="btn p" id="cpost" type="submit"><i class="icon-send" aria-hidden="true"></i> Post</button></div></div></form>
      <div id="clist"></div>`;
    $("ctext").oninput = (e) => ($("cn").textContent = e.target.value.length + "/500");
    $("cform").onsubmit = post;
    $("csort").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; sort = b.dataset.s; [...$("csort").children].forEach((x) => x.classList.toggle("on", x === b)); list(); };
    $("clist").onclick = async (e) => {
      const sp = e.target.closest(".spoil"); if (sp) { sp.classList.remove("spoil"); return; }
      const d = e.target.closest("[data-del]"); if (!d) return;
      if (!confirm("Delete this comment?")) return;
      try { await F.deleteDoc(F.doc(db, "comments", d.dataset.del)); rows = rows.filter((r) => r.id !== d.dataset.del); list(); } catch (ex) { err = "Couldn't delete (" + (ex.code || "error") + ")."; list(); }
    };
  };
  const list = () => {
    const rs = rows.slice().sort((x, y) => sort === "new" ? y.t - x.t : x.t - y.t);
    $("ccount").textContent = "· Ep " + ep + " · " + rows.length;
    $("clist").innerHTML = (err ? `<p class="rerr">${esc(err)}</p>` : "") + (rs.length ? rs.map((r) => `<div class="cm"><div class="av">${esc((r.name || "?")[0]).toUpperCase()}</div><div class="cb"><div class="ch2"><b>${esc(r.name)}</b>${r.uid === user.uid ? '<em class="you">you</em>' : ""}<span>${esc(ago(r.t))}</span>${r.uid === user.uid || isAdmin ? `<button type="button" class="del" data-del="${esc(r.id)}" aria-label="Delete comment"><i class="icon-trash-2"></i></button>` : ""}</div><p class="${r.spoiler ? "spoil" : ""}">${esc(r.text)}${r.spoiler ? '<span class="sh"><i class="icon-eye-off"></i> Spoiler — tap to reveal</span>' : ""}</p></div></div>`).join("") : '<p class="cempty">No comments for this episode yet — be the first.</p>');
  };
  async function post(e) {
    e.preventDefault(); if (busy) return;
    const text = $("ctext").value.trim(); if (!text) return;
    const last = Number(localStorage.getItem("AniPulseCmtT") || 0);
    if (Date.now() - last < 15000) { err = "Please wait a few seconds between comments."; return list(); }
    busy = true; $("cpost").disabled = true;
    try {
      const ref = await F.addDoc(F.collection(db, "comments"), { animeId: a.animeId, ep, uid: user.uid, name: nameOf(user), text, spoiler: $("cspoil").checked, createdAt: F.serverTimestamp() });
      localStorage.setItem("AniPulseCmtT", String(Date.now()));
      rows.push({ id: ref.id, uid: user.uid, name: nameOf(user), text, spoiler: $("cspoil").checked, t: Date.now() / 1000 });
      $("ctext").value = ""; $("cn").textContent = "0/500"; $("cspoil").checked = false; err = ""; list();
    } catch (ex) { err = "Couldn't post (" + (ex.code || "error") + ")."; list(); }
    busy = false; $("cpost").disabled = false;
  }
  skel();
  return async (n) => {
    ep = n; rows = []; err = ""; if (!$("clist")) skel();
    $("ccount").textContent = "· Ep " + n; $("clist").innerHTML = '<div class="spin" style="margin:18px auto"></div>';
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "comments"), F.where("animeId", "==", a.animeId), F.where("ep", "==", n), F.limit(150)));
      rows = snap.docs.map((d) => { const x = d.data(); return { id: d.id, uid: x.uid, name: x.name, text: x.text, spoiler: !!x.spoiler, t: x.createdAt?.seconds || Date.now() / 1000 }; });
    } catch (ex) { err = "Comments unavailable (" + (ex.code || "error") + "). Publish the latest firestore.rules."; }
    if (ep === n) list();
  };
}
