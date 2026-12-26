// Gera os dois GLBs arquitetônicos leves da fatia Heliponto do Skyline (BO6)
// a partir das coordenadas exatas de skyline_decalque_v3.json (deslocadas por DX=+27.5, DZ=+1.5).
// Uso: node tools/build-skyline-heliponto-glb.mjs
import fs from 'node:fs';
import path from 'node:path';

const DX = 27.5, DZ = 1.5;
const mx = (x) => x + DX;
const mz = (z) => z + DZ;

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinearRGBA(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
    1.0,
  ];
}

class GlbBuilder {
  constructor() {
    this.byColor = new Map(); // hex -> { pos: [], norm: [], idx: [] }
  }
  bucket(hex) {
    const k = hex.toLowerCase();
    if (!this.byColor.has(k)) this.byColor.set(k, { pos: [], norm: [], idx: [] });
    return this.byColor.get(k);
  }
  addTri(hex, a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const bk = this.bucket(hex);
    const base = bk.pos.length / 3;
    bk.pos.push(...a, ...b, ...c);
    bk.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    bk.idx.push(base, base + 1, base + 2);
  }
  addQuad(hex, a, b, c, d) {
    this.addTri(hex, a, b, c);
    this.addTri(hex, a, c, d);
  }
  addBox(hex, x0, y0, z0, x1, y1, z1) {
    // 6 faces CCW outward
    // +Y
    this.addQuad(hex, [x0,y1,z1], [x1,y1,z1], [x1,y1,z0], [x0,y1,z0]);
    // -Y
    this.addQuad(hex, [x0,y0,z0], [x1,y0,z0], [x1,y0,z1], [x0,y0,z1]);
    // +X
    this.addQuad(hex, [x1,y0,z1], [x1,y0,z0], [x1,y1,z0], [x1,y1,z1]);
    // -X
    this.addQuad(hex, [x0,y0,z0], [x0,y0,z1], [x0,y1,z1], [x0,y1,z0]);
    // +Z
    this.addQuad(hex, [x0,y0,z1], [x1,y0,z1], [x1,y1,z1], [x0,y1,z1]);
    // -Z
    this.addQuad(hex, [x1,y0,z0], [x0,y0,z0], [x0,y1,z0], [x1,y1,z0]);
  }
  // Extrude 2D polygon (CCW in XZ, looking down from +Y: note in right-handed Y-up, +X right, +Z toward viewer, so CCW in (x, -z) = CW in (x, z))
  addPolyPrism(hex, pts, y0, y1) {
    // Ensure signed area in (x, z) is negative (so outward normals point out when Y is up)
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
      area += (x1 * z2 - x2 * z1);
    }
    const p = area > 0 ? [...pts].reverse() : pts;
    // Centroid fan for top & bottom (works for convex / star-shaped polygons)
    let cx = 0, cz = 0;
    for (const [x, z] of p) { cx += x; cz += z; }
    cx /= p.length; cz /= p.length;
    for (let i = 0; i < p.length; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length];
      // Top (+Y)
      this.addTri(hex, [cx, y1, cz], [x1, y1, z1], [x2, y1, z2]);
      // Bottom (-Y)
      this.addTri(hex, [cx, y0, cz], [x2, y0, z2], [x1, y0, z1]);
      // Side
      this.addQuad(hex, [x1, y0, z1], [x2, y0, z2], [x2, y1, z2], [x1, y1, z1]);
    }
  }
  // Flat ring/arc on Y plane (for circular helipad & yellow bands)
  addAnnulusArc(hex, cx, cz, rIn, rOut, y0, y1, a0, a1, segs = 40) {
    for (let i = 0; i < segs; i++) {
      const t0 = a0 + (a1 - a0) * (i / segs);
      const t1 = a0 + (a1 - a0) * ((i + 1) / segs);
      const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
      const p00 = [cx + rIn * c0, y1, cz + rIn * s0];
      const p10 = [cx + rOut * c0, y1, cz + rOut * s0];
      const p11 = [cx + rOut * c1, y1, cz + rOut * s1];
      const p01 = [cx + rIn * c1, y1, cz + rIn * s1];
      // Top face (+Y): check normal
      this.addQuad(hex, p00, p01, p11, p10);
      if (y1 - y0 > 0.002) {
        const b00 = [p00[0], y0, p00[2]], b10 = [p10[0], y0, p10[2]], b11 = [p11[0], y0, p11[2]], b01 = [p01[0], y0, p01[2]];
        // Outer wall
        this.addQuad(hex, b10, b11, p11, p10);
        // Inner wall
        this.addQuad(hex, b01, b00, p00, p01);
      }
    }
  }
  // Angled strut / beam between two 3D points p0 and p1 with cross-section (w, h)
  addBeam3D(hex, p0, p1, w, h) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const L = Math.hypot(dx, dy, dz) || 1;
    const fx = dx / L, fy = dy / L, fz = dz / L;
    // Right vector = normalize(cross(forward, up(0,1,0)))
    let rx = -fz, ry = 0, rz = fx;
    let rL = Math.hypot(rx, ry, rz);
    if (rL < 1e-4) { rx = 1; ry = 0; rz = 0; rL = 1; }
    rx /= rL; rz /= rL;
    // Local up = cross(right, forward)
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;
    const hw = w / 2, hh = h / 2;
    const ring = (p) => [
      [p[0] - rx * hw - ux * hh, p[1] - ry * hw - uy * hh, p[2] - rz * hw - uz * hh],
      [p[0] + rx * hw - ux * hh, p[1] + ry * hw - uy * hh, p[2] + rz * hw - uz * hh],
      [p[0] + rx * hw + ux * hh, p[1] + ry * hw + uy * hh, p[2] + rz * hw + uz * hh],
      [p[0] - rx * hw + ux * hh, p[1] - ry * hw + uy * hh, p[2] - rz * hw + uz * hh],
    ];
    const a = ring(p0), b = ring(p1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.addQuad(hex, a[i], a[j], b[j], b[i]);
    }
    this.addQuad(hex, a[3], a[2], a[1], a[0]);
    this.addQuad(hex, b[0], b[1], b[2], b[3]);
  }
  // Sloped balustrade wall running along X from x0 to x1, thickness z0..z1, bottom yBot(x), top yTop(x)
  addSlopedWallX(hex, x0, x1, z0, z1, y0Bot, y0Top, y1Bot, y1Top) {
    const f0 = [x0, y0Bot, z1], f1 = [x1, y1Bot, z1], f2 = [x1, y1Top, z1], f3 = [x0, y0Top, z1];
    const b0 = [x0, y0Bot, z0], b1 = [x1, y1Bot, z0], b2 = [x1, y1Top, z0], b3 = [x0, y0Top, z0];
    this.addQuad(hex, f0, f1, f2, f3); // +Z
    this.addQuad(hex, b1, b0, b3, b2); // -Z
    this.addQuad(hex, f3, f2, b2, b3); // Top sloped
    this.addQuad(hex, b0, b1, f1, f0); // Bottom
    this.addQuad(hex, b0, f0, f3, b3); // -X end
    this.addQuad(hex, f1, b1, b2, f2); // +X end
  }
  // Tapered cylinder / cone frustum along Y
  addFrustum(hex, cx, cz, y0, y1, r0, r1, segs = 10) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = [cx + r0 * c0, y0, cz + r0 * s0];
      const b1 = [cx + r0 * c1, y0, cz + r0 * s1];
      const t1 = [cx + r1 * c1, y1, cz + r1 * s1];
      const t0 = [cx + r1 * c0, y1, cz + r1 * s0];
      this.addQuad(hex, b0, t0, t1, b1);
      if (r1 > 0.001) this.addTri(hex, [cx, y1, cz], t1, t0);
      if (r0 > 0.001) this.addTri(hex, [cx, y0, cz], b0, b1);
    }
  }
  toGLB() {
    const chunks = [];
    let byteOffset = 0;
    const bufferViews = [];
    const accessors = [];
    const materials = [];
    const meshes = [];
    const nodes = [];

    const pushBuf = (buf, target) => {
      const pad = (4 - (buf.length % 4)) % 4;
      const padded = pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf;
      const bvIdx = bufferViews.length;
      bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, ...(target ? { target } : {}) });
      chunks.push(padded);
      byteOffset += padded.length;
      return bvIdx;
    };

    for (const [hex, bk] of this.byColor.entries()) {
      if (!bk.idx.length) continue;
      const matIdx = materials.length;
      materials.push({
        name: 'mat_' + hex.slice(1),
        pbrMetallicRoughness: { baseColorFactor: hexToLinearRGBA(hex), metallicFactor: 0.0, roughnessFactor: 0.85 },
      });

      const posArr = new Float32Array(bk.pos);
      const normArr = new Float32Array(bk.norm);
      const idxArr = new Uint32Array(bk.idx);

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < posArr.length; i += 3) {
        if (posArr[i] < minX) minX = posArr[i]; if (posArr[i] > maxX) maxX = posArr[i];
        if (posArr[i+1] < minY) minY = posArr[i+1]; if (posArr[i+1] > maxY) maxY = posArr[i+1];
        if (posArr[i+2] < minZ) minZ = posArr[i+2]; if (posArr[i+2] > maxZ) maxZ = posArr[i+2];
      }

      const posBv = pushBuf(Buffer.from(posArr.buffer), 34962);
      const normBv = pushBuf(Buffer.from(normArr.buffer), 34962);
      const idxBv = pushBuf(Buffer.from(idxArr.buffer), 34963);

      const posAcc = accessors.length;
      accessors.push({ bufferView: posBv, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] });
      const normAcc = accessors.length;
      accessors.push({ bufferView: normBv, componentType: 5126, count: normArr.length / 3, type: 'VEC3' });
      const idxAcc = accessors.length;
      accessors.push({ bufferView: idxBv, componentType: 5125, count: idxArr.length, type: 'SCALAR' });

      const meshIdx = meshes.length;
      meshes.push({ name: 'part_' + hex.slice(1), primitives: [{ attributes: { POSITION: posAcc, NORMAL: normAcc }, indices: idxAcc, material: matIdx }] });
      nodes.push({ mesh: meshIdx, name: 'node_' + hex.slice(1) });
    }

    const binBuf = Buffer.concat(chunks);
    const gltf = {
      asset: { version: '2.0', generator: 'docao-skyline-heliponto-builder' },
      scene: 0,
      scenes: [{ nodes: nodes.map((_, i) => i) }],
      nodes,
      meshes,
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: binBuf.length }],
    };

    let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
    const jPad = (4 - (jsonBuf.length % 4)) % 4;
    if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

    const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); // 'glTF'
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(totalLen, 8);

    const jsonHdr = Buffer.alloc(8);
    jsonHdr.writeUInt32LE(jsonBuf.length, 0);
    jsonHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

    const binHdr = Buffer.alloc(8);
    binHdr.writeUInt32LE(binBuf.length, 0);
    binHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

    return Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]);
  }
}

// ============================================================
// 1) heliponto-floor.glb (edges: false, shadow: false)
//    Piso circular do heliponto, faixas amarelas concêntricas, esplanada escura molhada e terraço sul
// ============================================================
const floor = new GlbBuilder();
const HCX = mx(-39.0), HCZ = mz(-1.57), HR = 5.82;

// Circular helipad disc (dark wet slate)
{
  const pts = [];
  const segs = 48;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([HCX + HR * Math.cos(a), HCZ + HR * Math.sin(a)]);
  }
  floor.addPolyPrism('#3a3f47', pts, -0.8, 0.025);
  // Subtle inner circle pad
  const ptsIn = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ptsIn.push([HCX + 3.8 * Math.cos(a), HCZ + 3.8 * Math.sin(a)]);
  }
  floor.addPolyPrism('#343940', ptsIn, 0.022, 0.029);
}

// Outer stone curb around the circular helipad west arc (outside the rooftop edge)
floor.addAnnulusArc('#5f5a53', HCX, HCZ, HR, HR + 0.34, -0.8, 0.14, Math.PI * 0.24, Math.PI * 1.76, 40);

// 4 concentric curved yellow/amber safety bands on the helipad (1:1 with f0000!)
for (const r of [4.28, 4.62, 4.96, 5.30]) {
  floor.addAnnulusArc('#c99a2e', HCX, HCZ, r, r + 0.13, 0.028, 0.036, -Math.PI * 0.42, Math.PI * 0.42, 32);
}
// Thin outer yellow ring around the whole pad
floor.addAnnulusArc('#b88b28', HCX, HCZ, 5.56, 5.66, 0.028, 0.035, 0, Math.PI * 2, 48);

// Main dark wet tiled ground esplanade (from helipad east to building & stairs)
floor.addBox('#3e434b', mx(-35.0), -0.8, mz(-7.71), mx(-19.79), 0.02, mz(15.14));
// Dark slate tile-grid accent bands across the helipad apron (subtle dark-gray stone sheen)
for (let gx = -34; gx <= -20; gx += 2.4) {
  floor.addBox('#353a42', mx(gx), 0.02, mz(-7.5), mx(gx + 0.08), 0.024, mz(14.8));
}
for (let gz = -7; gz <= 14; gz += 2.4) {
  floor.addBox('#353a42', mx(-34.8), 0.02, mz(gz), mx(-19.9), 0.024, mz(gz + 0.08));
}

// South terrace / Bar ground floor (slightly warmer light-gray/beige stone pavers, matching f0000 right side)
floor.addBox('#6f6b64', mx(-27.86), -0.8, mz(-17.57), mx(-14.0), 0.022, mz(-5.71));
// Tunnel ground floor
floor.addBox('#2d3138', mx(-24.43), -0.8, mz(-5.71), mx(-19.79), 0.022, mz(-2.00));

// Rooftop architectural perimeter fascia slab visible along open edges
floor.addBox('#cec7bc', mx(-35.2), -1.1, mz(15.14), mx(-19.79), 0.06, mz(15.48));
floor.addBox('#cec7bc', mx(-35.2), -1.1, mz(-8.05), mx(-27.86), 0.06, mz(-7.71));
floor.addBox('#cec7bc', mx(-28.20), -1.1, mz(-17.90), mx(-27.86), 0.06, mz(-7.71));
floor.addBox('#cec7bc', mx(-28.20), -1.1, mz(-17.90), mx(-13.8), 0.06, mz(-17.57));

// ============================================================
// 2) heliponto-arch.glb (edges: true, shadow: true)
//    Detalhes arquitetônicos curvos, diagonais, degraus, mosaico, porta dupla e ciprestes
// ============================================================
const arch = new GlbBuilder();

// 2A) Bloco Noroeste (bloco_noroeste: x=-34.71..-28.93, z=9.43..15.14) with true rounded NW corner
{
  const x0 = mx(-34.71), x1 = mx(-28.93), z0 = mz(9.43), z1 = mz(15.14);
  const r = 1.57; // exact radius from v3 decalque
  const cx = x0 + r, cz = z1 - r;
  const pts = [[x0, z0], [x1, z0], [x1, z1]];
  // Rounded NW corner from (x0+r, z1) around to (x0, z1-r)
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * 0.5 + (i / 12) * (Math.PI * 0.5);
    pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  arch.addPolyPrism('#d8d1c6', pts, 0.02, 3.25);
  // Dark slate roof coping / overhang
  arch.addPolyPrism('#43474f', pts, 3.25, 3.48);
  // Warm beige architectural panel on the east-facing & south-facing sides (visible on left of f0000!)
  arch.addBox('#c4b49f', x1 - 0.06, 0.25, z0 + 0.35, x1 + 0.05, 3.05, z1 - 0.35);
  arch.addBox('#c4b49f', x0 + 0.35, 0.25, z0 - 0.05, x1 - 0.35, 3.05, z0 + 0.06);
  arch.addBox('#3d4047', x0 + 0.2, 0.02, z0 - 0.08, x1 - 0.2, 0.22, z0 + 0.06);
}

// 2B) Escada Heliponto Norte (escada_heliponto_norte: x=-27.79..-24.43, z=3.79..7.00, y=0..3.6)
{
  const sx0 = mx(-27.79), sx1 = mx(-24.43), sz0 = mz(3.79), sz1 = mz(7.00);
  const steps = 14;
  const run = (sx1 - sx0) / steps;
  const rise = 3.6 / steps;
  const wallT = 0.24;
  for (let i = 0; i < steps; i++) {
    const xA = sx0 + i * run, xB = xA + run + 0.01;
    const yTop = (i + 1) * rise;
    // Travertine step block
    arch.addBox(i % 2 === 0 ? '#9c9489' : '#938b80', xA, Math.max(0, yTop - rise - 0.08), sz0 + wallT, xB, yTop, sz1 - wallT);
  }
  // Sloped taupe-brown concrete side balustrades (1:1 with f0009 & f0012!)
  arch.addSlopedWallX('#7d614e', sx0 - 0.12, sx1 + 0.05, sz0, sz0 + wallT, 0, 1.05, 0, 4.65);
  arch.addSlopedWallX('#7d614e', sx0 - 0.12, sx1 + 0.05, sz1 - wallT, sz1, 0, 1.05, 0, 4.65);
  // Angled brass handrails on top of both balustrades
  arch.addBeam3D('#bfa060', [sx0 - 0.1, 1.09, sz0 + wallT / 2], [sx1 + 0.05, 4.69, sz0 + wallT / 2], 0.06, 0.05);
  arch.addBeam3D('#bfa060', [sx0 - 0.1, 1.09, sz1 - wallT / 2], [sx1 + 0.05, 4.69, sz1 - wallT / 2], 0.06, 0.05);
}

// 2C) Escada Heliponto Sul (escada_heliponto_sul: x=-20.93..-16.36, z=-8.86..-5.71, y=0..3.6)
{
  const sx0 = mx(-20.93), sx1 = mx(-16.36), sz0 = mz(-8.86), sz1 = mz(-5.71);
  const steps = 16;
  const run = (sx1 - sx0) / steps;
  const rise = 3.6 / steps;
  const wallT = 0.24;
  for (let i = 0; i < steps; i++) {
    const xA = sx0 + i * run, xB = xA + run + 0.01;
    const yTop = (i + 1) * rise;
    arch.addBox(i % 2 === 0 ? '#a0988d' : '#968e83', xA, Math.max(0, yTop - rise - 0.08), sz0 + wallT, xB, yTop, sz1 - wallT);
  }
  // Sloped crisp white/cream concrete side balustrades (1:1 with f0000!)
  arch.addSlopedWallX('#dfd9cf', sx0 - 0.12, sx1 + 0.05, sz0, sz0 + wallT, 0, 1.05, 0, 4.65);
  arch.addSlopedWallX('#dfd9cf', sx0 - 0.12, sx1 + 0.05, sz1 - wallT, sz1, 0, 1.05, 0, 4.65);
  // Angled brass handrails
  arch.addBeam3D('#bfa060', [sx0 - 0.1, 1.09, sz0 + wallT / 2], [sx1 + 0.05, 4.69, sz0 + wallT / 2], 0.06, 0.05);
  arch.addBeam3D('#bfa060', [sx0 - 0.1, 1.09, sz1 - wallT / 2], [sx1 + 0.05, 4.69, sz1 - wallT / 2], 0.06, 0.05);
}

// 2D) Central Stone Wall Mosaic Panel & Stacked Stone Relief (west face of base_patamar_heliponto_norte at x=-24.43, z=-2.00..3.79)
{
  const wx = mx(-24.43);
  const zMid = mz(0.895);
  // Stacked stone relief courses flanking the mosaic
  const stoneCols = ['#8a8074', '#746b60', '#9f9486', '#696157'];
  for (let row = 0; row < 10; row++) {
    const yA = 0.06 + row * 0.34, yB = yA + 0.30;
    for (let col = 0; col < 12; col++) {
      const zA = mz(-1.92) + col * 0.47, zB = zA + 0.43;
      // Leave space for center mosaic frame
      if (zA > zMid - 1.32 && zB < zMid + 1.32 && yA > 0.55 && yB < 3.15) continue;
      const depth = 0.05 + ((row * 7 + col * 13) % 4) * 0.015;
      arch.addBox(stoneCols[(row + col) % stoneCols.length], wx - depth, yA, zA, wx + 0.02, yB, zB);
    }
  }
  // Dark bronze frame around square mosaic panel (2.4 x 2.4 m, centered at zMid, y=0.68..3.08)
  const mw = 2.4, mh = 2.4, y0m = 0.68, fr = 0.10;
  arch.addBox('#4a4139', wx - 0.14, y0m - fr, zMid - mw/2 - fr, wx + 0.02, y0m + mh + fr, zMid + mw/2 + fr);
  // 6x6 geometric checkerboard mosaic tiles
  const tileCols = ['#c4bab0', '#9c9286', '#d6cdc2', '#7e766d', '#b3a89c'];
  const n = 6, tw = mw / n, th = mh / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const tc = tileCols[(r * 3 + c * 2 + (r % 2)) % tileCols.length];
      const depth = 0.17 + ((r + c) % 3) * 0.012;
      arch.addBox(tc, wx - depth, y0m + r * th + 0.015, zMid - mw/2 + c * tw + 0.015, wx - 0.12, y0m + (r + 1) * th - 0.015, zMid - mw/2 + (c + 1) * tw - 0.015);
    }
  }
  // Two white vertical wall sconces flanking the mosaic
  arch.addBox('#f2ece1', wx - 0.16, 1.72, zMid - 1.56, wx - 0.02, 2.04, zMid - 1.44);
  arch.addBox('#f2ece1', wx - 0.16, 1.72, zMid + 1.44, wx - 0.02, 2.04, zMid + 1.56);

  // Small potted double-ball topiary in white planter tucked between north stairs and central wall (f0000, f0009)
  const tx = mx(-24.85), tz = mz(3.35);
  arch.addBox('#e5e0d8', tx - 0.24, 0.02, tz - 0.24, tx + 0.24, 0.85, tz + 0.24);
  arch.addFrustum('#5c4534', tx, tz, 0.85, 1.95, 0.05, 0.04, 6);
  arch.addFrustum('#384d2c', tx, tz, 1.05, 1.65, 0.34, 0.26, 8);
  arch.addFrustum('#455e36', tx, tz, 1.62, 2.25, 0.30, 0.18, 8);
}

// 2E) Closed Gray-Taupe Double Door on 1st-Floor Escritório Facade (x=-19.79, z=0.6..3.4, y=3.6..6.1, f0014-f0016)
{
  const dx = mx(-19.79);
  const dz = mz(2.0);
  // Outer bronze doorframe
  arch.addBox('#4e463f', dx - 0.10, 3.60, dz - 1.38, dx + 0.04, 6.18, dz + 1.38);
  // Left & right gray-taupe door leaves
  arch.addBox('#6e655d', dx - 0.08, 3.62, dz - 1.30, dx + 0.02, 6.10, dz - 0.02);
  arch.addBox('#6e655d', dx - 0.08, 3.62, dz + 0.02, dx + 0.02, 6.10, dz + 1.30);
  // Handles
  arch.addBox('#c8c2b8', dx - 0.14, 4.65, dz - 0.14, dx - 0.07, 4.82, dz - 0.06);
  arch.addBox('#c8c2b8', dx - 0.14, 4.65, dz + 0.06, dx - 0.07, 4.82, dz + 0.14);
  // Dark bronze awning/lintel above the double door
  arch.addBox('#54483f', dx - 0.34, 6.22, dz - 1.55, dx + 0.04, 6.38, dz + 1.55);
  // Two white vertical wall sconces flanking the double door
  arch.addBox('#f2ece1', dx - 0.18, 5.25, dz - 1.88, dx + 0.02, 5.68, dz - 1.70);
  arch.addBox('#f2ece1', dx - 0.18, 5.25, dz + 1.70, dx + 0.02, 5.68, dz + 1.88);
}

// 2F) Two Tall Slender Cypresses in Terracotta Pots on Patamar Oeste (flanking the double door, f0014-f0016!)
function addCypress(cx, cz, yBase, potH, treeH, potR = 0.38, treeR = 0.42) {
  arch.addFrustum('#8f5438', cx, cz, yBase, yBase + potH, potR * 0.85, potR, 10);
  arch.addFrustum('#5c3825', cx, cz, yBase + potH - 0.05, yBase + potH + 0.02, potR * 0.9, potR * 0.9, 10);
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers, t1 = (i + 1) / tiers;
    const yb = yBase + potH + t0 * treeH * 0.85;
    const yt = yBase + potH + t1 * treeH;
    const r0 = treeR * (1 - t0 * 0.65);
    const r1 = i === tiers - 1 ? 0.04 : treeR * (1 - t1 * 0.72);
    arch.addFrustum(i % 2 === 0 ? '#3f5032' : '#4d613d', cx, cz, yb, yt, r0, r1, 8);
  }
}
// Cypresses on 1st floor patamar oeste (visible above central wall in f0000 AND right beside double door in f0015!)
addCypress(mx(-20.45), mz(4.45), 3.60, 0.72, 2.55, 0.36, 0.36);
addCypress(mx(-20.45), mz(-0.45), 3.60, 0.72, 2.55, 0.36, 0.36);

// 2G) Floreira Heliponto (x=-25.71..-23.29, z=9.21..11.64): stone planter + sculpted conical conifer + white umbrella
{
  const fx = mx(-24.50), fz = mz(10.42);
  // Conical tiered conifer tree (matching f0000 left!)
  arch.addFrustum('#5c4636', fx, fz, 0.65, 1.15, 0.14, 0.10, 8);
  arch.addFrustum('#3c522f', fx, fz, 0.85, 1.75, 1.05, 0.68, 10);
  arch.addFrustum('#496339', fx, fz, 1.55, 2.45, 0.74, 0.38, 10);
  arch.addFrustum('#3c522f', fx, fz, 2.25, 3.05, 0.42, 0.06, 8);
  // Closed white patio umbrella on north esplanade (visible left of planter in f0000 & f0009)
  const ux = mx(-28.4), uz = mz(13.6);
  arch.addFrustum('#6e6b65', ux, uz, 0.02, 0.10, 0.32, 0.28, 8);
  arch.addFrustum('#8c8880', ux, uz, 0.10, 2.55, 0.04, 0.04, 6);
  arch.addFrustum('#e8e4dc', ux, uz, 0.95, 2.45, 0.26, 0.06, 8);
}

// 2H) Diagonal White Concrete Struts on the Signature High Overhead Pergola Beam (y=8.4..8.9, f0000!)
// Left diagonal strut from front overhead beam (x=-25.8, z=4.5, y=8.5) back to building roof (x=-19.8, z=6.0, y=7.3)
arch.addBeam3D('#dfd9cf', [mx(-25.8), 8.55, mz(4.8)], [mx(-19.8), 7.35, mz(4.8)], 0.55, 0.42);
// Center-right diagonal strut over the tunnel / south stairs
arch.addBeam3D('#dfd9cf', [mx(-25.8), 8.55, mz(-3.5)], [mx(-19.8), 7.35, mz(-3.5)], 0.55, 0.42);
// Right diagonal strut tying to south colonnade
arch.addBeam3D('#dfd9cf', [mx(-25.8), 8.55, mz(-12.5)], [mx(-19.8), 7.35, mz(-12.5)], 0.55, 0.42);

// 2I) South Terrace Plants in planters (floreira_terraco_s1 & s2) + small decorative grill detail on bar
addCypress(mx(-20.8), mz(-17.0), 0.72, 0.10, 1.35, 0.22, 0.48);
addCypress(mx(-15.4), mz(-17.2), 0.72, 0.10, 1.45, 0.22, 0.52);
// Dark wood / stainless grill accent on cobertura_terraco_l
arch.addBox('#5e4636', mx(-21.6), 0.04, mz(-12.4), mx(-18.9), 0.92, mz(-11.2));
arch.addBox('#b8b4ae', mx(-21.7), 0.92, mz(-12.5), mx(-18.8), 1.02, mz(-11.1));

const outDir = path.resolve('assets/maps/skyline-heliponto');
fs.mkdirSync(outDir, { recursive: true });
const floorBuf = floor.toGLB();
const archBuf = arch.toGLB();
fs.writeFileSync(path.join(outDir, 'heliponto-floor.glb'), floorBuf);
fs.writeFileSync(path.join(outDir, 'heliponto-arch.glb'), archBuf);
console.log('Generated:', {
  floorBytes: floorBuf.length,
  archBytes: archBuf.length,
  floorParts: floor.byColor.size,
  archParts: arch.byColor.size,
});
