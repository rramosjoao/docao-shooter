// ============================================================
//  Capataz da Granja — bancada de três rounds no lugar do percurso a pé.
//  O nome do modo mora só em CAPATAZ_TITLE. O mapa visível continua Granja.
//  O id interno é `sniper`: os tempos antigos de `granja` ficam no banco.
//
//  Armas de verdade (shared/rules.js, o que o main.js usa). O fork do
//  modo zumbi ainda diz Carabina 7/40; aqui o pente é 5. Vale este arquivo.
//    Carabina  5/40  dano 55  cabeça ×2,2  ferrolho 0,58  recarga 2,9  pierce 1 ×0,60
//    Torresmo  5/20  dano 100 cabeça ×1,5  ferrolho 1,15 recarga 2,3  pierce 2 ×0,75
//    Canhão    3/12  dano 180 cabeça ×1    ferrolho 1,85 recarga 3,1  pierce 3 ×0,85
//  Vida da placa: 100, igual ao Docão. No corpo a Carabina (55) não derruba;
//  no centro (121) derruba a primeira e a segunda fica em 72,6. O Torresmo
//  mata a primeira no corpo e, no centro, a segunda (112,5). O Canhão mata
//  a fila inteira (180, 153, 130, 110). A bala já perfura no hitscan do jogo;
//  neste modo a fila de placas usa esses mesmos números. Os outros modos
//  não mudam.
//
//  Tempo final = relógio dos rounds − bônus + penalidade. A troca de 3 s
//  não entra no relógio. O piso do ranking fica abaixo do final perfeito.
// ============================================================
import { EYE, WEAPONS } from './rules.js';
import { BOARD, rayAabb, formatPit } from './pocilga.js';

export const CAPATAZ_TITLE = 'Capataz';
export const MAP_LABEL = 'Granja';
export const MAP = 'sniper';
export const courseTitle = () => `${CAPATAZ_TITLE} da ${MAP_LABEL}`;

const ROUND = (n) => Math.round(n * 1000) / 1000;
const gun = (key) => WEAPONS.find((w) => w.key === key);
const gunIdx = (key) => WEAPONS.findIndex((w) => w.key === key);

export const GUNS = {
  carabina: gun('carabina'),
  torresmo: gun('sniper'),
  canhao: gun('canhao'),
};
export const GUN_IDX = {
  carabina: gunIdx('carabina'),
  torresmo: gunIdx('sniper'),
  canhao: gunIdx('canhao'),
};

export const TARGET_HP = 100;
export const SCORE = {
  center: 0.1,
  pierce: 0.15,
  pierceStep: 0.1,
  leftover: 0.1,
  miss: 1,
  alive: 2.5,
  gap: 3,
};
const CADENCE_SLACK = 0.04;
const LIMIT_SLACK = 0.08;

export const EYE_POS = { x: 0, y: EYE, z: 2.6 };

const faceYaw = (face) => {
  if (face === 'x') return Math.PI / 2;
  if (face === '-x') return -Math.PI / 2;
  if (face === 1) return 0;
  return Math.PI;
};

function boardBase(centerY, scale) {
  return centerY - (BOARD.y + BOARD.h * scale * 0.45);
}

function along(front, z, scale) {
  const eye = EYE_POS;
  const dz = front.z - eye.z;
  const k = (z - eye.z) / dz;
  const x = eye.x + (front.x - eye.x) * k;
  const centerY = eye.y + (front.centerY - eye.y) * k;
  return {
    x: ROUND(x), y: ROUND(boardBase(centerY, scale)), z, scale,
    centerY: ROUND(centerY),
  };
}

function plate(round, id, name, pose, extra = {}) {
  return {
    id, name, round, kind: 'enemy', face: 1,
    x: pose.x, y: pose.y, z: pose.z, scale: pose.scale,
    ...extra,
  };
}

// Round 1: oito placas pequenas. Duas piscam, o resto desliza ou sobe.
// Os tempos do ferrolho perfeito são 0, 0,58, 1,16, 1,74, 2,32, 5,22, 5,80, 6,38.
const R1 = (() => {
  const s = 0.62;
  const y = 0;
  const spots = [
    ['r1a', 'Barriguinha do trilho', -4.4, -8.0, { axis: 'x', min: -5.1, max: -3.7, speed: 1.35, phase: 0.2 }],
    ['r1b', 'Barriguinha que sobe', -2.9, -10.6, { kind: 'bob', min: 0, max: 1.15, speed: 1.2, phase: 0.4 }],
    ['r1c', 'Barriguinha que pisca', -1.3, -8.5, null],
    ['r1d', 'Barriguinha da janela', 0.15, -12.0, { axis: 'x', min: -0.55, max: 0.85, speed: 1.05, phase: 1.1 }],
    ['r1e', 'Barriguinha do meio', 1.55, -9.2, { kind: 'bob', min: 0.1, max: 1.25, speed: 1.45, phase: 0.8 }],
    ['r1f', 'Barriguinha do varal', 3.05, -11.3, { axis: 'z', min: -12.0, max: -10.5, speed: 0.9, phase: 0.3 }],
    ['r1g', 'Barriguinha que some', 4.45, -8.3, null],
    ['r1h', 'Barriguinha do fundo', -2.05, -13.2, { axis: 'x', min: -2.8, max: -1.2, speed: 1.25, phase: 1.6 }],
  ];
  return spots.map(([id, name, x, z, move]) => plate(1, id, name, { x, y, z, scale: s }, move ? { move } : {}));
})();
R1[2].hide = { speed: 1.7, phase: Math.PI / 2 - 1.16 * 1.7, gate: 0 };
R1[6].hide = { speed: 1.4, phase: Math.PI / 2 - 5.8 * 1.4, gate: 0 };

function laneOf(round, prefix, names, front, zs, scales, extra = {}) {
  return zs.map((z, i) => plate(round, `${prefix}${i + 1}`, names[i], along(front, z, scales[i]), i === 0 ? extra : {}));
}

// Round 2: dois pares enfileirados (o centro fura) e duas que deslizam.
const R2_A = laneOf(2, 'r2a', ['Barriguinha da cerca', 'Barriguinha atrás da cerca'], { x: -2.5, z: -16, centerY: 1.25 }, [-16, -25], [1.05, 1.25]);
const R2_B = laneOf(2, 'r2b', ['Barriguinha do palanque', 'Barriguinha do segundo palanque'], { x: 2.55, z: -17.2, centerY: 1.3 }, [-17.2, -26.4], [1.05, 1.28]);
const R2_MOVE = [
  plate(2, 'r2c', 'Barriguinha que cruza', { x: 0.1, y: 0.15, z: -14.2, scale: 0.95 }, { move: { axis: 'x', min: -1.15, max: 1.25, speed: 0.85, phase: 0.4 } }),
  plate(2, 'r2d', 'Barriguinha do sobe-desce', { x: -0.15, y: 0, z: -21.5, scale: 1 }, { move: { kind: 'bob', min: 0, max: 1.4, speed: 1.05, phase: 0.9 } }),
];

// Round 3: três filas paradas. O Canhão mata as três de cada linha.
const R3_X = [-1.7, 0, 1.75];
const R3 = R3_X.flatMap((x, i) => {
  const names = ['da porteira', 'do meio do campo', 'do horizonte'].map((w) => `Barriguinha ${w}`);
  const letter = 'abc'[i];
  return laneOf(3, `r3${letter}`, names, { x, z: -36, centerY: 1.95 }, [-36, -52, -68], [1.7, 2.15, 2.6]);
});

export const ROUNDS = [
  { n: 1, key: 'carabina', weapon: GUN_IDX.carabina, limit: 12, targets: R1 },
  { n: 2, key: 'torresmo', weapon: GUN_IDX.torresmo, limit: 9, targets: [...R2_A, ...R2_B, ...R2_MOVE] },
  { n: 3, key: 'canhao', weapon: GUN_IDX.canhao, limit: 11, targets: R3 },
];

const ALL = ROUNDS.flatMap((r) => r.targets);
const BY_ID = new Map(ALL.map((t) => [t.id, t]));

export function roundOf(n) { return ROUNDS.find((r) => r.n === n) || null; }
export function pitTargets() { return ALL.map((t) => ({ ...t })); }
export function pitTarget(id) { return BY_ID.get(id) || null; }
export function pitEnemies() { return pitTargets(); }

export function poseAt(t, time) {
  const base = { x: t.x, y: t.y || 0, z: t.z, yaw: 0 };
  if (!t.move) return base;
  const m = t.move;
  const u = Math.sin((time || 0) * m.speed + (m.phase || 0));
  if (m.kind === 'bob') {
    const y = (m.min + m.max) / 2 + (m.max - m.min) / 2 * u;
    return { x: t.x, y, z: t.z, yaw: 0 };
  }
  const alongN = (m.min + m.max) / 2 + (m.max - m.min) / 2 * u;
  if (m.axis === 'y') return { x: t.x, y: alongN, z: t.z, yaw: 0 };
  if (m.axis === 'x') return { x: alongN, y: t.y || 0, z: t.z, yaw: 0 };
  return { x: t.x, y: t.y || 0, z: alongN, yaw: 0 };
}

export function exposed(t, time) {
  if (!t || !t.hide) return true;
  const u = Math.sin((time || 0) * t.hide.speed + (t.hide.phase || 0));
  return u >= (t.hide.gate ?? -0.25);
}

export function plateCenter(t, time) {
  const pose = poseAt(t, time);
  const scale = t.scale || 1;
  const h = BOARD.h * scale;
  const yaw = faceYaw(t.face) + (pose.yaw || 0);
  return {
    x: pose.x + Math.sin(yaw) * (BOARD.d / 2),
    y: pose.y + BOARD.y + h * 0.45,
    z: pose.z + Math.cos(yaw) * (BOARD.d / 2),
  };
}

export function centerRadius(t) {
  return Math.max(0.12, (t.scale || 1) * 0.2);
}

export function plateAabb(t, time) {
  const pose = poseAt(t, time);
  const scale = t.scale || 1;
  const w = BOARD.w * scale;
  const h = BOARD.h * scale;
  const yaw = faceYaw(t.face) + (pose.yaw || 0);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const hx = w / 2;
  const hz = BOARD.d / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const lx of [-hx, hx]) for (const lz of [-hz, hz]) {
    const wx = pose.x + lx * c + lz * s;
    const wz = pose.z - lx * s + lz * c;
    minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
    minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
  }
  const y0 = pose.y + BOARD.y;
  return { minX, maxX, minY: y0, maxY: y0 + h, minZ, maxZ };
}

export function boardAabb(t, _ground = 0, time = 0) {
  return plateAabb(t, time);
}

export function moverAt(t, time) { return poseAt(t, time); }

function finite(n) { return typeof n === 'number' && Number.isFinite(n); }

function rayOf(e) {
  if (![e.ox, e.oy, e.oz, e.dx, e.dy, e.dz].every(finite)) return null;
  const len = Math.hypot(e.dx, e.dy, e.dz);
  if (!(len > 1e-8)) return null;
  return { ox: e.ox, oy: e.oy, oz: e.oz, dx: e.dx / len, dy: e.dy / len, dz: e.dz / len };
}

function pointDist(ray, c) {
  const vx = c.x - ray.ox;
  const vy = c.y - ray.oy;
  const vz = c.z - ray.oz;
  const t = vx * ray.dx + vy * ray.dy + vz * ray.dz;
  return {
    t,
    dist: Math.hypot(ray.ox + ray.dx * t - c.x, ray.oy + ray.dy * t - c.y, ray.oz + ray.dz * t - c.z),
  };
}

export function aimAt(t, time, eye = EYE_POS) {
  const c = plateCenter(t, time);
  const dx = c.x - eye.x;
  const dy = c.y - eye.y;
  const dz = c.z - eye.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { ox: eye.x, oy: eye.y, oz: eye.z, dx: dx / len, dy: dy / len, dz: dz / len };
}

function pierceBonus(extras) {
  let sum = 0;
  for (let i = 0; i < extras; i++) sum += SCORE.pierce + i * SCORE.pierceStep;
  return sum;
}

export function shotLabel(dropped) {
  const n = dropped.length;
  const extras = Math.max(0, n - 1);
  const center = dropped.some((d) => d.center);
  if (extras >= 2) return `+FURO x${n} · +COMBO`;
  if (extras === 1) return `+FURO x${n}`;
  if (center) return '+CENTRO';
  if (n) return '+ALVO';
  return '+ERRO';
}

// Um tiro na fila. Devolve quem caiu, na ordem da bala, com o dano real da arma.
export function resolveShot(ray, weapon, time, alive, hp) {
  const W = WEAPONS[weapon];
  if (!ray || !W) return { dropped: [], end: null, label: '+ERRO' };
  const hits = [];
  for (const t of ALL) {
    if (!alive.has(t.id) || !exposed(t, time)) continue;
    const box = plateAabb(t, time);
    const dist = rayAabb(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, box, W.range);
    if (dist == null) continue;
    const c = plateCenter(t, time);
    const near = pointDist(ray, c);
    const center = near.dist <= centerRadius(t) && Math.abs(near.t - dist) < 1.4;
    hits.push({ id: t.id, t: dist, center });
  }
  hits.sort((a, b) => a.t - b.t);
  let mul = 1;
  let bodies = 0;
  const dropped = [];
  let end = null;
  for (const h of hits) {
    const dmg = W.dmg * (h.center ? W.headMul : 1) * mul;
    const next = (hp.get(h.id) || 0) - dmg;
    hp.set(h.id, next);
    end = h.t;
    if (next <= 0) {
      alive.delete(h.id);
      dropped.push({ id: h.id, center: h.center, dmg });
    }
    if (++bodies > (W.pierce || 0)) break;
    mul *= W.pierceMul ?? 1;
  }
  return { dropped, end, label: shotLabel(dropped) };
}

export function suggestion(stars) {
  if (stars >= 3) return { id: 'capataz', label: 'Capataz', hint: 'a bancada foi sua' };
  if (stars >= 2) return { id: 'ceva', label: 'Ceva', hint: 'dá pra apertar o ferrolho' };
  if (stars >= 1) return { id: 'leitao', label: 'Leitão', hint: 'mira no centro e aproveita o furo' };
  return { id: '', label: '', hint: '' };
}

const empty = (reason) => ({
  ok: false, ranked: false, reason, started: false, finished: false,
  raw: null, penalty: 0, bonus: 0, final: null, civs: 0, stars: 0,
  missed: ALL.map((t) => t.id), down: [], pops: [], rounds: [],
  suggestion: suggestion(0), blocked3: false, bonusZone: null, qs: 0,
  last: '', left: ALL.map((t) => t.id), openRound: 0, shotEnd: null,
});

export function starsOf(final, finished) {
  if (!finished || final == null) return 0;
  if (final <= SNIPER.star3) return 3;
  if (final <= SNIPER.star2) return 2;
  return 1;
}

export function inspectRun(events) {
  if (!Array.isArray(events) || events.length < 2 || events.length > 80) return empty('diário');
  let prev = -1;
  let started = false;
  let open = 0;
  let roundStart = 0;
  let finishT = null;
  let expect = 1;
  const alive = new Set(ALL.map((t) => t.id));
  const hp = new Map(ALL.map((t) => [t.id, TARGET_HP]));
  const down = [];
  const rounds = [];
  let bonus = 0;
  let penalty = 0;
  let last = '';
  let shotEnd = null;
  let inMag = 0;
  let lastShot = null;
  let sawEnd = false;
  for (const e of events) {
    if (!e || typeof e.k !== 'string' || !finite(e.t)) return empty('diário');
    if (e.t < -1e-9 || e.t > 900 || e.t + 1e-9 < prev) return empty('ordem');
    prev = e.t;
    if (e.k === 'start') {
      if (started || e.t !== 0) return empty('ordem');
      started = true;
      continue;
    }
    if (!started) return empty('ordem');
    if (e.k === 'round') {
      if (e.n !== expect || open) return empty('ordem');
      if (Math.abs(e.t - (rounds.length ? rounds[rounds.length - 1].rawSum : 0)) > 1e-6 && rounds.length) return empty('ordem');
      open = e.n;
      roundStart = e.t;
      inMag = 0;
      lastShot = null;
      sawEnd = false;
      continue;
    }
    if (e.k === 'shot') {
      if (!open || e.n !== open || e.w !== roundOf(open).weapon) return empty('arma');
      const local = e.t - roundStart;
      const limit = roundOf(open).limit;
      if (local < -1e-6 || local > limit + LIMIT_SLACK) return empty('tempo');
      const need = inMag >= WEAPONS[e.w].mag ? WEAPONS[e.w].reload : (lastShot == null ? 0 : WEAPONS[e.w].rate);
      if (lastShot != null && e.t + CADENCE_SLACK < lastShot + need) return empty('cadência');
      if (inMag >= WEAPONS[e.w].mag) inMag = 0;
      const ray = rayOf(e);
      if (!ray) return empty('diário');
      const hit = resolveShot(ray, e.w, local, alive, hp);
      shotEnd = hit.end;
      const gained = hit.dropped.filter((d) => d.center).length * SCORE.center + pierceBonus(Math.max(0, hit.dropped.length - 1));
      bonus += gained;
      if (!hit.dropped.length) penalty += SCORE.miss;
      for (const d of hit.dropped) down.push(d.id);
      last = hit.label;
      lastShot = e.t;
      inMag += 1;
      continue;
    }
    if (e.k === 'roundEnd') {
      if (!open || e.n !== open || sawEnd) return empty('ordem');
      const spec = roundOf(open);
      const raw = e.t - roundStart;
      const left = spec.targets.filter((t) => alive.has(t.id));
      if (left.length && raw + 1e-6 < spec.limit - LIMIT_SLACK) return empty('tempo');
      if (raw > spec.limit + LIMIT_SLACK) return empty('tempo');
      let extraBonus = 0;
      let extraPen = 0;
      if (!left.length) extraBonus = Math.max(0, spec.limit - raw) * SCORE.leftover;
      else extraPen = left.length * SCORE.alive;
      bonus += extraBonus;
      penalty += extraPen;
      rounds.push({
        n: open,
        raw: ROUND(raw),
        bonus: 0,
        penalty: 0,
        final: 0,
        rawSum: e.t,
        extraBonus,
        extraPen,
      });
      sawEnd = true;
      open = 0;
      expect += 1;
      continue;
    }
    if (e.k === 'finish') {
      if (finishT != null || open || expect !== 4) return empty('ordem');
      finishT = e.t;
      continue;
    }
    return empty('diário');
  }
  // Reparte bônus e penalidade de cada round a partir do diário já aceito.
  // A segunda passagem só lê; não muda quem caiu.
  if (rounds.length) {
    const again = replayRounds(events);
    for (let i = 0; i < rounds.length; i++) {
      const part = again[i];
      rounds[i].bonus = ROUND(part.bonus);
      rounds[i].penalty = ROUND(part.penalty);
      rounds[i].final = ROUND(part.raw - part.bonus + part.penalty);
    }
  }
  const missed = ALL.filter((t) => alive.has(t.id)).map((t) => t.id);
  const finished = finishT != null && rounds.length === 3;
  const raw = finished ? finishT : null;
  const final = finished ? ROUND(finishT - bonus + penalty) : null;
  const stars = starsOf(final, finished);
  let reason = 'ok';
  if (!started) reason = 'largada';
  else if (!finished) reason = open ? 'andamento' : (finishT == null ? 'andamento' : 'ordem');
  return {
    ok: finished, ranked: false, reason, started, finished,
    raw, penalty: ROUND(penalty), bonus: ROUND(bonus), final,
    civs: 0, stars, missed, down, pops: rounds.map((r) => r.n),
    rounds: rounds.map(({ n, raw: rr, bonus: bb, penalty: pp, final: ff }) => ({ n, raw: rr, bonus: bb, penalty: pp, final: ff })),
    suggestion: suggestion(stars), blocked3: false, bonusZone: last.includes('CENTRO') ? 'center' : (last.includes('FURO') ? 'pierce' : null),
    qs: 0, last, left: missed, openRound: open, shotEnd,
  };
}

function replayRounds(events) {
  const out = [];
  let open = 0;
  let roundStart = 0;
  let bonus = 0;
  let penalty = 0;
  const alive = new Set(ALL.map((t) => t.id));
  const hp = new Map(ALL.map((t) => [t.id, TARGET_HP]));
  for (const e of events) {
    if (e.k === 'round') {
      open = e.n;
      roundStart = e.t;
      bonus = 0;
      penalty = 0;
      continue;
    }
    if (e.k === 'shot' && open) {
      const hit = resolveShot(rayOf(e), e.w, e.t - roundStart, alive, hp);
      bonus += hit.dropped.filter((d) => d.center).length * SCORE.center + pierceBonus(Math.max(0, hit.dropped.length - 1));
      if (!hit.dropped.length) penalty += SCORE.miss;
      continue;
    }
    if (e.k === 'roundEnd' && open) {
      const spec = roundOf(open);
      const raw = e.t - roundStart;
      const left = spec.targets.filter((t) => alive.has(t.id));
      if (!left.length) bonus += Math.max(0, spec.limit - raw) * SCORE.leftover;
      else penalty += left.length * SCORE.alive;
      out.push({ raw, bonus, penalty });
      open = 0;
    }
  }
  return out;
}

export function minPlausible() {
  return perfectReport().raw;
}

export function rankFloor() {
  return ROUND(Math.max(0, SNIPER.rankMin));
}

export function rankedRun(events) {
  const run = inspectRun(events);
  if (!run.finished) return run;
  const floor = rankFloor();
  const cap = perfectReport().bonus + 0.05;
  if (!(run.raw + 1e-6 >= floor) || !(run.final + 1e-6 >= floor)) return { ...run, ranked: false, reason: 'rápido' };
  if (run.final + 1e-6 < run.raw - cap) return { ...run, ranked: false, reason: 'rápido' };
  return { ...run, ranked: true, reason: 'ok' };
}

function cadenceTimes(weapon, shots) {
  const W = WEAPONS[weapon];
  const times = [];
  let t = 0;
  let inMag = 0;
  for (let i = 0; i < shots; i++) {
    times.push(ROUND(t));
    inMag += 1;
    if (i === shots - 1) break;
    if (inMag >= W.mag) { t += W.reload; inMag = 0; }
    else t += W.rate;
  }
  return times;
}

function frontTargets(round) {
  if (round.n === 1) return round.targets.slice();
  if (round.n === 2) return [round.targets[0], round.targets[2], round.targets[4], round.targets[5]];
  return [round.targets[0], round.targets[3], round.targets[6]];
}

export function scriptRun({ slip = 0 } = {}) {
  const events = [{ k: 'start', t: 0 }];
  let t = 0;
  for (const round of ROUNDS) {
    events.push({ k: 'round', n: round.n, t: ROUND(t) });
    const fronts = frontTargets(round);
    const gaps = cadenceTimes(round.weapon, fronts.length);
    let end = t;
    fronts.forEach((target, i) => {
      const at = ROUND(t + gaps[i] + (i === 0 ? 0 : slip));
      const local = at - t;
      events.push({ k: 'shot', n: round.n, t: at, w: round.weapon, ...aimAt(target, local) });
      end = at;
    });
    events.push({ k: 'roundEnd', n: round.n, t: ROUND(end) });
    t = end;
  }
  events.push({ k: 'finish', t: ROUND(t) });
  return events;
}

let _perfect = null;
export function perfectReport() {
  if (_perfect) return _perfect;
  const events = scriptRun();
  const run = inspectRun(events);
  _perfect = {
    events,
    raw: run.raw,
    bonus: run.bonus,
    penalty: run.penalty,
    final: run.final,
    stars: run.stars,
    missed: run.missed.slice(),
    rounds: run.rounds.map((r) => ({ ...r })),
    down: run.down.length,
  };
  return _perfect;
}

export function bonusLine(zone) {
  if (zone === 'center') return 'centro';
  if (zone === 'pierce') return 'furo';
  return '—';
}

export const SNIPER = {
  mode: 'pocilga',
  map: MAP,
  title: courseTitle(),
  label: MAP_LABEL,
  name: CAPATAZ_TITLE,
  localKey: 'docao.sniper.best',
  pistol: GUN_IDX.carabina,
  weapon: GUN_IDX.carabina,
  knife: null,
  infiniteReserve: true,
  // Final perfeito (perfectReport, ferrolho real, sem erro):
  //   bruto 13,530 − bônus 5,647 = 7,883 s.
  //   R1 Carabina 6,380 − 1,362 = 5,018
  //   R2 Torresmo 3,450 − 1,455 = 1,995
  //   R3 Canhão   3,700 − 2,830 = 0,870
  // Piso 7 s: abaixo dos 7,883 e acima de um final que furaria o ferrolho.
  // 3 estrelas até 16 s, 2 até 26 s.
  rankMin: 7,
  star3: 16,
  star2: 26,
  spawn: [EYE_POS.x, EYE_POS.z],
  spawnYaw: 0,
  spawnPitch: -0.04,
  tower: { x: -1.05, z: 4.05, y: 0 },
  board: { x: 1.32, y: 1.45, z: 3.15, yaw: -Math.PI / 2 },
  lines: [
    'Capataz da Granja. A bancada é sua: não precisa correr.',
    'Round 1, Carabina: a Barriguinha só cai no centro. O corpo não derruba.',
    'Round 2, Torresmo. Round 3, Canhão, com a porteira aberta no fundo.',
    'Centro, furo e o tempo que sobra diminuem o relógio. Erro e placa de pé somam. T recomeça.',
  ],
  hudIdle: 'Capataz · três rounds',
  leadIdle: 'Atire na bolinha da placa pra ligar o fantasma. O primeiro tiro liga o relógio.',
  path: [
    { x: 0, z: 2.6, y: 0 },
    { x: 0.7, z: 2.6, y: 0 },
    { x: 0.7, z: 3.3, y: 0 },
    { x: -0.7, z: 3.3, y: 0 },
    { x: -0.7, z: 2.6, y: 0 },
    { x: 0, z: 2.6, y: 0 },
  ],
  gates: [],
  rounds: ROUNDS,
};
export const PIT = SNIPER;

export function inGate() { return false; }
export function onFinishLine() { return false; }
export function onSprint() { return false; }
export function pitRescue() { return null; }
export function fillPops(have) { return Array.isArray(have) ? have.slice() : []; }
export function zombiesAwake() { return false; }

export { rayAabb, formatPit, BOARD };

// Galpão da bancada. A porteira do fundo é só vão: a folha que abre
// mora no cliente, pra sumir no round 3 sem deixar caixa sólida no mapa.
export function sniperPieces() {
  const out = [];
  const add = (x0, y0, z0, x1, y1, z1, extra) => out.push({
    b: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)],
    ...extra,
  });
  const wall = (x0, z0, x1, z1, h = 4.8, y0 = 0, tone = 'wood') => add(x0, y0, z0, x1, y0 + h, z1, { tone });
  const slab = (x0, z0, x1, z1, y, tone = 'roof', th = 0.28) => add(x0, y - th, z0, x1, y, z1, { floor: true, tone });

  // Bancada fechada. A janela da mureta cobre a mira em pé e esconde o agachado.
  wall(-1.7, 1.15, -0.95, 1.45, 2.7, 0, 'brick');
  wall(0.95, 1.15, 1.7, 1.45, 2.7, 0, 'brick');
  wall(-0.95, 1.15, 0.95, 1.45, 1.18, 0, 'brick');
  wall(-0.95, 1.15, 0.95, 1.45, 0.85, 1.85, 'brick');
  wall(-1.7, 4.35, 1.7, 4.55, 2.7, 0, 'brick');
  wall(-1.7, 1.15, -1.5, 4.55, 2.7, 0, 'wood');
  wall(1.5, 1.15, 1.7, 4.55, 2.7, 0, 'wood');
  slab(-1.7, 1.15, 1.7, 4.55, 2.7, 'roof', 0.16);

  // Galpão até a porteira.
  wall(-7.4, -20.4, -7.05, 4.3, 5.1, 0, 'wood');
  wall(7.05, -20.4, 7.4, 4.3, 5.1, 0, 'wood');
  wall(-7.4, 4.1, 7.4, 4.35, 5.1, 0, 'wood');
  wall(-7.4, -20.4, -2.4, -20.05, 5.1, 0, 'barn');
  wall(2.4, -20.4, 7.4, -20.05, 5.1, 0, 'barn');
  wall(-2.4, -20.4, 2.4, -20.05, 1.35, 3.15, 'barn');
  slab(-7.4, -20.4, 7.4, 4.3, 5.15, 'roof', 0.22);

  // Campo do Canhão: muretas baixas, sem teto.
  wall(-8.2, -78, -7.9, -20.05, 1.15, 0, 'fence');
  wall(7.9, -78, 8.2, -20.05, 1.15, 0, 'fence');
  wall(-8.2, -78, 8.2, -77.7, 1.15, 0, 'fence');
  return out;
}
