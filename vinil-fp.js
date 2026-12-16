// Primeira pessoa do vinil no Quartel. Só entra com ?boneco=vinil.
// A pistola é a Pistolinha Leitão que o jogo já desenha (ferrolho rosa, cabo escuro, pente).
// As mãos são as mesmas de makeFPArms. Não carrega o GLB de massinha.
import * as THREE from 'three';
import { toon, outline, basic, makeFPArms } from './docao.js';
import { getSkin } from './skins.js';

const RELOAD = [
  ['tilt', 0.28],
  ['magout', 0.36],
  ['magin', 0.46],
  ['rack', 0.36],
  ['return', 0.30],
];
const RELOAD_LEN = RELOAD.reduce((s, row) => s + row[1], 0);

function smooth(t) {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
}

function addMesh(geo, mat, x, y, z, parent, ol) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  if (ol) outline(mesh, ol);
  return mesh;
}

function buildPistol() {
  const gun = new THREE.Group();
  gun.name = 'vinil-pistola';
  gun.position.set(0, 0.05, -0.04);
  const slide = new THREE.Group();
  slide.name = 'vinil-ferrolho';
  gun.add(slide);
  addMesh(new THREE.BoxGeometry(0.075, 0.08, 0.3), toon(0xff9fb6), 0, 0.03, -0.1, slide, 0.006);
  addMesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), toon(0x7df9ff), 0, 0.085, -0.23, slide, 0.003);
  addMesh(new THREE.BoxGeometry(0.05, 0.025, 0.025), toon(0x22252c), 0, 0.083, 0.03, slide, 0.003);
  const bore = addMesh(new THREE.CircleGeometry(0.014, 10), basic(0x111111), 0, 0.03, -0.252, slide, 0);
  bore.rotation.y = Math.PI;
  addMesh(new THREE.BoxGeometry(0.07, 0.05, 0.26), toon(0x3b3f4a), 0, -0.02, -0.08, gun, 0.006);
  const grip = addMesh(new THREE.BoxGeometry(0.065, 0.17, 0.09), toon(0x3b3f4a), 0, -0.12, 0.03, gun, 0.006);
  grip.rotation.x = 0.22;
  const mag = addMesh(new THREE.BoxGeometry(0.055, 0.16, 0.075), toon(0xff9fb6), 0, -0.14, 0.035, gun, 0.004);
  mag.name = 'vinil-pente';
  mag.rotation.x = 0.22;
  mag.scale.set(0.9, 1, 0.9);
  const spare = addMesh(new THREE.BoxGeometry(0.055, 0.16, 0.075), toon(0xff9fb6), 0, -0.42, 0.02, gun, 0.004);
  spare.name = 'vinil-pente-novo';
  spare.rotation.x = 0.22;
  spare.scale.set(0.9, 1, 0.9);
  spare.visible = false;
  return { gun, slide, mag, spare, magHome: mag.position.clone(), spareHome: spare.position.clone() };
}

function buildFlash(slide) {
  const root = new THREE.Group();
  root.name = 'vinil-clarão';
  root.position.set(0, 0.03, -0.28);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfff2c4, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  for (const rot of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(0.028, 0.32), mat);
    ray.rotation.z = rot;
    root.add(ray);
  }
  const core = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), coreMat);
  root.add(core);
  const light = new THREE.PointLight(0xffc56a, 0, 1.4, 2);
  light.position.set(0, 0, -0.02);
  root.add(light);
  slide.add(root);
  return { root, mat, coreMat, light };
}

export function createVinilFp() {
  const root = new THREE.Group();
  root.name = 'vinil-fp';
  const rig = new THREE.Group();
  rig.name = 'vinil-fp-rig';
  root.add(rig);
  const pistol = buildPistol();
  rig.add(pistol.gun);
  const arms = makeFPArms(getSkin('classico'), 'pistol');
  arms.name = 'vinil-maos';
  const support = arms.userData.support;
  arms.position.set(0, 0.09, -0.04);
  if (support) support.position.set(0.06, 0.06, -0.02);
  rig.add(arms);
  const flash = buildFlash(pistol.slide);
  const brass = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.028, 6), toon(0xd9a441));
  brass.name = 'vinil-capsula';
  brass.visible = false;
  rig.add(brass);
  const home = new THREE.Vector3(0.24, -0.22, -0.56);
  const st = {
    kick: 0, kickV: 0, flash: 0, reload: 0, t: 0, time: 0,
    shots: 0, reloads: 0, phase: 'ready', brassT: 0,
    brassV: new THREE.Vector3(),
  };
  const supportHome = support ? support.position.clone() : new THREE.Vector3();

  function poseReload(u) {
    let cursor = 0;
    let phase = 'return';
    let local = 1;
    for (const [name, len] of RELOAD) {
      if (u < cursor + len) {
        phase = name;
        local = smooth((u - cursor) / len);
        break;
      }
      cursor += len;
    }
    st.phase = phase;
    const cant = phase === 'tilt' ? local : phase === 'return' ? 1 - local : 1;
    rig.rotation.set(-0.05 * cant, 0.18 * cant, 0.62 * cant);
    rig.position.set(0.02 * cant, 0.045 * cant, 0.03 * cant);
    const mag = pistol.mag;
    const spare = pistol.spare;
    mag.position.copy(pistol.magHome);
    spare.position.copy(pistol.spareHome);
    spare.visible = false;
    mag.visible = true;
    pistol.slide.position.z = 0;
    if (support) support.position.copy(supportHome);
    if (phase === 'magout') {
      mag.position.y = pistol.magHome.y - 0.42 * local;
      mag.position.z = pistol.magHome.z + 0.08 * local;
      mag.visible = local < 0.9;
      if (support) {
        support.position.y = supportHome.y - 0.28 * local;
        support.position.z = supportHome.z + 0.06 * local;
      }
    } else if (phase === 'magin') {
      mag.visible = local > 0.72;
      spare.visible = local <= 0.8;
      const y = THREE.MathUtils.lerp(-0.46, pistol.magHome.y, local);
      spare.position.y = y;
      if (local > 0.72) {
        const seat = smooth((local - 0.72) / 0.28);
        mag.position.y = pistol.magHome.y - 0.16 * (1 - seat);
        const bump = Math.sin(seat * Math.PI) * 0.012;
        pistol.gun.position.y = 0.05 + bump;
      }
      if (support) {
        support.position.y = supportHome.y - 0.28 * (1 - local);
        support.position.z = supportHome.z + 0.05 * (1 - local);
      }
    } else if (phase === 'rack') {
      const pull = Math.sin(local * Math.PI);
      pistol.slide.position.z = pull * 0.1;
      if (support) {
        support.position.set(
          supportHome.x + 0.04,
          supportHome.y + 0.22 * pull,
          supportHome.z - 0.1 * pull,
        );
      }
    }
    if (phase !== 'magin') pistol.gun.position.y = 0.05;
  }

  return {
    group: root,
    state: st,
    shoot() {
      if (st.reload) return false;
      st.kickV = Math.min(3.4, st.kickV + 2.6);
      st.flash = 0.055;
      st.shots++;
      st.brassT = 0.22;
      brass.visible = true;
      brass.position.set(0.08, 0.02, -0.02);
      st.brassV.set(0.9, 0.7, 0.15);
      return true;
    },
    reload() {
      if (st.reload) return false;
      st.reload = 1;
      st.t = 0;
      st.reloads++;
      st.phase = 'tilt';
      return true;
    },
    tick(dt, speed, crouch) {
      const step = Math.max(0, Math.min(0.05, dt || 0));
      st.time += step;
      const spring = -st.kick * 460 - st.kickV * 24;
      st.kickV += spring * step;
      st.kick += st.kickV * step;
      if (st.kick < 0 && st.kickV < 0) { st.kick = 0; st.kickV *= 0.4; }
      st.flash = Math.max(0, st.flash - step);
      const flashK = st.flash > 0 ? st.flash / 0.055 : 0;
      flash.mat.opacity = flashK * 0.95;
      flash.coreMat.opacity = flashK;
      flash.light.intensity = flashK * 6;
      flash.root.rotation.z = st.time * 3;
      if (st.brassT > 0) {
        st.brassT -= step;
        st.brassV.y -= 4 * step;
        brass.position.addScaledVector(st.brassV, step);
        brass.rotation.z += step * 14;
        if (st.brassT <= 0) brass.visible = false;
      }
      if (st.reload) {
        st.t += step;
        poseReload(st.t);
        if (st.t >= RELOAD_LEN) {
          st.reload = 0;
          st.phase = 'ready';
          st.t = 0;
        }
      } else {
        st.phase = 'ready';
        rig.rotation.set(0, 0, 0);
        rig.position.set(0, 0, 0);
        pistol.gun.position.y = 0.05;
        pistol.mag.position.copy(pistol.magHome);
        pistol.mag.visible = true;
        pistol.spare.visible = false;
        pistol.slide.position.z = Math.max(0, st.kick) * 0.06;
        if (support) support.position.copy(supportHome);
      }
      const crouchK = Math.max(0, Math.min(1, crouch || 0));
      const moving = Math.min(1, (speed || 0) / 6.2);
      const bobAmp = (moving > 0.08 ? 0.016 : 0.004) * (1 - crouchK * 0.6);
      const rate = moving > 0.08 ? 9 * (0.75 + moving * 0.4) * (1 - crouchK * 0.35) : 1.7;
      const w = st.time * rate;
      const breathe = Math.sin(st.time * 1.7);
      root.position.set(
        home.x + Math.cos(w * 0.5) * bobAmp * 0.7 + breathe * 0.003,
        home.y - crouchK * 0.06 + Math.abs(Math.sin(w)) * bobAmp + breathe * 0.004,
        home.z + Math.max(0, st.kick) * 0.045,
      );
      root.rotation.set(
        Math.max(0, st.kick) * 0.16 + breathe * 0.008,
        breathe * 0.01,
        Math.sin(w) * bobAmp * 2.2 - Math.max(0, st.kick) * 0.04,
      );
    },
  };
}
