// Modelos GLB decorativos na Pocilga (map.models): caixas de colisão fora do percurso, corpo e tiro param no penhasco.
import { getMap } from './maps.js';
import { PIT, pitTargets } from './shared/pocilga.js';
import { mapSolids, createPhysics } from './shared/physics.js';
const m = getMap('pocilga'); const fails = []; const ok = (c, s) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + s); if (!c) fails.push(s); };
const mb = m.boxes.filter((b) => b.model), base = m.boxes.filter((b) => !b.model);
ok(m.models.length > 0 && mb.length === m.models.reduce((a, x) => a + (x.collide || []).length, 0), `${m.models.length} modelos, ${mb.length} caixas de colisão`);
const inter = (a, b) => a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2];
let hit = []; for (const a of mb) for (const b of base) if (inter(a.b, b.b)) hit.push(a.model + ' x ' + b.b.join(','));
ok(!hit.length, 'nenhuma caixa de modelo cruza peça do mapa ' + hit.slice(0, 3).join(' | '));
const out = mb.filter((b) => b.b[0] < -36 || b.b[3] > 36 || b.b[2] < -56 || b.b[5] > 56); ok(!out.length, 'colisão dos modelos dentro do mapa');
// distância de cada caixa ao percurso (segmentos do path) e aos alvos
const segD = (px, pz, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz; let t = L ? ((px - a.x) * dx + (pz - a.z) * dz) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - a.x - t * dx, pz - a.z - t * dz); };
const boxD = (b, x, z) => Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[2] - z, 0, z - b[5]));
let minPath = 1e9, minT = 1e9;
for (const { b } of mb) {
  for (let i = 1; i < PIT.path.length; i++) { const a = PIT.path[i - 1], c = PIT.path[i]; for (let k = 0; k <= 20; k++) { const x = a.x + (c.x - a.x) * k / 20, z = a.z + (c.z - a.z) * k / 20; minPath = Math.min(minPath, boxD(b, x, z)); } }
  for (const t of pitTargets()) if (t.x != null) minT = Math.min(minT, boxD(b, t.x, t.z));
}
ok(minPath > 5, `caixa de modelo mais perto do percurso: ${minPath.toFixed(1)} m`);
ok(minT > 5, `caixa de modelo mais perto de um Barriguinha/civil: ${minT.toFixed(1)} m`);
// colisão: o corpo não entra no penhasco, e o raio do tiro para nele
const phys = createPhysics(mapSolids(m), m.size, m.fall || null);
const c = m.models.find((x) => x.src.includes('cliff_block')); const [x0, y0, z0, x1, y1, z1] = c.collide[0];
const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
ok(phys.collides(cx, 0, cz), `corpo dentro do penhasco (${cx},${cz}) colide`);
ok(phys.collides(x1 + 0.1, 0, cz), 'corpo encostado (raio) no penhasco colide');
ok(!phys.collides(x1 + 1.5, 0, cz), 'a 1,5 m do penhasco não colide');
const e = { pos: { x: x1 + 2, y: 0, z: cz }, vel: { x: -8, y: 0, z: 0 }, onGround: true };
for (let i = 0; i < 120; i++) { e.vel.x = -8; e.vel.z = 0; phys.moveEntity(e, 1 / 60); }
ok(e.pos.x >= x1, `andando contra o penhasco por 2 s o jogador para em x=${e.pos.x.toFixed(2)} (face ${x1})`);
const t = phys.rayWorld({ x: x1 + 2, y: 1.5, z: cz }, { x: -1, y: 0, z: 0 }, 50);
ok(t != null && Math.abs(t - 2) < 0.05, `tiro horizontal para na face do penhasco (t=${t})`);
console.log(fails.length ? fails.length + ' FALHA(S)' : 'TUDO OK'); process.exit(fails.length ? 1 : 0);
