// Quartel (QG do Docão) v1 — regras puras + sala no modo 'quartel' (sem servidor de verdade).
// Uso: node test-quartel.mjs
import { QUARTEL, QUARTEL_MAX, isQuartel, pickInstance, zoneAt, zonePrompt, bearing, readyGroups, allReadyMode, embarqueRoom, EMBARQUE_MODES } from './shared/quartel.js';
import { QUARTEL_ZONES, QUARTEL_SPAWNS, QUARTEL_BOUNDS, QUARTEL_ID } from './maps-quartel.js';
import { MAPS, PLAY_MAPS, X1_MAPS, BOMB_MAPS, INV_MAPS, SURVIVAL_PLAY_MAPS, getMap } from './maps.js';
import { Game } from './server/src/game.js';
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) fails.push(m); };

// ---- contrato do mapa ----
ok(QUARTEL_MAX === 3 && QUARTEL.MAX === 3 && isQuartel('quartel') && !isQuartel('dm'), 'QUARTEL_MAX = 3 e modo quartel');
const map = getMap(QUARTEL_ID);
ok(map && map.id === 'quartel' && QUARTEL.MAP === 'quartel', 'mapa quartel registrado em MAPS');
ok(map && (map.social === true || map.nonCombat === true) && map.noWeapons !== false, 'mapa marcado como hub social sem armas');
const need = ['coreto', 'estande', 'x1', 'brecho', 'arsenal', 'mural', 'cantina', 'telao', 'embarque'];
ok(need.every((id) => QUARTEL_ZONES.some((z) => z.id === id)), 'as 9 zonas do contrato existem');
ok(QUARTEL_ZONES.every((z) => Array.isArray(z.pos) && z.pos.length === 3 && z.radius > 0 && typeof z.label === 'string'), 'zonas com pos [x,y,z], raio e rótulo');
const QB = { x0: QUARTEL_BOUNDS.x0 ?? QUARTEL_BOUNDS.minX, x1: QUARTEL_BOUNDS.x1 ?? QUARTEL_BOUNDS.maxX, z0: QUARTEL_BOUNDS.z0 ?? QUARTEL_BOUNDS.minZ, z1: QUARTEL_BOUNDS.z1 ?? QUARTEL_BOUNDS.maxZ };
const inB = (p) => p[0] >= QB.x0 && p[0] <= QB.x1 && p[2] >= QB.z0 && p[2] <= QB.z1;
ok(QUARTEL_ZONES.every((z) => inB(z.pos)) && QUARTEL_SPAWNS.every((s) => inB(s.pos)), 'zonas e spawns dentro do QUARTEL_BOUNDS');
ok(QUARTEL_SPAWNS.length >= QUARTEL_MAX, 'spawns pra pelo menos 3 porquinhos');
for (const L of [PLAY_MAPS, X1_MAPS, BOMB_MAPS, INV_MAPS, SURVIVAL_PLAY_MAPS]) if (L.includes(map)) ok(false, 'Quartel vazou pra uma lista de partida');
ok(!PLAY_MAPS.includes(map) && !INV_MAPS.includes(map) && !BOMB_MAPS.includes(map), 'Quartel fora de todas as listas de partida');

// ---- diretório ----
ok(pickInstance([]) === null, 'sem instância: abre uma nova');
ok(pickInstance([{ code: 'AAAA', players: 3 }]) === null, 'instância cheia (3): abre outra');
ok(pickInstance([{ code: 'AAAA', players: 1 }, { code: 'BBBB', players: 2 }]) === 'BBBB', 'enche a mais cheia com vaga primeiro (nunca vazio)');
ok(pickInstance([{ code: 'AAAA', players: 2, reserved: 1 }, { code: 'BBBB', players: 0 }]) === 'BBBB', 'reserva conta como vaga ocupada');
ok(pickInstance([{ code: 'AAAA', players: 1 }], 3, ['AAAA']) === null, 'avoid pula a instância recusada');

// ---- zonas ----
const est = QUARTEL_ZONES.find((z) => z.id === 'estande');
ok(zoneAt(est.pos, QUARTEL_ZONES) === est, 'em cima do Estande: zona Estande');
ok(zoneAt([est.pos[0] + est.radius + 3, 0, est.pos[2] + est.radius + 3], QUARTEL_ZONES) !== est, 'longe do Estande: fora da zona');
ok(/^\[E\] /.test(zonePrompt(est)), 'prompt "[E] …" (' + zonePrompt(est) + ')');
ok(/em breve/.test(zonePrompt(QUARTEL_ZONES.find((z) => z.id === 'x1'))), 'X1 aparece como "em breve" na v1');
{ const b = bearing([0, 0, 0], 0, [0, 0, -10]); ok(Math.abs(b.rel) < 1e-6 && Math.abs(b.dist - 10) < 1e-6, 'bússola: zona em frente = 0 rad'); }
{ const b = bearing([0, 0, 0], 0, [10, 0, 0]); ok(b.rel > 1.4 && b.rel < 1.7, 'bússola: zona à direita = +90°'); }

// ---- embarque ----
ok(JSON.stringify(readyGroups([{ id: 1, ready: 'br' }, { id: 2, ready: 'br' }, { id: 3, ready: 'dm' }, { id: 4, ready: '' }])) === JSON.stringify({ br: [1, 2], dm: [3] }), 'grupos de pronto por modo');
ok(allReadyMode([{ id: 1, ready: 'br' }, { id: 2, ready: 'br' }]) === 'br' && allReadyMode([{ id: 1, ready: 'br' }]) === '' && allReadyMode([{ id: 1, ready: 'br' }, { id: 2, ready: 'dm' }]) === '', 'todos prontos (2+) no mesmo modo');
ok(embarqueRoom('br', 3).mode === 'br' && embarqueRoom('nada').mode === EMBARQUE_MODES[0].id && embarqueRoom('dm', 2).fillBots === true, 'corpo da sala do embarque');

// ---- sala no modo quartel ----
let fake = 1000; const sent = []; let created = 0;
const io = { send(id, o) { sent.push([id, o]); }, broadcast(o) { sent.push([0, o]); }, startLoop() {}, stopLoop() {}, createRoom: async (body) => { created++; io.lastBody = body; return 'ZZZZ'; } };
const g = new Game({ code: 'QQQQ', mode: 'quartel', map: 'arena', max: 12, fillBots: true }, io); g.now = () => fake;
ok(g.quartelMode && g.cfg.max === 3 && g.cfg.map === 'quartel' && g.cfg.fillBots === false, 'sala quartel: 3 vagas, mapa quartel, sem bots');
const P = ['Ana', 'Beto', 'Caio'].map((n) => { const e = g.join({ name: n }).ent; e.connected = true; g.welcome(e); return e; });
ok(g.state === 'playing' && g.mapId === 'quartel', 'Quartel começa sozinho (sem lobby)');
ok(!!g.join({ name: 'Duda' }).error, 'quarto porquinho: "Sala cheia"');
const step = (n = 1) => { for (let i = 0; i < n; i++) { fake += 0.1; g.tick(); } };
step(15);
ok(P.every((e) => e.alive), 'os 3 nasceram na vila (' + P.map((e) => e.alive).join() + ')');
ok([...g.ents.values()].every((e) => !e.bot), 'nenhum bot no Quartel');
const hp0 = P[1].hp; g.damage(P[1], 50, P[0], P[0].weapon, false);
ok(P[1].hp === hp0 && P[1].alive, 'sem dano no Quartel');
ok(g.canShoot(P[0], P[0].weapon) === false, 'ninguém atira no Quartel');
g.events.length = 0; g.onEvent(P[0], ['n', 0, 0, 0, 0, 0, 0]); ok(!g.nades.length, 'evento de combate ignorado (granada)');
g.onMessage(P[0].id, { t: 'cfg', mode: 'dm', map: 'arena' }); ok(g.cfg.mode === 'quartel' && g.cfg.map === 'quartel', 'host não troca modo/mapa do Quartel');
g.onMessage(P[0].id, { t: 'say', text: 'BIG' }); ok(!P[0].big, 'código de trapaça não vale no Quartel');
// chat
sent.length = 0; g.onMessage(P[1].id, { t: 'say', text: 'bora jogar?' });
ok(sent.filter(([, o]) => o.t === 'chat' && o.text === 'bora jogar?').length === 3, 'chat chega nos 3 da instância');
// embarque: 2 prontos no BR, 1 fora → só os 2 recebem o código
sent.length = 0; g.onMessage(P[0].id, { t: 'qready', mode: 'br' }); g.onMessage(P[1].id, { t: 'qready', mode: 'br' });
const party = sent.filter(([, o]) => o.t === 'qparty').pop();
ok(party && party[1].members.length === 3 && party[1].members.filter((m) => m.ready === 'br').length === 2, 'lista da galera com 2 prontos no BR');
ok(!party[1].launch, 'sem contagem enquanto o 3º não está pronto');
g.onMessage(P[2].id, { t: 'qgo' }); ok(created === 0, '"Partiu" de quem não está pronto não faz nada');
sent.length = 0; g.onMessage(P[0].id, { t: 'qgo' });
await new Promise((r) => setTimeout(r, 20));
const gos = sent.filter(([, o]) => o.t === 'qgo');
ok(created === 1 && gos.length === 2 && gos.every(([, o]) => o.code === 'ZZZZ' && o.mode === 'br') && gos.map(([id]) => id).sort().join() === [P[0].id, P[1].id].sort().join(), 'Partiu: os 2 prontos recebem o MESMO código de sala (BR)');
ok(io.lastBody && io.lastBody.mode === 'br' && io.lastBody.fillBots === true, 'sala do embarque: BR com bots');
ok(P.every((e) => !e.qReady), 'depois do embarque ninguém fica marcado');
// todos prontos → contagem automática
created = 0; for (const e of P) g.onMessage(e.id, { t: 'qready', mode: 'dm' });
ok(!!g.qLaunch && g.qLaunch.mode === 'dm', 'os 3 prontos no Mata-mata: contagem começou');
step(Math.ceil(QUARTEL.LAUNCH_DELAY * 10) + 2); await new Promise((r) => setTimeout(r, 20));
ok(created === 1, 'contagem acabou: sala do Mata-mata aberta sozinha');
// saída libera vaga
g.leave(P[2].id); ok(g.humans().length === 2 && !g.join({ name: 'Duda' }).error, 'saiu um: vaga liberada pro próximo');

console.log(fails.length ? fails.length + ' FALHA(S)' : 'Tudo certo'); process.exit(fails.length ? 1 : 0);
