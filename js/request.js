import { $, esc, init } from "./common.js";

(async function main() {
  const ctx = await init();
  const { F, db, user } = ctx;
  const ST = { open: "Pending", done: "Added", rejected: "Not available" };
  $("content").innerHTML = `<div class="rq"><div class="box">
    <h1><i class="icon-send" aria-hidden="true"></i> Request an anime</h1>
    <p class="sub">Can't find a title? Tell us and the admin will try to add it.</p>
    <form id="rf" autocomplete="off">
      <label for="rn">Anime name <span class="cnt" id="c1">0/120</span></label>
      <input id="rn" maxlength="120" required placeholder="e.g. Frieren: Beyond Journey's End">
      <label for="rt">Note (season, language… optional) <span class="cnt" id="c2">0/300</span></label>
      <textarea id="rt" maxlength="300" placeholder="e.g. Season 2, Hindi dub if possible"></textarea>
      <button class="go" id="rg" type="submit"><i class="icon-send" aria-hidden="true"></i> Send request</button>
      <div class="msg" id="rm" role="status"></div>
    </form>
    <h2>Your requests</h2><div id="rl"><div class="spin" style="margin:14px auto"></div></div>
  </div></div>`;
  $("rn").oninput = (e) => ($("c1").textContent = e.target.value.length + "/120");
  $("rt").oninput = (e) => ($("c2").textContent = e.target.value.length + "/300");
  const list = async () => {
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "requests"), F.where("uid", "==", user.uid)));
      const rows = snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      $("rl").innerHTML = rows.length ? rows.map((r) => `<div class="it"><b>${esc(r.name)}${r.note ? ` <small>· ${esc(r.note)}</small>` : ""}</b><span class="st ${esc(r.status)}">${esc(ST[r.status] || r.status)}</span></div>`).join("") : '<p class="sub">No requests yet.</p>';
    } catch (e) { $("rl").innerHTML = `<p class="msg bad">Couldn't load requests (${esc(e.code || e.message)}). Publish the latest firestore.rules.</p>`; }
  };
  list();
  $("rf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("rn").value.trim(), note = $("rt").value.trim(), m = $("rm");
    if (!name) return;
    const last = Number(localStorage.getItem("AniPulseReqT") || 0);
    if (Date.now() - last < 20000) { m.className = "msg bad"; m.textContent = "Please wait a few seconds before sending another request."; return; }
    $("rg").disabled = true; m.className = "msg"; m.textContent = "Sending…";
    try {
      await F.addDoc(F.collection(db, "requests"), { name, note, uid: user.uid, email: String(user.email || "").toLowerCase(), status: "open", createdAt: F.serverTimestamp() });
      localStorage.setItem("AniPulseReqT", String(Date.now()));
      m.className = "msg ok"; m.textContent = "Request sent. Thank you!"; $("rf").reset(); $("c1").textContent = "0/120"; $("c2").textContent = "0/300"; list();
    } catch (ex) { m.className = "msg bad"; m.textContent = "Couldn't send (" + (ex.code || ex.message) + ")."; }
    $("rg").disabled = false;
  });
})();
