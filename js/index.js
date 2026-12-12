import { firebaseConfig } from "./config.js";

const REDIRECT_AFTER_LOGIN = "home";
try { if (/index\.html$/.test(location.pathname)) history.replaceState(null, "", location.pathname.replace(/index\.html$/, "") + location.search); } catch {}

const $ = (id) => document.getElementById(id);
const form = $("form"), alertBox = $("alert"), btn = $("submit");

const MESSAGES = {
  "auth/invalid-credential": "Email or password is incorrect.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/user-disabled": "This account has been disabled. Contact the administrator.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes or reset your password.",
  "auth/network-request-failed": "Network problem. Check your connection and try again.",
};

function show(msg, ok = false) { alertBox.textContent = msg; alertBox.className = "alert" + (ok ? " ok" : ""); alertBox.hidden = false; }
function fieldErr(id, input, msg) { const e = $(id); e.textContent = msg || ""; e.hidden = !msg; $(input).setAttribute("aria-invalid", msg ? "true" : "false"); }
function busy(on) { btn.disabled = on; btn.classList.toggle("loading", on); $("label").textContent = on ? "Signing in…" : "Sign in"; }

$("eye").addEventListener("click", () => {
  const p = $("password"), show = p.type === "password";
  p.type = show ? "text" : "password";
  $("eye").setAttribute("aria-pressed", String(show));
  $("eye").setAttribute("aria-label", show ? "Hide password" : "Show password");
});

let fb;
async function load() {
  if (fb) return fb;
  const V = "13.4.0";
  const [app, auth] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
  ]);
  const a = auth.getAuth(app.initializeApp(firebaseConfig));
  fb = { auth, a };
  return fb;
}

// Already signed in? Skip the form.
// No automatic redirect here (that caused a redirect loop). If already signed in, offer a link instead.
load().then(({ auth, a }) => auth.onAuthStateChanged(a, (u) => {
  console.log("[login] auth state:", u ? "signed in as " + u.email : "signed out");
  if (u) show("You're already signed in as " + u.email + ". ", true), alertBox.insertAdjacentHTML("beforeend", '<a href="' + REDIRECT_AFTER_LOGIN + '" style="font-weight:800;text-decoration:underline">Continue to home →</a>');
})).catch((e) => console.error("[login] firebase failed to load", e));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  alertBox.hidden = true;
  const email = $("email").value.trim(), password = $("password").value;
  fieldErr("email-err", "email", /^\S+@\S+\.\S+$/.test(email) ? "" : "Enter a valid email address.");
  fieldErr("pw-err", "password", password ? "" : "Enter your password.");
  if (!/^\S+@\S+\.\S+$/.test(email) || !password) return;

  busy(true);
  try {
    const { auth, a } = await load();
    await auth.setPersistence(a, $("remember").checked ? auth.browserLocalPersistence : auth.browserSessionPersistence);
    await auth.signInWithEmailAndPassword(a, email, password);
    location.replace(REDIRECT_AFTER_LOGIN);
  } catch (err) {
    show(MESSAGES[err.code] || (err.code ? "Couldn't sign in. Try again." : "Couldn't load sign-in. Check your connection."));
    busy(false);
  }
});

$("forgot").addEventListener("click", async (e) => {
  e.preventDefault();
  const email = $("email").value.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) { fieldErr("email-err", "email", "Enter your email above first."); $("email").focus(); return; }
  fieldErr("email-err", "email", "");
  try {
    const { auth, a } = await load();
    await auth.sendPasswordResetEmail(a, email);
  } catch (err) {
    if (err.code === "auth/too-many-requests" || err.code === "auth/network-request-failed") return show(MESSAGES[err.code]);
  }
  show("If that email belongs to a member, a reset link is on its way.", true); // same message either way
});
