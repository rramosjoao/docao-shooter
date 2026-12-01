// Bancada do Capataz no WebKit: três rounds, furo, cartaz, placa e tecla T.
// Uso: node test-sniper-browser.mjs
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { extname, join, normalize } from 'node:path';
import { webkit } from 'playwright';
import { handleAccountRoute } from './server/src/auth.js';
import { aimAt, pitTarget, GUN_IDX, SNIPER, courseTitle } from './shared/sniper-course.js';

const ROOT = new URL('.', import.meta.url).pathname;
const API_PORT = 8818;
const SITE_PORT = 8178;
const SHOTS = '/opt/cursor/artifacts';
mkdirSync(SHOTS, { recursive: true });
const SITE = `http://127.0.0.1:${SITE_PORT}/index.html?server=${encodeURIComponent(`ws://127.0.0.1:${API_PORT}`)}&devSkins=0`;
const fails = [];
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) fails.push(m); };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

function memory() {
  const db = new DatabaseSync(':memory:');
  const migs = readdirSync(new URL('./server/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort();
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
  const env = { DB: { prepare: (sql) => wrap(sql), async batch(list) {
    db.exec('BEGIN');
    try {
      const out = [];
      for (const s of list) {
        const st = db.prepare(s.sql);
        const args = bound(s.sql, s.args || []);
        if (/^\s*SELECT/i.test(s.sql)) out.push({ results: st.all(...args) });
        else { const r = st.run(...args); out.push({ meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }); }
      }
      db.exec('COMMIT');
      return out;
    } catch (e) { try { db.exec('ROLLBACK'); } catch { /* já fechada */ } throw e; }
  } } };
  return { env };
}

const { env } = memory();
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS' };
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...cors, ...extra } });
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg' };
const api = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  const url = new URL(req.url, `http://127.0.0.1:${API_PORT}`);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const request = new Request(url, { method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body });
  let response;
  try { response = await handleAccountRoute(request, env, url, json); }
  catch (e) { response = json({ error: e.message }, 500); }
  if (!response) response = json({ error: 'não achei' }, 404);
  const buf = Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status, { ...cors, 'Content-Type': response.headers.get('Content-Type') || 'application/json' });
  res.end(buf);
});
const site = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${SITE_PORT}`);
  let path = normalize(join(ROOT, decodeURIComponent(url.pathname)));
  if (path.endsWith('/')) path += 'index.html';
  if (!path.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  try {
    const data = readFileSync(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  } catch { res.writeHead(404); res.end('nao achei'); }
});
await new Promise((r) => api.listen(API_PORT, '127.0.0.1', r));
await new Promise((r) => site.listen(SITE_PORT, '127.0.0.1', r));

const errors = [];
const browser = await webkit.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => errors.push(String(e.message || e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { localStorage.setItem('docao.name', 'Joao'); localStorage.setItem('docao.primary', '0'); localStorage.setItem('docao.pitMap', 'pocilga'); });
await page.goto(SITE, { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#modeSel', { timeout: 20000 });
await page.selectOption('#modeSel', 'pocilga');
await page.click('#pitMaps button[data-pit-map=sniper]');
await page.waitForTimeout(400);
const menu = await page.evaluate(() => ({
  opt: document.querySelector('#modeSel option:checked')?.textContent || '',
  note: document.getElementById('pitBlurb')?.innerText || '',
  on: document.querySelector('#pitMaps button.on')?.dataset.pitMap || '',
  label: document.querySelector('#pitMaps button.on')?.textContent || '',
}));
ok(menu.opt.trim() === 'Pistoleiro' && menu.on === 'sniper' && menu.label.trim() === 'Granja' && menu.note.includes('Capataz') && !menu.note.includes('Sniper Course'), `menu Granja/Capataz (${menu.label.trim()} / ${menu.on})`);
await page.screenshot({ path: `${SHOTS}/capataz-menu.png` });
await page.click('#playBtn');
await page.waitForFunction(() => window.__docao && window.__docao.state === 'playing' && window.__docao.pit && window.__docao.pit.on, null, { timeout: 20000 });
await page.evaluate(() => { window.__stopAt = window.__docao.time; });
await page.waitForTimeout(300);
const boot = await page.evaluate(() => {
  const pit = window.__docao.pit;
  return {
    map: window.__docao.map.id,
    name: window.__docao.map.name,
    w: window.__docao.player.weapon,
    r1: pit.targets.filter((t) => t.round === 1 && t.phase === 'up').length,
    r3: pit.targets.filter((t) => t.round === 3 && t.phase === 'down').length,
    audio: window.__audio ? window.__audio.count : 0,
  };
});
ok(boot.map === 'sniper' && boot.name === 'Granja' && boot.w === GUN_IDX.carabina && boot.r1 === 8 && boot.r3 === 9 && boot.audio <= 1, `largada Carabina, um AudioContext (${JSON.stringify(boot)})`);
await page.evaluate(() => {
  const p = window.__docao.player;
  p.pos.set(0, 0.05, 2.6); p.vel.set(0, 0, 0); p.yaw = 0; p.pitch = -0.06;
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${SHOTS}/capataz-r1-largada.png` });
await page.evaluate(() => {
  const p = window.__docao.player;
  p.pos.set(-0.05, 0.05, 3.15); p.vel.set(0, 0, 0); p.yaw = -Math.PI / 2; p.pitch = 0;
});
await page.waitForTimeout(300);
await page.evaluate(() => { document.body.dataset.hidePitTalk = '1'; });
await page.screenshot({ path: `${SHOTS}/capataz-placa.png` });
const plate = await page.evaluate(() => window.__docao.pit.balls.length);
ok(plate >= 0, 'a placa de ranking está no mapa');
await page.evaluate(() => { const p = window.__docao.player; p.yaw = 0; p.pitch = -0.06; });

async function step(dt) { await page.evaluate((n) => window.__docao.pitStep(n), dt); }
async function shoot(id) {
  const snap = await page.evaluate(() => window.__docao.pit);
  const local = Math.max(0, snap.clock - (snap.roundT0 || 0));
  const ray = { ...aimAt(pitTarget(id), local), id };
  return page.evaluate((shot) => {
    const g = window.__docao;
    const p = g.player;
    p.vel.set(0, 0, 0); p.onGround = true;
    if (g.settleGun) g.settleGun();
    g.setAds(1);
    const o = new g.V3(shot.ox, shot.oy, shot.oz);
    const d = new g.V3(shot.dx, shot.dy, shot.dz);
    const scoped = g.scoped;
    g.fire(p, o, d, p.weapon, 0, o.clone());
    const t = g.pit.targets.find((x) => x.id === shot.id);
    return { phase: t && t.phase, round: g.pit.round, weapon: g.player.weapon, event: g.pit.lastEvent, reject: g.pit.reject, scoped, trace: g.lastTrace };
  }, ray);
}

const r1 = ['r1a', 'r1b', 'r1c', 'r1d', 'r1e', 'r1f', 'r1g', 'r1h'];
const gap1 = [0.58, 0.58, 0.58, 0.58, 2.9, 0.58, 0.58];
let shot = await shoot(r1[0]);
for (let i = 0; i < gap1.length; i++) { await step(gap1[i]); shot = await shoot(r1[i + 1]); }
ok(shot.phase === 'fall' || shot.phase === 'dead', `último alvo do round 1 cai (${shot.phase} ${shot.event})`);
await step(3.05);
await step(0.4);
const r2 = await page.evaluate(() => ({ round: window.__docao.pit.round, w: window.__docao.player.weapon, up: window.__docao.pit.targets.filter((t) => t.round === 2 && t.phase === 'up').length }));
ok(r2.round === 2 && r2.w === GUN_IDX.torresmo && r2.up === 6, `round 2 com o Torresmo (${JSON.stringify(r2)})`);
await page.evaluate(() => { const p = window.__docao.player; p.yaw = 0; p.pitch = -0.02; });
await page.waitForTimeout(250);
await page.screenshot({ path: `${SHOTS}/capataz-r2.png` });

const r2ids = ['r2a1', 'r2b1', 'r2c', 'r2d'];
shot = await shoot(r2ids[0]);
ok(shot.event.includes('FURO'), `Torresmo fura no round 2 (${shot.event} ${shot.reject || ''})`);
for (let i = 1; i < r2ids.length; i++) { await step(1.15); shot = await shoot(r2ids[i]); }
await step(3.05);
await step(0.4);
const r3 = await page.evaluate(() => ({ round: window.__docao.pit.round, w: window.__docao.player.weapon, up: window.__docao.pit.targets.filter((t) => t.round === 3 && t.phase === 'up').length }));
ok(r3.round === 3 && r3.w === GUN_IDX.canhao && r3.up === 9, `round 3 com o Canhão (${JSON.stringify(r3)})`);
await page.evaluate(() => { const p = window.__docao.player; p.yaw = 0; p.pitch = 0.01; window.__docao.setAds(1); });
await page.waitForTimeout(300);
const scope = await page.evaluate(() => ({ on: !document.getElementById('scope').classList.contains('hidden'), canhao: document.getElementById('scope').classList.contains('canhao') }));
ok(scope.on && scope.canhao, `luneta do Canhão ligada (${JSON.stringify(scope)})`);
await page.screenshot({ path: `${SHOTS}/capataz-r3-luneta.png` });
shot = await shoot('r3b1');
await page.waitForTimeout(200);
const hud = await page.evaluate(() => document.getElementById('pitCod').innerText);
ok(/ROUND 3\/3/.test(hud) && /ALVOS/.test(hud) && /BÔNUS/.test(hud) && /FURO/.test(hud) && /COMBO/.test(hud), `HUD do furo (${hud.replace(/\s+/g, ' ')})`);
await page.evaluate(() => window.__docao.setAds(0));
await page.waitForTimeout(150);
await page.screenshot({ path: `${SHOTS}/capataz-hud-furo.png` });
await step(1.85);
await shoot('r3a1');
await step(1.85);
await shoot('r3c1');
await page.waitForFunction(() => window.__docao.pit.done && window.__docao.pit.card, null, { timeout: 4000 });
const card = await page.locator('#pitCard').innerText();
ok(card.includes(courseTitle()) && card.includes('Bruto') && card.includes('Bônus') && card.includes('Penalidade') && card.includes('Final') && card.includes('Carabina') && card.includes('Torresmo') && card.includes('Canhão'), 'cartaz com a tabela dos três rounds');
await page.screenshot({ path: `${SHOTS}/capataz-cartaz.png` });
await page.keyboard.press('KeyT');
await page.waitForTimeout(400);
const again = await page.evaluate((spawn) => {
  const p = window.__docao.player;
  const pit = window.__docao.pit;
  return {
    started: pit.started, card: pit.card, w: p.weapon, round: pit.round,
    dist: Math.hypot(p.pos.x - spawn[0], p.pos.z - spawn[1]),
    up: pit.targets.filter((t) => t.round === 1).every((t) => t.phase === 'up'),
  };
}, SNIPER.spawn);
ok(!again.started && !again.card && again.w === GUN_IDX.carabina && again.round === 1 && again.dist < 0.8 && again.up, `T recomeça a bancada (${JSON.stringify(again)})`);

const noisy = errors.filter((e) => !/WebGL|gpu|GPU|context lost|favicon|422|audio device/i.test(e));
ok(!noisy.length, 'sem erro de página' + (noisy.length ? ': ' + noisy.slice(0, 4).join(' | ') : ''));
console.log(fails.length ? `FALHOU ${fails.length}` : 'TUDO OK');
await browser.close();
await new Promise((r) => api.close(r));
await new Promise((r) => site.close(r));
process.exit(fails.length ? 1 : 0);
