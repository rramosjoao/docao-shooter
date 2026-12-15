// Quartel do Docão (maps-quartel.js, 96 × 80 m): o mapa carrega, as 9 zonas existem, spawns dentro dos limites e fora de
// colisor, nada fora do mapa, telas com nome, e o bot (A*) chega de um spawn em cada ponto de interação.
// Uso: node test-quartel-mapa.mjs   (sem navegador)
import { getMap, MAPS, PLAY_MAPS, BOMB_MAPS, INV_MAPS } from './maps.js';
import { QUARTEL_ZONES, QUARTEL_SPAWNS, QUARTEL_BOUNDS, QUARTEL_MESAS, QUARTEL_ALVOS } from './maps-quartel.js';
import { mapSolids, createPhysics } from './shared/physics.js';
import { buildNav } from './nav.js';
import { existsSync } from 'node:fs';
const fails = []; const ok = (c, s) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + s); if (!c) fails.push(s); };

// 0) registro e flags
const m = getMap('quartel');
ok(m && m.id === 'quartel' && m.name === 'Quartel do Docão', 'mapa "quartel" registrado em maps.js (Quartel do Docão)');
ok(MAPS.filter((x) => x.id === 'quartel').length === 1, 'id único');
ok(m.social === true && m.noWeapons === true && m.heavy === true, 'flags social / noWeapons / heavy');
ok(![PLAY_MAPS, BOMB_MAPS, INV_MAPS].some((L) => L.includes(m)), 'fora das listas de partida (PLAY/BOMB/INV)');
const [HX, HZ] = m.size;
ok(HX === 48 && HZ === 40 && QUARTEL_BOUNDS.minX === -HX && QUARTEL_BOUNDS.maxX === HX && QUARTEL_BOUNDS.minZ === -HZ && QUARTEL_BOUNDS.maxZ === HZ, 'QUARTEL_BOUNDS = size [48, 40] (96 × 80 m)');

// 1) zonas
const IDS = ['coreto', 'estande', 'x1', 'brecho', 'arsenal', 'mural', 'cantina', 'telao', 'embarque'];
const zid = QUARTEL_ZONES.map((z) => z.id);
ok(IDS.every((id) => zid.includes(id)) && zid.length === IDS.length, 'as 9 zonas: ' + zid.join(', '));
ok(QUARTEL_ZONES.every((z) => typeof z.label === 'string' && z.label && z.kind && z.pos.length === 3 && z.radius > 0 && Number.isFinite(z.facing)), 'cada zona tem label, kind, pos [x,y,z], radius e facing');
ok(QUARTEL_ZONES.every((z) => Math.abs(Math.hypot(...z.look) - 1) < 1e-6 && Math.abs(Math.atan2(-z.look[0], -z.look[1]) - z.facing) < 1e-3), 'facing bate com look (yaw = atan2(-dx, -dz))');
const inB = (x, z, pad = 0) => x > QUARTEL_BOUNDS.minX + pad && x < QUARTEL_BOUNDS.maxX - pad && z > QUARTEL_BOUNDS.minZ + pad && z < QUARTEL_BOUNDS.maxZ - pad;
ok(QUARTEL_ZONES.every((z) => inB(z.pos[0], z.pos[2], 1)), 'zonas dentro dos limites');

// 2) caixas
const inter = (a, b) => Math.max(0, Math.min(a[3], b[3]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[4], b[4]) - Math.max(a[1], b[1])) * Math.max(0, Math.min(a[5], b[5]) - Math.max(a[2], b[2]));
const bx = m.boxes.filter((o) => !o.ramp && !o.hide), bad = [];
for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) { const a = bx[i].b, c = bx[j].b, ov = [0, 1, 2].map((k) => Math.min(a[k + 3], c[k + 3]) - Math.max(a[k], c[k])); if (inter(a, c) > 0.02 && Math.min(...ov) > 0.36) bad.push(a.join(',') + ' × ' + c.join(',')); }
ok(!bad.length, m.boxes.length + ' caixas sem sobreposição ruim ' + bad.slice(0, 3).join(' | '));
const outside = m.boxes.filter((o) => o.b[0] < -HX - 0.01 || o.b[3] > HX + 0.01 || o.b[2] < -HZ - 0.01 || o.b[5] > HZ + 0.01);
ok(!outside.length, 'tudo dentro dos limites do mapa ' + outside.slice(0, 3).map((o) => o.b.join(',')).join(' | '));
const srcs = [...new Set(m.models.map((x) => x.src))];
ok(srcs.every((s) => existsSync(new URL(s, import.meta.url))), m.models.length + ' modelos, ' + srcs.length + ' GLB diferentes, todos no repo');
const cores = new Set(m.boxes.filter((o) => !o.hide).map((o) => o.c));
ok(cores.size <= 18, cores.size + ' cores de caixa (≤ 18: 1 malha por cor)');
const codeProps = m.props.filter((p) => !['decal', 'sign', 'screen', 'hay'].includes(p.t));
ok(codeProps.length <= 4, codeProps.length + ' props em código além de placas/telas/decal/feno (≤ 4)');

// 3) telas com nome
for (const n of ['quartel-telao-screen', 'quartel-mural-board']) ok(m.props.some((p) => p.t === 'screen' && p.name === n), 'tela com nome ' + n);

// 4) física, spawns e nav
const solids = mapSolids(m), P = createPhysics(solids, m.size, m.fall || null);
const spawns = QUARTEL_SPAWNS.map(({ pos: [x, , z] }) => ({ x, y: P.groundAt(x, z, 0.3), z }));
ok(QUARTEL_SPAWNS.length >= 6 && QUARTEL_SPAWNS.length === m.spawns.length, QUARTEL_SPAWNS.length + ' spawns (≥ 6), iguais a map.spawns');
ok(QUARTEL_SPAWNS.every((s) => inB(s.pos[0], s.pos[2], 1) && Number.isFinite(s.yaw)), 'spawns dentro dos limites com yaw');
const t0 = performance.now();
const nav = buildNav({ hx: HX, hz: HZ, spacing: m.navSpacing || 2, collides: P.collides, groundAt: P.groundAt, solids, topAt: P.topAt, solidsAt: P.solidsAt, seeds: spawns.map((s) => [s.x, s.y, s.z]), extra: m.waypoints || [] });
console.log('nav: ' + nav.good.length + ' nós bons de ' + nav.nodes.length + ', ' + nav.edges + ' arestas, ' + (performance.now() - t0).toFixed(0) + ' ms');
const sbad = spawns.filter((s) => { const n = nav.nearest(s.x, s.y, s.z); return P.collides(s.x, s.y, s.z) || !n || Math.hypot(n.x - s.x, n.z - s.z) > 2.2 || Math.abs(s.y) > 0.01; });
ok(!sbad.length, 'spawns livres (fora de colisor), no chão e no grafo ' + sbad.map((s) => s.x + ',' + s.z).join(' '));
for (const z of QUARTEL_ZONES) {
  const [x, , zz] = z.pos, y = P.groundAt(x, zz, 0.3);
  const free = !P.collides(x, y, zz);
  const s = spawns[(z.id.length * 3) % spawns.length], pth = nav.path(s, { x, y, z: zz }), last = pth && pth[pth.length - 1];
  ok(free && !!pth && last && Math.hypot(last.x - x, last.z - zz) <= Math.max(2, z.radius), 'zona ' + z.id + ' (' + z.label + '): livre e alcançável do spawn (' + (pth ? pth.length : 0) + ' nós' + (last ? ', fim ' + last.x.toFixed(1) + ',' + last.z.toFixed(1) : '') + ')');
}
// píer do embarque e arquibancada do X1: o bot também chega lá em cima
for (const [name, g] of Object.entries({ 'ponta do píer (0,4 m)': [-30, 0.4, -36], 'arquibancada do X1 (1,35 m)': [0, 1.35, 38], 'dentro da arena X1': [0, 0, 28], 'dentro da cantina': [-37, 0, 0], 'dentro do arsenal': [40, 0, 0] })) {
  const pth = nav.path(spawns[0], { x: g[0], y: g[1], z: g[2] }), last = pth && pth[pth.length - 1];
  ok(!!pth && last && Math.abs(last.y - g[1]) < 0.6 && Math.hypot(last.x - g[0], last.z - g[2]) < 3, 'bot: spawn → ' + name);
}
ok(QUARTEL_MESAS.length === 4 && QUARTEL_ALVOS.length === 4, 'extras: 4 mesas na cantina e 4 alvos no estande');

console.log(fails.length ? '\n' + fails.length + ' FALHA(S)' : '\nTUDO OK');
process.exit(fails.length ? 1 : 0);
