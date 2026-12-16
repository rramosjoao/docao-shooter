// Primeira pessoa do boneco de vinil no Quartel.
// A mão e a pistola são o GLB do TRELLIS (uma peça só): manga vermelha, mão laranja, pistola rosa.
// Entra na cena da arma (fpScene), com a câmera de FOV 60, desenhada depois do mundo.
// Não gasta munição e não dá dano. Só o balanço, o recuo e a recarga.
import * as THREE from 'three';

const GLB_URL = new URL('./assets/mao-vinil-pistola.glb', import.meta.url).href;

function muzzleFlashMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(32, 32, 1, 32, 32, 30);
  rad.addColorStop(0, 'rgba(255,255,230,1)');
  rad.addColorStop(0.4, 'rgba(255,210,90,0.7)');
  rad.addColorStop(1, 'rgba(255,160,40,0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createVinilFp() {
  const root = new THREE.Group();
  root.name = 'vinil-fp';
  // Canto inferior direito. O cano do GLB aponta para +Z; o giro em Y manda ele para a frente (−Z).
  root.position.set(0.16, -0.16, -0.42);
  const pivot = new THREE.Group();
  // +Z do GLB é o cano. PI vira o cano para a frente (−Z); um pouco a mais puxa a boca para o centro.
  pivot.rotation.set(0.28, Math.PI + 0.16, -0.06);
  pivot.scale.setScalar(0.64);
  root.add(pivot);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: muzzleFlashMap(), color: 0xfff1b0, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  flash.scale.setScalar(0.16);
  flash.position.set(0, 0.22, 0.5);
  flash.renderOrder = 3;
  pivot.add(flash);
  const st = { kick: 0, flash: 0, reload: 0, t: 0, time: 0, shots: 0, reloads: 0, ready: false };
  const home = root.position.clone();
  const baseRot = pivot.rotation.clone();

  import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    loader.load(GLB_URL, (gltf) => {
      const obj = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!obj) return;
      obj.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry;
        if (geo && !geo.attributes.normal) geo.computeVertexNormals();
        const src = o.material;
        const map = src && src.map ? src.map : null;
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.flipY = false;
          map.needsUpdate = true;
        }
        // Lambert, igual ao boneco: o PBR do TRELLIS fica escuro sem mapa de ambiente.
        o.material = new THREE.MeshLambertMaterial({ map, color: 0xffffff, side: THREE.DoubleSide });
        if (src && src.dispose) src.dispose();
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
      });
      obj.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      pivot.add(obj);
      let box = null;
      obj.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box = o.geometry.boundingBox;
      });
      if (box) {
        // Espaço do GLB, antes do giro: a boca do cano é o extremo +Z.
        flash.position.set((box.min.x + box.max.x) * 0.5, box.max.y * 0.62, box.max.z + 0.03);
        flash.scale.setScalar(0.05);
        obj.add(flash);
      }
      st.ready = true;
    }, undefined, (err) => { console.warn('Mão de vinil: falha ao carregar o GLB', err); });
  }).catch((err) => { console.warn('Mão de vinil: falha ao abrir o carregador', err); });

  return {
    group: root,
    state: st,
    shoot() {
      if (st.reload) return false;
      st.kick = 1; st.flash = 1; st.shots++;
      return true;
    },
    reload() {
      if (st.reload) return false;
      st.reload = 1; st.t = 0; st.reloads++;
      return true;
    },
    tick(dt, speed) {
      st.time += dt;
      st.kick = Math.max(0, st.kick - dt * 7);
      st.flash = Math.max(0, st.flash - dt * 14);
      flash.material.opacity = st.flash * 0.95;
      flash.scale.setScalar(0.08 + st.flash * 0.22);
      let dip = 0;
      if (st.reload) {
        st.t += dt;
        const u = st.t;
        if (u < 0.34) dip = u / 0.34;
        else if (u < 0.72) dip = 1;
        else dip = Math.max(0, 1 - (u - 0.72) / 0.38);
        if (u > 1.12) st.reload = 0;
      }
      const s = Math.min(1, (speed || 0) / 4.5);
      const w = st.time * 9;
      root.position.set(
        home.x + Math.sin(w * 0.5) * 0.012 * s + st.kick * 0.02,
        home.y + Math.abs(Math.sin(w)) * 0.018 * s - st.kick * 0.03 - dip * 0.1,
        home.z + st.kick * 0.06 + dip * 0.04,
      );
      root.rotation.x = st.kick * 0.12 + dip * 0.55;
      root.rotation.z = Math.sin(w) * 0.045 * s - st.kick * 0.06 - dip * 0.35;
      root.rotation.y = dip * 0.35;
      pivot.rotation.x = baseRot.x;
      pivot.rotation.y = baseRot.y;
      pivot.rotation.z = baseRot.z;
    },
  };
}
