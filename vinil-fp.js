// Primeira pessoa do boneco de vinil no Quartel: mão lisa (pele laranja, manga vermelha)
// segurando a Pistolinha Leitão (ferrolho rosinha, cabo escuro — o mesmo visual do jogo).
// Não gasta munição e não dá dano. Só o balanço, o tiro e a recarga.
import * as THREE from 'three';

const SKIN = 0xf0a15a;
const SLEEVE = 0xd4282e;
const SLIDE = 0xff9fb6;
const BODY = 0x3b3f4a;
const DARK = 0x22252c;

function mat(color) { return new THREE.MeshLambertMaterial({ color }); }
function add(geo, color, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function makePistol() {
  const ps = new THREE.Group();
  const slide = new THREE.Group();
  ps.add(slide);
  add(new THREE.BoxGeometry(0.075, 0.08, 0.3), SLIDE, 0, 0.03, -0.1, slide);
  add(new THREE.BoxGeometry(0.03, 0.03, 0.03), 0x8fd4e8, 0, 0.085, -0.23, slide);
  add(new THREE.BoxGeometry(0.05, 0.025, 0.025), DARK, 0, 0.083, 0.03, slide);
  const muzzle = add(new THREE.CircleGeometry(0.014, 10), 0x111111, 0, 0.03, -0.252, slide);
  muzzle.rotation.y = Math.PI;
  add(new THREE.BoxGeometry(0.07, 0.05, 0.26), BODY, 0, -0.02, -0.08, ps);
  add(new THREE.BoxGeometry(0.065, 0.17, 0.09), BODY, 0, -0.12, 0.03, ps).rotation.x = 0.22;
  const mag = add(new THREE.BoxGeometry(0.055, 0.16, 0.075), SLIDE, 0, -0.14, 0.035, ps);
  mag.rotation.x = 0.22;
  mag.scale.set(0.9, 1, 0.9);
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), new THREE.MeshBasicMaterial({
    color: 0xfff1b0, transparent: true, opacity: 0, depthWrite: false,
  }));
  flash.position.set(0, 0.03, -0.32);
  ps.add(flash);
  ps.userData.slide = slide;
  ps.userData.mag = mag;
  ps.userData.flash = flash;
  ps.userData.magHome = mag.position.clone();
  return ps;
}

function chubbyHand(side) {
  const g = new THREE.Group();
  const palm = add(new THREE.SphereGeometry(0.055, 16, 12), SKIN, 0, 0, 0, g);
  palm.scale.set(1.05, 0.82, 1.15);
  const thumb = add(new THREE.SphereGeometry(0.028, 12, 10), SKIN, side * 0.05, 0.01, -0.02, g);
  thumb.scale.set(0.8, 1, 1.3);
  for (let i = 0; i < 3; i++) {
    const f = add(new THREE.CapsuleGeometry(0.016, 0.03, 3, 8), SKIN, -side * 0.012 + i * side * 0.02, -0.02, -0.045, g);
    f.rotation.x = 1.2;
  }
  return g;
}

export function createVinilFp() {
  const root = new THREE.Group();
  root.name = 'vinil-fp';
  root.position.set(0.16, -0.22, -0.42);
  root.scale.setScalar(1);
  const sleeve = add(new THREE.CylinderGeometry(0.055, 0.07, 0.22, 14), SLEEVE, 0.04, -0.1, 0.1, root);
  sleeve.rotation.z = 0.7;
  sleeve.rotation.x = 0.55;
  const wrist = add(new THREE.SphereGeometry(0.048, 14, 12), SKIN, 0.02, -0.02, 0.04, root);
  const hand = chubbyHand(1);
  hand.position.set(0.02, 0.02, -0.02);
  root.add(hand);
  const gun = makePistol();
  gun.position.set(0.03, 0.05, -0.06);
  gun.rotation.set(0.12, -0.15, 0.15);
  gun.scale.setScalar(0.92);
  root.add(gun);
  const off = new THREE.Group();
  off.add(add(new THREE.CylinderGeometry(0.04, 0.05, 0.16, 12), SLEEVE, -0.08, -0.04, 0.06, off));
  const offHand = chubbyHand(-1);
  off.add(offHand);
  off.position.set(-0.55, -0.2, 0.15);
  off.visible = false;
  root.add(off);
  root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  const st = { kick: 0, flash: 0, reload: 0, t: 0, time: 0, shots: 0, reloads: 0 };
  root.userData.state = st;
  const home = root.position.clone();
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
      st.flash = Math.max(0, st.flash - dt * 16);
      const slide = gun.userData.slide;
      const mag = gun.userData.mag;
      const flash = gun.userData.flash;
      slide.position.z = st.kick * 0.045;
      flash.material.opacity = st.flash * 0.95;
      flash.scale.setScalar(0.6 + st.flash * 0.8);
      let magDrop = 0, offK = 0, rack = 0;
      if (st.reload) {
        st.t += dt;
        const u = st.t;
        if (u < 0.28) magDrop = u / 0.28;
        else if (u < 0.62) { magDrop = 1; offK = (u - 0.28) / 0.34; }
        else if (u < 0.9) { magDrop = 1 - (u - 0.62) / 0.28; offK = 1; }
        else { offK = Math.max(0, 1 - (u - 0.9) / 0.22); rack = Math.sin(Math.min(1, (u - 0.9) / 0.22) * Math.PI); }
        if (u > 1.16) st.reload = 0;
      }
      mag.position.copy(gun.userData.magHome);
      mag.position.y -= magDrop * 0.14;
      mag.visible = magDrop < 0.92;
      off.visible = offK > 0.02;
      off.position.set(-0.55 + offK * 0.42, -0.2 + offK * 0.12, 0.15 - offK * 0.12);
      if (rack) slide.position.z = rack * 0.06;
      const s = Math.min(1, (speed || 0) / 4.5);
      const w = st.time * 9;
      root.position.set(
        home.x + Math.sin(w * 0.5) * 0.01 * s + st.kick * 0.02,
        home.y + Math.abs(Math.sin(w)) * 0.016 * s - st.kick * 0.03,
        home.z + st.kick * 0.06,
      );
      root.rotation.z = Math.sin(w) * 0.04 * s - st.kick * 0.08;
      root.rotation.x = st.kick * 0.12 + (st.reload ? 0.18 : 0);
    },
  };
}
