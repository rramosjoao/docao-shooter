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
const PACK_URL = new URL('./assets/docao-neutro/mochila.glb', import.meta.url).href;

// Topo do crânio do Docão procedural, sem orelha e sem tufinho.
export const VINIL_HEAD_TOP = 2.04;
const VINIL_OLD_TOP = 2.28;
export const vinilFitK = () => VINIL_HEAD_TOP / VINIL_OLD_TOP;
let _eyeY = 1.52;
export const vinilEyeY = () => _eyeY;

const FADE = 0.22;
const CLIPS = ['idle', 'walk', 'run', 'dance', 'reload'];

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
    tickVinil(dt, speed) { tick(model, dt, speed || 0); },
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
      const spine = bones.mixamorigSpine2 || bones.mixamorigSpine1;
      const head = bones.mixamorigHead;
      const spots = attachmentSpots(mesh);
      if (spine) attachBackpack(spine);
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
  const s = VINIL_HEAD_TOP / h;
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

function tick(model, dt, speed) {
  const mixer = model._mixer;
  const actions = model._actions;
  const act = model._act;
  if (!mixer || !actions || !act) return;
  const step = Math.max(0, Math.min(0.05, dt || 0));
  const want = Math.min(1, speed / 4.5);
  act.speed += (want - act.speed) * (1 - Math.exp(-8 * step));
  if (act.dance && speed > 0.8) act.dance = false;
  if (act.reload) {
    act.reloadT = (act.reloadT || 0) + step;
    if (act.reloadT >= 3.2) { act.reload = false; act.reloadT = 0; act.name = ''; }
  } else act.reloadT = 0;
  let name = 'idle';
  let timeScale = 1;
  let once = false;
  if (act.reload) {
    name = 'reload';
    once = true;
  } else if (act.dance) {
    name = 'dance';
  } else if (speed > 5.4) {
    name = 'run';
    timeScale = Math.min(1.45, Math.max(0.85, speed / 5.6));
  } else if (speed > 0.35) {
    name = 'walk';
    timeScale = Math.min(1.35, Math.max(0.8, speed / 4.2));
  }
  fadeTo(model, name, { once, timeScale });
  model.group.userData.clip = name;
  mixer.update(step);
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

function attachBackpack(bone) {
  import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    new GLTFLoader().load(PACK_URL, (gltf) => {
      const obj = gltf.scene;
      obj.name = 'mochila';
      obj.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry && !o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        const src = o.material;
        const map = src && src.map ? src.map : null;
        if (map) { map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.needsUpdate = true; }
        o.material = new THREE.MeshLambertMaterial({ map, color: 0xffffff, side: THREE.FrontSide });
        if (src && src.dispose) src.dispose();
        o.castShadow = true;
        o.frustumCulled = false;
        o.name = 'mochila';
      });
      // O osso herda a escala 0,01 da Armature. 42 deixa a mochila na altura das costas.
      bone.add(obj);
      let rig = bone;
      while (rig.parent && rig.name !== 'docao-vinil') rig = rig.parent;
      rig.updateWorldMatrix(true, true);
      const spot = rig.localToWorld(new THREE.Vector3(0, 1.08, -0.42));
      const faceBack = new THREE.Quaternion();
      rig.getWorldQuaternion(faceBack);
      faceBack.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      putOnBone(obj, bone, spot, 42, faceBack);
    }, undefined, (err) => { console.warn('Boneco de vinil: mochila falhou', err); });
  });
}
