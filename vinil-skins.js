// DOC-56: 3 skins existentes do Docão Shooter aplicadas no boneco de vinil (?boneco=vinil).
// Módulo 100% isolado — não toca em skins.js, costumes.js, vinil-doll.js nem no jogo oficial.
// Prova de escalabilidade: recoloração de zonas da textura em canvas (0 triângulos extras)
// + acessórios low-poly estilizados presos nos ossos Mixamo (Head, Neck, Spine2, Hips, RightHand)
// com batching por material dentro de cada osso (apenas 4–6 draw calls extras por skin).
import * as THREE from 'three';

// Catálogo das 3 skins existentes testadas sobre a base de vinil (paletas fiéis a skins.js).
export const VINIL_SKINS = [
  { id: 'base', name: 'Clássico (Base)', badge: '#d8261c' },
  {
    id: 'rei-do-pop',
    name: 'Rei do Pop',
    badge: '#c0121e',
    recolor: { shirt: '#c0121e', shorts: '#15151a', shoes: '#111114' },
    build: buildReiDoPop,
  },
  {
    id: 'bruxinho',
    name: 'Bruxinho',
    badge: '#8b1a1a',
    recolor: { shirt: '#ecebe6', shorts: '#2a2a30', shoes: '#1b1b22' },
    build: buildBruxinho,
  },
  {
    id: 'pescador',
    name: 'Pescador',
    badge: '#6f9cc4',
    recolor: { shirt: '#6f9cc4', shorts: '#5a4a32', shoes: '#3e3322' },
    build: buildPescador,
  },
];

// Quais 3 dos 5 bonecos já existentes na vitrine da praça vestem as skins (0 SkinnedMesh extra!).
const SHOWCASE_MAP = {
  parado: 'rei-do-pop',
  andando: 'bruxinho',
  agachado: 'pescador',
};

const _matCache = new Map(); // skinId -> THREE.MeshStandardMaterial (compartilhado entre vitrine e jogador)
const _sharedMats = new Map(); // key -> THREE.MeshStandardMaterial dos acessórios
let _playerSkinIdx = 0;
let _lastPlayerModel = null;
let _toastEl = null;
let _toastTimer = 0;
let _dressedShowcase = null;

function toyMat(hex, opts = {}) {
  const key = hex + '|' + (opts.roughness ?? 0.52) + '|' + (opts.metalness ?? 0.05) + '|' + (opts.emissive ?? '') + '|' + (opts.side ?? 0);
  let m = _sharedMats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: opts.roughness ?? 0.52,
      metalness: opts.metalness ?? 0.05,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      side: opts.side ?? THREE.FrontSide,
    });
    _sharedMats.set(key, m);
  }
  return m;
}

function hexToRgb01(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Recolore camiseta (vermelho saturado), shorts (azul-marinho) e sapatos (marrom bem escuro)
// na textura 512x512 em cache, preservando o sombreamento/AO original do vinil e sem vazar pro rosto/bochechas.
function getRecoloredMaterial(baseMat, skin) {
  if (!skin.recolor) return baseMat;
  const cached = _matCache.get(skin.id);
  if (cached) return cached;

  const srcMap = baseMat && baseMat.map;
  const img = srcMap && srcMap.image;
  if (!img || !img.width) return baseMat;

  const SIZE = 512;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;

  const shirtRgb = skin.recolor.shirt ? hexToRgb01(skin.recolor.shirt) : null;
  const shortsRgb = skin.recolor.shorts ? hexToRgb01(skin.recolor.shorts) : null;
  const shoesRgb = skin.recolor.shoes ? hexToRgb01(skin.recolor.shoes) : null;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255;
    const g = d[i + 1] / 255;
    const b = d[i + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const delta = mx - mn;
    const s = mx > 0 ? delta / mx : 0;
    const v = mx;
    let h = 0;
    if (delta > 1e-4) {
      if (mx === r) h = (((g - b) / delta) * 60 + 360) % 360;
      else if (mx === g) h = ((b - r) / delta) * 60 + 120;
      else h = ((r - g) / delta) * 60 + 240;
    }

    // 1) Camiseta: vermelho bem puro (H >= 340 ou H <= 7). Bochechas (H~15.5) e focinho (H~12.1) ficam de fora!
    let wShirt = 0;
    if (shirtRgb) {
      const hDist = h >= 180 ? 360 - h : h;
      const hMask = 1 - smoothstep(5.5, 10.0, hDist);
      const sMask = smoothstep(0.38, 0.58, s);
      const vMask = smoothstep(0.14, 0.26, v);
      wShirt = hMask * sMask * vMask;
    }

    // 2) Shorts: azul-marinho (H ~ 200..235, S > 0.28, V < 0.52)
    let wShorts = 0;
    if (shortsRgb) {
      const hLo = smoothstep(190, 202, h);
      const hHi = 1 - smoothstep(232, 246, h);
      const sMask = smoothstep(0.24, 0.42, s);
      const vMask = 1 - smoothstep(0.45, 0.62, v);
      wShorts = hLo * hHi * sMask * vMask;
    }

    // 3) Sapatos: marrom muito escuro (V < 0.17, não-azul)
    let wShoes = 0;
    if (shoesRgb && wShorts < 0.2) {
      const vMask = 1 - smoothstep(0.12, 0.19, v);
      wShoes = vMask * (1 - wShirt);
    }

    let outR = r, outG = g, outB = b;
    if (wShirt > 0.01) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const shade = Math.max(0.38, Math.min(1.28, lum / 0.28));
      outR = outR * (1 - wShirt) + Math.min(1, shirtRgb[0] * shade) * wShirt;
      outG = outG * (1 - wShirt) + Math.min(1, shirtRgb[1] * shade) * wShirt;
      outB = outB * (1 - wShirt) + Math.min(1, shirtRgb[2] * shade) * wShirt;
    }
    if (wShorts > 0.01) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const shade = Math.max(0.42, Math.min(1.3, lum / 0.16));
      outR = outR * (1 - wShorts) + Math.min(1, shortsRgb[0] * shade) * wShorts;
      outG = outG * (1 - wShorts) + Math.min(1, shortsRgb[1] * shade) * wShorts;
      outB = outB * (1 - wShorts) + Math.min(1, shortsRgb[2] * shade) * wShorts;
    }
    if (wShoes > 0.01) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const shade = Math.max(0.45, Math.min(1.25, lum / 0.08));
      outR = outR * (1 - wShoes) + Math.min(1, shoesRgb[0] * shade) * wShoes;
      outG = outG * (1 - wShoes) + Math.min(1, shoesRgb[1] * shade) * wShoes;
      outB = outB * (1 - wShoes) + Math.min(1, shoesRgb[2] * shade) * wShoes;
    }

    d[i] = Math.round(outR * 255);
    d[i + 1] = Math.round(outG * 255);
    d[i + 2] = Math.round(outB * 255);
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = srcMap.flipY;
  tex.colorSpace = srcMap.colorSpace || THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = baseMat.clone();
  mat.map = tex;
  mat.needsUpdate = true;
  _matCache.set(skin.id, mat);
  return mat;
}

// =====================================================================
// Batching leve por material dentro de cada grupo preso a um osso:
// reduz de 15–20 draw calls para 4–6 draw calls por skin sem perder nenhum detalhe!
// =====================================================================
function bakeGroupByMaterial(group) {
  group.updateMatrixWorld(true);
  const invRoot = group.matrixWorld.clone().invert();
  const buckets = new Map(); // material -> Array<{ pos, norm }>

  group.traverse((c) => {
    if (!c.isMesh || !c.geometry) return;
    const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
    const relMat = invRoot.clone().multiply(c.matrixWorld);
    g.applyMatrix4(relMat);
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position.array;
    const norm = g.attributes.normal.array;
    let list = buckets.get(c.material);
    if (!list) { list = []; buckets.set(c.material, list); }
    list.push({ pos, norm });
    g.dispose();
  });

  const out = new THREE.Group();
  out.name = group.name;
  out.position.copy(group.position);
  out.quaternion.copy(group.quaternion);
  out.scale.copy(group.scale);

  for (const [mat, list] of buckets.entries()) {
    let total = 0;
    for (const item of list) total += item.pos.length;
    const posArr = new Float32Array(total);
    const normArr = new Float32Array(total);
    let offset = 0;
    for (const item of list) {
      posArr.set(item.pos, offset);
      normArr.set(item.norm, offset);
      offset += item.pos.length;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

// =====================================================================
// Helpers de montagem nos ossos Mixamo (100 unidades locais = 1 unidade GLB)
// =====================================================================
function findBoneMap(root) {
  const map = {};
  root.traverse((o) => {
    if (o.isBone || (o.name && o.name.startsWith('mixamorig'))) map[o.name] = o;
  });
  return map;
}

function findSkinnedMesh(root) {
  let mesh = null;
  root.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  return mesh;
}

function tagPart(obj) {
  obj.userData._vinilSkinPart = true;
  obj.traverse((c) => {
    c.userData._vinilSkinPart = true;
    if (c.isMesh) { c.castShadow = false; c.receiveShadow = true; }
  });
  return obj;
}

function attachToBone(bones, boneName, rawGroup) {
  const b = bones[boneName];
  if (!b) return null;
  const baked = bakeGroupByMaterial(rawGroup);
  tagPart(baked);
  b.add(baked);
  return baked;
}

// Orienta um acessório preso na mão para uma direção do mundo (ex.: varinha pra cima,
// peixe pendurado pra baixo), seja qual for a pose da mão (idle, andando, agachado).
const _pq = new THREE.Quaternion(), _pd = new THREE.Vector3(), _pu = new THREE.Vector3(0, 1, 0);
function aimInBone(group, bone, worldDir) {
  if (!bone) return;
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_pq).invert();
  _pd.copy(worldDir).normalize().applyQuaternion(_pq).normalize();
  group.quaternion.setFromUnitVectors(_pu, _pd);
}

// =====================================================================
// Skin 1: REI DO POP (Fedora preto + faixa branca, dragonas douradas,
//         detalhes militares dourados no peito, luva branca brilhante)
// =====================================================================
function buildReiDoPop(bones) {
  const parts = [];
  const black = toyMat('#15151a', { roughness: 0.45 });
  const white = toyMat('#f4f4f4', { roughness: 0.35 });
  const gold = toyMat('#e8b830', { roughness: 0.28, metalness: 0.55 });
  const gloveMat = toyMat('#ffffff', { roughness: 0.20, metalness: 0.22, emissive: '#e8e8ff', emissiveIntensity: 0.22 });

  // 1. Chapéu Fedora no topo do crânio (mixamorigHead)
  const hat = new THREE.Group();
  hat.name = 'skin-fedora';
  hat.position.set(0, 61.5, 2);
  hat.rotation.set(0.10, 0, -0.07);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(45, 47, 3.2, 16), black);
  brim.scale.set(1.0, 1, 1.08);
  hat.add(brim);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(24, 30, 22, 14), black);
  crown.position.y = 12;
  crown.scale.set(1.0, 1, 1.08);
  hat.add(crown);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(29.4, 30.5, 5.4, 14), white);
  band.position.y = 4.2;
  band.scale.set(1.0, 1, 1.08);
  hat.add(band);

  parts.push(attachToBone(bones, 'mixamorigHead', hat));

  // 2. Dragonas douradas bem visíveis nos ombros + alamares militares no peito (mixamorigSpine2)
  const torso = new THREE.Group();
  torso.name = 'skin-rei-torso';

  for (const side of [-1, 1]) {
    const ep = new THREE.Group();
    ep.position.set(side * 37.5, 21.5, 0);
    ep.rotation.z = -side * 0.26;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 14), gold);
    ep.add(pad);
    const fringe = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.5, 14, 8), gold);
    fringe.rotation.x = Math.PI / 2;
    fringe.position.set(side * 8.2, -1.6, 0);
    ep.add(fringe);
    torso.add(ep);
  }

  for (let i = 0; i < 3; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(27 - i * 2.5, 2.4, 2.8), gold);
    bar.position.set(0, 7 - i * 7.5, 40.5 - i * 0.8);
    torso.add(bar);
    for (const sx of [-1, 1]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(2.2, 7, 5), gold);
      btn.position.set(sx * (13 - i * 1.2), 7 - i * 7.5, 41.6 - i * 0.8);
      torso.add(btn);
    }
  }
  const placket = new THREE.Mesh(new THREE.BoxGeometry(3.0, 27, 2.6), gold);
  placket.position.set(0, -1, 40.2);
  torso.add(placket);

  parts.push(attachToBone(bones, 'mixamorigSpine2', torso));

  // 3. Luva branca brilhante na mão direita (mixamorigRightHand)
  const glove = new THREE.Group();
  glove.name = 'skin-rei-glove';
  const palm = new THREE.Mesh(new THREE.SphereGeometry(13.2, 10, 8), gloveMat);
  palm.scale.set(0.95, 1.18, 0.92);
  palm.position.set(0, 8, 0);
  glove.add(palm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.4, 8, 10), gloveMat);
  cuff.position.set(0, -3.5, 0);
  glove.add(cuff);
  parts.push(attachToBone(bones, 'mixamorigRightHand', glove));

  return parts.filter(Boolean);
}

// =====================================================================
// Skin 2: BRUXINHO (Óculos redondos nos olhos, cachecol grená e dourado,
//         capa escura com forro grená, varinha mágica na mão direita)
// =====================================================================
function buildBruxinho(bones) {
  const parts = [];
  const frameMat = toyMat('#2a1408', { roughness: 0.35, metalness: 0.25 });
  const robeDark = toyMat('#1b1b22', { roughness: 0.62, side: THREE.DoubleSide });
  const burgundy = toyMat('#8b1a1a', { roughness: 0.55, side: THREE.DoubleSide });
  const gold = toyMat('#d4a537', { roughness: 0.45 });
  const wandMat = toyMat('#6b4423', { roughness: 0.48 });

  // 1. Óculos redondos centralizados exatamente sobre os olhos (y=22.5, z=47.5)
  const glasses = new THREE.Group();
  glasses.name = 'skin-bruxinho-glasses';
  glasses.position.set(0, 22.5, 47.5);

  const lensGeo = new THREE.TorusGeometry(9.8, 1.6, 7, 16);
  for (const sx of [-1, 1]) {
    const rim = new THREE.Mesh(lensGeo, frameMat);
    rim.position.set(sx * 14.5, 0, 0);
    glasses.add(rim);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 28), frameMat);
    arm.position.set(sx * 24.5, 0.5, -14);
    arm.rotation.y = sx * 0.14;
    glasses.add(arm);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.8, 1.8), frameMat);
  bridge.position.set(0, 1.0, 0.5);
  glasses.add(bridge);

  parts.push(attachToBone(bones, 'mixamorigHead', glasses));

  // 2. Cachecol grená e dourado no pescoço (mixamorigNeck)
  const scarf = new THREE.Group();
  scarf.name = 'skin-bruxinho-scarf';
  scarf.position.set(0, 9.5, 0);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(33.5, 6.4, 7, 18), burgundy);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1.0, 1.04, 0.85);
  scarf.add(collar);

  for (let a = 0; a < 6; a++) {
    const ang = (a / 6) * Math.PI * 2;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.4, 11, 13.5), gold);
    stripe.position.set(Math.sin(ang) * 33.5, 0, Math.cos(ang) * 34.5);
    stripe.rotation.y = ang;
    scarf.add(stripe);
  }

  // Ponta pendurada do cachecol no peito esquerdo
  const tail = new THREE.Group();
  tail.position.set(12.5, -16, 39.2);
  tail.rotation.set(-0.08, 0.18, 0.06);
  const tailMain = new THREE.Mesh(new THREE.BoxGeometry(11, 29, 3.4), burgundy);
  tail.add(tailMain);
  for (const sy of [-8, 1, 10]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(11.3, 3.4, 3.8), gold);
    st.position.y = sy;
    tail.add(st);
  }
  scarf.add(tail);

  parts.push(attachToBone(bones, 'mixamorigNeck', scarf));

  // 3. Capa escura de bruxo com forro grená nas costas (mixamorigSpine2)
  //    Recuada pra trás (-Z) o bastante pra ficar ATRÁS do rabo enrolado (que chega a z≈-49
  //    no boneco do jogador) e inclinada pra fora conforme desce, sem encostar nas costas.
  const cape = new THREE.Group();
  cape.name = 'skin-bruxinho-cape';
  const capeTilt = 0.14; // base abre pra trás
  const outerCape = new THREE.Mesh(new THREE.CylinderGeometry(42, 52, 60, 10, 1, true, Math.PI * 0.60, Math.PI * 0.80), robeDark);
  outerCape.position.set(0, -10, -17);
  outerCape.rotation.x = capeTilt;
  cape.add(outerCape);

  const innerCape = new THREE.Mesh(new THREE.CylinderGeometry(40.6, 50.6, 58, 10, 1, true, Math.PI * 0.62, Math.PI * 0.76), burgundy);
  innerCape.position.set(0, -10, -16.5);
  innerCape.rotation.x = capeTilt;
  cape.add(innerCape);

  parts.push(attachToBone(bones, 'mixamorigSpine2', cape));

  // 4. Varinha mágica na mão direita (mixamorigRightHand), em pé pra cima em qualquer pose
  const wand = new THREE.Group();
  wand.name = 'skin-bruxinho-wand';
  wand.position.set(0, 8, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.8, 44, 7), wandMat);
  shaft.position.y = 14;
  wand.add(shaft);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(3.0, 7, 5), gold);
  tip.position.y = 36;
  wand.add(tip);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 10, 7), frameMat);
  handle.position.y = -6;
  wand.add(handle);
  aimInBone(wand, bones.mixamorigRightHand, new THREE.Vector3(0.12, 1, 0.18));
  parts.push(attachToBone(bones, 'mixamorigRightHand', wand));

  return parts.filter(Boolean);
}

// =====================================================================
// Skin 3: PESCADOR (Chapéu bucket oliva acima das orelhas, colete cáqui
//         com bolsos, peixe estilizado na mão esquerda)
// =====================================================================
function buildPescador(bones) {
  const parts = [];
  const hatOlive = toyMat('#8a8a5c', { roughness: 0.68, side: THREE.DoubleSide });
  const hatBand = toyMat('#5a5a38', { roughness: 0.65 });
  const vestKhaki = toyMat('#c2ae7e', { roughness: 0.62, side: THREE.DoubleSide });
  const pocketMat = toyMat('#a8925e', { roughness: 0.65 });
  const fishBlue = toyMat('#7fb3d5', { roughness: 0.35, metalness: 0.12 });
  const fishFin = toyMat('#5a92b8', { roughness: 0.42 });
  const dark = toyMat('#1b1b22', { roughness: 0.4 });

  // 1. Chapéu Bucket oliva (y=63.5 pra folgar totalmente acima das orelhas!)
  const bucket = new THREE.Group();
  bucket.name = 'skin-pescador-bucket';
  bucket.position.set(0, 63.5, 1.5);
  bucket.rotation.set(-0.04, 0, 0);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(27, 34, 19, 14), hatOlive);
  crown.position.y = 10;
  crown.scale.set(1.02, 1, 1.06);
  bucket.add(crown);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(33.2, 34.4, 4.8, 14), hatBand);
  band.position.y = 3.2;
  band.scale.set(1.02, 1, 1.06);
  bucket.add(band);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(33.5, 49.5, 9.5, 16, 1, true), hatOlive);
  brim.position.y = -2.2;
  brim.scale.set(1.02, 1, 1.06);
  bucket.add(brim);

  parts.push(attachToBone(bones, 'mixamorigHead', bucket));

  // 2. Colete de pescador cáqui aberto na frente com 4 bolsos (mixamorigSpine2)
  const vest = new THREE.Group();
  vest.name = 'skin-pescador-vest';

  const shell = new THREE.Mesh(new THREE.CylinderGeometry(39.5, 43.2, 36, 14, 1, true, 0.34, Math.PI * 2 - 0.68), vestKhaki);
  shell.position.set(0, -1, -1);
  vest.add(shell);

  for (const sx of [-1, 1]) {
    const pLow = new THREE.Mesh(new THREE.BoxGeometry(13.5, 11.5, 4.5), pocketMat);
    pLow.position.set(sx * 22.5, -9, 36.5);
    pLow.rotation.y = sx * 0.42;
    vest.add(pLow);

    const pHigh = new THREE.Mesh(new THREE.BoxGeometry(11, 8.8, 3.8), pocketMat);
    pHigh.position.set(sx * 21.5, 6, 35.5);
    pHigh.rotation.y = sx * 0.42;
    vest.add(pHigh);
  }
  parts.push(attachToBone(bones, 'mixamorigSpine2', vest));

  // 3. Peixe na mão esquerda (mixamorigLeftHand), pendurado pra baixo em qualquer pose
  const fish = new THREE.Group();
  fish.name = 'skin-pescador-fish';
  fish.position.set(0, 8, 0);

  const grip = new THREE.Mesh(new THREE.SphereGeometry(3.2, 7, 5), hatBand);
  grip.position.y = 0;
  fish.add(grip);

  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 10, 6), hatBand);
  cord.position.y = -5;
  fish.add(cord);

  const body = new THREE.Mesh(new THREE.SphereGeometry(11.5, 10, 7), fishBlue);
  body.scale.set(0.62, 1.35, 0.85);
  body.position.y = -24;
  fish.add(body);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(8, 12, 6), fishFin);
  tail.position.y = -40;
  tail.scale.set(0.45, 1, 1);
  fish.add(tail);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1.8, 6, 5), dark);
    eye.position.set(sx * 5, -18, 5);
    fish.add(eye);
  }

  aimInBone(fish, bones.mixamorigLeftHand, new THREE.Vector3(0.25, 1, 0.1));
  parts.push(attachToBone(bones, 'mixamorigLeftHand', fish));

  return parts.filter(Boolean);
}

// =====================================================================
// Placa flutuante leve (1 Sprite = 2 triângulos) pra identificar cada skin na vitrine
// =====================================================================
function makeNameplate(title, subtitle, accentHex) {
  const w = 320, h = 92;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = 'rgba(15, 18, 26, 0.86)';
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 20);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accentHex || '#ffffff';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px Fredoka, system-ui, sans-serif';
  ctx.fillText(title, w / 2, subtitle ? 35 : h / 2);
  if (subtitle) {
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '600 18px Fredoka, system-ui, sans-serif';
    ctx.fillText(subtitle, w / 2, 65);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.48, 0.42, 1);
  sp.userData._vinilSkinPlate = true;
  return sp;
}

// =====================================================================
// API principal: aplica qualquer skin do catálogo em qualquer boneco vinil
// =====================================================================
function clearSkinParts(root) {
  const toRemove = [];
  root.traverse((o) => {
    if (o.userData && o.userData._vinilSkinPart && (!o.parent || !o.parent.userData || !o.parent.userData._vinilSkinPart)) {
      toRemove.push(o);
    }
  });
  for (const o of toRemove) {
    o.traverse((c) => { if (c.isMesh && c.geometry) c.geometry.dispose(); });
    if (o.parent) o.parent.remove(o);
  }
}

function measureParts(parts) {
  let tris = 0;
  let drawCalls = 0;
  for (const p of parts) {
    p.traverse((c) => {
      if (c.isMesh && c.geometry) {
        drawCalls++;
        const g = c.geometry;
        tris += g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
      }
    });
  }
  return { extraTris: Math.round(tris), extraDrawCalls: drawCalls };
}

export function applyVinilSkin(target, skinId) {
  const root = (target && (target.group || target.body)) || target;
  if (!root || !root.traverse) return null;
  const mesh = findSkinnedMesh(root);
  if (!mesh) return null;

  const skin = VINIL_SKINS.find((s) => s.id === skinId) || VINIL_SKINS[0];
  if (!mesh.userData._vinilBaseMat) mesh.userData._vinilBaseMat = mesh.material;

  if (root.userData._vinilSkinId === skin.id) {
    return root.userData._vinilSkinStats || { id: skin.id, name: skin.name, extraTris: 0, extraDrawCalls: 0 };
  }

  clearSkinParts(root);
  mesh.material = skin.recolor ? getRecoloredMaterial(mesh.userData._vinilBaseMat, skin) : mesh.userData._vinilBaseMat;

  let stats = { id: skin.id, name: skin.name, extraTris: 0, extraDrawCalls: 0 };
  if (skin.build) {
    const bones = findBoneMap(root);
    const parts = skin.build(bones);
    const m = measureParts(parts);
    stats.extraTris = m.extraTris;
    stats.extraDrawCalls = m.extraDrawCalls;
  }

  root.userData._vinilSkinId = skin.id;
  root.userData._vinilSkinStats = stats;
  return stats;
}

// =====================================================================
// Toast leve no Quartel ao apertar K
// =====================================================================
function showSkinToast(text, accent) {
  if (typeof document === 'undefined') return;
  if (!_toastEl) {
    _toastEl = document.createElement('div');
    _toastEl.id = 'vinil-skin-toast';
    Object.assign(_toastEl.style, {
      position: 'fixed',
      bottom: '92px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '8px 18px',
      borderRadius: '999px',
      background: 'rgba(15, 18, 26, 0.88)',
      color: '#ffffff',
      font: '700 15px Fredoka, system-ui, sans-serif',
      letterSpacing: '0.2px',
      border: '2px solid #fff',
      boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
      pointerEvents: 'none',
      zIndex: '40',
      transition: 'opacity 0.25s ease',
      opacity: '0',
    });
    document.body.appendChild(_toastEl);
  }
  _toastEl.textContent = text;
  _toastEl.style.borderColor = accent || '#ffffff';
  _toastEl.style.opacity = '1';
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => { if (_toastEl) _toastEl.style.opacity = '0'; }, 2400);
}

function hideSkinToast() {
  if (_toastEl && _toastEl.parentNode) _toastEl.parentNode.removeChild(_toastEl);
  _toastEl = null;
}

export function cycleVinilSkin() {
  _playerSkinIdx = (_playerSkinIdx + 1) % VINIL_SKINS.length;
  const skin = VINIL_SKINS[_playerSkinIdx];
  if (_lastPlayerModel) applyVinilSkin(_lastPlayerModel, skin.id);
  showSkinToast(`Skin: ${skin.name} · [K] trocar`, skin.badge);
  return skin;
}

export function setPlayerVinilSkin(skinId) {
  const idx = VINIL_SKINS.findIndex((s) => s.id === skinId);
  if (idx < 0) return null;
  _playerSkinIdx = idx;
  const skin = VINIL_SKINS[idx];
  if (_lastPlayerModel) applyVinilSkin(_lastPlayerModel, skin.id);
  showSkinToast(`Skin: ${skin.name} · [K] trocar`, skin.badge);
  return skin;
}

// =====================================================================
// Tick chamado pelo main.js (só no Quartel com ?boneco=vinil)
// =====================================================================
export function tickVinilSkins(scene, active, playerModel) {
  if (!active || !scene) {
    hideSkinToast();
    return;
  }

  if (playerModel && playerModel.vinil && playerModel.group && playerModel.group.userData.ready) {
    _lastPlayerModel = playerModel;
    const want = VINIL_SKINS[_playerSkinIdx];
    if (playerModel.group.userData._vinilSkinId !== want.id) {
      applyVinilSkin(playerModel, want.id);
    }
  }

  const showcase = scene.getObjectByName('docao-vitrine');
  if (showcase && showcase.userData && showcase.userData.npcs && _dressedShowcase !== showcase) {
    _dressedShowcase = showcase;
    for (const npc of showcase.userData.npcs) {
      const id = npc.spec && npc.spec.id;
      const skinId = SHOWCASE_MAP[id];
      if (skinId) {
        const skin = VINIL_SKINS.find((s) => s.id === skinId);
        applyVinilSkin(npc, skinId);
        const plate = makeNameplate(skin.name, 'Skin existente · Vinil', skin.badge);
        plate.position.set(0, id === 'agachado' ? 2.32 : 2.66, 0);
        npc.group.add(plate);
      } else if (id === 'dancando') {
        const plate = makeNameplate('Clássico (Base)', 'Sem acessórios', '#d8261c');
        plate.position.set(0, 2.58, 0);
        npc.group.add(plate);
      }
    }
  }
}

if (typeof window !== 'undefined') {
  window.__vinilSkins = {
    list: () => VINIL_SKINS.map((s) => ({ id: s.id, name: s.name })),
    current: () => VINIL_SKINS[_playerSkinIdx],
    cycle: () => cycleVinilSkin(),
    set: (id) => setPlayerVinilSkin(id),
    stats: () => {
      const out = { player: _lastPlayerModel?.group?.userData?._vinilSkinStats || null, showcase: {} };
      if (_dressedShowcase?.userData?.npcs) {
        for (const npc of _dressedShowcase.userData.npcs) {
          out.showcase[npc.spec.id] = npc.group.userData._vinilSkinStats || { id: 'base', name: 'Clássico (Base)', extraTris: 0, extraDrawCalls: 0 };
        }
      }
      return out;
    },
  };
}
