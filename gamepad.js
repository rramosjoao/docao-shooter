// Controle (gamepad) do Docão Shooter: Gamepad API, sem dependência.
// Lê o controle uma vez por quadro (pad.poll no loop do main.js) e reaproveita os caminhos do teclado e do mouse:
// botões viram teclas sintéticas (keydown/keyup), a rodinha vira WheelEvent, o gatilho vira o clique e o analógico
// direito vira mousemove marcado com padLook. Nenhuma regra de jogo é duplicada aqui.
// Layout "standard" (W3C): 0 A · 1 B · 2 X · 3 Y · 4 LB · 5 RB · 6 LT · 7 RT · 8 View · 9 Menu · 10 L3 · 11 R3 · 12–15 D-pad · 16 Xbox.
// Controle "não padrão" (comum em controle de terceiros no Mac) usa os mesmos índices por padrão e tudo é remapeável.
// ?padDebug=1 mostra um painel com id, mapping, botões e eixos de cada controle.

const STORE = 'docao.pad';
export const STD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', '↑', '↓', '←', '→', 'Xbox'];
// Ações que o jogo já tem. key = tecla que o teclado usa pra mesma coisa.
export const ACTIONS = [
  { id: 'fire', label: 'Atirar', fire: true, def: 7 },
  { id: 'ads', label: 'Mirar (zoom)', ads: true, def: 6 },
  { id: 'jump', label: 'Pular', key: 'Space', def: 0 },
  { id: 'crouch', label: 'Agachar (segurar)', key: 'ShiftLeft', def: 1 },
  { id: 'reload', label: 'Recarregar', key: 'KeyR', def: 2 },
  { id: 'next', label: 'Trocar arma', wheel: 1, def: 3 },
  { id: 'nade', label: 'Copo Bomba (segurar e soltar)', key: 'KeyQ', def: 5 },
  { id: 'shock', label: 'Pau de choque', key: 'Digit5', def: 4 },
  { id: 'streak', label: 'Killstreak', key: 'KeyF', def: 12 },
  { id: 'smoke', label: 'Fumaça', key: 'Digit4', def: 13 },
  { id: 'dance', label: 'Dança da vitória', key: 'KeyB', def: 14 },
  { id: 'inspect', label: 'Inspecionar arma', key: 'KeyI', def: 15 },
  { id: 'use', label: 'Usar / plantar (segurar)', key: 'KeyE', def: 10 },
  { id: 'knife', label: 'Faca rápida', key: 'KeyV', def: 11 },
  { id: 'score', label: 'Placar (segurar)', key: 'Tab', def: 8 },
  { id: 'pause', label: 'Pausa', key: 'Escape', def: 9 },
  { id: 'talk', label: 'Falar no microfone (segurar)', key: 'KeyK', def: -1 },
];
const KEY_NAME = { Space: ' ', ShiftLeft: 'Shift', Tab: 'Tab', Escape: 'Escape', Enter: 'Enter', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', Backquote: '`' };
const keyName = (code) => KEY_NAME[code] || (code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code);

export function defaultSettings() {
  const binds = {};
  for (const a of ACTIONS) binds[a.id] = a.def >= 0 ? { t: 'b', i: a.def } : null;
  return { v: 1, sens: 1, dead: 0.15, curve: 1.6, invertY: false, assist: true, rumble: true, lookAxes: '2,3', binds };
}
export function loadSettings(storage = globalThis.localStorage) {
  const d = defaultSettings();
  try {
    const raw = storage && storage.getItem(STORE); if (!raw) return d;
    const s = JSON.parse(raw); if (!s || s.v !== 1) return d;
    const out = { ...d, ...s, binds: { ...d.binds } };
    for (const a of ACTIONS) if (s.binds && a.id in s.binds) out.binds[a.id] = validBind(s.binds[a.id]);
    out.sens = clampN(out.sens, 0.2, 3, 1); out.dead = clampN(out.dead, 0.02, 0.4, 0.15); out.curve = clampN(out.curve, 1, 3, 1.6);
    if (!['2,3', '3,4', '2,5'].includes(out.lookAxes)) out.lookAxes = '2,3';
    return out;
  } catch (e) { return d; }
}
function validBind(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.t === 'b' && Number.isInteger(b.i) && b.i >= 0 && b.i < 64) return { t: 'b', i: b.i };
  if (b.t === 'a' && Number.isInteger(b.i) && b.i >= 0 && b.i < 16 && (b.s === 1 || b.s === -1)) return { t: 'a', i: b.i, s: b.s };
  return null;
}
const clampN = (v, a, b, d) => (typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
export function bindName(b, standard = true) {
  if (!b) return 'Sem botão';
  if (b.t === 'a') return `Eixo ${b.i}${b.s > 0 ? '+' : '−'}`;
  return standard && STD_NAMES[b.i] ? STD_NAMES[b.i] : `Botão ${b.i}`;
}
// zona morta radial + curva de resposta. Devolve [x, y] em -1..1.
export function shapeStick(x, y, dead, curve) {
  const m = Math.hypot(x, y); if (m <= dead || !isFinite(m)) return [0, 0];
  const n = Math.min(1, (m - dead) / (1 - dead)), k = Math.pow(n, curve) / m;
  return [x * k, y * k];
}

export function createGamepad(api) {
  const win = window, doc = document;
  let set = loadSettings();
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(set)); } catch (e) { /* sem storage */ } };
  const st = { active: false, padIndex: -1, id: '', mapping: '', last: [], lastAxes: [], held: new Map(), ctx: 'menu', capture: null, rep: {}, hintT: 0, connected: false };
  const move = { on: false, x: 0, y: 0, mag: 0 };
  const debug = /[?&]padDebug=1/.test(location.search);
  const log = [];
  const note = (s) => { log.unshift(new Date().toLocaleTimeString() + ' ' + s); log.length = Math.min(log.length, 8); };

  win.addEventListener('gamepadconnected', (e) => { note(`conectado #${e.gamepad.index}: ${e.gamepad.id} (mapping "${e.gamepad.mapping}", ${e.gamepad.buttons.length} botões, ${e.gamepad.axes.length} eixos)`); paintConfig(); });
  win.addEventListener('gamepaddisconnected', (e) => { note(`desconectado #${e.gamepad.index}: ${e.gamepad.id}`); if (e.gamepad.index === st.padIndex) { releaseAll(); st.padIndex = -1; } paintConfig(); });
  // o último input usado decide as dicas na tela
  const kbm = (e) => { if (e.isTrusted) setActive(false); };
  doc.addEventListener('keydown', kbm, true); doc.addEventListener('mousedown', kbm, true);
  doc.addEventListener('mousemove', (e) => { if (e.isTrusted && (Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) setActive(false); }, true);
  function setActive(on) {
    if (st.active === on) return; st.active = on;
    doc.body.classList.toggle('pad-input', on);
    if (!on) { clearFocus(); releaseAll(); }
    else st.hintT = 8;
  }

  // ---------- eventos sintéticos (os mesmos que teclado/mouse geram) ----------
  function key(code, down, target = doc) {
    const ev = new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: keyName(code), bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
  }
  const wheel = (dir) => doc.dispatchEvent(new WheelEvent('wheel', { deltaY: dir * 100, bubbles: true, cancelable: true }));
  function press(a, down) {
    if (a.fire) api.fire(down);
    else if (a.ads) api.ads(down);
    else if (a.wheel) { if (down) wheel(a.wheel); }
    else if (a.key) key(a.key, down);
  }
  function releaseAll() {
    for (const [id] of st.held) { const a = ACTIONS.find((x) => x.id === id); if (a) press(a, false); }
    st.held.clear();
    if (move.on) { move.on = false; move.x = move.y = move.mag = 0; }
  }

  // ---------- leitura ----------
  function pads() { try { return Array.from((navigator.getGamepads && navigator.getGamepads()) || []).filter(Boolean); } catch (e) { return []; } }
  function pickPad() {
    const list = pads().filter((g) => g.connected !== false);
    let g = list.find((p) => p.index === st.padIndex);
    if (!g) {
      g = list.find((p) => p.buttons.some((b) => b && (b.pressed || b.value > 0.5)) || p.axes.some((v) => Math.abs(v) > 0.5)) || list[0];
      if (g) { st.padIndex = g.index; st.last = []; st.lastAxes = []; }
    }
    return g || null;
  }
  const bVal = (g, i) => { const b = g.buttons[i]; return b ? (typeof b === 'object' ? Math.max(b.value || 0, b.pressed ? 1 : 0) : +b) : 0; };
  function bindVal(g, b) { if (!b) return 0; if (b.t === 'b') return bVal(g, b.i); const v = g.axes[b.i] || 0; return Math.max(0, v * b.s); }
  const isDown = (g, b, wasDown) => bindVal(g, b) > (wasDown ? 0.3 : 0.45);

  function poll(dt) {
    const g = pickPad();
    st.connected = !!g;
    if (debug) paintDebug();
    if (!g) { if (st.held.size || move.on) releaseAll(); return; }
    st.id = g.id; st.mapping = g.mapping;
    const any = g.buttons.some((b, i) => i !== 16 && bVal(g, i) > 0.5) || g.axes.some((v, i) => i < 4 && Math.abs(v) > 0.5);
    if (any) setActive(true);
    const ctx = st.config ? 'config' : (api.context() || 'menu');
    if (ctx !== st.ctx) { if (st.ctx === 'game') releaseAll(); st.ctx = ctx; st.rep = {}; if (ctx === 'game') st.hintT = 8; else clearFocus(); }
    if (st.hintT > 0) st.hintT -= dt;
    paintHints();
    if (st.capture) { stepCapture(g); remember(g); return; }
    if (!st.active) { remember(g); return; }
    if (ctx === 'game') stepGame(g, dt);
    else if (ctx === 'none') { /* digitando no chat: o controle fica quieto */ }
    else if (ctx === 'soft') { if (edge(g, set.binds.pause)) key('Backquote', true); }
    else stepMenu(g, dt, ctx);
    remember(g);
  }
  function remember(g) { st.last = g.buttons.map((_, i) => bVal(g, i)); st.lastAxes = g.axes.slice(); }
  const lastVal = (b) => (!b ? 0 : b.t === 'b' ? (st.last[b.i] || 0) : Math.max(0, (st.lastAxes[b.i] || 0) * b.s));
  const edge = (g, b) => !!b && bindVal(g, b) > 0.45 && lastVal(b) <= 0.45;

  function stepGame(g, dt) {
    for (const a of ACTIONS) {
      const b = set.binds[a.id]; const was = st.held.has(a.id); const down = isDown(g, b, was);
      if (down && !was) { st.held.set(a.id, true); press(a, true); }
      else if (!down && was) { st.held.delete(a.id); press(a, false); }
    }
    const [mx, my] = shapeStick(g.axes[0] || 0, g.axes[1] || 0, set.dead, 1);
    const m = Math.hypot(mx, my);
    move.on = m > 0; move.x = mx; move.y = my; move.mag = m >= 0.85 ? 1 : Math.max(0.3, m / 0.85);
    const [ia, ib] = set.lookAxes.split(',').map(Number);
    let [lx, ly] = shapeStick(g.axes[ia] || 0, g.axes[ib] || 0, set.dead, set.curve);
    if (lx || ly) {
      const slow = set.assist ? api.assistSlow() : 1;
      const rate = set.sens * 3.4 * slow; // rad/s no curso todo (≈195°/s na sensibilidade 1)
      api.look(lx * rate * 0.95 * dt, (set.invertY ? -ly : ly) * rate * 0.7 * dt);
    }
  }

  // ---------- navegação de menu (D-pad / analógico, A confirma, B volta) ----------
  let focusEl = null;
  function clearFocus() { if (focusEl) focusEl.classList.remove('pad-focus'); focusEl = null; }
  const SEL = 'button, a[href], input, select, summary, [role="button"], [role="option"], [role="tab"], [data-menu-view], .primchip, [tabindex]:not([tabindex="-1"])';
  function visible(el) {
    if (!el || el.disabled || el.closest('[hidden], .hidden, [inert]')) return false;
    if (el.matches('input[type="hidden"]')) return false;
    const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || +cs.opacity === 0) return false;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) return true; // fora da tela (rolagem): vale, rola até ele
    const hit = doc.elementFromPoint(cx, cy);
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el) || (el.labels && [...el.labels].some((l) => l.contains(hit))) || (el.closest('label') && el.closest('label').contains(hit)));
  }
  function rootEl() { return st.config ? st.config : (api.menuRoot && api.menuRoot()) || doc.body; }
  function candidates() {
    const root = rootEl();
    return [...root.querySelectorAll(SEL)].filter((el) => !el.matches('section[tabindex], .overlay, #menu-match, [data-pad-skip]') && visible(el));
  }
  function focus(el) {
    clearFocus(); if (!el) return; focusEl = el; el.classList.add('pad-focus');
    try { el.focus({ preventScroll: true }); } catch (e) { /* sem focus */ }
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ok */ }
    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); // a pausa sincroniza o destaque dela pelo mouseover
  }
  function center(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; }
  function moveFocus(dx, dy) {
    const list = candidates(); if (!list.length) return;
    if (!focusEl || !list.includes(focusEl)) {
      const pref = list.find((el) => el.matches('[data-pad-default], .is-focus, #resumeBtn, #startOnline, #createBtn, #playBtn')) || (list.includes(doc.activeElement) ? doc.activeElement : null);
      focus(pref || list[0]); return;
    }
    const a = center(focusEl); let best = null, bs = Infinity;
    const GROUP = 'section, aside, nav, dialog, [role="dialog"], .panel, .overlay, .cls-screen';
    const home = focusEl.closest(GROUP);
    for (const el of list) {
      if (el === focusEl || el.contains(focusEl) || focusEl.contains(el)) continue;
      const b = center(el); const vx = b.x - a.x, vy = b.y - a.y;
      if (vx * dx + vy * dy <= 4) continue; // só o que está pro lado apertado
      const tol = Math.min(12, 0.3 * (dx ? a.r.width : a.r.height)); // e que começa depois da borda do atual (não pega quem está em cima/embaixo e só é mais largo)
      if (dx > 0 ? b.r.left < a.r.right - tol : dx < 0 ? b.r.right > a.r.left + tol : dy > 0 ? b.r.top < a.r.bottom - tol : b.r.bottom > a.r.top + tol) continue;
      // distância de borda a borda: primeiro a "linha" mais perto na direção, depois o mais alinhado
      const gapAlong = dx ? Math.max(0, dx > 0 ? b.r.left - a.r.right : a.r.left - b.r.right) : Math.max(0, dy > 0 ? b.r.top - a.r.bottom : a.r.top - b.r.bottom);
      const gapAcross = dx ? Math.max(0, b.r.top - a.r.bottom, a.r.top - b.r.bottom) : Math.max(0, b.r.left - a.r.right, a.r.left - b.r.right);
      const s = gapAlong + gapAcross * 0.45 + Math.abs(dx ? vy : vx) * 0.05 + Math.abs(dx ? vx : vy) * 0.02 + (el.closest(GROUP) === home ? 0 : 250); // fica no mesmo bloco antes de pular pra outro
      if (s < bs) { bs = s; best = el; }
    }
    if (best) focus(best);
  }
  function adjust(el, dir) { // ← → mexe em slider e select
    if (el.matches('input[type="range"]')) {
      const step = +el.step || 1, v = Math.max(+el.min, Math.min(+el.max, +el.value + dir * step));
      el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true;
    }
    if (el.matches('select')) {
      const i = el.selectedIndex + dir; if (i < 0 || i >= el.options.length) return true;
      el.selectedIndex = i; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true;
    }
    return false;
  }
  function activate(el) {
    if (el.matches('input[type="text"], input:not([type]), input[type="search"], textarea')) { el.focus(); return; } // texto precisa de teclado
    if (el.matches('select, input[type="range"]')) return;
    el.click();
  }
  function repeatDir(g, name, on, dt) { // repetição ao segurar: 1º passo na hora, depois 0,35 s e a cada 0,11 s
    const r = st.rep[name] || (st.rep[name] = { t: 0, on: false });
    if (!on) { r.on = false; return false; }
    if (!r.on) { r.on = true; r.t = 0.35; return true; }
    r.t -= dt; if (r.t <= 0) { r.t = 0.11; return true; }
    return false;
  }
  function stepMenu(g, dt, ctx) {
    if (focusEl && (!focusEl.isConnected || !focusEl.getClientRects().length)) clearFocus(); // o modal fechou
    const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    const up = bVal(g, 12) > 0.5 || ay < -0.6, down = bVal(g, 13) > 0.5 || ay > 0.6, left = bVal(g, 14) > 0.5 || ax < -0.6, right = bVal(g, 15) > 0.5 || ax > 0.6;
    const ranged = focusEl && focusEl.matches('input[type="range"], select');
    if (repeatDir(g, 'u', up, dt)) moveFocus(0, -1);
    if (repeatDir(g, 'd', down, dt)) moveFocus(0, 1);
    if (repeatDir(g, 'l', left, dt)) { if (!(ranged && adjust(focusEl, -1))) moveFocus(-1, 0); }
    if (repeatDir(g, 'r', right, dt)) { if (!(ranged && adjust(focusEl, 1))) moveFocus(1, 0); }
    // analógico direito rola a lista
    const [ia, ib] = set.lookAxes.split(',').map(Number); const sy = g.axes[ib] || 0;
    if (Math.abs(sy) > 0.25 && ia !== 1) { const box = scrollBox(focusEl || rootEl()); if (box) box.scrollTop += sy * 900 * dt; }
    const A = bVal(g, 0) > 0.5 && (st.last[0] || 0) <= 0.5, B = bVal(g, 1) > 0.5 && (st.last[1] || 0) <= 0.5;
    const start = edge(g, set.binds.pause) && !(set.binds.pause && set.binds.pause.t === 'b' && set.binds.pause.i <= 1);
    if (A) {
      if (focusEl && candidates().includes(focusEl)) activate(focusEl);
      else if (ctx === 'dead') { key('Space', true); key('Space', false); }
      else moveFocus(0, 1);
    }
    if (B) back(ctx);
    else if (start) { if (ctx === 'pause' || ctx === 'dead' || ctx === 'config') back(ctx); }
    if (ctx === 'dead') { // morto: X/Y/LB/RB não fazem nada; Tab segue valendo pro placar
      const sb = set.binds.score; const was = st.held.has('score'); const dn = isDown(g, sb, was);
      if (dn && !was) { st.held.set('score', true); key('Tab', true); } else if (!dn && was) { st.held.delete('score'); key('Tab', false); }
    }
  }
  function back(ctx) {
    if (ctx === 'config') { closeConfig(); return; }
    const t = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : doc;
    if (t !== doc && t.matches && t.matches('input, select, textarea')) t.blur();
    key('Escape', true, t !== doc && t.isConnected ? t : doc); key('Escape', false);
  }
  function scrollBox(el) {
    for (let n = el; n && n !== doc.body; n = n.parentElement) {
      const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 4) return n;
    }
    return null;
  }

  // ---------- tela de configuração ----------
  function openConfig() {
    if (!st.config) buildConfig();
    st.config.classList.remove('hidden'); paintConfig();
    st.ctx = 'config'; clearFocus();
    if (st.active) focus(st.config.querySelector('[data-pad-default]'));
  }
  function closeConfig() {
    if (!st.config) return; stopCapture(); st.config.classList.add('hidden');
    const el = st.config; st.config = null; st.configEl = el; clearFocus();
    if (api.onConfigClose) api.onConfigClose();
  }
  function buildConfig() {
    const el = st.configEl || doc.createElement('div');
    if (!st.configEl) {
      el.id = 'padConfig'; el.className = 'overlay pad-config hidden'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Controle');
      el.innerHTML = `<div class="panel pad-panel">
        <h2>🎮 Controle</h2>
        <p class="pad-status" id="padStatus"></p>
        <div class="pad-grid">
          <label class="range-ticket"><span class="field-caption">Sensibilidade <output id="padSensOut"></output></span><input id="padSens" type="range" min="0.2" max="3" step="0.1"></label>
          <label class="range-ticket"><span class="field-caption">Zona morta <output id="padDeadOut"></output></span><input id="padDead" type="range" min="0.02" max="0.4" step="0.01"></label>
          <label class="range-ticket"><span class="field-caption">Curva da mira <output id="padCurveOut"></output></span><input id="padCurve" type="range" min="1" max="3" step="0.1"></label>
          <label class="range-ticket"><span class="field-caption">Eixos do analógico direito</span><select id="padAxes"><option value="2,3">2 e 3 (padrão)</option><option value="3,4">3 e 4</option><option value="2,5">2 e 5</option></select></label>
        </div>
        <label class="checkline"><input type="checkbox" id="padInvert"> Inverter Y (mira)</label>
        <label class="checkline"><input type="checkbox" id="padAssist"> Assistência de mira (freia a mira perto de inimigo)</label>
        <label class="checkline"><input type="checkbox" id="padRumble"> Vibração <small id="padRumbleNote"></small></label>
        <h3>Botões <small>escolha a ação e aperte o botão novo no controle</small></h3>
        <div class="pad-binds" id="padBinds"></div>
        <div class="pad-row"><button type="button" class="secondary" id="padReset">Restaurar padrão</button><button type="button" class="secondary" id="padTestRumble">Testar vibração</button><button type="button" id="padClose" data-pad-default>Fechar</button></div>
        <p class="pad-note">No menu: D-pad ou analógico andam · A confirma · B volta · ← → mexem em slider. Digitar texto (código da sala, chat) ainda pede teclado.</p>
        <pre class="pad-debug" id="padDebugBox"></pre>
      </div>`;
      doc.body.appendChild(el);
      const $ = (id) => el.querySelector('#' + id);
      const num = (id, key, fmt) => { const i = $(id); i.addEventListener('input', () => { set[key] = +i.value; save(); paintConfig(); }); void fmt; };
      num('padSens', 'sens'); num('padDead', 'dead'); num('padCurve', 'curve');
      $('padAxes').addEventListener('change', () => { set.lookAxes = $('padAxes').value; save(); paintConfig(); });
      $('padInvert').addEventListener('change', () => { set.invertY = $('padInvert').checked; save(); });
      $('padAssist').addEventListener('change', () => { set.assist = $('padAssist').checked; save(); });
      $('padRumble').addEventListener('change', () => { set.rumble = $('padRumble').checked; save(); });
      $('padReset').onclick = () => { set = defaultSettings(); save(); paintConfig(); };
      $('padTestRumble').onclick = () => rumble(0.8, 0.5, 300, true);
      $('padClose').onclick = () => closeConfig();
      el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (st.capture) stopCapture(); else closeConfig(); } });
      el.addEventListener('click', (e) => { if (e.target === el) closeConfig(); });
    }
    st.config = el;
  }
  function paintConfig() {
    const el = st.config; if (!el) return;
    const $ = (id) => el.querySelector('#' + id);
    const g = pickPad();
    $('padStatus').innerHTML = g
      ? `<b>Conectado:</b> ${esc(g.id)}<br><small>layout ${g.mapping === 'standard' ? 'padrão (Xbox)' : `não padrão ("${esc(g.mapping || 'vazio')}"): confira os botões abaixo`} · ${g.buttons.length} botões · ${g.axes.length} eixos</small>`
      : 'Nenhum controle ainda. Plugue o cabo e <b>aperte qualquer botão</b> (o Safari só mostra o controle depois do primeiro aperto).';
    $('padSens').value = set.sens; $('padSensOut').textContent = set.sens.toFixed(1).replace('.', ',');
    $('padDead').value = set.dead; $('padDeadOut').textContent = Math.round(set.dead * 100) + '%';
    $('padCurve').value = set.curve; $('padCurveOut').textContent = set.curve.toFixed(1).replace('.', ',');
    $('padAxes').value = set.lookAxes;
    $('padInvert').checked = set.invertY; $('padAssist').checked = set.assist; $('padRumble').checked = set.rumble;
    const canRumble = !!(g && g.vibrationActuator);
    $('padRumbleNote').textContent = g ? (canRumble ? '' : '(este navegador/controle não expõe vibração)') : '';
    $('padTestRumble').classList.toggle('hidden', !canRumble);
    const std = !g || g.mapping === 'standard';
    const box = $('padBinds'); const focusedId = focusEl && focusEl.dataset && focusEl.dataset.padAct;
    box.innerHTML = ACTIONS.map((a) => `<button type="button" class="pad-bind${st.capture === a.id ? ' is-capture' : ''}" data-pad-act="${a.id}"><span>${a.label}</span><kbd>${st.capture === a.id ? 'aperte um botão…' : bindName(set.binds[a.id], std)}</kbd></button>`).join('');
    box.querySelectorAll('[data-pad-act]').forEach((b) => { b.onclick = () => startCapture(b.dataset.padAct); });
    if (focusedId) { const again = box.querySelector(`[data-pad-act="${focusedId}"]`); if (again) focus(again); }
    $('padDebugBox').textContent = debugText();
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function startCapture(id) { st.capture = id; st.capT = performance.now(); st.capBase = null; paintConfig(); }
  function stopCapture() { if (!st.capture) return; st.capture = null; paintConfig(); }
  function stepCapture(g) {
    if (performance.now() - st.capT > 6000) { stopCapture(); return; }
    if (!st.capBase) { st.capBase = { b: g.buttons.map((_, i) => bVal(g, i) > 0.5), a: g.axes.slice() }; return; } // ignora o que já estava apertado (o A que abriu a captura)
    let nb = null;
    g.buttons.forEach((_, i) => { const v = bVal(g, i) > 0.5; if (!v) st.capBase.b[i] = false; else if (!st.capBase.b[i] && !nb) nb = { t: 'b', i }; });
    if (!nb) g.axes.forEach((v, i) => { const d = v - (st.capBase.a[i] || 0); if (!nb && Math.abs(d) > 0.6 && Math.abs(v) > 0.6) nb = { t: 'a', i, s: v > 0 ? 1 : -1 }; });
    if (!nb) return;
    // gatilho que aparece como botão e eixo ao mesmo tempo: o botão ganha
    const id = st.capture; const old = set.binds[id];
    for (const a of ACTIONS) { const b = set.binds[a.id]; if (a.id !== id && b && b.t === nb.t && b.i === nb.i && (b.s || 0) === (nb.s || 0)) set.binds[a.id] = old; } // troca com quem usava o botão
    set.binds[id] = nb; save();
    st.capture = null; st.last = g.buttons.map((_, i) => bVal(g, i)); // o botão capturado não vira "A confirma" no mesmo quadro
    st.swallow = true; paintConfig();
  }

  // ---------- vibração ----------
  function rumble(strong = 0.5, weak = 0.3, ms = 120, force = false) {
    if (!set.rumble && !force) return;
    const g = pickPad(); const v = g && g.vibrationActuator; if (!v) return;
    try { const p = v.playEffect ? v.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }) : null; if (p && p.catch) p.catch(() => {}); } catch (e) { /* sem vibração */ }
  }

  // ---------- dicas na tela ----------
  let hintEl = null;
  function paintHints() {
    if (!hintEl) { hintEl = doc.createElement('div'); hintEl.id = 'padHints'; hintEl.className = 'pad-hints'; doc.body.appendChild(hintEl); }
    const g = pickPad(); const std = !g || g.mapping === 'standard';
    const n = (id) => bindName(set.binds[id], std);
    let txt = '';
    if (st.active && st.ctx === 'game' && st.hintT > 0) txt = `<kbd>${n('fire')}</kbd> atirar <kbd>${n('ads')}</kbd> mirar <kbd>${n('jump')}</kbd> pular <kbd>${n('crouch')}</kbd> agachar <kbd>${n('reload')}</kbd> recarregar <kbd>${n('next')}</kbd> trocar arma <kbd>${n('pause')}</kbd> pausa`;
    else if (st.active && st.ctx === 'dead') txt = '<kbd>A</kbd> renascer / escolher <kbd>↑↓</kbd> classes <kbd>' + n('score') + '</kbd> placar';
    else if (st.active && (st.ctx === 'menu' || st.ctx === 'pause' || st.ctx === 'config')) txt = '<kbd>✚</kbd> navegar <kbd>A</kbd> confirmar <kbd>B</kbd> voltar' + (st.ctx === 'config' ? '' : ' · 🎮 Controle nos Ajustes');
    if (hintEl.dataset.txt !== txt) { hintEl.dataset.txt = txt; hintEl.innerHTML = txt; }
    hintEl.classList.toggle('hidden', !txt);
  }

  // ---------- diagnóstico (?padDebug=1) ----------
  let dbgEl = null;
  function debugText() {
    const list = pads();
    const rows = list.map((g) => `#${g.index} ${g.id}\n  mapping="${g.mapping}" · ${g.buttons.length} botões · ${g.axes.length} eixos · vibração: ${g.vibrationActuator ? 'sim' : 'não'}\n  apertados: ${g.buttons.map((b, i) => (bVal(g, i) > 0.1 ? `${i}=${bVal(g, i).toFixed(2)}` : null)).filter(Boolean).join(' ') || '—'}\n  eixos: ${g.axes.map((v, i) => `${i}:${v.toFixed(2)}`).join(' ')}`);
    return `Gamepad API: ${'getGamepads' in navigator ? 'sim' : 'NÃO'} · contexto: ${st.ctx} · último input: ${st.active ? 'controle' : 'teclado/mouse'}\n${rows.join('\n') || 'nenhum controle visto (aperte um botão)'}\n${log.join('\n')}`;
  }
  function paintDebug() {
    if (!dbgEl) { dbgEl = doc.createElement('pre'); dbgEl.id = 'padDebug'; dbgEl.className = 'pad-debug-float'; doc.body.appendChild(dbgEl); }
    dbgEl.textContent = debugText();
    if (st.config) { const b = st.config.querySelector('#padDebugBox'); if (b) b.textContent = dbgEl.textContent; }
  }

  return {
    get frames() { return st.frames || 0; },
    poll(dt) { st.frames = (st.frames || 0) + 1; if (st.swallow) { const g = pickPad(); if (!g || !g.buttons.some((b, i) => bVal(g, i) > 0.5)) st.swallow = false; else { remember(g); return; } } poll(dt); },
    move,
    isActive: () => st.active,
    assistOn: () => st.active && set.assist,
    openConfig, closeConfig,
    configOpen: () => !!st.config,
    rumble,
    get settings() { return set; },
    debugText,
  };
}
