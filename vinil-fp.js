// Mãos esculpidas do vinil na primeira pessoa do Quartel. Só entra com ?boneco=vinil.
// A pistola continua sendo a Pistolinha Leitão que o jogo já anima.
// O GLB já nasce no espaço local dessa pistola: o grupo entra em (0,0,0).
import * as THREE from 'three';
import { vinilDollOn } from './vinil-doll.js';

const GLB_URL = new URL('./assets/docao-mixamo/maos-vinil-fp.glb', import.meta.url).href;

const _e = new THREE.Euler(0, 0, 0, 'XYZ');
const _eq = new THREE.Quaternion();

let loading = null;
let gltfCache = null;

function ss(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
}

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
    if (!o.isBone && !(o.name && /^(Root|Arm[LR]|Forearm[LR]|Hand[LR]|Thumb[LR])$/.test(o.name))) return;
    bones[o.name] = o;
    rest[o.name] = {
      x: o.position.x, y: o.position.y, z: o.position.z,
      q: o.quaternion.clone(),
    };
  });
  return { bones, rest };
}

function setBone(pack, name, dx, dy, dz, rx, ry, rz) {
  const b = pack.bones[name];
  const r = pack.rest[name];
  if (!b || !r) return;
  b.position.set(r.x + (dx || 0), r.y + (dy || 0), r.z + (dz || 0));
  if (rx || ry || rz) {
    _e.set(rx || 0, ry || 0, rz || 0);
    _eq.setFromEuler(_e);
    b.quaternion.copy(r.q).multiply(_eq);
  } else b.quaternion.copy(r.q);
}

function restAll(pack) {
  for (const name of Object.keys(pack.rest)) setBone(pack, name, 0, 0, 0, 0, 0, 0);
}

// Recarga no espaço do osso, em cima da pose de descanso.
// O pente de verdade sai pouco e some; a mão fica no poço enquanto ele
// volta, e só então sobe pro ferrolho — junto com o mesh do slide.
function leftReload(k, mag, slide) {
  const out = { arx: 0, arz: 0, frx: 0, hrx: 0, trx: 0, dx: 0, dy: 0, dz: 0 };
  if (!(k >= 0)) return out;
  // Desce até o pente cedo, enquanto ele ainda está visível, e sobe junto
  // quando o pente de verdade volta pro cabo.
  let magW = 0;
  if (k < 0.78) {
    const down = ss(0.08, 0.2, k);
    const up = ss(0.52, 0.74, k);
    magW = down * (1 - up);
    if (mag && mag.visible && k > 0.42) {
      const drop = Math.min(1, Math.max(0, (-0.14 - mag.position.y) / 0.2));
      magW = Math.max(magW, drop * (1 - ss(0.72, 0.82, k)));
    } else if (mag && !mag.visible && k > 0.2 && k < 0.5) magW = 1;
  }
  // O ferrolho de verdade corre perto do fim da recarga (≈0,84–0,98).
  const rack = ss(0.74, 0.86, k) * (1 - ss(0.94, 1, k));
  const pull = slide ? Math.max(0, slide.position.z) : 0;
  const wMag = magW * (1 - rack);
  const wRack = rack;
  out.arx = -1.13 * wMag + -0.29 * wRack;
  out.arz = -0.18 * wMag;
  out.frx = 1.42 * wMag + 0.43 * wRack;
  out.hrx = 0.5 * wMag + 0.35 * wRack;
  out.trx = 0.45 * wMag;
  out.dx = 0.02 * wMag + 0.06 * wRack;
  out.dy = 0.19 * wRack;
  out.dz = 0.02 * wMag + -0.04 * wRack + pull * 1.4 * wRack;
  return out;
}

export function createVinilFp() {
  const group = new THREE.Group();
  group.name = 'vinil-maos';
  group.userData.noCamo = true;
  let pack = null;
  const ready = preloadVinilFp().then((gltf) => {
    const scene = gltf.scene;
    scene.name = 'vinil-maos-glb';
    scene.position.set(0, 0, 0);
    scene.rotation.set(0, 0, 0);
    scene.scale.set(1, 1, 1);
    pack = remember(scene);
    group.add(scene);
    restAll(pack);
  }).catch(() => { pack = null; });

  return {
    group,
    ready: () => !!pack,
    whenReady: ready,
    pose(k, mag, slide, dt, kick) {
      if (!pack) return null;
      restAll(pack);
      const flex = Math.max(0, kick || 0);
      const seat = k >= 0 ? Math.sin(ss(0.56, 0.7, k) * Math.PI) : 0;
      setBone(pack, 'HandR', 0, 0, 0, flex * 0.55 + seat * 0.14, 0, -flex * 0.22);
      const L = leftReload(k, mag, slide);
      setBone(pack, 'ArmL', L.dx, L.dy, L.dz, L.arx, 0, L.arz);
      setBone(pack, 'ForearmL', 0, 0, 0, L.frx, 0, 0);
      setBone(pack, 'HandL', 0, 0, 0, L.hrx, 0, 0);
      setBone(pack, 'ThumbL', 0, 0, 0, L.trx, 0, 0);
      if (!(k >= 0)) return { x: 0, y: 0, rx: 0, rz: 0 };
      // Sobe a pistola pro centro-direita. O tilt real continua, só não
      // empurra o pente pra fora da tela.
      const env = ss(0, 0.15, k) * (1 - ss(0.9, 1, k));
      return {
        x: -0.05 * env,
        y: 0.2 * env + seat * 0.032,
        rx: -0.12 * env,
        rz: -0.32 * env,
      };
    },
  };
}

if (vinilDollOn()) preloadVinilFp();
