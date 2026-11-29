// History charts, daily energy balance, autonomy + solar forecast, Pi health.
// History rows come from monitor.py: /ui-data/history/<UTC date>.csv (1-minute rows).
import { get, insts, snapshot, fmtDur } from "./live.js?v=4";

const $ = id => document.getElementById(id);
const HIST_URL = "/merkury-data/history/";
const NOMINAL_V = 12.8;   // LiFePO4 4S nominal voltage, for Ah -> Wh
const PR = 0.75;          // solar performance ratio (temperature, wiring, MPPT, angle)

/* ---------------- history data ---------------- */
const utcDay = t => new Date(t).toISOString().slice(0, 10);
const cache = {};   // day -> rows (past days are immutable)
async function loadDay(day, fresh) {
	if (cache[day] && !fresh) return cache[day];
	try {
		const r = await fetch(HIST_URL + day + ".csv", { cache: fresh ? "no-store" : "default" });
		if (!r.ok) return (cache[day] = []);
		const [head, ...lines] = (await r.text()).trim().split("\n");
		const cols = head.split(",");
		cache[day] = lines.map(l => { const v = l.split(","), o = {}; cols.forEach((c, i) => o[c] = v[i] === "" || v[i] == null ? null : +v[i]); o.ts *= 1000; return o; });
	} catch { cache[day] = []; }
	return cache[day];
}
async function loadRange(fromMs, toMs) {   // rows between two times (ms)
	const days = [];
	for (let t = fromMs - 86400000; t <= toMs + 86400000; t += 86400000) days.push(utcDay(t));
	const today = utcDay(Date.now());
	const all = (await Promise.all([...new Set(days)].map(d => loadDay(d, d === today)))).flat();
	return all.filter(r => r.ts >= fromMs && r.ts <= toMs).sort((a, b) => a.ts - b.ts);
}

/* ---------------- charts (canvas) ---------------- */
const SERIES_POWER = [
	{ key: "solarW", name: "Solar", color: "#ffffff" },
	{ key: "acW", name: "AC", color: "#ffd28a" },
	{ key: "dcdcW", name: "DC-DC", color: "#8fb8ff" },
	{ key: "loadsW", name: "Loads", color: "#b0b0b0", dash: [4, 4] },
];
let range = "24h", rows = [], hoverT = null;
function bucket(data, key, t0, t1, n) {   // downsample to n points (mean per bucket); empty buckets are null
	const out = new Array(n).fill(null), cnt = new Array(n).fill(0), span = (t1 - t0) / n;
	for (const r of data) { const v = r[key]; if (v == null) continue; const i = Math.min(n - 1, Math.floor((r.ts - t0) / span)); out[i] = (out[i] || 0) + v; cnt[i]++; }
	return out.map((s, i) => cnt[i] ? [t0 + (i + 0.5) * span, s / cnt[i]] : null);
}
const GAP = 20 * 60000;   // VRM backfill rows are 15 min apart; longer gaps mean no data
function niceMax(v) { if (v <= 0) return 10; const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
function draw(canvas, series, opts) {
	const dpr = Math.min(devicePixelRatio, 2), W = canvas.clientWidth, H = canvas.clientHeight;
	if (canvas.width !== W * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
	const c = canvas.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
	const L = 44, R = 10, T = 10, B = 22, w = W - L - R, h = H - T - B;
	const [t0, t1] = opts.t, x = t => L + (t - t0) / (t1 - t0) * w, y = v => T + h - (v - opts.min) / (opts.max - opts.min) * h;
	c.font = "11px ui-monospace, Menlo, monospace"; c.fillStyle = "#808080"; c.strokeStyle = "rgba(255,255,255,.08)"; c.lineWidth = 1;
	for (let k = 0; k <= 4; k++) {   // horizontal grid + y labels
		const v = opts.min + (opts.max - opts.min) * k / 4, yy = Math.round(y(v)) + 0.5;
		c.beginPath(); c.moveTo(L, yy); c.lineTo(L + w, yy); c.stroke();
		c.fillText(`${Math.round(v)}${opts.unit}`, 2, yy + 4);
	}
	const step = range === "24h" ? 3 * 3600000 : 86400000;   // vertical grid: every 3 h or every day (local time)
	const d = new Date(t0); d.setMinutes(0, 0, 0); if (range !== "24h") d.setHours(0);
	for (let t = d.getTime(); t <= t1; t += step) {
		if (t < t0 || x(t) > L + w - 34) continue;   // skip labels that would be clipped at the right edge
		const xx = Math.round(x(t)) + 0.5; c.beginPath(); c.moveTo(xx, T); c.lineTo(xx, T + h); c.stroke();
		const dt = new Date(t), label = range === "24h" ? `${String(dt.getHours()).padStart(2, "0")}:00` : dt.toLocaleDateString("pl-PL", { weekday: "short", day: "2-digit" });
		c.fillText(label, xx + 3, H - 6);
	}
	for (const s of series) {   // lines (break at gaps)
		c.strokeStyle = s.color; c.lineWidth = 1.6; c.setLineDash(s.dash || []); c.beginPath();
		const pts = s.pts.filter(Boolean);   // empty buckets are fine; only a real gap in the data breaks the line
		let prev = null;
		for (const p of pts) { const X = x(p[0]), Y = y(Math.max(opts.min, Math.min(opts.max, p[1]))); prev && p[0] - prev[0] <= GAP ? c.lineTo(X, Y) : c.moveTo(X, Y); prev = p; }
		c.stroke(); c.setLineDash([]);
		if (s.fill) {   // fill each continuous run down to the axis
			c.globalAlpha = 0.08; c.fillStyle = s.color;
			let run = [];
			const flush = () => { if (run.length > 1) { c.beginPath(); c.moveTo(x(run[0][0]), y(opts.min)); for (const p of run) c.lineTo(x(p[0]), y(Math.max(opts.min, Math.min(opts.max, p[1])))); c.lineTo(x(run[run.length - 1][0]), y(opts.min)); c.closePath(); c.fill(); } run = []; };
			for (const p of pts) { if (run.length && p[0] - run[run.length - 1][0] > GAP) flush(); run.push(p); }
			flush(); c.globalAlpha = 1;
		}
	}
	if (hoverT != null && hoverT >= t0 && hoverT <= t1) {   // crosshair
		const xx = Math.round(x(hoverT)) + 0.5; c.strokeStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.moveTo(xx, T); c.lineTo(xx, T + h); c.stroke();
	}
	canvas._geo = { L, w, t0, t1 };
}
function renderCharts() {
	const t1 = Date.now(), t0 = t1 - (range === "24h" ? 86400000 : 7 * 86400000), n = Math.max(60, Math.floor($("chSoc").clientWidth / 2));
	draw($("chSoc"), [{ pts: bucket(rows, "soc", t0, t1, n), color: "#ffffff", fill: true }], { t: [t0, t1], min: 0, max: 100, unit: "%" });
	const ps = SERIES_POWER.map(s => ({ ...s, pts: bucket(rows, s.key, t0, t1, n) }));
	const peak = Math.max(10, ...ps.flatMap(s => s.pts.filter(Boolean).map(p => p[1])));
	draw($("chPow"), ps, { t: [t0, t1], min: 0, max: niceMax(peak), unit: "W" });
	$("histEmpty").style.display = rows.length ? "none" : "block";
	renderTip();
}
function renderTip() {
	const tip = $("chTip");
	if (hoverT == null || !rows.length) { tip.style.display = "none"; return; }
	let best = null; for (const r of rows) if (!best || Math.abs(r.ts - hoverT) < Math.abs(best.ts - hoverT)) best = r;
	if (!best || Math.abs(best.ts - hoverT) > (range === "24h" ? 10 : 30) * 60000) { tip.style.display = "none"; return; }
	const f = v => v == null ? "—" : Math.round(v);
	tip.textContent = `${new Date(best.ts).toLocaleString("pl-PL", { weekday: "short", hour: "2-digit", minute: "2-digit" })}  ·  SoC ${f(best.soc)}%  ·  Solar ${f(best.solarW)} W  ·  AC ${f(best.acW)} W  ·  DC-DC ${f(best.dcdcW)} W  ·  Loads ${f(best.loadsW)} W`;
	tip.style.display = "block";
}
function bindHover(canvas) {
	const move = e => { const g = canvas._geo; if (!g) return; const r = canvas.getBoundingClientRect(); const fx = (e.clientX - r.left - g.L) / g.w; hoverT = fx < 0 || fx > 1 ? null : g.t0 + fx * (g.t1 - g.t0); renderCharts(); };
	canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerdown", move);
	canvas.addEventListener("pointerleave", () => { hoverT = null; renderCharts(); });
}

/* ---------------- energy balance (Wh per local day) ---------------- */
// hours each row stands for: gap to the next row (1-min local rows, 15-min rows backfilled from VRM), capped at 20 min
function withDuration(data) {
	const s = data.slice().sort((a, b) => a.ts - b.ts);
	return s.map((r, i) => ({ r, h: Math.min(20, Math.max(0, ((s[i + 1]?.ts ?? r.ts + 60000) - r.ts) / 60000)) / 60 }));
}
function energy(data, from, to) {
	const e = { solarW: 0, acW: 0, dcdcW: 0, loadsW: 0, chg: 0, dis: 0, minutes: 0 };
	for (const { r, h } of withDuration(data)) {
		if (r.ts < from || r.ts >= to) continue;
		e.minutes += h * 60;
		for (const k of ["solarW", "acW", "dcdcW", "loadsW"]) if (r[k] != null && r[k] >= 0) e[k] += r[k] * h;   // negative = bad sample
		if (r.batW != null) r.batW > 0 ? e.chg += r.batW * h : e.dis -= r.batW * h;
	}
	e.minutes = Math.round(e.minutes);
	e.in = e.solarW + e.acW + e.dcdcW;
	return e;
}
async function renderEnergy() {
	const mid = new Date(); mid.setHours(0, 0, 0, 0);
	const today0 = mid.getTime(), yest0 = today0 - 86400000;
	const data = await loadRange(yest0, Date.now());
	const t = energy(data, today0, Date.now() + 1), y = energy(data, yest0, today0);
	const wh = v => v >= 1000 ? `${(v / 1000).toFixed(2)} kWh` : `${Math.round(v)} Wh`;
	const row = (k, label, a, b) => `<div class="row"><span class="k">${label}</span><span class="val">${wh(a)}</span><span class="val dimv">${wh(b)}</span></div>`;
	$("energyRows").innerHTML =
		`<div class="row hdr"><span class="k"></span><span class="val">Today</span><span class="val dimv">Yesterday</span></div>` +
		row("s", "Solar", t.solarW, y.solarW) + row("a", "AC charger", t.acW, y.acW) + row("d", "DC-DC", t.dcdcW, y.dcdcW) +
		row("i", "Total in", t.in, y.in) + row("l", "DC loads", t.loadsW, y.loadsW) +
		row("n", "Battery net", t.chg - t.dis, y.chg - y.dis);
	$("energyNote").textContent = t.minutes < 60 ? `logging since ${t.minutes} min today — values grow as history fills` : `based on ${Math.round(t.minutes / 60)} h of data (1-min local + 15-min VRM)`;
	return data;
}

/* ---------------- autonomy + solar forecast ---------------- */
function solarWp() {   // panel power from the 3D layout size (m²) × 200 W/m² unless set by the user
	try { const s = localStorage.getItem("vanSolarWp"); if (s) return +s; } catch { /* ignore */ }
	try { const L = JSON.parse(get("merkury", "0", "Ui/Layout") || "{}"); const sz = L.solar?.size; if (sz) return Math.round(sz[0] * sz[2] * 200); } catch { /* ignore */ }
	return 330;
}
let forecast = null, forecastAt = 0;
async function loadForecast() {
	let loc = null; try { loc = JSON.parse(localStorage.getItem("vanLoc") || "null"); } catch { /* ignore */ }
	if (!loc) { forecast = null; return; }
	if (forecast && Date.now() - forecastAt < 3600000) return;
	try {
		const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat.toFixed(2)}&longitude=${loc.lon.toFixed(2)}&hourly=shortwave_radiation&forecast_days=2&timezone=auto`;
		const j = await (await fetch(u)).json();
		forecast = j.hourly.time.map((t, i) => [new Date(t).getTime(), j.hourly.shortwave_radiation[i]]); forecastAt = Date.now();
	} catch { forecast = null; }
}
function renderAutonomy(hist) {
	const S = snapshot(), b = S.capBat;
	const remAh = b != null ? get("battery", b, "Capacity") : null, instAh = b != null ? get("battery", b, "InstalledCapacity") : null;
	const remWh = remAh != null ? remAh * NOMINAL_V : null;
	const day = withDuration(hist.filter(r => r.ts > Date.now() - 86400000 && r.loadsW != null && r.loadsW >= 0));
	const hours = day.reduce((a, x) => a + x.h, 0);
	const avgLoad = hours > 0 ? day.reduce((a, x) => a + x.r.loadsW * x.h, 0) / hours : null;
	const set = (id, t) => $(id).textContent = t;
	set("auRem", remWh != null ? `${Math.round(remAh)} Ah · ${(remWh / 1000).toFixed(2)} kWh` : "—");
	if (S.batW != null && S.batW < -5 && remWh != null) set("auNow", `empty in ${fmtDur(remWh / -S.batW * 3600)} at ${Math.round(-S.batW)} W`);
	else if (S.batW != null && S.batW > 5 && remAh != null && instAh) set("auNow", `full in ${fmtDur((instAh - remAh) * NOMINAL_V / S.batW * 3600)} at ${Math.round(S.batW)} W`);
	else set("auNow", "idle");
	set("auAvg", avgLoad != null && remWh != null ? `${fmtDur(remWh / Math.max(1, avgLoad) * 3600)} at ${Math.round(avgLoad)} W avg (${hours >= 20 ? "24 h" : hours >= 1 ? Math.round(hours) + " h" : Math.round(hours * 60) + " min"} of data)` : "needs history");
	const wp = solarWp();
	set("auWp", `${wp} Wp (est.)`);
	if (!forecast) { set("auToday", "set location"); set("auTomorrow", "—"); return; }
	const mid = new Date(); mid.setHours(0, 0, 0, 0);
	const sum = (a, z) => forecast.filter(([t]) => t >= a && t < z).reduce((s, [, g]) => s + (g || 0), 0) / 1000;   // kWh/m²
	const now = Date.now(), t0 = mid.getTime();
	const restToday = sum(now, t0 + 86400000) * wp * PR, tomorrow = sum(t0 + 86400000, t0 + 2 * 86400000) * wp * PR;
	set("auToday", `${Math.round(restToday)} Wh still to come`); set("auTomorrow", `${Math.round(tomorrow)} Wh`);
}
function bindLocation() {
	$("auLoc").onclick = () => {
		const save = (lat, lon) => { try { localStorage.setItem("vanLoc", JSON.stringify({ lat, lon })); } catch { /* ignore */ } forecast = null; refreshSlow(); };
		const manual = () => { const v = prompt("Location for the solar forecast (lat, lon), e.g. 41.39, 2.17"); if (!v) return; const [a, b] = v.split(",").map(Number); if (isFinite(a) && isFinite(b)) save(a, b); };
		if (navigator.geolocation && isSecureContext) navigator.geolocation.getCurrentPosition(p => save(p.coords.latitude, p.coords.longitude), manual, { timeout: 8000 });
		else manual();
	};
	$("auWpBtn").onclick = () => { const v = prompt("Solar array peak power (Wp)", solarWp()); if (v && +v > 0) { try { localStorage.setItem("vanSolarWp", String(+v)); } catch { /* ignore */ } refreshSlow(); } };
}

/* ---------------- Pi health ---------------- */
function renderSystem() {
	const p = k => get("merkury", "0", "Pi/" + k);
	const avail = p("MemAvailMB"), total = p("MemTotalMB");
	if (avail != null && total) {
		const used = 1 - avail / total;
		$("sysMemBar").style.width = Math.round(used * 100) + "%";
		$("sysMemBar").classList.toggle("warn", avail < 60); $("sysMemBar").classList.toggle("bad", avail < 30);
		$("sysMem").textContent = `${Math.round(avail)} MB free of ${Math.round(total)} MB`;
	}
	const temp = p("CpuTempC"); $("sysTemp").textContent = temp != null ? `${temp.toFixed(1)} °C` : "—";
	$("sysLoad").textContent = p("Load1") != null ? p("Load1").toFixed(2) : "—";
	$("sysUp").textContent = p("UptimeS") != null ? fmtDur(p("UptimeS")) || "<1m" : "—";
	$("sysDisk").textContent = p("DataFreeMB") != null ? `${(p("DataFreeMB") / 1024).toFixed(1)} GB free` : "—";
	let svcs = {}; try { svcs = JSON.parse(p("Services") || "{}"); } catch { /* ignore */ }
	// the service reports only daemons that exist on this system, each with a display name
	$("sysSvc").innerHTML = Object.entries(svcs).map(([k, s]) => `<span class="svc"><span class="dot ${s.up ? "ok" : "bad"}"></span>${s.name || k}</span>`).join("");
}

/* ---------------- wiring ---------------- */
async function refreshSlow() {   // history-based parts: every minute
	const hist = await renderEnergy();
	const t1 = Date.now(); rows = await loadRange(t1 - (range === "24h" ? 86400000 : 7 * 86400000), t1);
	renderCharts();
	await loadForecast();
	renderAutonomy(hist.concat(rows).filter((r, i, a) => a.indexOf(r) === i));
}
export function initInsights() {
	for (const b of document.querySelectorAll("#histRange button")) b.onclick = () => {
		range = b.dataset.r; document.querySelectorAll("#histRange button").forEach(x => x.classList.toggle("on", x === b)); refreshSlow();
	};
	bindHover($("chSoc")); bindHover($("chPow"));
	$("chLegend").innerHTML = SERIES_POWER.map(s => `<span><i style="background:${s.color}${s.dash ? ";opacity:.6" : ""}"></i>${s.name}</span>`).join("");
	bindLocation();
	addEventListener("resize", () => renderCharts());
	refreshSlow(); setInterval(refreshSlow, 60000);
	setInterval(() => { renderSystem(); renderAutonomy(rows); }, 3000);
}
