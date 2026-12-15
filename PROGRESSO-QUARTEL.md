# PROGRESSO — Quartel v1 (branch cursor/quartel-v1)

Worktree: /workspace/docao-quartel · base: up/main 5ec1062 · push só no fork (origin = rramosjoao)
Servidor de teste: `cd server && npx wrangler dev --port 8797 --var ALLOW_TEST:1` (log /tmp/quartel-wrangler.log) · web: `node tools/serve-dev.mjs 8137`
Browser: sempre com `flock /tmp/docao-browser.lock`, 1 por vez.

## Feito
- [x] maps-quartel.js PLACEHOLDER (contrato: QUARTEL_ZONES/SPAWNS/BOUNDS, nonCombat) + registro em maps.js; filtros nonCombat nas listas de partida
- [x] shared/quartel.js (regras puras: QUARTEL_MAX=3, pickInstance, zoneAt/zonePrompt/bearing, embarque)
- [x] server: modo 'quartel' no game.js (auto-start, sem dano/tiro/eventos/estatística/trapaça, 10 Hz, embarque qready/qgo/qparty)
- [x] server: QuartelDir DO (quartel-dir.js), rotas /api/quartel/join e /list, createRoom compartilhado, wrangler v5
- [x] test-quartel.mjs (42 OK) · test-quartel-server.mjs (16 OK)

## Falta
- [ ] cliente: botão no menu, modo quartel no main.js (sem arma), quartel.js (HUD, zonas [E], embarque, telão, NPCs)
- [ ] teste de browser (test-quartel-browser.mjs) + prints
- [ ] suíte ampla + comparação com base
- [ ] merge do mapa real (cursor/quartel-mapa) quando PROGRESSO-MAPA.md disser pronto
- [ ] docs/QUARTEL.md, commits, push, ls-remote
