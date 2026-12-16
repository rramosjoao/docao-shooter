// Rosto do boneco de vinil. A textura do TRELLIS traz olhos e boca pintados;
// aqui eles somem por baixo de peças lisas (olho, sobrancelha, boca) presas na cabeça.
// O ciclo troca a cada 3 s. VINIL_FACE_LOOP = false deixa só o feliz.
import * as THREE from 'three';

export const VINIL_FACE_LOOP = true;
export const VINIL_FACE_SEC = 3;
export const VINIL_FACES = ['feliz', 'bravo', 'surpreso', 'triste', 'piscada'];

const SKIN = 0xf0a15a;
const BROW = 0x6a3a1c;
const EYE = 0x140e0c;
const TONGUE = 0xe57888;
const MOUTH = 0x3a1614;

export function vinilFaceName(now = (typeof performance !== 'undefined' ? performance.now() : 0)) {
  if (!VINIL_FACE_LOOP) return 'feliz';
  const t = now / 1000;
  const slot = Math.floor(t / VINIL_FACE_SEC) % VINIL_FACES.length;
  const phase = t % VINIL_FACE_SEC;
  if (phase < 0.14 && VINIL_FACES[slot] !== 'piscada') return 'blink';
  return VINIL_FACES[slot];
}

function lambert(color) {
  return new THREE.MeshLambertMaterial({ color });
}

// Apaga olhos, sobrancelha e boca pintados. O focinho rosado e a bochecha ficam.
export function softenVinilFace(map, geo) {
  const img = map && map.image;
  if (!img || !img.width || !geo.attributes.uv || typeof document === 'undefined') return map;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height);
  const data = im.data;
  const W = c.width, H = c.height;
  const mask = new Uint8Array(W * H);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const nrm = geo.attributes.normal;
  let sr = 0, sg = 0, sb = 0, sn = 0;
  const stamp = (px, py, rad) => {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (dx * dx + dy * dy > rad * rad) continue;
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      mask[y * W + x] = 1;
    }
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nz = nrm ? nrm.getZ(i) : 1;
    const front = y > 0.15 && y < 0.44 && z > 0.1 && Math.abs(x) < 0.22;
    if (!front) continue;
    const u = uv.getX(i), v = uv.getY(i);
    const px = Math.max(0, Math.min(W - 1, (u * W) | 0));
    const py = Math.max(0, Math.min(H - 1, ((1 - v) * H) | 0));
    const snout = z > 0.24 && y > 0.17 && y < 0.29 && Math.abs(x) < 0.09;
    if (snout) continue;
    stamp(px, py, 2);
    const o = (py * W + px) * 4;
    const r = data[o], gg = data[o + 1], b = data[o + 2];
    const lum = 0.3 * r + 0.5 * gg + 0.2 * b;
    if (lum > 130 && r > b + 15 && gg > 70 && gg < 210) { sr += r; sg += gg; sb += b; sn++; }
  }
  const skin = sn ? [sr / sn, sg / sn, sb / sn] : [236, 154, 92];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const o = i * 4;
    const r = data[o], gg = data[o + 1], b = data[o + 2];
    const lum = 0.3 * r + 0.59 * gg + 0.11 * b;
    const shirt = r > 140 && gg < 120 && b < 110;
    const logo = r > 190 && gg > 190 && b > 190;
    const dark = lum < 95;
    const mouth = r > 150 && r > gg + 20 && b > 80 && lum < 175 && !shirt;
    if (!shirt && !logo && (dark || mouth)) { data[o] = skin[0]; data[o + 1] = skin[1]; data[o + 2] = skin[2]; }
  }
  g.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

function meanFront(pos, nrm, pred) {
  let best = -9;
  for (let i = 0; i < pos.count; i++) {
    const Z = pos.getZ(i);
    if (!pred(pos.getX(i), pos.getY(i), Z, nrm.getX(i), nrm.getY(i), nrm.getZ(i))) continue;
    if (Z > best) best = Z;
  }
  if (best < -8) return null;
  let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, n = 0;
  for (let i = 0; i < pos.count; i++) {
    const X = pos.getX(i), Y = pos.getY(i), Z = pos.getZ(i);
    const NX = nrm.getX(i), NY = nrm.getY(i), NZ = nrm.getZ(i);
    if (!pred(X, Y, Z, NX, NY, NZ) || Z < best - 0.02) continue;
    x += X; y += Y; z += Z; nx += NX; ny += NY; nz += NZ; n++;
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: x / n, y: y / n, z: z / n, nx: nx / len, ny: ny / len, nz: nz / len };
}

function park(obj, anchor, head) {
  const lift = 0.028;
  obj.position.set(
    anchor.x - head[0] + anchor.nx * lift,
    anchor.y - head[1] + anchor.ny * lift,
    anchor.z - head[2] + anchor.nz * lift,
  );
}

export function buildVinilFace(headBone, geo, headJoint) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const snout = meanFront(pos, nrm, (x, y, z) => y > 0.16 && y < 0.30 && Math.abs(x) < 0.1 && z > 0.2) || { x: 0, y: 0.22, z: 0.3, nx: 0, ny: 0, nz: 1 };
  const eyeL = { x: snout.x - 0.115, y: snout.y + 0.072, z: snout.z - 0.055, nx: 0, ny: 0.2, nz: 1 };
  const eyeR = { x: snout.x + 0.115, y: snout.y + 0.072, z: snout.z - 0.055, nx: 0, ny: 0.2, nz: 1 };
  const mouth = { x: snout.x, y: snout.y - 0.052, z: snout.z - 0.01, nx: 0, ny: -0.25, nz: 1 };
  const face = new THREE.Group();
  face.name = 'vinil-face';
  const mkEye = (side) => {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 16), lambert(EYE));
    ball.scale.set(1.05, 1.2, 0.62);
    const glint = ballMesh(0.012, 0xffffff);
    glint.position.set(-side * 0.012, 0.016, 0.038);
    const glint2 = ballMesh(0.004, 0xfff6ea);
    glint2.position.set(side * 0.012, -0.01, 0.018);
    g.add(ball, glint, glint2);
    g.userData.ball = ball;
    return g;
  };
  const eyes = [mkEye(-1), mkEye(1)];
  const brows = [0, 1].map(() => {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.04, 3, 8), lambert(BROW));
    b.rotation.z = Math.PI / 2;
    return b;
  });
  const mouthG = new THREE.Group();
  const cover = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), lambert(0xe89458));
  cover.scale.set(1.85, 0.9, 0.55);
  cover.position.z = 0.008;
  const cavity = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), lambert(MOUTH));
  cavity.scale.set(1.35, 0.72, 0.45);
  const tongue = ballMesh(0.016, TONGUE);
  tongue.scale.set(1.1, 0.55, 0.7);
  tongue.position.set(0, -0.008, 0.01);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 18, Math.PI), lambert(MOUTH));
  smile.rotation.z = Math.PI;
  smile.rotation.x = 0.4;
  const frown = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0055, 8, 16, Math.PI), lambert(MOUTH));
  frown.rotation.x = 0.5;
  const oh = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.006, 8, 16), lambert(MOUTH));
  mouthG.add(cover, cavity, tongue, smile, frown, oh);
  if (eyeL) park(eyes[0], eyeL, headJoint);
  else eyes[0].position.set(-0.07, 0.18, 0.16);
  if (eyeR) park(eyes[1], eyeR, headJoint);
  else eyes[1].position.set(0.07, 0.18, 0.16);
  brows[0].position.copy(eyes[0].position); brows[0].position.y += 0.055; brows[0].position.z += 0.02; brows[0].scale.setScalar(1.6);
  brows[1].position.copy(eyes[1].position); brows[1].position.y += 0.055; brows[1].position.z += 0.02; brows[1].scale.setScalar(1.6);
  if (mouth) park(mouthG, mouth, headJoint);
  else mouthG.position.set(0, 0.04, 0.24);
  mouthG.position.z += 0.01;
  face.add(eyes[0], eyes[1], brows[0], brows[1], mouthG);
  headBone.add(face);
  const parts = { face, eyes, brows, mouthG, cover, cavity, tongue, smile, frown, oh };
  applyVinilFace(parts, 'feliz');
  return parts;
}

function ballMesh(r, color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), lambert(color));
  return m;
}

export function applyVinilFace(parts, name) {
  if (!parts) return;
  const wink = name === 'piscada';
  const blink = name === 'blink';
  const surprise = name === 'surpreso';
  const angry = name === 'bravo';
  const sad = name === 'triste';
  const happy = name === 'feliz' || wink || blink;
  parts.eyes[0].scale.set(1, blink || wink ? 0.18 : surprise ? 1.18 : angry ? 0.88 : 1, 1);
  parts.eyes[1].scale.set(1, blink ? 0.18 : surprise ? 1.18 : angry ? 0.88 : 1, 1);
  const tilt = angry ? -0.55 : sad ? 0.4 : happy ? 0.12 : surprise ? 0.05 : 0;
  const lift = angry ? -0.01 : sad ? 0.012 : surprise ? 0.016 : 0;
  parts.brows.forEach((b, i) => {
    const s = i === 0 ? 1 : -1;
    b.rotation.z = Math.PI / 2 + tilt * s;
    b.position.y = parts.eyes[i].position.y + 0.042 + lift;
  });
  const open = surprise ? 1.15 : happy ? 1 : sad ? 0.45 : angry ? 0.28 : 0.7;
  parts.cavity.visible = true;
  parts.cavity.scale.set(surprise ? 0.7 : angry ? 0.9 : 1.2, angry ? 0.22 : open * 0.62, 0.5);
  parts.cover.visible = !happy;
  parts.tongue.visible = happy && !blink && open > 0.6;
  parts.smile.visible = happy && !surprise;
  parts.frown.visible = sad;
  parts.oh.visible = surprise;
  parts.smile.position.y = open > 0.7 ? -0.02 : 0;
}
