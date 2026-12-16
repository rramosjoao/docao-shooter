// Boneco de vinil (teste). Malha do TRELLIS, com esqueleto por cima: a pele dobra, não é cortada.
// Liga com ?boneco=vinil na URL. Não entra nas skins e não troca o Docão padrão (makeDocao).
// O GLB não traz ossos. O rig daqui coloca quadril, coluna, cabeça, braços e pernas e pinta
// os pesos na malha. No Quartel, o mesmo passo das pernas do Docão (idle / andar / dança)
// mexe nesses ossos: perna e braço balançam, cotovelo e joelho dobram um pouco.
import * as THREE from 'three';
import { attachVinilFace, coverVinilFace, vinilFaceName, applyVinilFace } from './vinil-face.js';

const FLAG = (() => {
  try { return new URLSearchParams(location.search).get('boneco') === 'vinil'; }
  catch (e) { return false; }
})();
export const vinilDollOn = () => FLAG;

const GLB_URL = new URL('./assets/docao-neutro/docao-neutro.glb', import.meta.url).href;
const PACK_URL = new URL('./assets/docao-neutro/mochila.glb', import.meta.url).href;
// Topo do crânio do Docão procedural (HEAD.y1), sem orelha e sem tufinho.
// Medido no modelo padrão: o crânio chega em y = 2,04 com o grupo na origem; orelha e tufinho passam disso.
// O vinil usava a caixa inteira em 2,28 e ficava mais alto e mais largo. A escala é uniforme.
export const VINIL_HEAD_TOP = 2.04;
const VINIL_OLD_TOP = 2.28;
export const vinilFitK = () => VINIL_HEAD_TOP / VINIL_OLD_TOP;
// Olho medido no modelo depois do fit. 1,62 é o fallback até o GLB carregar.
let _eyeY = 1.62;
export const vinilEyeY = () => _eyeY;
// A folha olha para +Z, igual ao Docão procedural (a câmera do Quartel soma π no yaw).
// Conferido no GLB: câmera em +Z vê a cara e o "C!"; em −Z vê a mochila.
const FACE_Y = 0;
// Este export (trimesh) já casa com o glTF: inverter o V estraga a textura. Não inverter.

// Juntas no espaço do GLB neutro (pés y ≈ −0,5, cabeça y ≈ 0,5, cara em +Z).
// Pose A: os braços saem do ombro e as mãos ficam na altura da barra da camisa.
const J = {
  hips: [0, -0.22, 0.0],
  spine: [0, -0.02, 0.0],
  head: [0, 0.16, 0.02],
  headTip: [0, 0.48, 0.0],
  shoulderL: [-0.22, 0.02, 0.02],
  elbowL: [-0.36, -0.08, 0.0],
  handL: [-0.46, -0.17, -0.01],
  shoulderR: [0.22, 0.02, 0.02],
  elbowR: [0.36, -0.08, 0.0],
  handR: [0.46, -0.17, -0.01],
  hipL: [-0.10, -0.28, 0.02],
  kneeL: [-0.11, -0.38, 0.02],
  footL: [-0.11, -0.49, 0.03],
  hipR: [0.10, -0.28, 0.02],
  kneeR: [0.11, -0.38, 0.02],
  footR: [0.11, -0.49, 0.03],
};
// A pose A deixa o braço ~40° abaixo da horizontal. Este giro em Z desce a mão ao lado do short.
const ARM_HANG = 0.5;

export function makeVinilDoll() {
  const g = new THREE.Group();
  g.name = 'docao-vinil';
  // Braços e pernas de mentira: o Quartel e a dança já giram esses grupos.
  // O esqueleto copia a rotação no frame em que o boneco é desenhado.
  // Índice 0 = direito do boneco (−X, de frente pra +Z), igual ao makeDocao.
  const arm = () => new THREE.Group();
  const leg = () => { const l = new THREE.Group(); l.position.y = 0.4; return l; };
  const model = {
    group: g,
    arms: [arm(), arm()],
    legs: [leg(), leg()],
    head: new THREE.Group(),
    guns: [],
    rigid: true,
    rigged: false,
    vinil: true,
  };
  g.userData.vinil = true;
  g.userData.ready = false;
  g.userData.rigged = false;
  load(model);
  return model;
}

function load(model) {
  const g = model.group;
  import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    loader.load(GLB_URL, (gltf) => {
      const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!root) { console.warn('Boneco de vinil: GLB sem cena'); return; }
      root.name = 'docao-vinil-mesh';
      root.rotation.y = FACE_Y;
      let mesh = null;
      root.traverse((o) => {
        if (!o.isMesh || mesh) return;
        const geo = o.geometry;
        if (geo && !geo.attributes.normal) geo.computeVertexNormals();
        const src = o.material;
        const map = src && src.map ? src.map : null;
        let faceMap = map;
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.flipY = false;
          map.needsUpdate = true;
          try { faceMap = coverVinilFace(map, geo) || map; } catch (e) { faceMap = map; }
          model._albedo = faceMap;
        }
        // Lambert, igual ao resto da fazenda: o PBR do glTF vem metálico (sem metallicFactor)
        // e a textura some sem mapa de ambiente. A cor é a da folha. O V não inverte.
        // FrontSide: DoubleSide faz o Safari desenhar o verso sem skin, uma segunda cópia rígida em cima.
        o.material = new THREE.MeshLambertMaterial({ map: faceMap, color: 0xffffff, side: THREE.FrontSide });
        if (src && src.dispose) src.dispose();
        o.castShadow = false;
        mesh = o;
      });
      if (mesh) {
        try { rigMesh(mesh, model); }
        catch (err) {
          console.warn('Boneco de vinil: esqueleto falhou, o boneco fica rígido', err);
          model.rigid = true; model.rigged = false; g.userData.rigged = false;
          mesh.castShadow = true;
        }
      }
      // A malha do GLB é rígida. O corpo visível é só a SkinnedMesh; a original sai da cena
      // (senão as duas ocupam o mesmo lugar: 4 membros andando e z-fighting parado).
      dropRigidBody(root);
      fit(root);
      g.add(root);
      if (model._rig) {
        attachBackpack(model._rig.spine);
        try { model._face = attachVinilFace(model._rig.head, model._albedo); }
        catch (e) { console.warn('Boneco de vinil: rosto em decal falhou', e); }
      }
      logBodyMeshes(g);
      g.userData.ready = true;
    }, undefined, (err) => { console.warn('Boneco de vinil: falha ao carregar o GLB', err); });
  }).catch((err) => { console.warn('Boneco de vinil: falha ao abrir o carregador', err); });
}

function dropRigidBody(root) {
  let skinned = false;
  root.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
  if (!skinned) return;
  const drop = [];
  root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) drop.push(o); });
  for (const o of drop) {
    o.visible = false;
    o.castShadow = false;
    if (o.parent) o.parent.remove(o);
  }
}
function logBodyMeshes(root) {
  let body = 0;
  const extra = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (o.isSkinnedMesh) body++;
    else extra.push(o.name || o.type);
  });
  console.log('Boneco de vinil: malhas visíveis do corpo', body, extra.length ? 'além do corpo: ' + extra.join(', ') : '');
}
function measureCrown(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const midX = (box.min.x + box.max.x) * 0.5;
  const half = Math.max(0.05, (box.max.x - box.min.x) * 0.12);
  let crown = -Infinity;
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i);
      o.localToWorld(v);
      if (Math.abs(v.x - midX) <= half && v.y > crown) crown = v.y;
    }
  });
  if (!(crown > box.min.y)) crown = box.max.y;
  return { minY: box.min.y, crown, midX, midZ: (box.min.z + box.max.z) * 0.5 };
}
function fit(root) {
  root.scale.setScalar(1);
  root.position.set(0, 0, 0);
  let m = measureCrown(root);
  const h = (m.crown - m.minY) || 1;
  root.scale.setScalar(VINIL_HEAD_TOP / h);
  m = measureCrown(root);
  root.position.x -= m.midX;
  root.position.z -= m.midZ;
  root.position.y -= m.minY;
  _eyeY = measureEyeY(root);
}
function measureEyeY(root) {
  root.updateMatrixWorld(true);
  let best = -Infinity, eye = _eyeY;
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.geometry) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i);
      const ly = v.y;
      if (ly < 0.24 || ly > 0.40) continue;
      o.localToWorld(v);
      if (v.z > best) { best = v.z; eye = v.y; }
    }
  });
  return eye;
}
function lambertOf(src) {
  const map = src && src.map ? src.map : null;
  if (map) { map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.needsUpdate = true; }
  return new THREE.MeshLambertMaterial({ map, color: 0xffffff, side: THREE.DoubleSide });
}
function attachBackpack(spine) {
  import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    new GLTFLoader().load(PACK_URL, (gltf) => {
      const obj = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!obj) return;
      obj.name = 'mochila';
      obj.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry && !o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        const src = o.material;
        o.material = lambertOf(src);
        if (src && src.dispose) src.dispose();
        o.castShadow = true;
        o.frustumCulled = false;
        o.name = 'mochila';
      });
      // O GLB da mochila tem ~1 m de lado. No osso, a unidade é a do corpo (também ~1 m).
      obj.scale.setScalar(0.36);
      obj.position.set(0, -0.02, -0.20);
      obj.rotation.set(0, Math.PI, 0);
      spine.add(obj);
    }, undefined, (err) => { console.warn('Boneco de vinil: mochila falhou', err); });
  });
}

// ---------- esqueleto ----------
// Ossos que recebem peso, na ordem do Skeleton. As pontas (mão, pé, topo) só dão o comprimento.
function makeBone(name, parent, joint, parentJoint) {
  const b = new THREE.Bone();
  b.name = name;
  if (parent && parentJoint) b.position.set(joint[0] - parentJoint[0], joint[1] - parentJoint[1], joint[2] - parentJoint[2]);
  else b.position.set(joint[0], joint[1], joint[2]);
  if (parent) parent.add(b);
  return b;
}

function buildSkeleton() {
  const hips = makeBone('hips', null, J.hips, null);
  const spine = makeBone('spine', hips, J.spine, J.hips);
  const head = makeBone('head', spine, J.head, J.spine);
  const headTip = makeBone('headTip', head, J.headTip, J.head);
  const upperArmL = makeBone('upperArmL', spine, J.shoulderL, J.spine);
  const lowerArmL = makeBone('lowerArmL', upperArmL, J.elbowL, J.shoulderL);
  const handL = makeBone('handL', lowerArmL, J.handL, J.elbowL);
  const upperArmR = makeBone('upperArmR', spine, J.shoulderR, J.spine);
  const lowerArmR = makeBone('lowerArmR', upperArmR, J.elbowR, J.shoulderR);
  const handR = makeBone('handR', lowerArmR, J.handR, J.elbowR);
  const upperLegL = makeBone('upperLegL', hips, J.hipL, J.hips);
  const lowerLegL = makeBone('lowerLegL', upperLegL, J.kneeL, J.hipL);
  const footL = makeBone('footL', lowerLegL, J.footL, J.kneeL);
  const upperLegR = makeBone('upperLegR', hips, J.hipR, J.hips);
  const lowerLegR = makeBone('lowerLegR', upperLegR, J.kneeR, J.hipR);
  const footR = makeBone('footR', lowerLegR, J.footR, J.kneeR);
  const bones = [hips, spine, head, headTip, upperArmL, lowerArmL, handL, upperArmR, lowerArmR, handR, upperLegL, lowerLegL, footL, upperLegR, lowerLegR, footR];
  return { hips, spine, head, upperArmL, lowerArmL, upperArmR, lowerArmR, upperLegL, lowerLegL, upperLegR, lowerLegR, bones };
}

function rigMesh(mesh, model) {
  const geo = mesh.geometry;
  if (!geo || !geo.attributes.position || !geo.index) throw new Error('malha sem posição ou índice');
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const rig = buildSkeleton();
  paintWeights(geo, albedoOf(mesh.material && mesh.material.map));
  const skinned = new THREE.SkinnedMesh(geo, mesh.material);
  skinned.name = mesh.name || 'docao-vinil-skin';
  skinned.castShadow = true;
  skinned.frustumCulled = false; // o braço sai um pouco da caixa parada; não cortar o boneco no meio do passo
  skinned.position.copy(mesh.position);
  skinned.quaternion.copy(mesh.quaternion);
  skinned.scale.copy(mesh.scale);
  skinned.add(rig.hips);
  const skeleton = new THREE.Skeleton(rig.bones);
  skinned.bind(skeleton);
  rig.skeleton = skeleton;
  if (geo.boundingSphere) geo.boundingSphere.radius *= 1.25;
  const parent = mesh.parent;
  if (parent) { parent.add(skinned); parent.remove(mesh); }
  skinned.onBeforeRender = () => {
    if (!model._face) return;
    const name = model.group.userData.faceLock || model.faceLock || vinilFaceName();
    applyVinilFace(model._face, name);
    model.faceName = name;
    model.group.userData.face = name;
  };
  model.tickVinil = (dt) => tickVinil(model, rig, dt);
  model.rigid = false;
  model.rigged = true;
  model.group.userData.rigged = true;
  model._rig = rig;
}

// Braço parado: ou zerado (ainda não dançou) ou o idle do poseVictory (0,05 / z ±0,22).
function armsAtRest(armR, armL) {
  const zero = (r) => Math.abs(r.x) < 0.08 && Math.abs(r.y) < 0.08 && Math.abs(r.z) < 0.08;
  const idle = (r, z) => Math.abs(r.x - 0.05) < 0.08 && Math.abs(r.y) < 0.08 && Math.abs(r.z - z) < 0.08;
  return (zero(armR) && zero(armL)) || (idle(armR, -0.22) && idle(armL, 0.22));
}

// Copia o que o jogo já faz no Docão (grupos de braço, perna e cabeça) para os ossos.
// Andando: pernas vêm do Quartel; o braço vai ao contrário, com um pouco de cotovelo e joelho.
// Dançando: a pose da vitória gira os mesmos grupos; aqui eles viram o ombro, o quadril e a cabeça.
function tickVinil(model, rig, dt) {
  poseVinil(model, rig, dt);
  rig.hips.updateMatrixWorld(true);
  if (rig.skeleton) rig.skeleton.update();
}
function poseVinil(model, rig, dt) {
  const legR = model.legs[0] && model.legs[0].rotation;
  const legL = model.legs[1] && model.legs[1].rotation;
  const armR = model.arms[0] && model.arms[0].rotation;
  const armL = model.arms[1] && model.arms[1].rotation;
  if (!legR || !legL || !armR || !armL) return;
  const dance = !!model._qDance || !armsAtRest(armR, armL);
  rig.hips.rotation.set(0, 0, 0);
  if (dance) {
    rig.spine.rotation.set(0, 0, 0);
    // A dança do Docão abre o braço até a horizontal. No vinil contínuo isso rasga a manga;
    // o gesto fica, com cerca de um quinto do ângulo.
    const s = 0.22;
    // A cara é uma casca só com o pescoço: girar a cabeça abre a bochecha. O corpo inteiro já inclina na dança.
    rig.head.rotation.set(0, 0, 0);
    rig.upperArmR.rotation.set(armR.x * s, armR.y * s, armR.z * s - ARM_HANG);
    rig.upperArmL.rotation.set(armL.x * s, armL.y * s, armL.z * s + ARM_HANG);
    rig.lowerArmR.rotation.set(0, 0, 0);
    rig.lowerArmL.rotation.set(0, 0, 0);
    rig.upperLegR.rotation.set(legR.x * s, legR.y * s, legR.z * s);
    rig.upperLegL.rotation.set(legL.x * s, legL.y * s, legL.z * s);
    rig.lowerLegR.rotation.set(0, 0, 0);
    rig.lowerLegL.rotation.set(0, 0, 0);
    return;
  }
  const t = (typeof performance !== 'undefined' ? performance.now() : 0) * 0.001;
  rig.spine.rotation.set(Math.sin(t * 1.7) * 0.018, 0, 0); // respiração curta parado; some no meio do passo largo
  const moving = Math.min(1, (Math.abs(legR.x) + Math.abs(legL.x)) / 0.35);
  rig.spine.rotation.x *= (1 - moving);
  rig.head.rotation.set(0, 0, 0);
  // O Quartel manda até 0,6 rad nas pernas soltas do Docão. No vinil isso abre a manga:
  // o giro fica um pouco menor, ainda dá pra ver o passo, e a superfície não rasga.
  // O passo do Quartel chega todo frame. Aqui a perna alcança esse alvo com o delta,
  // em vez de copiar o ângulo cru (que pulava quando a velocidade oscilava).
  const step = Math.max(0, Math.min(0.05, dt || 0.016));
  const blend = 1 - Math.exp(-14 * step);
  const anim = model._anim || (model._anim = { rx: 0, lx: 0 });
  anim.rx += (legR.x - anim.rx) * blend;
  anim.lx += (legL.x - anim.lx) * blend;
  const rx = anim.rx * 0.5, lx = anim.lx * 0.5;
  rig.upperLegR.rotation.set(rx, 0, 0);
  rig.upperLegL.rotation.set(lx, 0, 0);
  // Joelho dobra quando a coxa vai pra frente (rotation.x < 0 leva o pé pra +Z, a cara).
  rig.lowerLegR.rotation.set(Math.max(0, -rx) * 0.55, 0, 0);
  rig.lowerLegL.rotation.set(Math.max(0, -lx) * 0.55, 0, 0);
  // Braço contrário da perna do mesmo lado. rotation.x > 0 manda o membro pra trás (−Z).
  const ar = -rx * 0.85, al = -lx * 0.85;
  // Z desce o braço da pose A. X é o balanço do passo, para a frente e para trás.
  rig.upperArmR.rotation.set(ar, 0, -ARM_HANG);
  rig.upperArmL.rotation.set(al, 0, ARM_HANG);
  // Cotovelo só um pouco, quando o braço vai pra trás. Dobrar demais esmaga o vinil.
  rig.lowerArmR.rotation.set(Math.max(0, ar) * 0.4, 0, 0);
  rig.lowerArmL.rotation.set(Math.max(0, al) * 0.4, 0, 0);
}

// ---------- pesos ----------
// Tronco e mochila: a fatia horizontal inteira usa o mesmo osso (quadril ou coluna, conforme a altura).
// Assim a mochila não descola das costas quando o braço balança. Braço e perna só pesam na própria
// região; a axila e o ombro misturam com a coluna pra não abrir um rasgo no vinil.
function ss(a, b, x) {
  const t = (x - a) / ((b - a) || 1e-6);
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return u * u * (3 - 2 * u);
}
// Índice no Skeleton dos ossos que recebem peso (as pontas ficam de fora).
const W_INDEX = { hips: 0, spine: 1, head: 2, upperArmL: 4, lowerArmL: 5, upperArmR: 7, lowerArmR: 8, upperLegL: 10, lowerLegL: 11, upperLegR: 13, lowerLegR: 14 };
const W_KEYS = Object.keys(W_INDEX);

function blankWeights() {
  return { hips: 0, spine: 0, head: 0, upperArmL: 0, lowerArmL: 0, upperArmR: 0, lowerArmR: 0, upperLegL: 0, lowerLegL: 0, upperLegR: 0, lowerLegR: 0 };
}
function putTorso(w, y) {
  const hipK = 1 - ss(-0.20, 0.00, y);
  w.hips += hipK; w.spine += 1 - hipK;
}
function putArm(w, x, y, amount) {
  if (amount <= 0) return;
  const lower = ss(-0.02, -0.14, y);
  const up = x < 0 ? 'upperArmL' : 'upperArmR';
  const lo = x < 0 ? 'lowerArmL' : 'lowerArmR';
  w[up] += amount * (1 - lower);
  w[lo] += amount * lower;
}
function putLeg(w, x, y, amount) {
  if (amount <= 0) return;
  const lower = ss(-0.34, -0.44, y);
  const up = x < 0 ? 'upperLegL' : 'upperLegR';
  const lo = x < 0 ? 'lowerLegL' : 'lowerLegR';
  w[up] += amount * (1 - lower);
  w[lo] += amount * lower;
}

// O braço nasce grudado no tronco. O peso muda devagar: mão no osso, peito na coluna.
// Um corte seco estica o triângulo e o vinil parece rasgado.
function armAmount(x, y, z) {
  if (y > 0.10 || y < -0.42 || z < -0.06) return 0;
  const radial = Math.hypot(Math.abs(x) - 0.31, z - 0.09);
  const near = 1 - ss(0.10, 0.26, radial);
  const along = ss(0.04, -0.20, y);
  let k = near * (0.1 + 0.9 * along);
  // Fecha a mão num peso só, entrando aos poucos a partir do punho.
  if (radial < 0.18) k += (1 - k) * ss(-0.12, -0.24, y);
  return k > 1 ? 1 : k;
}
function legAmount(x, y, z) {
  if (y > -0.28 || z < -0.06 || Math.abs(x) > 0.32) return 0;
  const along = ss(-0.28, -0.42, y);
  const side = ss(0.015, 0.07, Math.abs(x));
  const foot = ss(-0.38, -0.46, y); // o sapato inteiro, borda de dentro inclusive
  return along * (side + (1 - side) * foot);
}
function regionWeights(x, y, z, tone) {
  const ax = Math.abs(x);
  const w = blankWeights();
  // Cabeça e focinho. A camisa vermelha não entra, mesmo se a coordenada subir.
  if ((y > 0.14 || (z > 0.14 && ax < 0.20 && y > 0.04)) && tone !== 'shirt') { w.head = 1; return w; }
  // Braço só fora do tronco. A pose A afasta a manga, então o peito fica na coluna.
  let arm = 0;
  if (y < 0.08 && y > -0.28 && ax > 0.16 && z > -0.16) {
    arm = ss(0.16, 0.30, ax);
    if (ax > 0.36) arm = 1;
  }
  if (tone === 'shirt' && ax < 0.24) arm *= ss(0.18, 0.30, ax);
  let leg = 0;
  if (y < -0.26 && ax < 0.28 && z > -0.16 && tone !== 'shirt') leg = ss(-0.24, -0.36, y);
  const s = arm + leg;
  if (s > 1) { arm /= s; leg /= s; }
  const torso = 1 - arm - leg;
  putTorso(w, y);
  w.hips *= torso; w.spine *= torso;
  putArm(w, x, y, arm);
  putLeg(w, x, y, leg);
  return w;
}


function albedoOf(map) {
  try {
    const img = map && map.image;
    if (!img || !img.width || typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height);
    return { data: im.data, w: c.width, h: c.height };
  } catch (e) { return null; }
}
function sampleAlbedo(al, u, v) {
  const x = Math.max(0, Math.min(al.w - 1, (u * al.w) | 0));
  const y = Math.max(0, Math.min(al.h - 1, ((1 - v) * al.h) | 0));
  const i = (y * al.w + x) * 4;
  return [al.data[i], al.data[i + 1], al.data[i + 2]];
}
function toneOf(r, g, b) {
  // Mochila é verde-azulada (o g não ganha do b). Camisa é vermelha (g baixo). Pele é laranja (g sobe junto com o r).
  if (g > 40 && r < 130 && g > r + 8 && b > r - 10) return 'pack';
  if (b > 70 && b > r && r < 140 && g < 180) return 'shorts';
  if (r > 180 && g > 180 && b > 180) return 'shirt';
  if (r > 115 && g > 50 && b < 200 && g > r * 0.42 && r > b + 8) return 'skin';
  if (r > 130 && r > g + 20 && r > b + 20 && g < r * 0.55) return 'shirt';
  return '';
}

function paintWeights(geo, albedo) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const index = geo.index.array;
  const count = pos.count;
  const raw = new Float32Array(count * W_KEYS.length);
  const tones = new Array(count);
  const counts = { pack: 0, shirt: 0, shorts: 0, skin: 0, other: 0 };
  for (let i = 0; i < count; i++) {
    let tone = '';
    if (albedo && uv) {
      const c = sampleAlbedo(albedo, uv.getX(i), uv.getY(i));
      tone = toneOf(c[0], c[1], c[2]);
    }
    tones[i] = tone;
    counts[tone || 'other']++;
    const w = regionWeights(pos.getX(i), pos.getY(i), pos.getZ(i), tone);
    let sum = 0;
    for (let k = 0; k < W_KEYS.length; k++) { const v = w[W_KEYS[k]]; raw[i * W_KEYS.length + k] = v; sum += v; }
    if (sum < 1e-5) { raw[i * W_KEYS.length] = 1; sum = 1; } // sem osso: gruda no quadril, não explode
    for (let k = 0; k < W_KEYS.length; k++) raw[i * W_KEYS.length + k] /= sum;
  }
  if (counts.shirt < 50) console.warn('Boneco de vinil: a textura não separou a camisa', counts);
  smoothWeights(raw, index, count, 2, 0.4);
  for (let i = 0; i < count; i++) if (pos.getY(i) > 0.16 || tones[i] === 'shirt' || tones[i] === 'shorts') pinCloth(raw, i, pos.getX(i), pos.getY(i), pos.getZ(i), tones[i] || (pos.getY(i) > 0.16 ? 'head' : ''));
  limitGradient(raw, index, count, 0.28, 10);

  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const order = new Array(W_KEYS.length);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < W_KEYS.length; k++) order[k] = k;
    order.sort((a, b) => raw[i * W_KEYS.length + b] - raw[i * W_KEYS.length + a]);
    let sum = 0;
    for (let s = 0; s < 4; s++) sum += raw[i * W_KEYS.length + order[s]];
    if (sum < 1e-6) { skinIndex[i * 4] = 0; skinWeight[i * 4] = 1; continue; }
    for (let s = 0; s < 4; s++) {
      skinIndex[i * 4 + s] = W_INDEX[W_KEYS[order[s]]];
      skinWeight[i * 4 + s] = raw[i * W_KEYS.length + order[s]] / sum;
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
}

const ARM_KEYS = ['upperArmL', 'lowerArmL', 'upperArmR', 'lowerArmR'];
const LEG_KEYS = ['upperLegL', 'lowerLegL', 'upperLegR', 'lowerLegR'];
function renorm(raw, base) {
  let sum = 0;
  for (let k = 0; k < W_KEYS.length; k++) sum += raw[base + k];
  if (sum < 1e-6) { raw[base] = 1; return; }
  for (let k = 0; k < W_KEYS.length; k++) raw[base + k] /= sum;
}
// Tira membro de onde a roupa tem que ficar inteira. A manga e a barra continuam misturadas.
function pinCloth(raw, i, x, y, z, tone) {
  const ax = Math.abs(x);
  const base = i * W_KEYS.length;
  const move = (keys, keep) => {
    let moved = 0;
    for (const name of keys) {
      const k = W_KEYS.indexOf(name);
      const cut = raw[base + k] * (1 - keep);
      raw[base + k] -= cut; moved += cut;
    }
    return moved;
  };
  // Mão fechada num osso só: o giro que desce o braço não esmaga o pulso.
  if (ax > 0.38 && y > -0.30 && y < 0.06) {
    let moved = 0;
    const lo = W_KEYS.indexOf(x < 0 ? 'lowerArmL' : 'lowerArmR');
    for (let k = 0; k < W_KEYS.length; k++) if (k !== lo) { moved += raw[base + k]; raw[base + k] = 0; }
    raw[base + lo] += moved;
    renorm(raw, base); return;
  }
  // Barra da camisa e short ficam no tronco. A manga só pesa no braço bem para fora.
  if (y < 0.04 && y > -0.30 && ax < 0.34) {
    const keep = ss(0.22, 0.34, ax);
    const moved = move(ARM_KEYS, keep);
    const hip = y < -0.12 ? 0.7 : 0.25;
    raw[base + W_KEYS.indexOf('hips')] += moved * hip;
    raw[base + W_KEYS.indexOf('spine')] += moved * (1 - hip);
    renorm(raw, base);
  }
  if (tone === 'pack' || (z < -0.12 && ax < 0.18 && y < 0.14 && y > -0.30)) {
    const moved = move(ARM_KEYS, 0) + move(LEG_KEYS, 0);
    raw[base + W_KEYS.indexOf('spine')] += moved * 0.65;
    raw[base + W_KEYS.indexOf('hips')] += moved * 0.35;
    renorm(raw, base); return;
  }
  if (y > 0.18 || (z > 0.16 && ax < 0.18 && y > 0.06)) {
    let moved = 0;
    for (let k = 0; k < W_KEYS.length; k++) if (W_KEYS[k] !== 'head') { moved += raw[base + k]; raw[base + k] = 0; }
    raw[base + W_KEYS.indexOf('head')] += moved;
    renorm(raw, base); return;
  }
  if (tone === 'shirt' && ax < 0.22) {
    const keep = ss(0.10, 0.24, ax);
    const moved = move(ARM_KEYS, keep);
    raw[base + W_KEYS.indexOf('spine')] += moved;
    renorm(raw, base);
  }
  if (tone === 'shorts') {
    const keep = ss(-0.28, -0.38, y) * ss(0.06, 0.16, ax);
    const moved = move(LEG_KEYS, keep) + move(ARM_KEYS, 0);
    raw[base + W_KEYS.indexOf('hips')] += moved;
    renorm(raw, base);
  }
}

// Segura o salto de peso entre vizinhos. Um salto grande vira triângulo esticado, o vinil "rasga".
function limitGradient(raw, index, count, maxDelta, iters) {
  const n = W_KEYS.length;
  const acc = new Float32Array(raw.length);
  const cnt = new Uint16Array(count);
  for (let iter = 0; iter < iters; iter++) {
    acc.set(raw);
    cnt.fill(1);
    let bad = 0;
    for (let t = 0; t < index.length; t += 3) {
      const tri = [index[t], index[t + 1], index[t + 2]];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3];
        let diff = 0;
        for (let k = 0; k < n; k++) diff = Math.max(diff, Math.abs(raw[a * n + k] - raw[b * n + k]));
        if (diff <= maxDelta) continue;
        bad++;
        for (let k = 0; k < n; k++) { acc[a * n + k] += raw[b * n + k]; acc[b * n + k] += raw[a * n + k]; }
        cnt[a]++; cnt[b]++;
      }
    }
    if (!bad) break;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < n; k++) raw[i * n + k] = acc[i * n + k] / cnt[i];
      renorm(raw, i * n);
    }
  }
}

function smoothWeights(raw, index, count, iters, amount) {
  const adj = Array.from({ length: count }, () => []);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    adj[a].push(b, c); adj[b].push(a, c); adj[c].push(a, b);
  }
  for (let i = 0; i < count; i++) {
    const a = adj[i];
    if (a.length < 2) continue;
    a.sort((p, q) => p - q);
    let w = 1;
    for (let k = 1; k < a.length; k++) if (a[k] !== a[w - 1]) a[w++] = a[k];
    a.length = w;
  }
  const n = W_KEYS.length;
  const next = new Float32Array(raw.length);
  for (let iter = 0; iter < iters; iter++) {
    for (let i = 0; i < count; i++) {
      const nb = adj[i];
      if (!nb.length) { next.set(raw.subarray(i * n, i * n + n), i * n); continue; }
      for (let k = 0; k < n; k++) {
        let acc = 0;
        for (let j = 0; j < nb.length; j++) acc += raw[nb[j] * n + k];
        const avg = acc / nb.length;
        next[i * n + k] = raw[i * n + k] * (1 - amount) + avg * amount;
      }
      let sum = 0;
      for (let k = 0; k < n; k++) sum += next[i * n + k];
      if (sum > 0) for (let k = 0; k < n; k++) next[i * n + k] /= sum;
    }
    raw.set(next);
  }
}
