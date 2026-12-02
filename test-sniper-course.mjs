// Capataz da Granja: três rounds, perfuração e o relógio final.
// Uso: node test-sniper-course.mjs
import { PIT as POCILGA } from './shared/pocilga.js';
import { GRANJA, GRANJA_TITLE } from './shared/granja.js';
import { WEAPONS } from './shared/rules.js';
import {
  CAPATAZ_TITLE, MAP_LABEL, MAP, courseTitle, SNIPER, ROUNDS, GUNS, GUN_IDX, SCORE, TARGET_HP,
  perfectReport, rankedRun, inspectRun, scriptRun, resolveShot, aimAt, starsOf, rankFloor,
  pitTargets,
} from './shared/sniper-course.js';

const fails = [];
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) fails.push(m); };
const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;

ok(CAPATAZ_TITLE === 'Capataz' && courseTitle() === 'Capataz da Granja' && MAP_LABEL === 'Granja', 'o nome do modo é Capataz e o mapa visível é Granja');
ok(MAP === 'sniper' && SNIPER.map === 'sniper' && SNIPER.title === courseTitle(), 'o id interno é sniper, separado da Granja antiga');
ok(GRANJA.map === 'granja' && GRANJA_TITLE === 'Pistoleiro da Granja', 'o módulo antigo da Granja continua com o id granja');
ok(POCILGA.map === 'pocilga' && POCILGA.rankMin === 10 && POCILGA.pistol === 4, 'a Pocilga não mudou de mapa, piso nem arma');

const cara = WEAPONS[GUN_IDX.carabina];
const torr = WEAPONS[GUN_IDX.torresmo];
const can = WEAPONS[GUN_IDX.canhao];
ok(cara.key === 'carabina' && cara.mag === 5 && cara.reserve === 40 && cara.dmg === 55 && cara.headMul === 2.2 && near(cara.rate, 0.58) && near(cara.reload, 2.9), `Carabina real 5/40 dano 55 (${cara.mag}/${cara.reserve} ${cara.dmg})`);
ok(torr.key === 'sniper' && torr.mag === 5 && torr.reserve === 20 && torr.dmg === 100 && near(torr.rate, 1.15), `Torresmo real 5/20 dano 100`);
ok(can.key === 'canhao' && can.mag === 3 && can.reserve === 12 && can.dmg === 180 && near(can.rate, 1.85), `Canhão real 3/12 dano 180`);
ok(cara.pierce === 1 && near(cara.pierceMul, 0.6) && torr.pierce === 2 && near(torr.pierceMul, 0.75) && can.pierce === 3 && near(can.pierceMul, 0.85), `perfuração da arma: Carabina 1, Torresmo 2, Canhão 3`);
ok(ROUNDS.map((r) => r.weapon).join() === [GUN_IDX.carabina, GUN_IDX.torresmo, GUN_IDX.canhao].join(), 'a ordem das armas é Carabina, Torresmo, Canhão');
ok(ROUNDS[0].targets.length === 8 && ROUNDS[1].targets.length === 6 && ROUNDS[2].targets.length === 9, '8, 6 e 9 alvos');
ok(ROUNDS[0].targets.every((t) => t.move || t.hide) && ROUNDS[2].targets.every((t) => !t.move && !t.hide), 'round 1 se mexe; round 3 é parado');

const lane = ROUNDS[2].targets.filter((t) => t.id.startsWith('r3b'));
function drop(weapon) {
  const alive = new Set(lane.map((t) => t.id));
  const hp = new Map([...alive].map((id) => [id, TARGET_HP]));
  return resolveShot(aimAt(lane[0], 0), weapon, 0, alive, hp);
}
const c1 = drop(GUN_IDX.carabina);
const c2 = drop(GUN_IDX.torresmo);
const c3 = drop(GUN_IDX.canhao);
ok(c1.dropped.length === 1 && c1.label === '+CENTRO', `Carabina no centro derruba 1 e não mata a fila (${c1.dropped.length})`);
ok(c2.dropped.length === 2 && c2.label === '+FURO x2', `Torresmo no centro fura 2 (${c2.label})`);
ok(c3.dropped.length === 3 && c3.label === '+FURO x3 · +COMBO', `Canhão fura a fila de 3 (${c3.label})`);
ok(cara.dmg < TARGET_HP && cara.dmg * cara.headMul > TARGET_HP, 'no corpo a Carabina não derruba; no centro derruba');

const perfect = perfectReport();
ok(!perfect.missed.length && perfect.down === pitTargets().length && perfect.penalty === 0, `corrida perfeita derruba tudo (${perfect.down}, faltam ${perfect.missed.length})`);
ok(near(perfect.raw, 13.53) && near(perfect.bonus, 5.647) && near(perfect.final, 7.883), `tempo perfeito bruto ${perfect.raw} bônus ${perfect.bonus} final ${perfect.final}`);
ok(near(perfect.rounds[0].final, 5.018) && near(perfect.rounds[1].final, 1.995) && near(perfect.rounds[2].final, 0.87), `finais por round ${perfect.rounds.map((r) => r.final).join(' / ')}`);
ok(perfect.final > rankFloor() && SNIPER.rankMin === 7 && rankFloor() === 7, `piso ${rankFloor()} s fica abaixo do final perfeito`);
ok(starsOf(perfect.final, true) === 3 && SNIPER.star3 === 16 && SNIPER.star2 === 26 && starsOf(20, true) === 2 && starsOf(30, true) === 1, 'estrelas 3 até 16 s, 2 até 26 s');

const legal = rankedRun(perfect.events);
ok(legal.ranked && legal.reason === 'ok' && legal.final === perfect.final, `servidor aceita a corrida perfeita (${legal.reason} ${legal.final})`);

const rushed = scriptRun();
rushed.forEach((e) => { if (e.t > 0) e.t = Math.round(e.t * 0.25 * 1000) / 1000; });
const refused = rankedRun(rushed);
ok(!refused.ranked && (refused.reason === 'cadência' || refused.reason === 'rápido' || refused.reason === 'ordem'), `corrida acelerada é recusada (${refused.reason})`);

const high = SNIPER.rankMin;
SNIPER.rankMin = 8;
const under = rankedRun(scriptRun());
SNIPER.rankMin = high;
ok(!under.ranked && under.reason === 'rápido' && under.final < 8, `piso recusa final ${under.final} abaixo de 8 s`);

const base = scriptRun();
const endAt = base.findIndex((e) => e.k === 'roundEnd' && e.n === 1);
const missAt = Math.round((base[endAt].t + cara.rate) * 1000) / 1000;
const missShot = { k: 'shot', n: 1, t: missAt, w: GUN_IDX.carabina, ox: 0, oy: 1.6, oz: 2.6, dx: 0, dy: 1, dz: 0 };
const shifted = base.map((e, i) => (i >= endAt ? { ...e, t: Math.round((e.t + cara.rate) * 1000) / 1000 } : e));
const missedRun = inspectRun([...shifted.slice(0, endAt), missShot, ...shifted.slice(endAt)]);
ok(missedRun.finished && missedRun.penalty >= SCORE.miss - 0.001 && missedRun.final > perfect.final, `erro soma ${SCORE.miss} s (penalidade ${missedRun.penalty}, final ${missedRun.final}, ${missedRun.reason})`);

const start3 = base.find((e) => e.k === 'round' && e.n === 3);
const limit3 = Math.round((start3.t + ROUNDS[2].limit) * 1000) / 1000;
const timeout = base.filter((e) => !(e.k === 'shot' && e.n === 3)).map((e) => {
  if (e.k === 'roundEnd' && e.n === 3) return { ...e, t: limit3 };
  if (e.k === 'finish') return { ...e, t: limit3 };
  return e;
});
const open = inspectRun(timeout);
ok(open.finished && open.rounds[2].penalty === 9 * SCORE.alive && open.rounds[2].raw === ROUNDS[2].limit, `nove placas de pé no limite do Canhão somam ${open.rounds[2] && open.rounds[2].penalty} s (${open.reason})`);

const early = scriptRun().filter((e) => !(e.k === 'shot' && e.n === 1)).map((e) => (e.k === 'roundEnd' && e.n === 1 ? { ...e, t: 1 } : e));
const earlyRun = inspectRun(early);
ok(!earlyRun.finished && earlyRun.reason === 'tempo', `não dá pra fechar o round antes do limite com alvo de pé (${earlyRun.reason})`);

ok(GUNS.carabina === cara && GUNS.torresmo === torr && GUNS.canhao === can, 'as três armas são as do jogo, sem cópia dos números');
ok(!JSON.stringify(SNIPER.lines).includes('javali') && !courseTitle().includes('Sniper Course'), 'sem javali e sem o nome provisório');

console.log(fails.length ? `FALHOU ${fails.length}` : 'TUDO OK');
process.exit(fails.length ? 1 : 0);
