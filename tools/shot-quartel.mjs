// Prints do Quartel do Docão com câmera livre (window.__cam) + draw calls/triângulos (renderer.info).
// uso: SITE=http://127.0.0.1:8131/ PW=<caminho do playwright> node tools/shot-quartel.mjs [saida]
// (no box: rode com flock /tmp/docao-browser.lock pra nunca abrir 2 navegadores ao mesmo tempo)
const PW = process.env.PW || 'playwright';
const { chromium } = await import(PW);
const SITE = process.env.SITE || 'http://127.0.0.1:8131/';
const OUT = process.argv[2] || 'screenshots/quartel';
const V = { // [câmera x,y,z, alvo x,y,z]
  'visao-geral': [0, 46, -70, 0, 0, 2],
  'de-cima': [0.01, 120, 0, 0, 0, 0],
  'spawn-praca': [2.5, 1.6, -9.5, 0, 2.2, 0],
  'praca-norte': [0, 1.6, 9, 0, 3, 22],
  estande: [-33, 1.7, 14, -33, 1.2, 34],
  x1: [0, 1.7, 16, 0, 1.2, 30],
  brecho: [31, 1.7, 19, 31, 2, 30],
  arsenal: [24, 1.7, 2, 40, 2.5, 0],
  cantina: [-22, 1.7, -2, -38, 1, -1],
  'cantina-dentro': [-31, 1.7, 3, -40, 0.6, -3],
  telao: [0, 1.7, -8, 0, 5, -24],
  mural: [22, 1.7, -12, 24, 2.6, -20],
  embarque: [-30, 1.7, -12, -30, 1.5, -32],
  'piers-de-cima': [-14, 18, -14, -30, 0, -32],
};
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(SITE, { waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(2000);
  await page.evaluate(() => { const D = window.__docao; window.__cam = null; D.startGame('quartel'); D.player.invulnUntil = 1e9; D.player.pos.set(0, -50, 0); D.entities.forEach((e) => { if (!e.isPlayer) { e.frozen = true; e.pos.set(0, -80, 0); } }); const h = document.getElementById('hud'); if (h) h.style.visibility = 'hidden';
    const st = document.createElement('style'); st.textContent = '.modal, [id$="Modal"], [id^="passNews"], .news, .popup { display: none !important; }'; document.head.appendChild(st);
    const pn = document.getElementById('passNewsTitle'); if (pn) { let e = pn; while (e.parentElement && e.parentElement !== document.body) e = e.parentElement; e.style.display = 'none'; } });
  await page.waitForTimeout(6000); // modelos GLB carregam assíncronos
  // sem bots: o Quartel não tem Barriguinhas; esconde os bots do modo padrão pra medir só o mapa
  await page.evaluate(() => { const hide = () => window.__docao.entities.forEach((e) => { if (e.isPlayer) return; for (const v of Object.values(e)) if (v && v.isObject3D) v.visible = false; }); hide(); setInterval(hide, 50); });
  const info = {};
  for (const [nome, a] of Object.entries(V)) {
    await page.evaluate((a) => { window.__cam = { p: a.slice(0, 3), t: a.slice(3, 6), fov: 70 }; }, a); await page.waitForTimeout(1500);
    info[nome] = await page.evaluate(() => new Promise((res) => { const I = window.__docao.renderer.info; requestAnimationFrame(() => { I.autoReset = false; I.reset(); requestAnimationFrame(() => { const o = { calls: I.render.calls, tris: I.render.triangles }; I.autoReset = true; res(o); }); }); }));
    await page.screenshot({ path: OUT + '-' + nome + '.png' }); console.log(OUT + '-' + nome + '.png', JSON.stringify(info[nome]));
  }
  console.log(errs.length ? 'ERROS: ' + errs.slice(0, 5).join(' | ') : 'sem erros de página');
} finally { await browser.close(); }
