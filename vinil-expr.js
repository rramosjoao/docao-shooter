// DOC-59: Base Neutra (sem C!) + expressões faciais do boneco de vinil. Só entra com ?boneco=vinil.
// As expressões são patches de textura (recorte UV do rosto) compostos num canvas por boneco:
// 0 triângulos extras, 0 draw calls extras, sem decal por cima (o decal antigo do rosto fica escondido).
import * as THREE from 'three';

const FLAG = (() => { try { return new URLSearchParams(location.search).get('boneco') === 'vinil'; } catch (e) { return false; } })();
const DIR = new URL('./assets/docao-mixamo/', import.meta.url).href;
export const VINIL_EXPRS = ['normal', 'blink', 'angry', 'aim', 'hurt', 'happy'];
const LABEL = { auto: 'Auto', normal: 'Normal', blink: 'Piscando', angry: 'Brabo', aim: 'Mirando', hurt: 'Tomando dano', happy: 'Feliz' };
const CYCLE = ['auto', 'normal', 'blink', 'angry', 'aim', 'hurt', 'happy'];

let meta = null, neutralImg = null;
const patchImg = {}; // key -> image
let ready = false;
function loadImg(url) {
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
}
if (FLAG && typeof document !== 'undefined') {
  fetch(DIR + 'vinil-faces.json').then((r) => r.json()).then(async (m) => {
    meta = m;
    const jobs = [loadImg(DIR + 'docao-vinil-base-neutra.jpg').then((im) => { neutralImg = im; })];
    for (const [k, p] of Object.entries(m.patches)) jobs.push(loadImg(DIR + p.file).then((im) => { patchImg[k] = im; }));
    await Promise.all(jobs);
    ready = true;
  }).catch((e) => console.warn('vinil-expr: falha ao carregar', e));
}

function findSkin(root) { let mesh = null; root.traverse((o) => { if (!mesh && o.isSkinnedMesh) mesh = o; }); return mesh; }
function hideDecal(root) { root.traverse((o) => { if (o.name === 'vinil-rosto') o.visible = false; }); }

// Estado de expressão por boneco (canvas próprio, porque cada boneco troca de expressão sozinho)
function ensureState(mesh, neutral) {
  if (mesh.userData._expr) return mesh.userData._expr;
  const mat = mesh.material;
  const baseMap = mat.map;
  const img = baseMap && baseMap.image;
  if (!img || !img.width) return null;
  const S = meta.size;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d');
  if (neutral && neutralImg) g.drawImage(neutralImg, 0, 0, S, S); else g.drawImage(img, 0, 0, S, S);
  const base = document.createElement('canvas'); base.width = S; base.height = S;
  base.getContext('2d').drawImage(c, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = baseMap.flipY; tex.colorSpace = baseMap.colorSpace || THREE.SRGBColorSpace;
  tex.wrapS = baseMap.wrapS; tex.wrapT = baseMap.wrapT; tex.anisotropy = baseMap.anisotropy || 1;
  const m2 = mat.clone(); m2.map = tex; m2.needsUpdate = true;
  mesh.material = m2;
  const st = { canvas: c, ctx: g, base, tex, cur: 'normal', neutral: !!neutral, nextBlink: performance.now() + 800 + Math.random() * 4500, blinkUntil: 0, hurtUntil: 0, angryUntil: 0, lastHp: null };
  mesh.userData._expr = st;
  return st;
}

function setExpr(mesh, name) {
  const st = mesh.userData._expr;
  if (!st || st.cur === name) return;
  const S = meta.size;
  st.ctx.drawImage(st.base, 0, 0);
  if (name !== 'normal') {
    const key = name + '_' + (st.neutral ? 'neu' : 'cls');
    const p = meta.patches[key], im = patchImg[key];
    if (p && im) st.ctx.drawImage(im, p.x, p.y);
  }
  st.tex.needsUpdate = true;
  st.cur = name;
}

// ---------------- Base Neutra na praça ----------------
let neutralNpc = null;
function ensureNeutralNpc(scene) {
  if (neutralNpc) return;
  const sc = scene.getObjectByName('docao-vitrine');
  if (!sc || !sc.userData || !sc.userData.npcs || !sc.userData.npcs.length) return;
  const src = sc.userData.npcs.find((n) => n.spec.id === 'parado') || sc.userData.npcs[0];
  const group = src.group.clone(true);
  // clone() compartilha geometria e material; o material vai ser trocado por um próprio em ensureState
  group.name = 'docao-vitrine-base-neutra';
  // esqueleto: clone copia bones, mas SkinnedMesh clonado continua preso ao esqueleto antigo.
  const srcBones = [], dstBones = [];
  src.group.traverse((o) => srcBones.push(o));
  group.traverse((o) => dstBones.push(o));
  group.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const bones = o.skeleton.bones.map((b) => dstBones[srcBones.indexOf(b)] || b);
    o.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix);
  });
  // tira placas de nome clonadas
  const plates = [];
  group.traverse((o) => { if (o.isSprite) plates.push(o); });
  for (const p of plates) p.parent.remove(p);
  // Mesmo lugar de antes na praça (quando a fonte era o 'recarregando' em x 6,2): x 7,8 · z 1,2.
  group.position.set(7.8, 0, 1.2);
  group.rotation.y = Math.PI; // virado pra praça? mantém de frente para -z? ver
  group.rotation.y = 0;
  sc.add(group);
  const mesh = findSkin(group);
  neutralNpc = { group, mesh, src };
  const plate = makePlate('Base Neutra', 'Sem C! · Preview base');
  plate.position.set(0, 2.58, 0);
  group.add(plate);
}

function makePlate(title, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(15,18,26,0.82)';
  g.beginPath(); g.roundRect(8, 8, 496, 144, 28); g.fill();
  g.strokeStyle = '#f2f2f2'; g.lineWidth = 6; g.stroke();
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '700 54px Fredoka, system-ui, sans-serif';
  g.fillText(title, 256, 74);
  g.fillStyle = '#d8dde8'; g.font = '500 34px Fredoka, system-ui, sans-serif';
  g.fillText(sub, 256, 124);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.5, 0.47, 1);
  sp.name = 'vinil-base-neutra-placa';
  return sp;
}

// ---------------- Tick ----------------
let manual = 0; // índice em CYCLE
let toastEl = null, toastT = 0;
function toast(text) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    Object.assign(toastEl.style, { position: 'fixed', bottom: '140px', left: '50%', transform: 'translateX(-50%)', padding: '6px 16px', borderRadius: '999px', background: 'rgba(15,18,26,0.85)', color: '#fff', font: '700 14px Fredoka, system-ui, sans-serif', border: '2px solid #fff', pointerEvents: 'none', zIndex: '40', transition: 'opacity .25s', opacity: '0' });
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = text; toastEl.style.opacity = '1';
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.opacity = '0'; }, 1800);
}
if (FLAG && typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyL' || e.repeat) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    manual = (manual + 1) % CYCLE.length;
    toast('Expressão: ' + LABEL[CYCLE[manual]] + ' · [L] trocar');
  });
  window.__vinilExpr = {
    set: (name) => { const i = CYCLE.indexOf(name); if (i >= 0) manual = i; return CYCLE[manual]; },
    mode: () => CYCLE[manual],
    player: () => _playerMesh && _playerMesh.userData._expr ? _playerMesh.userData._expr.cur : null,
    neutral: () => neutralNpc && neutralNpc.mesh && neutralNpc.mesh.userData._expr ? neutralNpc.mesh.userData._expr.cur : null,
    ready: () => ready,
  };
}
let _playerMesh = null;
let _lock = null; // expressão travada pra fotos
if (FLAG && typeof window !== 'undefined') window.__vinilExprLock = (n) => { _lock = n; };

function blinkAuto(st, now) {
  if (now >= st.nextBlink) { st.blinkUntil = now + 130; st.nextBlink = now + 3000 + Math.random() * 2500; }
  return now < st.blinkUntil;
}

export function tickVinilExpr(scene, active, playerModel, info) {
  if (!FLAG || !active || !scene || !ready) return;
  const now = performance.now();
  ensureNeutralNpc(scene);
  // jogador
  if (playerModel && playerModel.group && playerModel.group.userData.ready) {
    const mesh = findSkin(playerModel.group);
    if (mesh) {
      hideDecal(playerModel.group);
      const st = ensureState(mesh, false);
      _playerMesh = mesh;
      if (st) {
        const hp = info && info.hp;
        if (hp != null) { if (st.lastHp != null && hp < st.lastHp - 0.01) st.hurtUntil = now + 600; st.lastHp = hp; }
        if (info && info.firing) st.angryUntil = now + 400;
        let name;
        const mode = CYCLE[manual];
        if (_lock) name = _lock;
        else if (mode !== 'auto') name = mode;
        else if (now < st.hurtUntil) name = 'hurt';
        else if (now < st.angryUntil) name = 'angry';
        else if (info && info.aiming) name = 'aim';
        else if (info && info.dancing) name = 'happy';
        else name = blinkAuto(st, now) ? 'blink' : 'normal';
        setExpr(mesh, name);
      }
    }
  }
  // vitrine
  const sc = scene.getObjectByName('docao-vitrine');
  if (sc && sc.userData && sc.userData.npcs) {
    for (const npc of sc.userData.npcs) {
      hideDecal(npc.group);
      if (!npc.mesh) continue;
      const st = ensureState(npc.mesh, false);
      if (!st) continue;
      let name = npc.spec.clip === 'dance' ? 'happy' : 'normal';
      if (name === 'normal' && blinkAuto(st, now)) name = 'blink';
      if (_lock) name = _lock; // trava de foto vale pra todos os bonecos da vitrine
      setExpr(npc.mesh, name);
    }
  }
  if (neutralNpc && neutralNpc.mesh) {
    hideDecal(neutralNpc.group);
    const st = ensureState(neutralNpc.mesh, true);
    if (st) {
      // acompanha a pose do boneco parado
      let name = blinkAuto(st, now) ? 'blink' : 'normal';
      if (_lock) name = _lock;
      setExpr(neutralNpc.mesh, name);
      if (neutralNpc.src && neutralNpc.src.mesh && !neutralNpc.synced) {
        neutralNpc.synced = true;
      }
    }
  }
}
