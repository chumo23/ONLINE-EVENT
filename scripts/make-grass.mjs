// Generates the low-poly grass / bush models in apps/client/public/assets/custom/ (made for
// this project, CC0). Flat-shaded, one glTF primitive per colour, no textures.
// Run: node scripts/make-grass.mjs
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../apps/client/public/assets/custom");

// Deterministic random so re-running gives the same models.
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const range = (a, b) => a + rnd() * (b - a);

const hex = (h) => [1, 3, 5].map((i) => {
  const c = parseInt(h.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; // sRGB -> linear (glTF factors are linear)
});

/** A model under construction: colour -> flat triangle list. */
function model() {
  const parts = new Map();
  const tri = (color, a, b, c) => {
    if (!parts.has(color)) parts.set(color, []);
    parts.get(color).push(a, b, c);
  };
  return { parts, tri };
}

/** A curved, tapered blade from (x, z) leaning toward `dir`. */
function blade(m, color, x, z, h, w, dir, lean) {
  const side = [Math.cos(dir + Math.PI / 2) * w, Math.sin(dir + Math.PI / 2) * w];
  const off = (t) => [Math.cos(dir) * lean * t * t, Math.sin(dir) * lean * t * t];
  const p = (t, s) => {
    const o = off(t);
    const k = (1 - t) * s;
    return [x + o[0] + side[0] * k, h * t, z + o[1] + side[1] * k];
  };
  const b0 = p(0, -0.5), b1 = p(0, 0.5), m0 = p(0.55, -0.5), m1 = p(0.55, 0.5), tip = p(1, 0);
  m.tri(color, b0, b1, m1);
  m.tri(color, b0, m1, m0);
  m.tri(color, m0, m1, tip);
}

/** Low-poly squashed dome (snow mound, bush ball): `n` sides, 2 rings. */
function dome(m, color, cx, cy, cz, r, h, n = 7, rot = 0) {
  const ring = (k, rr, y) => Array.from({ length: n }, (_, i) => {
    const a = rot + (i / n) * Math.PI * 2 + k * 0.4;
    return [cx + Math.cos(a) * rr * range(0.9, 1.1), cy + y, cz + Math.sin(a) * rr * range(0.9, 1.1)];
  });
  const r0 = ring(0, r, 0), r1 = ring(1, r * 0.72, h * 0.62);
  const top = [cx, cy + h, cz];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.tri(color, r0[i], r1[i], r0[j]);
    m.tri(color, r0[j], r1[i], r1[j]);
    m.tri(color, r1[i], top, r1[j]);
  }
}

/** Full low-poly ball (bush): dome + flipped bottom half. */
function ball(m, color, cx, cy, cz, r, n = 7) {
  dome(m, color, cx, cy, cz, r, r, n);
  const b = model();
  dome(b, color, cx, -cy, cz, r, r * 0.8, n);
  for (const [c, v] of b.parts) for (let i = 0; i < v.length; i += 3) {
    const f = (p) => [p[0], -p[1], p[2]];
    m.tri(c, f(v[i]), f(v[i + 2]), f(v[i + 1])); // mirrored: swap winding
  }
}

const G = ["#93c46e", "#7cb05b", "#a9d488"]; // greens
const SNOW = "#f5f9fd";

function tuft(m, cx, cz, n, radius, hMin, hMax, colors = G) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * radius;
    blade(m, colors[i % colors.length], cx + Math.cos(a) * d, cz + Math.sin(a) * d, range(hMin, hMax), range(0.05, 0.08), a + range(-0.6, 0.6), range(0.06, 0.16));
  }
}

const LAWN = ["#86c45f", "#7bb956", "#93cd6c", "#71ae4f"];
const LAWN_EDGE = "#5c9443";

/**
 * Flat lawn slab, 1 x 1 m (stretch it with Width / Depth in the editor), 4 cm thick.
 * The top is cut into small faceted triangles in several greens; `snow` 0..1 whitens some.
 */
function lawnSquare(m, snow = 0, n = 6, h = 0.04) {
  const top = (i, j) => [-0.5 + i / n, h + (i % n && j % n ? range(-0.006, 0.006) : 0), -0.5 + j / n];
  const pts = [];
  for (let i = 0; i <= n; i++) { pts.push([]); for (let j = 0; j <= n; j++) pts[i].push(top(i, j)); }
  const col = () => (rnd() < snow ? (rnd() < 0.5 ? SNOW : "#e8f0f7") : LAWN[Math.floor(rnd() * LAWN.length)]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = pts[i][j], b = pts[i + 1][j], c = pts[i + 1][j + 1], d = pts[i][j + 1];
    m.tri(col(), a, d, c);
    m.tri(col(), a, c, b);
  }
  // Sides
  const e = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  for (let k = 0; k < 4; k++) {
    const [x0, z0] = e[k], [x1, z1] = e[(k + 1) % 4];
    m.tri(LAWN_EDGE, [x0, 0, z0], [x1, 0, z1], [x1, h, z1]);
    m.tri(LAWN_EDGE, [x0, 0, z0], [x1, h, z1], [x0, h, z0]);
  }
}

/** Round lawn, 1 m across. */
function lawnRound(m, n = 18, h = 0.04) {
  const ring = (r) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * r, h, Math.sin((i / n) * 6.283) * r]);
  const outer = ring(0.5), inner = ring(0.28), c = [0, h, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const g = () => LAWN[Math.floor(rnd() * LAWN.length)];
    m.tri(g(), c, inner[j], inner[i]);
    m.tri(g(), inner[i], inner[j], outer[i]);
    m.tri(g(), inner[j], outer[j], outer[i]);
    const o0 = outer[i], o1 = outer[j];
    m.tri(LAWN_EDGE, [o0[0], 0, o0[2]], [o1[0], 0, o1[2]], o1);
    m.tri(LAWN_EDGE, [o0[0], 0, o0[2]], o1, o0);
  }
}

const MODELS = {
  lawn: () => { const m = model(); lawnSquare(m, 0); return m; },
  "lawn-snowy": () => { const m = model(); lawnSquare(m, 0.3); return m; },
  "lawn-round": () => { const m = model(); lawnRound(m); return m; },
  "grass-tuft": () => { const m = model(); tuft(m, 0, 0, 11, 0.14, 0.3, 0.55); return m; },
  "grass-snowy": () => {
    const m = model();
    tuft(m, 0, 0, 12, 0.18, 0.3, 0.6);
    dome(m, SNOW, 0.05, 0, 0.02, 0.24, 0.12, 8);
    dome(m, SNOW, -0.18, 0, 0.12, 0.13, 0.07, 6, 1);
    return m;
  },
  "grass-patch": () => {
    const m = model();
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.75; tuft(m, Math.cos(a) * d, Math.sin(a) * d, 7, 0.14, 0.18, 0.42); }
    for (let i = 0; i < 4; i++) { const a = rnd() * 6.283, d = range(0.2, 0.85); dome(m, SNOW, Math.cos(a) * d, 0, Math.sin(a) * d, range(0.12, 0.22), range(0.05, 0.09), 6, a); }
    return m;
  },
  "grass-tall": () => { const m = model(); tuft(m, 0, 0, 14, 0.2, 0.7, 1.15, ["#c8b878", "#a9a35f", "#b9c27a"]); return m; },
  "bush-snowy": () => {
    const m = model();
    ball(m, "#4f8a4a", 0, 0.32, 0, 0.36);
    ball(m, "#5f9a55", 0.3, 0.24, 0.12, 0.27);
    ball(m, "#477f43", -0.26, 0.22, 0.08, 0.25);
    dome(m, SNOW, 0, 0.55, 0, 0.27, 0.13, 7);
    dome(m, SNOW, 0.3, 0.42, 0.12, 0.19, 0.09, 6, 1);
    dome(m, SNOW, -0.26, 0.39, 0.08, 0.17, 0.08, 6, 2);
    return m;
  },
  "bush-berries": () => {
    const m = model();
    ball(m, "#3f7a45", 0, 0.3, 0, 0.34);
    ball(m, "#4c8a4e", 0.26, 0.22, -0.1, 0.24);
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.283, y = range(0.25, 0.55); ball(m, "#d43a3a", Math.cos(a) * 0.3, y, Math.sin(a) * 0.3, 0.045, 5); }
    dome(m, SNOW, 0, 0.56, 0, 0.22, 0.1, 7);
    return m;
  },
};

function toGlb(m) {
  const bins = [], views = [], accessors = [], prims = [], materials = [];
  let off = 0;
  for (const [color, verts] of m.parts) {
    const pos = new Float32Array(verts.flat());
    const nor = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 9) {
      const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2];
      const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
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
    materials.push({ pbrMetallicRoughness: { baseColorFactor: [...hex(color), 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true });
    prims.push({ attributes: { POSITION: accessors.length - 2, NORMAL: accessors.length - 1 }, material: materials.length - 1 });
  }
  const bin = Buffer.concat(bins);
  const json = {
    asset: { version: "2.0", generator: "make-grass.mjs" },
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
  seed = [...name].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 2147483647 || 1;
  const glb = toGlb(make());
  fs.writeFileSync(path.join(OUT, `${name}.glb`), glb);
  console.log(name, glb.length, "bytes");
}
