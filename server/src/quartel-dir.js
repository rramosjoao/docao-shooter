// ============================================================
//  Quartel (QG do Docão): diretório de instâncias do hub social. Um Durable Object só (idFromName('quartel')).
//  POST /join?avoid=ABCD,EFGH → { code, label, players } : devolve a instância (sala "Room" no modo 'quartel')
//  mais cheia que ainda tem vaga (QUARTEL_MAX = 3) e abre uma nova quando todas lotam.
//  As contagens vêm do /info de cada sala (sala vazia some sozinha depois de 2 min → sai da lista).
//  Vaga reservada por QUARTEL.RESERVE_MS pra quem acabou de pegar o código (o WebSocket ainda não abriu);
//  a escolha + reserva roda sem await no meio, então dois pedidos juntos nunca pegam a mesma última vaga.
//  A lista fica no storage do objeto (ele é despejado da memória quando fica parado).
// ============================================================
import { DurableObject } from 'cloudflare:workers';
import { QUARTEL, QUARTEL_MAX, pickInstance, instanceLabel } from '../../shared/quartel.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

export class QuartelDir extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.list = []; // [{ code, n, players, seen, res: [ms] }]
    // o objeto é despejado da memória quando fica parado: a lista mora no storage (senão cada pedido abria uma instância nova)
    ctx.blockConcurrencyWhile(async () => { const L = await ctx.storage.get('list'); if (Array.isArray(L)) this.list = L.filter((x) => x && /^[A-Z]{4}$/.test(x.code)).map((x) => ({ ...x, pending: false })); });
  }
  save() { this.ctx.storage.put('list', this.list.map(({ code, n, players, seen, res }) => ({ code, n, players, seen, res }))); }
  roomStub(code) { return this.env.ROOMS.get(this.env.ROOMS.idFromName(code)); }
  async refresh() {
    await Promise.all(this.list.map(async (x) => {
      try {
        const r = await this.roomStub(x.code).fetch('https://room/info');
        if (r.status !== 200) { x.dead = !x.pending; return; }
        const j = await r.json(); x.players = j.players | 0; x.dead = !j.exists;
      } catch (e) { x.dead = !x.pending; }
    }));
    const now = Date.now();
    this.list = this.list.filter((x) => !x.dead);
    for (const x of this.list) {
      x.res = (x.res || []).filter((t) => now - t < QUARTEL.RESERVE_MS);
      const came = Math.max(0, (x.players | 0) - (x.seen | 0)); x.res.splice(0, came); x.seen = x.players | 0; // quem chegou "gasta" a reserva
    }
  }
  view(x) { return { code: x.code, label: instanceLabel(x.n), players: x.players | 0, max: QUARTEL_MAX }; }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/list') { await this.refresh(); this.save(); return Response.json({ instances: this.list.map((x) => this.view(x)) }); }
    if (url.pathname !== '/join') return new Response('not found', { status: 404 });
    const avoid = String(url.searchParams.get('avoid') || '').toUpperCase().split(',').filter((c) => /^[A-Z]{4}$/.test(c));
    await this.refresh();
    const now = Date.now();
    const code = pickInstance(this.list.map((x) => ({ code: x.code, players: x.players, reserved: x.res.length })), QUARTEL_MAX, avoid);
    if (code) { const x = this.list.find((i) => i.code === code); x.res.push(now); this.save(); return Response.json(this.view(x)); }
    // todas cheias: abre a próxima instância (reserva antes do await)
    const used = new Set(this.list.map((x) => x.n));
    let n = 0; while (used.has(n)) n++;
    for (let i = 0; i < 12; i++) {
      const c = newCode(); if (this.list.some((x) => x.code === c)) continue;
      const x = { code: c, n, players: 0, seen: 0, res: [now], pending: true }; this.list.push(x);
      const r = await this.roomStub(c).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code: c, mode: QUARTEL.mode }) });
      x.pending = false;
      if (r.status === 200) { this.save(); return Response.json(this.view(x)); }
      this.list.splice(this.list.indexOf(x), 1);
    }
    return Response.json({ error: 'Não deu pra abrir o Quartel agora' }, { status: 503 });
  }
}
