# PROGRESSO — Quartel v1 (branch cursor/quartel-v1)

Worktree: /workspace/docao-quartel · base: up/main 5ec1062 · push só no fork (origin = rramosjoao)
Servidor de teste: `cd server && npx wrangler dev --port 8797 --var ALLOW_TEST:1` · web: `node tools/serve-dev.mjs 8137`
Browser: sempre com `flock /tmp/docao-browser.lock`, 1 por vez.

## Status: v1 PRONTO

## Feito
- [x] mapa real mergeado (cursor/quartel-mapa 3b98c33): social/noWeapons/hub/maxPlayers 3, 9 zonas, 8 spawns, telas nomeadas
- [x] shared/quartel.js (regras puras: QUARTEL_MAX=3, pickInstance, zoneAt/zonePrompt/bearing, embarque)
- [x] server: modo 'quartel' no game.js (auto-start, sem dano/tiro/eventos/estatística/trapaça, 10 Hz, embarque qready/qgo/qparty, cfg.expect)
- [x] server: QuartelDir DO (lista persistida em storage), rotas /api/quartel/join e /list, createRoom compartilhado, wrangler v5
- [x] cliente: botão no menu, quartel.js (HUD, minimapa, zonas [E], embarque, telão com ranking, NPCs Docão, sem arma), quartel.css
- [x] testes: test-quartel.mjs 42 OK · test-quartel-server.mjs 17 OK · test-quartel-browser.mjs 23 OK · test-quartel-mapa.mjs OK
- [x] suíte ampla vs base: mesmas falhas pré-existentes; test-gas.mjs é instável também na base (falhou 1/6 na base, 1/4 aqui)
- [x] docs/QUARTEL.md

## Conhecido / fora do v1
- X1 na zona aparece "em breve"
- test-maps.mjs (precisa browser em 8123) não rodado
