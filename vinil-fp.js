// Mãos esculpidas do vinil na primeira pessoa do Quartel. Só entra com ?boneco=vinil.
// As armas são as do jogo (Pistolinha, Fuzil Pururuca, Sniper Torresmo e faca), sem mexer em nada delas.
// O GLB (opção A: 4 dedos + polegar, 2 falanges) nasce no espaço local do grupo da Pistolinha,
// já na pegada dela. Nas outras armas o grupo entra no grupo da arma em (0,0,0) e cada mão vai
// até a pegada daquela arma com IK de dois ossos (Arm/Forearm), o punho na orientação certa
// e os dedos dobrados no eixo X local (+X fecha, Z abre pro lado).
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

function ss(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
}
const lerp = (a, b, t) => a + (b - a) * t;

function brighten(mat) {
  if (!mat || !mat.color) return;
  // O fpScene é claro (céu + sol). Um pouco de emissive da própria cor
  // segura a pele e a manga na sombra do antebraço, sem virar plástico.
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
// Cada dedo com um valor um pouco diferente: dobrar os quatro igual faz um encostar no outro.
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

// Poses de cada arma (espaço do grupo da arma). Ajustadas olhando prints em 1ª pessoa.
export const VINIL_FP_POSES = {
  pistol: {
    fingersR: { Thumb: [0.04, 0.06, 0], Index: [0, 0, 0], Middle: [0.06, 0.05, 0.03], Ring: [0.1, 0.08, 0], Pinky: [0.14, 0.1, -0.05] },
    fingersL: { Thumb: [0, 0, 0], Index: [0.04, 0.04, 0.03], Middle: [0.07, 0.06, 0], Ring: [0.1, 0.08, -0.02], Pinky: [0.13, 0.1, -0.05] },
  },
  rifle: {
    grip: { rx: 0.22, c: [0, -0.142, 0.152] },
    L: { p: [-0.09, 0.0, -0.4], along: [0.1, -0.4, -0.9], palm: [1, 0.15, 0], sh: [-0.2, -0.1, -0.05], pole: [-1, -1, 0] },
    R: { sh: [0.12, -0.05, -0.2], pole: [1, -1, 0] },
    fingersR: { Thumb: [0.04, 0.06, 0], Index: [0, 0, 0], Middle: [0.06, 0.05, 0.03], Ring: [0.1, 0.08, 0], Pinky: [0.14, 0.1, -0.05] },
    fingersL: { Thumb: [0.1, 0.15, 0], Index: [0.45, 0.55, 0.06], Middle: [0.5, 0.58, 0.01], Ring: [0.55, 0.6, -0.04], Pinky: [0.6, 0.62, -0.09] },
  },
  sniper: {
    grip: { rx: 0.25, c: [0, -0.15, 0.1] },
    L: { p: [-0.09, 0.0, -0.4], along: [0.1, -0.4, -0.9], palm: [1, 0.15, 0], sh: [-0.2, -0.1, -0.05], pole: [-1, -1, 0] },
    R: { sh: [0.12, -0.05, -0.2], pole: [1, -1, 0] },
    fingersR: { Thumb: [0.04, 0.06, 0], Index: [0, 0, 0], Middle: [0.06, 0.05, 0.03], Ring: [0.1, 0.08, 0], Pinky: [0.14, 0.1, -0.05] },
    fingersL: { Thumb: [0.1, 0.15, 0], Index: [0.45, 0.55, 0.06], Middle: [0.5, 0.58, 0.01], Ring: [0.55, 0.6, -0.04], Pinky: [0.6, 0.62, -0.09] },
    bolt: { off: [0.0, 0.0, 0.0], along: [-0.3, 0.6, -0.75], palm: [-0.9, -0.2, -0.2], fingers: { Thumb: [0.3, 0.3, 0], Index: [0.5, 0.5, 0.05], Middle: [0.55, 0.5, 0], Ring: [0.6, 0.55, -0.05], Pinky: [0.65, 0.6, -0.1] } },
  },
  knife: {
    knifeC: 0.0, twist: 0,
    L: { p: [-0.42, -0.62, 0.05], along: [0.3, 0.9, -0.3], palm: [0.9, -0.1, 0.4] },
    fingersR: { Thumb: [0.2, 0.25, 0], Index: [0.25, 0.3, 0.06], Middle: [0.2, 0.2, 0.02], Ring: [0.22, 0.22, -0.02], Pinky: [0.25, 0.25, -0.06] },
    fingersL: { Thumb: [0.4, 0.4, 0], Index: [0.9, 0.9, 0.06], Middle: [0.92, 0.9, 0.02], Ring: [0.95, 0.9, -0.03], Pinky: [0.98, 0.9, -0.07] },
  },
  // recarga da pistola: a mão esquerda abre e segura o pente pela base, sem cobrir o rosa
  pistolMag: { off: [-0.005, -0.03, 0.01], along: [0.15, 0.2, -0.95], palm: [0.2, 0.97, 0.0], fingers: { Thumb: [-0.35, -0.2, 0.1], Index: [-0.45, -0.25, 0.08], Middle: [-0.42, -0.22, 0.03], Ring: [-0.4, -0.2, -0.03], Pinky: [-0.38, -0.2, -0.08] } },
  rifleMag: { off: [-0.01, -0.04, 0.0], along: [0.15, 0.2, -0.95], palm: [0.2, 0.97, 0.0], fingers: { Thumb: [-0.25, -0.1, 0.1], Index: [-0.3, -0.15, 0.08], Middle: [-0.28, -0.12, 0.03], Ring: [-0.26, -0.1, -0.03], Pinky: [-0.24, -0.1, -0.08] } },
};

function tuned(key) {
  const base = VINIL_FP_POSES[key];
  const t = typeof window !== 'undefined' && window.__vinilFpTune && window.__vinilFpTune[key];
  return t ? Object.assign({}, base, t) : base;
}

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
const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _T = new THREE.Vector3(), _Bn = new THREE.Vector3();
function solveArm(pack, side, tPos, tQuat, poleW) {
  const arm = pack.bones['Arm' + side], fore = pack.bones['Forearm' + side], hand = pack.bones['Hand' + side];
  if (!arm || !fore || !hand) return;
  arm.updateWorldMatrix(true, true);
  arm.getWorldPosition(_A); fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  const l1 = _A.distanceTo(_B), l2 = _B.distanceTo(_C);
  _T.copy(tPos);
  let d = _A.distanceTo(_T);
  const maxR = (l1 + l2) * 0.96;
  if (d > maxR) { // ombro chega mais perto: a manga é longa e sai da tela
    const shift = _v1.copy(_T).sub(_A).setLength(d - maxR);
    const wp = _v2.copy(_A).add(shift);
    arm.parent.worldToLocal(wp);
    arm.position.copy(wp);
    arm.updateWorldMatrix(false, true);
    arm.getWorldPosition(_A); fore.getWorldPosition(_B);
    d = maxR;
  }
  d = Math.max(d, Math.abs(l1 - l2) + 0.02);
  const dir = _v1.copy(_T).sub(_A).normalize();
  const pole = poleW ? _v2.copy(poleW) : _v2.copy(_B).sub(_A);
  pole.addScaledVector(dir, -pole.dot(dir));
  if (pole.lengthSq() < 1e-8) pole.set(0, -1, 0);
  pole.normalize();
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  _Bn.copy(_A).addScaledVector(dir, l1 * cosA).addScaledVector(pole, l1 * sinA);
  turnBone(arm, _v3.copy(_B).sub(_A), _v4.copy(_Bn).sub(_A).clone());
  fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  turnBone(fore, _v3.copy(_C).sub(_B), _v4.copy(_T).sub(_B).clone());
  if (tQuat) {
    fore.getWorldQuaternion(_q3);
    hand.quaternion.copy(_q3.invert().multiply(tQuat));
    hand.updateWorldMatrix(false, true);
  }
}

// Mão por base (espaço do grupo): along = punho→dedos, palm = pra onde a palma olha.
// Calibrado no GLB: Y local da mão ≈ punho→dedos e Z local ≈ normal da palma.
function basisQuat(out, along, palm) {
  const y = _v1.set(along[0], along[1], along[2]).normalize();
  const z = _v2.set(palm[0], palm[1], palm[2]);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = _v3.crossVectors(y, z).normalize();
  _m3.makeBasis(x, y, z);
  return out.setFromRotationMatrix(_m3);
}

export function createVinilFp() {
  const group = new THREE.Group();
  group.name = 'vinil-maos';
  group.userData.noCamo = true;
  let pack = null;
  const restHand = { R: new THREE.Matrix4(), L: new THREE.Matrix4() };
  const ready = preloadVinilFp().then((gltf) => {
    const scene = gltf.scene;
    scene.name = 'vinil-maos-glb';
    scene.position.set(0, 0, 0);
    scene.rotation.set(0, 0, 0);
    scene.scale.set(1, 1, 1);
    pack = remember(scene);
    group.add(scene);
    restAll(pack);
    // pose de descanso das mãos no espaço do grupo (= pegada da Pistolinha)
    group.updateWorldMatrix(true, true);
    _m1.copy(group.matrixWorld).invert();
    for (const s of ['R', 'L']) restHand[s].multiplyMatrices(_m1, pack.bones['Hand' + s].matrixWorld);
  }).catch(() => { pack = null; });

  const _tm = new THREE.Matrix4(), _tp = new THREE.Vector3(), _tq = new THREE.Quaternion(), _gq = new THREE.Quaternion();
  const _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _hp = new THREE.Vector3(), _hp2 = new THREE.Vector3();

  // mão na pose de descanso levada por uma matriz (espaço do grupo), depois IK
  function handVia(side, M) {
    _tm.multiplyMatrices(M, restHand[side]);
    _tm.decompose(_hp, _hq, _s1);
    return { p: _hp.clone(), q: _hq.clone() };
  }
  // mão por alvo explícito: o ponto é o centro da palma; o punho fica atrás
  function handAt(p, along, palm) {
    const q = basisQuat(new THREE.Quaternion(), along, palm);
    const y = new THREE.Vector3(along[0], along[1], along[2]).normalize();
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const wrist = new THREE.Vector3(p[0], p[1], p[2]).addScaledVector(y, -0.075).addScaledVector(z, -0.03);
    return { p: wrist, q };
  }
  const _pole = new THREE.Vector3();
  function place(side, h, sh, pole) {
    if (!h) return;
    if (sh) { const b = pack.bones['Arm' + side], r = pack.rest['Arm' + side]; b.position.set(r.p.x + sh[0], r.p.y + sh[1], r.p.z + sh[2]); }
    group.updateWorldMatrix(true, false);
    _tp.copy(h.p).applyMatrix4(group.matrixWorld);
    group.getWorldQuaternion(_gq);
    _tq.copy(_gq).multiply(h.q);
    if (pole) { group.getWorldQuaternion(_gq); _pole.set(pole[0], pole[1], pole[2]).applyQuaternion(_gq); }
    solveArm(pack, side, _tp, _tq, pole ? _pole : null);
  }
  function mixHand(a, b, t) {
    if (!a) return b; if (!b || t <= 0) return a; if (t >= 1) return b;
    return { p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t) };
  }
  function gripMove(rx, c) {
    const g = gripOf(rx, new THREE.Vector3(c[0], c[1], c[2]));
    return gripMatrix(new THREE.Matrix4(), g.c, g.up, g.front).multiply(_pistolGripInv);
  }
  // alvo da mão esquerda num pente (espaço do grupo = da arma)
  function magHand(mag, P) {
    if (!mag) return null;
    const bottom = new THREE.Vector3(0, -0.085, 0).applyQuaternion(mag.quaternion).multiply(mag.scale).add(mag.position);
    const o = P.off || [0, 0, 0];
    return handAt([bottom.x + o[0], bottom.y + o[1], bottom.z + o[2]], P.along, P.palm);
  }
  // peso da mão no pente durante a recarga (pente sai 0,16–0,26, some até 0,45, o novo sobe 0,45–0,72)
  function magWeight(k, mag) {
    if (!(k >= 0)) return { w: 0, away: 0 };
    const grab = ss(0.08, 0.17, k) * (1 - ss(0.22, 0.28, k));
    const away = ss(0.24, 0.32, k) * (1 - ss(0.38, 0.46, k));
    const insert = ss(0.38, 0.46, k) * (1 - ss(0.72, 0.82, k));
    return { w: Math.max(grab, insert) * (mag && mag.visible ? 1 : 0.6), away };
  }

  function posePistol(o) {
    const P = tuned('pistol'), M = tuned('pistolMag');
    const k = o.reload;
    const flex = Math.max(0, o.kick || 0);
    const seat = k >= 0 ? Math.sin(ss(0.56, 0.7, k) * Math.PI) : 0;
    setBone(pack, 'HandR', 0, 0, 0, flex * 0.55 + seat * 0.14, 0, -flex * 0.22);
    curlHand(pack, 'R', P.fingersR);
    const mw = magWeight(k, o.mag);
    const restL = handVia('L', _m2.identity());
    let L = restL;
    if (mw.w > 0 || mw.away > 0) {
      const onMag = magHand(o.mag, M);
      const low = { p: restL.p.clone().add(new THREE.Vector3(-0.08, -0.22, 0.06)), q: onMag ? onMag.q : restL.q };
      L = mixHand(restL, low, mw.away);
      if (onMag && mw.w > 0) L = mixHand(L, onMag, mw.w);
    }
    // ferrolho no fim: a mão esquerda passa por cima e puxa junto com o slide
    const rack = k >= 0 ? ss(0.8, 0.87, k) * (1 - ss(0.95, 1, k)) : 0;
    if (rack > 0) {
      const pull = o.slide ? Math.max(0, o.slide.position.z) : 0;
      const top = handAt([-0.02, 0.1, 0.02 + pull], [0.25, -0.2, -0.95], [0.55, -0.8, 0.1]);
      L = mixHand(L, top, rack);
    }
    if (L !== restL) place('L', L);
    curlHand(pack, 'L', mixFingers(P.fingersL, M.fingers, Math.max(mw.w, mw.away * 0.6, rack * 0.3)));
    if (!(k >= 0)) return { x: 0, y: 0, rx: 0, rz: 0 };
    // Sobe a pistola pro centro-direita. O tilt real continua, só não
    // empurra o pente pra fora da tela.
    const env = ss(0, 0.15, k) * (1 - ss(0.9, 1, k));
    return { x: -0.05 * env, y: 0.2 * env + seat * 0.032, rx: -0.12 * env, rz: -0.32 * env };
  }

  function poseLong(key, o) {
    const P = tuned(key);
    const R = handVia('R', gripMove(P.grip.rx, P.grip.c));
    let Rh = R, fR = P.fingersR;
    // sniper: a mão direita larga o cabo e vai no ferrolho (mesmo caminho da mão do modelo, que fica escondida)
    if (key === 'sniper' && o.boltHand && o.boltW > 0) {
      const B = P.bolt;
      const bp = o.boltHand.position;
      const on = handAt([bp.x + B.off[0], bp.y + B.off[1], bp.z + B.off[2]], B.along, B.palm);
      Rh = mixHand(R, on, o.boltW);
      fR = mixFingers(P.fingersR, B.fingers, o.boltW);
    }
    place('R', Rh, P.R && P.R.sh, P.R && P.R.pole);
    curlHand(pack, 'R', fR);
    if (o.kick) setBone(pack, 'HandR', 0, 0, 0, 0, 0, 0);
    let L = handAt(P.L.p, P.L.along, P.L.palm), fL = P.fingersL;
    if (key === 'rifle' && o.reload >= 0) {
      const M = tuned('rifleMag');
      const mw = magWeight(o.reload, o.mag);
      const onMag = magHand(o.mag, M);
      const low = { p: L.p.clone().add(new THREE.Vector3(-0.1, -0.25, 0.15)), q: onMag ? onMag.q : L.q };
      L = mixHand(L, low, mw.away);
      if (onMag && mw.w > 0) L = mixHand(L, onMag, mw.w);
      fL = mixFingers(fL, M.fingers, Math.max(mw.w, mw.away * 0.6));
    }
    place('L', L, P.L.sh, P.L.pole);
    curlHand(pack, 'L', fL);
    return null;
  }

  function poseKnife(o) {
    const P = tuned('knife');
    const piv = o.knifePiv, knife = o.knife;
    if (piv && knife) {
      piv.updateMatrix(); knife.updateMatrix();
      const kq = new THREE.Quaternion().copy(piv.quaternion).multiply(knife.quaternion);
      const c = new THREE.Vector3(0, 0, P.knifeC).applyQuaternion(knife.quaternion).multiplyScalar(knife.scale.x).applyQuaternion(piv.quaternion).add(piv.position);
      const up = new THREE.Vector3(0, 0, -1).applyQuaternion(kq);
      const front = new THREE.Vector3(0, -1, 0).applyQuaternion(kq);
      if (P.twist) front.applyAxisAngle(up, P.twist);
      const M = gripMatrix(new THREE.Matrix4(), c, up, front).multiply(_pistolGripInv);
      place('R', handVia('R', M));
    }
    curlHand(pack, 'R', P.fingersR);
    place('L', handAt(P.L.p, P.L.along, P.L.palm), P.L.sh, P.L.pole);
    curlHand(pack, 'L', P.fingersL);
    return null;
  }

  return {
    group,
    ready: () => !!pack,
    whenReady: ready,
    // o: { weapon: 'pistol'|'rifle'|'sniper'|'knife', reload (0..1 ou -1), mag, slide, kick, boltHand, boltW, knifePiv, knife }
    update(o) {
      if (!pack) return null;
      restAll(pack);
      const w = o.weapon || 'pistol';
      if (w === 'knife') return poseKnife(o);
      if (w === 'rifle' || w === 'sniper') return poseLong(w, o);
      return posePistol(o);
    },
    // compat: a pistola chamava pose(k, mag, slide, dt, kick)
    pose(k, mag, slide, dt, kick) { return this.update({ weapon: 'pistol', reload: k, mag, slide, kick }); },
    check() { // testes: algum osso com NaN?
      if (!pack) return { ready: false };
      let bad = 0;
      for (const b of Object.values(pack.bones)) { const e = b.matrixWorld.elements; for (let i = 0; i < 16; i++) if (!Number.isFinite(e[i])) { bad++; break; } }
      const rel = (n) => { const b = pack.bones[n]; if (!b) return null; group.updateWorldMatrix(true, true); const v = b.getWorldPosition(new THREE.Vector3()); group.worldToLocal(v); return v.toArray().map((x) => +x.toFixed(3)); };
      return { ready: true, bones: Object.keys(pack.bones).length, nan: bad, handL: rel('HandL'), handR: rel('HandR'), armL: rel('ArmL'), foreL: rel('ForearmL'), vis: group.visible, parent: group.parent && group.parent.name };
    },
  };
}

if (vinilDollOn()) preloadVinilFp();
