// Mãos de vinil na primeira pessoa do Quartel. Só entra com ?boneco=vinil.
// A pistola NÃO é desenhada aqui: é a Pistolinha Leitão que o jogo já anima
// (main.js + weapon-anims.js). Estas mãos nascem filhas dessa pistola.
import * as THREE from 'three';

// Amostras da textura embutida em assets/docao-mixamo/docao-vinil-anim.glb
// (atlas 1024, pele iluminada e camiseta). O paintFromImage troca pelos
// valores lidos do PNG de verdade assim que o boneco carrega.
const FALLBACK_SKIN = 0xe49852;
const FALLBACK_SLEEVE = 0xc52227;

const GRIP = new THREE.Vector3(0, -0.125, 0.032);
const RIGHT_PALM = new THREE.Vector3(0.02, -0.125, 0.04);
const RIGHT_ELBOW = new THREE.Vector3(0.24, -0.5, 0.38);
const LEFT_PALM = new THREE.Vector3(-0.01, -0.15, -0.02);
const LEFT_ELBOW = new THREE.Vector3(-0.32, -0.48, 0.32);

const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qZ = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _z = new THREE.Vector3(0, 0, 1);
const _mid = new THREE.Vector3();
const _end = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _target = new THREE.Vector3();
const _home = LEFT_PALM.clone();

function ss(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function vinylMat(hex, cloth) {
  const color = new THREE.Color(hex);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: cloth ? 0.78 : 0.46,
    metalness: 0,
    emissive: color.clone().multiplyScalar(cloth ? 0.04 : 0.07),
  });
  mat.userData.vinilBase = hex;
  return mat;
}

function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = false;
  m.frustumCulled = false;
  m.userData.noCamo = true;
  return m;
}

function capsule(a, b, r, mat, parent) {
  const len = Math.max(0.001, a.distanceTo(b));
  const m = mesh(new THREE.CapsuleGeometry(r, len, 5, 10), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  _d.copy(b).sub(a).normalize();
  m.quaternion.setFromUnitVectors(_up, _d);
  parent.add(m);
  return m;
}

function makeLimb(skinMat, sleeveMat, parent) {
  const skin = mesh(new THREE.CylinderGeometry(0.046, 0.052, 1, 16), skinMat);
  const shoulder = mesh(new THREE.SphereGeometry(0.074, 16, 12), sleeveMat);
  const sleeve = mesh(new THREE.CylinderGeometry(0.07, 0.064, 1, 16), sleeveMat);
  const cuff = mesh(new THREE.TorusGeometry(0.066, 0.015, 8, 18), sleeveMat);
  parent.add(skin, shoulder, sleeve, cuff);
  return { skin, shoulder, sleeve, cuff };
}

function poseLimb(limb, a, b) {
  _d.copy(b).sub(a);
  const len = Math.max(0.12, _d.length());
  _d.multiplyScalar(1 / len);
  _q.setFromUnitVectors(_up, _d);
  limb.skin.quaternion.copy(_q);
  limb.skin.position.copy(a).add(b).multiplyScalar(0.5);
  limb.skin.scale.set(1, len, 1);
  limb.shoulder.position.copy(a);
  const sleeveLen = len * 0.48;
  _end.copy(a).addScaledVector(_d, sleeveLen);
  limb.sleeve.quaternion.copy(_q);
  limb.sleeve.position.copy(a).add(_end).multiplyScalar(0.5);
  limb.sleeve.scale.set(1, sleeveLen, 1);
  limb.cuff.quaternion.copy(_qZ.setFromUnitVectors(_z, _d));
  limb.cuff.position.copy(_end);
}

// Palma + dedos no espaço do cabo (a origem do grupo é o meio do cabo).
// Os dedos da direita abraçam a frente e fecham do outro lado. A esquerda
// cobre esses dedos por fora. Tudo se encosta: sem esfera solta.
function curlFingers(hand, mat, side) {
  const wrap = side === 'right';
  for (let i = 0; i < 4; i++) {
    const y = 0.045 - i * 0.032;
    const r = 0.024 - i * 0.001;
    const a = wrap ? new THREE.Vector3(0.045, y, 0.02) : new THREE.Vector3(-0.01, y, -0.015);
    const b = wrap ? new THREE.Vector3(0.012, y - 0.004, -0.048) : new THREE.Vector3(0.028, y - 0.006, 0.01);
    const c = wrap ? new THREE.Vector3(-0.046, y - 0.002, 0.004) : new THREE.Vector3(0.012, y - 0.004, 0.04);
    capsule(a, b, r, mat, hand);
    capsule(b, c, r * 0.92, mat, hand);
  }
}
function makeHand(mat, side, parent) {
  const hand = new THREE.Group();
  hand.name = side === 'right' ? 'vinil-mao-direita' : 'vinil-mao-esquerda';
  hand.userData.noCamo = true;
  const palm = mesh(new THREE.SphereGeometry(side === 'right' ? 0.068 : 0.058, 18, 14), mat);
  palm.scale.set(side === 'right' ? 1.05 : 1.15, 0.9, side === 'right' ? 1.15 : 1.05);
  palm.position.set(side === 'right' ? 0.03 : -0.01, 0, side === 'right' ? 0.028 : -0.01);
  hand.add(palm);
  curlFingers(hand, mat, side);
  if (side === 'right') capsule(new THREE.Vector3(0.02, 0.05, 0.03), new THREE.Vector3(-0.04, 0.1, 0.012), 0.023, mat, hand);
  else capsule(new THREE.Vector3(-0.02, 0.04, 0.01), new THREE.Vector3(0.02, 0.07, 0.03), 0.02, mat, hand);
  parent.add(hand);
  return hand;
}

function elbowFor(home, wrist) {
  _elbow.copy(home);
  const dist = _elbow.distanceTo(wrist);
  const max = 0.5;
  if (dist > max) _elbow.lerp(wrist, 1 - max / dist);
  return _elbow;
}

function leftPalm(k, mag, slide) {
  _target.copy(_home);
  if (!(k >= 0)) return _target;
  const base = mag.position;
  // A palma cobre a base do pente, do lado esquerdo, sem mergulhar pra fora da tela.
  const grab = _mid.set(base.x - 0.02, base.y - 0.05, base.z + 0.01);
  if (!mag.visible) grab.set(-0.02, -0.34, 0.02);
  if (k < 0.72) {
    const reach = ss(0.06, 0.18, k);
    return _target.lerp(grab, k < 0.16 ? reach : 1);
  }
  const slideHand = _end.set(0.0, 0.05, -0.015 + (slide ? slide.position.z : 0));
  if (k < 0.84) return _target.copy(grab).lerp(slideHand, ss(0.72, 0.84, k));
  _target.copy(slideHand);
  if (k > 0.93) _target.lerp(_home, ss(0.93, 1, k));
  return _target;
}

let sampled = false;

export function paintFromImage(hands, image) {
  if (!hands || sampled || !image || !image.width) return false;
  let data = null;
  try {
    const canvas = document.createElement('canvas');
    const w = image.width, h = image.height;
    const scale = Math.max(1, Math.floor(Math.max(w, h) / 256));
    canvas.width = Math.max(1, Math.floor(w / scale));
    canvas.height = Math.max(1, Math.floor(h / scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch (e) { return false; }
  const skins = [];
  const reds = [];
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (r > 170 && g > 90 && g < 200 && b > 40 && b < 160 && r - g < 100 && g - b > 15 && r - b > 50) skins.push([r, g, b]);
    else if (r > 150 && g < 80 && b < 80 && r > g + 70) reds.push([r, g, b]);
  }
  if (skins.length < 40 || reds.length < 40) return false;
  const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  skins.sort((a, b) => luma(a) - luma(b));
  reds.sort((a, b) => luma(a) - luma(b));
  const skin = skins[Math.floor(skins.length * 0.68)];
  const sleeve = reds[Math.floor(reds.length * 0.72)];
  const skinHex = (skin[0] << 16) | (skin[1] << 8) | skin[2];
  const sleeveHex = (sleeve[0] << 16) | (sleeve[1] << 8) | sleeve[2];
  hands.setColors(skinHex, sleeveHex);
  sampled = true;
  return true;
}

export function createVinilFp() {
  const group = new THREE.Group();
  group.name = 'vinil-maos';
  group.userData.noCamo = true;
  const skinMat = vinylMat(FALLBACK_SKIN, false);
  const sleeveMat = vinylMat(FALLBACK_SLEEVE, true);
  const right = makeLimb(skinMat, sleeveMat, group);
  const left = makeLimb(skinMat, sleeveMat, group);
  const rightHand = makeHand(skinMat, 'right', group);
  const leftHand = makeHand(skinMat, 'left', group);
  rightHand.position.copy(GRIP);
  leftHand.position.copy(LEFT_PALM);
  poseLimb(right, RIGHT_ELBOW, RIGHT_PALM);
  poseLimb(left, LEFT_ELBOW, LEFT_PALM);

  let wrist = LEFT_PALM.clone();

  return {
    group,
    setColors(skinHex, sleeveHex) {
      skinMat.color.setHex(skinHex);
      skinMat.emissive.copy(skinMat.color).multiplyScalar(0.07);
      sleeveMat.color.setHex(sleeveHex);
      sleeveMat.emissive.copy(sleeveMat.color).multiplyScalar(0.04);
      handsColors.skin = skinHex;
      handsColors.sleeve = sleeveHex;
    },
    pose(k, mag, slide, dt) {
      const want = leftPalm(k, mag, slide);
      const step = Math.max(0, Math.min(0.05, dt || 0.016));
      const follow = 1 - Math.exp(-16 * step);
      wrist.lerp(want, k >= 0 ? 1 : follow);
      if (k >= 0) wrist.copy(want);
      leftHand.position.copy(wrist);
      poseLimb(right, RIGHT_ELBOW, RIGHT_PALM);
      poseLimb(left, elbowFor(LEFT_ELBOW, wrist), wrist);
      const rack = k >= 0.76 && k < 0.97;
      leftHand.rotation.set(rack ? 0.9 : 0.15, rack ? -0.2 : 0.15, rack ? 0.1 : 0);
    },
  };
}

const handsColors = { skin: FALLBACK_SKIN, sleeve: FALLBACK_SLEEVE };
export function vinilHandColors() { return { ...handsColors }; }
