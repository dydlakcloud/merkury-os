// Live data from Venus OS over MQTT (websocket), shared by all views. Read-only.
"use strict";

/* ================= minimal MQTT 3.1.1 over WebSocket (QoS 0) ================= */
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const varint = n => { const o = []; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; o.push(d); } while (n); return o; };
const pkt = (h, body) => new Uint8Array([h, ...varint(body.length), ...body]);

class Mqtt {
	constructor(url, handlers) { this.url = url; this.h = handlers; this.buf = new Uint8Array(0); this.pid = 1; this.connect(); }
	connect() {
		const ws = this.ws = new WebSocket(this.url, ["mqtt"]);
		ws.binaryType = "arraybuffer";
		ws.onopen = () => ws.send(pkt(0x10, [...str("MQTT"), 4, 0x02, 0, 60, ...str("ui-" + Math.random().toString(16).slice(2, 10))]));
		ws.onmessage = e => this.feed(new Uint8Array(e.data));
		ws.onclose = () => { clearInterval(this.ping); this.h.state(false); setTimeout(() => this.connect(), 2500); };
		ws.onerror = () => ws.close();
	}
	feed(chunk) {
		const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
		for (;;) {
			const B = this.buf; if (B.length < 2) return;
			let len = 0, mul = 1, i = 1, byte;
			do { if (i >= B.length) return; byte = B[i++]; len += (byte & 127) * mul; mul *= 128; } while (byte & 128);
			if (B.length < i + len) return;
			const type = B[0] >> 4, body = B.subarray(i, i + len);
			if (type === 2) { this.h.state(true); this.ping = setInterval(() => this.ws.send(new Uint8Array([0xC0, 0])), 30000); this.h.connected(); }
			else if (type === 3) {
				const tl = (body[0] << 8) | body[1], qos = (B[0] >> 1) & 3, p = 2 + tl + (qos ? 2 : 0);
				this.h.message(dec.decode(body.subarray(2, 2 + tl)), dec.decode(body.subarray(p)));
			}
			this.buf = this.buf.slice(i + len);
		}
	}
	sub(topics) { const id = this.pid++; this.ws.send(pkt(0x82, [id >> 8, id & 255, ...topics.flatMap(t => [...str(t), 0])])); }
	pub(topic, payload) { this.ws.send(pkt(0x30, [...str(topic), ...enc.encode(payload)])); }
}

/* ================= data store ================= */
export const D = {};           // D[service][instance][path] = value
export const get = (svc, inst, path) => D[svc]?.[inst]?.[path];
export const insts = svc => Object.keys(D[svc] || {});
export const sum = (svc, path) => insts(svc).reduce((a, k) => a + (Number(get(svc, k, path)) || 0), 0);

// onLink(bool): websocket up/down; onFirstData(): first system values arrived
export function startLive({ onLink = () => {}, onFirstData = () => {} } = {}) {
	let portal = null, gotData = false, keepTimer = null;
	const host = new URLSearchParams(location.search).get("host") || location.host;   // ?host=... for local testing
	const proto = location.protocol === "https:" ? "wss" : "ws";   // https pages (Cloudflare tunnel) may not open plain ws://
	const mqtt = new Mqtt(`${proto}://${host}/websocket-mqtt`, {
		state: onLink,
		connected: () => mqtt.sub(["N/+/system/0/Serial"]),
		message: (topic, payload) => {
			const p = topic.split("/");                     // N/<portal>/<svc>/<inst>/<path...>
			let v; try { v = JSON.parse(payload).value; } catch { return; }
			if (p[2] === "system" && p[4] === "Serial" && !portal) { portal = p[1]; subscribeAll(); }
			((D[p[2]] ??= {})[p[3]] ??= {})[p.slice(4).join("/")] = v;
			if (!gotData && p[2] === "system" && p[4] === "Dc") { gotData = true; onFirstData(); }
		},
	});
	function subscribeAll() {
		const n = s => `N/${portal}/${s}`;
		mqtt.sub([n("system/0/Dc/#"), n("system/0/SystemState/State"), n("battery/+/Soc"), n("battery/+/Voltages/#"),
			n("battery/+/System/#"), n("battery/+/ProductName"), n("battery/+/Info/ChargeMode"), n("battery/+/Capacity"),
			n("battery/+/InstalledCapacity"), n("battery/+/History/ChargeCycles"), n("battery/+/TimeToGo"), n("battery/+/ConsumedAmphours"),
			n("charger/+/#"), n("dcdc/+/#"), n("solarcharger/+/Yield/Power"), n("solarcharger/+/State"),
			n("solarcharger/+/Pv/V"), n("solarcharger/+/History/Daily/0/Yield"), n("tank/+/#"), n("merkury/0/#"),
			n("system/0/Ac/Consumption/#"), n("vebus/+/ProductName"), n("vebus/+/State"), n("inverter/+/ProductName"), n("inverter/+/State"),
			n("inverter/+/Ac/Out/L1/P"), n("alternator/+/ProductName"), n("temperature/+/Temperature"), n("temperature/+/TemperatureType"),
			n("temperature/+/CustomName")]);
		// Venus only publishes while keepalives arrive; first one requests a full republish
		mqtt.pub(`R/${portal}/keepalive`, "");
		clearInterval(keepTimer);
		keepTimer = setInterval(() => mqtt.pub(`R/${portal}/keepalive`, '{"keepalive-options":["suppress-republish"]}'), 30000);
	}
	return {
		// write a writable D-Bus path through Venus' MQTT bridge (W/<portal>/<svc>/<inst>/<path>)
		write(svc, inst, path, value) {
			if (!portal || mqtt.ws.readyState !== WebSocket.OPEN) return false;
			mqtt.pub(`W/${portal}/${svc}/${inst}/${path}`, JSON.stringify({ value }));
			return true;
		},
	};
}

/* ================= shared formatting ================= */
// Pi clock is UTC; show times in the viewer's local time
export const localTs = s => s.replace(/(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?)/g, (_, d, t) => {
	const dt = new Date(`${d}T${t.length === 5 ? t + ":00" : t}Z`);
	return dt.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" }) + " " + dt.toLocaleTimeString("pl-PL", { hour12: false });
});
export const NEXT = { "teraz (podniesione napięcie ładowania)": "active now", "jeszcze nie": "never", "wyłączony": "off" };
export const fmtDur = s => { if (!s || s < 0) return ""; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`; };
export const CHG = { 0: "Off", 1: "Low power", 2: "Fault", 3: "Bulk", 4: "Absorption", 5: "Float", 6: "Storage", 7: "Equalize", 11: "Power supply", 245: "Starting", 247: "Equalize", 252: "Ext. control" };
// vebus (MultiPlus/Quattro) states that differ from the charger ones
export const VEBUS = { ...CHG, 8: "Passthru", 9: "Inverting", 10: "Assisting" };
export const TEMP_TYPE = { 0: "Battery", 1: "Fridge", 2: "Temperature", 3: "Room", 4: "Outdoor", 5: "Water heater", 6: "Freezer" };
export const FLUID = { 0: "Fuel", 1: "Fresh water", 2: "Waste water", 3: "Live well", 4: "Oil", 5: "Black water", 6: "Gasoline", 7: "Diesel", 8: "LPG", 9: "LNG", 10: "Hydraulic oil", 11: "Raw water" };

/* ================= derived system snapshot (same numbers in every view) ================= */
export function snapshot() {
	const sys = p => get("system", "0", p);
	const bats = insts("battery");
	const bms = bats.find(k => get("battery", k, "Voltages/Cell1") != null);
	const bmv = bats.find(k => /BMV|SmartShunt/i.test(get("battery", k, "ProductName") || ""));
	// battery with a capacity figure: per-cell BMS first, then any BMS/monitor that reports one (Lynx, Pylontech, ...)
	const capBat = bms ?? bats.find(k => get("battery", k, "InstalledCapacity") != null);
	const acPh = [1, 2, 3].map(n => sys(`Ac/Consumption/L${n}/Power`)).filter(v => v != null);
	return {
		solarW: sys("Dc/Pv/Power") ?? 0, acW: sys("Dc/Charger/Power") ?? 0, dcdcW: sum("dcdc", "Dc/0/Power"),
		loadsW: sys("Dc/System/Power") ?? 0, batW: sys("Dc/Battery/Power"), soc: sys("Dc/Battery/Soc"),
		v: sys("Dc/Battery/Voltage"), i: sys("Dc/Battery/Current"), t: sys("Dc/Battery/Temperature"),
		ttg: sys("Dc/Battery/TimeToGo"), loadsA: sys("Dc/System/Current"), bms, bmv, capBat,
		loadsRaw: sys("Dc/System/Power"),   // null when "Has DC system" is off: unknown, not zero
		vebusW: sys("Dc/Vebus/Power"), altW: sys("Dc/Alternator/Power"), acLoadW: acPh.length ? acPh.reduce((a, b) => a + b, 0) : null,
	};
}
