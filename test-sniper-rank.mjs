// Ranking do Capataz no id sniper. A Granja antiga continua no banco.
// Uso: node test-sniper-rank.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { scriptRun as granjaScript } from './shared/granja.js';
import { scriptRun, rankedRun, SNIPER, courseTitle } from './shared/sniper-course.js';
import { pitRank, pitSave } from './server/src/pocilga.js';
import { handleAccountRoute } from './server/src/auth.js';

const fails = [];
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) fails.push(m); };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const migs = readdirSync(new URL('./server/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort();
ok(migs.at(-1).startsWith('0016_') && !migs.some((f) => f.startsWith('0017')), `sem migração nova depois de ${migs.at(-1)}`);

function memory() {
  const db = new DatabaseSync(':memory:');
  for (const f of migs) db.exec(read('./server/migrations/' + f));
  const bound = (sql, args) => {
    if (!args.length) return [];
    if (/\?\d/.test(sql)) { const o = {}; args.forEach((v, i) => { o[i + 1] = v; }); return [o]; }
    return args;
  };
  const wrap = (sql, args = []) => ({ sql, args, bind(...a) { return wrap(sql, a); },
    async all() { return { results: db.prepare(sql).all(...bound(sql, args)) }; },
    async first() { return db.prepare(sql).get(...bound(sql, args)) || null; },
    async run() { const r = db.prepare(sql).run(...bound(sql, args)); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; } });
  return { db, env: { DB: { prepare: (sql) => wrap(sql) } } };
}
const { db, env } = memory();
const add = (nick) => db.prepare('INSERT INTO accounts (nick, nick_key, pass_hash, created_at) VALUES (?, ?, ?, ?)').run(nick, nick.toLowerCase(), 'x', 1);
add('Ana'); add('Beto');
const idOf = (nick) => db.prepare('SELECT id FROM accounts WHERE nick = ?').get(nick).id;
const rowOf = (nick, map) => db.prepare('SELECT t.map, t.best_ms, t.runs FROM pocilga_times t JOIN accounts a ON a.id = t.account_id WHERE a.nick = ? AND t.map = ?').get(nick, map);

const farm = await pitSave(env, idOf('Ana'), granjaScript({ finish: 42 }), 'granja');
ok(farm.status === 200 && rowOf('Ana', 'granja').best_ms === 42000, 'a Granja antiga ainda grava no id granja');

const events = scriptRun();
const run = rankedRun(events);
const saved = await pitSave(env, idOf('Beto'), events, 'sniper');
ok(saved.status === 200 && saved.body.saved && saved.body.run.map === 'sniper' && saved.body.run.ranked, `corrida do Capataz entra no id sniper (${saved.body.run && saved.body.run.final})`);
ok(rowOf('Beto', 'sniper').best_ms === Math.round(run.final * 1000) && !rowOf('Beto', 'granja'), 'o tempo novo não cai na linha da Granja antiga');
ok(rowOf('Ana', 'granja').best_ms === 42000, 'o tempo antigo da Granja continua no banco');

const rushed = events.map((e) => ({ ...e, t: e.t > 0 ? Math.round(e.t * 0.2 * 1000) / 1000 : 0 }));
const fast = await pitSave(env, idOf('Beto'), rushed, 'sniper');
ok(fast.status === 422 && rowOf('Beto', 'sniper').best_ms === Math.round(run.final * 1000), `abaixo do possível é recusado e o recorde fica (${fast.body.run && fast.body.run.reason})`);

const board = await pitRank(env, idOf('Beto'), 10, 'sniper');
ok(board.map === 'sniper' && board.rows[0].nick === 'Beto' && board.me.nick === 'Beto', 'o ranking pedido é o do sniper');
const oldBoard = await pitRank(env, idOf('Ana'), 10, 'granja');
ok(oldBoard.rows[0].nick === 'Ana' && oldBoard.map === 'granja', 'o ranking antigo da Granja ainda responde quem pedir o id granja');

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const listed = await handleAccountRoute(new Request('http://local/api/pocilga/rank?map=sniper'), env, new URL('http://local/api/pocilga/rank?map=sniper'), json);
const listedBody = await listed.json();
ok(listed.status === 200 && listedBody.map === 'sniper' && listedBody.rows[0].nick === 'Beto', 'GET do ranking sniper');
ok(SNIPER.rankMin === 7 && courseTitle() === 'Capataz da Granja', 'piso 7 s e o nome Capataz da Granja');

console.log(fails.length ? `FALHOU ${fails.length}` : 'TUDO OK');
process.exit(fails.length ? 1 : 0);
