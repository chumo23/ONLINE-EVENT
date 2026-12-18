// Generates the fairy-tale cabin models in apps/client/public/assets/custom/ (made for this
// project, CC0). Flat-shaded low poly, one glTF primitive per material, no textures.
//
// Conventions (so they can replace the old city buildings 1:1):
//   - 1 unit model, origin at the ground centre, door on the +z side at x = 0.
//   - Walls stop at z = ±0.42; the roof overhang reaches z = ±0.5 (same front as the old kits).
// Material names the client treats specially (see apps/client/src/map/modelCache.ts):
//   "window-glow"  warm self-lit windows        "lamp-glow"  door lamp
//   "twinkle-a-*" / "twinkle-b-*"  eave lights that blink in two alternating groups
//   "glow-pool"    soft additive light on the snow in front of the door
// Run: node scripts/make-cabins.mjs
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../apps/client/public/assets/custom");

const lin = (h) => [1, 3, 5].map((i) => {
  const c = parseInt(h.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; // sRGB -> linear
});

/** Materials: name -> { color, emissive? }. Plain colours are named by their hex. */
function model() {
  const parts = new Map();
  const mats = new Map();
  const use = (mat) => {
    const m = typeof mat === "string" ? { name: mat, color: mat } : mat;
    if (!mats.has(m.name)) mats.set(m.name, m);
    if (!parts.has(m.name)) parts.set(m.name, []);
    return parts.get(m.name);
  };
  const tri = (mat, a, b, c) => use(mat).push(a, b, c);
  const quad = (mat, a, b, c, d) => { tri(mat, a, b, c); tri(mat, a, c, d); };
  return { parts, mats, tri, quad };
}

function box(m, mat, x0, y0, z0, x1, y1, z1) {
  m.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  m.quad(mat, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  m.quad(mat, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  m.quad(mat, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  m.quad(mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  m.quad(mat, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
}

const WALL_Z = 0.42;
const ROOF_Z = 0.5;
const SNOW = "#f6f9fc";
const ICING = "#fffaf0";
const GLASS = { name: "window-glow", color: "#ffd98a", emissive: "#ffc65c" };
const LAMP = { name: "lamp-glow", color: "#ffe3a3", emissive: "#ffd27a" };
const POOL = { name: "glow-pool", color: "#ffc46b" };
const BULBS = [
  { name: "twinkle-a-red", color: "#ff5a4f", emissive: "#ff3b30" },
  { name: "twinkle-b-gold", color: "#ffd75e", emissive: "#ffc93c" },
  { name: "twinkle-a-green", color: "#5fe08a", emissive: "#2fd46a" },
  { name: "twinkle-b-blue", color: "#6fb6ff", emissive: "#4aa3ff" },
];

/**
 * A house body with a gable roof (ridge along z, gable facing the door).
 * o: { w, h, rise, wall, roof, logs?, logLine? }
 */
function house(m, o) {
  const hw = o.w / 2, h = o.h, r = o.rise, t = 0.05, side = 0.07;
  // Walls
  box(m, o.wall, -hw, 0, -WALL_Z, hw, h, WALL_Z);
  if (o.logs) {
    // Log lines: thin darker bands on all four walls.
    for (let y = 0.1; y < h - 0.02; y += 0.11) {
      box(m, o.logLine, -hw - 0.008, y, WALL_Z - 0.004, hw + 0.008, y + 0.018, WALL_Z + 0.008);
      box(m, o.logLine, -hw - 0.008, y, -WALL_Z - 0.008, hw + 0.008, y + 0.018, -WALL_Z + 0.004);
      box(m, o.logLine, hw - 0.004, y, -WALL_Z, hw + 0.008, y + 0.018, WALL_Z);
      box(m, o.logLine, -hw - 0.008, y, -WALL_Z, -hw + 0.004, y + 0.018, WALL_Z);
    }
    // Crossed log ends at the corners.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m, o.logLine, sx * hw - 0.03, 0, sz * WALL_Z - 0.03, sx * hw + 0.03, h, sz * WALL_Z + 0.03);
  } else {
    // White corner trim.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m, ICING, sx * hw - 0.022, 0, sz * WALL_Z - 0.022, sx * hw + 0.022, h, sz * WALL_Z + 0.022);
  }
  // Stone base
  box(m, "#8d8f96", -hw - 0.015, 0, -WALL_Z - 0.015, hw + 0.015, 0.06, WALL_Z + 0.015);
  // Gables
  for (const z of [WALL_Z, -WALL_Z]) {
    const f = z > 0;
    if (f) m.tri(o.wall, [-hw, h, z], [hw, h, z], [0, h + r, z]);
    else m.tri(o.wall, [hw, h, z], [-hw, h, z], [0, h + r, z]);
  }
  // Roof: snow on top, coloured underside and edges.
  const k = r / hw;
  const ex = hw + side, ey = h - side * k + t, H = h + r + t;
  const z1 = ROOF_Z, z0 = -ROOF_Z;
  m.quad(SNOW, [0, H, z1], [ex, ey, z1], [ex, ey, z0], [0, H, z0]);
  m.quad(SNOW, [0, H, z0], [-ex, ey, z0], [-ex, ey, z1], [0, H, z1]);
  m.quad(o.roof, [0, H - t, z0], [ex, ey - t, z0], [ex, ey - t, z1], [0, H - t, z1]);
  m.quad(o.roof, [0, H - t, z1], [-ex, ey - t, z1], [-ex, ey - t, z0], [0, H - t, z0]);
  m.quad(o.roof, [0, H - t, z1], [ex, ey - t, z1], [ex, ey, z1], [0, H, z1]);
  m.quad(o.roof, [-ex, ey - t, z1], [0, H - t, z1], [0, H, z1], [-ex, ey, z1]);
  m.quad(o.roof, [ex, ey - t, z0], [0, H - t, z0], [0, H, z0], [ex, ey, z0]);
  m.quad(o.roof, [0, H - t, z0], [-ex, ey - t, z0], [-ex, ey, z0], [0, H, z0]);
  m.quad(o.roof, [ex, ey - t, z1], [ex, ey - t, z0], [ex, ey, z0], [ex, ey, z1]);
  m.quad(o.roof, [-ex, ey - t, z0], [-ex, ey - t, z1], [-ex, ey, z1], [-ex, ey, z0]);
  // Snow lip hanging over the eaves.
  box(m, SNOW, ex - 0.03, ey - t - 0.025, z0, ex + 0.012, ey, z1);
  box(m, SNOW, -ex - 0.012, ey - t - 0.025, z0, -ex + 0.03, ey, z1);

  // Gingerbread icing scallops under the front roof edge, and eave lights.
  const roofAt = (x) => H - t - Math.abs(x) * k; // underside height above x
  const n = Math.max(6, Math.round(o.w * 9));
  for (let i = 0; i < n; i++) {
    const xa = -ex + (i / n) * 2 * ex, xb = -ex + ((i + 1) / n) * 2 * ex, xm = (xa + xb) / 2;
    const ya = roofAt(xa), yb = roofAt(xb), ym = roofAt(xm) - 0.045;
    m.tri(ICING, [xa, ya, z1 + 0.004], [xm, ym, z1 + 0.004], [xb, yb, z1 + 0.004]);
  }
  const bulbs = Math.max(8, Math.round(o.w * 12));
  for (let i = 0; i <= bulbs; i++) {
    const x = -ex + 0.03 + (i / bulbs) * (2 * ex - 0.06);
    const y = roofAt(x) - 0.06;
    const s = 0.016;
    box(m, BULBS[i % BULBS.length], x - s, y - s, z1 - 0.01, x + s, y + s, z1 + 0.022);
  }
  return { H, roofAt, ex, ey, k };
}

function windowAt(m, x, y, w, h, frame = ICING, bars = "#6b4a33", z = WALL_Z) {
  box(m, frame, x - w / 2 - 0.02, y - h / 2 - 0.02, z, x + w / 2 + 0.02, y + h / 2 + 0.02, z + 0.012);
  m.quad(GLASS, [x - w / 2, y - h / 2, z + 0.014], [x + w / 2, y - h / 2, z + 0.014], [x + w / 2, y + h / 2, z + 0.014], [x - w / 2, y + h / 2, z + 0.014]);
  box(m, bars, x - 0.007, y - h / 2, z + 0.012, x + 0.007, y + h / 2, z + 0.02);
  box(m, bars, x - w / 2, y - 0.007, z + 0.012, x + w / 2, y + 0.007, z + 0.02);
  // Snow on the sill
  box(m, SNOW, x - w / 2 - 0.03, y - h / 2 - 0.035, z, x + w / 2 + 0.03, y - h / 2 - 0.018, z + 0.04);
}

/** Side windows on the ±x walls. */
function sideWindows(m, hw, ys, w = 0.12, h = 0.12) {
  for (const y of ys) for (const zc of [-0.18, 0.18]) {
    for (const s of [-1, 1]) {
      const x = s * hw;
      const xo = x + s * 0.012, xg = x + s * 0.014;
      // Frame (thin box) and glass quad facing outward.
      box(m, ICING, Math.min(x, xo), y - h / 2 - 0.02, zc - w / 2 - 0.02, Math.max(x, xo), y + h / 2 + 0.02, zc + w / 2 + 0.02);
      if (s > 0) m.quad(GLASS, [xg, y - h / 2, zc + w / 2], [xg, y - h / 2, zc - w / 2], [xg, y + h / 2, zc - w / 2], [xg, y + h / 2, zc + w / 2]);
      else m.quad(GLASS, [xg, y - h / 2, zc - w / 2], [xg, y - h / 2, zc + w / 2], [xg, y + h / 2, zc + w / 2], [xg, y + h / 2, zc - w / 2]);
    }
  }
}

function door(m, w, h, color = "#5a3a26", z = WALL_Z) {
  box(m, ICING, -w / 2 - 0.025, 0.04, z, w / 2 + 0.025, h + 0.025, z + 0.01);
  box(m, color, -w / 2, 0.04, z, w / 2, h, z + 0.018);
  box(m, "#e2b04a", w / 4 - 0.012, h * 0.45, z + 0.018, w / 4 + 0.008, h * 0.45 + 0.02, z + 0.03); // knob
  // Wreath: a ring of small green blocks and a red bow.
  const cy = h * 0.72, rr = Math.min(0.06, w * 0.32);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = Math.cos(a) * rr, y = cy + Math.sin(a) * rr, s = 0.018;
    box(m, i % 3 === 0 ? "#2f7a4a" : "#1f5c38", x - s, y - s, z + 0.018, x + s, y + s, z + 0.04);
  }
  box(m, "#d8343a", -0.02, cy - rr - 0.02, z + 0.02, 0.02, cy - rr + 0.012, z + 0.045);
  // Door lamp and the warm pool of light on the snow.
  box(m, "#2b2b30", w / 2 + 0.05, h * 0.75, z, w / 2 + 0.09, h * 0.75 + 0.07, z + 0.05);
  box(m, LAMP, w / 2 + 0.055, h * 0.75 + 0.008, z + 0.005, w / 2 + 0.085, h * 0.75 + 0.06, z + 0.052);
  m.quad(POOL, [-0.42, 0.006, z + 0.03], [0.42, 0.006, z + 0.03], [0.42, 0.006, z + 0.5], [-0.42, 0.006, z + 0.5]);
  // Doorstep
  box(m, "#9a9ca3", -w / 2 - 0.05, 0, z, w / 2 + 0.05, 0.04, z + 0.07);
}

function chimney(m, x, z, roofAt, color = "#9b5a48") {
  const base = roofAt(x) - 0.05, top = base + 0.32;
  box(m, color, x - 0.06, base, z - 0.06, x + 0.06, top, z + 0.06);
  box(m, "#6e3d31", x - 0.075, top - 0.04, z - 0.075, x + 0.075, top, z + 0.075);
  box(m, SNOW, x - 0.07, top, z - 0.07, x + 0.07, top + 0.02, z + 0.07);
  return { x, y: top + 0.03, z };
}

const CHIMNEYS = {};

function cottage(name, o) {
  const m = model();
  const { roofAt } = house(m, o);
  door(m, 0.16, 0.3);
  windowAt(m, -o.w * 0.28, 0.3, 0.14, 0.14);
  windowAt(m, o.w * 0.28, 0.3, 0.14, 0.14);
  windowAt(m, 0, o.h + o.rise * 0.42, 0.11, 0.11); // attic
  sideWindows(m, o.w / 2, [0.3]);
  CHIMNEYS[name] = chimney(m, o.w * 0.22, -0.15, roofAt);
  return m;
}

function tall(name, o) {
  const m = model();
  const { roofAt } = house(m, o);
  door(m, 0.15, 0.28);
  for (const y of [0.3, 0.68]) for (const x of [-0.24, 0.24]) if (!(y < 0.5 && Math.abs(x) < 0.1)) windowAt(m, x, y, 0.13, 0.15);
  windowAt(m, 0, 0.68, 0.1, 0.15);
  windowAt(m, 0, o.h + o.rise * 0.4, 0.1, 0.12);
  sideWindows(m, o.w / 2, [0.3, 0.68]);
  // Small balcony with icing rail.
  box(m, "#6b4a33", -0.2, 0.5, WALL_Z, 0.2, 0.52, WALL_Z + 0.08);
  box(m, ICING, -0.2, 0.52, WALL_Z + 0.07, 0.2, 0.58, WALL_Z + 0.08);
  CHIMNEYS[name] = chimney(m, -o.w * 0.2, 0.1, roofAt);
  return m;
}

function shop(name, o) {
  const m = model();
  const { roofAt } = house(m, o);
  door(m, 0.18, 0.32);
  // Big shop windows on both sides of the door.
  windowAt(m, -o.w * 0.28, 0.27, 0.3, 0.2);
  windowAt(m, o.w * 0.28, 0.27, 0.3, 0.2);
  windowAt(m, 0, o.h + o.rise * 0.4, 0.14, 0.12);
  sideWindows(m, o.w / 2, [0.3]);
  // Striped awning over the windows.
  for (const s of [-1, 1]) {
    const cx = s * o.w * 0.28, w = 0.38;
    for (let i = 0; i < 6; i++) {
      const xa = cx - w / 2 + (i / 6) * w, xb = xa + w / 6;
      const c = i % 2 ? ICING : o.awning;
      m.quad(c, [xa, 0.44, WALL_Z + 0.12], [xb, 0.44, WALL_Z + 0.12], [xb, 0.5, WALL_Z], [xa, 0.5, WALL_Z]);
    }
  }
  // Sign board above the door.
  box(m, "#6b4a33", -0.16, o.h - 0.08, WALL_Z, 0.16, o.h + 0.02, WALL_Z + 0.02);
  box(m, o.sign, -0.14, o.h - 0.065, WALL_Z + 0.02, 0.14, o.h + 0.005, WALL_Z + 0.026);
  CHIMNEYS[name] = chimney(m, -o.w * 0.25, -0.1, roofAt);
  return m;
}

/** Tiny pixel font for signs (3 × 5 cells per letter). */
const PIXEL_FONT = {
  G: ["###", "#..", "#.#", "#.#", "###"],
  A: [".#.", "#.#", "###", "#.#", "#.#"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  E: ["###", "#..", "##.", "#..", "###"],
  S: ["###", "#..", "###", "..#", "###"],
};
/** Writes `text` centred at (cx, cy) on the plane z (facing +z), each cell `px` wide. */
function pixelText(m, mat, text, cx, cy, z, px) {
  const w = (text.length * 4 - 1) * px, x0 = cx - w / 2, y0 = cy + 2.5 * px;
  [...text].forEach((ch, i) => PIXEL_FONT[ch].forEach((row, r) => [...row].forEach((c, k) => {
    if (c !== "#") return;
    const x = x0 + (i * 4 + k) * px, y = y0 - (r + 1) * px;
    box(m, mat, x, y, z, x + px, y + px, z + 0.008);
  })));
}
/** Pips of a die face: `n` dots on a square of half-size `s` centred at c, on the face given by axis. */
function diePips(m, mat, n, c, s, face) {
  const L = { 1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]] }[n];
  const d = s * 0.5, r = s * 0.15, e = 0.004;
  for (const [a, b] of L) {
    const u = a * d, v = b * d;
    if (face === "z") box(m, mat, c[0] + u - r, c[1] + v - r, c[2], c[0] + u + r, c[1] + v + r, c[2] + e);
    else if (face === "x") box(m, mat, c[0], c[1] + v - r, c[2] - u - r, c[0] + e, c[1] + v + r, c[2] - u + r);
    else if (face === "-x") box(m, mat, c[0] - e, c[1] + v - r, c[2] + u - r, c[0], c[1] + v + r, c[2] + u + r);
    else box(m, mat, c[0] + u - r, c[1], c[2] - v - r, c[0] + u + r, c[1] + e, c[2] - v + r);
  }
}
/** A die of half-size s centred at (x, y, z) with pips on the top, front and both sides. */
function die(m, x, y, z, s, body = "#fbf7f0", pip = "#24201f") {
  box(m, body, x - s, y - s, z - s, x + s, y + s, z + s);
  diePips(m, pip, 5, [x, y + s, z], s, "y");
  diePips(m, pip, 1, [x, y, z + s], s, "z");
  diePips(m, pip, 3, [x + s, y, z], s, "x");
  diePips(m, pip, 4, [x - s, y, z], s, "-x");
}
/** A board-game pawn: base, tapered body, collar and round head (height ≈ 1.6 × s). */
function pawn(m, x, z, s, color, rim) {
  ellipsoid(m, rim, [x, 0.07 * s, z], [0.42 * s, 0.08 * s, 0.42 * s], { seg: 14, rings: 6 });
  ellipsoid(m, color, [x, 0.12 * s, z], [0.36 * s, 0.1 * s, 0.36 * s], { seg: 14, rings: 6 });
  cone(m, color, [x, 0.12 * s, z], [x, 1.15 * s, z], 0.3 * s, 14);
  ellipsoid(m, rim, [x, 1.04 * s, z], [0.2 * s, 0.05 * s, 0.2 * s], { seg: 14, rings: 4 });
  ellipsoid(m, color, [x, 1.3 * s, z], [0.24 * s, 0.24 * s, 0.24 * s], { seg: 14, rings: 10 });
}
const TOY = ["#e2413b", "#ffcf4a", "#3d8bd9", "#3fae5a", "#ff8a3c", "#a557d6"];
const MARQUEE = { name: "lamp-glow", color: "#ffe3a3", emissive: "#ffd27a" };

/**
 * Game House: a purple toy-box building with stacked toy-block towers at the corners, a
 * light-up "GAMES" marquee over a yellow door, a checkerboard band, striped awnings, and a
 * giant die and pawn on the roof.
 */
function gameHouse(name) {
  const o = { w: 1.5, h: 0.66, rise: 0.4, wall: "#5b3a8c", roof: "#1f8a8a" };
  const m = model();
  const hw = o.w / 2, Z = WALL_Z;
  const { H, roofAt } = house(m, o);
  // Checkerboard band along the base of the walls.
  const sq = 0.05;
  for (let i = 0; i * sq < o.w - 1e-6; i++)
    for (let j = 0; j < 2; j++) {
      const x = -hw + i * sq, y = 0.07 + j * sq, c = (i + j) % 2 ? "#fbf7f0" : "#24201f";
      m.quad(c, [x, y, Z + 0.004], [x + sq, y, Z + 0.004], [x + sq, y + sq, Z + 0.004], [x, y + sq, Z + 0.004]);
      m.quad(c, [x + sq, y, -Z - 0.004], [x, y, -Z - 0.004], [x, y + sq, -Z - 0.004], [x + sq, y + sq, -Z - 0.004]);
    }
  for (let i = 0; i * sq < 2 * Z - 1e-6; i++)
    for (let j = 0; j < 2; j++) {
      const z = -Z + i * sq, y = 0.07 + j * sq, c = (i + j) % 2 ? "#fbf7f0" : "#24201f";
      m.quad(c, [hw + 0.004, y, z + sq], [hw + 0.004, y, z], [hw + 0.004, y + sq, z], [hw + 0.004, y + sq, z + sq]);
      m.quad(c, [-hw - 0.004, y, z], [-hw - 0.004, y, z + sq], [-hw - 0.004, y + sq, z + sq], [-hw - 0.004, y + sq, z]);
    }
  // Yellow door with a round porthole, under a teal canopy.
  door(m, 0.2, 0.34, "#ffcf4a");
  box(m, "#1f8a8a", -0.15, 0.34, Z, 0.15, 0.37, Z + 0.1);
  // Windows with candy frames and striped awnings.
  for (const sx of [-1, 1]) {
    windowAt(m, sx * o.w * 0.29, 0.25, 0.28, 0.18, sx < 0 ? "#ff7ab8" : "#43c6c6", "#3d2a6b");
    const cx = sx * o.w * 0.29, w = 0.36;
    for (let i = 0; i < 6; i++) {
      const xa = cx - w / 2 + (i / 6) * w, xb = xa + w / 6;
      m.quad(i % 2 ? "#ffcf4a" : "#a557d6", [xa, 0.4, Z + 0.12], [xb, 0.4, Z + 0.12], [xb, 0.46, Z], [xa, 0.46, Z]);
    }
  }
  sideWindows(m, hw, [0.3]);
  // Marquee: red board, gold rim, "GAMES" in lit letters, bulbs all round.
  const bw = 0.2, by0 = 0.47, by1 = 0.62;
  box(m, "#e9b949", -bw - 0.015, by0 - 0.015, Z, bw + 0.015, by1 + 0.015, Z + 0.02);
  box(m, "#c8302f", -bw, by0, Z + 0.02, bw, by1, Z + 0.03);
  pixelText(m, MARQUEE, "GAMES", 0, (by0 + by1) / 2, Z + 0.03, 0.017);
  const bulb = (x, y) => box(m, BULBS[Math.round((x + y) * 97) % BULBS.length], x - 0.009, y - 0.009, Z + 0.022, x + 0.009, y + 0.009, Z + 0.038);
  for (let i = 0; i <= 10; i++) { const x = -bw + (i / 10) * 2 * bw; bulb(x, by0 - 0.008); bulb(x, by1 + 0.008); }
  for (let i = 1; i < 4; i++) { const y = by0 + (i / 4) * (by1 - by0); bulb(-bw - 0.008, y); bulb(bw + 0.008, y); }
  // Toy-block towers at the four corners, rising above the eaves.
  const bs = 0.075;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (hw + 0.01), z = sz * Z;
    for (let k = 0; k < 6; k++) {
      const off = (k % 2 ? 0.012 : -0.012) * sx;
      box(m, TOY[(k + (sx > 0 ? 2 : 0) + (sz > 0 ? 0 : 1)) % TOY.length], x - bs + off, k * 2 * bs * 0.82, z - bs, x + bs + off, (k * 2 + 2) * bs * 0.82, z + bs);
    }
    // a little gold star on top of each tower
    box(m, MARQUEE, x - 0.03, 12 * bs * 0.82, z - 0.03, x + 0.03, 12 * bs * 0.82 + 0.06, z + 0.03);
  }
  // Giant die and a pawn on the roof ridge.
  die(m, -0.3, H + 0.06, 0, 0.09);
  const py = H - 0.02;
  ellipsoid(m, "#e2413b", [0.3, py + 0.02, 0], [0.07, 0.025, 0.07], { seg: 12, rings: 5 });
  cone(m, "#e2413b", [0.3, py + 0.02, 0], [0.3, py + 0.2, 0], 0.055, 12);
  ellipsoid(m, "#b52f2a", [0.3, py + 0.18, 0], [0.04, 0.012, 0.04], { seg: 12, rings: 4 });
  ellipsoid(m, "#e2413b", [0.3, py + 0.23, 0], [0.045, 0.045, 0.045], { seg: 12, rings: 8 });
  CHIMNEYS[name] = chimney(m, 0.05, -0.2, roofAt, "#ffcf4a");
  return m;
}

/** Giant die (1 m), for yards and rooms. */
function giantDie() {
  const m = model();
  die(m, 0, 0.5, 0, 0.5);
  return m;
}
/** Giant board-game pawn (~1.6 m). */
function gamePawn(color, rim) {
  const m = model();
  pawn(m, 0, 0, 1, color, rim);
  return m;
}
/** A bunch of balloons on strings tied to a little weight (~2.3 m tall). */
function balloonBunch() {
  const m = model();
  box(m, "#5a3a26", -0.08, 0, -0.08, 0.08, 0.14, 0.08);
  const spots = [[0, 2.15, 0], [-0.32, 1.95, 0.1], [0.32, 1.98, -0.06], [-0.12, 1.72, -0.24], [0.18, 1.7, 0.24]];
  spots.forEach((p, i) => {
    beam(m, "#f4f1ea", [0, 0.14, 0], [p[0], p[1] - 0.26, p[2]], 0.012);
    ellipsoid(m, TOY[i], p, [0.2, 0.25, 0.2], { seg: 12, rings: 8 });
    cone(m, TOY[i], [p[0], p[1] - 0.24, p[2]], [p[0], p[1] - 0.3, p[2]], 0.04, 6);
  });
  return m;
}
/** Arcade cabinet (0.8 × 1.75 m) with a glowing screen, joystick and buttons. */
function arcadeMachine(body, art) {
  const m = model();
  const SCREEN = { name: "arcade-screen", color: "#7ff0ff", emissive: "#2ad4ff" };
  box(m, body, -0.4, 0, -0.35, 0.4, 0.95, 0.35); // lower cabinet
  box(m, body, -0.4, 0.95, -0.35, 0.4, 1.75, 0.0); // upper body (screen recess in front)
  box(m, "#1b1430", -0.34, 1.02, 0.0, 0.34, 1.5, 0.02); // bezel
  m.quad(SCREEN, [-0.3, 1.06, 0.03], [0.3, 1.06, 0.03], [0.3, 1.46, 0.03], [-0.3, 1.46, 0.03]);
  // pixel invaders on the screen
  for (const [x, y] of [[-0.18, 1.36], [0, 1.36], [0.18, 1.36], [-0.09, 1.24], [0.09, 1.24]]) box(m, "#ff4fb0", x - 0.035, y - 0.025, 0.031, x + 0.035, y + 0.025, 0.036);
  box(m, "#ffcf4a", -0.03, 1.1, 0.031, 0.03, 1.14, 0.036);
  // marquee
  box(m, { name: "arcade-marquee", color: "#ffe08a", emissive: "#ffb43c" }, -0.38, 1.58, 0.0, 0.38, 1.72, 0.05);
  // slanted control panel
  m.quad("#2b2050", [-0.4, 0.95, 0.35], [0.4, 0.95, 0.35], [0.4, 1.02, 0.02], [-0.4, 1.02, 0.02]);
  beam(m, "#24201f", [-0.16, 0.98, 0.2], [-0.16, 1.07, 0.2], 0.025);
  ellipsoid(m, "#e2413b", [-0.16, 1.09, 0.2], [0.04, 0.04, 0.04], { seg: 8, rings: 6 });
  for (const [i, x] of [0.05, 0.15, 0.25].entries()) ellipsoid(m, TOY[(i + 1) % TOY.length], [x, 0.99, 0.2], [0.03, 0.015, 0.03], { seg: 8, rings: 4 });
  // side art stripes
  for (const sx of [-1, 1]) {
    box(m, art, sx * 0.4 - (sx > 0 ? 0 : 0.006), 0.2, -0.3, sx * 0.4 + (sx > 0 ? 0.006 : 0), 0.3, 0.3);
    box(m, art, sx * 0.4 - (sx > 0 ? 0 : 0.006), 1.2, -0.3, sx * 0.4 + (sx > 0 ? 0.006 : 0), 1.3, -0.02);
  }
  box(m, "#24201f", -0.1, 0.3, 0.35, 0.1, 0.42, 0.356); // coin slot plate
  return m;
}
/** Claw machine: pink cabinet, see-through cage (corner posts), a pile of plush toys, lit top. */
function clawMachine() {
  const m = model();
  box(m, "#ff7ab8", -0.45, 0, -0.45, 0.45, 0.85, 0.45);
  box(m, "#ffcf4a", -0.47, 0.82, -0.47, 0.47, 0.88, 0.47);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m, "#fbf7f0", sx * 0.44 - 0.025, 0.88, sz * 0.44 - 0.025, sx * 0.44 + 0.025, 1.75, sz * 0.44 + 0.025);
  box(m, { name: "claw-top", color: "#ffe08a", emissive: "#ff9ad0" }, -0.47, 1.75, -0.47, 0.47, 1.95, 0.47);
  for (let i = 0; i < 9; i++) {
    const x = -0.28 + (i % 3) * 0.28, z = -0.28 + Math.floor(i / 3) * 0.28;
    ellipsoid(m, TOY[i % TOY.length], [x, 0.98, z], [0.11, 0.1, 0.11], { seg: 8, rings: 6 });
  }
  beam(m, "#c9ccd4", [0.1, 1.75, 0], [0.1, 1.4, 0], 0.02);
  for (const a of [0, 2.1, 4.2]) beam(m, "#c9ccd4", [0.1, 1.4, 0], [0.1 + Math.sin(a) * 0.08, 1.3, Math.cos(a) * 0.08], 0.018);
  box(m, "#24201f", -0.2, 0.5, 0.45, 0.2, 0.62, 0.456); // prize flap
  return m;
}
/** Squashy bean bag (~0.9 m across). */
function beanbag(color) {
  const m = model();
  ellipsoid(m, color, [0, 0.28, 0], [0.48, 0.28, 0.45], { seg: 14, rings: 8, xf: (p) => [p[0], p[1] + (p[2] < 0 ? Math.max(0, -p[2]) * 0.6 : 0), p[2]] });
  return m;
}
/** Green-felt card table with cards and chip stacks (~1.3 m). */
function cardTable() {
  const m = model();
  box(m, WOOD_D, -0.06, 0, -0.06, 0.06, 0.72, 0.06);
  box(m, WOOD_D, -0.35, 0, -0.35, 0.35, 0.04, 0.35);
  box(m, WOOD, -0.68, 0.72, -0.68, 0.68, 0.78, 0.68);
  box(m, "#1f7a4a", -0.62, 0.78, -0.62, 0.62, 0.785, 0.62);
  for (const [x, z, r] of [[-0.25, 0.3, 0], [0.3, 0.25, 1], [0.25, -0.3, 0], [-0.3, -0.25, 1]]) {
    box(m, "#fbf7f0", x - (r ? 0.1 : 0.07), 0.786, z - (r ? 0.07 : 0.1), x + (r ? 0.1 : 0.07), 0.792, z + (r ? 0.07 : 0.1));
    box(m, "#e2413b", x - 0.02, 0.792, z - 0.02, x + 0.02, 0.795, z + 0.02);
  }
  for (const [x, z, c, n] of [[0, 0, "#e2413b", 5], [0.12, 0.05, "#3d8bd9", 3], [-0.1, 0.08, "#ffcf4a", 4]])
    for (let k = 0; k < n; k++) ellipsoid(m, k % 2 ? "#fbf7f0" : c, [x, 0.795 + k * 0.016 + 0.008, z], [0.045, 0.008, 0.045], { seg: 10, rings: 4 });
  return m;
}
/** Stack of big wooden letter blocks (~1.1 m). */
function toyBlocks() {
  const m = model();
  const s = 0.36;
  const put = (x, y, z, c) => {
    box(m, c, x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2);
    box(m, "#fbf7f0", x - s * 0.3, y + s * 0.2, z + s / 2, x + s * 0.3, y + s * 0.8, z + s / 2 + 0.006);
    box(m, c, x - s * 0.12, y + s * 0.32, z + s / 2 + 0.006, x + s * 0.12, y + s * 0.68, z + s / 2 + 0.01);
  };
  put(-0.38, 0, 0, TOY[0]); put(0, 0, 0.04, TOY[2]); put(0.38, 0, -0.02, TOY[3]);
  put(-0.19, s, 0.02, TOY[1]); put(0.19, s, 0, TOY[5]);
  put(0, 2 * s, 0.01, TOY[4]);
  return m;
}
/** Giant playing card on a stand (~1.8 m): ace of hearts. */
function giantCard() {
  const m = model();
  box(m, WOOD_D, -0.4, 0, -0.25, 0.4, 0.08, 0.15);
  box(m, "#fbf7f0", -0.55, 0.08, -0.03, 0.55, 1.68, 0.03);
  box(m, "#e9b949", -0.5, 0.13, 0.03, 0.5, 1.63, 0.034);
  box(m, "#fbf7f0", -0.47, 0.16, 0.034, 0.47, 1.6, 0.038);
  // big pixel heart
  const H = [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."];
  const px = 0.09;
  H.forEach((row, r) => [...row].forEach((c, k) => { if (c === "#") { const x = -3.5 * px + k * px, y = 1.18 - r * px; box(m, "#d8343a", x, y, 0.038, x + px, y + px, 0.044); } }));
  // corner "A"s
  for (const [x, y] of [[-0.42, 1.5], [0.32, 0.22]]) for (const [dx, dy] of [[0, 0], [0.02, 0.04], [0.04, 0.08], [0.06, 0.04], [0.08, 0], [0.02, 0.02], [0.06, 0.02]]) box(m, "#d8343a", x + dx, y + dy, 0.038, x + dx + 0.02, y + dy + 0.02, 0.044);
  return m;
}

function hall(name) {
  const o = { w: 1.5, h: 0.72, rise: 0.5, wall: "#efe0c2", roof: "#8c2b2b" };
  const m = model();
  const { roofAt, H } = house(m, o);
  // Grand double door
  door(m, 0.3, 0.42, "#6a2f22");
  for (const x of [-0.5, -0.3, 0.3, 0.5]) {
    windowAt(m, x, 0.26, 0.11, 0.18);
    windowAt(m, x, 0.56, 0.11, 0.14);
  }
  windowAt(m, 0, 0.6, 0.18, 0.12);
  // Round-ish gable window
  windowAt(m, 0, o.h + 0.2, 0.16, 0.16);
  sideWindows(m, o.w / 2, [0.3, 0.56]);
  // Bell tower on the ridge with a golden star.
  const ty = H - 0.04;
  box(m, "#efe0c2", -0.09, ty, -0.12, 0.09, ty + 0.26, 0.06);
  windowAt(m, 0, ty + 0.15, 0.08, 0.1, ICING, "#6b4a33", 0.06);
  box(m, "#8c2b2b", -0.12, ty + 0.26, -0.15, 0.12, ty + 0.3, 0.09);
  m.tri(SNOW, [-0.12, ty + 0.3, 0.09], [0.12, ty + 0.3, 0.09], [0, ty + 0.5, -0.03]);
  m.tri(SNOW, [0.12, ty + 0.3, -0.15], [-0.12, ty + 0.3, -0.15], [0, ty + 0.5, -0.03]);
  m.tri(SNOW, [0.12, ty + 0.3, 0.09], [0.12, ty + 0.3, -0.15], [0, ty + 0.5, -0.03]);
  m.tri(SNOW, [-0.12, ty + 0.3, -0.15], [-0.12, ty + 0.3, 0.09], [0, ty + 0.5, -0.03]);
  const star = { name: "lamp-glow", color: "#ffe08a", emissive: "#ffc93c" };
  box(m, star, -0.035, ty + 0.5, -0.05, 0.035, ty + 0.57, -0.01);
  box(m, star, -0.015, ty + 0.47, -0.04, 0.015, ty + 0.6, -0.02);
  // Columns by the door
  for (const x of [-0.24, 0.24]) box(m, ICING, x - 0.03, 0.04, WALL_Z, x + 0.03, 0.5, WALL_Z + 0.06);
  box(m, ICING, -0.3, 0.5, WALL_Z, 0.3, 0.55, WALL_Z + 0.08);
  CHIMNEYS[name] = chimney(m, 0.45, -0.2, roofAt, "#8d8f96");
  return m;
}

/** Santa: chunky low-poly figure, ~1 unit tall, facing +z. */
function santa() {
  const m = model();
  const RED = "#c8302f", FUR = "#fbf7f0", SKIN = "#f1c7a5", BLACK = "#24201f", GOLD = "#e9b949";
  box(m, BLACK, -0.17, 0, -0.08, -0.04, 0.12, 0.1); // boots
  box(m, BLACK, 0.04, 0, -0.08, 0.17, 0.12, 0.1);
  box(m, RED, -0.16, 0.12, -0.1, -0.03, 0.3, 0.08); // legs
  box(m, RED, 0.03, 0.12, -0.1, 0.16, 0.3, 0.08);
  box(m, RED, -0.24, 0.3, -0.16, 0.24, 0.66, 0.16); // belly / coat
  box(m, FUR, -0.25, 0.28, -0.17, 0.25, 0.34, 0.17); // coat hem
  box(m, FUR, -0.035, 0.34, 0.155, 0.035, 0.66, 0.175); // front fur strip
  box(m, BLACK, -0.245, 0.44, -0.165, 0.245, 0.5, 0.165); // belt
  box(m, GOLD, -0.05, 0.43, 0.16, 0.05, 0.51, 0.185); // buckle
  for (const sx of [-1, 1]) {
    box(m, RED, sx * 0.24, 0.42, -0.07, sx * 0.34, 0.64, 0.07); // arms
    box(m, FUR, sx * 0.235, 0.4, -0.08, sx * 0.345, 0.44, 0.08); // cuffs
    box(m, BLACK, sx * 0.25, 0.32, -0.06, sx * 0.33, 0.4, 0.06); // mittens
  }
  box(m, SKIN, -0.13, 0.66, -0.12, 0.13, 0.9, 0.12); // head
  box(m, FUR, -0.14, 0.62, 0.05, 0.14, 0.78, 0.15); // beard
  m.tri(FUR, [-0.14, 0.62, 0.15], [0.14, 0.62, 0.15], [0, 0.5, 0.17]);
  box(m, FUR, -0.08, 0.77, 0.12, 0.08, 0.8, 0.15); // moustache
  box(m, "#e48f80", -0.025, 0.79, 0.12, 0.025, 0.83, 0.15); // nose
  box(m, BLACK, -0.075, 0.83, 0.12, -0.045, 0.86, 0.125); // eyes
  box(m, BLACK, 0.045, 0.83, 0.12, 0.075, 0.86, 0.125);
  box(m, FUR, -0.15, 0.88, -0.14, 0.15, 0.94, 0.14); // hat brim
  // Floppy hat: a leaning pyramid and pompom
  const tip = [0.08, 1.16, -0.1];
  const b = [[-0.13, 0.94, 0.12], [0.13, 0.94, 0.12], [0.13, 0.94, -0.12], [-0.13, 0.94, -0.12]];
  for (let i = 0; i < 4; i++) m.tri(RED, b[i], b[(i + 1) % 4], tip);
  box(m, FUR, tip[0] - 0.04, tip[1] - 0.04, tip[2] - 0.04, tip[0] + 0.04, tip[1] + 0.04, tip[2] + 0.04);
  // Gift sack behind
  box(m, "#8a5a3b", -0.3, 0.2, -0.36, 0.0, 0.56, -0.14);
  box(m, GOLD, -0.17, 0.56, -0.27, -0.13, 0.62, -0.23);
  return m;
}

// ---------- Round shapes (characters) ----------
const rotX = (p, a) => [p[0], p[1] * Math.cos(a) - p[2] * Math.sin(a), p[1] * Math.sin(a) + p[2] * Math.cos(a)];
const rotZ = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];

/**
 * Low-poly ellipsoid. `mat` is a colour, or a function (unit direction of the face, ring, segment)
 * returning a colour or null (= leave that face out). `xf` transforms the finished points.
 */
function ellipsoid(m, mat, c, r, o = {}) {
  const seg = o.seg ?? 14, rings = o.rings ?? 10, xf = o.xf ?? ((p) => p), spin = o.spin ?? ((p) => p);
  const dir = (i, j) => {
    const t = -Math.PI / 2 + (Math.PI * i) / rings, f = (2 * Math.PI * j) / seg;
    return [Math.cos(t) * Math.sin(f), Math.sin(t), Math.cos(t) * Math.cos(f)];
  };
  const pt = (d) => { const s = spin([d[0] * r[0], d[1] * r[1], d[2] * r[2]]); return xf([c[0] + s[0], c[1] + s[1], c[2] + s[2]]); };
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = dir(i, j), b = dir(i, j + 1), cc = dir(i + 1, j + 1), d = dir(i + 1, j);
    const mid = [0, 1, 2].map((k) => (a[k] + b[k] + cc[k] + d[k]) / 4);
    const l = Math.hypot(...mid) || 1;
    const col = typeof mat === "function" ? mat(mid.map((v) => v / l), i, j) : mat;
    if (!col) continue;
    if (i > 0) m.tri(col, pt(a), pt(b), pt(cc));
    if (i < rings - 1) m.tri(col, pt(a), pt(cc), pt(d));
  }
}

/** Square stick from a to b (arms, twigs, glasses frames, stitches). */
function beam(m, mat, a, b, t) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const u = d.map((v) => v / len);
  const ref = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const nrm = (p) => { const l = Math.hypot(...p); return p.map((v) => v / l); };
  const s = nrm(cross(u, ref)).map((v) => (v * t) / 2), w = nrm(cross(u, s)).map((v) => (v * t) / 2);
  const corner = (p, sa, wa) => [p[0] + s[0] * sa + w[0] * wa, p[1] + s[1] * sa + w[1] * wa, p[2] + s[2] * sa + w[2] * wa];
  const ring = (p) => [corner(p, -1, -1), corner(p, 1, -1), corner(p, 1, 1), corner(p, -1, 1)];
  const A = ring(a), B = ring(b);
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    m.quad(mat, A[k], A[n], B[n], B[k]);
    m.quad(mat, A[n], A[k], B[k], B[n]); // both sides: thin sticks never show holes
  }
  m.quad(mat, A[0], A[1], A[2], A[3]); m.quad(mat, A[3], A[2], A[1], A[0]);
  m.quad(mat, B[0], B[1], B[2], B[3]); m.quad(mat, B[3], B[2], B[1], B[0]);
}

/** Cone (carrot nose) from base centre `a` (radius r) to tip `b`. */
function cone(m, mat, a, b, r, seg = 8) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d), u = d.map((v) => v / len);
  const ref = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const s = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]];
  const sl = Math.hypot(...s); const S = s.map((v) => v / sl);
  const W = [u[1] * S[2] - u[2] * S[1], u[2] * S[0] - u[0] * S[2], u[0] * S[1] - u[1] * S[0]];
  const p = (k) => { const f = (2 * Math.PI * k) / seg; return [0, 1, 2].map((i) => a[i] + (S[i] * Math.cos(f) + W[i] * Math.sin(f)) * r); };
  for (let k = 0; k < seg; k++) { m.tri(mat, p(k), p(k + 1), b); m.tri(mat, p(k + 1), p(k), a); }
}

// ---------- Noot Noot, the event mascot: a round penguin in a red knitted beanie ----------
const NOOT = { dark: "#2e3038", white: "#fbf8f2", beak: "#f6c21b", feet: "#f2a31b", eye: "#141414", hat: "#c0222c", hatRib: "#a01a24", brim: "#8e1620", pack: "#a9c4ec" };

/** Running frames: hat worn straight, body upright (the loading screen adds a small hop). */
function poseRun(m) {
  const HAT = new Set([NOOT.hat, NOOT.hatRib, NOOT.brim]);
  for (const [k, verts] of m.parts) {
    const hat = HAT.has(k);
    m.parts.set(k, verts.map((p) => {
      let q = [...p];
      if (hat) {
        // Worn straight on top of the head (undo most of the resting tilt-back).
        q = tiltX(q, 0.22, 0.8, 0.02);
        q[2] += 0.03;
      }
      return q; // upright: no lean
    }));
  }
}

/** Tilt around the x axis: positive `a` moves points above `pivotY` forward (+z), points below back. */
function tiltX(p, a, pivotY = 0, pivotZ = 0) {
  const y = p[1] - pivotY, z = p[2] - pivotZ, c = Math.cos(a), s = Math.sin(a);
  return [p[0], pivotY + y * c - z * s, pivotZ + z * c + y * s];
}

/**
 * ~1.05 units tall, facing +z. `sign` = holding a white "HELLO WORLD" board like on the sticker.
 * `run` = a running pose (only for the loading-screen pictures): `step` +1 = left foot (x < 0)
 * forward, -1 = right foot forward. Flippers swing opposite to the feet.
 */
function noot(sign, run = null) {
  const m = model();
  const N = NOOT;
  // Body: white tummy on a charcoal body.
  ellipsoid(m, (d) => (d[2] > 0.5 && d[1] < 0.6 ? N.white : N.dark), [0, 0.38, 0], [0.31, 0.36, 0.28], { seg: 16, rings: 12 });
  // Head: white face mask with a dark "widow's peak" down to the beak.
  ellipsoid(m, (d) => (d[2] > 0.42 && d[1] < 0.5 && (Math.abs(d[0]) > 0.1 || d[1] < -0.12) ? N.white : N.dark), [0, 0.78, 0.02], [0.27, 0.24, 0.25], { seg: 16, rings: 12 });
  // Beak, eyes with a tiny shine.
  ellipsoid(m, N.beak, [0, 0.725, 0.245], [0.11, 0.05, 0.08], { seg: 12, rings: 6 });
  for (const sx of [-1, 1]) {
    ellipsoid(m, N.eye, [sx * 0.105, 0.815, 0.238], [0.03, 0.038, 0.02], { seg: 8, rings: 6 });
    box(m, "#ffffff", sx * 0.105 + 0.004, 0.83, 0.252, sx * 0.105 + 0.016, 0.842, 0.258);
  }
  // Slouchy red beanie (tilted back and a little to the side), vertical knit ribs + rolled brim.
  const hatXf = (p) => { const q = rotZ(rotX([p[0], p[1] - 0.8, p[2]], -0.28), 0.12); return [q[0], q[1] + 0.8, q[2]]; };
  // A gentle peak at the crown (like the tip of a knitted beanie).
  const peak = (p) => { const up = Math.max(0, p[1] / 0.25); return [p[0], p[1] + 0.07 * up ** 5, p[2]]; };
  ellipsoid(m, (d, i, j) => (d[1] > 0.02 ? (j % 2 ? N.hat : N.hatRib) : null), [0, 0.875, -0.02], [0.29, 0.25, 0.275], { seg: 20, rings: 12, xf: hatXf, spin: peak });
  ellipsoid(m, (d, i, j) => (j % 2 ? N.brim : N.hatRib), [0, 0.885, -0.02], [0.3, 0.055, 0.285], { seg: 20, rings: 6, xf: hatXf });
  // Flippers, feet.
  for (const sx of [-1, 1]) {
    if (!run) {
      ellipsoid(m, N.dark, [sx * 0.31, 0.42, 0.01], [0.05, 0.17, 0.1], { seg: 8, rings: 6, spin: (p) => rotZ(p, sx * (sign ? 0.9 : 0.45)) });
      ellipsoid(m, N.feet, [sx * 0.12, 0.035, 0.17], [0.085, 0.035, 0.11], { seg: 10, rings: 4 });
      continue;
    }
    // Running: this side's foot forward when (sx < 0) === (run > 0); the flipper on that side swings back.
    const fwd = (sx < 0) === (run.step > 0);
    const shoulder = [sx * 0.3, 0.56, 0.01];
    const swing = fwd ? 2.05 : -1.45; // + = flipper tip back and up
    ellipsoid(m, N.dark, [sx * 0.32, 0.38, 0.01], [0.05, 0.21, 0.1], {
      seg: 8,
      rings: 6,
      spin: (p) => rotZ(p, sx * 0.55),
      xf: (p) => tiltX(p, swing, shoulder[1], shoulder[2]),
    });
    if (fwd) ellipsoid(m, N.feet, [sx * 0.12, 0.05, 0.3], [0.085, 0.035, 0.11], { seg: 10, rings: 4, xf: (p) => tiltX(p, -0.3, 0.05, 0.21) });
    else ellipsoid(m, N.feet, [sx * 0.12, 0.05, -0.3], [0.085, 0.035, 0.11], { seg: 10, rings: 4, xf: (p) => tiltX(p, 0.35, 0.05, -0.3) });
  }
  // Little backpack (light blue, like the plush).
  box(m, N.pack, -0.14, 0.3, -0.37, 0.14, 0.55, -0.22);
  box(m, "#8aa9d6", -0.1, 0.33, -0.385, 0.1, 0.42, -0.36);
  if (!sign) {
    // The stitched "x" on the tummy.
    beam(m, "#4a3a34", [0.04, 0.25, 0.266], [0.1, 0.31, 0.257], 0.014);
    beam(m, "#4a3a34", [0.04, 0.31, 0.262], [0.1, 0.25, 0.262], 0.014);
    if (run) poseRun(m, run);
    return m;
  }
  // "HELLO / WORLD" sign in pixel letters.
  const FONT = {
    H: ["101", "101", "111", "101", "101"], E: ["111", "100", "110", "100", "111"], L: ["100", "100", "100", "100", "111"],
    O: ["111", "101", "101", "101", "111"], W: ["10001", "10001", "10101", "10101", "01010"], R: ["110", "101", "110", "101", "101"], D: ["110", "101", "101", "101", "110"],
  };
  const z0 = 0.31;
  box(m, "#2a1d18", -0.34, 0.07, z0 - 0.02, 0.34, 0.49, z0); // outline
  box(m, "#fffdf6", -0.325, 0.085, z0, 0.325, 0.475, z0 + 0.012); // board
  const px = 0.027;
  const word = (w, top) => {
    const width = [...w].reduce((n, ch) => n + FONT[ch][0].length + 1, -1);
    let col = -width / 2;
    for (const ch of w) {
      FONT[ch].forEach((row, ry) => [...row].forEach((bit, rx) => {
        if (bit !== "1") return;
        const x = (col + rx) * px, y = top - ry * px;
        box(m, "#1d1a1a", x, y - px, z0 + 0.012, x + px, y, z0 + 0.02);
      }));
      col += FONT[ch][0].length + 1;
    }
  };
  word("HELLO", 0.44);
  word("WORLD", 0.255);
  return m;
}

// ---------- Snowmen with different outfits ----------
function snowman(o) {
  const m = model();
  const SNOWW = "#f4f7fb", COAL = "#22252b", TWIG = "#6b4a33";
  ellipsoid(m, SNOWW, [0, 0.21, 0], [0.25, 0.22, 0.25], { seg: 14, rings: 9 });
  ellipsoid(m, SNOWW, [0, 0.53, 0], [0.185, 0.165, 0.185], { seg: 14, rings: 8 });
  ellipsoid(m, SNOWW, [0, 0.79, 0], [0.135, 0.125, 0.135], { seg: 14, rings: 8 });
  // Face: coal eyes, carrot, smile; coal buttons.
  for (const sx of [-1, 1]) box(m, COAL, sx * 0.045 - 0.014, 0.8, 0.115, sx * 0.045 + 0.014, 0.828, 0.135);
  cone(m, "#f07f22", [0, 0.775, 0.12], [0, 0.765, 0.25], 0.022);
  for (let k = -2; k <= 2; k++) box(m, COAL, k * 0.025 - 0.007, 0.735 - 0.012 * (2 - Math.abs(k)) * 0.5 - 0.007, 0.112, k * 0.025 + 0.007, 0.735 - 0.012 * (2 - Math.abs(k)) * 0.5 + 0.007, 0.128);
  for (const y of [0.47, 0.54, 0.61]) box(m, COAL, -0.015, y - 0.015, 0.165 - (y - 0.53) ** 2 * 3, 0.015, y + 0.015, 0.19);
  // Twig arms with little fingers.
  for (const sx of [-1, 1]) {
    const hand = [sx * 0.4, 0.72, 0.02];
    beam(m, TWIG, [sx * 0.15, 0.56, 0], hand, 0.02);
    beam(m, TWIG, hand, [sx * 0.45, 0.78, 0.03], 0.014);
    beam(m, TWIG, hand, [sx * 0.46, 0.7, 0.02], 0.014);
  }
  // Scarf: striped ring + a tail hanging down the front.
  ellipsoid(m, (d, i, j) => (j % 4 < 2 ? o.scarf : o.stripe), [0, 0.68, 0], [0.15, 0.04, 0.15], { seg: 16, rings: 4 });
  box(m, o.scarf, 0.04, 0.47, 0.13, 0.1, 0.67, 0.165);
  box(m, o.stripe, 0.04, 0.52, 0.164, 0.1, 0.545, 0.17);
  box(m, o.stripe, 0.04, 0.47, 0.164, 0.1, 0.49, 0.17);
  // Hat.
  if (o.hat === "top") {
    ellipsoid(m, "#1d1d22", [0, 0.895, 0], [0.165, 0.012, 0.165], { seg: 14, rings: 3 });
    box(m, "#1d1d22", -0.085, 0.895, -0.085, 0.085, 1.07, 0.085);
    box(m, o.band, -0.088, 0.9, -0.088, 0.088, 0.935, 0.088);
  } else if (o.hat === "beanie") {
    ellipsoid(m, (d, i, j) => (d[1] > -0.05 ? (j % 2 ? o.band : o.band2) : null), [0, 0.835, 0], [0.142, 0.115, 0.142], { seg: 16, rings: 8 });
    ellipsoid(m, "#fbfbf8", [0, 0.96, 0], [0.045, 0.045, 0.045], { seg: 8, rings: 6 });
  } else if (o.hat === "earmuffs") {
    const arc = [[-0.135, 0.8], [-0.11, 0.88], [-0.06, 0.925], [0, 0.937], [0.06, 0.925], [0.11, 0.88], [0.135, 0.8]];
    for (let k = 0; k < arc.length - 1; k++) beam(m, o.band2, [arc[k][0], arc[k][1], 0], [arc[k + 1][0], arc[k + 1][1], 0], 0.018);
    for (const sx of [-1, 1]) ellipsoid(m, o.band, [sx * 0.14, 0.79, 0], [0.035, 0.055, 0.055], { seg: 8, rings: 6 });
  } else if (o.hat === "twigs") {
    beam(m, TWIG, [0, 0.9, 0], [0, 1.0, 0.01], 0.013);
    beam(m, TWIG, [-0.02, 0.9, 0], [-0.07, 0.98, 0], 0.012);
    beam(m, TWIG, [0.02, 0.9, 0], [0.08, 0.97, 0.01], 0.012);
  }
  // Round glasses.
  if (o.glasses) {
    for (const sx of [-1, 1]) {
      const cx = sx * 0.048, cy = 0.814, z = 0.135, r = 0.034;
      for (let k = 0; k < 8; k++) {
        const a1 = (k / 8) * Math.PI * 2, a2 = ((k + 1) / 8) * Math.PI * 2;
        beam(m, o.glasses, [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z], [cx + Math.cos(a2) * r, cy + Math.sin(a2) * r, z], 0.009);
      }
      beam(m, o.glasses, [sx * 0.082, 0.814, z], [sx * 0.125, 0.82, 0.07], 0.008);
    }
    beam(m, o.glasses, [-0.014, 0.818, 0.135], [0.014, 0.818, 0.135], 0.009);
  }
  return m;
}

/** Cat sitting, ~0.4 units tall, facing +z. o: { eye, ear, tail, paws, face, stripes, patches } */
function cat(fur, belly, o = {}) {
  const m = model();
  const PINK = "#f2a0a8", EYE = o.eye ?? "#3a8f4a", BLACK = "#1e1c1c";
  const ear = o.ear ?? fur, tail = o.tail ?? fur, paws = o.paws ?? fur;
  box(m, fur, -0.1, 0, -0.18, 0.1, 0.17, 0.08); // body
  box(m, belly, -0.07, 0.02, 0.07, 0.07, 0.15, 0.09); // chest
  box(m, paws, -0.09, 0, 0.04, -0.03, 0.05, 0.12); // front paws
  box(m, paws, 0.03, 0, 0.04, 0.09, 0.05, 0.12);
  box(m, fur, -0.1, 0.15, -0.06, 0.1, 0.32, 0.12); // head
  box(m, o.face ?? belly, -0.05, 0.16, 0.115, 0.05, 0.22, 0.13); // muzzle
  box(m, PINK, -0.015, 0.215, 0.13, 0.015, 0.235, 0.137); // nose
  for (const sx of [-1, 1]) {
    m.tri(ear, [sx * 0.1, 0.32, 0.02], [sx * 0.03, 0.32, 0.02], [sx * 0.08, 0.42, 0.03]);
    m.tri(ear, [sx * 0.03, 0.32, 0.04], [sx * 0.1, 0.32, 0.04], [sx * 0.08, 0.42, 0.03]);
    m.tri(PINK, [sx * 0.09, 0.33, 0.045], [sx * 0.045, 0.33, 0.045], [sx * 0.075, 0.39, 0.04]);
    box(m, EYE, sx * 0.04 - 0.017, 0.245, 0.12, sx * 0.04 + 0.017, 0.275, 0.125);
    box(m, BLACK, sx * 0.04 - 0.005, 0.248, 0.124, sx * 0.04 + 0.005, 0.272, 0.127);
  }
  for (const s of o.stripes ?? []) {
    // Tabby stripes across the back and on the forehead.
    box(m, s.color, -0.102, s.y, -0.17 + s.z, 0.102, s.y + 0.018, -0.15 + s.z);
  }
  for (const p of o.patches ?? []) box(m, p[0], ...p.slice(1));
  // Curled tail
  box(m, tail, 0.08, 0.01, -0.2, 0.2, 0.05, -0.15);
  box(m, tail, 0.16, 0.03, -0.15, 0.2, 0.08, 0.02);
  // Collar with a bell
  box(m, o.collar ?? "#c8302f", -0.1, 0.15, -0.06, 0.1, 0.175, 0.125);
  box(m, "#e9b949", -0.015, 0.13, 0.12, 0.015, 0.16, 0.14);
  return m;
}

// ---------- Indoor props (made in metres: defaultScale 1, origin on the floor, front = +z) ----------
// Wall-mounted pieces (sconce, window, garland) have their back on the wall at z = 0.
const FIRE_A = { name: "fire-a", color: "#ff8a1f", emissive: "#ff6a00" };
const FIRE_B = { name: "fire-b", color: "#ffd34a", emissive: "#ffc21a" };
const WOOD = "#6b3f26", WOOD_D = "#4e2c1a", BRASS = "#c9a043", GREEN = "#2f5d46", GREEN_D = "#24483a", BERRY = "#a8322d";

/** Tiny seeded random, so the props look the same every time the script runs. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function flame(m, x, y, z, h, w) {
  cone(m, FIRE_A, [x, y, z], [x, y + h, z], w, 6);
  cone(m, FIRE_B, [x, y, z + 0.01], [x, y + h * 0.62, z + 0.01], w * 0.55, 6);
}

/** Garland along a polyline with alternating twinkle bulbs. */
function garlandLine(m, pts, t = 0.08, bulbEvery = 0.22) {
  let along = 0, k = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    beam(m, i % 2 ? GREEN : GREEN_D, a, b, t);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (; along < len; along += bulbEvery, k++) {
      const f = along / len;
      const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - t * 0.6, a[2] + (b[2] - a[2]) * f + t * 0.45];
      const bulb = BULBS[k % BULBS.length];
      box(m, bulb, p[0] - 0.022, p[1] - 0.03, p[2] - 0.022, p[0] + 0.022, p[1] + 0.012, p[2] + 0.022);
    }
    along -= len;
  }
}

function bow(m, x, y, z, s = 1) {
  m.tri(BERRY, [x, y, z], [x - 0.12 * s, y + 0.07 * s, z], [x - 0.12 * s, y - 0.07 * s, z]);
  m.tri(BERRY, [x, y, z], [x + 0.12 * s, y - 0.07 * s, z], [x + 0.12 * s, y + 0.07 * s, z]);
  box(m, "#c23b33", x - 0.03 * s, y - 0.03 * s, z - 0.01, x + 0.03 * s, y + 0.03 * s, z + 0.02);
  beam(m, BERRY, [x - 0.01, y - 0.02, z + 0.005], [x - 0.06 * s, y - 0.2 * s, z + 0.005], 0.03 * s);
  beam(m, BERRY, [x + 0.01, y - 0.02, z + 0.005], [x + 0.07 * s, y - 0.19 * s, z + 0.005], 0.03 * s);
}

function fireplace() {
  const m = model();
  const r = rng(7);
  const STONES = ["#b7aca1", "#9d9288", "#c2b8ad", "#8f857c", "#a89d92"];
  box(m, "#9a8f85", -1.2, 0, -0.35, 1.2, 2.0, 0.33);
  // Stone courses on the front, leaving the firebox open.
  for (let row = 0, y = 0.12; y < 2.0; row++, y += 0.24) {
    let x = -1.2 + (row % 2) * 0.18;
    while (x < 1.2) {
      const w = 0.3 + r() * 0.22, x1 = Math.min(1.2, x + w);
      const yTop = Math.min(2.0, y + 0.22);
      const inOpening = x1 > -0.62 && x < 0.62 && y < 1.1;
      if (!inOpening) box(m, STONES[Math.floor(r() * STONES.length)], x + 0.012, y + 0.012, 0.33, x1 - 0.012, yTop - 0.012, 0.36 + r() * 0.025);
      x = x1;
    }
  }
  box(m, "#1c1412", -0.62, 0.12, 0.05, 0.62, 1.1, 0.34); // firebox
  box(m, "#2a1f1b", -0.62, 1.04, 0.05, 0.62, 1.12, 0.37); // lintel shadow
  box(m, "#7d726a", -1.38, 0, 0.33, 1.38, 0.12, 0.78); // hearth
  beam(m, "#5a3622", [-0.4, 0.2, 0.22], [0.35, 0.28, 0.28], 0.1); // logs
  beam(m, "#6b4128", [-0.3, 0.27, 0.3], [0.42, 0.2, 0.2], 0.09);
  flame(m, -0.18, 0.26, 0.26, 0.46, 0.13);
  flame(m, 0.1, 0.26, 0.28, 0.58, 0.15);
  flame(m, 0.33, 0.24, 0.25, 0.36, 0.1);
  box(m, WOOD, -1.45, 2.0, -0.35, 1.45, 2.14, 0.5); // mantel
  box(m, WOOD_D, -1.45, 1.94, 0.3, 1.45, 2.0, 0.5);
  box(m, "#a89d92", -0.95, 2.14, -0.35, 0.95, 2.6, 0.22); // chimney breast
  // Garland along the mantel with a bow, two candles, three stockings.
  garlandLine(m, [[-1.4, 2.06, 0.52], [-0.7, 1.98, 0.55], [0, 2.04, 0.56], [0.7, 1.98, 0.55], [1.4, 2.06, 0.52]], 0.09, 0.2);
  bow(m, 0, 2.02, 0.6);
  for (const x of [-1.2, 1.2]) {
    box(m, "#f6ecd6", x - 0.04, 2.14, 0.0, x + 0.04, 2.42, 0.08);
    flame(m, x, 2.42, 0.04, 0.1, 0.025);
  }
  [[-0.78, BERRY], [0, GREEN], [0.78, BERRY]].forEach(([x, c], i) => {
    box(m, c, x - 0.09, 1.5, 0.52, x + 0.09, 1.9, 0.6);
    box(m, c, x - 0.09, 1.42, 0.52, x + 0.22, 1.56, 0.6);
    box(m, "#fbf7f0", x - 0.11, 1.84, 0.51, x + 0.11, 1.96, 0.61);
    if (i === 1) box(m, "#e9b949", x - 0.03, 1.66, 0.6, x + 0.03, 1.72, 0.62);
  });
  return m;
}

function wallSconce() {
  const m = model();
  box(m, BRASS, -0.07, -0.16, 0, 0.07, 0.16, 0.035);
  box(m, "#a07d2f", -0.04, -0.12, 0.035, 0.04, 0.12, 0.045);
  beam(m, BRASS, [0, 0, 0.04], [0, 0.08, 0.22], 0.03);
  box(m, BRASS, -0.06, 0.07, 0.17, 0.06, 0.1, 0.29); // drip cup
  box(m, "#f6ecd6", -0.03, 0.1, 0.2, 0.03, 0.27, 0.26); // candle
  flame(m, 0, 0.27, 0.23, 0.09, 0.022);
  return m;
}

function windowNight() {
  const m = model();
  const W = 1.3, H = 1.7, f = 0.08;
  const PANE = { name: "window-night", color: "#33427f", emissive: "#1f2c5e" };
  box(m, PANE, -W / 2, 0, 0.01, W / 2, H, 0.03);
  const r = rng(3);
  for (let i = 0; i < 9; i++) { // stars
    const x = -W / 2 + 0.1 + r() * (W - 0.2), y = H * 0.45 + r() * H * 0.5;
    box(m, { name: "star", color: "#fff6d6", emissive: "#fff2c0" }, x - 0.012, y - 0.012, 0.03, x + 0.012, y + 0.012, 0.035);
  }
  box(m, { name: "moon", color: "#fff3cf", emissive: "#ffe9a8" }, 0.25, H * 0.78, 0.03, 0.4, H * 0.78 + 0.15, 0.036);
  // Snow drift at the bottom of the glass
  m.quad("#eef3fa", [-W / 2, 0.02, 0.04], [W / 2, 0.02, 0.04], [W / 2, 0.16, 0.04], [-W / 2, 0.3, 0.04]);
  box(m, WOOD, -W / 2 - f, -f, 0, W / 2 + f, 0, 0.1); // frame
  box(m, WOOD, -W / 2 - f, H, 0, W / 2 + f, H + f, 0.1);
  box(m, WOOD, -W / 2 - f, 0, 0, -W / 2, H, 0.1);
  box(m, WOOD, W / 2, 0, 0, W / 2 + f, H, 0.1);
  box(m, WOOD, -0.025, 0, 0.03, 0.025, H, 0.07); // mullions
  box(m, WOOD, -W / 2, H * 0.55 - 0.025, 0.03, W / 2, H * 0.55 + 0.025, 0.07);
  box(m, "#fbf7f0", -W / 2 - 0.14, -0.1, 0, W / 2 + 0.14, -0.04, 0.2); // sill with snow
  for (const s of [-1, 1]) { // frost in the corners
    m.tri("#e4ecf7", [s * W / 2, H, 0.04], [s * (W / 2 - 0.22), H, 0.04], [s * W / 2, H - 0.22, 0.04]);
  }
  // Red drapes with gold tiebacks
  for (const s of [-1, 1]) {
    const x0 = s * (W / 2 + 0.06), x1 = s * (W / 2 + 0.32);
    box(m, "#8e2228", Math.min(x0, x1), -0.15, 0.1, Math.max(x0, x1), H + 0.2, 0.16);
    box(m, "#a8322d", Math.min(x0, x1) + 0.05, -0.15, 0.16, Math.max(x0, x1) - 0.05, H + 0.2, 0.18);
    box(m, BRASS, Math.min(x0, x1) - 0.01, H * 0.4, 0.17, Math.max(x0, x1) + 0.01, H * 0.4 + 0.06, 0.2);
  }
  box(m, BRASS, -W / 2 - 0.45, H + 0.2, 0.12, W / 2 + 0.45, H + 0.25, 0.17); // rod
  return m;
}

function rugRound() {
  const m = model();
  const ring = (mat, r0, r1, y) => {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      const p = (r, t) => [Math.sin(t) * r, y, Math.cos(t) * r];
      if (r0 === 0) m.tri(mat, [0, y, 0], p(r1, a), p(r1, b));
      else m.quad(mat, p(r0, a), p(r1, a), p(r1, b), p(r0, b));
    }
  };
  ring(GREEN, 0, 1.5, 0.01);
  ring("#e9b949", 0, 1.36, 0.012);
  ring(BERRY, 0, 1.28, 0.014);
  ring("#e9b949", 0.66, 0.74, 0.016);
  for (let i = 0; i < 8; i++) { // little snowflake marks
    const a = (i / 8) * Math.PI * 2;
    box(m, "#f4e6c8", Math.sin(a) * 1.0 - 0.06, 0.014, Math.cos(a) * 1.0 - 0.06, Math.sin(a) * 1.0 + 0.06, 0.017, Math.cos(a) * 1.0 + 0.06);
  }
  ring(GREEN, 0, 0.4, 0.016);
  return m;
}

/** Flat triangle on the floor plane at height y, wound to face up like the other rugs. */
function flatTri(m, mat, y, a, b, c) {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  const P = (q) => [q[0], y, q[1]];
  if (area > 0) m.tri(mat, P(a), P(c), P(b));
  else m.tri(mat, P(a), P(b), P(c));
}
/** Flat filled ellipse (or a slice of one, angles measured from +z towards +x). */
function flatEllipse(m, mat, y, cx, cz, rx, rz, from = 0, to = Math.PI * 2, n = 36) {
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
    flatTri(m, mat, y, [cx, cz], [cx + Math.sin(a) * rx, cz + Math.cos(a) * rz], [cx + Math.sin(b) * rx, cz + Math.cos(b) * rz]);
  }
}
/** Flat stroke of width w through the 2D points. */
function flatStroke(m, mat, y, pts, w) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / l) * w / 2, nz = ((x1 - x0) / l) * w / 2;
    flatTri(m, mat, y, [x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz]);
    flatTri(m, mat, y, [x0 + nx, z0 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]);
  }
}
/**
 * Round rug (r 1.5 m) with Noot's face in the middle: red beanie, white pompom, pink cheeks.
 * Drawn as seen from the camera (+z is the bottom of the picture). `snow` = blue snowflake
 * border and happy closed eyes; otherwise the red-green Christmas border with open eyes.
 */
function rugNoot(snow) {
  const m = model();
  const k = 0.01; // the design is drawn on a 300-unit circle
  let y = 0.01;
  const L = () => (y += 0.0015);
  const E = (mat, cx, cz, rx, rz, from, to) => flatEllipse(m, mat, L(), cx * k, cz * k, rx * k, rz * k, from, to);
  if (snow) {
    E("#1f5f8f", 0, 0, 150, 150); E("#fbf7f0", 0, 0, 140, 140); E("#bfe0f3", 0, 0, 132, 132);
    const yy = L();
    const flake = (cx, cz, r, full) => {
      const arms = full ? 4 : 2;
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * Math.PI;
        flatStroke(m, "#ffffff", yy, [[(cx - Math.cos(a) * r) * k, (cz - Math.sin(a) * r) * k], [(cx + Math.cos(a) * r) * k, (cz + Math.sin(a) * r) * k]], 0.035);
      }
    };
    for (const [x, z] of [[0, -112], [0, 112], [112, 0], [-112, 0]]) flake(x, z, 10, true);
    for (const [x, z] of [[80, -80], [-80, -80], [80, 80], [-80, 80]]) flake(x, z, 8, false);
  } else {
    E(GREEN, 0, 0, 150, 150); E("#e9b949", 0, 0, 138, 138); E(BERRY, 0, 0, 130, 130);
    const yy = L();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = 1.15;
      flatEllipse(m, "#f4e6c8", yy, Math.sin(a) * r, Math.cos(a) * r, 0.06, 0.06, 0, Math.PI * 2, 4);
    }
    E("#e9b949", 0, 0, 98, 98); E("#fbf3e2", 0, 0, 92, 92);
  }
  // Noot
  E("#22232b", 0, 12, 66, 60);
  E("#ffffff", 0, 24, 48, 42);
  E("#d8343a", 0, -6, 62, 50, Math.PI / 2, Math.PI * 1.5); // beanie (upper half: -z)
  const by = L();
  flatEllipse(m, "#ffffff", by, -0.58, -0.06, 0.08, 0.08, 0, Math.PI * 2, 12);
  flatEllipse(m, "#ffffff", by, 0.58, -0.06, 0.08, 0.08, 0, Math.PI * 2, 12);
  flatStroke(m, "#ffffff", by, [[-0.58, -0.06], [0.58, -0.06]], 0.16); // brim
  E("#ffffff", 0, -58, 13, 13); // pompom
  if (snow) {
    const yy = L();
    const arc = (cx) => Array.from({ length: 7 }, (_, i) => { const t = -1 + i / 3; return [(cx + t * 6) * k, (22 - (1 - t * t) * 8) * k]; });
    flatStroke(m, "#22232b", yy, arc(-18), 0.04);
    flatStroke(m, "#22232b", yy, arc(18), 0.04);
  } else {
    E("#22232b", -18, 20, 7, 9); E("#22232b", 18, 20, 7, 9);
    const yy = L();
    flatEllipse(m, "#ffffff", yy, -0.16, 0.16, 0.025, 0.025, 0, Math.PI * 2, 8);
    flatEllipse(m, "#ffffff", yy, 0.2, 0.16, 0.025, 0.025, 0, Math.PI * 2, 8);
  }
  const cy = L();
  flatEllipse(m, "#ff9fb3", cy, -0.33, 0.38, 0.08, 0.05, 0, Math.PI * 2, 14);
  flatEllipse(m, "#ff9fb3", cy, 0.33, 0.38, 0.08, 0.05, 0, Math.PI * 2, 14);
  flatTri(m, "#ff9a2e", cy, [-0.12, 0.34], [0.12, 0.34], [0, 0.48]); // beak
  return m;
}

function bookshelf() {
  const m = model();
  const r = rng(11);
  const W = 1.6, H = 2.2, D = 0.42;
  box(m, WOOD_D, -W / 2, 0, -D / 2, W / 2, H, -D / 2 + 0.04);
  for (const s of [-1, 1]) box(m, WOOD, s * W / 2 - (s > 0 ? 0.06 : 0), 0, -D / 2, s * W / 2 + (s > 0 ? 0 : 0.06), H, D / 2);
  const shelves = [0.08, 0.6, 1.12, 1.64];
  for (const y of [...shelves, H - 0.06]) box(m, WOOD, -W / 2, y - 0.06, -D / 2, W / 2, y, D / 2);
  box(m, WOOD, -W / 2 - 0.04, H, -D / 2 - 0.02, W / 2 + 0.04, H + 0.06, D / 2 + 0.03);
  const COLS = ["#a8322d", "#2f5d46", "#3f5f8f", "#e9b949", "#7a3b22", "#5a3a6e", "#f2e6d0"];
  for (const y of shelves) {
    let x = -W / 2 + 0.08;
    while (x < W / 2 - 0.12) {
      const w = 0.05 + r() * 0.06, h = 0.3 + r() * 0.15;
      if (r() < 0.08) { x += 0.12; continue; }
      box(m, COLS[Math.floor(r() * COLS.length)], x, y, -0.12, x + w, y + h, 0.14);
      x += w + 0.008;
    }
  }
  return m;
}

function armchair() {
  const m = model();
  const V = "#9a2a24", V2 = "#b8372f";
  for (const [x, z] of [[-0.36, -0.3], [0.36, -0.3], [-0.36, 0.3], [0.36, 0.3]]) box(m, WOOD_D, x - 0.04, 0, z - 0.04, x + 0.04, 0.14, z + 0.04);
  box(m, V, -0.45, 0.14, -0.4, 0.45, 0.4, 0.4);
  box(m, V2, -0.33, 0.4, -0.22, 0.33, 0.5, 0.38); // cushion
  box(m, V, -0.45, 0.4, -0.42, 0.45, 1.05, -0.22); // back
  box(m, V2, -0.4, 0.95, -0.4, 0.4, 1.1, -0.24);
  for (const s of [-1, 1]) {
    box(m, V, s * 0.45 - (s > 0 ? 0.13 : 0), 0.4, -0.4, s * 0.45 + (s > 0 ? 0 : 0.13), 0.66, 0.4);
    box(m, V2, s * 0.45 - (s > 0 ? 0.14 : -0.01), 0.66, -0.36, s * 0.45 + (s > 0 ? 0.01 : 0.14), 0.72, 0.42);
  }
  for (const x of [-0.2, 0, 0.2]) box(m, BRASS, x - 0.02, 0.78, -0.22, x + 0.02, 0.82, -0.205);
  return m;
}

function mug(m, x, y, z, c) {
  box(m, c, x - 0.05, y, z - 0.05, x + 0.05, y + 0.11, z + 0.05);
  box(m, "#5a3020", x - 0.04, y + 0.1, z - 0.04, x + 0.04, y + 0.112, z + 0.04); // cocoa
  box(m, "#fbf7f0", x - 0.025, y + 0.112, z - 0.02, x + 0.015, y + 0.135, z + 0.02); // marshmallow
  box(m, c, x + 0.05, y + 0.03, z - 0.012, x + 0.08, y + 0.08, z + 0.012);
}

function cafeCounter() {
  const m = model();
  const W = 3.0, D = 0.8, H = 1.05;
  box(m, "#8f5c3b", -W / 2, 0, -D / 2, W / 2, H - 0.06, D / 2);
  for (let i = 0; i < 4; i++) { // front panels
    const x0 = -W / 2 + 0.12 + i * (W - 0.24) / 4, x1 = x0 + (W - 0.24) / 4 - 0.1;
    box(m, "#7a4a2c", x0, 0.14, D / 2, x1, H - 0.2, D / 2 + 0.02);
  }
  box(m, WOOD_D, -W / 2 - 0.02, 0, D / 2 - 0.02, W / 2 + 0.02, 0.1, D / 2 + 0.03);
  box(m, "#f2e6d0", -W / 2 - 0.06, H - 0.06, -D / 2 - 0.04, W / 2 + 0.06, H, D / 2 + 0.06); // top
  garlandLine(m, [[-W / 2, H - 0.12, D / 2 + 0.08], [-W / 4, H - 0.28, D / 2 + 0.1], [0, H - 0.12, D / 2 + 0.08], [W / 4, H - 0.28, D / 2 + 0.1], [W / 2, H - 0.12, D / 2 + 0.08]], 0.06, 0.18);
  [-1.2, -1.05, -0.9].forEach((x, i) => mug(m, x, H, 0.1, ["#fbf7f0", BERRY, GREEN][i]));
  // Copper cocoa pot
  box(m, "#b86b3a", -0.35, H, -0.2, -0.05, H + 0.32, 0.1);
  box(m, "#9a5530", -0.3, H + 0.32, -0.15, -0.1, H + 0.38, 0.05);
  beam(m, "#b86b3a", [-0.05, H + 0.2, -0.05], [0.08, H + 0.3, -0.05], 0.04);
  // Cake stand with a layer cake
  box(m, "#e8e2d6", 0.45, H, -0.05, 0.53, H + 0.12, 0.03);
  box(m, "#f2efe8", 0.28, H + 0.12, -0.18, 0.7, H + 0.14, 0.24);
  box(m, "#f4c6cf", 0.33, H + 0.14, -0.13, 0.65, H + 0.3, 0.19);
  box(m, "#fbf7f0", 0.33, H + 0.3, -0.13, 0.65, H + 0.33, 0.19);
  box(m, BERRY, 0.46, H + 0.33, 0.0, 0.52, H + 0.38, 0.06);
  // Candy jar
  box(m, "#cfe6ef", 1.0, H, -0.15, 1.25, H + 0.3, 0.1);
  const r = rng(5);
  for (let i = 0; i < 10; i++) {
    const x = 1.03 + r() * 0.17, y = H + 0.03 + r() * 0.2, z = -0.12 + r() * 0.17;
    box(m, ["#c8302f", "#f2efe6", "#2f7a4a"][i % 3], x, y, z, x + 0.04, y + 0.04, z + 0.04);
  }
  box(m, "#c9a043", 1.0, H + 0.3, -0.15, 1.25, H + 0.34, 0.1);
  // Chalkboard menu on the counter's back
  box(m, "#2b2b2b", -0.9, H, -0.38, 0.2, H + 0.55, -0.34);
  box(m, WOOD, -0.94, H, -0.4, 0.24, H + 0.04, -0.32);
  for (let i = 0; i < 4; i++) box(m, "#e8e4da", -0.8, H + 0.12 + i * 0.1, -0.338, -0.8 + 0.4 + (i % 2) * 0.35, H + 0.14 + i * 0.1, -0.335);
  return m;
}

function cafeTable() {
  const m = model();
  ellipsoid(m, "#f2e6d0", [0, 0.74, 0], [0.5, 0.025, 0.5], { seg: 16, rings: 3 });
  ellipsoid(m, WOOD, [0, 0.715, 0], [0.52, 0.03, 0.52], { seg: 16, rings: 3 });
  box(m, WOOD_D, -0.05, 0, -0.05, 0.05, 0.72, 0.05);
  box(m, WOOD_D, -0.3, 0, -0.05, 0.3, 0.05, 0.05);
  box(m, WOOD_D, -0.05, 0, -0.3, 0.05, 0.05, 0.3);
  mug(m, -0.18, 0.765, 0.05, "#fbf7f0");
  mug(m, 0.2, 0.765, -0.06, BERRY);
  box(m, "#f6ecd6", -0.03, 0.765, -0.2, 0.03, 0.88, -0.14); // candle
  flame(m, 0, 0.88, -0.17, 0.07, 0.02);
  for (const s of [-1, 1]) { // two chairs facing the table
    const cx = s * 0.85;
    for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) box(m, WOOD_D, cx + dx - 0.025, 0, dz - 0.025, cx + dx + 0.025, 0.45, dz + 0.025);
    box(m, WOOD, cx - 0.22, 0.45, -0.22, cx + 0.22, 0.5, 0.22);
    box(m, BERRY, cx - 0.19, 0.5, -0.19, cx + 0.19, 0.54, 0.19);
    box(m, WOOD, cx + s * 0.18, 0.5, -0.22, cx + s * 0.22, 1.0, 0.22);
    box(m, WOOD, cx + s * 0.18, 0.9, -0.22, cx + s * 0.235, 0.97, 0.22);
  }
  return m;
}

function present(m, x, y, z, w, h, c, rib) {
  box(m, c, x - w / 2, y, z - w / 2, x + w / 2, y + h, z + w / 2);
  box(m, rib, x - 0.02, y, z - w / 2 - 0.004, x + 0.02, y + h + 0.004, z + w / 2 + 0.004);
  box(m, rib, x - w / 2 - 0.004, y, z - 0.02, x + w / 2 + 0.004, y + h + 0.004, z + 0.02);
}

function shopShelf() {
  const m = model();
  const r = rng(21);
  const W = 2.2, H = 1.9, D = 0.5;
  box(m, "#7a2a26", -W / 2, 0, -D / 2, W / 2, H, -D / 2 + 0.04);
  for (const s of [-1, 1]) box(m, "#f2e6d0", s * W / 2 - (s > 0 ? 0.06 : 0), 0, -D / 2, s * W / 2 + (s > 0 ? 0 : 0.06), H, D / 2);
  const ys = [0.06, 0.66, 1.26];
  for (const y of [...ys, H - 0.06]) box(m, "#f2e6d0", -W / 2, y - 0.06, -D / 2, W / 2, y, D / 2);
  // Scalloped top trim
  for (let i = 0; i < 7; i++) { const x = -W / 2 + 0.16 + i * 0.315; ellipsoid(m, BERRY, [x, H + 0.04, D / 2 - 0.02], [0.14, 0.08, 0.03], { seg: 8, rings: 4 }); }
  const COLS = [["#c8302f", "#e9b949"], ["#2f7a4a", "#f2efe6"], ["#3f74c9", "#e9b949"], ["#e9b949", "#c8302f"], ["#f2efe6", "#c8302f"], ["#7a3fb0", "#f2efe6"]];
  ys.forEach((y, row) => {
    let x = -W / 2 + 0.2;
    while (x < W / 2 - 0.22) {
      if (row === 1 && r() < 0.35) { // teddy bear
        const tx = x + 0.12;
        ellipsoid(m, "#9a6440", [tx, y + 0.13, 0.02], [0.1, 0.12, 0.08], { seg: 8, rings: 6 });
        ellipsoid(m, "#9a6440", [tx, y + 0.3, 0.03], [0.08, 0.075, 0.07], { seg: 8, rings: 6 });
        for (const s of [-1, 1]) ellipsoid(m, "#7a4a2c", [tx + s * 0.06, y + 0.37, 0.02], [0.03, 0.03, 0.02], { seg: 6, rings: 4 });
        box(m, "#c8302f", tx - 0.06, y + 0.22, 0.06, tx + 0.06, y + 0.25, 0.1);
        x += 0.28;
        continue;
      }
      const w = 0.16 + r() * 0.12, h = 0.14 + r() * 0.2;
      const [c, rib] = COLS[Math.floor(r() * COLS.length)];
      present(m, x + w / 2, y, 0.02, w, h, c, rib);
      x += w + 0.05;
    }
  });
  return m;
}

function pedestal() {
  const m = model();
  box(m, "#f4f1ea", -0.3, 0, -0.3, 0.3, 1.0, 0.3);
  box(m, "#e3ddd2", -0.36, 0, -0.36, 0.36, 0.08, 0.36);
  box(m, "#e3ddd2", -0.36, 0.95, -0.36, 0.36, 1.03, 0.36);
  box(m, BRASS, -0.12, 0.3, 0.3, 0.12, 0.38, 0.31); // plaque
  const ICE = { name: "crystal", color: "#cdeeff", emissive: "#5fb6f0" };
  ellipsoid(m, ICE, [0, 1.32, 0], [0.14, 0.28, 0.14], { seg: 6, rings: 4 });
  for (const [a, h] of [[0.6, 0.2], [2.7, 0.16], [4.6, 0.18]]) {
    ellipsoid(m, ICE, [Math.sin(a) * 0.14, 1.15, Math.cos(a) * 0.14], [0.06, h, 0.06], { seg: 6, rings: 4, spin: (p) => rotZ(p, 0.5 * Math.cos(a)) });
  }
  return m;
}

function garlandSwag() {
  const m = model();
  const pts = [];
  for (let i = 0; i <= 10; i++) { const f = i / 10, x = -1.3 + 2.6 * f; pts.push([x, -0.38 * Math.sin(Math.PI * f), 0.06]); }
  garlandLine(m, pts, 0.11, 0.2);
  for (const x of [-1.3, 1.3]) bow(m, x, 0.02, 0.14, 1.2);
  for (const [x, y] of [[-0.65, -0.3], [0.65, -0.3], [0, -0.42]]) ellipsoid(m, "#d8343a", [x, y - 0.05, 0.13], [0.04, 0.04, 0.04], { seg: 6, rings: 4 });
  return m;
}

const TABBY = [0.17, 0.12, 0.07, 0.02].map((z) => ({ color: "#5e4a38", y: 0.155, z })).concat([{ color: "#5e4a38", y: 0.3, z: 0.2 }]);
const MODELS = {
  "fireplace": () => fireplace(),
  "wall-sconce": () => wallSconce(),
  "window-night": () => windowNight(),
  "rug-round": () => rugRound(),
  "rug-noot": () => rugNoot(false),
  "rug-noot-snow": () => rugNoot(true),
  "bookshelf": () => bookshelf(),
  "armchair": () => armchair(),
  "cafe-counter": () => cafeCounter(),
  "cafe-table": () => cafeTable(),
  "shop-shelf": () => shopShelf(),
  "pedestal-crystal": () => pedestal(),
  "garland-swag": () => garlandSwag(),
  "noot": () => noot(false),
  // Loading-screen poses, generated only with NOOT_POSES=1 (rendered to PNG, not used in the game).
  ...(process.env.NOOT_POSES ? {
        "noot-run-1": () => noot(false, { step: 1 }),
        "noot-run-2": () => noot(false, { step: -1 }),
      } : {}),
  "noot-sign": () => noot(true),
  "npc-santa": () => santa(),
  "npc-cat-orange": () => cat("#e08a3c", "#f7e3c8"),
  "npc-cat-grey": () => cat("#8f96a3", "#eef0f3"),
  "npc-cat-black": () => cat("#2b2729", "#3a3436", { eye: "#e8c12f", face: "#3a3436", collar: "#2f7a4a" }),
  "npc-cat-white": () => cat("#f5f3ee", "#ffffff", { eye: "#4a90d9", collar: "#d64b8a" }),
  "npc-cat-tabby": () => cat("#a08566", "#efe2cf", { eye: "#7aa83a", stripes: TABBY, collar: "#3f74c9" }),
  "npc-cat-siamese": () => cat("#efe3cf", "#f7efe2", { eye: "#4a90d9", ear: "#5a4033", tail: "#5a4033", paws: "#5a4033", face: "#5a4033" }),
  "npc-cat-calico": () => cat("#fbf7f0", "#ffffff", { eye: "#c89a2a", collar: "#7a3fb0", patches: [["#e08a3c", -0.102, 0.2, -0.062, 0.01, 0.33, 0.06], ["#2b2729", 0.0, 0.09, -0.182, 0.102, 0.172, -0.05], ["#e08a3c", -0.102, 0.03, -0.12, -0.04, 0.12, 0.0]] }),
  "npc-snowman-tophat": () => snowman({ hat: "top", band: "#c8302f", scarf: "#c8302f", stripe: "#f2efe6" }),
  "npc-snowman-beanie": () => snowman({ hat: "beanie", band: "#2f7a4a", band2: "#25623b", scarf: "#e9b949", stripe: "#c8302f" }),
  "npc-snowman-earmuffs": () => snowman({ hat: "earmuffs", band: "#f39ac0", band2: "#c9c3d6", scarf: "#5d82ab", stripe: "#fbfbf8", glasses: "#2a2626" }),
  "npc-snowman-professor": () => snowman({ hat: "top", band: "#2f7a4a", scarf: "#7a3b22", stripe: "#e9b949", glasses: "#b8892c" }),
  "npc-snowman-twigs": () => snowman({ hat: "twigs", scarf: "#c8302f", stripe: "#fbfbf8" }),
  "cabin-red": () => cottage("cabin-red", { w: 1.15, h: 0.5, rise: 0.45, wall: "#b8453f", roof: "#2f5d46" }),
  "cabin-green": () => cottage("cabin-green", { w: 1.15, h: 0.5, rise: 0.45, wall: "#3f7458", roof: "#8b2f2f" }),
  "cabin-cream": () => cottage("cabin-cream", { w: 1.15, h: 0.5, rise: 0.45, wall: "#ead6ae", roof: "#8b4a2f" }),
  "cabin-log": () => cottage("cabin-log", { w: 1.15, h: 0.5, rise: 0.45, wall: "#9a6440", roof: "#5a3626", logs: true, logLine: "#6e4329" }),
  "cabin-tall-blue": () => tall("cabin-tall-blue", { w: 0.88, h: 0.92, rise: 0.55, wall: "#5d82ab", roof: "#9b2f2f" }),
  "cabin-tall-log": () => tall("cabin-tall-log", { w: 0.88, h: 0.92, rise: 0.55, wall: "#9a6440", roof: "#2f5d46", logs: true, logLine: "#6e4329" }),
  "cabin-shop-cocoa": () => shop("cabin-shop-cocoa", { w: 1.5, h: 0.62, rise: 0.42, wall: "#8f5c3b", roof: "#5a3626", logs: true, logLine: "#6e4329", awning: "#7a3b22", sign: "#f2d8a7" }),
  "cabin-shop-red": () => shop("cabin-shop-red", { w: 1.5, h: 0.62, rise: 0.42, wall: "#b8453f", roof: "#2f5d46", awning: "#2f7a4a", sign: "#ffe3a3" }),
  "cabin-shop-blue": () => shop("cabin-shop-blue", { w: 1.5, h: 0.62, rise: 0.42, wall: "#5d82ab", roof: "#8c2b2b", awning: "#c0392b", sign: "#fff3d6" }),
  "cabin-hall": () => hall("cabin-hall"),
  "cabin-game": () => gameHouse("cabin-game"),
  "giant-die": () => giantDie(),
  "pawn-red": () => gamePawn("#e2413b", "#b52f2a"),
  "pawn-blue": () => gamePawn("#3d8bd9", "#2c6aa8"),
  "pawn-yellow": () => gamePawn("#ffcf4a", "#d9a92a"),
  "pawn-green": () => gamePawn("#3fae5a", "#2d8645"),
  "balloon-bunch": () => balloonBunch(),
  "arcade-machine": () => arcadeMachine("#3d2a6b", "#ffcf4a"),
  "arcade-machine-red": () => arcadeMachine("#a8322d", "#43c6c6"),
  "claw-machine": () => clawMachine(),
  "beanbag-purple": () => beanbag("#8a4fd1"),
  "beanbag-teal": () => beanbag("#2aa7a7"),
  "card-table": () => cardTable(),
  "toy-blocks": () => toyBlocks(),
  "giant-card": () => giantCard(),
};

function toGlb(m) {
  const bins = [], views = [], accessors = [], prims = [], materials = [];
  let off = 0;
  for (const [name, verts] of m.parts) {
    const mat = m.mats.get(name);
    const pos = new Float32Array(verts.flat());
    const nor = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 9) {
      const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2];
      const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      for (let k = 0; k < 3; k++) nor.set([nx / l, ny / l, nz / l], i + k * 3);
    }
    const min = [0, 1, 2].map((k) => Math.min(...pos.filter((_, i) => i % 3 === k)));
    const max = [0, 1, 2].map((k) => Math.max(...pos.filter((_, i) => i % 3 === k)));
    for (const [arr, extra] of [[pos, { min, max }], [nor, {}]]) {
      const buf = Buffer.from(arr.buffer);
      views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, target: 34962 });
      accessors.push({ bufferView: views.length - 1, componentType: 5126, count: arr.length / 3, type: "VEC3", ...extra });
      bins.push(buf);
      off += buf.length;
    }
    const gm = { name, pbrMetallicRoughness: { baseColorFactor: [...lin(mat.color), 1], metallicFactor: 0, roughnessFactor: 1 } };
    if (mat.emissive) gm.emissiveFactor = lin(mat.emissive);
    materials.push(gm);
    prims.push({ attributes: { POSITION: accessors.length - 2, NORMAL: accessors.length - 1 }, material: materials.length - 1 });
  }
  const bin = Buffer.concat(bins);
  const json = {
    asset: { version: "2.0", generator: "make-cabins.mjs" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "model" }],
    meshes: [{ primitives: prims }], materials, accessors, bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bpad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + js.length + 8 + bpad.length, 8);
  const chunk = (b, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, b]); };
  return Buffer.concat([header, chunk(js, 0x4e4f534a), chunk(bpad, 0x004e4942)]);
}

fs.mkdirSync(OUT, { recursive: true });
for (const [name, make] of Object.entries(MODELS)) {
  const glb = toGlb(make());
  fs.writeFileSync(path.join(OUT, `${name}.glb`), glb);
  const c = CHIMNEYS[name];
  console.log(name.padEnd(18), String(glb.length).padStart(7), "bytes", c ? `chimney ${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(3)}` : "");
}
