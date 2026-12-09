// Mata-mata online jogado no controle falso (gamepad.js). Precisa do Worker local com ALLOW_TEST (teleporte de teste):
//   cd server && npx wrangler dev --port 8787 --var ALLOW_TEST:1
// Uso: node test-gamepad-online.mjs [urlDoSite] [ws do servidor] [chromium|webkit]
// Ana cria a sala e inicia só pelo controle, Beto entra pelo link. Ana pururuca o Beto no RT, o Beto renasce no A,
// a Ana vê o placar no View e sai pro menu pela pausa (Start → Sair pro menu → A).
import { chromium, webkit } from 'playwright';
import { readFileSync } from 'fs';
const SITE = process.argv[2] || 'http://localhost:8124/', SERVER = process.argv[3] || 'ws://127.0.0.1:8787', KIND = process.argv[4] || 'chromium';
const fails = []; const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + msg); if (!c) fails.push(msg); };
const src = readFileSync(new URL('./test-gamepad.mjs', import.meta.url), 'utf8');
const FAKE_PAD = (0, eval)('(' + src.slice(src.indexOf('export const FAKE_PAD = ') + 24, src.indexOf('};\nawait ctx.addInitScript(FAKE_PAD)') + 1) + ')');
const browser = await (KIND === 'webkit' ? webkit : chromium).launch(KIND === 'webkit' ? {} : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function client(name, query = '') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(FAKE_PAD);
  await ctx.addInitScript((n) => { localStorage.setItem('docao.name', n); localStorage.setItem('docao.gfx', 'low'); }, name);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
  await page.goto(`${SITE}?server=${encodeURIComponent(SERVER)}${query}`, { waitUntil: 'load' }); await page.waitForTimeout(2000);
  return page;
}
const G = (p, fn, a) => p.evaluate(fn, a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(p, fn, ms = 10000, a) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await p.evaluate(fn, a)) return true; await wait(120); } return false; }
const frames = (p) => G(p, () => (window.__pad ? window.__pad.frames : 0));
async function holdFrames(p, n) { const f0 = await frames(p); const t0 = Date.now(); while ((await frames(p)) < f0 + n && Date.now() - t0 < 60000) await wait(30); }
const tap = async (p, b) => { await G(p, (b) => window.__padSet(b, 1), b); await holdFrames(p, 2); await G(p, (b) => window.__padSet(b, 0), b); await holdFrames(p, 2); };
const focused = (p) => G(p, () => { const el = document.querySelector('.pad-focus'); return el ? el.id || el.className : null; });
const topLayer = (p) => G(p, () => { const l = [...document.querySelectorAll('.overlay:not(.hidden), .cls-screen:not(.hidden)')].filter((e) => getComputedStyle(e).display !== 'none'); return l.length ? l[l.length - 1].id : ''; });
async function goTo(p, id, dirs = [13, 15, 12, 14], tries = 14) { // procura o botão andando com o D-pad
  for (const d of dirs) for (let i = 0; i < tries; i++) { if ((await focused(p)) === id) return true; await tap(p, d); }
  return (await focused(p)) === id;
}

const A = await client('Ana');
await tap(A, 13);
for (let i = 0; i < 4 && (await topLayer(A)) !== 'menu'; i++) await tap(A, 1);
await goTo(A, 'playBtn', [13], 20); await tap(A, 15);
ok((await focused(A)) === 'onlineBtn', 'Ana: D-pad chegou no ONLINE');
await tap(A, 0);
ok(await until(A, () => !document.getElementById('onlineModal').classList.contains('hidden'), 4000), 'Ana: A abriu a janela do online');
await A.selectOption('#roomMap', 'arena'); await A.selectOption('#roomBots', '0'); // ajuste da sala pelo Playwright (o controle mexe em select com ← →, mas o teste não depende disso)
ok(await goTo(A, 'createBtn', [13, 12, 15, 14]), 'Ana: D-pad chegou no CRIAR SALA');
await tap(A, 0);
ok(await until(A, () => window.__docao.online && window.__docao.online.myId > 0), 'Ana criou a sala no A');
const code = await G(A, () => window.__docao.online.code);
const B = await client('Beto', `&sala=${code}`);
ok(await until(B, () => window.__docao.online && window.__docao.online.myId > 0), 'Beto entrou pelo link');
await wait(1500);
await tap(A, 13);
ok(await goTo(A, 'startOnline', [13, 12, 15, 14], 20), 'Ana: D-pad chegou no INICIAR PARTIDA');
await tap(A, 0);
for (const [p, n] of [[A, 'Ana'], [B, 'Beto']]) ok(await until(p, () => window.__docao.state === 'playing' && window.__docao.player && window.__docao.player.alive, 15000), `${n} está jogando`);
// teleporte de teste (só com ALLOW_TEST) pra ficarem cara a cara
const tp = (p, x, z, fx, fz) => G(p, ([x, z, fx, fz]) => { const g = window.__docao, pl = g.player, o = g.online; pl.pos.set(x, g.groundAt(x, z, 0.3), z); pl.vel.set(0, 0, 0); pl.yaw = Math.atan2(-(fx - x), -(fz - z)); pl.pitch = 0; o.net.send({ t: 'u', sq: pl.sq, tp: 1, p: [pl.pos.x, pl.pos.y, pl.pos.z], v: [0, 0, 0], y: pl.yaw, pi: 0, g: 1, w: pl.weapon }); }, [x, z, fx, fz]);
await tp(A, -30, -25, -22.5, -25); await tp(B, -22.5, -25, -30, -25);
await wait(2500);
// Ana anda um pouco no analógico e volta a mirar no Beto (mira automática do teste só pra garantir o alvo)
const p0 = await G(A, () => window.__docao.player.pos.x);
await G(A, () => window.__padAxes([1, 0, 0, 0])); await holdFrames(A, 6); await G(A, () => window.__padAxes([0, 0, 0, 0])); await holdFrames(A, 3);
ok(Math.abs((await G(A, () => window.__docao.player.pos.x)) - p0) > 0.2 || Math.abs((await G(A, () => window.__docao.player.pos.z)) + 25) > 0.2, 'Ana andou de lado no analógico (online)');
await G(A, () => { const g = window.__docao, p = g.player, t = g.entities.find((e) => e.name === 'Beto'); const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z; p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(t.pos.y + 1.1 - (p.pos.y + 1.6), Math.hypot(dx, dz)); });
await G(A, () => window.__padSet(7, 1));
const killed = await until(B, () => !window.__docao.player.alive, 20000);
await G(A, () => window.__padSet(7, 0));
ok(killed, 'Ana pururucou o Beto segurando o RT (dano e morte vindos do servidor)');
ok(await until(A, () => (window.__feedLog || []).some((l) => l.includes('Ana pururucou Beto')), 5000), 'kill feed da Ana mostra o abate');
// Beto renasce no A (o botão só libera depois de alguns segundos)
let back = false; const t0 = Date.now();
while (!back && Date.now() - t0 < 25000) { await tap(B, 0); back = await G(B, () => window.__docao.player.alive); }
ok(back, 'Beto renasceu apertando A');
// placar no View
await G(A, () => window.__padSet(8, 1)); await holdFrames(A, 3);
ok(await G(A, () => !document.getElementById('tabboard').classList.contains('hidden') && document.getElementById('tabboard').textContent.includes('Beto')), 'Ana: View mostra o placar com o Beto');
await G(A, () => window.__padSet(8, 0)); await holdFrames(A, 3);
// sair pela pausa
await tap(A, 9);
ok(await until(A, () => window.__docao.state === 'paused', 4000), 'Ana: Start abriu a pausa (online o jogo segue)');
ok(await goTo(A, 'quitBtn', [13], 20), 'Ana: D-pad chegou no Sair pro menu');
await tap(A, 0);
ok(await until(A, () => window.__docao.state === 'menu', 6000), 'Ana voltou pro menu no A');
const bad = errors.filter((e) => !/WebGL|GPU stall|AudioContext/i.test(e));
ok(bad.length === 0, 'sem erro de página' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails.length ? `\n${fails.length} FALHA(S)` : '\nTUDO OK');
process.exit(fails.length ? 1 : 0);
