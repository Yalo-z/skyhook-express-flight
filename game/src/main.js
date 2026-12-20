// Skyhook Express — a chase-view seaplane cargo run over a miniature
// Mediterranean. Hook balloon crates onto your tow chain, ride the air
// currents, dodge thunderheads, and whip-drop the whole chain into the
// harbour ring. Keyboard + mouse, zero assets, zero network.
"use strict";

const W = 1280, H = 720, HORIZON = 302, PANEL_Y = 720; // sea runs to the bottom edge; instruments float
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = W; canvas.height = H;
const statusEl = document.getElementById("status");
const params = new URLSearchParams((globalThis.location && location.search) || "");
const SHOT = params.get("shot");

// ---------- deterministic rng ----------
let seed = (parseInt(params.get("seed") || "7", 10) || 7) >>> 0;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- palette ----------
const C = {
  ink: "#12242e", cream: "#fff6e3", amber: "#ffb84d", coral: "#ff5a3c",
  red: "#d92b20", redDk: "#8f160e", teal: "#0e7c86", sea: "#0a5e73",
  gold: "#ffd166", mint: "#7bf1c8", panel: "#10222c", panelEdge: "#2b4a58",
  hud: "#b8ffe9", hudDim: "rgba(184,255,233,0.55)",
};
const CRATE_COLS = ["#ff5a3c", "#ffb84d", "#2ec4b6", "#4361ee", "#f72585", "#ffd166"];

// ---------- state ----------
const S = {
  mode: "title", t: 0, dist: 0,
  px: 0, py: 0, bank: 0, pitch: 0, // plane offset -1..1, attitude
  spd: 142, alt: 210, hdg: 74, throttle: 0.62,
  chain: [], flying: [], splashes: [], sparks: [],
  score: 0, combo: 1, bestCombo: 1, delivered: 0, hooked: 0, timeLeft: 90,
  ringZ: 0.62, ringX: 0.12, ringAlt: 120, msg: "", msgT: 0,
  whipCharge: 0.72, shake: 0, flash: 0, muted: false, logGrade: "",
  balloons: [], storms: [], currents: [], islands: [], clouds: [], gulls: [], gates: [], gatesHit: 0,
};
function resetWorld() {
  seed = 7;
  S.islands = [];
  for (let i = 0; i < 9; i++)
    S.islands.push({ x: rr(-1.5, 1.5), z: 0.12 + i * 0.085 + rr(0, 0.04), s: rr(0.6, 1.5), hue: i % 3, town: rnd() > 0.4, light: rnd() > 0.72, seed: 100 + i * 137 });
  S.clouds = [];
  for (let i = 0; i < 11; i++)
    S.clouds.push({ x: (i % 2 ? 1 : -1) * rr(0.55, 1.25), y: rr(0.15, 0.85), z: rr(0.25, 1), s: rr(0.5, 1.15), warm: rnd() });
  S.balloons = [];
  for (let i = 0; i < 7; i++)
    S.balloons.push({ x: rr(-0.75, 0.75), alt: rr(60, 340), z: 0.25 + i * 0.13, col: CRATE_COLS[i % 6], got: false, bob: rr(0, 6) });
  S.storms = [{ x: 0.78, alt: 300, z: 0.55 }, { x: -0.85, alt: 180, z: 0.9 }];
  S.currents = [{ x: -0.45, alt: 150, z: 0.4 }, { x: 0.35, alt: 260, z: 0.78 }];
  S.gates = [{ x: 0.16, alt: 235, z: 0.50, hit: false }, { x: -0.38, alt: 165, z: 0.86, hit: false }];
  S.gulls = [];
  for (let i = 0; i < 9; i++) S.gulls.push({ x: rr(-1, 1), y: rr(0.05, 0.5), z: rr(0.2, 1), ph: rr(0, 6) });
}
resetWorld();

// projection: z 0 = at camera, 1 = horizon. x -1..1 lateral, alt feet.
function proj(x, alt, z) {
  const zz = clamp(z, 0.02, 1);
  const sc = 1 / (0.12 + zz * 1.55);
  const sx = W / 2 + (x - S.px * 0.55) * 560 * sc * zz * 2.2;
  const sy = HORIZON + (150 - alt) * 0.62 * sc * zz + zz * 190 - S.py * 26;
  return { x: sx, y: sy, s: sc * zz };
}
function seaY(z) { return HORIZON + Math.pow(z, 1.7) * (PANEL_Y - HORIZON + 60); }

// ---------- tiny drawing helpers ----------
function poly(pts, fill, stroke, lw) {
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
}
function ell(x, y, rx, ry, fill, alpha) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2);
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = fill; ctx.fill(); ctx.globalAlpha = 1;
}
function circ(x, y, r, fill, alpha) { ell(x, y, r, r, fill, alpha); }
function line(x1, y1, x2, y2, col, lw, alpha) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = col; ctx.lineWidth = lw || 2;
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.stroke(); ctx.globalAlpha = 1;
}
function text(str, x, y, size, col, align, weight, alpha) {
  ctx.font = (weight === "normal" ? "" : (weight || "bold") + " ") + size + "px 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif";
  ctx.textAlign = align || "left"; ctx.textBaseline = "middle";
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.fillStyle = col; ctx.fillText(str, x, y); ctx.globalAlpha = 1;
}
function rrect(x, y, w, h, r, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
}
function tag(str, x, y, size, col) { // world label on a dark pill, clamped on-screen
  const w = str.length * size * 0.64 + 16;
  x = clamp(x, Math.max(w / 2 + 6, y > 120 ? 188 : 0), Math.min(W - w / 2 - 6, y > 120 ? W - 188 : W));
  rrect(x - w / 2, y - size * 0.78, w, size * 1.56, size * 0.5, "rgba(8,26,38,0.62)", "rgba(184,255,233,0.35)", 1);
  text(str, x, y + 1, size, col, "center");
}
function grad(x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(s => g.addColorStop(s[0], s[1]));
  return g;
}

// ---------- scenery ----------
function drawSky() {
  ctx.fillStyle = grad(0, 0, 0, HORIZON + 30, [[0, "#123a8f"], [0.38, "#3d5bd6"], [0.66, "#b83a8c"], [0.88, "#ff7a3c"], [1, "#ffc93c"]]);
  ctx.fillRect(0, 0, W, HORIZON + 30);
  // sun low right + halo
  const sx = 1015 - S.px * 40, sy = 238;
  for (let i = 5; i > 0; i--) circ(sx, sy, 34 + i * 26, "#ffcf87", 0.05 + (5 - i) * 0.03);
  circ(sx, sy, 36, "#fff3c4"); circ(sx, sy, 29, "#ffe9a8");
  // sunset cloud bands, warm underlit
  [[150, 66, 300, "#f7a8b8"], [880, 52, 360, "#f9b8a0"], [430, 104, 260, "#e88ca0"],
   [1080, 128, 300, "#f7a8b8"], [90, 150, 240, "#d98cb0"], [640, 40, 280, "#a8c8e8"]].forEach(b => {
    const bx = b[0] - S.px * 24;
    ell(bx, b[1], b[2] / 2, 13, b[3], 0.34); ell(bx - b[2] * 0.22, b[1] + 8, b[2] / 3, 9, "#ffd9b0", 0.30);
    ell(bx + b[2] * 0.2, b[1] - 7, b[2] / 3.4, 10, "#ffffff", 0.28);
  });
  // distant mountain silhouettes
  ctx.fillStyle = "rgba(70,90,140,0.55)";
  ctx.beginPath(); ctx.moveTo(0, HORIZON);
  const peaks = [46, 92, 58, 118, 74, 40, 96, 64, 110, 52, 84, 44];
  peaks.forEach((p, i) => { ctx.lineTo(i * (W / 11) + 40, HORIZON - p); ctx.lineTo((i + 1) * (W / 11), HORIZON - p * 0.35); });
  ctx.lineTo(W, HORIZON); ctx.closePath(); ctx.fill();
  // gulls
  S.gulls.forEach(g => {
    const p = proj(g.x, 320 + g.y * 160, g.z), s = 7 * p.s + 3, fl = Math.sin(S.t * 7 + g.ph) * s * 0.55;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - fl); ctx.quadraticCurveTo(p.x - s * 0.3, p.y + s * 0.3, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 0.3, p.x + s, p.y - fl);
    ctx.strokeStyle = "rgba(20,40,60,0.75)"; ctx.lineWidth = Math.max(1.4, s * 0.16); ctx.stroke();
  });
}
function drawSea() {
  ctx.fillStyle = grad(0, HORIZON, 0, PANEL_Y + 40, [[0, "#ffb877"], [0.07, "#12a5b8"], [0.38, "#07739b"], [1, "#063a6e"]]);
  ctx.fillRect(0, HORIZON, W, PANEL_Y - HORIZON + 40);
  // sun glitter path
  const gx = 1015 - S.px * 60;
  for (let i = 0; i < 46; i++) {
    const z = (i / 46 + (S.dist * 0.014) % (1 / 46));
    const y = seaY(z), wdt = 8 + z * 150, off = Math.sin(i * 12.9898) * wdt * 0.7;
    line(gx + off - wdt * 0.32, y, gx + off + wdt * 0.32, y, "#ffd98f", 1 + z * 3.4, 0.16 + z * 0.5);
  }
  // wave streaks rushing past (speed feel)
  for (let i = 0; i < 90; i++) {
    const z = ((i * 0.61803 + S.dist * 0.045) % 1);
    const x = ((i * 0.754877) % 1) * 2 - 1;
    const p = proj(x * 1.5, 0, 1 - z * 0.92);
    const len = 6 + (1 - z) * 66;
    line(p.x - len / 2, seaY(1 - z * 0.92), p.x + len / 2, seaY(1 - z * 0.92), "#c9f4ec", 1 + (1 - z) * 2.6, 0.10 + (1 - z) * 0.30);
  }
  // perspective lanes converging on the vanishing point (chase depth)
  const vx = W / 2 - S.px * 90;
  for (let i = -5; i <= 5; i++) {
    if (!i) continue;
    line(vx + i * 26, HORIZON + 4, vx + i * 300, PANEL_Y + 30, "#c9f4ec", i % 2 ? 1.4 : 2.2, 0.10);
  }
  for (let i = 0; i < 9; i++) { // dashed centre lane rushing toward camera
    const z = ((i / 9 + S.dist * 0.05) % 1), y = seaY(0.06 + z * 0.92), wdt = 6 + z * 120;
    ell(vx, y, wdt, 2.5 + z * 6, "#ffe9a8", 0.10 + z * 0.34);
  }
  // foam lane under the flight path
  for (let i = 0; i < 12; i++) {
    const z = i / 12, y = seaY(0.12 + z * 0.85), wdt = 26 + (1 - z) * 210;
    ell(W / 2 - S.px * 90, y, wdt, 3 + (1 - z) * 7, "#e8fff8", 0.05 + (1 - z) * 0.10);
  }
}
function drawIsland(isl) {
  const p = proj(isl.x, 0, isl.z);
  const baseY = seaY(isl.z);
  const wdt = 330 * isl.s * p.s * 1.22, hgt = 96 * isl.s * p.s * 1.22;
  if (wdt < 14 || p.x < -wdt || p.x > W + wdt) return;
  ell(p.x, baseY + hgt * 0.10, wdt * 0.58, hgt * 0.16, "#e8fff8", 0.35); // foam ring
  const greens = [["#2e7d4f", "#57a773", "#8fce6e"], ["#276749", "#40916c", "#74c69d"], ["#3a7d44", "#6a994e", "#a7c957"]][isl.hue];
  poly([[p.x - wdt / 2, baseY], [p.x - wdt * 0.30, baseY - hgt * 0.62], [p.x - wdt * 0.08, baseY - hgt],
        [p.x + wdt * 0.22, baseY - hgt * 0.78], [p.x + wdt / 2, baseY]], greens[0]);
  poly([[p.x - wdt * 0.30, baseY - hgt * 0.62], [p.x - wdt * 0.08, baseY - hgt], [p.x + wdt * 0.22, baseY - hgt * 0.78],
        [p.x + wdt * 0.10, baseY - hgt * 0.34], [p.x - wdt * 0.16, baseY - hgt * 0.30]], greens[1]);
  poly([[p.x - wdt * 0.08, baseY - hgt], [p.x + wdt * 0.10, baseY - hgt * 0.86], [p.x - wdt * 0.02, baseY - hgt * 0.66]], greens[2]);
  // terraces + pine dots
  for (let i = 0; i < 7; i++) {
    const f = i / 7, y = baseY - hgt * (0.18 + f * 0.55), ww = wdt * (0.42 - f * 0.24);
    line(p.x - ww, y, p.x + ww * 0.8, y - hgt * 0.05, "rgba(255,246,227,0.28)", Math.max(1, hgt * 0.02));
  }
  const savedSeed = seed; seed = isl.seed || 100;
  for (let i = 0; i < 16; i++) {
    const tx = p.x + rr(-0.34, 0.34) * wdt, ty = baseY - rr(0.15, 0.8) * hgt, ts = hgt * rr(0.05, 0.11);
    poly([[tx, ty - ts], [tx - ts * 0.42, ty], [tx + ts * 0.42, ty]], "#17452e");
  }
  seed = savedSeed;
  if (isl.town) { // white harbour town, lit windows
    for (let i = 0; i < 14; i++) {
      const hx = p.x - wdt * 0.30 + i * wdt * 0.045, hy = baseY - hgt * (0.06 + (i % 3) * 0.075);
      const hw = wdt * 0.038, hh = hgt * (0.13 + (i % 4) * 0.035);
      ctx.fillStyle = i % 3 ? "#fff8ea" : "#ffe3c2"; ctx.fillRect(hx, hy - hh, hw, hh);
      poly([[hx - 1, hy - hh], [hx + hw / 2, hy - hh - hh * 0.42], [hx + hw + 1, hy - hh]], i % 2 ? "#c94f30" : "#a63d2a");
      if (hw > 7) { ctx.fillStyle = "#ffd166"; ctx.fillRect(hx + hw * 0.3, hy - hh * 0.55, hw * 0.34, hh * 0.3); }
    }
    // church tower + dome
    const cx = p.x + wdt * 0.16, cy = baseY - hgt * 0.10;
    ctx.fillStyle = "#fff8ea"; ctx.fillRect(cx, cy - hgt * 0.34, wdt * 0.045, hgt * 0.34);
    ell(cx + wdt * 0.022, cy - hgt * 0.36, wdt * 0.035, hgt * 0.09, "#2e6ea6");
    // little boats
    for (let i = 0; i < 4; i++) {
      const bx = p.x - wdt * 0.42 + i * wdt * 0.24, by = baseY + hgt * 0.13;
      poly([[bx - wdt * 0.035, by], [bx + wdt * 0.035, by], [bx + wdt * 0.02, by + hgt * 0.05], [bx - wdt * 0.02, by + hgt * 0.05]], i % 2 ? "#c94f30" : "#2e6ea6");
      poly([[bx, by - hgt * 0.16], [bx, by], [bx + wdt * 0.03, by]], "#fff8ea");
    }
  }
  if (isl.light) { // lighthouse with sweeping beam
    const lx = p.x + wdt * 0.34, ly = baseY - hgt * 0.30, lh = hgt * 0.52, lw2 = wdt * 0.05;
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? "#d92b20" : "#fff8ea"; ctx.fillRect(lx - lw2 / 2, ly - lh + i * lh / 4, lw2, lh / 4); }
    circ(lx, ly - lh - 3, lw2 * 0.42, "#ffe9a8");
    const ba = Math.sin(S.t * 0.7) * 0.5;
    poly([[lx, ly - lh], [lx + Math.cos(ba) * wdt * 0.8, ly - lh + Math.sin(ba) * wdt * 0.3],
          [lx + Math.cos(ba + 0.16) * wdt * 0.8, ly - lh + Math.sin(ba + 0.16) * wdt * 0.3]], "rgba(255,233,168,0.20)");
  }
}
function drawCloud(c) {
  const p = proj(c.x, 240 + c.y * 260, c.z);
  const s = 40 * c.s * p.s * 2.1;
  if (s < 8 || p.x < -s * 2 || p.x > W + s * 2) return;
  const body = c.warm > 0.5 ? "#fff1dc" : "#f4fbff", shade = "#bcd9ea";
  ell(p.x, p.y + s * 0.16, s * 1.15, s * 0.34, shade, 0.85);
  ell(p.x - s * 0.55, p.y + s * 0.05, s * 0.62, s * 0.34, body, 0.96);
  ell(p.x + s * 0.5, p.y + s * 0.02, s * 0.7, s * 0.38, body, 0.96);
  ell(p.x, p.y - s * 0.22, s * 0.72, s * 0.44, body, 0.98);
  ell(p.x - s * 0.18, p.y - s * 0.34, s * 0.42, s * 0.3, "#ffffff", 0.95);
  ell(p.x + s * 0.3, p.y + s * 0.18, s * 0.8, s * 0.2, "#ffd9b0", 0.35);
}
function drawCurrent(cur) {
  const p = proj(cur.x, cur.alt, cur.z), s = 82 * p.s * 2.0;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const f = i / 24, x = p.x - s + f * s * 2, y = p.y + Math.sin(f * 5.2 + S.t * 3 + k) * s * 0.16 + (k - 1) * s * 0.20;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.strokeStyle = "rgba(123,241,200," + (0.5 - k * 0.13) + ")"; ctx.lineWidth = 5 - k; ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const f = ((S.t * 0.35 + i * 0.25) % 1), x = p.x - s + f * s * 2;
    const y = p.y + Math.sin(f * 5.2 + S.t * 3) * s * 0.16;
    poly([[x, y - 9], [x + 16, y], [x, y + 9]], "rgba(184,255,233,0.9)");
  }
}
function drawStorm(st) {
  const p = proj(st.x, st.alt, st.z), s = 66 * p.s * 2.0;
  ell(p.x, p.y + s * 0.2, s * 1.05, s * 0.36, "#33424f", 0.95);
  ell(p.x - s * 0.5, p.y, s * 0.62, s * 0.4, "#46586a", 0.97);
  ell(p.x + s * 0.48, p.y - s * 0.05, s * 0.66, s * 0.44, "#3c4f61", 0.97);
  ell(p.x, p.y - s * 0.34, s * 0.7, s * 0.42, "#55697c", 0.97);
  for (let i = 0; i < 12; i++) {
    const rx = p.x - s * 0.8 + i * s * 0.145;
    line(rx, p.y + s * 0.42, rx - s * 0.10, p.y + s * 0.85, "rgba(160,210,235,0.55)", 2);
  }
  if (Math.sin(S.t * 2.7 + st.x * 9) > 0.55) {
    poly([[p.x + 4, p.y + s * 0.3], [p.x - s * 0.16, p.y + s * 0.72], [p.x + 2, p.y + s * 0.72],
          [p.x - s * 0.12, p.y + s * 1.12], [p.x + s * 0.24, p.y + s * 0.6], [p.x + s * 0.08, p.y + s * 0.6]], "#ffe45e");
  }
}
function drawRingAndRunway() {
  // harbour target ring ahead, on the water by the port island
  const p = proj(S.ringX, 0, S.ringZ), baseY = seaY(S.ringZ);
  const rx = 185 * p.s * 2.0, ry = rx * 0.30, pulse = 1 + Math.sin(S.t * 4) * 0.05;
  for (let i = 3; i > 0; i--) {
    ctx.beginPath(); ctx.ellipse(p.x, baseY, rx * pulse * (1 + i * 0.16), ry * pulse * (1 + i * 0.16), 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,209,102," + (0.14 + (3 - i) * 0.10) + ")"; ctx.lineWidth = 7; ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(p.x, baseY, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
  ctx.strokeStyle = C.gold; ctx.lineWidth = 6; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(p.x, baseY, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "#fff3c4"; ctx.lineWidth = 3; ctx.stroke();
  // buoy lights + beacon column
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + S.t * 0.6;
    circ(p.x + Math.cos(a) * rx * pulse, baseY + Math.sin(a) * ry * pulse, 7, i % 2 ? "#ff5a3c" : "#fff3c4", 0.3);
    circ(p.x + Math.cos(a) * rx * pulse, baseY + Math.sin(a) * ry * pulse, 4.5, i % 2 ? "#ff5a3c" : "#fff3c4");
  }
  for (let i = 0; i < 7; i++) { const wa = i / 7 * Math.PI * 2 + S.t * 0.9;
    ctx.beginPath(); ctx.ellipse(p.x + Math.cos(wa) * rx * 1.28, baseY + Math.sin(wa) * ry * 1.5, rx * 0.20, ry * 0.30, 0, Math.PI * 0.1, Math.PI * 0.9);
    ctx.strokeStyle = "rgba(232,255,248,0.75)"; ctx.lineWidth = 3.4; ctx.stroke(); }
  poly([[p.x - rx * 0.16, baseY], [p.x + rx * 0.16, baseY], [p.x + rx * 0.05, baseY - 190 * p.s * 2], [p.x - rx * 0.05, baseY - 190 * p.s * 2]], "rgba(255,209,102,0.13)");
  // final runway strip on the far shore, PAPI lights
  const rp = proj(0.42, 0, 0.97), rw = 42, rh = 34, ry0 = HORIZON + 58;
  ell(rp.x, ry0 + rh, rw * 1.9, 13, "#2e7d4f", 0.95); // grass shore under the strip
  ell(rp.x, ry0 + rh + 4, rw * 2.1, 8, "#e8fff8", 0.35);
  poly([[rp.x - rw * 0.30, ry0], [rp.x + rw * 0.30, ry0], [rp.x + rw, ry0 + rh], [rp.x - rw, ry0 + rh]], "#2b3540");
  for (let i = 0; i < 5; i++) { const f = i / 4, ey = ry0 + 4 + f * rh, ew = rw * (0.36 + f * 0.70);
    circ(rp.x - ew, ey, 2.6, "#ffe9a8"); circ(rp.x + ew, ey, 2.6, "#ffe9a8"); }
  for (let i = 0; i < 6; i++) {
    const f = i / 6, y = ry0 + 6 + f * rh, wdt = 2 + f * 9;
    ctx.fillStyle = "#fff6e3"; ctx.fillRect(rp.x - wdt / 2, y, wdt, 3 + f * 6);
  }
  for (let i = 0; i < 4; i++) { circ(rp.x - rw - 16 + i * 10, ry0 + rh - 6, 3.6, i < 2 ? "#ffffff" : "#ff3b30");
    circ(rp.x - rw - 16 + i * 10, ry0 + rh - 6, 7, i < 2 ? "#ffffff" : "#ff3b30", 0.22); }
}

function drawGate(g) {
  if (g.hit) return;
  const p = proj(g.x, g.alt + Math.sin(S.t * 1.8 + g.z * 9) * 6, g.z);
  const rx = 22 + g.z * 72, ry = rx * 1.16;
  if (g.z < 0.05 || rx < 16 || p.x < -rx || p.x > W + rx) return;
  for (let i = 3; i > 0; i--) { // halo rings
    ctx.beginPath(); ctx.ellipse(p.x, p.y, rx * (1 + i * 0.09), ry * (1 + i * 0.09), 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(56,232,255," + (0.10 + (3 - i) * 0.08) + ")"; ctx.lineWidth = 7; ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "#7cf7ff"; ctx.lineWidth = Math.max(4, rx * 0.075); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(p.x, p.y, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "#fff3c4"; ctx.lineWidth = Math.max(2, rx * 0.032); ctx.stroke();
  for (let i = 0; i < 12; i++) { // chasing lights around the hoop
    const a = i / 12 * Math.PI * 2 + S.t * 2.2;
    circ(p.x + Math.cos(a) * rx, p.y + Math.sin(a) * ry, Math.max(2.4, rx * 0.045), i % 2 ? "#ff5a3c" : "#ffffff");
  }
  // chevrons funnelling the eye through the hoop
  [-1, 1].forEach(side => {
    const cx = p.x + side * rx * 1.28, cy = p.y, cs = rx * 0.20;
    poly([[cx - side * cs, cy - cs], [cx + side * cs * 0.4, cy], [cx - side * cs, cy + cs],
          [cx - side * cs * 0.45, cy]], "rgba(124,247,255,0.9)");
  });
}
function drawWorldTags() { /* no in-world label pills: rings, PAPI lights and lightning speak for themselves */ }
function drawForeground() {
  // near headlands cropped by the frame corners: parallax depth for the chase cam
  poly([[-30, PANEL_Y + 6], [-30, 648], [60, 606], [150, 632], [215, 672], [235, PANEL_Y + 6]], "#173d2c");
  poly([[-30, 664], [60, 620], [150, 646], [205, 682], [215, PANEL_Y + 6], [-30, PANEL_Y + 6]], "#1f5240");
  poly([[W + 30, PANEL_Y + 6], [W + 30, 660], [W - 70, 620], [W - 165, 650], [W - 205, PANEL_Y + 6]], "#173d2c");
  poly([[W + 30, 680], [W - 70, 636], [W - 150, 662], [W - 185, PANEL_Y + 6], [W + 30, PANEL_Y + 6]], "#1f5240");
  const savedSeed = seed; seed = 4242;
  for (let i = 0; i < 22; i++) {
    const left = i < 12, tx = left ? rr(-6, 205) : W - rr(-6, 185);
    const ty = (left ? 624 : 640) + rr(0, 62), ts = rr(15, 30);
    poly([[tx, ty - ts], [tx - ts * 0.4, ty], [tx + ts * 0.4, ty]], "#0f2c1f");
  }
  seed = savedSeed;
  // foreground cloud wisps below the aircraft, warm-lit
  [[150, 692, 190], [1130, 696, 210], [640, 702, 260]].forEach(c => {
    ell(c[0], c[1], c[2] / 2, 15, "#ffffff", 0.20); ell(c[0] - 40, c[1] - 9, c[2] / 3, 12, "#fff1dc", 0.24);
  });
}
function drawCrate(x, y, s, col, label, noBalloon) {
  // balloon + crate, s = crate half-width
  if (!noBalloon) ell(x, y - s * 2.3, s * 1.22, s * 1.42, col);
  if (!noBalloon) {
    ell(x - s * 0.42, y - s * 2.85, s * 0.42, s * 0.62, "rgba(255,255,255,0.6)");
    poly([[x - s * 0.16, y - s * 1.12], [x + s * 0.16, y - s * 1.12], [x, y - s * 0.82]], col);
    line(x - s * 0.7, y - s * 1.5, x - s * 0.8, y - s * 0.55, "rgba(18,36,46,0.7)", Math.max(1, s * 0.06));
    line(x + s * 0.7, y - s * 1.5, x + s * 0.8, y - s * 0.55, "rgba(18,36,46,0.7)", Math.max(1, s * 0.06));
  } else { // torn rope tail on a whipped crate
    line(x, y - s * 0.6, x - s * 0.5, y - s * 1.25, "rgba(18,36,46,0.85)", Math.max(1.5, s * 0.09));
    line(x, y - s * 0.6, x + s * 0.35, y - s * 1.1, "rgba(18,36,46,0.85)", Math.max(1.5, s * 0.09));
  }
  ctx.fillStyle = "#a9713f"; ctx.fillRect(x - s, y - s * 0.6, s * 2, s * 1.25);
  ctx.fillStyle = "#8a5527"; ctx.fillRect(x - s, y - s * 0.6, s * 2, s * 0.24);
  ctx.strokeStyle = "#fff4c2"; ctx.lineWidth = Math.max(1.4, s * 0.11);
  ctx.strokeRect(x - s, y - s * 0.6, s * 2, s * 1.25);
  ctx.strokeStyle = "#6e421c"; ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.strokeRect(x - s * 0.88, y - s * 0.48, s * 1.76, s * 1.01);
  line(x - s, y - s * 0.6, x + s, y + s * 0.65, "#6e421c", Math.max(1, s * 0.07));
  line(x + s, y - s * 0.6, x - s, y + s * 0.65, "#6e421c", Math.max(1, s * 0.07));
  if (label && s > 13) { circ(x, y + s * 0.05, s * 0.42, "#142230"); text(label, x, y + s * 0.06, s * 0.58, "#ffd866", "center"); }
}
function drawBalloons() {
  const sorted = [...S.balloons].filter(b => !b.got).sort((a, b) => a.z - b.z);
  sorted.forEach(b => {
    const p = proj(b.x, b.alt + Math.sin(S.t * 1.6 + b.bob) * 9, b.z);
    const s = 24 * p.s * 2.0;
    if (s < 5) return;
    // hook target halo
    ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 1.2, s * 1.5, s * 1.9, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(184,255,233," + (0.35 + Math.sin(S.t * 5 + b.bob) * 0.2) + ")"; ctx.lineWidth = 2.5; ctx.stroke();
    drawCrate(p.x, p.y, s, b.col, "+");
  });
}
// plane geometry, shared by chain anchor + shadow
function planePose() {
  const x = W / 2 + S.px * 300, y = 420 - S.py * 88 + Math.sin(S.t * 2.1) * 4;
  return { x, y, bank: S.bank, scale: 1 };
}
function drawPlaneShadow() {
  const p = planePose();
  const shy = clamp(p.y + 196 - S.alt * 0.34, 470, 668);
  ell(p.x + 46, shy, 190 - S.alt * 0.22, 20, "#04222e", 0.30);
  ell(p.x + 46, shy, 120 - S.alt * 0.14, 12, "#04222e", 0.30);
}
function drawChain() {
  const p = planePose();
  let ax = p.x - 6, ay = p.y + 58; // hook under tail
  S.chain.forEach((c, i) => {
    const sway = Math.sin(S.t * 2.4 - i * 0.9) * (10 + i * 7) - S.bank * (26 + i * 22);
    const cx = p.x - 46 - i * 54 + sway, cy = p.y + 74 + i * 16 + Math.sin(S.t * 3 - i) * 5;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + cx) / 2, Math.max(ay, cy) + 16, cx, cy - 34);
    ctx.strokeStyle = "rgba(255,180,60,0.45)"; ctx.lineWidth = 11; ctx.stroke();
    ctx.strokeStyle = "rgba(12,24,36,0.88)"; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = "#ffe699"; ctx.lineWidth = 3.2; ctx.stroke();
    circ(ax, ay, 6, "#f2b84b"); circ(ax, ay, 2.6, "#182532");
    drawCrate(cx, cy, 20 - i * 1.1, c.col, String(i + 1));
    ax = cx; ay = cy + 16;
  });
  /* chain length lives on the floating gauge cluster, not as a world label */
}
function drawFlying() {
  S.flying.forEach(f => {
    ctx.beginPath(); ctx.moveTo(f.x0, f.y0);
    ctx.quadraticCurveTo((f.x0 + f.x1) / 2, Math.min(f.y0, f.y1) - 90, f.x, f.y);
    ctx.strokeStyle = "rgba(255,185,65,0.35)"; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = "#fff5c0"; ctx.lineWidth = 3.2; ctx.stroke();
    drawCrate(f.x, f.y, 24 * (1 - f.k * 0.45), f.col, "!", true);
  });
  S.splashes.forEach(sp => {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(sp.x, sp.y, sp.r * (0.4 + i * 0.35), sp.r * 0.16 * (0.4 + i * 0.35), 0, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(232,255,248," + (0.8 - i * 0.22) * sp.a + ")"; ctx.lineWidth = 3; ctx.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI - Math.PI, d = sp.r * (0.5 + (i % 3) * 0.22);
      circ(sp.x + Math.cos(a) * d, sp.y + Math.sin(a) * d * 0.55, 3.2, "#e8fff8", sp.a);
    }
  });
  S.sparks.forEach(sp => circ(sp.x, sp.y, sp.r, sp.col, sp.a));
}
function drawPlane() {
  const p = planePose();
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.bank * 0.42); ctx.scale(0.98, 0.98);
  const R = C.red, RD = C.redDk;
  // wingtip vortices / twin contrails
  [-218, 218].forEach(wx => {
    ctx.beginPath(); ctx.moveTo(wx, -34);
    ctx.quadraticCurveTo(wx * 1.06, 60, wx * 0.92 - S.bank * 60, 150);
    ctx.strokeStyle = "rgba(255,255,255,0.28)"; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 2.2; ctx.stroke();
  });
  // tailplane + twin fins (behind fuselage): nearest to camera, so widest
  poly([[-152, 40], [152, 40], [122, 68], [-122, 68]], RD);
  poly([[-152, 40], [-122, 68], [-86, 60], [-110, 36]], R);
  poly([[152, 40], [122, 68], [86, 60], [110, 36]], R);
  line(-146, 52, 146, 52, "#5e0f08", 2.5); // elevator hinge line
  [-132, 132].forEach(fx => {
    poly([[fx - 15, 50], [fx + 15, 50], [fx + 10, -14], [fx - 8, -22]], R);
    poly([[fx - 8, -22], [fx + 10, -14], [fx + 8, 2], [fx - 5, -2]], C.cream);
  });
  // floats + struts
  [-86, 86].forEach(fx => {
    line(fx * 0.45, 34, fx, 82, RD, 7); line(fx * 0.8, 30, fx, 82, RD, 6);
    poly([[fx - 15, 72], [fx + 15, 72], [fx + 17, 96], [fx + 10, 112], [fx - 10, 112], [fx - 17, 96]], R);
    poly([[fx - 15, 72], [fx + 15, 72], [fx + 16, 84], [fx - 16, 84]], C.cream);
    poly([[fx + 8, 84], [fx + 17, 96], [fx + 10, 112], [fx + 4, 112]], RD); // shaded float flank
    ell(fx, 116, 22, 5, "#e8fff8", 0.5);
  });
  line(-86, 92, 86, 92, RD, 5);
  // main wing (high wing, slight dihedral) with cream tips + roundels
  poly([[-232, -52], [-52, -30], [52, -30], [232, -52], [224, -24], [52, -8], [-52, -8], [-224, -24]],
    grad(0, -56, 0, -4, [[0, "#ff6a3d"], [0.55, R], [1, RD]])); // sunlit top face into shaded trailing edge
  poly([[-224, -24], [224, -24], [218, -16], [-218, -16]], "#5e0f08"); // wing thickness / shadow face
  poly([[-232, -52], [-176, -44], [-172, -19], [-224, -24]], C.cream);
  poly([[232, -52], [176, -44], [172, -19], [224, -24]], C.cream);
  poly([[-232, -52], [-206, -48], [-203, -22], [-224, -24]], "#22d3cc");
  poly([[232, -52], [206, -48], [203, -22], [224, -24]], "#22d3cc");
  [-196, 196].forEach(rx => { circ(rx, -34, 13, "#2e6ea6"); circ(rx, -34, 8.5, C.cream); circ(rx, -34, 4.5, R); });
  // sunset rim light along the wing leading edge
  line(-230, -51, -54, -29, "#ffd166", 4); line(54, -29, 230, -51, "#ffd166", 4);
  line(-52, -30, 52, -30, "#ffe9a8", 3);
  // aileron lines + nav lights
  line(-224, -30, -60, -14, RD, 2.5); line(224, -30, 60, -14, RD, 2.5);
  circ(-230, -40, 6, "#ff3b30"); circ(-230, -40, 11, "#ff3b30", 0.25);
  circ(230, -40, 6, "#30d158"); circ(230, -40, 11, "#30d158", 0.25);
  // fuselage: tapered body seen from behind-above, nose away
  poly([[-46, 58], [-52, -6], [-34, -58], [-13, -84], [13, -84], [34, -58], [52, -6], [46, 58], [22, 74], [-22, 74]], R);
  poly([[-46, 58], [-52, -6], [-34, -58], [-20, -78], [-16, 60], [-22, 74]], "#f0442e");
  poly([[46, 58], [52, -6], [34, -58], [20, -78], [16, 60], [22, 74]], RD);
  // cream cheatline, no billboard lettering on the hull
  poly([[-49, 18], [49, 18], [47, 30], [-47, 30]], C.cream);
  poly([[-49, 30], [47, 30], [46, 36], [-46, 36]], "#22d3cc");
  // tall central fin rising from the tail cone, nearest the camera
  poly([[-13, 70], [15, 70], [11, 6], [-7, -4]], R);
  poly([[-7, -4], [11, 6], [10, 20], [-6, 12]], C.cream);
  text("07", 1, 44, 15, "#ffe9a8", "center");
  // low, swept canopy hugging the spine; lit instruments glow through the glass
  ell(0, -50, 25, 27, "#17384a");
  ell(0, -54, 19, 21, "#2e6ea6");
  circ(0, -48, 9, "#f2c49b"); ell(0, -57, 10, 6.5, "#5b3a24"); // pilot head + cap
  [[-11, -34, "#ffb84d"], [0, -31, "#7bf1c8"], [11, -34, "#ffb84d"], [-6, -27, "#7cf7ff"], [6, -27, "#ffd166"]]
    .forEach(d => { circ(d[0], d[1], 4.6, d[2], 0.35); circ(d[0], d[1], 2.2, d[2]); });
  poly([[-17, -72], [-6, -75], [-13, -42], [-20, -45]], "rgba(255,255,255,0.5)");
  line(0, -76, 0, -26, "#17384a", 3);
  // engine cowling + spinning prop disc ahead of nose
  ell(0, -88, 24, 13, RD);
  const pa = S.t * 40;
  ell(3, -92, 76, 30, "rgba(10,20,40,0.35)");
  ell(0, -96, 74, 29, "rgba(230,240,245,0.22)");
  ctx.beginPath(); ctx.ellipse(0, -96, 74, 29, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,246,227,0.85)"; ctx.lineWidth = 4.5; ctx.stroke();
  line(Math.cos(pa) * -70, -96 + Math.sin(pa) * -26, Math.cos(pa) * 70, -96 + Math.sin(pa) * 26, "rgba(40,30,20,0.7)", 7);
  circ(0, -96, 8, C.gold);
  // exhaust puffs + speed streaks
  for (let i = 0; i < 4; i++) circ(-30 + Math.sin(S.t * 9 + i) * 5, 66 + i * 17, 5 + i * 3.4, "#ffffff", 0.20 - i * 0.04);
  ctx.restore();
  if (S.alt < 60) [-74, 74].forEach(fx => { // skim spray off the floats
    for (let i = 0; i < 5; i++)
      line(p.x + fx, p.y + 88, p.x + fx + (fx < 0 ? -1 : 1) * (26 + i * 13), p.y + 96 + i * 5, "rgba(232,255,248,0.8)", 3);
  });
  // predicted drop arc (tangent preview) when chain loaded
  if (S.chain.length && S.mode === "play") {
    const rp = proj(S.ringX, 0, S.ringZ), by = seaY(S.ringZ);
    ctx.beginPath(); ctx.moveTo(p.x - 40, p.y + 110);
    ctx.quadraticCurveTo((p.x + rp.x) / 2, p.y - 60, rp.x, by);
    ctx.strokeStyle = "rgba(255,209,102,0.65)"; ctx.lineWidth = 3; ctx.stroke();
    circ(rp.x, by, 7, C.gold);
  }
}

// ---------- HUD + lit instrument panel ----------
function tape(x, y, w, h, val, unit, label, step, fmt) {
  rrect(x, y, w, h, 8, "rgba(8,24,36,0.58)", "rgba(184,255,233,0.30)", 1.2);
  const cy = y + h / 2;
  for (let d = -4; d <= 4; d++) {
    const v = Math.round((val + d * step) / step) * step;
    if (v < 0) continue;
    const yy = cy + (val - v) / step * (h / 9);
    if (yy < y + 12 || yy > y + h - 12 || Math.abs(yy - cy) < 20) continue;
    line(x + w - 16, yy, x + w - 6, yy, C.hudDim, 1.5);
    text(fmt(v), x + w - 20, yy, 13, C.hud, "right", "bold", 0.85);
  }
  poly([[x + w - 2, cy - 11], [x + w + 12, cy], [x + w - 2, cy + 11]], C.amber);
  rrect(x + 4, cy - 17, w - 26, 34, 5, "rgba(255,184,77,0.16)", C.amber, 1.5);
  text(fmt(Math.round(val)), x + (w - 22) / 2, cy - 1, 21, "#ffffff", "center");
  text(label + " " + unit, x + w / 2, y - 13, 13, C.hud, "center");
}
function drawHUD() {
  // heading tape top centre
  const hx = W / 2 - 230, hy = 14, hw = 460;
  rrect(hx, hy, hw, 40, 9, "rgba(8,24,36,0.58)", "rgba(184,255,233,0.30)", 1.2);
  for (let d = -60; d <= 60; d += 10) {
    const v = ((Math.round(S.hdg / 10) * 10 + d) % 360 + 360) % 360;
    const xx = W / 2 + (d - (S.hdg - Math.round(S.hdg / 10) * 10)) * 3.4;
    line(xx, hy + 30, xx, hy + 40, C.hudDim, 1.5);
    const lab = v === 0 ? "N" : v === 90 ? "E" : v === 180 ? "S" : v === 270 ? "W" : String(v / 10).padStart(2, "0");
    text(lab, xx, hy + 17, v % 90 === 0 ? 17 : 13, v % 90 === 0 ? C.amber : C.hud, "center");
  }
  poly([[W / 2 - 9, hy + 40], [W / 2 + 9, hy + 40], [W / 2, hy + 52]], C.amber);
  rrect(W / 2 - 52, hy + 56, 104, 30, 6, "rgba(255,184,77,0.16)", C.amber, 1.5);
  text("HDG " + String(Math.round(S.hdg)).padStart(3, "0") + "°", W / 2, hy + 72, 16, "#ffffff", "center");
  if (S.mode !== "title") tape(20, 168, 76, 252, S.spd, "KT", "SPD", 20, v => String(v));
  if (S.mode !== "log") tape(W - 96, 168, 76, 252, S.alt, "FT", "ALT", 100, v => String(v));
  // minimal score top-left, timer top-right; no boxes, no repeated data
  text(String(S.score).padStart(6, "0"), 26, 40, 29, "#ffffff", "left");
  text("×" + S.combo + " COMBO · " + S.delivered + " DELIVERED", 27, 68, 13.5, C.gold, "left");
  const mm = Math.floor(Math.max(S.timeLeft, 0) / 60), ss = Math.floor(Math.max(S.timeLeft, 0) % 60);
  text(mm + ":" + String(ss).padStart(2, "0"), W - 26, 40, 29, S.timeLeft < 15 ? C.coral : "#ffffff", "right");
  text("CHAIN " + S.chain.length + "/6", W - 27, 68, 13.5, C.mint, "right");
  if (S.msgT > 0 && S.mode !== "whip") {
    ctx.globalAlpha = clamp(S.msgT, 0, 1);
    text(S.msg, W / 2, 124, 25, C.gold, "center");
    ctx.globalAlpha = 1;
  }
}
function gauge(cx, cy, r, frac, label, val, col) {
  circ(cx, cy, r + 9, "rgba(255,184,77,0.20)"); circ(cx, cy, r + 4, "rgba(255,209,102,0.16)");
  circ(cx, cy, r, "#0a1a24"); circ(cx, cy, r, "rgba(0,0,0,0)");
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = C.panelEdge; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    line(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9), cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3), C.hudDim, 1.6);
  }
  ctx.beginPath(); ctx.arc(cx, cy, r - 6, Math.PI * 0.75, Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5);
  ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  line(cx, cy, cx + Math.cos(na) * (r - 17), cy + Math.sin(na) * (r - 17), "#ffffff", 3);
  circ(cx, cy, 4.5, C.amber);
  rrect(cx - 24, cy + r * 0.42 - 11, 48, 22, 5, "#08161f", C.panelEdge, 1);
  text(val, cx, cy + r * 0.42, 14, "#ffffff", "center");
  text(label, cx, cy + r + 13, 11.5, C.hudDim, "center");
}
function drawPanel() {
  // floating lit-instrument cluster over the sea, bottom-left: attitude (rolls
  // with the real bank), hook load, compass. No opaque panel strip.
  const cy = H - 62;
  const ax = 74;
  circ(ax, cy, 46, "rgba(10,28,38,0.45)");
  circ(ax, cy, 40, "#2e6ea6");
  ctx.beginPath(); ctx.arc(ax, cy, 37, -S.bank * 0.42 + S.py * 0.35, Math.PI - S.bank * 0.42 + S.py * 0.35);
  ctx.closePath(); ctx.fillStyle = "#8a5527"; ctx.fill();
  line(ax - 34, cy + S.py * 10 + S.bank * 16, ax + 34, cy + S.py * 10 - S.bank * 16, "#ffffff", 2.5);
  [-16, 16].forEach(d => line(ax - 12, cy + d + S.py * 10, ax + 12, cy + d + S.py * 10, "rgba(255,255,255,0.8)", 1.6));
  poly([[ax - 26, cy], [ax - 8, cy], [ax, cy + 7], [ax + 8, cy], [ax + 26, cy]], "rgba(0,0,0,0)", C.amber, 3.5);
  ctx.beginPath(); ctx.arc(ax, cy, 42, 0, Math.PI * 2); ctx.strokeStyle = "rgba(255,184,77,0.75)"; ctx.lineWidth = 2.5; ctx.stroke();
  text("ATTITUDE", ax, cy + 56, 11, C.hud, "center");
  circ(176, cy, 44, "rgba(10,28,38,0.45)");
  gauge(176, cy, 38, S.chain.length / 6, "HOOK LOAD", S.chain.length + " / 6", C.coral);
  const kx = 272;
  circ(kx, cy, 44, "rgba(10,28,38,0.45)");
  circ(kx, cy, 38, "rgba(10,26,36,0.88)");
  ctx.beginPath(); ctx.arc(kx, cy, 38, 0, Math.PI * 2); ctx.strokeStyle = "rgba(184,255,233,0.5)"; ctx.lineWidth = 2.5; ctx.stroke();
  ["N", "E", "S", "W"].forEach((L, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 2 - S.hdg * Math.PI / 180;
    text(L, kx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 14, L === "N" ? C.coral : C.hud, "center");
  });
  poly([[kx - 7, cy - 34], [kx + 7, cy - 34], [kx, cy - 22]], C.amber);
  circ(kx, cy, 4, C.amber);
  text("COMPASS " + String(Math.round(S.hdg)).padStart(3, "0") + "\u00b0", kx, cy + 53, 11, C.hud, "center");
  // whip charge, slim, bottom-right
  const bx = W - 356, bw = 330, by = H - 58;
  text("WHIP CHARGE", bx, by - 22, 12.5, C.hud, "left");
  text(Math.round(clamp(S.whipCharge, 0, 1) * 100) + "%", bx + bw, by - 22, 14, "#ffffff", "right");
  rrect(bx, by - 10, bw, 20, 7, "rgba(10,26,36,0.55)", "rgba(184,255,233,0.4)", 1.5);
  const wf = clamp(S.whipCharge, 0, 1);
  if (wf > 0.02) rrect(bx + 3, by - 7, (bw - 6) * wf, 14, 5, grad(bx, 0, bx + bw, 0, [[0, "#2ec4b6"], [0.7, C.gold], [1, C.coral]]));
  text("skim <60 FT to charge", bx, by + 26, 12, C.hudDim, "left");
}

// ---------- overlays ----------
function drawTitle() {
  rrect(56, 122, 612, 408, 18, "rgba(8,26,38,0.78)", C.amber, 2.5);
  text("SKYHOOK", 92, 196, 74, "#ffffff", "left");
  text("EXPRESS", 92, 262, 74, C.amber, "left");
  text("A seaplane cargo run over the miniature Med.", 94, 308, 19, C.hud, "left", "normal");
  const lines = [
    "•  Fly through balloon crates to hook them on.",
    "•  Every crate raises the multiplier — greed pays.",
    "•  Thread the gold gates for +150 and a charge.",
    "•  Whip-drop the chain into the ring. Dodge thunderheads.",
    "•  90 seconds, then grease her onto Runway 09.",
  ];
  lines.forEach((l, i) => text(l, 94, 338 + i * 28, 16.5, C.cream, "left", "normal"));
  rrect(94, 472, 320, 46, 10, C.coral);
  text("PRESS ENTER / CLICK TO FLY", 254, 496, 17, "#ffffff", "center");
}
function drawWhipBurst() {
  ctx.save(); ctx.translate(W / 2, 196); ctx.rotate(-0.045);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    line(Math.cos(a) * 210, Math.sin(a) * 44, Math.cos(a) * 268, Math.sin(a) * 58, C.gold, 5, 0.8);
  }
  text("WHIP DROP!", 0, 0, 72, C.gold, "center");
  text("WHIP DROP!", -3, -3, 72, "#ffffff", "center");
  ctx.restore();
  text((S.lastDropN || 5) + " crates × combo ×" + S.combo + "  →  +" + ((S.lastDropN || 5) * 120 * S.combo) + "  ·  dead centre!", W / 2, 252, 24, "#ffffff", "center");
  const rp = proj(S.ringX, 0, S.ringZ), by = seaY(S.ringZ);
  [[195, 54, 0.85, 4], [252, 70, 0.45, 2.5]].forEach(r => {
    ctx.beginPath(); ctx.ellipse(rp.x, by, r[0], r[1], 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,242,168," + r[2] + ")"; ctx.lineWidth = r[3]; ctx.stroke(); });
  text("+600", rp.x - 92, by - 74, 21, "#ffe875", "center");
  text("+600", rp.x + 98, by - 96, 21, "#ffe875", "center");
}
function drawLog() {
  const x = 742, y = 118, w = 470, h = 420;
  rrect(x, y, w, h, 14, "rgba(255,246,227,0.96)", "#a9713f", 3);
  text("FLIGHT LOG", x + 34, y + 46, 31, C.ink, "left");
  text("Skyhook Express · Contract EX-07 · Runway 09", x + 34, y + 80, 15, "#6e5a44", "left", "normal");
  line(x + 34, y + 100, x + w - 34, y + 100, "#d8c9a8", 2);
  const rows = [
    ["Crates hooked", String(S.hooked)], ["Crates delivered", String(S.delivered)],
    ["Best combo", "×" + S.bestCombo], ["Final score", String(S.score)],
    ["Landing", S.logGrade || "GREASED · 2W/2R"],
  ];
  rows.forEach((r, i) => {
    text(r[0], x + 34, y + 138 + i * 44, 18, "#6e5a44", "left", "normal");
    text(r[1], x + w - 34, y + 138 + i * 44, 21, C.ink, "right");
    line(x + 34, y + 156 + i * 44, x + w - 34, y + 156 + i * 44, "#e6dcc2", 1.5);
  });
  ctx.save(); ctx.translate(x + w - 104, y + 46); ctx.rotate(-0.16);
  ctx.beginPath(); ctx.ellipse(0, 0, 80, 30, 0, 0, Math.PI * 2);
  ctx.strokeStyle = C.red; ctx.lineWidth = 3.5; ctx.stroke();
  text("DELIVERED", 0, 0, 21, C.red, "center");
  ctx.restore();
  text("Press R / ENTER to fly the contract again", x + 34, y + h - 34, 15.5, "#6e5a44", "left", "normal");
}
function draw() {
  ctx.save();
  if (S.shake > 0) ctx.translate((rnd() - 0.5) * S.shake * 14, (rnd() - 0.5) * S.shake * 10);
  // chase camera rolls with the bank: the whole world tilts, HUD stays level
  ctx.save();
  ctx.translate(W / 2, H * 0.44); ctx.rotate(-S.bank * 0.30); ctx.scale(1.09, 1.09);
  ctx.translate(-W / 2, -H * 0.44);
  drawSky(); drawSea();
  [...S.islands].sort((a, b) => a.z - b.z).forEach(drawIsland);
  // warm atmospheric haze swallowing the far shore
  [[HORIZON - 70, 46, 0.07], [HORIZON - 34, 52, 0.13], [HORIZON + 8, 44, 0.09]].forEach(band => {
    ctx.globalAlpha = band[2]; ctx.fillStyle = "#ffcd91";
    ctx.fillRect(-90, band[0], W + 180, band[1]); ctx.globalAlpha = 1;
  });
  S.currents.forEach(drawCurrent);
  [...S.clouds].sort((a, b) => a.z - b.z).forEach(drawCloud);
  S.storms.forEach(drawStorm);
  drawRingAndRunway();
  [...S.gates].sort((a, b) => a.z - b.z).forEach(drawGate);
  drawBalloons();
  drawWorldTags();
  drawForeground();
  ctx.restore();
  drawPlaneShadow(); drawChain(); drawFlying(); drawPlane();
  ctx.restore();
  if (S.flash > 0) { ctx.fillStyle = "rgba(255,240,200," + S.flash * 0.35 + ")"; ctx.fillRect(0, 0, W, H); }
  if (S.spd > 165 && S.mode !== "log") for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1, yy = 90 + ((i * 137 + S.dist * 260) % 470);
    const xx = side < 0 ? 8 + (i * 53) % 90 : W - 8 - (i * 61) % 90;
    line(xx, yy, xx + side * -(34 + S.spd * 0.22), yy + 7, "rgba(255,255,255,0.5)", 2.6);
  }
  drawHUD(); drawPanel();
  if (S.mode === "title") drawTitle();
  if (S.mode === "whip") drawWhipBurst();
  if (S.mode === "log") drawLog();
  S.frame = (S.frame || 0) + 1;
  if (statusEl && S.frame % 30 === 0) statusEl.textContent = "Skyhook Express. Score " + S.score + ", chain " + S.chain.length +
    " crates, speed " + Math.round(S.spd) + " knots, altitude " + Math.round(S.alt) + " feet.";
}

// ---------- sound (synthesized, optional) ----------
let AC = null;
function beep(f, d, type, g) {
  if (S.muted || SHOT) return;
  try {
    AC = AC || new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    const o = AC.createOscillator(), gn = AC.createGain();
    o.type = type || "sine"; o.frequency.value = f;
    gn.gain.setValueAtTime(g || 0.06, AC.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + d);
    o.connect(gn); gn.connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
  } catch (e) { /* no audio */ }
}

// ---------- gameplay ----------
const keys = {};
let mouseX = null, mouseY = null, mouseT = -9;
function say(msg) { S.msg = msg; S.msgT = 2.2; }
function startGame() {
  Object.assign(S, { mode: "play", score: 0, combo: 1, bestCombo: 1, delivered: 0, hooked: 0,
    timeLeft: 90, chain: [], flying: [], splashes: [], gatesHit: 0, spd: 132, alt: 210, hdg: 74, px: 0, py: 0, whipCharge: 0.5 });
  resetWorld(); say("HOOK THE BALLOON CRATES!");
}
function whipDrop() {
  if (!S.chain.length) { say("CHAIN EMPTY — HOOK A CRATE FIRST"); beep(180, 0.18, "square", 0.04); return; }
  const rp = proj(S.ringX, 0, S.ringZ), by = seaY(S.ringZ), p = planePose();
  const n = S.chain.length;
  S.chain.forEach((c, i) => S.flying.push({ col: c.col, k: -i * 0.09, x: p.x - 44 - i * 62, y: p.y + 108 + i * 30,
    x0: p.x - 44 - i * 62, y0: p.y + 108 + i * 30, x1: rp.x + (i - n / 2) * 26, y1: by + (i % 2) * 10 }));
  const aim = 1 - clamp(Math.abs(S.px - S.ringX) * 0.8 + Math.abs(S.alt - S.ringAlt) / 600 + Math.abs(S.ringZ - 0.72) * 0.9, 0, 1);
  const pts = Math.round(n * 120 * S.combo * (0.45 + aim * 0.85) * (0.7 + S.whipCharge * 0.6));
  S.score += pts; S.delivered += n; S.lastDropN = n; S.bestCombo = Math.max(S.bestCombo, S.combo);
  say("WHIP DROP +" + pts + (aim > 0.8 ? " · DEAD CENTRE!" : ""));
  S.chain = []; S.combo = 1; S.whipCharge = 0; S.shake = 0.5; S.flash = 0.7;
  [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22, "triangle", 0.07), i * 85));
}
function update(dt) {
  S.t += dt;
  S.msgT = Math.max(0, S.msgT - dt); S.shake = Math.max(0, S.shake - dt * 1.6); S.flash = Math.max(0, S.flash - dt * 2);
  const cruise = S.mode !== "play";
  let steer = 0, climb = 0;
  if (!cruise) {
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    if (keys.ArrowUp || keys.KeyW) climb += 1;
    if (keys.ArrowDown || keys.KeyS) climb -= 1;
    if (mouseX !== null && S.t - mouseT < 2.5) { steer += clamp((mouseX - 0.5) * 2.4, -1, 1); climb += clamp((0.45 - mouseY) * 2.4, -1, 1); }
  } else { steer = Math.sin(S.t * 0.5) * 0.35; climb = Math.sin(S.t * 0.37) * 0.3; }
  S.bank = lerp(S.bank, clamp(steer, -1, 1), dt * 4.5);
  S.px = clamp(S.px + S.bank * dt * 0.85, -1, 1);
  S.py = clamp(S.py + clamp(climb, -1, 1) * dt * 0.8, -1, 1);
  S.hdg = ((S.hdg + S.bank * dt * 26) % 360 + 360) % 360;
  const boost = !cruise && (keys.ShiftLeft || keys.ShiftRight);
  S.throttle = lerp(S.throttle, boost ? 1 : 0.62, dt * 2);
  const targetSpd = 96 + S.throttle * 118 - S.chain.length * 4 - Math.max(climb, 0) * 16;
  S.spd = lerp(S.spd, targetSpd, dt * 1.4);
  S.alt = clamp(lerp(S.alt, 210 + S.py * 230, dt * 1.8), 18, 520);
  S.dist += S.spd * dt * 0.09;
  if (S.alt < 60 && !cruise) S.whipCharge = clamp(S.whipCharge + dt * 0.16, 0, 1);
  // world flows toward camera
  const flow = dt * (0.028 + S.spd / 5200);
  S.islands.forEach(i => { i.z += flow * 0.55; if (i.z > 0.98) { i.z = 0.10; i.x = rr(-1.5, 1.5); i.seed = Math.round(rr(1, 9999)); } });
  S.clouds.forEach(c => { c.z += flow * 1.25; if (c.z > 1.0) { c.z = 0.12; c.x = (rnd() > 0.5 ? 1 : -1) * rr(0.55, 1.25); } });
  S.gulls.forEach(g => { g.z += flow; if (g.z > 1) { g.z = 0.12; g.x = rr(-1, 1); } });
  S.ringZ += flow * 0.8; if (S.ringZ > 0.96) { S.ringZ = 0.24; S.ringX = rr(-0.55, 0.55); S.ringAlt = rr(70, 220); }
  if (cruise) return;
  S.timeLeft -= dt;
  if (S.timeLeft <= 0) {
    S.mode = "log"; S.logGrade = S.delivered >= 12 ? "GREASED · 2W/2R" : S.delivered >= 6 ? "FIRM · 3W/1R" : "SPLASHDOWN · 4R";
    beep(392, 0.4, "triangle", 0.07); return;
  }
  // balloons approach; hook on contact
  S.balloons.forEach(b => {
    b.z += flow * 1.05;
    if (b.z > 0.98) { b.z = rr(0.12, 0.3); b.x = rr(-0.75, 0.75); b.alt = rr(60, 340); b.got = false; }
    if (!b.got && b.z > 0.78 && Math.abs(b.x - S.px) < 0.30 && Math.abs(b.alt - S.alt) < 105) {
      b.got = true;
      if (S.chain.length < 6) {
        S.chain.push({ col: b.col }); S.hooked++; S.combo = Math.min(1 + S.chain.length, 7);
        say("HOOKED! CHAIN ×" + S.chain.length + " · COMBO ×" + S.combo);
        beep(660 + S.chain.length * 90, 0.16, "triangle", 0.07);
        for (let i = 0; i < 10; i++) S.sparks.push({ x: W / 2 + S.px * 300, y: 380, r: rr(2, 4.5), col: C.gold, a: 1, vx: rr(-90, 90), vy: rr(-70, 30) });
      } else { S.score += 60; say("CHAIN FULL — +60 BONUS"); }
    }
  });
  // gold gates: thread the hoop for points and whip charge
  S.gates.forEach(g => { g.z += flow * 1.02;
    if (g.z > 0.98) { g.z = rr(0.14, 0.3); g.x = rr(-0.6, 0.6); g.alt = rr(90, 340); g.hit = false; }
    if (!g.hit && g.z > 0.78 && Math.pow((g.x - S.px) / 0.30, 2) + Math.pow((g.alt - S.alt) / 95, 2) <= 1) {
      g.hit = true; S.gatesHit++; S.score += 150;
      S.whipCharge = clamp(S.whipCharge + 0.34, 0, 1);
      say("GATE THREADED +150 · CHARGE UP"); beep(880, 0.2, "triangle", 0.07);
      for (let i = 0; i < 12; i++) S.sparks.push({ x: W / 2 + S.px * 300 + rr(-70, 70), y: 360 + rr(-60, 60), r: rr(2, 4.5), col: C.gold, a: 1, vx: rr(-70, 70), vy: rr(-50, 40) });
    } });
  // currents boost, storms snap
  S.currents.forEach(c => { c.z += flow; if (c.z > 0.98) { c.z = 0.15; c.x = rr(-0.6, 0.6); }
    if (c.z > 0.78 && Math.abs(c.x - S.px) < 0.34 && Math.abs(c.alt - S.alt) < 110) {
      S.whipCharge = clamp(S.whipCharge + dt * 0.5, 0, 1); S.spd += dt * 26; } });
  S.storms.forEach(st => { st.z += flow * 0.9; if (st.z > 0.98) { st.z = 0.15; st.x = rr(-0.9, 0.9); }
    if (st.z > 0.78 && Math.abs(st.x - S.px) < 0.3 && Math.abs(st.alt - S.alt) < 120 && S.chain.length) {
      S.chain = S.chain.slice(0, Math.max(0, S.chain.length - 2)); S.combo = 1 + S.chain.length;
      S.shake = 1; say("⚡ THUNDERHEAD SNAPPED THE CHAIN!"); beep(90, 0.5, "sawtooth", 0.08); st.z = 0.15; } });
  // flying crates land
  S.flying = S.flying.filter(f => {
    f.k += dt * 1.5; if (f.k < 0) return true;
    const k = clamp(f.k, 0, 1);
    f.x = lerp(f.x0, f.x1, k); f.y = lerp(f.y0, f.y1, k) - Math.sin(k * Math.PI) * 130;
    if (k >= 1) { S.splashes.push({ x: f.x1, y: f.y1, r: 12, a: 1 }); beep(300, 0.14, "sine", 0.05); return false; }
    return true;
  });
  S.splashes = S.splashes.filter(sp => { sp.r += dt * 90; sp.a -= dt * 0.8; return sp.a > 0; });
  if (S.sparks.length > 180) S.sparks.splice(0, S.sparks.length - 180);
  S.sparks = S.sparks.filter(sp => { sp.x += (sp.vx || 0) * dt; sp.y += (sp.vy || 0) * dt; sp.a -= dt * 1.4; return sp.a > 0; });
}

// ---------- input ----------
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("keydown", e => {
    keys[e.code] = true;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code) && e.preventDefault) e.preventDefault();
    if (e.repeat) return;
    if (e.code === "KeyM") S.muted = !S.muted;
    if (e.code === "Enter" && S.mode !== "play") startGame();
    if (e.code === "KeyR") startGame();
    if (e.code === "Space" && S.mode === "play") whipDrop();
  });
  document.addEventListener("keyup", e => { keys[e.code] = false; });
}
if (canvas.addEventListener) {
  canvas.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect();
    mouseX = (e.clientX - r.left) / r.width; mouseY = (e.clientY - r.top) / r.height; mouseT = S.t;
  });
  canvas.addEventListener("pointerdown", () => { if (S.mode !== "play") startGame(); else whipDrop(); });
}

// ---------- showcase states (real scene, staged numbers) ----------
function stageShot(name) {
  S.t = 3.2; S.dist = 40;
  // sparse sky for the cover: three balloon crates, strict near-big far-small
  S.balloons = [
    { x: -0.62, alt: 268, z: 0.34, col: "#ffb84d", got: false, bob: 1.2 },
    { x: 0.02, alt: 322, z: 0.58, col: "#2ec4b6", got: false, bob: 3.1 },
    { x: 0.58, alt: 296, z: 0.80, col: "#ffd166", got: false, bob: 5.0 },
  ];
  S.storms = [{ x: -1.05, alt: 330, z: 0.62 }, { x: 1.1, alt: 200, z: 0.9 }];
  S.currents = [{ x: -0.5, alt: 150, z: 0.42 }];
  const chain5 = CRATE_COLS.slice(0, 5).map(col => ({ col }));
  if (name === "title") {
    S.gates = [{ x: 0.85, alt: 380, z: 0.55, hit: false }, { x: -0.4, alt: 180, z: 0.9, hit: true }];
    Object.assign(S, { mode: "title", px: 0.52, py: 0.12, bank: -0.3, spd: 128, alt: 260, hdg: 68,
      chain: chain5.slice(0, 3), score: 0, combo: 4, delivered: 0, timeLeft: 90, whipCharge: 0.55, ringX: 0.3, ringZ: 0.6 });
  } else if (name === "whip") {
    S.gates = [{ x: -0.55, alt: 260, z: 0.50, hit: false }, { x: -0.55, alt: 260, z: 0.88, hit: true }];
    Object.assign(S, { mode: "whip", px: -0.08, py: -0.72, bank: 0.66, spd: 218, alt: 47, hdg: 112,
      chain: [], score: 5447, combo: 6, delivered: 11, hooked: 16, timeLeft: 41, whipCharge: 0.09, ringX: 0.1, ringZ: 0.42, flash: 0.4 });
    const rp = proj(S.ringX, 0, S.ringZ), by = seaY(S.ringZ), p = planePose();
    S.flying = CRATE_COLS.slice(0, 5).map((col, i) => {
      const k = 0.34 + i * 0.13, x0 = p.x - 44 - i * 62, y0 = p.y + 108 + i * 30;
      const x1 = rp.x + (i - 2) * 30, y1 = by + (i % 2) * 10;
      return { col, k, x0, y0, x1, y1, x: lerp(x0, x1, k), y: lerp(y0, y1, k) - Math.sin(k * Math.PI) * 130 };
    });
    S.splashes = [{ x: rp.x - 66, y: by + 8, r: 34, a: 0.9 }, { x: rp.x + 52, y: by + 14, r: 22, a: 0.8 }];
  } else if (name === "log") {
    S.gates = [{ x: -0.62, alt: 240, z: 0.8, hit: true }];
    Object.assign(S, { mode: "log", px: -0.42, py: -0.55, bank: 0.16, spd: 68, alt: 12, hdg: 90,
      chain: [], score: 5120, combo: 1, bestCombo: 6, delivered: 17, hooked: 19, timeLeft: 0, whipCharge: 0.3, ringX: -0.3, ringZ: 0.55 });
  } else { // play — the cover
    S.gates = [{ x: 0.10, alt: 238, z: 0.50, hit: false }, { x: -0.52, alt: 150, z: 0.88, hit: true }];
    Object.assign(S, { mode: "play", px: -0.20, py: -0.10, bank: -0.52, spd: 147, alt: 213, hdg: 74,
      chain: chain5, score: 1847, combo: 6, delivered: 6, hooked: 11, timeLeft: 63, whipCharge: 0.73, ringX: 0.26, ringZ: 0.56 });
    S.msg = ""; S.msgT = 0;
  }
  draw();
}
if (SHOT) {
  stageShot(SHOT);
} else if (typeof requestAnimationFrame === "function") {
  let last = performance.now();
  const frame = now => {
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    update(dt); draw(); requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} else {
  draw();
}
