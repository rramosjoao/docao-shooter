// Rosto do boneco de vinil neutro. A boca fechada já está na malha; os olhos pintados
// do TRELLIS ficam por baixo de um decal. O decal cobre a frente da cabeça com a cor
// da pele e redesenha olhos, sobrancelha e boca. Preso no osso da cabeça.
import * as THREE from 'three';

export const VINIL_FACE_LOOP = true;
export const VINIL_FACE_SEC = 3;
export const VINIL_FACES = ['feliz', 'bravo', 'surpreso', 'triste', 'piscadinha'];

const PATCHES = ['bravo', 'surpreso', 'triste', 'piscadinha', 'blink'];

export function vinilFaceName(now = (typeof performance !== 'undefined' ? performance.now() : 0)) {
  if (!VINIL_FACE_LOOP) return 'feliz';
  const t = now / 1000;
  const slot = Math.floor(t / VINIL_FACE_SEC) % VINIL_FACES.length;
  const phase = t % VINIL_FACE_SEC;
  if (phase < 0.14 && VINIL_FACES[slot] !== 'piscadinha') return 'blink';
  return VINIL_FACES[slot];
}

// Desempenho (DOC-54): a pele média sai do atlas inteiro (drawImage + getImageData) e cada
// boneco gerava as suas 6 texturas 512² do rosto. Com a vitrine eram 6 bonecos × 6 texturas,
// cada uma subindo pra GPU na 1ª vez que a expressão aparecia (engasgo na praça). Os clones
// usam o mesmo atlas, então cacheia a pele por textura e as texturas do rosto por pele.
const _skinOf = new WeakMap();
const _faceTex = new Map();
function sampleSkin(map) {
  if (map && _skinOf.has(map)) return _skinOf.get(map);
  const skin = sampleSkinRaw(map);
  if (map && map.image && map.image.width) _skinOf.set(map, skin);
  return skin;
}
function sampleSkinRaw(map) {
  const img = map && map.image;
  const fallback = [224, 156, 88];
  if (!img || !img.width || typeof document === 'undefined') return fallback;
  try {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let r = 0, gc = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      if (R > 210 && G > 140 && G < 190 && B > 60 && B < 120 && R > G + 30) { r += R; gc += G; b += B; n++; }
    }
    if (!n) return fallback;
    return [r / n, gc / n, b / n];
  } catch (e) { return fallback; }
}

function faceGeo() {
  const geo = new THREE.PlaneGeometry(0.32, 0.34, 12, 12);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // O focinho (parte de baixo) avança; os olhos ficam mais atrás, colados na cara.
    const z = 0.20 + Math.max(0, -v.y) * 0.85 - v.x * v.x * 0.35;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function drawFace(ctx, skin, kind) {
  const W = 512, H = 512;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = `rgb(${skin[0] | 0},${skin[1] | 0},${skin[2] | 0})`;
  ctx.beginPath();
  ctx.ellipse(256, 250, 230, 220, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 140, 120, 0.55)';
  ctx.beginPath(); ctx.ellipse(150, 300, 46, 28, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(362, 300, 46, 28, 0, 0, Math.PI * 2); ctx.fill();
  const brow = kind === 'bravo' ? 'angry' : kind === 'triste' ? 'sad' : kind === 'surpreso' ? 'up' : 'soft';
  const wink = kind === 'piscadinha' ? 'right' : kind === 'blink' ? 'both' : '';
  const eyeScale = kind === 'bravo' ? 0.82 : kind === 'surpreso' ? 1.08 : 1;
  eye(ctx, 168, 168, eyeScale, wink === 'both' || wink === 'left');
  eye(ctx, 344, 168, eyeScale, wink === 'both' || wink === 'right');
  brows(ctx, brow);
  mouth(ctx, kind);
}

function eye(ctx, x, y, s, closed) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  if (closed) {
    ctx.strokeStyle = '#3a2416';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 8, 48, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(0, 0, 58, 68, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1a120e';
  ctx.beginPath(); ctx.ellipse(6, 6, 34, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(-8, -12, 12, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(16, 16, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function brows(ctx, kind) {
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  const pairs = {
    soft: [[120, 108, 210, 96], [300, 96, 392, 108]],
    angry: [[124, 90, 214, 118], [298, 118, 388, 90]],
    sad: [[118, 118, 214, 92], [298, 92, 394, 118]],
    up: [[120, 78, 214, 68], [298, 68, 392, 78]],
  };
  for (const [x0, y0, x1, y1] of pairs[kind] || pairs.soft) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - 10, x1, y1);
    ctx.stroke();
  }
}

function mouth(ctx, kind) {
  ctx.strokeStyle = '#6a3030';
  ctx.fillStyle = '#c45a5a';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  if (kind === 'surpreso') {
    ctx.beginPath(); ctx.ellipse(256, 400, 22, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.stroke();
    return;
  }
  const smile = kind === 'feliz' || kind === 'piscadinha' || kind === 'blink';
  const frown = kind === 'bravo' || kind === 'triste';
  ctx.beginPath();
  if (smile) ctx.arc(256, 378, 46, 0.25, Math.PI - 0.25);
  else if (frown) ctx.arc(256, 430, 38, Math.PI + 0.4, -0.4);
  else ctx.moveTo(210, 400), ctx.lineTo(302, 400);
  ctx.stroke();
}

function makeTex(skin, kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  drawFace(c.getContext('2d'), skin, kind);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Apaga olhos e sobrancelha pintados no atlas. A boca é um vinco na malha; o decal desenha por cima.
export function coverVinilFace(map, geo) {
  const img = map && map.image;
  const uv = geo && geo.attributes && geo.attributes.uv;
  const pos = geo && geo.attributes && geo.attributes.position;
  const index = geo && geo.index && geo.index.array;
  if (!img || !uv || !pos || !index || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  ctx.fillStyle = 'rgb(216,136,72)';
  const W = c.width, H = c.height;
  for (let t = 0; t < index.length; t += 3) {
    const ids = [index[t], index[t + 1], index[t + 2]];
    let face = 0;
    for (const i of ids) {
      const y = pos.getY(i), z = pos.getZ(i), x = Math.abs(pos.getX(i));
      if (y > 0.22 && y < 0.46 && z > 0.02 && x < 0.24) face++;
    }
    if (face < 2) continue;
    ctx.beginPath();
    ids.forEach((i, k) => {
      const u = uv.getX(i), v = uv.getY(i);
      const px = u * W, py = v * H;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = map.colorSpace || THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = map.wrapS; tex.wrapT = map.wrapT;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function attachVinilFace(headBone, map) {
  const skin = sampleSkin(map);
  const key = skin.map((v) => Math.round(v)).join(',');
  let tex = _faceTex.get(key);
  if (!tex) {
    tex = {};
    for (const name of ['feliz', ...PATCHES]) tex[name] = makeTex(skin, name);
    _faceTex.set(key, tex);
  }
  const mat = new THREE.MeshLambertMaterial({
    map: tex.feliz,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(faceGeo(), mat);
  mesh.name = 'vinil-rosto';
  mesh.position.set(0, 0.11, 0.0);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.renderOrder = 1;
  headBone.add(mesh);
  return { mesh, tex, name: '' };
}

export function applyVinilFace(state, name) {
  if (!state || state.name === name) return;
  const tex = state.tex && state.tex[name];
  if (!tex) return;
  state.name = name;
  // Só troca o map (sempre um CanvasTexture 512² sRGB): o shader é o mesmo, então sem
  // material.needsUpdate, que forçava o three a refazer a chave do programa a cada piscada.
  state.mesh.material.map = tex;
}
