// Rosto do boneco de vinil. A textura do TRELLIS já traz o feliz.
// As outras expressões são retalhos PNG (assets/vinil-face) compostos por cima,
// nos mesmos texels dos olhos, da sobrancelha e da boca. Sem malha extra no rosto.
// O ciclo troca a cada 3 s. VINIL_FACE_LOOP = false deixa só o feliz.
import * as THREE from 'three';

export const VINIL_FACE_LOOP = true;
export const VINIL_FACE_SEC = 3;
export const VINIL_FACES = ['feliz', 'bravo', 'surpreso', 'triste', 'piscadinha'];

const PATCHES = ['bravo', 'surpreso', 'triste', 'piscadinha', 'blink'];

export function vinilFaceName(now = (typeof performance !== 'undefined' ? performance.now() : 0)) {
  if (!VINIL_FACE_LOOP) return 'feliz';
  const t = now / 1000;
  const slot = Math.floor(t / VINIL_FACE_SEC) % VINIL_FACES.length;
  const phase = t % VINIL_FACE_SEC;
  if (phase < 0.14 && VINIL_FACES[slot] !== 'piscadinha') return 'blink';
  return VINIL_FACES[slot];
}

export function prepareVinilFace(map) {
  const img = map && map.image;
  if (!img || !img.width || typeof document === 'undefined') return null;
  const base = document.createElement('canvas');
  base.width = img.width;
  base.height = img.height;
  base.getContext('2d').drawImage(img, 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(base, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = map.colorSpace || THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = map.wrapS;
  tex.wrapT = map.wrapT;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const state = { tex, base, canvas, ctx, images: {}, name: '' };
  for (const name of PATCHES) {
    const el = new Image();
    el.onload = () => {
      state.images[name] = el;
      if (state.name === name) state.name = '';
    };
    el.src = new URL(`./assets/vinil-face/${name}.png`, import.meta.url).href;
  }
  return state;
}

export function applyVinilFace(state, name) {
  if (!state || state.name === name) return;
  if (name !== 'feliz' && !state.images[name]) return;
  state.name = name;
  const { ctx, canvas, base } = state;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(base, 0, 0);
  const patch = state.images[name];
  if (patch) ctx.drawImage(patch, 0, 0);
  state.tex.needsUpdate = true;
}
