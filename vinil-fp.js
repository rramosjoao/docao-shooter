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
    // ferrolho: a mão vem pela direita com a palma pra baixo e fecha os dedos por cima da bolinha (antes a palma
    // aberta virava pra câmera e cobria a luneta inteira)
    bolt: { off: [0.02, -0.03, 0.0], along: [-0.6, 0.2, -0.75], palm: [-0.2, -0.9, 0.3], fingers: { Thumb: [0.3, 0.3, 0], Index: [0.7, 0.7, 0.05], Middle: [0.75, 0.7, 0], Ring: [0.8, 0.75, -0.05], Pinky: [0.85, 0.8, -0.1] } },
  },
  knife: {
    knifeC: 0.0, twist: 0,
    L: { p: [-0.42, -0.62, 0.05], along: [0.3, 0.9, -0.3], palm: [0.9, -0.1, 0.4] },
    fingersR: { Thumb: [0.2, 0.25, 0], Index: [0.25, 0.3, 0.06], Middle: [0.2, 0.2, 0.02], Ring: [0.22, 0.22, -0.02], Pinky: [0.25, 0.25, -0.06] },
    fingersL: { Thumb: [0.4, 0.4, 0], Index: [0.9, 0.9, 0.06], Middle: [0.92, 0.9, 0.02], Ring: [0.95, 0.9, -0.03], Pinky: [0.98, 0.9, -0.07] },
  },
  // recarga da pistola: a mão esquerda abre e segura o pente pela base, sem cobrir o rosa
  pistolMag: { off: [-0.005, -0.03, 0.01], along: [0.15, 0.2, -0.95], palm: [0.2, 0.97, 0.0], fingers: { Thumb: [-0.35, -0.2, 0.1], Index: [-0.45, -0.25, 0.08], Middle: [-0.42, -0.22, 0.03], Ring: [-0.4, -0.2, -0.03], Pinky: [-0.38, -0.2, -0.08] } },
  pistolRack: { p: [-0.03, 0.13, 0.02], along: [0.25, -0.2, -0.95], palm: [0.55, -0.8, 0.1], opt: { st: 0.2, fore: [0.45, 0.55, -0.7] } },
  rifleCh: { off: [-0.01, 0.06, 0.03], along: [0.85, -0.3, -0.4], palm: [0.3, -0.95, 0.1], fingers: { Thumb: [0.2, 0.2, 0], Index: [0.7, 0.8, 0.05], Middle: [0.75, 0.8, 0], Ring: [0.8, 0.8, -0.04], Pinky: [0.85, 0.8, -0.08] } },
  // recarga da pistola (quadro da arma, somado ao do jogo): fica no centro-baixo, inclinada pra boca do cabo
  // olhar pra mão esquerda, que vem de baixo/esquerda com braço curto (sem manga cruzando a tela)
  pistolReload: { x: -0.16, y: 0.18, rx: 0.45, rz: 0.0, seat: 0.02, release: 0.07 },
  // sniper: quadro da arma no ferrolho e na recarga (pequeno giro pra mostrar o ferrolho sem a mão cobrir a luneta)
  sniperBolt: { x: -0.06, y: -0.01, z: -0.2, rx: 0.06, rz: 0.15 },
  sniperReload: { x: -0.05, y: 0.0, z: -0.2, rx: 0.06, rz: 0.1 },
  // sniper: a mão esquerda pega a bala embaixo/à direita e empurra pela janela do ferrolho aberto
  sniperFeed: { off: [0.02, -0.03, 0.01], along: [0.3, 0.5, -0.8], palm: [0.1, 0.9, 0.3], fingers: { Thumb: [0.35, 0.3, 0.05], Index: [0.55, 0.6, 0.05], Middle: [0.9, 0.9, 0], Ring: [0.95, 0.9, -0.04], Pinky: [1.0, 0.9, -0.08] } },
  rifleMag: { off: [-0.01, -0.04, 0.0], along: [0.15, 0.2, -0.95], palm: [0.2, 0.97, 0.0], fingers: { Thumb: [-0.25, -0.1, 0.1], Index: [-0.3, -0.15, 0.08], Middle: [-0.28, -0.12, 0.03], Ring: [-0.26, -0.1, -0.03], Pinky: [-0.24, -0.1, -0.08] } },
};

// ombros (espaço da câmera da 1ª pessoa): longe da tela, a manga sai pela borda de baixo
export const SHOULDER = { R: [0.32, -0.95, -0.12], L: [-0.3, -0.95, -0.12] };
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
const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _T = new THREE.Vector3(), _Bn = new THREE.Vector3();
const _E = new THREE.Vector3(), _R = new THREE.Vector3(), _fd = new THREE.Vector3(), _ax = new THREE.Vector3(), _tw = new THREE.Quaternion();
// Ombro preso num ponto fixo atrás/abaixo da câmera (S, mundo). O cotovelo sai de forma que o antebraço
// siga quase a direção da mão (punho reto, sem quebrar pra trás), o osso Arm fica entre o cotovelo e S
// e a manga extra cobre o resto até S, fora da tela: o corte da manga nunca aparece.
// O giro da mão em volta do antebraço vai quase todo pro antebraço (como rádio/ulna), então o punho
// só dobra e nunca torce 180°.
function solveArm(pack, side, tPos, tQuat, S, straight, foreW) {
  const arm = pack.bones['Arm' + side], fore = pack.bones['Forearm' + side], hand = pack.bones['Hand' + side];
  if (!arm || !fore || !hand) return;
  arm.updateWorldMatrix(true, true);
  arm.getWorldPosition(_A); fore.getWorldPosition(_B); hand.getWorldPosition(_C);
  const l1 = _A.distanceTo(_B), l2 = _B.distanceTo(_C);
  _T.copy(tPos);
  // direção do antebraço: mistura do eixo da mão (Y local) com a linha ombro→punho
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
  } else { // alvo muito perto do ombro: IK clássico com o ombro em S e o cotovelo puxado pra E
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
    // giro (twist) da mão em volta do antebraço: 85% vai pro antebraço
    fore.getWorldQuaternion(_q3);
    _q2.copy(_q3).invert().multiply(tQuat); // mão relativa ao antebraço
    hand.getWorldPosition(_C); fore.getWorldPosition(_B);
    _ax.copy(_C).sub(_B).normalize().applyQuaternion(_q1.copy(_q3).invert()); // eixo do antebraço no local dele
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
    // manga extra (cilindro sem skin) com o material da manga do GLB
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
  // ombro de cada lado no espaço da câmera da 1ª pessoa (abaixo da tela e um pouco atrás do olho)
  const _S = new THREE.Vector3(), _Sg = new THREE.Vector3(), _Rg = new THREE.Vector3(), _Eg = new THREE.Vector3();
  let cam = null;
  function shoulderWorld(side, out) {
    const s = SHOULDER[side];
    out.set(s[0], s[1], s[2]);
    if (cam) { cam.updateWorldMatrix(true, false); out.applyMatrix4(cam.matrixWorld); }
    return out;
  }
  const _fw = new THREE.Vector3();
  // opt: { st: quanto o antebraço segue o eixo da mão (0..1), fore: direção cotovelo→punho no espaço da arma }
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
    // manga extra: do começo do osso Arm (por dentro da manga) até o ombro, fora da tela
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
  function bendHand(side, rx, ry, rz) {
    if (!rx && !ry && !rz) return;
    const h = pack.bones['Hand' + side];
    _e.set(rx || 0, ry || 0, rz || 0); _eq.setFromEuler(_e);
    h.quaternion.multiply(_eq); h.updateWorldMatrix(false, true);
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
    const P = VINIL_FP_POSES.pistol, M = VINIL_FP_POSES.pistolMag, PR = VINIL_FP_POSES.pistolReload;
    const k = o.reload, rel = k >= 0;
    // tiro: as duas mãos ficam presas no cabo e sobem junto com a arma (o coice é do grupo da arma);
    // antes o punho dobrava sozinho e a mão descolava do cabo a cada tiro
    place('R', handVia('R', _m2.identity()), P.optR);
    curlHand(pack, 'R', P.fingersR);
    const mw = magWeight(k, o.mag);
    const restL = handVia('L', _m2.identity());
    let L = restL;
    if (mw.w > 0 || mw.away > 0) {
      const onMag = magHand(o.mag, M);
      const low = { p: restL.p.clone().add(new THREE.Vector3(-0.06, -0.2, 0.04)), q: onMag ? onMag.q : restL.q };
      L = mixHand(restL, low, mw.away);
      if (onMag && mw.w > 0) L = mixHand(L, onMag, mw.w);
    }
    place('L', L, P.optL);
    curlHand(pack, 'L', mixFingers(P.fingersL, M.fingers, Math.max(mw.w, mw.away * 0.6)));
    if (!rel) return { x: 0, y: 0, rx: 0, rz: 0 };
    // ferrolho travado atrás (pente vazio) e solto pelo polegar direito no fim: sem a mão esquerda
    // passar por cima da arma (era isso que jogava a manga vermelha pela tela toda)
    if (o.slide) o.slide.position.z = 0.075 * ss(0.04, 0.1, k) * (1 - ss(0.79, 0.815, k));
    const env = ss(0, 0.16, k) * (1 - ss(0.86, 1, k));
    const seat = Math.sin(ss(0.68, 0.76, k) * Math.PI); // tapinha do pente encaixando
    const snap = Math.sin(ss(0.79, 0.87, k) * Math.PI); // ferrolho batendo pra frente
    return { x: PR.x * env, y: PR.y * env + seat * PR.seat * 0.5 + snap * 0.01, rx: PR.rx * env + seat * PR.seat + snap * PR.release, rz: PR.rz * env };
  }

  function poseLong(key, o) {
    const P = VINIL_FP_POSES[key];
    const R = handVia('R', gripMove(P.grip.rx, P.grip.c));
    let Rh = R, fR = P.fingersR;
    // sniper: a mão direita larga o cabo e vai no ferrolho (mesmo caminho da mão do modelo, que fica escondida)
    const gun = group.parent;
    const boltPart = gun && gun.userData.boltPart;
    // recarga da sniper: a mão direita só vai no ferrolho pra abrir (início) e fechar (fim); no meio volta pro
    // cabo e deixa a janela livre pra mão esquerda pôr as balas (antes ficava em cima da janela a recarga toda)
    let boltW = o.boltW || 0;
    if (key === 'sniper' && o.reload >= 0) { const k = o.reload; boltW = Math.min(1, ss(0.01, 0.08, k) * (1 - ss(0.27, 0.35, k)) + ss(0.7, 0.78, k) * (1 - ss(0.93, 0.99, k))); }
    if (key === 'sniper' && boltPart && boltW > 0) {
      const B = P.bolt;
      // bolinha vermelha do ferrolho (espaço da arma = do grupo): a mão vai nela, não na mão antiga do modelo
      boltPart.updateMatrix();
      const bp = _v4.set(gun.userData.knobX || 0.1, 0, 0).applyMatrix4(boltPart.matrix);
      const on = handAt([bp.x + B.off[0], bp.y + B.off[1], bp.z + B.off[2]], B.along, B.palm);
      Rh = mixHand(R, on, boltW);
      fR = mixFingers(P.fingersR, B.fingers, boltW);
    }
    place('R', Rh, P.optR);
    curlHand(pack, 'R', fR);
    let L = handAt(P.L.p, P.L.along, P.L.palm), fL = P.fingersL, optL = P.optL;
    if (key === 'rifle' && o.reload >= 0) {
      const M = VINIL_FP_POSES.rifleMag;
      const mw = magWeight(o.reload, o.mag);
      const onMag = magHand(o.mag, M);
      const low = { p: L.p.clone().add(new THREE.Vector3(-0.1, -0.25, 0.15)), q: onMag ? onMag.q : L.q };
      L = mixHand(L, low, mw.away);
      if (onMag && mw.w > 0) L = mixHand(L, onMag, mw.w);
      fL = mixFingers(fL, M.fingers, Math.max(mw.w, mw.away * 0.6));
      // alavanca de manejo (lado direito, atrás): a mão esquerda passa por cima e puxa junto
      const C = VINIL_FP_POSES.rifleCh;
      const rack = ss(0.76, 0.84, o.reload) * (1 - ss(0.95, 1, o.reload));
      if (rack > 0 && o.ch) {
        const cp = o.ch.position;
        const on = handAt([cp.x + C.off[0], cp.y + C.off[1], cp.z + C.off[2]], C.along, C.palm);
        L = mixHand(L, on, rack);
        fL = mixFingers(fL, C.fingers, rack);
        optL = mixOpt(optL, C.opt, rack);
      }
    }
    let frame = null;
    if (key === 'sniper') {
      const k = o.reload;
      if (k >= 0) {
        const F = VINIL_FP_POSES.sniperFeed, rest = gun && gun.userData.boltRest;
        // mesmas balas do jogo (0,28–0,66): a mão vai do guarda-mão até embaixo da janela e empurra cada bala
        const feed = ss(0.17, 0.27, k) * (1 - ss(0.68, 0.78, k));
        if (rest && feed > 0) {
          let a = 0;
          for (const c of [0.4, 0.53, 0.66]) {
            if (k >= c - 0.13 && k < c + 0.002) { const u = (k - (c - 0.13)) / 0.13; a = c === 0.4 ? ss(0.08, 1, u) : (u < 0.22 ? 1 - ss(0, 0.22, u) : ss(0.22, 1, u)); }
          }
          if (k >= 0.662) a = 1;
          const px = rest.x + 0.085 - 0.14 * a + F.off[0], py = rest.y - 0.07 + 0.09 * a + F.off[1], pz = rest.z + 0.04 - 0.06 * a + F.off[2];
          L = mixHand(L, handAt([px, py, pz], F.along, F.palm), feed);
          fL = mixFingers(fL, F.fingers, feed);
          optL = mixOpt(optL, { st: 0.45 }, feed);
        }
        const SR = VINIL_FP_POSES.sniperReload, env = ss(0, 0.14, k) * (1 - ss(0.86, 1, k));
        frame = { x: SR.x * env, y: SR.y * env, z: (SR.z || 0) * env, rx: SR.rx * env, rz: SR.rz * env };
      } else if (o.boltW > 0) {
        const SB = VINIL_FP_POSES.sniperBolt, w = o.boltW;
        frame = { x: SB.x * w, y: SB.y * w, z: (SB.z || 0) * w, rx: SB.rx * w, rz: SB.rz * w };
      }
    }
    place('L', L, optL);
    curlHand(pack, 'L', fL);
    return frame;
  }

  function poseKnife(o) {
    const P = VINIL_FP_POSES.knife;
    const piv = o.knifePiv, knife = o.knife;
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
    // o: { weapon: 'pistol'|'rifle'|'sniper'|'knife', reload (0..1 ou -1), mag, slide, kick, boltHand, boltW, knifePiv, knife }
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
