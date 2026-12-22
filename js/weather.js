/* Live weather chip (Open-Meteo, no key). City is chosen by the member and remembered in this browser. */
const KEY = "AniPulseCity", API = "https://api.open-meteo.com/v1/forecast", GEO = "https://geocoding-api.open-meteo.com/v1/search";
const WX = (c, day) => c === 0 ? [day ? "sun" : "moon", "Clear"] : c <= 2 ? [day ? "cloud-sun" : "cloud-moon", "Partly cloudy"] : c === 3 ? ["cloud", "Overcast"] : c <= 48 ? ["cloud-fog", "Fog"] : c <= 57 ? ["cloud-drizzle", "Drizzle"] : c <= 67 ? ["cloud-rain", "Rain"] : c <= 77 ? ["cloud-snow", "Snow"] : c <= 82 ? ["cloud-rain", "Showers"] : c <= 86 ? ["cloud-snow", "Snow showers"] : ["cloud-lightning", "Thunderstorm"];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const load = () => { try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && isFinite(c.lat) && isFinite(c.lon) && c.name) return c; } catch {} return null; };
const save = (c) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch {} };

export function mountWeather(el) {
  if (!el) return;
  let city = load(), data = null, timer = 0, open = false, results = [], busy = false;
  const draw = () => {
    let chip;
    if (!city) chip = `<button type="button" class="wx-chip" data-wx="toggle"><i class="icon-map-pin" aria-hidden="true"></i> Set your city for live weather</button>`;
    else if (!data) chip = `<button type="button" class="wx-chip" data-wx="toggle"><i class="icon-map-pin" aria-hidden="true"></i> ${esc(city.name)} <span class="wx-mute">· loading…</span></button>`;
    else { const [ic, label] = WX(data.code, data.day);
      chip = `<button type="button" class="wx-chip" data-wx="toggle" aria-expanded="${open}" title="Change city"><i class="icon-${ic}" aria-hidden="true"></i><b>${Math.round(data.t)}°C</b><span class="wx-city">${esc(city.name)}</span><span class="wx-mute wx-more">${label} · feels ${Math.round(data.f)}° · <i class="icon-droplets" aria-hidden="true"></i>${Math.round(data.h)}% · <i class="icon-wind" aria-hidden="true"></i>${Math.round(data.w)} km/h</span></button>`; }
    el.innerHTML = chip + (open ? `<div class="wx-pop" role="dialog" aria-label="Choose city"><form data-wx="form"><i class="icon-search" aria-hidden="true"></i><input type="search" name="c" maxlength="60" placeholder="Search your city…" autocomplete="off" aria-label="City" value=""><button class="wx-x" type="button" data-wx="close" aria-label="Close"><i class="icon-x"></i></button></form><ul class="wx-res">${busy ? '<li class="wx-note">Searching…</li>' : results.map((r, i) => `<li><button type="button" data-wx="pick" data-i="${i}"><i class="icon-map-pin" aria-hidden="true"></i> <b>${esc(r.name)}</b> <span>${esc([r.admin1, r.country].filter(Boolean).join(", "))}</span></button></li>`).join("")}</ul>${city ? '<button type="button" class="wx-clear" data-wx="clear">Remove city</button>' : ""}</div>` : "");
    if (open) el.querySelector("input")?.focus();
  };
  const fetchWx = async () => {
    if (!city) return;
    try {
      const r = await fetch(`${API}?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&timezone=auto`);
      const c = (await r.json())?.current; if (!c) return;
      data = { t: c.temperature_2m, f: c.apparent_temperature, h: c.relative_humidity_2m, w: c.wind_speed_10m, code: c.weather_code, day: !!c.is_day }; draw();
    } catch {}
  };
  const start = () => { clearInterval(timer); data = null; draw(); fetchWx(); timer = setInterval(() => { if (!document.hidden) fetchWx(); }, 600000); };
  const search = async (q) => {
    busy = true; draw();
    try { const r = await fetch(`${GEO}?name=${encodeURIComponent(q)}&count=6&language=en&format=json`); results = (await r.json())?.results || []; } catch { results = []; }
    busy = false; draw(); const i = el.querySelector("input"); if (i) { i.value = q; i.focus(); }
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-wx]"); if (!b) return; const a = b.dataset.wx;
    if (a === "toggle") { open = !open; results = []; draw(); }
    else if (a === "close") { open = false; draw(); }
    else if (a === "clear") { city = null; data = null; try { localStorage.removeItem(KEY); } catch {} clearInterval(timer); open = false; draw(); }
    else if (a === "pick") { const r = results[+b.dataset.i]; if (r) { city = { name: r.name, lat: r.latitude, lon: r.longitude }; save(city); open = false; results = []; start(); } }
  });
  el.addEventListener("submit", (e) => { e.preventDefault(); const q = String(new FormData(e.target).get("c") || "").trim(); if (q.length >= 2) search(q); });
  document.addEventListener("click", (e) => { if (open && e.target.isConnected && !el.contains(e.target)) { open = false; draw(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) { open = false; draw(); } });
  if (city) start(); else draw();
}
