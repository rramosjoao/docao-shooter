// ============================================================
//  Alvos de tiro do Quartel — só com ?boneco=vinil.
//  Módulo independente: monta a raia (perto / médio / longe), anima os alvos que andam,
//  detecta tiro (raio da câmera pelo centro da tela) e golpe de faca (cone curto na frente
//  do jogador), dá o feedback (flash, hitmarker, som, número de dano) e limpa tudo ao sair.
//  main.js só chama tickVinilTargets(dt, ativo, hooks) uma vez por quadro.
//  Não mexe em armas, skins, arsenal, Survival nem História.
// ============================================================
import * as THREE from 'three';

const FLAG = (() => {
  try { return new URLSearchParams(location.search).get('boneco') === 'vinil'; }
  catch (e) { return false; }
})();

// Linha de tiro sugerida: (~-13,5, -4), logo a sudoeste da praça. As fileiras descem pro sul.
const LINE_X = -13.5;
// [x, distância da linha de tiro (m), anda?, amplitude do vai-e-vem (m)]
const LAYOUT = [
  [-16.3, 7, false, 0], [-10.7, 7.5, false, 0],                               // perto: faca e pistola
  [-17.8, 15, false, 0], [-13.5, 16.5, true, 1.6], [-9.2, 15.5, false, 0],    // médio: pistola e fuzil
  [-15.9, 30.5, false, 0], [-13.0, 32.5, true, 1.0],                             // longe: sniper
];
const LINE_Z = -4;
const HP = 100;
const RESET_S = 2.5;
const KNIFE_REACH = 3.0;
const SCALE = 1.35; // alvos um pouco maiores pra ler bem de longe

const DMG = { rifle: 20, pistol: 25, sniper: 100, knife: 40 };
const RATE = { rifle: 0.1, pistol: 0.16, sniper: 1.15, knife: 0.42 };

// geometrias compartilhadas (criadas uma vez)
let G = null;
function geos() {
  if (G) return G;
  const body = new THREE.CylinderGeometry(0.46, 0.46, 0.07, 20); body.rotateX(Math.PI / 2);
  const head = new THREE.CylinderGeometry(0.23, 0.23, 0.07, 16); head.rotateX(Math.PI / 2);
  const ring = new THREE.RingGeometry(0.001, 1, 24);
  G = {
    body, head, ring,
    neck: new THREE.BoxGeometry(0.1, 0.22, 0.05),
    post: new THREE.BoxGeometry(0.09, 0.62, 0.09),
    foot: new THREE.BoxGeometry(0.7, 0.08, 0.42),
    hinge: new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8).rotateZ(Math.PI / 2),
  };
  return G;
}
const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, emissive: 0x000000, ...extra });

let S = null; // estado da raia montada

function buildTarget(def, i, groundAt) {
  const g = geos();
  const [x, dist, moving, amp] = def;
  const z = LINE_Z - dist;
  let gy = groundAt ? (groundAt(x, z) || 0) : 0; if (!(gy >= 0 && gy < 0.6)) gy = 0; // cerca/tronco não serve de chão
  const root = new THREE.Group();
  root.name = 'vinil-alvo-' + i;
  root.position.set(x, gy, z);
  root.scale.setScalar(SCALE);
  // base
  const wood = mat(0x7a4a22), dark = mat(0x3b3633);
  const foot = new THREE.Mesh(g.foot, wood); foot.position.y = 0.04; foot.castShadow = true;
  const post = new THREE.Mesh(g.post, wood); post.position.set(0, 0.08 + 0.31, -0.06);
  const hinge = new THREE.Mesh(g.hinge, dark); hinge.position.set(0, 0.66, 0);
  root.add(foot, post, hinge);
  // placa articulada (dobradiça em y=0,66): cai pra trás quando derrubada
  const pivot = new THREE.Group(); pivot.position.set(0, 0.66, 0);
  root.add(pivot);
  const cream = mat(0xfff4dc), red = mat(0xe63946), yellow = mat(0xffc928), white = mat(0xffffff);
  const body = new THREE.Mesh(g.body, cream); body.position.set(0, 0.5, 0); body.castShadow = true;
  const ring1 = new THREE.Mesh(g.ring, red); ring1.scale.setScalar(0.31); ring1.position.set(0, 0.5, 0.037);
  const ring2 = new THREE.Mesh(g.ring, cream); ring2.scale.setScalar(0.2); ring2.position.set(0, 0.5, 0.039);
  const ring3 = new THREE.Mesh(g.ring, red); ring3.scale.setScalar(0.1); ring3.position.set(0, 0.5, 0.041);
  const neck = new THREE.Mesh(g.neck, wood); neck.position.set(0, 1.02, -0.01);
  const headRim = new THREE.Mesh(g.head, red); headRim.position.set(0, 1.27, 0); headRim.scale.set(1.12, 1.12, 1); headRim.castShadow = true;
  const head = new THREE.Mesh(g.head, yellow); head.position.set(0, 1.27, 0.012); head.scale.set(0.86, 0.86, 1);
  const headDot = new THREE.Mesh(g.ring, red); headDot.scale.setScalar(0.08); headDot.position.set(0, 1.27, 0.05);
  // costas da placa (pra quando cai e mostra o verso): madeira
  pivot.add(body, ring1, ring2, ring3, neck, headRim, head, headDot);
  const flashMats = [cream, red, yellow];
  root.userData.t = i;
  S.group.add(root);
  return {
    i, root, pivot, x, z, gy, moving, amp, dist,
    phase: i * 1.7, speed: moving ? (dist > 25 ? 0.55 : 0.8) : 0,
    hp: HP, state: 'up', t: 0, fall: 0, wobble: 0, flash: 0, flashMats,
    cx: x,
  };
}

function ensureDom() {
  if (document.getElementById('vinilTargetsUi')) return document.getElementById('vinilTargetsUi');
  const ui = document.createElement('div');
  ui.id = 'vinilTargetsUi';
  ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9';
  ui.innerHTML = '<div id="vtCross" style="position:absolute;left:50%;top:50%;width:22px;height:22px;transform:translate(-50%,-50%)">'
    + '<i style="position:absolute;left:10px;top:0;width:2px;height:7px;background:#fff;box-shadow:0 0 2px #000"></i>'
    + '<i style="position:absolute;left:10px;bottom:0;width:2px;height:7px;background:#fff;box-shadow:0 0 2px #000"></i>'
    + '<i style="position:absolute;top:10px;left:0;height:2px;width:7px;background:#fff;box-shadow:0 0 2px #000"></i>'
    + '<i style="position:absolute;top:10px;right:0;height:2px;width:7px;background:#fff;box-shadow:0 0 2px #000"></i>'
    + '<b style="position:absolute;left:10px;top:10px;width:2px;height:2px;background:#ff3b3b"></b></div>'
    + '<div id="vtHit" style="position:absolute;left:50%;top:50%;width:48px;height:48px;transform:translate(-50%,-50%);opacity:0;transition:opacity .12s">'
    + [45, -45, -45, 45].map((r, k) => {
      const pos = [['-9px', '-9px'], ['9px', '-9px'], ['-9px', '9px'], ['9px', '9px']][k];
      const tx = k === 1 || k === 3 ? '9px' : '-9px', ty = k >= 2 ? '9px' : '-9px';
      return '<i data-k="' + k + '" style="position:absolute;left:50%;top:50%;width:11px;height:3px;margin:-1.5px 0 0 -5.5px;background:#fff;border-radius:1px;box-shadow:0 0 2px #000;transform:translate(' + tx + ',' + ty + ') rotate(' + r + 'deg)"></i>';
    }).join('') + '</div>'
    + '<div id="vtScore" style="position:absolute;left:50%;top:14px;transform:translateX(-50%);font:800 15px Fredoka, Trebuchet MS, Arial, sans-serif;color:#fff;background:rgba(42,20,16,.62);padding:4px 12px;border-radius:10px;text-shadow:0 1px 2px #000;display:none"></div>';
  document.body.appendChild(ui);
  return ui;
}

let audioCtx = null;
function ping(kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    const ac = audioCtx; if (ac.state === 'suspended') ac.resume().catch(() => {});
    const t0 = ac.currentTime;
    const o = ac.createOscillator(), gn = ac.createGain();
    if (kind === 'wood') { o.type = 'triangle'; o.frequency.setValueAtTime(220, t0); o.frequency.exponentialRampToValueAtTime(120, t0 + 0.12); }
    else if (kind === 'down') { o.type = 'square'; o.frequency.setValueAtTime(520, t0); o.frequency.exponentialRampToValueAtTime(140, t0 + 0.28); }
    else { o.type = 'sine'; o.frequency.setValueAtTime(kind === 'head' ? 2400 : 1500, t0); o.frequency.exponentialRampToValueAtTime(kind === 'head' ? 1500 : 900, t0 + 0.16); }
    gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(kind === 'down' ? 0.22 : 0.18, t0 + 0.006); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === 'down' ? 0.32 : 0.2));
    o.connect(gn); gn.connect(ac.destination); o.start(t0); o.stop(t0 + 0.36);
  } catch (e) { /* sem áudio, segue */ }
}

function spawn(hooks) {
  const group = new THREE.Group(); group.name = 'vinil-alvos';
  S = { group, targets: [], hooks, pops: [], clock: 0, slot: 2, held: false, nextShot: 0, knifeCd: 0, hits: 0, downs: 0, heads: 0, score: 0, hitUiT: 0, lastShot: null };
  hooks.scene.add(group);
  LAYOUT.forEach((def, i) => S.targets.push(buildTarget(def, i, hooks.groundAt)));
  ensureDom();
  window.addEventListener('mousedown', onDown, true);
  window.addEventListener('mouseup', onUp, true);
  window.addEventListener('keydown', onKey, true);
  window.__vinilTargets = api;
  requestAnimationFrame(watchLeave);
}
// O loop do main.js só chama o tick enquanto state === 'playing'. Ao sair do Quartel (menu),
// confere aqui se o HUD do Quartel sumiu e limpa a raia.
function watchLeave() {
  if (!S) return;
  if (!document.body.classList.contains('quartel-on') || !S.group.parent) { dispose(); return; }
  requestAnimationFrame(watchLeave);
}

function dispose() {
  if (!S) return;
  window.removeEventListener('mousedown', onDown, true);
  window.removeEventListener('mouseup', onUp, true);
  window.removeEventListener('keydown', onKey, true);
  for (const p of S.pops) removePop(p);
  const mats = new Set();
  S.group.traverse((o) => { if (o.isMesh && o.material) mats.add(o.material); });
  for (const m of mats) m.dispose();
  if (S.group.parent) S.group.parent.remove(S.group);
  const ui = document.getElementById('vinilTargetsUi'); if (ui) ui.remove();
  S = null;
  if (window.__vinilTargets === api) delete window.__vinilTargets;
}

function removePop(p) {
  if (p.sp.parent) p.sp.parent.remove(p.sp);
  p.sp.material.map.dispose(); p.sp.material.dispose();
}

function popup(t, text, head, down) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
  const x = cv.getContext('2d');
  x.font = '900 ' + (down ? 50 : 62) + 'px Fredoka, "Trebuchet MS", Arial, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 10; x.strokeStyle = '#2a1410';
  x.strokeText(text, 128, 52); x.fillStyle = down ? '#ff6b5b' : head ? '#ffd23a' : '#ffffff'; x.fillText(text, 128, 52);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
  sp.renderOrder = 999;
  const s = down ? 0.075 : head ? 0.085 : 0.065;
  sp.scale.set(s * 2.67, s, 1);
  sp.position.set(t.cx, t.gy + 2.45, t.z);
  S.hooks.scene.add(sp);
  S.pops.push({ sp, age: 0 });
}

function showHitmarker(kind) { // kind: hit | head | down
  const el = document.getElementById('vtHit'); if (!el) return;
  const col = kind === 'down' ? '#ff3b3b' : kind === 'head' ? '#ffd23a' : '#ffffff';
  for (const i of el.children) i.style.background = col;
  el.style.opacity = '1';
  S.hitUiT = 0.16;
}

function updateScore() {
  const el = document.getElementById('vtScore'); if (!el) return;
  el.style.display = 'block';
  el.textContent = '🎯 ' + S.score + ' pts · ' + S.downs + ' derrubados · ' + S.heads + ' na cabeça';
}

// ---------- entrada ----------
function typingNow() {
  const a = document.activeElement;
  return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable));
}
function onKey(e) {
  if (!S || typingNow()) return;
  if (e.code === 'Digit1') S.slot = 1;
  else if (e.code === 'Digit2') S.slot = 2;
  else if (e.code === 'Digit3') S.slot = 3;
  else if (e.code === 'Digit4') S.slot = 4;
}
function onDown(e) {
  if (!S || e.button !== 0) return;
  const cv = document.getElementById('game');
  if (cv && e.target !== cv) return;
  if (S.hooks.panel && S.hooks.panel()) return;
  if (typingNow()) return;
  S.held = true;
  fire();
}
function onUp(e) { if (S && e.button === 0) S.held = false; }

const weaponKey = () => (S.hooks.weapon ? S.hooks.weapon() : S.slot === 1 ? 'rifle' : S.slot === 3 ? 'knife' : S.slot === 4 ? 'sniper' : 'pistol');

// ---------- raios ----------
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const _c = new THREE.Vector3(), _n = new THREE.Vector3(), _tmp = new THREE.Vector3();

// raio x disco (centro c, normal n, raio r). Devolve distância ou -1.
function rayDisc(o, d, c, n, r) {
  const den = d.dot(n);
  if (Math.abs(den) < 1e-6) return -1;
  _tmp.copy(c).sub(o);
  const t = _tmp.dot(n) / den;
  if (t < 0) return -1;
  _tmp.copy(d).multiplyScalar(t).add(o).sub(c);
  return _tmp.lengthSq() <= r * r ? t : -1;
}

// mundo local da placa: a placa gira junto com pivot.rotation.x (cai pra trás) e root anda em x
function plateFrame(t) {
  t.pivot.updateWorldMatrix(true, false);
}
const _pm = new THREE.Matrix4(), _im = new THREE.Matrix4();
function hitTargetRay(t, o, d) {
  if (t.state !== 'up') return null;
  plateFrame(t);
  _pm.copy(t.pivot.matrixWorld); _im.copy(_pm).invert();
  const lo = _o.copy(o).applyMatrix4(_im);
  const ld = _d.copy(d).transformDirection(_im);
  // guarda cópias porque _o/_d são reaproveitados
  const ox = lo.x, oy = lo.y, oz = lo.z, dx = ld.x, dy = ld.y, dz = ld.z;
  // cabeça primeiro (é o disco de cima)
  _c.set(0, 1.27, 0.0);
  let th = rayDiscLocal(ox, oy, oz, dx, dy, dz, 0, 1.27, 0, 0.245);
  let tb = rayDiscLocal(ox, oy, oz, dx, dy, dz, 0, 0.5, 0, 0.46);
  if (th < 0 && tb < 0) return null;
  if (th >= 0 && (tb < 0 || th <= tb)) return { t: th, head: true };
  return { t: tb, head: false };
}
function rayDiscLocal(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  // disco no plano z = cz, normal +z
  if (Math.abs(dz) < 1e-6) return -1;
  const tt = (cz - oz) / dz;
  if (tt < 0) return -1;
  const px = ox + dx * tt - cx, py = oy + dy * tt - cy;
  return px * px + py * py <= r * r ? tt : -1;
}

// Parede na frente do alvo? Raycast só nas malhas visíveis do mundo (wallDistance do jogo também
// pega a malha invisível de sombra, que cobre o mapa inteiro e bloquearia tiros à toa).
const _rc = new THREE.Raycaster();
function worldMeshes() {
  const now = performance.now();
  if (S.world && now - S.worldT < 4000) return S.world;
  const list = [];
  S.hooks.scene.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || !o.visible) return;
    for (let q = o; q; q = q.parent) { if (!q.visible) return; if (q === S.group || q === S.hooks.camera) return; }
    const n = o.name || '';
    if (n.startsWith('sombra')) return;
    list.push(o);
  });
  S.world = list; S.worldT = now;
  return list;
}
function worldBlockDist(o, d, far) {
  _rc.set(o, d); _rc.far = far; _rc.near = 0;
  const hs = _rc.intersectObjects(worldMeshes(), false);
  for (const h of hs) {
    if (h.distance < 0.3) continue; // o que estiver colado na câmera (arma na mão) não conta
    let doll = false;
    for (let q = h.object; q; q = q.parent) if (q.userData && (q.userData.vinil || q.userData.vinilDoll)) { doll = true; break; }
    if (doll) continue;
    return h.distance;
  }
  return Infinity;
}

function fire() {
  if (!S) return;
  const hooks = S.hooks, cam = hooks.camera, p = hooks.player;
  if (!p || !p.alive) return;
  const now = performance.now() / 1000;
  if (now < S.nextShot) return;
  const wk = weaponKey();
  S.nextShot = now + RATE[wk] * 0.9;
  if (wk === 'knife') { knife(); return; }
  cam.getWorldDirection(_n);
  const o = cam.position, d = _n;
  let best = null, bestT = Infinity;
  for (const t of S.targets) {
    const h = hitTargetRay(t, o, d);
    if (h && h.t < bestT) { bestT = h.t; best = { t, head: h.head }; }
  }
  S.lastShot = { wk, hit: !!best };
  if (!best) return;
  const bestW = bestT * SCALE; // distância local -> mundo (a placa está escalada)
  if (worldBlockDist(o, d, bestW) < bestW - 0.05) return; // parede na frente
  applyHit(best.t, wk, best.head);
}

function knife() {
  const p = S.hooks.player;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  let best = null, bd = Infinity;
  for (const t of S.targets) {
    if (t.state !== 'up') continue;
    const dx = t.cx - p.pos.x, dz = t.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > KNIFE_REACH || dist < 1e-3) continue;
    const dot = (dx * fx + dz * fz) / dist;
    if (dot < Math.cos(1.05)) continue; // cone de ~60° pra cada lado
    if (dist < bd) { bd = dist; best = t; }
  }
  S.lastShot = { wk: 'knife', hit: !!best };
  if (best) applyHit(best, 'knife', false);
}

function applyHit(t, wk, head) {
  let dmg = DMG[wk] * (head && wk !== 'knife' ? 2 : 1);
  const instant = wk === 'sniper' || (head && wk !== 'knife');
  if (instant) dmg = Math.max(dmg, HP);
  t.hp -= dmg;
  t.flash = 1;
  S.hits++;
  if (head) S.heads++;
  S.score += Math.round(dmg) + (head ? 25 : 0);
  const down = t.hp <= 0;
  if (down) {
    t.state = 'falling'; t.t = 0; t.hp = 0; S.downs++; S.score += 50;
  } else {
    t.wobble = 1;
  }
  showHitmarker(down ? 'down' : head ? 'head' : 'hit');
  ping(down ? 'down' : head ? 'head' : wk === 'knife' ? 'wood' : 'metal');
  popup(t, down ? (head ? 'DERRUBOU! CABEÇA' : 'DERRUBOU!') : head ? Math.round(dmg) + '! CABEÇA' : String(Math.round(dmg)), head, down);
  updateScore();
  S.lastHit = { i: t.i, wk, head, dmg, down };
}

// ---------- quadro ----------
function stepTarget(t, dt) {
  if (t.moving && t.state === 'up') {
    t.cx = t.x + Math.sin(S.clock * t.speed + t.phase) * t.amp;
    t.root.position.x = t.cx;
  }
  // flash
  if (t.flash > 0) {
    t.flash = Math.max(0, t.flash - dt * 6);
    for (const m of t.flashMats) m.emissive.setRGB(t.flash, t.flash * 0.95, t.flash * 0.8);
  }
  const P = t.pivot;
  if (t.state === 'up') {
    if (t.wobble > 0) {
      t.wobble = Math.max(0, t.wobble - dt * 2.2);
      P.rotation.x = -Math.sin((1 - t.wobble) * 28) * 0.22 * t.wobble;
      P.rotation.z = Math.sin((1 - t.wobble) * 21) * 0.06 * t.wobble;
    } else if (P.rotation.x !== 0 || P.rotation.z !== 0) { P.rotation.x = 0; P.rotation.z = 0; }
  } else if (t.state === 'falling') {
    t.t += dt;
    const k = Math.min(1, t.t / 0.32);
    const e = 1 - (1 - k) * (1 - k);
    P.rotation.x = -1.5 * e - Math.sin(k * Math.PI) * 0.08;
    P.rotation.z *= 0.8;
    if (k >= 1) { t.state = 'down'; t.t = 0; P.rotation.x = -1.5; P.rotation.z = 0; }
  } else if (t.state === 'down') {
    t.t += dt;
    if (t.t >= RESET_S) { t.state = 'rising'; t.t = 0; }
  } else if (t.state === 'rising') {
    t.t += dt;
    const k = Math.min(1, t.t / 0.45);
    const e = k * k * (3 - 2 * k);
    P.rotation.x = -1.5 * (1 - e) + Math.sin(k * Math.PI) * 0.06;
    if (k >= 1) { t.state = 'up'; P.rotation.x = 0; t.hp = HP; t.wobble = 0; }
  }
}

/**
 * Chamado todo quadro pelo main.js.
 * active = está no Quartel com ?boneco=vinil. hooks = { scene, camera, player, groundAt, wallDistance, panel }.
 */
export function tickVinilTargets(dt, active, hooks) {
  if (!FLAG) return;
  if (!active) { if (S) dispose(); return; }
  if (!S) { if (!hooks || !hooks.scene) return; spawn(hooks); }
  else S.hooks = hooks || S.hooks;
  const step = Math.max(0, Math.min(0.05, dt || 0));
  S.clock += step;
  for (const t of S.targets) stepTarget(t, step);
  for (let i = S.pops.length - 1; i >= 0; i--) {
    const q = S.pops[i]; q.age += step;
    q.sp.position.y += 1.0 * step;
    q.sp.material.opacity = Math.max(0, 1 - Math.max(0, q.age - 0.55) / 0.45);
    if (q.age > 1.0) { removePop(q); S.pops.splice(i, 1); }
  }
  if (S.hitUiT > 0) { S.hitUiT -= step; if (S.hitUiT <= 0) { const el = document.getElementById('vtHit'); if (el) el.style.opacity = '0'; } }
  // tiro automático (fuzil) e faca segurando o clique
  if (S.held) {
    const wk = weaponKey();
    if (wk === 'rifle' || wk === 'knife') fire();
  }
}

const api = {
  get on() { return !!S; },
  info() {
    if (!S) return null;
    return {
      hits: S.hits, downs: S.downs, heads: S.heads, score: S.score, slot: S.slot, weapon: weaponKey(), lastShot: S.lastShot, lastHit: S.lastHit || null,
      targets: S.targets.map((t) => ({ i: t.i, x: +t.cx.toFixed(2), z: +t.z.toFixed(2), y: +t.gy.toFixed(2), dist: t.dist, moving: t.moving, hp: t.hp, state: t.state, rx: +t.pivot.rotation.x.toFixed(2) })),
    };
  },
  // ponto do mundo no centro da cabeça/corpo do alvo i (pra mirar nos testes)
  aimPoint(i, head) {
    if (!S || !S.targets[i]) return null;
    const t = S.targets[i];
    _tmp.set(0, head ? 1.27 : 0.5, 0.04); t.pivot.updateWorldMatrix(true, false); _tmp.applyMatrix4(t.pivot.matrixWorld);
    return [_tmp.x, _tmp.y, _tmp.z];
  },
};
