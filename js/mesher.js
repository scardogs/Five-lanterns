// Turns a distance function (a sculpture written as maths) into a triangle mesh, using surface nets.
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Math.hypot is slow: it guards against overflow that cannot happen here */
export const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
/** Rounded cone from a to b */
export function cone(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hyp(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
}
export function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
  x -= cx; y -= cy; z -= cz; const a = hyp(x / rx, y / ry, z / rz), b = hyp(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return b < 1e-6 ? -Math.min(rx, ry, rz) : a * (a - 1) / b;
}
export const ball = (x, y, z, cx, cy, cz, r) => hyp(x - cx, y - cy, z - cz) - r;
export function rbox(x, y, z, cx, cy, cz, hx, hy, hz, r) {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
  return hyp(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
}

export function mesh(f, lo, hi, h) { const g = meshing(f, lo, hi, h); for (; ;) { const r = g.next(); if (r.done) return r.value; } }
/** The same work in small bites, for doing it while the game is running */
export function* meshing(f, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz), B = 6, reach = B * h * 1.35; // only blocks near the surface are sampled in full
  for (let k = 0; k < nz; k += B, yield) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const m = f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h), full = Math.abs(m) < reach;
    for (let c = k; c < Math.min(k + B, nz); c++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++)
      V[a + nx * (b + ny * c)] = full ? f(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h) : m;
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], idx = [], sx = 1, sy = nx, sz = nx * ny, e = h * .6;
  const C = new Int32Array([0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz]);
  for (let k = 0; k < nz - 1; k++, yield) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + nx * (j + ny * k), s0 = V[o] < 0; if (V[o + 1] < 0 === s0 && V[o + sy] < 0 === s0 && V[o + sy + 1] < 0 === s0 && V[o + sz] < 0 === s0 && V[o + sz + 1] < 0 === s0 && V[o + sz + sy] < 0 === s0 && V[o + sz + sy + 1] < 0 === s0) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (let q = 0; q < 24; q += 2) { const a = E[q], b = E[q + 1], va = V[o + C[a]], vb = V[o + C[b]]; if (va < 0 === vb < 0) continue; const t = va / (va - vb); x += lerp1(a & 1, b & 1, t); y += lerp1(a >> 1 & 1, b >> 1 & 1, t); z += lerp1(a >> 2, b >> 2, t); n++; }
    x = lo[0] + (i + x / n) * h; y = lo[1] + (j + y / n) * h; z = lo[2] + (k + z / n) * h;
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e); const l = hyp(gx, gy, gz) || 1, d = Math.max(-h, Math.min(h, f(x, y, z) / (l / (2 * e)))) * .8;
    gx /= l; gy /= l; gz /= l; id[o] = pos.length / 3; pos.push(x - gx * d, y - gy * d, z - gz * d); nor.push(gx, gy, gz);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + nx * (j + ny * k), s = V[o] < 0;
    if (s !== V[o + sx] < 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], !s);
    if (s !== V[o + sy] < 0) quad(id[o - sx - sz], id[o - sx], id[o], id[o - sz], !s);
    if (s !== V[o + sz] < 0) quad(id[o - sx - sy], id[o - sy], id[o], id[o - sx], !s);
  }
  return { pos, nor, idx };
}
const E = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]); // the twelve edges of a cell
const lerp1 = (a, b, t) => a + (b - a) * t;
