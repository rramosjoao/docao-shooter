// Controle (gamepad.js) com um controle falso: sobrescreve navigator.getGamepads e aperta botões por quadro.
// Offline, sem servidor. Uso: node test-gamepad.mjs [urlDoSite] [chromium|webkit]   (padrão http://localhost:8124/ chromium)
// Confere: A/D-pad navegam o menu e começam a partida, analógico esquerdo anda, direito gira a câmera, RT atira,
// Start pausa e B volta, View mostra o placar, a troca de botão fica salva no localStorage e sobrevive ao recarregar.
import { chromium, webkit } from 'playwright';
const SITE = process.argv[2] || 'http://localhost:8124/';
const KIND = process.argv[3] || 'chromium';
const fails = []; const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + msg); if (!c) fails.push(msg); };
const errors = [];
const launcher = KIND === 'webkit' ? webkit : chromium;
const browser = await launcher.launch(KIND === 'webkit' ? {} : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { try { localStorage.setItem('docao.gfx', 'low'); } catch (e) { /* ok */ } });
export const FAKE_PAD = () => {
  const btn = () => ({ pressed: false, touched: false, value: 0 });
  window.__fakePad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn), vibrationActuator: null };
  window.__padSet = (b, v) => { window.__fakePad.buttons[b] = { pressed: v > 0.5, touched: v > 0, value: v }; window.__fakePad.timestamp++; };
  window.__padAxes = (a) => { window.__fakePad.axes = a.slice(); window.__fakePad.timestamp++; };
  const fn = function () { return [window.__fakePad, null, null, null]; };
  try { Object.defineProperty(Navigator.prototype, 'getGamepads', { value: fn, configurable: true, writable: true }); } catch (e) { navigator.getGamepads = fn; }
};
await ctx.addInitScript(FAKE_PAD);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
const G = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
async function until(fn, ms = 8000, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg)) return true; await wait(100); } return false; }
// o swiftshader roda a 1–5 quadros/s: espera o jogo ler o controle em vez de esperar milissegundos
const frames = () => G(() => (window.__pad ? window.__pad.frames : 0));
async function holdFrames(n) { const f0 = await frames(); const t0 = Date.now(); while ((await frames()) < f0 + n && Date.now() - t0 < 60000) await wait(30); }
const tap = async (b) => { await G((b) => window.__padSet(b, 1), b); await holdFrames(2); await G((b) => window.__padSet(b, 0), b); await holdFrames(2); };
const focused = () => G(() => { const el = document.querySelector('.pad-focus'); return el ? (el.id || el.dataset.padAct || el.className || el.tagName) : null; });

await page.goto(SITE + '?padDebug=1', { waitUntil: 'load' });
await wait(2500);
// 1) o primeiro aperto acorda o controle e o painel de diagnóstico mostra o id
await tap(13);
ok(await G(() => document.body.classList.contains('pad-input')), 'aperto no controle liga o modo controle (body.pad-input)');
ok(await G(() => (document.getElementById('padDebug') || {}).textContent.includes('045e')), '?padDebug=1 mostra o id do controle');
ok(!!(await focused()), 'D-pad põe foco visível num botão do menu: ' + (await focused()));
// 2) B fecha os avisos que abrem sozinhos (novidades do passe); depois o D-pad anda no menu e o A confirma
const topLayer = () => G(() => { const l = [...document.querySelectorAll('.overlay:not(.hidden), .cls-screen:not(.hidden)')].filter((e) => getComputedStyle(e).display !== 'none'); return l.length ? l[l.length - 1].id : ''; });
for (let i = 0; i < 4 && (await topLayer()) !== 'menu'; i++) await tap(1);
ok((await topLayer()) === 'menu', 'B fechou o aviso por cima do menu');
let found = false; const seen = new Set();
for (let i = 0; i < 30 && !found; i++) { await tap(13); const f = await focused(); seen.add(f); if (f === 'playBtn') found = true; }
ok(found, 'chegou no botão JOGAR só pelo D-pad');
await tap(15); const right = await focused(); seen.add(right);
ok(right === 'onlineBtn', 'D-pad → passa do JOGAR pro ONLINE (' + right + ')');
await tap(14);
ok((await focused()) === 'playBtn', 'D-pad ← volta pro JOGAR');
await tap(0);
ok(await until(() => window.__docao.state === 'playing' && window.__docao.player && window.__docao.player.alive, 15000), 'A no JOGAR começou a partida');
await G(() => { window.__docao.player.invulnUntil = 0; });
await wait(800);
ok(!(await G(() => (document.getElementById('centermsg') || {}).textContent === 'Clique pra voltar a mirar')), 'sem o aviso "Clique pra voltar a mirar" jogando no controle');
// 3) analógico esquerdo anda
const p0 = await G(() => { const p = window.__docao.player.pos; return [p.x, p.z]; });
await G(() => window.__padAxes([0, -1, 0, 0])); await holdFrames(30); await G(() => window.__padAxes([0, 0, 0, 0])); await holdFrames(2);
const p1 = await G(() => { const p = window.__docao.player.pos; return [p.x, p.z]; });
const walked = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
ok(walked > 2, `analógico esquerdo andou ${walked.toFixed(2)} m`);
// 4) analógico direito gira a câmera (sem pointer lock)
const y0 = await G(() => window.__docao.player.yaw);
await G(() => window.__padAxes([0, 0, 1, 0])); await holdFrames(10); await G(() => window.__padAxes([0, 0, 0, 0])); await holdFrames(2);
const y1 = await G(() => window.__docao.player.yaw);
ok(y1 < y0 - 0.3, `analógico direito pra direita girou ${(y0 - y1).toFixed(2)} rad`);
const pt0 = await G(() => window.__docao.player.pitch);
await G(() => window.__padAxes([0, 0, 0, -1])); await holdFrames(6); await G(() => window.__padAxes([0, 0, 0, 0])); await holdFrames(2);
ok((await G(() => window.__docao.player.pitch)) > pt0 + 0.1, 'analógico direito pra cima levanta a mira');
// 5) RT atira (o pente cai)
const mag0 = await G(() => { const p = window.__docao.player; return p.mag[p.weapon]; });
await G(() => window.__padSet(7, 1)); await holdFrames(20); await G(() => window.__padSet(7, 0)); await holdFrames(2);
const mag1 = await G(() => { const p = window.__docao.player; return p.mag[p.weapon]; });
ok(mag1 < mag0, `RT atirou (pente ${mag0} → ${mag1})`);
// 6) X recarrega
await tap(2);
ok(await until(() => { const p = window.__docao.player; return p.reloadEnd > 0; }, 2000), 'X começou a recarga');
// 7) View segura o placar
await G(() => window.__padSet(8, 1)); await holdFrames(3);
ok(await G(() => !document.getElementById('tabboard').classList.contains('hidden')), 'View segurado mostra o placar');
await G(() => window.__padSet(8, 0)); await holdFrames(3);
ok(await G(() => document.getElementById('tabboard').classList.contains('hidden')), 'soltar o View esconde o placar');
// 8) Start pausa, B volta
await tap(9);
ok(await until(() => window.__docao.state === 'paused', 2000), 'Start pausou');
await tap(1);
ok(await until(() => window.__docao.state === 'playing', 2000), 'B na pausa voltou pro jogo');
// 9) pausa → Opções → Controle (tudo no controle) abre a tela de configuração
await tap(9); await until(() => window.__docao.state === 'paused', 2000);
let opened = false;
for (let i = 0; i < 25 && !opened; i++) {
  const f = await G(() => { const el = document.querySelector('.pad-focus'); return el ? (el.matches('[data-pad-open]') ? 'pad' : el.id) : null; });
  if (f === 'pad') { await tap(0); opened = await G(() => !!window.__pad.configOpen()); break; }
  if (f === 'pauseOptBtn') { await tap(0); await tap(15); continue; }
  await tap(13);
}
ok(opened, 'na pausa, o D-pad chega em Opções → 🎮 Controle e o A abre a configuração');
if (!opened) await G(() => window.__pad.openConfig());
ok(await G(() => document.getElementById('padStatus').textContent.includes('045e')), 'a configuração mostra o controle conectado');
// 10) remapeia "Recarregar" pro Y: foca o botão da ação com o D-pad, A captura, Y vira o novo botão (e o Y antigo troca)
let atReload = false;
for (let i = 0; i < 30 && !atReload; i++) { if ((await focused()) === 'reload') { atReload = true; break; } await tap(12); } // abre no Fechar (embaixo): sobe até a ação
ok(atReload, 'D-pad chegou na ação Recarregar');
await tap(0);
ok(await G(() => document.querySelector('[data-pad-act="reload"]').classList.contains('is-capture')), 'A pôs a ação em "aperte um botão…"');
await tap(3);
const saved = await G(() => JSON.parse(localStorage.getItem('docao.pad') || 'null'));
ok(saved && saved.binds.reload && saved.binds.reload.i === 3 && saved.binds.next && saved.binds.next.i === 2, 'Recarregar foi pro Y e Trocar arma foi pro X (salvo no localStorage)');
// slider de sensibilidade com ← →
await G(() => { const el = document.getElementById('padSens'); el.classList.add('pad-focus'); });
await G(() => window.__pad.closeConfig());
ok(await G(() => !window.__pad.configOpen()), 'fechou a configuração');
await page.reload({ waitUntil: 'load' }); await wait(2000);
await G(() => window.__pad.openConfig());
ok(await G(() => document.querySelector('[data-pad-act="reload"] kbd').textContent === 'Y'), 'depois de recarregar a página, Recarregar continua no Y');
// restaurar padrão
await G(() => document.getElementById('padReset').click());
ok(await G(() => JSON.parse(localStorage.getItem('docao.pad')).binds.reload.i === 2), 'Restaurar padrão devolve o Recarregar pro X');
await G(() => window.__pad.closeConfig());
// 11) teclado de verdade desliga o modo controle (dicas somem)
await page.keyboard.press('ArrowDown');
ok(await G(() => !document.body.classList.contains('pad-input')), 'tecla do teclado volta pro modo teclado/mouse');
const bad = errors.filter((e) => !/favicon|WebGL|GPU stall|404|Failed to load resource|AudioContext/i.test(e));
ok(bad.length === 0, 'sem erro de página' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails.length ? `\n${fails.length} FALHA(S)` : '\nTUDO OK');
process.exit(fails.length ? 1 : 0);
