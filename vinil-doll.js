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
// DOC-59: 2,04 → 1,90 (~-6,9 %) pra ficar mais proporcional ao Docão antigo lado a lado no Brechó.
export const VINIL_HEAD_TOP = 1.90;
// Medidas com os pés em y = 0 (idle), em unidades do mundo:
//   Docão procedural: crânio (HEAD.y1) 2,040 · tufinho 2,091 · ponta das orelhas 2,395.
//   Vinil antes: a escala 1,198 levava o percentil 90 da faixa central a 2,04, mas esse
//   percentil cai no meio do topete. O topo real do crânio do vinil (cúpula de trás, onde
//   o topete nasce, sem topete e sem orelha) ficava em ~2,084; topo das orelhas caídas
//   ~2,079; ponta do topete 2,143. Ou seja, o crânio do vinil ficava ~2 % acima do antigo.
//   Correção 2,040 / 2,084 ≈ 0,9789: escala 1,198 → ~1,173, crânio do vinil em 2,040.
const VINIL_SKULL_MEASURED = 2.084;
// Fator fixo da correção do crânio (2,040 / 2,084): não acompanha VINIL_HEAD_TOP, senão a escala cairia ao quadrado.
const VINIL_SKULL_FIX = 2.04 / VINIL_SKULL_MEASURED;
const VINIL_OLD_TOP = 2.28;
export const vinilFitK = () => VINIL_HEAD_TOP / VINIL_OLD_TOP;
// Olho da câmera em 1ª pessoa acompanha a escala: 1,52 × (1,90 / 2,04) ≈ 1,42.
let _eyeY = 1.42;
export const vinilEyeY = () => _eyeY;

const FADE = 0.2;
const CLIPS = ['idle', 'walk', 'dance', 'reload', 'crouch_walk'];
const CROUCH_LIFT = 0.04;
const CROUCH_FRAME = 0;
// Clipes divididos pra segurar arma: _L = tudo menos os braços, _U = só ombros/braços/mãos
const SPLIT_LOW = ['idle', 'walk', 'crouch_walk'];
const SPLIT_UP = ['pistol_idle', 'reload'];
const ARM_TRACK = /^mixamorig(Left|Right)(Shoulder|Arm|ForeArm|Hand)/;
// Ponto da pegada (cabo) em cada arma do jogo, no espaço da própria arma (+Z = cano). A arma não muda.
const GRIP = { pistol: [0, -0.1, -0.06], rifle: [0, -0.11, -0.12], sniper: [0, -0.1, -0.16] };
const PALM = 0.06; // do punho (osso da mão) ao meio da palma, em metros do mundo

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
    tickVinil(dt, speed, crouch, aim, move) { tick(model, dt, speed || 0, crouch || 0, aim || null, move || null); },
    vinilToggleDance() { if (model._act) model._act.dance = !model._act.dance; },
    vinilReload(len) { // len (s): recarga com arma na mão em 3ª pessoa, no tempo da arma
      const act = model._act;
      if (!act) return;
      if (!act.reload) act.reloadT = 0;
      act.reload = true;
      act.reloadLen = len > 0 ? len : 0;
    },
    vinilShot() { if (model._act) { model._act.kick = 1; if (model._held) model._act.dance = false; } },
    // 3ª pessoa com arma (?boneco=vinil no Quartel): a arma do jogo (cópia, intacta) vai na mão direita
    vinilHold(gun, kind) { holdWeapon(model, gun || null, kind || ''); },
    vinilSlash() { if (model._act) { model._act.slashT = 1e-4; model._act.dance = false; } },
    vinilMuzzle(out) { return heldMuzzle(model, out); },
    vinilHeld() { return model._held ? model._held.kind : ''; },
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
      // Arma na mão: pernas/tronco do clipe de andar (_L) + braços do pistol_idle/reload (_U)
      for (const clip of gltf.animations || []) {
        if (SPLIT_LOW.includes(clip.name)) addSplit(mixer, actions, clip, false);
        if (SPLIT_UP.includes(clip.name)) addSplit(mixer, actions, clip, true);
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
      calibrateHands(model);
      if (model._wantHold) holdWeapon(model, model._wantHold.gun, model._wantHold.kind);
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


// DOC-59: cabeça reta no idle. O clipe idle (e o idle_L com arma) deixa a cabeça tombada de lado;
// depois do mixer, tira só o roll lateral da cabeça (giro em volta do eixo frente/trás do boneco),
// mantendo o pitch/yaw do clipe. Não mexe em dança, agachado, andar ou recarga.
const _hsUp = new THREE.Vector3(), _hsFwd = new THREE.Vector3(), _hsRight = new THREE.Vector3();
const _hsHeadUp = new THREE.Vector3(), _hsRight2 = new THREE.Vector3(), _hsQ = new THREE.Quaternion(), _hsR = new THREE.Quaternion();
export function straightenVinilHead(group, head) {
  if (!group || !head || !head.parent) return 0;
  group.updateWorldMatrix(true, true);
  group.getWorldQuaternion(_hsQ);
  _hsUp.set(0, 1, 0).applyQuaternion(_hsQ);
  _hsFwd.set(0, 0, 1).applyQuaternion(_hsQ);
  _hsRight.crossVectors(_hsUp, _hsFwd).normalize();
  head.getWorldQuaternion(_hsQ);
  _hsRight2.set(1, 0, 0).applyQuaternion(_hsQ);
  // roll visual = inclinação do eixo direita/esquerda da cabeça (linha dos olhos) em relação à horizontal
  const roll = Math.asin(Math.max(-1, Math.min(1, _hsRight2.dot(_hsUp))));
  if (Math.abs(roll) < 0.0015) return roll;
  // girar em volta do eixo frente do boneco por -roll leva o eixo direito da cabeça pra horizontal
  _hsR.setFromAxisAngle(_hsFwd, -roll);
  head.parent.getWorldQuaternion(_pq);
  head.quaternion.copy(_pq.invert()).multiply(_hsR).multiply(_hsQ);
  head.updateWorldMatrix(false, true);
  // yaw: o idle_L (parado com arma) gira peito, pescoço e cabeça ~21° pro lado; endireita o giro
  // em volta do eixo vertical do boneco pra cabeça olhar pra frente como o quadril.
  head.getWorldQuaternion(_hsQ);
  _hsHeadUp.set(0, 0, 1).applyQuaternion(_hsQ);
  const yaw = Math.atan2(_hsHeadUp.dot(_hsRight), _hsHeadUp.dot(_hsFwd));
  if (Math.abs(yaw) > 0.0015) {
    _hsR.setFromAxisAngle(_hsUp, -yaw);
    head.parent.getWorldQuaternion(_pq);
    head.quaternion.copy(_pq.invert()).multiply(_hsR).multiply(_hsQ);
    head.updateWorldMatrix(false, true);
    // o giro vertical pode reintroduzir um pouco de roll: nivela de novo a linha dos olhos
    head.getWorldQuaternion(_hsQ);
    _hsRight2.set(1, 0, 0).applyQuaternion(_hsQ);
    const roll2 = Math.asin(Math.max(-1, Math.min(1, _hsRight2.dot(_hsUp))));
    if (Math.abs(roll2) > 0.0015) {
      _hsR.setFromAxisAngle(_hsFwd, -roll2);
      head.parent.getWorldQuaternion(_pq);
      head.quaternion.copy(_pq.invert()).multiply(_hsR).multiply(_hsQ);
      head.updateWorldMatrix(false, true);
    }
  }
  return roll;
}

// DOC-59: apruma tronco/pescoço/cabeça em pé. O pistol_idle_U (camada de cima com arma) tomba o
// Spine2 ~23° pra trás, inclina ~7° pro lado e torce ~25°, e o pescoço/cabeça acompanham.
// Alinha a orientação do osso (no espaço do boneco) à pose 'parado' em pé da vitrine, que é reta.
// remember() guarda o valor do mixer pra restoreFix desfazer no quadro seguinte (nada acumula).
const VINIL_UPRIGHT = {
  mixamorigSpine2: { right: [0.995, -0.060, 0.079], up: [0.057, 0.997, 0.047] },
  mixamorigNeck: { right: [0.995, -0.068, 0.068], up: [0.063, 0.996, 0.064] },
  mixamorigHead: { right: [1.000, 0.000, 0.000], up: [0.000, 0.986, 0.164] },
};
const _upX = new THREE.Vector3(), _upY = new THREE.Vector3(), _upZ = new THREE.Vector3();
const _upM = new THREE.Matrix4(), _upT = new THREE.Quaternion(), _upG = new THREE.Quaternion(), _upP = new THREE.Quaternion();
function uprightVinilBone(model, name) {
  const bone = model._bones && model._bones[name];
  const ref = VINIL_UPRIGHT[name];
  if (!bone || !bone.parent || !ref) return;
  model.group.updateWorldMatrix(true, true);
  model.group.getWorldQuaternion(_upG);
  _upX.set(ref.right[0], ref.right[1], ref.right[2]).normalize();
  _upY.set(ref.up[0], ref.up[1], ref.up[2]);
  _upY.addScaledVector(_upX, -_upY.dot(_upX)).normalize();
  _upZ.crossVectors(_upX, _upY).normalize();
  _upM.makeBasis(_upX, _upY, _upZ);
  _upT.setFromRotationMatrix(_upM).premultiply(_upG); // orientação alvo no mundo
  bone.parent.getWorldQuaternion(_upP);
  remember(model, bone);
  bone.quaternion.copy(_upP.invert()).multiply(_upT);
  bone.updateWorldMatrix(false, true);
}

function tick(model, dt, speed, crouch, aim, move) {
  const mixer = model._mixer;
  const actions = model._actions;
  const act = model._act;
  if (!mixer || !actions || !act) return;
  restoreFix(model);
  const step = Math.max(0, Math.min(0.05, dt || 0));
  act.clock = (act.clock || 0) + step;
  const want = Math.min(1, speed / 4.5);
  act.speed += (want - act.speed) * (1 - Math.exp(-8 * step));
  const low = (crouch || 0) > 0.45;
  const held = model._held;
  if (act.dance && (speed > 0.8 || low)) act.dance = false;
  // arma na mão: braços na frente do peito (pistol_idle) por cima do andar. A faca usa a mesma guarda.
  const gunUp = !!(held && !act.dance);
  if (held) held.gun.visible = !act.dance;
  if (act.reload) {
    act.reloadT = (act.reloadT || 0) + step;
    const len = gunUp && act.reloadLen ? act.reloadLen : 3.2;
    if (act.reloadT >= len) { act.reload = false; act.reloadT = 0; if (!gunUp) act.name = ''; }
  } else act.reloadT = 0;

  // Direção real de movimento no plano local do jogador (sem alterar velocidade; o jogo não tem correr)
  const moving = speed > (low ? 0.28 : 0.35);
  const fwdVel = move ? (move.fwd || 0) : speed;
  const rightVel = move ? (move.right || 0) : 0;
  const back = moving && move != null && fwdVel < -0.25 * speed;
  const lat = moving && move != null ? Math.max(-1, Math.min(1, rightVel / (speed || 1))) : 0;
  const pureStrafe = moving && move != null && Math.abs(rightVel) > Math.abs(fwdVel) * 1.15;

  let name = 'idle';
  let timeScale = 1;
  let once = false;
  let holdCrouch = false;
  if (act.reload && !gunUp) {
    name = 'reload';
    once = true;
  } else if (act.dance) {
    name = 'dance';
  } else if (low) {
    // Agachado: crouch_walk do Mixamo, que já vem inclinado pra frente. Parado, congela num quadro dele.
    name = 'crouch_walk';
    if (moving) {
      const base = Math.min(1.25, Math.max(0.72, speed / 2.9));
      timeScale = back ? -base * 0.88 : (pureStrafe ? base * 0.88 : base);
    } else { timeScale = 0; holdCrouch = true; }
  } else if (moving) {
    // Sem corrida: sempre usa walk calibrado à velocidade real de andar do jogo (SPEED = 6.8 m/s).
    name = 'walk';
    const base = Math.min(1.32, Math.max(0.75, speed / 5.4));
    timeScale = back ? -base * 0.88 : (pureStrafe ? base * 0.88 : base);
  }
  if (gunUp && actions[name + '_L']) name += '_L';
  fadeTo(model, name, { once, timeScale });
  if (gunUp) {
    const rel = act.reload && actions.reload_U;
    const len = act.reloadLen || 3.2;
    fadeUpper(model, rel ? 'reload_U' : 'pistol_idle_U', rel ? actions.reload_U.getClip().duration / len : 1, !!rel);
  } else fadeUpper(model, '', 1, false);
  model.group.userData.clip = holdCrouch ? 'crouch_idle' : (back ? name + ':back' : (pureStrafe ? (lat > 0 ? name + ':strafeR' : name + ':strafeL') : name));
  mixer.update(step);
  // Agachado parado: segura o crouch_walk sempre no mesmo quadro (inclinado, firme).
  if (holdCrouch && actions[name]) actions[name].time = CROUCH_FRAME;

  // Movimento direcional (strafe lateral e ré): gira quadril pro passo lateral enquanto o tronco
  // compensa mantendo peito, cabeça e arma apontados pra frente (yaw), antes de keepFeetOnGround.
  const hipWant = (!act.dance && moving) ? (back ? lat * 0.36 : -lat * (low ? 0.42 : 0.56)) : 0;
  const backLeanWant = (!act.dance && moving && back && !low) ? -0.06 : 0;
  const strafeTiltWant = (!act.dance && moving && !low) ? lat * 0.045 : 0;
  const kDir = 1 - Math.exp(-10 * step);
  act.hipYaw = (act.hipYaw || 0) + (hipWant - (act.hipYaw || 0)) * kDir;
  act.backLean = (act.backLean || 0) + (backLeanWant - (act.backLean || 0)) * kDir;
  act.strafeTilt = (act.strafeTilt || 0) + (strafeTiltWant - (act.strafeTilt || 0)) * kDir;
  if (Math.abs(act.hipYaw) > 0.002 || Math.abs(act.backLean) > 0.002 || Math.abs(act.strafeTilt) > 0.002) {
    applyDirectionalPosture(model, act.hipYaw, act.backLean, act.strafeTilt);
  }

  const fit = model.group.children[0];
  if (fit && fit.userData.groundY != null) {
    fit.position.y = fit.userData.groundY;
    if (name !== 'dance') keepFeetOnGround(model.group, fit, act, step);
  }
  const kick = act.kick || 0;
  if (act.kick > 0) {
    act.kick = Math.max(0, act.kick - step * 7);
    if (!gunUp) { // sem arma: o corpo todo dá o tranco (como antes)
      model.group.rotation.x -= act.kick * 0.22;
      model.group.translateZ(-act.kick * 0.05);
    }
  }
  // Mira: alinha o peito e o punho direito com roll zerado (arma sempre nivelada, reta e sem inclinar).
  const aimWant = gunUp && !act.reload && aim ? 1 : 0;
  act.aimW = (act.aimW || 0) + (aimWant - (act.aimW || 0)) * (1 - Math.exp(-12 * step));
  // Em pé (parado ou andando, com ou sem arma): apruma o peito ANTES do aimArms, pra os braços e a
  // arma seguirem o peito e o aimArms nivelar a arma de novo na frente do peito.
  const upright = !act.dance && !low && !(act.reload && !gunUp) && !!model._bones;
  if (upright && gunUp && !act.reload) uprightVinilBone(model, 'mixamorigSpine2');
  if (gunUp && act.aimW > 0.01) aimArms(model, held, (aim && aim.pitch) || 0, act.aimW, kick);
  // aimArms gira o Spine2 pra alinhar a arma, então reapruma o peito DEPOIS dele e renivela a arma
  // pelo punho direito (mesma conta do passo 3 do aimArms), sem mexer no peito.
  if (upright && gunUp && !act.reload && held) {
    uprightVinilBone(model, 'mixamorigSpine2');
    if (model._bones.mixamorigRightHand) {
      const knife = held.kind === 'knife';
      const pitch = (aim && aim.pitch) || 0;
      const upA = knife ? Math.max(-0.45, Math.min(0.45, pitch * 0.45)) + 0.14 : Math.max(-1.2, Math.min(1.2, pitch + kick * 0.16));
      model.group.getWorldQuaternion(_mq);
      _aim.set(0, Math.sin(upA), Math.cos(upA)).applyQuaternion(_mq).normalize();
      held.gun.updateWorldMatrix(true, false);
      held.gun.getWorldQuaternion(_gq);
      levelWeaponQuat(_aim, knife, _tq);
      _rq.copy(_tq).multiply(_gq.invert());
      _rq2.copy(_ID).slerp(_rq, Math.min(1, act.aimW || 0) || 1);
      turnBoneWorld(model, model._bones.mixamorigRightHand, _rq2);
    }
  }
  if (held && held.kind === 'knife' && act.slashT > 0) slashArm(model, act, step);
  else act.slashT = 0;
  // Cabeça reta parado em idle (com ou sem arma); dança, agachado, andar e recarga ficam como estão.
  // Depois do aimArms: pescoço e cabeça na postura reta do 'parado' (sem pitch pra cima, roll ou yaw).
  if (upright) {
    if (gunUp && !act.reload) uprightVinilBone(model, 'mixamorigNeck');
    uprightVinilBone(model, 'mixamorigHead');
  }
}

function fadeUpper(model, name, timeScale, once) {
  const act = model._act;
  const acts = model._actions;
  const next = name ? acts[name] : null;
  if (next) next.setEffectiveTimeScale(timeScale || 1);
  if ((act.upName || '') === (next ? name : '')) return;
  const prev = act.upName ? acts[act.upName] : null;
  act.upName = next ? name : '';
  if (next) {
    next.enabled = true;
    next.reset();
    next.setEffectiveWeight(1);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = !!once;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, FADE, false);
    else next.fadeIn(FADE);
  } else if (prev) prev.fadeOut(FADE);
}

function fadeTo(model, name, opts) {
  const act = model._act;
  const next = model._actions[name];
  if (!next) return;
  next.setEffectiveTimeScale(opts.timeScale != null ? opts.timeScale : 1);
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

// Contato dos pés com o chão. Os clipes do Mixamo afundam um pouco (walk/run ~2–3,5 cm) e o
// crouch_walk afunda até ~5 cm no meio do passo e ~13 cm quando a ponta do pé esquerdo
// dobra pra baixo perto do fim do ciclo. Mede o ponto mais baixo da malha das pernas/pés
// (vértices presos a coxa, canela, pé e dedos) no espaço do boneco e, se estiver abaixo de
// y = 0, sobe o fit só o necessário. Não mexe em osso nenhum, então a pose inclinada do
// agachado continua igual e nada acumula (sem balanço de boneco de posto).
const _footV = new THREE.Vector3();
const _footInv = new THREE.Matrix4();
function footVertexIndex(mesh) {
  if (mesh.userData.footIdx) return mesh.userData.footIdx;
  const geo = mesh.geometry;
  const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const bones = mesh.skeleton.bones;
  // Só amostra os pontos extremos da sola/dedos/calcanhar (~30–48 vértices no total,
  // em vez de milhares de vértices da perna inteira) pra não derrubar o FPS na CPU.
  const buckets = new Map();
  for (let b = 0; b < bones.length; b++) {
    if (/Foot|Toe/.test(bones[b].name)) buckets.set(b, []);
  }
  for (let i = 0; i < pos.count; i++) {
    let bestB = -1, bestW = 0;
    for (let k = 0; k < 4; k++) {
      const b = si.getComponent(i, k), w = sw.getComponent(i, k);
      if (w > bestW) { bestW = w; bestB = b; }
    }
    const list = buckets.get(bestB);
    if (list && bestW > 0.35) list.push(i);
  }
  const picked = new Set();
  for (const list of buckets.values()) {
    if (!list.length) continue;
    // 6 pontos mais baixos (sola) + 2 mais à frente e 2 mais atrás da metade inferior (ponta/calcanhar)
    list.sort((a, b) => pos.getY(a) - pos.getY(b));
    for (let j = 0; j < Math.min(6, list.length); j++) picked.add(list[j]);
    const low = list.slice(0, Math.max(6, Math.ceil(list.length * 0.4)));
    low.sort((a, b) => pos.getZ(b) - pos.getZ(a));
    for (let j = 0; j < Math.min(2, low.length); j++) picked.add(low[j]);
    for (let j = Math.max(0, low.length - 2); j < low.length; j++) picked.add(low[j]);
  }
  const idx = Array.from(picked);
  mesh.userData.footIdx = idx;
  return idx;
}
function lowestFootY(group, mesh) {
  const idx = footVertexIndex(mesh);
  if (!idx.length) return 0;
  // updateMatrixWorld (e não updateWorldMatrix) pra atualizar os filhos: no modo 'attached'
  // o SkinnedMesh só recalcula o bindMatrixInverse no próprio updateMatrixWorld.
  group.updateWorldMatrix(true, false);
  group.updateMatrixWorld(true);
  mesh.skeleton.update();
  _footInv.copy(group.matrixWorld).invert();
  let minY = Infinity;
  for (let n = 0; n < idx.length; n++) {
    mesh.getVertexPosition(idx[n], _footV);
    mesh.localToWorld(_footV);
    _footV.applyMatrix4(_footInv);
    if (_footV.y < minY) minY = _footV.y;
  }
  return minY;
}
function keepFeetOnGround(group, fit, state, dt) {
  if (!group.visible) return;
  const mesh = findSkin(fit);
  if (!mesh || !mesh.skeleton || fit.userData.groundY == null) return;
  fit.position.y = fit.userData.groundY;
  const min = lowestFootY(group, mesh);
  const lift = min < 0 ? -min : 0;
  if (lift > 0) fit.position.y = fit.userData.groundY + lift;
  state.footLift = lift;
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

// Desempenho (DOC-54): os 5 bonecos da vitrine são SkinnedMesh de ~14 mil triângulos com
// frustumCulled = false (o osso tira a malha da caixa de bind). Eram desenhados 2× por quadro
// (cena + mapa de sombra), mais o mixer e o pé no chão, mesmo de costas pra praça ou do outro
// lado da ilha: ~140 mil dos ~260 mil triângulos do quadro. Agora cada boneco tem um teste
// próprio contra o frustum da câmera com uma esfera folgada (corpo animado + sombra no chão).
// Fora dela: invisível (sem draw, sem sombra) e sem mixer. Longe: continua visível, mas sem
// lançar sombra (a 30+ m ela tem poucos pixels).
const SHOWCASE_CULL_R = 3.5; // corpo ~2 m + sombra do sol (~1,5 m) + folga do andar/dança
const SHOWCASE_SHADOW_FAR = 30;
const _scFrustum = new THREE.Frustum();
const _scPV = new THREE.Matrix4();
const _scSphere = new THREE.Sphere();
let _scCam = null;
function showcaseCamera(scene) { // a câmera do jogo é filha da cena (main.js: scene.add(camera))
  if (_scCam && _scCam.parent === scene) return _scCam;
  _scCam = scene.children.find((o) => o.isPerspectiveCamera) || null;
  return _scCam;
}

export function tickVinilShowcase(scene, dt) {
  if (!FLAG || !scene || !sourceModel || !sourceModel._template || !sourceModel._fitPose) return;
  if (!showcase) showcase = buildShowcase();
  if (showcase.parent !== scene) scene.add(showcase);
  const step = Math.max(0, Math.min(0.05, dt || 0));
  const cam = showcaseCamera(scene);
  if (cam) {
    cam.updateMatrixWorld(); // a posição desta quadro já foi definida (quartelThirdPerson)
    _scFrustum.setFromProjectionMatrix(_scPV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }
  for (const npc of showcase.userData.npcs) {
    if (cam) {
      _scSphere.center.copy(npc.group.position).add(showcase.position); _scSphere.center.y += 1;
      _scSphere.radius = SHOWCASE_CULL_R;
      if (!_scFrustum.intersectsSphere(_scSphere)) { npc.group.visible = false; npc.clock += step; continue; }
      npc.group.visible = true;
      if (npc.mesh) npc.mesh.castShadow = cam.position.distanceTo(_scSphere.center) < SHOWCASE_SHADOW_FAR;
    }
    stepShowcase(npc, step);
  }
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
    fit.position.set(pose.x, pose.y, pose.z);
    fit.userData.groundY = pose.y;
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
    // O agachado da praça fica parado no mesmo quadro inclinado do jogador agachado parado.
    const action = actions[spec.clip] || actions.idle;
    if (action) {
      action.enabled = true;
      action.setLoop(spec.clip === 'reload' ? THREE.LoopOnce : THREE.LoopRepeat, spec.clip === 'reload' ? 1 : Infinity);
      action.clampWhenFinished = spec.clip === 'reload';
      action.play();
      if (spec.crouchIdle) { action.time = CROUCH_FRAME; action.paused = true; }
    }
    root.add(group);
    npcs.push({ spec, group, fit, body, mesh, mixer, actions, action, face, mode: 'play', pause: 0, clock: Math.random() * 4 });
  }
  root.userData.npcs = npcs;
  return root;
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
  if (spec.clip === 'idle') straightenVinilHead(npc.group, npc.headBone || (npc.headBone = findBone(npc.body, 'mixamorigHead')));
  // Agachado da praça: crouch_walk pausado no mesmo quadro inclinado. Sem a soma no spine,
  // que acumulava e fazia o tronco balançar (boneco de posto).
  if (spec.crouchIdle && npc.action) npc.action.time = CROUCH_FRAME;
  if (spec.clip !== 'dance') {
    if (spec.crouchIdle && npc.footLift != null) npc.fit.position.y = npc.fit.userData.groundY + npc.footLift;
    else keepFeetOnGround(npc.group, npc.fit, npc, dt);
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

// ---------------- Arma na mão em 3ª pessoa (?boneco=vinil) ----------------
function addSplit(mixer, actions, clip, upper) {
  const tracks = clip.tracks.filter((t) => ARM_TRACK.test(t.name) === upper);
  if (!tracks.length) return;
  const part = new THREE.AnimationClip(clip.name + (upper ? '_U' : '_L'), clip.duration, tracks);
  const action = mixer.clipAction(part);
  action.enabled = true;
  actions[part.name] = action;
}

// Mede a mão direita numa pose de referência (no espaço do boneco). A arma é presa ao osso
// de modo que, nessa pose, o cano aponta pra frente do boneco com o cabo na palma.
function calibrateHands(model) {
  const hand = model._bones && model._bones.mixamorigRightHand;
  if (!hand) return;
  const mixer = model._mixer;
  const g = model.group;
  const saved = { x: g.position.x, y: g.position.y, z: g.position.z, rx: g.rotation.x, ry: g.rotation.y, rz: g.rotation.z };
  g.position.set(0, 0, 0);
  g.rotation.set(0, 0, 0);
  const sample = (name, t) => {
    const a = model._actions[name];
    if (!a) return null;
    mixer.stopAllAction();
    a.reset();
    a.setEffectiveWeight(1);
    a.play();
    mixer.setTime(t);
    g.updateMatrixWorld(true);
    return new THREE.Matrix4().copy(g.matrixWorld).invert().multiply(hand.matrixWorld);
  };
  model._handRef = { gun: sample('pistol_idle', 0.5) };
  mixer.stopAllAction();
  if (model._actions.idle) model._actions.idle.reset().play();
  mixer.setTime(0);
  if (model._act) model._act.name = '';
  g.position.set(saved.x, saved.y, saved.z);
  g.rotation.set(saved.rx, saved.ry, saved.rz);
  g.updateMatrixWorld(true);
}

function holdWeapon(model, gun, kind) {
  const prev = model._held;
  if (prev && prev.gun === gun) return;
  if (prev && prev.gun.parent) prev.gun.parent.remove(prev.gun);
  model._held = null;
  model._wantHold = null;
  if (!gun) return;
  const hand = model._bones && model._bones.mixamorigRightHand;
  const ref = model._handRef && model._handRef.gun;
  if (!hand || !ref) { model._wantHold = { gun, kind }; return; }
  if (gun.parent) gun.parent.remove(gun);
  gun.position.set(0, 0, 0);
  gun.quaternion.identity();
  gun.scale.set(1, 1, 1);
  gun.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gun);
  const muzzle = new THREE.Vector3(0, kind === 'pistol' ? 0 : 0.01, isFinite(box.max.z) ? box.max.z : 0.3);
  const hp = new THREE.Vector3(), hq = new THREE.Quaternion(), hs = new THREE.Vector3();
  ref.decompose(hp, hq, hs);
  const palm = hp.clone().addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(hq), PALM);
  const want = new THREE.Matrix4();
  if (kind === 'knife') {
    want.makeRotationY(Math.PI); // a lâmina da faca do jogo fica no −Z: vira pra frente, cabo na palma
    want.setPosition(palm.x, palm.y, palm.z + 0.08);
  } else {
    const gp = GRIP[kind] || GRIP.pistol;
    want.makeTranslation(palm.x - gp[0], palm.y - gp[1], palm.z - gp[2]);
  }
  const local = new THREE.Matrix4().copy(ref).invert().multiply(want);
  local.decompose(gun.position, gun.quaternion, gun.scale);
  gun.visible = true;
  // malha presa num osso: a caixa de corte fica na pose de bind, então nunca descarta por frustum
  gun.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  hand.add(gun);
  model._held = { gun, kind, muzzle };
}

function heldMuzzle(model, out) {
  const held = model._held;
  if (!held || held.kind === 'knife' || !held.gun.parent) return null;
  held.gun.updateWorldMatrix(true, false);
  return held.gun.localToWorld((out || new THREE.Vector3()).copy(held.muzzle));
}

const _bq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _gq = new THREE.Quaternion();
const _mq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _rq2 = new THREE.Quaternion();
const _fwd = new THREE.Vector3(), _aim = new THREE.Vector3(), _ax = new THREE.Vector3();
const _ID = new THREE.Quaternion();

function remember(model, bone) {
  const fix = model._fix || (model._fix = new Map());
  if (!fix.has(bone)) fix.set(bone, bone.quaternion.clone());
}
function restoreFix(model) { // desfaz os giros do quadro anterior antes do mixer (nada acumula)
  const fix = model._fix;
  if (!fix || !fix.size) return;
  for (const [bone, q] of fix) bone.quaternion.copy(q);
  fix.clear();
}
// Gira o osso no espaço do mundo: novo = rot * atual.
function turnBoneWorld(model, bone, rot) {
  if (!bone || !bone.parent) return;
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_bq);
  bone.parent.getWorldQuaternion(_pq);
  remember(model, bone);
  bone.quaternion.copy(_pq.invert()).multiply(rot).multiply(_bq);
}

const _up = new THREE.Vector3(0, 1, 0), _xa = new THREE.Vector3(), _ya = new THREE.Vector3(), _za = new THREE.Vector3();
const _bm = new THREE.Matrix4(), _tq = new THREE.Quaternion();

function applyDirectionalPosture(model, hipYaw, backLean, strafeTilt) {
  const bones = model._bones;
  if (!bones) return;
  model.group.getWorldQuaternion(_mq);
  if (Math.abs(hipYaw) > 0.002 && bones.mixamorigHips) {
    _ax.set(0, 1, 0).applyQuaternion(_mq);
    _rq.setFromAxisAngle(_ax, hipYaw);
    turnBoneWorld(model, bones.mixamorigHips, _rq);
    // Compensa o giro do quadril na coluna pra peito, cabeça e arma ficarem sempre retos na mira
    const parts = [
      [bones.mixamorigSpine, -hipYaw * 0.45],
      [bones.mixamorigSpine1, -hipYaw * 0.35],
      [bones.mixamorigSpine2, -hipYaw * 0.20],
    ];
    for (const [b, ang] of parts) {
      if (!b) continue;
      _rq.setFromAxisAngle(_ax, ang);
      turnBoneWorld(model, b, _rq);
    }
  }
  const midSpine = bones.mixamorigSpine1 || bones.mixamorigSpine;
  if (midSpine && Math.abs(backLean) > 0.002) {
    _ax.set(1, 0, 0).applyQuaternion(_mq);
    _rq.setFromAxisAngle(_ax, backLean);
    turnBoneWorld(model, midSpine, _rq);
  }
  if (bones.mixamorigSpine && Math.abs(strafeTilt) > 0.002) {
    _ax.set(0, 0, 1).applyQuaternion(_mq);
    _rq.setFromAxisAngle(_ax, strafeTilt);
    turnBoneWorld(model, bones.mixamorigSpine, _rq);
  }
}

// Quanto os braços abrem pra direita do boneco (rad), pra arma aparecer limpa e legível na câmera de ombro
const SWING = { pistol: 0.36, rifle: 0.44, sniper: 0.46, knife: 0.42 };
// Quanto os braços abaixam (rad) pra arma ficar abaixo do focinho do porco, sem encostar
const ARM_DROP = { pistol: 0.85, rifle: 0.85, sniper: 0.85, knife: 0.85 };
function gunForward(held, out) {
  held.gun.updateWorldMatrix(true, false);
  held.gun.getWorldQuaternion(_gq);
  return (held.kind === 'knife' ? out.set(0, 0, -1) : out.set(0, 0, 1)).applyQuaternion(_gq); // faca: lâmina no −Z
}
function levelWeaponQuat(aimDir, isKnife, out) {
  // Base ortonormal com roll = 0 (eixo +Y da arma sempre no plano vertical do mundo).
  // No espaço das armas: +Z = cano (faca: -Z = lâmina), +Y = cima, +X = esquerda do boneco.
  _za.copy(aimDir).normalize();
  _xa.crossVectors(_up, _za);
  if (_xa.lengthSq() < 1e-6) _xa.set(1, 0, 0);
  else _xa.normalize();
  _ya.crossVectors(_za, _xa).normalize();
  if (isKnife) { _xa.negate(); _za.negate(); }
  _bm.makeBasis(_xa, _ya, _za);
  return out.setFromRotationMatrix(_bm);
}
function aimArms(model, held, pitch, w, kick) {
  const bones = model._bones;
  const chest = bones.mixamorigSpine2 || bones.mixamorigSpine1 || bones.mixamorigSpine;
  const knife = held.kind === 'knife';
  const blend = Math.min(1, w);
  model.group.getWorldQuaternion(_mq);
  const up = knife ? Math.max(-0.45, Math.min(0.45, pitch * 0.45)) + 0.14 : Math.max(-1.2, Math.min(1.2, pitch + kick * 0.16));
  _aim.set(0, Math.sin(up), Math.cos(up)).applyQuaternion(_mq).normalize();
  // 1) peito acompanha o pitch do olhar (compensa a inclinada do agachado sem torcer lateralmente)
  if (chest) {
    const curFwd = gunForward(held, _fwd);
    _rq.setFromUnitVectors(curFwd, _aim);
    _rq2.copy(_ID).slerp(_rq, blend * 0.65);
    turnBoneWorld(model, chest, _rq2);
  }
  // 2) os dois braços abrem pra direita (a arma sai de trás do corpo na câmera de ombro)
  const sw = (SWING[held.kind] || 0.36) * blend;
  _ax.set(0, 1, 0).applyQuaternion(_mq);
  _rq.setFromAxisAngle(_ax, -sw);
  turnBoneWorld(model, bones.mixamorigRightArm, _rq);
  turnBoneWorld(model, bones.mixamorigLeftArm, _rq);
  // 2b) abaixa os dois braços: a arma desce do focinho/bochecha pro peito, com folga em pé e agachado
  const dn = (ARM_DROP[held.kind] || 0.85) * blend;
  _ax.set(0, 0, 1).applyQuaternion(_mq);
  _rq.setFromAxisAngle(_ax, dn);
  turnBoneWorld(model, bones.mixamorigRightArm, _rq);
  turnBoneWorld(model, bones.mixamorigLeftArm, _rq);
  // 3) o punho direito alinha os 3 eixos da arma (cano reto + roll = 0, sempre nivelada em pé e agachado)
  if (bones.mixamorigRightHand) {
    held.gun.updateWorldMatrix(true, false);
    held.gun.getWorldQuaternion(_gq);
    levelWeaponQuat(_aim, knife, _tq);
    _rq.copy(_tq).multiply(_gq.invert());
    _rq2.copy(_ID).slerp(_rq, blend);
    turnBoneWorld(model, bones.mixamorigRightHand, _rq2);
  }
}

const SLASH = 0.32;
function slashArm(model, act, step) {
  act.slashT += step;
  const k = act.slashT / SLASH;
  if (k >= 1) { act.slashT = 0; return; }
  const arm = model._bones.mixamorigRightArm;
  if (!arm) return;
  model.group.getWorldQuaternion(_mq);
  // levanta o braço pra frente e varre da direita pra esquerda (corte)
  const raise = Math.sin(Math.PI * k) * 1.15;
  const sweep = -(k < 0.3 ? (k / 0.3) * 0.7 : k < 0.75 ? 0.7 - ((k - 0.3) / 0.45) * 1.6 : -0.9 * (1 - (k - 0.75) / 0.25)); // +Y gira pra esquerda do boneco
  _ax.set(1, 0, 0).applyQuaternion(_mq);
  _rq.setFromAxisAngle(_ax, -raise);
  _ax.set(0, 1, 0).applyQuaternion(_mq);
  _rq2.setFromAxisAngle(_ax, sweep);
  _rq2.multiply(_rq);
  turnBoneWorld(model, arm, _rq2);
}
