// Boneco de vinil (teste). Malha estática gerada pelo TRELLIS a partir da folha aprovada.
// Liga com ?boneco=vinil na URL. Não entra nas skins e não troca o Docão padrão (makeDocao).
// O GLB não tem esqueleto: o grupo anda com o jogador, inteiro, sem dobrar braço nem perna.
import * as THREE from 'three';

const FLAG = (() => {
  try { return new URLSearchParams(location.search).get('boneco') === 'vinil'; }
  catch (e) { return false; }
})();
export const vinilDollOn = () => FLAG;

const GLB_URL = new URL('./assets/docao-trellis-folha.glb', import.meta.url).href;
// Altura do GLB em pé. O Docão procedural mede ~2,37 com tufinho e contorno;
// 2,28 deixa o vinil na mesma faixa, pés no chão da física (o corpo de colisão é 2,0).
const TARGET_H = 2.28;
// A folha olha para +Z, igual ao Docão procedural (a câmera do Quartel soma π no yaw).
// Conferido no GLB: câmera em +Z vê a cara e o "C!"; em −Z vê a mochila.
const FACE_Y = 0;
// Este export (trimesh) já casa com o glTF: inverter o V estraga a textura. Não inverter.

export function makeVinilDoll() {
  const g = new THREE.Group();
  g.name = 'docao-vinil';
  const arm = () => new THREE.Group();
  const leg = () => { const l = new THREE.Group(); l.position.y = 0.4; return l; };
  const model = {
    group: g,
    arms: [arm(), arm()],
    legs: [leg(), leg()],
    head: new THREE.Group(),
    guns: [],
    rigid: true,
    vinil: true,
  };
  g.userData.vinil = true;
  g.userData.ready = false;
  load(g);
  return model;
}

function load(g) {
  import('./vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    loader.load(GLB_URL, (gltf) => {
      const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!root) { console.warn('Boneco de vinil: GLB sem cena'); return; }
      root.name = 'docao-vinil-mesh';
      root.rotation.y = FACE_Y;
      root.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry;
        if (geo && !geo.attributes.normal) geo.computeVertexNormals();
        const src = o.material;
        const map = src && src.map ? src.map : null;
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.needsUpdate = true;
        }
        // Lambert, igual ao resto da fazenda: o PBR do glTF vem metálico (sem metallicFactor)
        // e a textura some sem mapa de ambiente. Aqui a cor é a da folha.
        o.material = new THREE.MeshLambertMaterial({ map, color: 0xffffff });
        if (src && src.dispose) src.dispose();
        o.castShadow = true;
      });
      fit(root);
      g.add(root);
      g.userData.ready = true;
    }, undefined, (err) => { console.warn('Boneco de vinil: falha ao carregar o GLB', err); });
  }).catch((err) => { console.warn('Boneco de vinil: falha ao abrir o carregador', err); });
}

function fit(root) {
  root.scale.setScalar(1);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const h = (box.max.y - box.min.y) || 1;
  root.scale.setScalar(TARGET_H / h);
  root.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(root);
  const c = fitted.getCenter(new THREE.Vector3());
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= fitted.min.y;
}
