// Quartel v1 no navegador: entra pelo menu, vê o HUD sem arma, anda até uma barraca, aparece o [E], abre o Brechó,
// abre o Embarque, um 2º jogador aparece na lista da galera, e sai de volta pro menu.
// Precisa de: cd server && npx wrangler dev --port 8797 --var ALLOW_TEST:1  +  node tools/serve-dev.mjs 8137
// Uso: flock /tmp/docao-browser.lock node test-quartel-browser.mjs [site] [ws] [pastaDosPrints]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const SITE = process.argv[2] || 'http://127.0.0.1:8137/', SERVER = process.argv[3] || 'ws://127.0.0.1:8797', OUT = process.argv[4] || 'screenshots/quartel';
mkdirSync(OUT, { recursive: true });
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) fails.push(m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function open(name) {
  const page = await (await browser.newContext({ viewport: { width: 1024, height: 576 } })).newPage();
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  await page.addInitScript((n) => { localStorage.setItem('docao.name', n); localStorage.setItem('docao.gfx', 'low'); }, name);
  await page.goto(SITE + '?server=' + encodeURIComponent(SERVER), { waitUntil: 'load', timeout: 120000 }); await wait(1500);
  await page.evaluate(() => { const m = document.getElementById('passNewsModal'); if (m && !m.classList.contains('hidden')) document.getElementById('passNewsSkip')?.click(); });
  page.G = (fn, a) => page.evaluate(fn, a);
  page.until = async (fn, ms = 30000, a) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn, a).catch(() => false)) return true; await wait(250); } return false; };
  return page;
}
// teleporte de teste (o servidor aceita tp só com ALLOW_TEST=1)
const tpTo = (page, x, z, yaw = 0) => page.G(([x, z, yaw]) => { const d = window.__docao, p = d.player; p.pos.set(x, p.pos.y, z); p.vel.set(0, 0, 0); p.yaw = yaw; d.online.net.send({ t: 'u', sq: p.sq, tp: 1, y: yaw, pi: 0, c: 0, g: 1, w: p.weapon, p: [x, p.pos.y, z], v: [0, 0, 0] }); }, [x, z, yaw]);
const camInfo = (page) => page.G(() => { const d = window.__docao, p = d.player, c = d.camera, s = d.selfModel; const f = [-Math.sin(p.yaw), -Math.cos(p.yaw)]; const v = [c.position.x - p.pos.x, c.position.z - p.pos.z]; return { along: v[0] * f[0] + v[1] * f[1], horiz: Math.hypot(v[0], v[1]), self: !!(s && s.visible), q: d.qCam && d.qCam.on, fp: d.fpVisible }; });
const zone = (page, id) => page.G((id) => window.__quartel.zones.find((z) => z.id === id), id);

const A = await open('Ana');
ok(await A.G(() => !!document.getElementById('quartelBtn')), 'menu tem o botão QUARTEL');
await A.screenshot({ path: OUT + '/q0-menu.png' });
await A.click('#quartelBtn');
ok(await A.until(() => window.__docao.state === 'playing' && window.__quartel.on && window.__docao.player && window.__docao.player.alive, 60000), 'entrou no Quartel pelo menu e nasceu na vila');
ok(await A.G(() => window.__docao.mapId === 'quartel' && window.__docao.mode === 'quartel'), 'mapa e modo quartel');
await wait(2500);
ok(await A.G(() => !document.getElementById('quartelHud').classList.contains('hidden') && document.querySelectorAll('#qParty li').length === 1), 'HUD do Quartel com a galera (1/3)');
ok(await A.G(() => getComputedStyle(document.getElementById('crosshair')).display === 'none' && getComputedStyle(document.getElementById('bottomright')).display === 'none'), 'sem mira e sem munição no HUD');
ok(await A.G(() => !window.__docao.fpVisible), 'sem arma na mão (primeira pessoa)');
await A.screenshot({ path: OUT + '/q1-vila.png' });
// 3ª pessoa: o próprio Docão aparece e a câmera fica atrás dele
let ci = await camInfo(A);
ok(ci.self && ci.q, 'Quartel: o Docão do próprio jogador aparece (3ª pessoa) ' + JSON.stringify(ci));
ok(ci.along < -2 && ci.horiz > 2, 'Quartel: a câmera fica atrás do jogador (ao longo do olhar ' + ci.along.toFixed(2) + ' m)');
await A.screenshot({ path: OUT + '/q1b-terceira-pessoa.png' });
// parede atrás dentro da Cantina: a câmera chega mais perto e não atravessa a parede
{
  const ct = await zone(A, 'cantina');
  await tpTo(A, -37, 5.0, 0); await wait(1200);
  const cw = await camInfo(A);
  ok(cw.horiz < 2 && cw.along < 0, 'Cantina com parede atrás: câmera puxada pra perto (' + cw.horiz.toFixed(2) + ' m) sem atravessar');
  await A.screenshot({ path: OUT + '/q1c-cantina-parede.png' });
  // dança (B): aparece no próprio Docão e a câmera continua atrás
  await tpTo(A, ct.pos[0], ct.pos[2], Math.PI / 2); await wait(800);
  await A.keyboard.press('KeyB'); await wait(1200);
  const cd = await camInfo(A);
  ok(cd.self && cd.along < -2, 'dança no Quartel: aparece no próprio Docão com a câmera atrás ' + JSON.stringify(cd));
  await A.screenshot({ path: OUT + '/q1d-danca.png' });
  await wait(6000);
}
// anda até o Brechó
const br = await zone(A, 'brecho');
await tpTo(A, br.pos[0] + 1.2, br.pos[2] + 0.6, Math.PI / 2); await wait(900);
ok(await A.until(() => /\[E\].*Brech/.test(document.getElementById('qPrompt').textContent) && !document.getElementById('qPrompt').classList.contains('hidden'), 6000), 'perto do Brechó: prompt "[E] Abrir o Brechó" (' + await A.G(() => document.getElementById('qPrompt').textContent) + ')');
await A.screenshot({ path: OUT + '/q2-zona-brecho.png' });
await A.keyboard.press('KeyE');
ok(await A.until(() => !document.getElementById('closetModal').classList.contains('hidden'), 6000), 'E abre o Brechó que já existe');
await wait(800); await A.screenshot({ path: OUT + '/q3-brecho.png' });
await A.G(() => document.getElementById('closetClose').click()); await wait(400);
ok(await A.G(() => window.__docao.state === 'playing' && window.__quartel.on), 'fechou o Brechó: continua no Quartel');
// Telão
const tl = await zone(A, 'telao');
await tpTo(A, tl.pos[0], tl.pos[2] + 6, 0); await wait(1200);
await A.screenshot({ path: OUT + '/q4-telao.png' });
// Embarque
const em = await zone(A, 'embarque');
await tpTo(A, em.pos[0], em.pos[2] - 1.5, Math.PI); await wait(900);
ok(await A.until(() => /Embarcar/.test(document.getElementById('qPrompt').textContent), 6000), 'perto do Embarque: prompt "[E] Embarcar…"');
await A.keyboard.press('KeyE');
ok(await A.until(() => !document.getElementById('qPanel').classList.contains('hidden') && /Embarque/.test(document.getElementById('qPanel').textContent), 4000), 'E abre o painel do Embarque');
await A.screenshot({ path: OUT + '/q5-embarque.png' });
await A.keyboard.press('Escape'); await wait(300);
ok(await A.G(() => document.getElementById('qPanel').classList.contains('hidden')), 'Esc fecha o painel');
// 2º jogador chega
const B = await open('Beto');
await B.click('#quartelBtn', { noWaitAfter: true });
ok(await B.until(() => window.__docao.state === 'playing' && window.__quartel.on && window.__docao.player && window.__docao.player.alive, 60000), 'Beto entrou no Quartel');
console.log('instâncias', await A.G(() => window.__quartel.code), await B.G(() => window.__quartel.code), JSON.stringify(await (await fetch(SERVER.replace(/^ws/, 'http') + '/api/quartel/list')).json()));
ok(await A.until(() => document.querySelectorAll('#qParty li').length === 2 && /Beto/.test(document.getElementById('qParty').textContent), 10000), 'Ana vê o Beto na lista da galera (2/3)');
// Beto fica na frente da Ana
const ap = await A.G(() => { const p = window.__docao.player; return [p.pos.x, p.pos.z, p.yaw]; });
await tpTo(B, ap[0] - Math.sin(ap[2]) * 4, ap[1] - Math.cos(ap[2]) * 4, ap[2] + Math.PI); await wait(2000);
ok(await A.until(() => window.__docao.entities.some((e) => e.remote && e.alive && e.name === 'Beto' && e.model.group.visible), 6000), 'Ana enxerga o Docão do Beto');
ok(await A.G(() => window.__docao.entities.filter((e) => e.model && e.model.guns).every((e) => e.model.guns.every((g) => !g.visible))), 'ninguém aparece de arma na vila');
await A.screenshot({ path: OUT + '/q6-galera.png' });
// pronto + Partiu dos dois → mesma sala
await A.G(() => window.__docao.online.net.send({ t: 'qready', mode: 'dm' })); await B.G(() => window.__docao.online.net.send({ t: 'qready', mode: 'dm' }));
ok(await A.until(() => !!window.__quartel.launch, 5000), 'os 2 prontos no Mata-mata: contagem na tela');
await A.screenshot({ path: OUT + '/q7-contagem.png' });
ok(await A.until(() => window.__docao.online && !window.__docao.online.quartel && window.__docao.online.code, 15000) && await B.until(() => window.__docao.online && !window.__docao.online.quartel && window.__docao.online.code, 15000), 'contagem acabou: os dois saíram pra uma sala de partida');
const ca = await A.G(() => window.__docao.online.code), cb = await B.G(() => window.__docao.online.code);
ok(ca && ca === cb, 'Ana e Beto na MESMA sala (' + ca + ')');
ok(await A.until(() => window.__docao.state === 'playing' && window.__docao.mode === 'dm', 60000), 'a partida começou sozinha quando os dois chegaram');
await wait(1500); await A.screenshot({ path: OUT + '/q8-partida.png' });
ci = await camInfo(A);
ok(!ci.self && !ci.q && ci.horiz < 0.5, 'na partida (vinda do Embarque) a câmera volta pra primeira pessoa ' + JSON.stringify(ci));
const aErrs = A.errs.slice(); await A.context().close(); // menos peso no SwiftShader
// Beto volta pro Quartel e sai pelo botão
await B.goto(SITE + '?server=' + encodeURIComponent(SERVER), { waitUntil: 'load', timeout: 120000 }); await wait(1500);
await B.evaluate(() => { const m = document.getElementById('passNewsModal'); if (m && !m.classList.contains('hidden')) document.getElementById('passNewsSkip')?.click(); });
await B.click('#quartelBtn', { noWaitAfter: true });
ok(await B.until(() => window.__quartel && window.__quartel.on && window.__docao.player && window.__docao.player.alive, 60000), 'Beto entra de novo no Quartel');
await wait(1000); ci = await camInfo(B);
ok(ci.self && ci.q && ci.along < -2, 'de volta no Quartel: terceira pessoa de novo ' + JSON.stringify(ci));
await B.G(() => document.getElementById('qLeave').click());
ok(await B.until(() => window.__docao.state === 'menu' && !document.getElementById('menu').classList.contains('hidden') && document.getElementById('quartelHud').classList.contains('hidden') && !window.__docao.online, 10000), '"Sair do Quartel" volta pro menu');
await B.screenshot({ path: OUT + '/q9-saiu.png' });
ok(aErrs.length === 0 && B.errs.length === 0, 'sem erro de página (' + [...aErrs, ...B.errs].join(' | ').slice(0, 300) + ')');
await browser.close(); console.log(fails.length ? fails.length + ' FALHA(S)' : 'Tudo certo'); process.exit(fails.length ? 1 : 0);
