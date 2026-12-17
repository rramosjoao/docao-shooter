// Mãos esculpidas do vinil na primeira pessoa do Quartel. Só entra com ?boneco=vinil.
// As armas são as do jogo (Pistolinha, Fuzil Pururuca, Sniper Torresmo e faca), sem mexer em nada delas.
// O GLB (opção A: 4 dedos + polegar, 2 falanges) nasce no espaço local do grupo da Pistolinha,
// já na pegada dela. Nas outras armas o grupo entra no grupo da arma em (0,0,0) e cada mão vai
// até a pegada daquela arma com IK de dois ossos (Arm/Forearm), o punho na orientação certa
// e os dedos dobrados no eixo X local (+X fecha, Z abre pro lado).
//
// Animações FPS multi-estágio (DOC-57): alinhamento reto sem inclinação em repouso/ADS,
// curvas com contraste de ritmo (antecipação → ataque rápido → micro-overshoot → assentamento),
// recargas legíveis em quadro e IK calculado sempre DEPOIS da pose final do fp.root.
import * as THREE from 'three';
import { vinilDollOn } from './vinil-doll.js';

const GLB_URL = new URL('./assets/docao-mixamo/maos-vinil-fp.glb', import.meta.url).href;
const BONE_RE = /^(Root|Arm[LR]|Forearm[LR]|Hand[LR]|(Thumb|Index|Middle|Ring|Pinky)[12][LR])$/;
const DIGITS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

const _e = new THREE.Euler(0, 0, 0, 'XYZ');
const _eq = new THREE.Quaternion();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4();
const _s1 = new THREE.Vector3();

let loading = null;
let gltfCache = null;

// ---------- Curvas de animação FPS (sem alocações por quadro) ----------
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;

function ss(a, b, x) {
  const t = clamp((x - a) / (b - a || 1), 0, 1);
  return t * t * (3 - 2 * t);
}
function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}
function easeInCubic(t) {
  const u = clamp(t, 0, 1);
  return u * u * u;
}
function easeOutExpo(t) {
  const u = clamp(t, 0, 1);
  return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
}
function easeInOutQuint(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 16 * u * u * u * u * u : 1 - Math.pow(-2 * u + 2, 5) / 2;
}
function easeOutBack(t, s = 1.45) {
  const u = clamp(t, 0, 1) - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}
// Impulso assimétrico: sobe rápido de a→peak e assenta suave de peak→b (encaixe de pente, ferrolho, alavanca)
function bump(x, a, peak, b) {
  if (x <= a || x >= b) return 0;
  if (x < peak) return easeOutCubic((x - a) / (peak - a || 1e-4));
  const u = (x - peak) / (b - peak || 1e-4);
  return Math.pow(1 - u, 2.2);
}
// Coice amortecido: tranco seco + retorno com leve micro-overshoot elástico
function springKick(kick, age, freq = 20, damp = 10) {
  if (!(kick > 1e-4)) return 0;
  const a = Math.max(0, age || 0);
  const env = Math.exp(-damp * a);
  const osc = Math.cos(freq * a);
  return kick * (0.72 + 0.28 * env * osc);
}

function brighten(mat) {
  if (!mat || !mat.color) return;
  if (mat.emissive) mat.emissive.copy(mat.color).multiplyScalar(mat.name === 'vinil_manga' ? 0.08 : 0.12);
  if ('roughness' in mat) mat.roughness = Math.min(mat.roughness == null ? 0.5 : mat.roughness, mat.name === 'vinil_manga' ? 0.62 : 0.5);
  mat.toneMapped = true;
}

export function preloadVinilFp() {
  if (gltfCache) return Promise.resolve(gltfCache);
  if (loading) return loading;
  loading = import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => new Promise((resolve, reject) => {
    new GLTFLoader().load(GLB_URL, resolve, undefined, reject);
  })).then((gltf) => {
    gltfCache = gltf;
    return gltf;
  }).catch((err) => {
    loading = null;
    console.warn('Mãos de vinil: falha ao carregar o GLB', err);
    throw err;
  });
  return loading;
}

function remember(scene) {
  const bones = {};
  const rest = {};
  scene.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false;
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.noCamo = true;
      const mats = [].concat(o.material || []);
      for (const m of mats) brighten(m);
    }
    if (!o.name || !BONE_RE.test(o.name)) return;
    bones[o.name] = o;
    rest[o.name] = { p: o.position.clone(), q: o.quaternion.clone() };
  });
  return { bones, rest };
}

function setBone(pack, name, dx, dy, dz, rx, ry, rz) {
  const b = pack.bones[name];
  const r = pack.rest[name];
  if (!b || !r) return;
  b.position.set(r.p.x + (dx || 0), r.p.y + (dy || 0), r.p.z + (dz || 0));
  if (rx || ry || rz) {
    _e.set(rx || 0, ry || 0, rz || 0);
    _eq.setFromEuler(_e);
    b.quaternion.copy(r.q).multiply(_eq);
  } else b.quaternion.copy(r.q);
}

function restAll(pack) {
  for (const name of Object.keys(pack.rest)) {
    const b = pack.bones[name], r = pack.rest[name];
    b.position.copy(r.p); b.quaternion.copy(r.q);
  }
}

// Dedos: [falange 1, falange 2, abertura lateral] em radianos, somados à pose de descanso.
function curlHand(pack, side, f) {
  if (!f) return;
  for (const d of DIGITS) {
    const c = f[d];
    if (!c) continue;
    setBone(pack, d + '1' + side, 0, 0, 0, c[0] || 0, 0, c[2] || 0);
    setBone(pack, d + '2' + side, 0, 0, 0, c[1] || 0, 0, 0);
  }
}
function mixFingers(a, b, t) {
  if (!a) return b; if (!b || t <= 0) return a; if (t >= 1) return b;
  const o = {};
  for (const d of DIGITS) {
    const x = a[d] || [0, 0, 0], y = b[d] || [0, 0, 0];
    o[d] = [lerp(x[0] || 0, y[0] || 0, t), lerp(x[1] || 0, y[1] || 0, t), lerp(x[2] || 0, y[2] || 0, t)];
  }
  return o;
}

// Quadro de uma pegada: centro, eixo do cabo (pra cima, rumo ao ferrolho/lâmina) e frente (onde os dedos fecham).
function gripMatrix(out, c, up, front) {
  const y = _v1.copy(up).normalize();
  const z = _v2.copy(front).addScaledVector(y, -front.dot(y)).normalize().negate();
  const x = _v3.crossVectors(y, z).normalize();
  out.makeBasis(x, y, z);
  out.setPosition(c);
  return out;
}
const PISTOL_GRIP = { c: new THREE.Vector3(0, -0.12, 0.03), up: new THREE.Vector3(0, Math.cos(0.22), Math.sin(0.22)), front: new THREE.Vector3(0, Math.sin(0.22), -Math.cos(0.22)) };
const _pistolGripInv = gripMatrix(new THREE.Matrix4(), PISTOL_GRIP.c, PISTOL_GRIP.up, PISTOL_GRIP.front).invert();
function gripOf(rx, c) {
  return { c, up: new THREE.Vector3(0, Math.cos(rx), Math.sin(rx)), front: new THREE.Vector3(0, Math.sin(rx), -Math.cos(rx)) };
}

// Alinhamento base de cada arma no espaço da câmera (fp.root):
// Canos nivelados (rz = 0), leve compensação de perspectiva em ry para não parecer apontando torto pra esquerda,
// e distância/altura balanceadas entre hip-fire e ADS.
export const VINIL_FP_FRAME = {
  pistol: {
    hip: { x: 0.155, y: -0.175, z: -0.56, rx: 0.0, ry: -0.035, rz: 0.0 },
    ads: { x: 0.0,   y: -0.135, z: -0.47, rx: 0.0, ry: 0.0,    rz: 0.0 },
    breath: { x: 0.0028, y: 0.0032, rx: 0.004, rz: 0.002 },
    recoil: { z: 0.24, y: 0.014, rx: 0.95, rz: 0.0, freq: 24, damp: 11 },
  },
  rifle: {
    hip: { x: 0.155, y: -0.185, z: -0.60, rx: 0.0, ry: -0.06, rz: 0.0 },
    ads: { x: 0.0,   y: -0.145, z: -0.48, rx: 0.0, ry: 0.0,   rz: 0.0 },
    breath: { x: 0.0025, y: 0.003, rx: 0.0035, rz: 0.0018 },
    recoil: { z: 0.28, y: 0.008, rx: 0.58, rz: 0.03, freq: 26, damp: 12 },
  },
  sniper: {
    hip: { x: 0.165, y: -0.19, z: -0.60, rx: 0.0, ry: -0.06, rz: 0.0 },
    ads: { x: 0.0,   y: -0.14, z: -0.48, rx: 0.0, ry: 0.0,   rz: 0.0 },
    breath: { x: 0.0022, y: 0.0028, rx: 0.003, rz: 0.0015 },
    recoil: { z: 0.36, y: 0.018, rx: 0.85, rz: 0.0, freq: 16, damp: 8.5 },
  },
  knife: {
    hip: { x: 0.2,   y: -0.2,   z: -0.62, rx: 0.0, ry: 0.0, rz: 0.0 },
    ads: { x: 0.2,   y: -0.2,   z: -0.62, rx: 0.0, ry: 0.0, rz: 0.0 },
    breath: { x: 0.0035, y: 0.0045, rx: 0.006, rz: 0.004 },
  },
};

// Poses das mãos por arma (espaço local do grupo da arma).
export const VINIL_FP_POSES = {
  pistol: {
    optL: { st: 0.32, fore: [0.35, 0.72, -0.58] },
    optR: { st: 0.45, fore: [-0.30, 0.65, -0.68] },
    fingersR: { Thumb: [0.04, 0.06, 0], Index: [0, 0, 0], Middle: [0.06, 0.05, 0.03], Ring: [0.1, 0.08, 0], Pinky: [0.14, 0.1, -0.05] },
    fingersL: { Thumb: [0, 0, 0], Index: [0.04, 0.04, 0.03], Middle: [0.07, 0.06, 0], Ring: [0.1, 0.08, -0.02], Pinky: [0.13, 0.1, -0.05] },
  },
  rifle: {
    grip: { rx: 0.22, c: [0, -0.142, 0.152] },
    L: { p: [-0.09, 0.0, -0.4], along: [0.1, -0.4, -0.9], palm: [1, 0.15, 0] },
    optL: { st: 0.5, fore: [0.54, 0.74, -0.41] },
    fingersR: { Thumb: [0.04, 0.06, 0], Index: [0, 0, 0], Middle: [0.06, 0.05, 0.03], Ring: [0.1, 0.08, 0], Pinky: [0.14, 0.1, -0.05] },
    fingersL: { Thumb: [0.1, 0.15, 0], Index: [0.45, 0.55, 0.06], Middle: [0.5, 0.58, 0.01], Ring: [0.55, 0.6, -0.04], Pinky: [0.6, 0.62, -0.09] },
  },
  sniper: {
    grip: { rx: 0.25, c: [0, -0.15, 0.1] },
    L: { p: [-0.09, 0.0, -0.4], along: [0.1, -0.4, -0.9], palm: [1, 0.15, 0] },
    optL: { st: 0.5, fore: [0.54, 0.74, -0.41] },
    fingersR: { Thumb: [0.04, 0.06, 0], Index: [0, 0, 0], Middle: [0.06, 0.05, 0.03], Ring: [0.1, 0.08, 0], Pinky: [0.14, 0.1, -0.05] },
    fingersL: { Thumb: [0.1, 0.15, 0], Index: [0.45, 0.55, 0.06], Middle: [0.5, 0.58, 0.01], Ring: [0.55, 0.6, -0.04], Pinky: [0.6, 0.62, -0.09] },
    // ferrolho: mão direita vem por fora com a palma pra baixo fechando na bolinha, sem tapar a luneta
    bolt: { off: [0.02, -0.03, 0.0], along: [-0.6, 0.2, -0.75], palm: [-0.2, -0.9, 0.3], fingers: { Thumb: [0.3, 0.3, 0], Index: [0.7, 0.7, 0.05], Middle: [0.75, 0.7, 0], Ring: [0.8, 0.75, -0.05], Pinky: [0.85, 0.8, -0.1] } },
  },
  knife: {
    knifeC: 0.0, twist: 0,
    // mão esquerda fora do campo útil (guarda baixa à esquerda, sem ponta de manga flutuando na tela)
    L: { p: [-0.58, -0.92, 0.16], along: [0.3, 0.9, -0.3], palm: [0.9, -0.1, 0.4] },
    fingersR: { Thumb: [0.22, 0.26, 0], Index: [0.26, 0.32, 0.06], Middle: [0.22, 0.24, 0.02], Ring: [0.24, 0.24, -0.02], Pinky: [0.28, 0.28, -0.06] },
    fingersL: { Thumb: [0.4, 0.4, 0], Index: [0.9, 0.9, 0.06], Middle: [0.92, 0.9, 0.02], Ring: [0.95, 0.9, -0.03], Pinky: [0.98, 0.9, -0.07] },
  },
  pistolMag: { off: [-0.005, -0.03, 0.01], along: [0.15, 0.2, -0.95], palm: [0.2, 0.97, 0.0], fingers: { Thumb: [-0.35, -0.2, 0.1], Index: [-0.45, -0.25, 0.08], Middle: [-0.42, -0.22, 0.03], Ring: [-0.4, -0.2, -0.03], Pinky: [-0.38, -0.2, -0.08] } },
  rifleMag: { off: [-0.01, -0.04, 0.0], along: [0.15, 0.2, -0.95], palm: [0.2, 0.97, 0.0], fingers: { Thumb: [-0.25, -0.1, 0.1], Index: [-0.3, -0.15, 0.08], Middle: [-0.28, -0.12, 0.03], Ring: [-0.26, -0.1, -0.03], Pinky: [-0.24, -0.1, -0.08] } },
  rifleCh: { off: [-0.01, 0.055, 0.03], along: [0.85, -0.3, -0.4], palm: [0.3, -0.95, 0.1], opt: { st: 0.35, fore: [0.45, 0.65, -0.55] }, fingers: { Thumb: [0.2, 0.2, 0], Index: [0.7, 0.8, 0.05], Middle: [0.75, 0.8, 0], Ring: [0.8, 0.8, -0.04], Pinky: [0.85, 0.8, -0.08] } },
  sniperFeed: { off: [0.02, -0.03, 0.01], along: [0.3, 0.5, -0.8], palm: [0.1, 0.9, 0.3], fingers: { Thumb: [0.35, 0.3, 0.05], Index: [0.55, 0.6, 0.05], Middle: [0.9, 0.9, 0], Ring: [0.95, 0.9, -0.04], Pinky: [1.0, 0.9, -0.08] } },
};

// ombros (espaço da câmera da 1ª pessoa): longe da tela, a manga sai pela borda de baixo
export const SHOULDER = { R: [0.32, -0.95, -0.12], L: [-0.32, -0.95, -0.12] };
const SLEEVE_R = 0.1, SLEEVE_INSET = 0.06;

// ---------- IK de dois ossos (mundo) ----------
function turnBone(bone, from, to) {
  if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
  _q1.setFromUnitVectors(_v4.copy(from).normalize(), to.clone().normalize());
  bone.getWorldQuaternion(_q2);
  _q2.premultiply(_q1);
  bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert().multiply(_q2));
  bone.updateWorldMatrix(false, true);
}
const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _T = new THREE.Vector3();
const _E = new THREE.Vector3(), _R = new THREE.Vector3(), _fd = new THREE.Vector3(), _ax = new THREE.Vector3(), _tw = new THREE.Quaternion();

function solveArm(pack, side, tPos, tQuat, S, straight, foreW) {
  const arm = pack.bones['Arm' + side], fore = pack.bones['Forearm' + side], hand = pack.bones['Hand' + side];
  if (!arm || !fore || !hand) return;
  arm.updateWorldMatrix(true, true);
  arm.getWorldPosition(_A); fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  const l1 = _A.distanceTo(_B), l2 = _B.distanceTo(_C);
  _T.copy(tPos);
  _fd.set(0, 1, 0).applyQuaternion(tQuat);
  _v1.copy(_T).sub(S).normalize();
  const st = straight == null ? 0.7 : straight;
  _fd.multiplyScalar(st).addScaledVector(foreW || _v1, 1 - st);
  if (_fd.lengthSq() < 1e-8) _fd.copy(_v1);
  _fd.normalize();
  _E.copy(_T).addScaledVector(_fd, -l2);
  const L = _E.distanceTo(S);
  if (L >= l1) {
    _R.copy(_E).addScaledVector(_v2.copy(S).sub(_E).normalize(), l1);
  } else {
    const d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min((l1 + l2) * 0.98, S.distanceTo(_T)));
    const dir = _v1.copy(_T).sub(S).normalize();
    const pole = _v2.copy(_E).sub(S); pole.addScaledVector(dir, -pole.dot(dir));
    if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0);
    pole.normalize();
    const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    _E.copy(S).addScaledVector(dir, l1 * cosA).addScaledVector(pole, l1 * Math.sqrt(1 - cosA * cosA));
    _R.copy(S);
  }
  _v3.copy(_R); arm.parent.worldToLocal(_v3); arm.position.copy(_v3);
  arm.updateWorldMatrix(false, true);
  arm.getWorldPosition(_A); fore.getWorldPosition(_B);
  turnBone(arm, _v3.copy(_B).sub(_A), _v4.copy(_E).sub(_A).clone());
  fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  turnBone(fore, _v3.copy(_C).sub(_B), _v4.copy(_T).sub(_B).clone());
  if (tQuat) {
    fore.getWorldQuaternion(_q3);
    _q2.copy(_q3).invert().multiply(tQuat);
    hand.getWorldPosition(_C); fore.getWorldPosition(_B);
    _ax.copy(_C).sub(_B).normalize().applyQuaternion(_q1.copy(_q3).invert());
    const dp = _q2.x * _ax.x + _q2.y * _ax.y + _q2.z * _ax.z;
    _tw.set(_ax.x * dp, _ax.y * dp, _ax.z * dp, _q2.w);
    if (_tw.lengthSq() > 1e-10) {
      _tw.normalize();
      _tw.slerp(_q1.identity(), 0.15);
      fore.quaternion.multiply(_tw);
      fore.updateWorldMatrix(false, true);
    }
    fore.getWorldQuaternion(_q3);
    hand.quaternion.copy(_q3.invert().multiply(tQuat));
    hand.updateWorldMatrix(false, true);
  }
}

function basisQuat(out, along, palm) {
  const y = _v1.set(along[0], along[1], along[2]).normalize();
  const z = _v2.set(palm[0], palm[1], palm[2]);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = _v3.crossVectors(y, z).normalize();
  _m3.makeBasis(x, y, z);
  return out.setFromRotationMatrix(_m3);
}

// ---------- Pose completa do fp.root (alinhamento + saque + idle + coice + ação/recarga) ----------
function applyWeaponRoot(key, o, extra) {
  const root = o.root;
  if (!root) return;
  const F = VINIL_FP_FRAME[key] || VINIL_FP_FRAME.pistol;
  const ads = clamp(o.ads || 0, 0, 1);
  const adsE = ads * ads * (3 - 2 * ads);
  const t = o.time || 0;

  // 1. Base nivelada: hip-fire ↔ ADS
  let x = lerp(F.hip.x, F.ads.x, adsE);
  let y = lerp(F.hip.y, F.ads.y, adsE);
  let z = lerp(F.hip.z, F.ads.z, adsE);
  let rx = lerp(F.hip.rx, F.ads.rx, adsE);
  let ry = lerp(F.hip.ry, F.ads.ry, adsE);
  let rz = lerp(F.hip.rz, F.ads.rz, adsE);

  // 2. Respiração sutil em figura-8 + balanço de caminhada/olhar (some quase todo no ADS)
  const calm = 1 - adsE * 0.85;
  const B = F.breath;
  if (B) {
    x += Math.sin(t * 1.45) * B.x * calm;
    y += Math.sin(t * 2.9) * B.y * calm;
    rx += Math.sin(t * 1.45 + 0.7) * B.rx * calm;
    rz += Math.cos(t * 1.45) * B.rz * calm;
  }
  const bob = o.bob || 0;
  if (o.moving) {
    const bobA = (1 - adsE * 0.82);
    x += Math.cos(bob) * 0.0085 * bobA;
    y += Math.abs(Math.sin(bob)) * 0.011 * bobA;
    rz += Math.cos(bob) * 0.012 * bobA;
  }
  const swA = (1 - adsE * 0.85);
  x += (o.swayX || 0) * 0.32 * swA;
  y += (o.swayY || 0) * 0.32 * swA;
  rx += (o.swayY || 0) * 0.38 * swA;
  ry -= (o.swayX || 0) * 0.55 * swA;
  rz += (o.strafe || 0) * 0.45 * swA;

  // 3. Saque / troca de arma (sobe firme de baixo-direita com micro-overshoot)
  const dk = o.drawK == null ? 1 : clamp(o.drawK, 0, 1);
  if (dk < 1 && key !== 'knife') {
    const up = 1 - easeOutBack(dk, 1.35);
    const snap = 1 - easeOutCubic(dk);
    y -= 0.24 * Math.max(0, up) + 0.04 * up;
    z += 0.08 * snap;
    rx -= 0.34 * up;
    ry -= 0.14 * snap;
    rz -= 0.10 * snap;
  }

  // 4. Coice com mola amortecida (firme e nivelado, sem tombar pro lado)
  const R = F.recoil;
  if (R && o.kick > 1e-4) {
    const k = springKick(o.kick, o.kickAge || 0, R.freq, R.damp);
    const adsMul = 1 - adsE * 0.42;
    z += k * R.z * adsMul;
    y += k * R.y * adsMul;
    rx += k * R.rx * adsMul;
    if (R.rz) rz += Math.sin((o.kickAge || 0) * 42) * k * R.rz * adsMul;
  }

  // 5. Delta da ação atual (recarga, ferrolho, golpe)
  if (extra) {
    x += extra.x || 0;
    y += extra.y || 0;
    z += extra.z || 0;
    rx += extra.rx || 0;
    ry += extra.ry || 0;
    rz += extra.rz || 0;
  }

  root.position.set(x, y, z);
  root.rotation.set(rx, ry, rz);
  root.updateMatrixWorld(true);
}

export function createVinilFp() {
  const group = new THREE.Group();
  group.name = 'vinil-maos';
  group.userData.noCamo = true;
  let pack = null;
  const sleeves = { R: null, L: null };
  const placed = { R: false, L: false };
  const restHand = { R: new THREE.Matrix4(), L: new THREE.Matrix4() };
  const ready = preloadVinilFp().then((gltf) => {
    const scene = gltf.scene;
    scene.name = 'vinil-maos-glb';
    scene.position.set(0, 0, 0);
    scene.rotation.set(0, 0, 0);
    scene.scale.set(1, 1, 1);
    pack = remember(scene);
    group.add(scene);
    let mangaMat = null;
    scene.traverse((o) => { if (o.isMesh && !mangaMat) { const m = [].concat(o.material)[0]; if (m && m.name === 'vinil_manga') mangaMat = m; } });
    if (mangaMat) {
      const geo = new THREE.CylinderGeometry(SLEEVE_R, SLEEVE_R, 1, 20, 1, false);
      geo.translate(0, 0.5, 0);
      for (const s of ['R', 'L']) {
        const m = new THREE.Mesh(geo, mangaMat);
        m.name = 'vinil-manga-extra-' + s;
        m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
        m.userData.noCamo = true;
        m.visible = false;
        group.add(m);
        sleeves[s] = m;
      }
    }
    restAll(pack);
    group.updateWorldMatrix(true, true);
    _m1.copy(group.matrixWorld).invert();
    for (const s of ['R', 'L']) restHand[s].multiplyMatrices(_m1, pack.bones['Hand' + s].matrixWorld);
  }).catch(() => { pack = null; });

  const _tm = new THREE.Matrix4(), _tp = new THREE.Vector3(), _tq = new THREE.Quaternion(), _gq = new THREE.Quaternion();
  const _hq = new THREE.Quaternion(), _hp = new THREE.Vector3();

  function handVia(side, M) {
    _tm.multiplyMatrices(M, restHand[side]);
    _tm.decompose(_hp, _hq, _s1);
    return { p: _hp.clone(), q: _hq.clone() };
  }
  function handAt(p, along, palm) {
    const q = basisQuat(new THREE.Quaternion(), along, palm);
    const y = new THREE.Vector3(along[0], along[1], along[2]).normalize();
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const wrist = new THREE.Vector3(p[0], p[1], p[2]).addScaledVector(y, -0.075).addScaledVector(z, -0.03);
    return { p: wrist, q };
  }

  const _S = new THREE.Vector3(), _Sg = new THREE.Vector3(), _Rg = new THREE.Vector3(), _Eg = new THREE.Vector3();
  let cam = null;
  function shoulderWorld(side, out) {
    const s = SHOULDER[side];
    out.set(s[0], s[1], s[2]);
    if (cam) { cam.updateWorldMatrix(true, false); out.applyMatrix4(cam.matrixWorld); }
    return out;
  }
  const _fw = new THREE.Vector3();
  function place(side, h, opt) {
    if (!h) return;
    const straight = opt && opt.st, fore = opt && opt.fore;
    group.updateWorldMatrix(true, false);
    _tp.copy(h.p).applyMatrix4(group.matrixWorld);
    group.getWorldQuaternion(_gq);
    _tq.copy(_gq).multiply(h.q);
    shoulderWorld(side, _S);
    let fw = null;
    if (fore) { fw = _fw.set(fore[0], fore[1], fore[2]).normalize().applyQuaternion(_gq); }
    solveArm(pack, side, _tp, _tq, _S, straight, fw);
    placed[side] = true;
    const ext = sleeves[side];
    if (!ext) return;
    _m1.copy(group.matrixWorld).invert();
    pack.bones['Arm' + side].getWorldPosition(_Rg).applyMatrix4(_m1);
    pack.bones['Forearm' + side].getWorldPosition(_Eg).applyMatrix4(_m1);
    _Sg.copy(_S).applyMatrix4(_m1);
    const inDir = _v1.copy(_Eg).sub(_Rg).normalize();
    const p0 = _v2.copy(_Rg).addScaledVector(inDir, SLEEVE_INSET);
    const dir = _v3.copy(_Sg).sub(p0);
    const len = dir.length() + 0.15;
    dir.normalize();
    ext.position.copy(p0);
    ext.quaternion.setFromUnitVectors(_v4.set(0, 1, 0), dir);
    ext.scale.set(1, len, 1);
    ext.visible = true;
  }
  function mixOpt(a, b, t) {
    if (!b || t <= 0) return a; if (t >= 1 || !a) return b;
    const fa = a.fore || null, fb = b.fore || null;
    return { st: lerp(a.st == null ? 0.7 : a.st, b.st == null ? 0.7 : b.st, t), fore: fa && fb ? [lerp(fa[0], fb[0], t), lerp(fa[1], fb[1], t), lerp(fa[2], fb[2], t)] : (fb || fa) };
  }
  function mixHand(a, b, t) {
    if (!a) return b; if (!b || t <= 0) return a; if (t >= 1) return b;
    return { p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t) };
  }
  function gripMove(rx, c) {
    const g = gripOf(rx, new THREE.Vector3(c[0], c[1], c[2]));
    return gripMatrix(new THREE.Matrix4(), g.c, g.up, g.front).multiply(_pistolGripInv);
  }
  function magHand(mag, P) {
    if (!mag) return null;
    const bottom = new THREE.Vector3(0, -0.085, 0).applyQuaternion(mag.quaternion).multiply(mag.scale).add(mag.position);
    const o = P.off || [0, 0, 0];
    return handAt([bottom.x + o[0], bottom.y + o[1], bottom.z + o[2]], P.along, P.palm);
  }
  function magWeight(k, mag) {
    if (!(k >= 0)) return { w: 0, away: 0 };
    const grab = ss(0.08, 0.16, k) * (1 - ss(0.22, 0.28, k));
    const away = ss(0.24, 0.32, k) * (1 - ss(0.38, 0.46, k));
    const insert = ss(0.38, 0.46, k) * (1 - ss(0.71, 0.80, k));
    return { w: Math.max(grab, insert) * (mag && mag.visible ? 1 : 0.6), away };
  }

  // ---------- 1. PISTOLA ----------
  function posePistol(o) {
    const P = VINIL_FP_POSES.pistol, M = VINIL_FP_POSES.pistolMag;
    const k = o.reload, rel = k >= 0;
    let extra = null;
    if (rel) {
      // Recarga tática de 6 estágios: inclinação suave (~10°), pente sai/entra visível, tranco seco de encaixe,
      // ferrolho trava aberto e bate pra frente no soltar do polegar, volta nivelada com micro-overshoot.
      const rise = easeOutCubic(clamp(k / 0.14, 0, 1));
      const settle = k > 0.84 ? 1 - easeOutBack((k - 0.84) / 0.16, 1.3) : 1;
      const env = rise * settle;
      const eject = bump(k, 0.15, 0.20, 0.30);   // leve solavanco ao sacar o pente
      const seat = bump(k, 0.66, 0.70, 0.79);    // tranco firme do pente novo encaixando
      const release = bump(k, 0.78, 0.81, 0.90); // estalo seco do ferrolho soltando
      if (o.slide) {
        const slideOpen = ss(0.05, 0.11, k) * (1 - easeInCubic(clamp((k - 0.77) / 0.04, 0, 1)));
        o.slide.position.z = 0.078 * slideOpen;
      }
      extra = {
        x: -0.045 * env - 0.006 * release,
        y: 0.065 * env + 0.022 * seat - 0.014 * release + 0.008 * eject,
        z: 0.04 * env - 0.016 * release,
        rx: 0.20 * env + 0.07 * seat - 0.085 * release - 0.025 * eject,
        ry: 0.12 * env,
        rz: 0.11 * env + 0.025 * seat - 0.035 * release,
      };
    } else if (o.slide && o.kick > 1e-4) {
      // blowback seco do ferrolho em cada tiro
      const blow = Math.exp(-26 * (o.kickAge || 0));
      o.slide.position.z = 0.068 * clamp(o.kick * 8, 0, 1) * blow;
    }

    // Aplica pose final do fp.root ANTES do IK pra manter as duas mãos travadas no cabo!
    applyWeaponRoot('pistol', o, extra);

    place('R', handVia('R', _m2.identity()), P.optR);
    curlHand(pack, 'R', P.fingersR);
    const mw = magWeight(k, o.mag);
    const restL = handVia('L', _m2.identity());
    let L = restL;
    if (mw.w > 0 || mw.away > 0) {
      const onMag = magHand(o.mag, M);
      const low = { p: restL.p.clone().add(new THREE.Vector3(-0.07, -0.22, 0.05)), q: onMag ? onMag.q : restL.q };
      L = mixHand(restL, low, mw.away);
      if (onMag && mw.w > 0) L = mixHand(L, onMag, mw.w);
    }
    place('L', L, P.optL);
    curlHand(pack, 'L', mixFingers(P.fingersL, M.fingers, Math.max(mw.w, mw.away * 0.6)));
    return null;
  }

  // ---------- 2. FUZIL & 3. SNIPER ----------
  function poseLong(key, o) {
    const P = VINIL_FP_POSES[key];
    const gun = group.parent;
    const k = o.reload;
    let extra = null;

    if (key === 'rifle' && k >= 0) {
      // Recarga tática de fuzil: mantém a arma alta e legível (~9° de canting, sem afundar pra fora da tela)
      const rise = easeOutCubic(clamp(k / 0.14, 0, 1));
      const settle = k > 0.88 ? 1 - easeOutBack((k - 0.88) / 0.12, 1.25) : 1;
      const env = rise * settle;
      const eject = bump(k, 0.16, 0.21, 0.31);
      const seat = bump(k, 0.65, 0.70, 0.78);
      const rackPull = bump(k, 0.80, 0.86, 0.93);
      extra = {
        x: -0.06 * env,
        y: 0.07 * env + 0.024 * seat - 0.008 * rackPull,
        z: 0.05 * env + 0.034 * rackPull,
        rx: 0.13 * env + 0.07 * seat - 0.045 * rackPull - 0.03 * eject,
        ry: 0.12 * env + 0.05 * rackPull,
        rz: 0.15 * env + 0.035 * seat - 0.05 * rackPull,
      };
    } else if (key === 'sniper') {
      if (k >= 0) {
        // Recarga da sniper: abre ferrolho → alimenta 3 balas com micro-balanço rítmico → fecha e trava → assenta reto
        const rise = easeOutCubic(clamp(k / 0.13, 0, 1));
        const settle = k > 0.89 ? 1 - easeOutBack((k - 0.89) / 0.11, 1.2) : 1;
        const env = rise * settle;
        const openJolt = bump(k, 0.07, 0.13, 0.24);
        const feed1 = bump(k, 0.36, 0.40, 0.46);
        const feed2 = bump(k, 0.49, 0.53, 0.59);
        const feed3 = bump(k, 0.62, 0.66, 0.72);
        const feeds = feed1 + feed2 + feed3;
        const closeJolt = bump(k, 0.79, 0.86, 0.94);
        extra = {
          x: -0.03 * env,
          y: 0.045 * env - 0.012 * feeds + 0.01 * openJolt - 0.012 * closeJolt,
          z: 0.03 * env + 0.025 * openJolt - 0.022 * closeJolt,
          rx: 0.07 * env + 0.032 * openJolt - 0.03 * feeds - 0.04 * closeJolt,
          ry: -0.03 * env,
          rz: 0.10 * env + 0.035 * openJolt - 0.045 * closeJolt,
        };
      } else if (o.actionK > 0) {
        // Ciclo de ferrolho pós-tiro em 4 tempos: destrava → puxa → empurra → trava com micro-balanço tátil
        const ak = o.actionK;
        const env = ss(0.06, 0.20, ak) * (1 - ss(0.82, 0.98, ak));
        const lift = bump(ak, 0.16, 0.25, 0.38);
        const pull = bump(ak, 0.32, 0.48, 0.62);
        const lock = bump(ak, 0.68, 0.78, 0.90);
        extra = {
          x: -0.025 * env,
          y: 0.018 * env + 0.010 * lift - 0.012 * lock,
          z: 0.015 * env + 0.028 * pull - 0.018 * lock,
          rx: 0.045 * env + 0.032 * lift + 0.022 * pull - 0.04 * lock,
          ry: -0.025 * env + 0.02 * pull,
          rz: 0.08 * env + 0.04 * lift - 0.048 * lock,
        };
      }
    }

    // Aplica pose final do fp.root ANTES do IK!
    applyWeaponRoot(key, o, extra);

    const R = handVia('R', gripMove(P.grip.rx, P.grip.c));
    let Rh = R, fR = P.fingersR;
    const boltPart = gun && gun.userData.boltPart;
    let boltW = o.boltW || 0;
    if (key === 'sniper' && k >= 0) {
      boltW = Math.min(1, ss(0.02, 0.09, k) * (1 - ss(0.26, 0.34, k)) + ss(0.70, 0.78, k) * (1 - ss(0.92, 0.99, k)));
    }
    if (key === 'sniper' && boltPart && boltW > 0) {
      const B = P.bolt;
      boltPart.updateMatrix();
      const bp = _v4.set(gun.userData.knobX || 0.1, 0, 0).applyMatrix4(boltPart.matrix);
      const on = handAt([bp.x + B.off[0], bp.y + B.off[1], bp.z + B.off[2]], B.along, B.palm);
      Rh = mixHand(R, on, boltW);
      fR = mixFingers(P.fingersR, B.fingers, boltW);
    }
    place('R', Rh, P.optR);
    curlHand(pack, 'R', fR);

    let L = handAt(P.L.p, P.L.along, P.L.palm), fL = P.fingersL, optL = P.optL;
    if (key === 'rifle' && k >= 0) {
      const M = VINIL_FP_POSES.rifleMag;
      const mw = magWeight(k, o.mag);
      const onMag = magHand(o.mag, M);
      const low = { p: L.p.clone().add(new THREE.Vector3(-0.1, -0.25, 0.15)), q: onMag ? onMag.q : L.q };
      L = mixHand(L, low, mw.away);
      if (onMag && mw.w > 0) L = mixHand(L, onMag, mw.w);
      fL = mixFingers(fL, M.fingers, Math.max(mw.w, mw.away * 0.6));
      const C = VINIL_FP_POSES.rifleCh;
      const rack = ss(0.75, 0.82, k) * (1 - ss(0.92, 0.99, k));
      if (rack > 0 && o.ch) {
        const cp = o.ch.position;
        const on = handAt([cp.x + C.off[0], cp.y + C.off[1], cp.z + C.off[2]], C.along, C.palm);
        L = mixHand(L, on, rack);
        fL = mixFingers(fL, C.fingers, rack);
        optL = mixOpt(optL, C.opt, rack);
      }
    } else if (key === 'sniper' && k >= 0) {
      const F = VINIL_FP_POSES.sniperFeed, rest = gun && gun.userData.boltRest;
      const feed = ss(0.18, 0.27, k) * (1 - ss(0.68, 0.77, k));
      if (rest && feed > 0) {
        let a = 0;
        for (const c of [0.4, 0.53, 0.66]) {
          if (k >= c - 0.13 && k < c + 0.002) {
            const u = (k - (c - 0.13)) / 0.13;
            a = c === 0.4 ? easeOutCubic(clamp((u - 0.08) / 0.92, 0, 1)) : (u < 0.22 ? 1 - ss(0, 0.22, u) : easeOutCubic((u - 0.22) / 0.78));
          }
        }
        if (k >= 0.662) a = 1;
        const px = rest.x + 0.085 - 0.14 * a + F.off[0], py = rest.y - 0.07 + 0.09 * a + F.off[1], pz = rest.z + 0.04 - 0.06 * a + F.off[2];
        L = mixHand(L, handAt([px, py, pz], F.along, F.palm), feed);
        fL = mixFingers(fL, F.fingers, feed);
        optL = mixOpt(optL, { st: 0.45, fore: [0.35, 0.65, -0.5] }, feed);
      }
    }
    place('L', L, optL);
    curlHand(pack, 'L', fL);
    return null;
  }

  // ---------- 4. FACA ----------
  function poseKnife(o) {
    const P = VINIL_FP_POSES.knife;
    const kr = o.knifeRig, piv = o.knifePiv, knife = o.knife;

    // Postura de combate limpa e ereta (acima do botão JOGAR, sem tombar pro lado) + arco de corte FPS em 4 tempos
    let px = 0.0, py = 0.0, pz = 0.0;
    let rx = 0.0, ry = 0.0, rz = -0.22; // lâmina mais aprumada (antes deitada ~45° pra esquerda)
    let extra = null;

    const slashDur = 0.36;
    const k = o.knifeT != null ? o.knifeT / slashDur : 99;
    const drawDur = 0.42;
    const drawK = o.knifeDrawT > 0 ? clamp(1 - o.knifeDrawT / drawDur, 0, 1) : 1;

    if (drawK < 1) {
      // Saque ágil: sobe de baixo com leve giro de pulso e micro-overshoot no encaixe
      const inv = 1 - easeOutBack(drawK, 1.4);
      const lin = 1 - easeOutCubic(drawK);
      py -= 0.28 * Math.max(0, inv) + 0.03 * inv;
      pz += 0.10 * lin;
      rx += 0.65 * inv;
      rz += 0.72 * lin;
    } else if (k >= 0 && k < 1) {
      // Golpe diagonal em 4 tempos:
      // 1) Antecipação (0.00–0.18): recua e arma pra cima-direita
      // 2) Ataque explosivo (0.18–0.44): varredura diagonal rápida da direita pra baixo-esquerda (easeOutExpo)
      // 3) Follow-through (0.44–0.62): embalo curto no fim do arco
      // 4) Recuperação suave (0.62–1.00): volta limpa pra guarda com micro-overshoot
      let sx = 0, sy = 0, sz = 0, srx = 0, sry = 0, srz = 0;
      if (k < 0.18) {
        const u = easeInOutQuint(k / 0.18);
        sx = 0.10 * u; sy = 0.07 * u; sz = 0.03 * u;
        srx = 0.08 * u; sry = 0.6 * u; srz = -0.32 * u;
      } else if (k < 0.44) {
        const u = easeOutExpo((k - 0.18) / 0.26);
        sx = lerp(0.08, -0.34, u);
        sy = lerp(0.09, 0.02, u);
        sz = lerp(0.03, -0.12, Math.sin(u * Math.PI * 0.85));
        srx = lerp(0.08, -0.28, u);
        sry = lerp(0.6, -1.05, u);
        srz = lerp(-0.32, 0.58, u);
      } else if (k < 0.62) {
        const u = easeOutCubic((k - 0.44) / 0.18);
        sx = lerp(-0.34, -0.38, u);
        sy = lerp(0.02, -0.01, u);
        sz = lerp(-0.05, -0.02, u);
        srx = lerp(-0.28, -0.22, u);
        sry = lerp(-1.05, -1.15, u);
        srz = lerp(0.58, 0.64, u);
      } else {
        const u = easeOutBack((k - 0.62) / 0.38, 1.15);
        sx = -0.38 * (1 - u);
        sy = -0.01 * (1 - u);
        sz = -0.02 * (1 - u);
        srx = -0.22 * (1 - u);
        sry = -1.15 * (1 - u);
        srz = 0.64 * (1 - u);
      }
      px += sx; py += sy; pz += sz;
      rx += srx; ry += sry; rz += srz;
      extra = {
        x: sx * 0.08,
        y: sy * 0.08,
        z: sz * 0.2,
        rx: srx * 0.08,
        ry: sry * 0.04,
        rz: srz * 0.05,
      };
    }

    if (kr && piv) {
      kr.position.set(px, py, pz);
      kr.rotation.set(rx, ry, 0);
      piv.rotation.set(0, 0, rz);
    }

    applyWeaponRoot('knife', o, extra);

    if (piv && knife) {
      piv.updateMatrix(); knife.updateMatrix();
      const kq = new THREE.Quaternion().copy(piv.quaternion).multiply(knife.quaternion);
      const c = new THREE.Vector3(0, 0, P.knifeC).applyQuaternion(knife.quaternion).multiplyScalar(knife.scale.x).applyQuaternion(piv.quaternion).add(piv.position);
      const up = new THREE.Vector3(0, 0, -1).applyQuaternion(kq);
      const front = new THREE.Vector3(0, -1, 0).applyQuaternion(kq);
      if (P.twist) front.applyAxisAngle(up, P.twist);
      const M = gripMatrix(new THREE.Matrix4(), c, up, front).multiply(_pistolGripInv);
      place('R', handVia('R', M), P.optR);
    }
    curlHand(pack, 'R', P.fingersR);
    place('L', handAt(P.L.p, P.L.along, P.L.palm), P.optL);
    curlHand(pack, 'L', P.fingersL);
    return null;
  }

  return {
    group,
    ready: () => !!pack,
    whenReady: ready,
    update(o) {
      if (!pack) return null;
      restAll(pack);
      cam = o.cam || null;
      placed.R = placed.L = false;
      for (const s of ['R', 'L']) if (sleeves[s]) sleeves[s].visible = false;
      const w = o.weapon || 'pistol';
      if (w === 'knife') return poseKnife(o);
      if (w === 'rifle' || w === 'sniper') return poseLong(w, o);
      return posePistol(o);
    },
    pose(k, mag, slide, dt, kick) { return this.update({ weapon: 'pistol', reload: k, mag, slide, kick }); },
    check() {
      if (!pack) return { ready: false };
      let bad = 0;
      for (const b of Object.values(pack.bones)) { const e = b.matrixWorld.elements; for (let i = 0; i < 16; i++) if (!Number.isFinite(e[i])) { bad++; break; } }
      const rel = (n) => { const b = pack.bones[n]; if (!b) return null; group.updateWorldMatrix(true, true); const v = b.getWorldPosition(new THREE.Vector3()); group.worldToLocal(v); return v.toArray().map((x) => +x.toFixed(3)); };
      return { ready: true, bones: Object.keys(pack.bones).length, nan: bad, handL: rel('HandL'), handR: rel('HandR'), armL: rel('ArmL'), foreL: rel('ForearmL'), vis: group.visible, parent: group.parent && group.parent.name };
    },
  };
}

if (vinilDollOn()) preloadVinilFp();
