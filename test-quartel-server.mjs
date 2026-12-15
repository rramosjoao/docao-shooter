// Quartel v1 online: diretório de instâncias (3 por sala), movimento, saída, chat por instância e embarque em grupo.
// Precisa de: cd server && npx wrangler dev --port 8797 --var ALLOW_TEST:1
// Uso: node test-quartel-server.mjs [http://127.0.0.1:8797]
const HTTP = (process.argv[2] || 'http://127.0.0.1:8797').replace(/\/$/, ''), WS = HTTP.replace(/^http/, 'ws');
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) fails.push(m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await wait(50); } return false; }
const tag = Math.random().toString(36).slice(2, 6);
async function joinDir(avoid = []) { const r = await fetch(HTTP + '/api/quartel/join' + (avoid.length ? '?avoid=' + avoid.join(',') : ''), { method: 'POST' }); return r.json(); }
async function client(name) {
  const d = await joinDir(); const c = { name, code: d.code, label: d.label, msgs: [], snaps: [], id: 0 };
  c.ws = new WebSocket(WS + '/ws/' + d.code + '?name=' + encodeURIComponent(name));
  c.ws.onmessage = (ev) => { if (ev.data === 'pong') return; let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m.t === 'welcome') c.id = m.id; if (m.t === 's') { c.snaps.push(m); if (c.snaps.length > 40) c.snaps.shift(); } else c.msgs.push(m); };
  c.send = (o) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); };
  c.got = (fn) => c.msgs.some(fn);
  c.ent = (id) => { const s = c.snaps[c.snaps.length - 1]; return s && s.e.find((x) => x[0] === id); };
  await until(() => c.id > 0 && c.got((m) => m.t === 'start'));
  c.mode = (c.msgs.find((m) => m.t === 'welcome') || {}).cfg?.mode;
  return c;
}
const A = await client('Ana' + tag); const B = await client('Beto' + tag); const C = await client('Caio' + tag); const D = await client('Duda' + tag);
ok(A.mode === 'quartel' && A.code && A.code === B.code && B.code === C.code, 'os 3 primeiros caem na mesma instância (' + A.code + ', ' + A.label + ')');
ok(D.code && D.code !== A.code, '4º porquinho abre outra instância (' + D.code + ', ' + D.label + ')');
const list = await (await fetch(HTTP + '/api/quartel/list')).json();
const iA = list.instances.find((x) => x.code === A.code), iD = list.instances.find((x) => x.code === D.code);
ok(iA && iA.players === 3 && iD && iD.players === 1, 'contagem: 3 + 1 (' + JSON.stringify(list.instances.map((x) => [x.code, x.players])) + ')');
// movimento: A anda (teleporte de teste) e B vê
await until(() => A.ent(A.id) && B.ent(A.id), 5000);
const start = B.ent(A.id); ok(!!start, 'B recebe o A no snapshot');
for (let sq = 0; sq <= 3; sq++) for (let i = 0; i < 3; i++) { A.send({ t: 'u', sq, tp: 1, y: 1.2, pi: 0, c: 0, g: 1, w: 0, p: [4, 0.05, 9], v: [0, 0, 0] }); await wait(60); }
const moved = await until(() => { const e = B.ent(A.id); return e && Math.abs(e[1] - 4) < 0.6 && Math.abs(e[3] - 9) < 0.6; }, 5000);
ok(moved, 'movimento do A chega no B (' + JSON.stringify(B.ent(A.id)?.slice(0, 5)) + ')');
// taxa ~10 Hz
const n0 = B.snaps.length, t0 = Date.now(); await wait(2000); const hz = (B.snaps.length >= 40 ? 10 : (B.snaps.length - n0)) / ((Date.now() - t0) / 1000);
const seen = []; { const sB = B.snaps.slice(-12).map((s) => s.T); for (let i = 1; i < sB.length; i++) seen.push(sB[i] - sB[i - 1]); }
const avg = seen.reduce((a, b) => a + b, 0) / Math.max(1, seen.length);
ok(avg >= 0.08 && avg <= 0.2, 'snapshot ~10 Hz (intervalo médio ' + avg.toFixed(3) + ' s)');
// chat por instância
A.send({ t: 'say', text: 'oi galera ' + tag });
await until(() => B.got((m) => m.t === 'chat' && m.text === 'oi galera ' + tag) && C.got((m) => m.t === 'chat' && m.text === 'oi galera ' + tag), 4000);
await wait(400);
ok(B.got((m) => m.t === 'chat' && m.text === 'oi galera ' + tag) && C.got((m) => m.t === 'chat' && m.text === 'oi galera ' + tag), 'chat do A chega no B e no C');
ok(!D.got((m) => m.t === 'chat' && m.text === 'oi galera ' + tag), 'chat NÃO vaza pra outra instância (D)');
// saída libera vaga: C sai, o próximo cai na instância do A
C.ws.close(); await wait(600);
const E = await client('Edu' + tag);
ok(E.code === A.code, 'C saiu: o próximo (E) pega a vaga na instância do A (' + E.code + ')');
await until(() => A.got((m) => m.t === 'chat' && m.sys && new RegExp('Caio' + tag + ' saiu').test(m.text)), 3000);
ok(A.got((m) => m.t === 'chat' && m.sys && new RegExp('Caio' + tag + ' saiu').test(m.text)), 'aviso "saiu" no chat da instância');
// embarque: A e B prontos no Mata-mata, E não → A chama "Partiu"
A.send({ t: 'qready', mode: 'dm' }); B.send({ t: 'qready', mode: 'dm' });
await until(() => E.got((m) => m.t === 'qparty' && m.members.filter((x) => x.ready === 'dm').length === 2), 4000);
ok(E.got((m) => m.t === 'qparty' && m.members.filter((x) => x.ready === 'dm').length === 2), 'lista da galera mostra 2 prontos pra todo mundo');
A.send({ t: 'qgo' });
await until(() => A.got((m) => m.t === 'qgo') && B.got((m) => m.t === 'qgo'), 8000);
const ga = A.msgs.find((m) => m.t === 'qgo'), gb = B.msgs.find((m) => m.t === 'qgo');
ok(ga && gb && ga.code && ga.code === gb.code, 'Partiu: A e B recebem a MESMA sala (' + (ga && ga.code) + ')');
ok(!E.got((m) => m.t === 'qgo'), 'quem não marcou pronto fica no Quartel');
if (ga) { const info = await (await fetch(HTTP + '/api/rooms/' + ga.code)).json(); ok(info.exists && info.players === 0 && info.max >= 2, 'sala da partida existe e está esperando a galera (' + JSON.stringify(info) + ')'); }
if (ga) { // os dois entram de fato na mesma sala
  const r1 = new WebSocket(WS + '/ws/' + ga.code + '?name=Ana' + tag), r2 = new WebSocket(WS + '/ws/' + ga.code + '?name=Beto' + tag); let w1 = 0, w2 = 0;
  r1.onmessage = (ev) => { try { if (JSON.parse(ev.data).t === 'welcome') w1 = 1; } catch (e) { /* */ } }; r2.onmessage = (ev) => { try { if (JSON.parse(ev.data).t === 'welcome') w2 = 1; } catch (e) { /* */ } };
  await until(() => w1 && w2, 5000); await wait(300);
  const info = await (await fetch(HTTP + '/api/rooms/' + ga.code)).json();
  ok(info.players === 2, 'A e B dentro da mesma sala de partida (' + info.players + ' jogadores)');
  ok(info.state === 'playing', 'a sala do embarque começa sozinha quando os 2 chegam (' + info.state + ')');
  r1.close(); r2.close();
}
// sala do quartel não pode ser criada pela rota normal
const bad = await fetch(HTTP + '/api/rooms', { method: 'POST', body: JSON.stringify({ mode: 'quartel' }) });
ok(bad.status === 400, 'POST /api/rooms com mode quartel é recusado (só pelo diretório)');
for (const c of [A, B, D, E]) c.ws.close();
await wait(300);
console.log(fails.length ? fails.length + ' FALHA(S)' : 'Tudo certo'); process.exit(fails.length ? 1 : 0);
