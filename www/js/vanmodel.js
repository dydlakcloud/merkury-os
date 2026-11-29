// Fiat Ducato L4H3 body, lofted from cross-sections. Profiles were measured from orthographic
// drawings (side / top / front / rear) and scaled by overall length (6.363 m).
// Van frame (meters): x = 0 at REAR bumper -> front, y = up from ground, z = + right side.
import * as THREE from "three";

export const VAN = { length: 6.363, height: 2.637, rearAxle: 1.40, frontAxle: 5.40, wheelR: 0.38, wheelZ: 0.88 };

// ---- measured profiles ----------------------------------------------------------------
const STEP = 0.05;   // x step of TOP / PLAN tables
// roof / windshield / hood height at x (side view top edge)
const TOP = [2.56, 2.60, 2.616, 2.62, 2.627, 2.631, 2.632, 2.632, 2.629, 2.627, 2.624, ...Array(60).fill(2.623),
	2.626, 2.629, 2.631, 2.634, 2.637, 2.637, 2.637, 2.637, 2.634, 2.631, 2.629, 2.629, 2.629, 2.63, 2.627, 2.616,
	2.592, 2.559, 2.517, 2.468, 2.417, 2.366, 2.314, 2.263, 2.211, 2.159, 2.107, 2.062, 2.015, 1.97, 1.927, 1.887,
	1.84, 1.796, 1.757, 1.714, 1.673, 1.628, 1.581, 1.528, 1.48, 1.428, 1.385, 1.353, 1.324, 1.3, 1.284, 1.271,
	1.251, 1.238, 1.211, 1.17, 1.117, 1.022, 0.955, 0.794, 0.605];
// half width at x (top view), mirrors removed
const PLAN = [0.97, 0.991, 0.992, 1.001, 1.008, ...Array(106).fill(1.009),
	1.009, 1.009, 0.995, 0.995, 0.982, 0.982, 0.974, 0.955, 0.942, 0.928, 0.905, 0.889, 0.851, 0.809, 0.761, 0.678, 0.545];
// tumblehome: width factor vs height (rear view), y step 0.05 from 1.20
const TUMBLE0 = 1.20, TUMBLE = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.986, 0.986, 0.986, 0.980, 0.973,
	0.966, 0.960, 0.953, 0.947, 0.940, 0.934, 0.927, 0.913, 0.907, 0.893, 0.880, 0.866, 0.853, 0.834, 0.827];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.max(0, Math.min(1, t));
function table(arr, step, x, x0 = 0) {
	const f = (x - x0) / step, i = Math.max(0, Math.min(arr.length - 2, Math.floor(f)));
	return lerp(arr[i], arr[i + 1], clamp01(f - i));
}
// rear doors lean inward towards the top: rear face runs from (0.03, 0.80) to (0.11, 2.60)
export const yTop = x => Math.min(table(TOP, STEP, x), x < 0.12 ? 0.80 + (x - 0.03) / 0.08 * 1.80 : 9);
export const hwPlan = x => table(PLAN, STEP, x);
const tumble = y => y <= TUMBLE0 ? 1 : table(TUMBLE, 0.05, Math.min(y, 2.6), TUMBLE0);
const ARCH_R = 0.47, ARCH_Y = 0.36;
export function yBot(x) {
	let y = x < 1.0 ? 0.30 : x > 5.8 ? lerp(0.26, 0.22, clamp01((x - 5.8) / 0.3)) : 0.27;   // sill / bumper bottoms (front lip 0.22)
	for (const c of [VAN.rearAxle, VAN.frontAxle]) {
		const d = Math.abs(x - c);
		if (d < ARCH_R) y = Math.max(y, ARCH_Y + Math.sqrt(ARCH_R * ARCH_R - d * d));
	}
	return y;
}
// roof-edge rounding: wide & flat on the cargo roof, tighter on cab and hood
function corner(x) {
	if (x < 4.1) return { rz: 0.46, ry: 0.03 };
	if (x < 4.5) { const t = (x - 4.1) / 0.4; return { rz: lerp(0.46, 0.20, t), ry: lerp(0.03, 0.16, t) }; }
	if (x < 5.75) return { rz: 0.20, ry: 0.16 };
	const t = clamp01((x - 5.75) / 0.3); return { rz: lerp(0.20, 0.30, t), ry: lerp(0.16, 0.10, t) };
}
// half width of the body side surface at (x, y), including roof-edge rounding
export function halfWidth(x, y) {
	const top = yTop(x), { rz, ry } = corner(x);
	let hw = hwPlan(x) * tumble(y);
	const y0 = top - ry;
	if (y > y0) { const u = clamp01((y - y0) / ry); hw -= rz * (1 - Math.sqrt(1 - u * u)); }
	return hw;
}

// ---- 2D zones in side view (x, y) -----------------------------------------------------
const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const SIDE_WINDOW = [[4.22, 1.30], [4.20, 1.92], [4.28, 1.97], [4.93, 1.97], [5.40, 1.29], [5.30, 1.25], [4.32, 1.25]];
const FRONT_BUMPER = [[5.85, 0.30], [5.85, 0.66], [5.95, 0.82], [6.06, 0.96], [6.40, 0.96], [6.40, 0.30]];
const HEADLIGHT = [[5.94, 1.09], [6.06, 1.16], [6.24, 1.12], [6.31, 1.00], [6.06, 0.97], [5.97, 1.00]];
const RUB_STRIP = [[1.93, 0.40], [1.93, 0.52], [4.40, 0.52], [4.47, 0.48], [4.40, 0.40]];
const HANDLE = [[4.26, 1.13], [4.26, 1.29], [4.34, 1.29], [4.34, 1.13]];
const ZONE = { BODY: 0, PLASTIC: 1, GLASS: 2, LIGHT: 3 };
// base surface colour only for the nose (side features get crisp overlay meshes instead)
const NOSE_BUMPER = [[5.90, 0.20], [5.90, 0.62], [6.00, 0.78], [6.10, 0.92], [6.45, 0.92], [6.45, 0.20]];
function sideZone(x, y) {
	if (inPoly(x, y, NOSE_BUMPER)) return ZONE.PLASTIC;
	return ZONE.BODY;
}

// ---- styles -----------------------------------------------------------------------------
export const STYLES = {
	drawing: { zones: [0xd9dcdb, 0x3c3c3c, 0x46494b, 0x6d7073], opacity: 1, edge: 0x555555, edgeOpacity: 0.9, detail: 0x6a6a6a, tire: 0x2a2a2a, rim: 0xbdbdbd, bg: 0xffffff },
	xray:    { zones: [0x2a2a2a, 0x0a0a0a, 0x050505, 0x9a9a9a], opacity: 0.30, edge: 0xffffff, edgeOpacity: 0.9, detail: 0xffffff, detailOpacity: 0.6, tire: 0x080808, rim: 0xffffff, bg: 0x000000, edgeAngle: 18 },
};

// ---- builder -----------------------------------------------------------------------------
export function buildVan(styleName = "xray") {
	const st = STYLES[styleName], group = new THREE.Group();
	const zoneColors = st.zones.map(c => new THREE.Color(c));
	const surfMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.6, side: THREE.DoubleSide,
		transparent: st.opacity < 1, opacity: st.opacity, depthWrite: st.opacity >= 1, flatShading: false });
	const edgeMat = new THREE.LineBasicMaterial({ color: st.edge, transparent: true, opacity: st.edgeOpacity });
	const dark0 = () => new THREE.MeshStandardMaterial({ color: st.zones[1], roughness: 0.7 });
	const detailMat = new THREE.LineBasicMaterial({ color: st.detail, transparent: st.detailOpacity != null, opacity: st.detailOpacity ?? 1 });

	// --- body loft ---
	const X0 = 0.035, X1 = VAN.length, NX = 254;
	const NS = 44, NC = 10, NR = 14, NB = 8;   // side, corner, roof (half), bottom samples
	// side rows sit at the SAME absolute heights in every station (clamped to that station's bottom/top);
	// proportional rows drift where the bottom rises over the wheel arches and twist the mesh into false creases
	const LEVELS = Array.from({ length: NS }, (_, k) => k === 0 ? 0 : 0.18 + (2.64 - 0.18) * k / (NS - 1));
	const ring = [];   // per station: array of [y, z, zone]
	const xs = [];
	for (let i = 0; i < NX; i++) {
		const x = X0 + (X1 - X0) * i / (NX - 1); xs.push(x);
		const top = yTop(x), bot = yBot(x), { rz, ry } = corner(x), pts = [];
		const yc = Math.max(bot + 0.01, top - ry);
		const right = [];
		for (let k = 0; k < NS; k++) { const y = Math.min(yc, Math.max(bot, LEVELS[k])); right.push([y, halfWidth(x, y)]); }
		for (let k = 0; k <= NC; k++) {   // corner: ellipse quarter
			const a = (k / NC) * Math.PI / 2, y = yc + (top - yc) * Math.sin(a);
			const hwBase = hwPlan(x) * tumble(yc), z = hwBase - rz + rz * Math.cos(a);
			right.push([y, z]);
		}
		const zTop = right[right.length - 1][1];
		for (let k = 1; k < NR; k++) right.push([top, zTop * (1 - k / NR)]);   // roof to center
		// assemble ring: right side up, roof to center, mirrored left, bottom across
		for (const [y, z] of right) pts.push([y, z]);
		for (let k = right.length - 1; k >= 0; k--) { const [y, z] = right[k]; pts.push([y, -z]); }
		for (let k = 1; k < NB; k++) { const z = lerp(-right[0][1], right[0][1], k / NB); pts.push([bot, z]); }
		ring.push(pts);
	}
	const M = ring[0].length, pos = [], col = [], idx = [];
	for (let i = 0; i < NX; i++) for (let j = 0; j < M; j++) {
		const [y, z] = ring[i][j], x = xs[i];
		pos.push(x, y, z);
		let zone = sideZone(x, y);
		if (x > 6.25 && y > 0.62 && y < 0.95 && Math.abs(z) < 0.52) zone = ZONE.PLASTIC;                    // grille
		if (x > 6.15 && y > 0.96 && y < 1.13 && Math.abs(z) > 0.42) zone = ZONE.LIGHT;                       // headlight front face
		const c = zoneColors[zone]; col.push(c.r, c.g, c.b);
	}
	for (let i = 0; i < NX - 1; i++) for (let j = 0; j < M; j++) {
		const a = i * M + j, b = i * M + (j + 1) % M, c = (i + 1) * M + j, d = (i + 1) * M + (j + 1) % M;
		idx.push(a, c, b, b, c, d);
	}
	// end caps
	const cap = (i, flip) => {
		const contour = ring[i].map(([y, z]) => new THREE.Vector2(z, y));
		const tris = THREE.ShapeUtils.triangulateShape(contour, []);
		for (const t of tris) flip ? idx.push(i * M + t[0], i * M + t[2], i * M + t[1]) : idx.push(i * M + t[0], i * M + t[1], i * M + t[2]);
	};
	cap(0, false); cap(NX - 1, true);
	const body = new THREE.BufferGeometry();
	body.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
	body.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
	body.setIndex(idx); body.computeVertexNormals();
	const bodyMesh = new THREE.Mesh(body, surfMat); bodyMesh.name = "body";
	group.add(bodyMesh, new THREE.LineSegments(new THREE.EdgesGeometry(body, st.edgeAngle ?? 32), edgeMat));

	// --- crisp overlay panels conforming to the body (glass, plastics, lights) ---
	const overlayMat = zone => new THREE.MeshStandardMaterial({ color: st.zones[zone], roughness: zone === ZONE.GLASS ? 0.15 : 0.8, metalness: zone === ZONE.GLASS ? 0.5 : 0,
		side: THREE.DoubleSide, transparent: st.opacity < 1, opacity: st.opacity < 1 ? Math.min(1, st.opacity * 2.2) : 1, depthWrite: st.opacity >= 1,
		polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
	const densify = (P, step = 0.02) => { const out = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); } return out; };
	// polygon (u, v) -> fine grid clipped to the polygon (cells snapped to the edge), each vertex placed on the body
	function gridPanel(P, place, zone, cell = 0.012) {
		const us = P.map(p => p[0]), vs = P.map(p => p[1]);
		const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
		const nu = Math.ceil((u1 - u0) / cell), nv = Math.ceil((v1 - v0) / cell), pos = [];
		const pt = (u, v) => place(u, v);
		for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
			const ua = u0 + i * cell, ub = ua + cell, va = v0 + j * cell, vb = va + cell;
			if (!inPoly((ua + ub) / 2, (va + vb) / 2, P)) continue;
			const a = pt(ua, va), b = pt(ub, va), c = pt(ub, vb), d = pt(ua, vb);
			pos.push(...a, ...b, ...c, ...a, ...c, ...d);
		}
		const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
		group.add(new THREE.Mesh(g, overlayMat(zone)));
	}
	// crisp-edged panel: triangulate the polygon, split triangles until edges < maxEdge, then place on the body
	function tessPanel(P, place, zone, maxEdge = 0.03) {
		const contour = densify(P, maxEdge).map(([u, v]) => new THREE.Vector2(u, v));
		let tris = THREE.ShapeUtils.triangulateShape(contour, []).map(t => t.map(i => [contour[i].x, contour[i].y]));
		const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		for (let pass = 0; pass < 6; pass++) {
			const next = []; let split = false;
			for (const [a, b, c] of tris) {
				if (Math.max(len(a, b), len(b, c), len(c, a)) <= maxEdge) { next.push([a, b, c]); continue; }
				const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); split = true;
				next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
			}
			tris = next; if (!split) break;
		}
		const pos = []; for (const t of tris) for (const [u, v] of t) pos.push(...place(u, v));
		const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
		group.add(new THREE.Mesh(g, overlayMat(zone)));
	}
	const sidePanel = (P, zone, side, off = 0.006) => tessPanel(P, (x, y) => [x, y, side * (halfWidth(x, y) + off)], zone);
	const topPanel = (P, zone, off = 0.006) => tessPanel(P, (x, z) => [x, yTop(x) + off, z], zone);
	const SIDE_BUMPER = [[5.85, 0.27], [5.85, 0.64], [5.95, 0.80], [6.06, 0.95], [6.34, 0.95], [6.34, 0.27]];
	for (const s of [-1, 1]) {
		sidePanel(SIDE_WINDOW, ZONE.GLASS, s);
		sidePanel(SIDE_BUMPER, ZONE.PLASTIC, s);
		sidePanel(RUB_STRIP, ZONE.PLASTIC, s);
		sidePanel(HANDLE, ZONE.PLASTIC, s, 0.012);
		sidePanel(HEADLIGHT, ZONE.LIGHT, s, 0.008);
	}
	// windshield edge seen from the side: dark band along the A-pillar (follows the top line)
	{
		const P = [], xa = 4.98, xb = 5.82;
		for (let k = 0; k <= 16; k++) { const x = lerp(xa, xb, k / 16); P.push([x, yTop(x) - 0.004]); }
		for (let k = 16; k >= 0; k--) { const x = lerp(xa, xb, k / 16); P.push([x, yTop(x) - 0.13]); }
		// placed on the un-rounded side plane so it reads as a band from the side (like the drawing)
		for (const s of [-1, 1]) tessPanel(P, (x, y) => [x, y, s * (hwPlan(x) * tumble(y) + 0.004)], ZONE.GLASS);
	}
	// windshield: between roof fairing and hood, inside the A-pillars
	{
		const P = [], xa = 5.02, xb = 5.79, inner = x => hwPlan(x) * tumble(yTop(x)) - corner(x).rz - 0.004;
		for (let k = 0; k <= 12; k++) { const x = lerp(xa, xb, k / 12); P.push([x, inner(x)]); }
		for (let k = 12; k >= 0; k--) { const x = lerp(xa, xb, k / 12); P.push([x, -inner(x)]); }
		topPanel(P, ZONE.GLASS);
	}

	// --- detail lines projected onto the side surfaces ---
	const onSide = (pts, side) => pts.map(([x, y]) => new THREE.Vector3(x, y, side * (halfWidth(x, y) + 0.004)));
	const line = (pts, mat = detailMat) => group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
	const poly = (P, n = 6) => { const out = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; for (let k = 0; k < n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); } out.push(P[0]); return out; };
	const seg = (a, b, n = 40) => Array.from({ length: n + 1 }, (_, k) => [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
	for (const s of [-1, 1]) {
		line(onSide(poly(SIDE_WINDOW, 8), s));
		line(onSide(poly(HEADLIGHT, 6), s));
		line(onSide(poly(RUB_STRIP, 10), s));
		line(onSide(seg([4.12, 0.42], [4.20, 1.97]), s));                       // front door rear edge
		line(onSide(seg([4.96, 1.27], [4.96, 1.95], 12).map(([x, y]) => [x, y]), s));   // window divider
		line(onSide(seg([4.20, 1.97], [5.02, 1.97], 20), s));                   // beltline to A-pillar
		line(onSide(seg([0.14, 1.00], [4.12, 1.00], 60), s));                   // lower crease
		line(onSide(seg([0.20, 2.36], [4.05, 2.36], 60), s));                   // upper roof line
		line(onSide(poly([[0.24, 1.25], [3.95, 1.25], [3.95, 1.98], [0.24, 1.98]], 30), s));   // side panel recess
		line(onSide(seg([0.40, 0.78], [0.40, 2.55], 30), s));                   // rear corner seam
		line(onSide(seg([2.88, 0.36], [2.88, 2.40], 30), s));                   // panel joint / sliding door rear
		const arch = (c, r) => Array.from({ length: 31 }, (_, k) => { const a = Math.PI * (k / 30); return [c + r * Math.cos(a), ARCH_Y - 0.06 + r * Math.sin(a)]; });
		for (const r of [0.54, 0.60]) { line(onSide(arch(VAN.rearAxle, r), s)); line(onSide(arch(VAN.frontAxle, r), s)); }   // arch flare lips
		line(onSide(seg([4.04, 0.55], [4.04, 2.38], 30), s));                   // B-pillar / cargo panel front edge
	}
	line(onSide(poly([[2.88, 0.40], [2.88, 1.98], [4.10, 1.98], [4.10, 0.40]], 20), 1));   // sliding door (right)
	// rear face: door split, door outline, plate
	// rear face follows the inward lean (x grows with height)
	const rearX = y => Math.max(0.03, 0.03 + (y - 0.80) / 1.80 * 0.08) - 0.004, RF = (z, y) => new THREE.Vector3(rearX(y), y, z);
	line([RF(0, 0.60), RF(0, 2.55)]);
	line([RF(-0.80, 0.60), RF(-0.80, 2.50), RF(0.80, 2.50), RF(0.80, 0.60)]);
	line([RF(-0.80, 2.28), RF(0.80, 2.28)]); line([RF(-0.80, 0.86), RF(0.80, 0.86)]);   // door creases
	{   // licence plate + handle
		const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), new THREE.MeshBasicMaterial({ color: styleName === "xray" ? 0x333333 : 0xffffff, side: THREE.DoubleSide }));
		plate.rotation.y = Math.PI / 2; plate.position.set(rearX(0.70) - 0.006, 0.70, -0.22); group.add(plate);
		group.add(new THREE.LineSegments(new THREE.EdgesGeometry(plate.geometry), detailMat).rotateY(Math.PI / 2).translateZ(-rearX(0.70) + 0.008).translateY(0.70).translateX(0.22));
		const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.07), dark0()); handle.position.set(rearX(1.12) - 0.01, 1.12, 0.10); group.add(handle);
	}
	// roof ribs
	// high-roof front fairing: two recessed panels (lines on the sloped top surface)
	const onTop = pts => pts.map(([x, z]) => new THREE.Vector3(x, yTop(x) + 0.004, z));
	for (const s of [-1, 1]) {
		const P = [[4.36, s * 0.10], [4.36, s * 0.60], [4.84, s * 0.56], [4.84, s * 0.12]];
		line(onTop(poly(P, 12)));
	}
	// front: grille bars + licence plate
	const fx = X1 + 0.004;
	for (const y of [0.84, 0.89]) line([new THREE.Vector3(fx - 0.02, y, -0.42), new THREE.Vector3(fx - 0.02, y, 0.42)], new THREE.LineBasicMaterial({ color: styleName === "xray" ? 0xffffff : 0xb8b8b8 }));
	{
		const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), new THREE.MeshBasicMaterial({ color: styleName === "xray" ? 0x333333 : 0xffffff, side: THREE.DoubleSide }));
		plate.rotation.y = Math.PI / 2; plate.position.set(fx, 0.52, 0); group.add(plate);
	}
	// roof: two bays of longitudinal ribs + skylight frame near the front
	for (const [xa, xb] of [[0.30, 2.15], [2.25, 4.05]]) for (let k = 0; k < 10; k++) {
		const z = -0.585 + k * 0.13; line([new THREE.Vector3(xa, 2.626, z), new THREE.Vector3(xb, 2.626, z)]);
	}
	line([[3.55, -0.25], [4.00, -0.25], [4.00, 0.25], [3.55, 0.25], [3.55, -0.25]].map(([x, z]) => new THREE.Vector3(x, 2.627, z)));

	// --- rear bumper: low centre bar + tall corner caps that run forward to the rear arches (dark) ---
	{
		const bumperMat = new THREE.MeshStandardMaterial({ color: st.zones[1], roughness: 0.8, transparent: st.opacity < 1, opacity: Math.max(st.opacity, 0.6) });
		const ext = (pts, depth, z0) => {
			const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
			g.translate(0, 0, z0);
			group.add(new THREE.Mesh(g, bumperMat), new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), edgeMat));
		};
		ext([[0.0, 0.30], [0.0, 0.55], [0.04, 0.59], [0.30, 0.59], [0.30, 0.30]], 1.70, -0.85);                       // centre bar
		for (const s of [-1, 1]) ext([[0.0, 0.30], [0.0, 0.70], [0.06, 0.77], [0.95, 0.77], [0.98, 0.30]], 0.17, s > 0 ? 0.855 : -1.025);   // corner caps
	}
	// --- tail lights (tall, on the rear corners) + third brake light ---
	const red = new THREE.MeshBasicMaterial({ color: 0xd8282b });
	for (const s of [-1, 1]) {
		const g = new THREE.BoxGeometry(0.06, 0.58, 0.12); const m = new THREE.Mesh(g, red);
		m.position.set(0.045, 1.16, s * 0.935); group.add(m);
	}
	{ const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.40), red); m.position.set(0.06, 2.58, 0); group.add(m); }
	// --- mirrors ---
	const dark = new THREE.MeshStandardMaterial({ color: st.zones[1], roughness: 0.7 });
	const amber = new THREE.MeshBasicMaterial({ color: 0xf0a030 });
	for (const s of [-1, 1]) {   // mirror housing out to |z| 1.27, just below the window front corner
		const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.16), dark); arm.position.set(5.24, 1.30, s * 1.04); group.add(arm);
		const g = new THREE.BoxGeometry(0.11, 0.48, 0.19); const h = new THREE.Mesh(g, dark); h.position.set(5.19, 1.38, s * 1.175);
		group.add(h, new THREE.LineSegments(new THREE.EdgesGeometry(g), edgeMat).translateX(5.19).translateY(1.38).translateZ(s * 1.175));
		const ind = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.10, 0.01), amber); ind.position.set(5.22, 1.36, s * 1.272); group.add(ind);
	}
	// --- wheels: rounded tire (lathe) + 5-spoke rim ---
	const tireProfile = [];
	const R = VAN.wheelR, Wd = 0.215;
	for (let k = 0; k <= 12; k++) { const a = -Math.PI / 2 + Math.PI * k / 12; tireProfile.push(new THREE.Vector2(R - 0.035 + 0.035 * Math.cos(a), Wd / 2 * Math.sin(a))); }
	tireProfile.unshift(new THREE.Vector2(0.25, -Wd / 2)); tireProfile.push(new THREE.Vector2(0.25, Wd / 2));
	const tireG = new THREE.LatheGeometry(tireProfile, 48); tireG.rotateX(Math.PI / 2);
	const rimShape = new THREE.Shape(); rimShape.absarc(0, 0, 0.245, 0, Math.PI * 2);
	for (let k = 0; k < 10; k++) {   // 5 double spokes -> 10 windows, alternating narrow/wide
		const a0 = k * Math.PI / 5 + (k % 2 ? 0.07 : 0.16), a1 = (k + 1) * Math.PI / 5 - (k % 2 ? 0.16 : 0.07), h = new THREE.Path();
		h.absarc(0, 0, 0.215, a0, a1, false); h.absarc(0, 0, 0.085, a1, a0, true); rimShape.holes.push(h);
	}
	const rimG = new THREE.ExtrudeGeometry(rimShape, { depth: 0.02, bevelEnabled: false, curveSegments: 24 });
	const tireMat = new THREE.MeshStandardMaterial({ color: st.tire, roughness: 0.95 });
	// dark wheelhouse liners fill the arch openings (seen as dark wells in the drawing)
	const well = new THREE.Shape(); well.absarc(0, 0, ARCH_R, 0, Math.PI, false); well.lineTo(ARCH_R, 0);
	const wellG = new THREE.ShapeGeometry(well, 24);
	const wellMat = new THREE.MeshBasicMaterial({ color: st.tire, side: THREE.DoubleSide, transparent: st.opacity < 1, opacity: Math.max(st.opacity, 0.5) });
	const hubG = new THREE.CircleGeometry(0.24, 32);
	for (const x of [VAN.rearAxle, VAN.frontAxle]) for (const s of [-1, 1]) {
		const wm = new THREE.Mesh(wellG, wellMat); wm.position.set(x, ARCH_Y - 0.06, s * 0.78); group.add(wm);
		const hub = new THREE.Mesh(hubG, tireMat); hub.position.set(x, VAN.wheelR, s * (VAN.wheelZ + 0.05)); group.add(hub);
	}
	const rimMat = new THREE.MeshStandardMaterial({ color: st.rim, metalness: 0.6, roughness: 0.35, transparent: styleName === "xray", opacity: styleName === "xray" ? 0.7 : 1 });
	for (const x of [VAN.rearAxle, VAN.frontAxle]) for (const s of [-1, 1]) {
		const t = new THREE.Mesh(tireG, tireMat); t.position.set(x, R, s * VAN.wheelZ); group.add(t);
		const r = new THREE.Mesh(rimG, rimMat); r.position.set(x, R, s * (VAN.wheelZ + Wd / 2 - 0.03)); if (s < 0) r.rotateY(Math.PI); group.add(r);
		if (styleName === "xray") { const e = new THREE.LineSegments(new THREE.EdgesGeometry(rimG, 20), edgeMat); e.position.copy(r.position); e.rotation.copy(r.rotation); group.add(e); }
	}
	return group;
}
