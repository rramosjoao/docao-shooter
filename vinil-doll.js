// Boneco de vinil no Quartel. Só entra com ?boneco=vinil.
// O corpo é o GLB do Mixamo (esqueleto de verdade + clipes). Sem pesos pintados à mão.
// O mixer atualiza no tick, antes do render, para o passo não engasgar.
import * as THREE from 'three';
import { attachVinilFace, vinilFaceName, applyVinilFace } from './vinil-face.js';

const FLAG = (() => {
  try { return new URLSearchParams(location.search).get('boneco') === 'vinil'; }
  catch (e) { return false; }
})();
export const vinilDollOn = () => FLAG;

const GLB_URL = new URL('./assets/docao-mixamo/docao-vinil-anim.glb', import.meta.url).href;

// Topo do crânio do Docão procedural, sem orelha e sem tufinho.
export const VINIL_HEAD_TOP = 2.04;
// Medidas com os pés em y = 0 (idle), em unidades do mundo:
//   Docão procedural: crânio (HEAD.y1) 2,040 · tufinho 2,091 · ponta das orelhas 2,395.
//   Vinil antes: a escala 1,198 levava o percentil 90 da faixa central a 2,04, mas esse
//   percentil cai no meio do topete. O topo real do crânio do vinil (cúpula de trás, onde
//   o topete nasce, sem topete e sem orelha) ficava em ~2,084; topo das orelhas caídas
//   ~2,079; ponta do topete 2,143. Ou seja, o crânio do vinil ficava ~2 % acima do antigo.
//   Correção 2,040 / 2,084 ≈ 0,9789: escala 1,198 → ~1,173, crânio do vinil em 2,040.
const VINIL_SKULL_MEASURED = 2.084;
const VINIL_SKULL_FIX = VINIL_HEAD_TOP / VINIL_SKULL_MEASURED;
const VINIL_OLD_TOP = 2.28;
export const vinilFitK = () => VINIL_HEAD_TOP / VINIL_OLD_TOP;
let _eyeY = 1.52;
export const vinilEyeY = () => _eyeY;

const FADE = 0.2;
const CLIPS = ['idle', 'walk', 'run', 'dance', 'reload', 'crouch_walk'];
const CROUCH_LIFT = 0.04;
const CROUCH_FRAME = 0;

export function makeVinilDoll() {
  const g = new THREE.Group();
  g.name = 'docao-vinil';
  g.userData.vinil = true;
  g.userData.ready = false;
  const fit = new THREE.Group();
  fit.name = 'docao-vinil-fit';
  g.add(fit);
  const arm = () => new THREE.Group();
  const leg = () => new THREE.Group();
  const model = {
    group: g,
    arms: [arm(), arm()],
    legs: [leg(), leg()],
    head: new THREE.Group(),
    guns: [],
    vinil: true,
    rigid: false,
    rigged: false,
    tickVinil(dt, speed, crouch) { tick(model, dt, speed || 0, crouch || 0); },
    vinilToggleDance() { if (model._act) model._act.dance = !model._act.dance; },
    vinilReload() { if (model._act) model._act.reload = true; },
    vinilShot() { if (model._act) model._act.kick = 1; },
  };
  g.userData.vinil = true;
  load(model, fit);
  return model;
}

function load(model, fit) {
  import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    loader.load(GLB_URL, (gltf) => {
      const root = gltf.scene;
      root.name = 'docao-vinil-armature';
      let mesh = null;
      const bones = {};
      root.traverse((o) => {
        if (o.isBone || o.name.indexOf('mixamorig') === 0) bones[o.name] = o;
        if (!o.isSkinnedMesh || mesh) return;
        mesh = o;
        const geo = o.geometry;
        if (geo && !geo.attributes.normal) geo.computeVertexNormals();
        const src = o.material;
        const map = src && src.map ? src.map : null;
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.flipY = false;
          map.needsUpdate = true;
        }
        o.material = new THREE.MeshLambertMaterial({ map, color: 0xffffff, side: THREE.FrontSide });
        if (src && src.dispose) src.dispose();
        o.frustumCulled = false;
        o.castShadow = true;
        o.name = 'docao-vinil-skin';
      });
      if (!mesh) { console.warn('Boneco de vinil: GLB sem SkinnedMesh'); return; }
      dropLooseProps(root);
      fit.add(root);
      const mixer = new THREE.AnimationMixer(root);
      const actions = {};
      for (const clip of gltf.animations || []) {
        if (!CLIPS.includes(clip.name) && clip.name !== 'shoot' && clip.name !== 'pistol_idle' && clip.name !== 'pistol_walk') continue;
        const action = mixer.clipAction(clip);
        action.enabled = true;
        actions[clip.name] = action;
      }
      const idle = actions.idle;
      if (idle) { idle.play(); mixer.update(0.4); }
      groundAndScale(fit, mesh);
      mixer.setTime(0);
      const act = { name: '', dance: false, reload: false, kick: 0, speed: 0 };
      model._act = act;
      model._mixer = mixer;
      model._actions = actions;
      model._bones = bones;
      model.rigged = true;
      model.group.userData.rigged = true;
      model.group.userData.ready = true;
      model._source = root;
      model._fitPose = { x: fit.position.x, y: fit.position.y, z: fit.position.z, s: fit.scale.x };
      fit.userData.groundY = fit.position.y;
      rememberSource(model);
      rememberIdlePose(model);
      const head = bones.mixamorigHead;
      const spots = attachmentSpots(mesh);
      if (head) {
        try {
          model._face = attachVinilFace(head, mesh.material.map);
          const face = model._face.mesh;
          // O osso está em centímetros (escala 0,01). O decal foi feito em metros.
          const faceQ = new THREE.Quaternion();
          model.group.getWorldQuaternion(faceQ);
          putOnBone(face, head, spots.face, 1, faceQ);
          face.scale.set(168, 168, 52);
        } catch (e) { console.warn('Boneco de vinil: rosto falhou', e); }
      }
      mesh.onBeforeRender = () => {
        if (!model._face) return;
        const name = model.group.userData.faceLock || model.faceLock || vinilFaceName();
        applyVinilFace(model._face, name);
        model.faceName = name;
      };
      console.log('Boneco de vinil: clipes', Object.keys(actions).join(', '), 'ossos', Object.keys(bones).length);
    }, undefined, (err) => { console.warn('Boneco de vinil: falha ao carregar o GLB', err); });
  }).catch((err) => { console.warn('Boneco de vinil: falha ao abrir o carregador', err); });
}

// O GLB do Mixamo às vezes traz um acessório solto (a pistola cinza de placeholder).
// O corpo é só a malha com esqueleto. O rosto entra depois, com outro nome.
function dropLooseProps(root) {
  const drop = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    if (o.name === 'vinil-rosto' || o.name === 'mochila') return;
    drop.push(o);
  });
  for (const o of drop) if (o.parent) o.parent.remove(o);
}

function groundAndScale(fit, mesh) {
  // O grupo já pode estar no jogador, girado. Medir no mundo gravaria essa posição no offset.
  const group = fit.parent;
  const saved = group && {
    x: group.position.x, y: group.position.y, z: group.position.z,
    rx: group.rotation.x, ry: group.rotation.y, rz: group.rotation.z,
    sx: group.scale.x, sy: group.scale.y, sz: group.scale.z,
  };
  if (group) {
    group.position.set(0, 0, 0);
    group.rotation.set(0, 0, 0);
    group.scale.set(1, 1, 1);
    group.updateMatrixWorld(true);
  }
  fit.scale.setScalar(1);
  fit.position.set(0, 0, 0);
  fit.rotation.set(0, 0, 0);
  fit.updateMatrixWorld(true);
  mesh.skeleton.update();
  const range = vertexRange(mesh);
  const h = (range.crown - range.minY) || 1;
  const s = (VINIL_HEAD_TOP / h) * VINIL_SKULL_FIX;
  fit.scale.setScalar(s);
  fit.updateMatrixWorld(true);
  mesh.skeleton.update();
  const placed = vertexRange(mesh);
  fit.position.y -= placed.minY;
  fit.position.x -= (placed.minX + placed.maxX) * 0.5;
  fit.position.z -= (placed.minZ + placed.maxZ) * 0.5;
  if (group && saved) {
    group.position.set(saved.x, saved.y, saved.z);
    group.rotation.set(saved.rx, saved.ry, saved.rz);
    group.scale.set(saved.sx, saved.sy, saved.sz);
    group.updateMatrixWorld(true);
  }
  console.log('Boneco de vinil: escala', s.toFixed(3), 'crânio', h.toFixed(3), '→', VINIL_HEAD_TOP);
}

function vertexRange(mesh) {
  const root = mesh.parent || mesh;
  root.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const ys = [];
  let minY = Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i += 2) {
    mesh.getVertexPosition(i, v);
    const ax = Math.abs(v.x);
    mesh.localToWorld(v);
    if (v.y < minY) minY = v.y;
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
    if (ax < 0.08) ys.push(v.y);
  }
  ys.sort((a, b) => a - b);
  // O tufinho é a ponta central. O crânio fica um pouco abaixo.
  const crown = ys.length ? ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.9))] : minY + 1;
  return { minY, minX, maxX, minZ, maxZ, crown };
}

function tick(model, dt, speed, crouch) {
  const mixer = model._mixer;
  const actions = model._actions;
  const act = model._act;
  if (!mixer || !actions || !act) return;
  const step = Math.max(0, Math.min(0.05, dt || 0));
  act.clock = (act.clock || 0) + step;
  const want = Math.min(1, speed / 4.5);
  act.speed += (want - act.speed) * (1 - Math.exp(-8 * step));
  const low = (crouch || 0) > 0.45;
  if (act.dance && (speed > 0.8 || low)) act.dance = false;
  if (act.reload) {
    act.reloadT = (act.reloadT || 0) + step;
    if (act.reloadT >= 3.2) { act.reload = false; act.reloadT = 0; act.name = ''; }
  } else act.reloadT = 0;
  let name = 'idle';
  let timeScale = 1;
  let once = false;
  let holdCrouch = false;
  if (act.reload) {
    name = 'reload';
    once = true;
  } else if (act.dance) {
    name = 'dance';
  } else if (low) {
    // Agachado parado: pernas do idle, dobradas por código (poseCrouchLegs). Andando agachado: crouch_walk.
    if (speed > 0.28) {
      name = 'crouch_walk';
      timeScale = Math.min(1.35, Math.max(0.75, speed / 1.7));
    } else { name = 'idle'; holdCrouch = true; }
  } else if (speed > 5.4) {
    name = 'run';
    timeScale = Math.min(1.45, Math.max(0.85, speed / 5.6));
  } else if (speed > 0.35) {
    name = 'walk';
    timeScale = Math.min(1.35, Math.max(0.8, speed / 4.2));
  }
  fadeTo(model, name, { once, timeScale });
  model.group.userData.clip = holdCrouch ? 'crouch_idle' : name;
  mixer.update(step);
  // O tronco do crouch_walk do Mixamo vem dobrado (~45° pra frente e ~35° de lado) no Docão gordinho.
  // Antes, parado, ainda somava spine.rotation.x += sin(...) DEPOIS do mixer: com o clipe parado o
  // mixer não reescrevia o osso e a soma acumulava (o tronco ia até o chão e voltava: "boneco de posto").
  // Agora o tronco é reescrito a partir da pose salva do idle todo quadro, sem acumular nada.
  if (low) {
    uprightCrouchTorso(model._bones, model.group, holdCrouch ? 0.2 : CROUCH_WALK_LEAN);
    if (holdCrouch) poseCrouchLegs(model._bones, model.group);
  }
  const fit = model.group.children[0];
  if (fit && fit.userData.groundY != null) {
    const lift = low ? CROUCH_LIFT : 0;
    act.lift = (act.lift || 0) + (lift - (act.lift || 0)) * (1 - Math.exp(-10 * step));
    fit.position.y = fit.userData.groundY + act.lift;
  }
  if (act.kick > 0) {
    act.kick = Math.max(0, act.kick - step * 7);
    model.group.rotation.x -= act.kick * 0.22;
    model.group.translateZ(-act.kick * 0.05);
  }
}

function fadeTo(model, name, opts) {
  const act = model._act;
  const next = model._actions[name];
  if (!next) return;
  next.setEffectiveTimeScale(opts.timeScale || 1);
  if (act.name === name) return;
  const prev = act.name && model._actions[act.name];
  next.enabled = true;
  next.reset();
  next.setEffectiveWeight(1);
  if (opts.once) {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.play();
  } else {
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.play();
  }
  if (prev && prev !== next) prev.crossFadeTo(next, FADE, false);
  else next.fadeIn(FADE);
  act.name = name;
  if (opts.once && !act._reloadHook) {
    act._reloadHook = true;
    model._mixer.addEventListener('finished', (e) => {
      if (!model._actions.reload || e.action !== model._actions.reload) return;
      act.reload = false;
      act.name = '';
    });
  }
}

function attachmentSpots(mesh) {
  // Frente do modelo é +Z local. Não usa o eixo do mundo: o boneco já pode estar girado.
  const root = mesh.parent || mesh;
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const toWorld = root.matrixWorld;
  const v = new THREE.Vector3();
  const local = new THREE.Vector3();
  const pos = mesh.geometry.attributes.position;
  const facePts = [];
  for (let i = 0; i < pos.count; i += 3) {
    mesh.getVertexPosition(i, v);
    mesh.localToWorld(v);
    local.copy(v).applyMatrix4(inv);
    if (local.y > 1.42 && local.y < 1.72 && Math.abs(local.x) < 0.16 && local.z > 0.05) facePts.push(local.clone());
  }
  const band = (pts, score, nudge) => {
    if (!pts.length) return null;
    pts.sort((a, b) => score(b) - score(a));
    const use = pts.slice(0, Math.max(8, Math.floor(pts.length * 0.25)));
    const acc = new THREE.Vector3();
    for (const p of use) acc.add(p);
    acc.multiplyScalar(1 / use.length);
    if (nudge) acc.add(nudge);
    return acc.applyMatrix4(toWorld);
  };
  return { face: band(facePts, (p) => p.z, new THREE.Vector3(0, 0.08, -0.1)) };
}

let sourceModel = null;
let showcase = null;

function rememberSource(model) {
  sourceModel = model;
  sourceModel._template = cloneSkinned(model._source);
}

function cloneSkinned(source) {
  const srcNodes = [];
  const dstNodes = [];
  const cloned = source.clone(true);
  source.traverse((node) => srcNodes.push(node));
  cloned.traverse((node) => dstNodes.push(node));
  const cloneOf = new Map();
  for (let i = 0; i < srcNodes.length; i++) cloneOf.set(srcNodes[i], dstNodes[i]);
  const sourceOf = new Map();
  for (let i = 0; i < srcNodes.length; i++) sourceOf.set(dstNodes[i], srcNodes[i]);
  cloned.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const src = sourceOf.get(node);
    const bones = src.skeleton.bones.map((bone) => cloneOf.get(bone));
    const inverses = src.skeleton.boneInverses.map((m) => m.clone());
    node.bind(new THREE.Skeleton(bones, inverses), src.bindMatrix.clone());
    node.frustumCulled = false;
  });
  return cloned;
}

const SHOWCASE = [
  { id: 'parado', clip: 'idle', x: -6, z: 4.6 },
  { id: 'andando', clip: 'walk', x: -2.8, z: 4.6, patrol: true },
  { id: 'agachado', clip: 'crouch_walk', crouchIdle: true, x: 0.2, z: 4.6 },
  { id: 'dancando', clip: 'dance', x: 3.2, z: 4.6 },
  { id: 'recarregando', clip: 'reload', x: 6.2, z: 4.6 },
];

export function hideVinilShowcase() {
  if (showcase && showcase.parent) showcase.parent.remove(showcase);
}

export function tickVinilShowcase(scene, dt) {
  if (!FLAG || !scene || !sourceModel || !sourceModel._template || !sourceModel._fitPose) return;
  if (!showcase) showcase = buildShowcase();
  if (showcase.parent !== scene) scene.add(showcase);
  const step = Math.max(0, Math.min(0.05, dt || 0));
  for (const npc of showcase.userData.npcs) stepShowcase(npc, step);
}

function buildShowcase() {
  const root = new THREE.Group();
  root.name = 'docao-vitrine';
  const pose = sourceModel._fitPose;
  const npcs = [];
  for (const spec of SHOWCASE) {
    const group = new THREE.Group();
    group.name = 'docao-vitrine-' + spec.id;
    group.position.set(spec.x, 0, spec.z);
    const fit = new THREE.Group();
    fit.scale.setScalar(pose.s);
    fit.position.set(pose.x, pose.y + (spec.clip === 'crouch_walk' ? CROUCH_LIFT : 0), pose.z);
    group.add(fit);
    const body = cloneSkinned(sourceModel._template);
    fit.add(body);
    const mesh = findSkin(body);
    const mixer = new THREE.AnimationMixer(body);
    const actions = {};
    for (const action of Object.values(sourceModel._actions || {})) {
      const clip = action.getClip();
      actions[clip.name] = mixer.clipAction(clip);
    }
    group.updateMatrixWorld(true);
    const head = findBone(body, 'mixamorigHead');
    let face = null;
    if (head && mesh) {
      try {
        const spot = attachmentSpots(mesh);
        face = attachVinilFace(head, mesh.material.map);
        const faceQ = new THREE.Quaternion();
        group.rotation.y = 0;
        group.updateMatrixWorld(true);
        group.getWorldQuaternion(faceQ);
        putOnBone(face.mesh, head, spot.face, 1, faceQ);
        face.mesh.scale.set(168, 168, 52);
      } catch (e) { face = null; }
    }
    // O agachado da praça fica parado na mesma pose do jogador agachado parado (idle + pernas dobradas).
    const action = (spec.crouchIdle ? actions.idle : actions[spec.clip]) || actions.idle;
    if (action) {
      action.enabled = true;
      action.setLoop(spec.clip === 'reload' ? THREE.LoopOnce : THREE.LoopRepeat, spec.clip === 'reload' ? 1 : Infinity);
      action.clampWhenFinished = spec.clip === 'reload';
      action.play();
    }
    root.add(group);
    npcs.push({ spec, group, fit, body, mesh, mixer, actions, action, face, mode: 'play', pause: 0, clock: Math.random() * 4 });
  }
  root.userData.npcs = npcs;
  return root;
}

// Pose do idle guardada uma vez, para reescrever o tronco do agachado sem depender do quadro anterior.
function rememberIdlePose(model) {
  const bones = model._bones;
  const actions = model._actions;
  if (!bones || !actions || !actions.idle) return;
  const saved = {};
  for (const [name, action] of Object.entries(actions)) saved[name] = { w: action.getEffectiveWeight(), t: action.time, on: action.enabled };
  for (const action of Object.values(actions)) action.setEffectiveWeight(0);
  actions.idle.enabled = true;
  actions.idle.setEffectiveWeight(1);
  actions.idle.time = 0;
  model._mixer.update(0);
  const pose = {};
  for (const n of TORSO) if (bones[n]) pose[n] = bones[n].quaternion.clone();
  model._idleTorso = pose;
  // Orientação do Spine no espaço do boneco, para endireitar o tronco mesmo com o quadril inclinado.
  model._source.updateWorldMatrix(true, true);
  const gq = model.group.getWorldQuaternion(new THREE.Quaternion()).invert();
  model._idleSpineRel = gq.multiply(bones.mixamorigSpine.getWorldQuaternion(new THREE.Quaternion()));
  for (const [name, action] of Object.entries(actions)) {
    action.setEffectiveWeight(saved[name].w);
    action.time = saved[name].t;
    action.enabled = saved[name].on;
  }
  model._mixer.update(0);
}

const TORSO = ['mixamorigSpine', 'mixamorigSpine1', 'mixamorigSpine2', 'mixamorigNeck', 'mixamorigHead'];
const CROUCH_WALK_LEAN = 0.2;
// Agachado parado: coxa pra frente, joelho dobrado, pé compensando, quadril descendo até o pé voltar ao chão.
const CROUCH_THIGH = -1.7;
const CROUCH_SHIN = 3.1;
const CROUCH_FOOT = -1.4;
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

// Eixo X do boneco no mundo (a direita dele), para girar sempre para frente mesmo com o boneco virado.
function dollAxisX(group, out) {
  group.updateWorldMatrix(true, false);
  group.getWorldQuaternion(_q);
  return out.set(1, 0, 0).applyQuaternion(_q).normalize();
}

function rotateBoneWorld(bone, axisWorld, angle) {
  if (!bone || !bone.parent || !angle) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.parent.getWorldQuaternion(_pq);
  const axis = axisWorld.clone().applyQuaternion(_pq.invert()).normalize();
  bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
}

function uprightCrouchTorso(bones, group, lean) {
  if (!bones || !bones.mixamorigSpine || !sourceModel || !sourceModel._idleTorso) return;
  const idle = sourceModel._idleTorso;
  const spine = bones.mixamorigSpine;
  for (const n of TORSO) if (n !== 'mixamorigSpine' && bones[n] && idle[n]) bones[n].quaternion.copy(idle[n]);
  const rel = sourceModel._idleSpineRel;
  if (!rel || !spine.parent) { if (idle[TORSO[0]]) spine.quaternion.copy(idle[TORSO[0]]); return; }
  // Spine em pé no espaço do boneco (mais a leve inclinada lean), independente do quadril do clipe.
  group.updateWorldMatrix(true, false);
  const desired = group.getWorldQuaternion(new THREE.Quaternion())
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), lean || 0))
    .multiply(rel);
  spine.parent.updateWorldMatrix(true, false);
  const pq = spine.parent.getWorldQuaternion(new THREE.Quaternion());
  spine.quaternion.copy(pq.invert().multiply(desired));
}

function poseCrouchLegs(bones, group) {
  if (!bones || !bones.mixamorigHips) return;
  const axis = dollAxisX(group, _axis).clone();
  const feet = ['mixamorigLeftFoot', 'mixamorigRightFoot'].map((n) => bones[n]).filter(Boolean);
  if (feet.length < 2) return;
  group.updateWorldMatrix(true, true);
  const before = feet.map((f) => f.getWorldPosition(new THREE.Vector3()).y);
  for (const side of ['Left', 'Right']) {
    rotateBoneWorld(bones['mixamorig' + side + 'UpLeg'], axis, CROUCH_THIGH);
    rotateBoneWorld(bones['mixamorig' + side + 'Leg'], axis, CROUCH_SHIN);
    rotateBoneWorld(bones['mixamorig' + side + 'Foot'], axis, CROUCH_FOOT);
  }
  group.updateWorldMatrix(true, true);
  const after = feet.map((f) => f.getWorldPosition(new THREE.Vector3()).y);
  const dy = ((before[0] - after[0]) + (before[1] - after[1])) * 0.5;
  const hips = bones.mixamorigHips;
  const parent = hips.parent;
  if (!parent) return;
  parent.getWorldQuaternion(_pq);
  parent.getWorldScale(_s);
  _v.set(0, dy, 0).applyQuaternion(_pq.invert()).divide(_s);
  hips.position.add(_v);
}

function findSkin(root) {
  let mesh = null;
  root.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; });
  return mesh;
}

function findBone(root, name) {
  let bone = null;
  root.traverse((o) => { if (!bone && o.name === name) bone = o; });
  return bone;
}

function stepShowcase(npc, dt) {
  npc.clock += dt;
  const spec = npc.spec;
  if (spec.patrol) {
    const span = 4;
    const phase = npc.clock * 0.55;
    const along = Math.sin(phase);
    npc.group.position.z = spec.z + along * (span * 0.5);
    npc.group.rotation.y = Math.cos(phase) >= 0 ? 0 : Math.PI;
  }
  if (spec.clip === 'reload') {
    const play = npc.actions.reload;
    const idle = npc.actions.idle;
    if (npc.mode === 'play') {
      if (play && play.time >= Math.max(0.2, play.getClip().duration - 0.05)) {
        npc.mode = 'pause';
        npc.pause = 0;
        if (idle) { idle.reset().play(); if (play) play.crossFadeTo(idle, 0.2, false); }
      }
    } else {
      npc.pause += dt;
      if (npc.pause >= 1.5 && play) {
        npc.mode = 'play';
        play.reset();
        play.setLoop(THREE.LoopOnce, 1);
        play.clampWhenFinished = true;
        play.play();
        if (idle) idle.crossFadeTo(play, 0.2, false);
      }
    }
  }
  if (npc.mixer) npc.mixer.update(dt);
  if (spec.crouchIdle) {
    const bones = {};
    npc.body.traverse((o) => { if (o.isBone) bones[o.name] = o; });
    uprightCrouchTorso(bones, npc.group, 0.2);
    poseCrouchLegs(bones, npc.group);
  }
  if (npc.face) applyVinilFace(npc.face, vinilFaceName());
}

function putOnBone(obj, bone, spot, scalar, worldQuat) {
  obj.scale.setScalar(scalar);
  if (!bone || !spot) return;
  bone.updateWorldMatrix(true, false);
  const world = new THREE.Vector3(spot.x, spot.y, spot.z);
  bone.worldToLocal(obj.position.copy(world));
  const parentQ = new THREE.Quaternion();
  bone.getWorldQuaternion(parentQ);
  obj.quaternion.copy(parentQ.invert()).multiply(worldQuat);
}
