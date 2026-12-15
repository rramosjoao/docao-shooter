# Quartel do Docão — mapa (v1)

Hub social, sem combate, pra 3 jogadores por instância. Código: `maps-quartel.js` (registrado em `maps.js` como `quartel`, nome "Quartel do Docão").
Fonte de verdade do layout: `docs/quartel/planta.json` → `planta.png` + pranchas `planta-secao-*.png` (gerados com o kit `docao-mapas-kit`: planta.py / secao.py).

## Layout (1 un. = 1 m, origem no centro, +X leste, +Z norte)
- Tamanho 96 × 80 m (`size [48, 40]`), cerca de madeira de 1,2 m no limite. Travessia leste–oeste ≈ 14 s correndo; volta por todas as zonas ≈ 35 s.
- Centro: praça de pedra 26 × 26 m com coreto 9 × 9 m (base de 0,4 m, sobe sem pular). 8 spawns num anel de 8 m olhando o coreto.
- Noroeste: Estande de Tiro (4 raias pro norte, balcão em z 20, alvos placeholder em z 34, barranco e laterais).
- Norte: Arena X1 (cercado 16 × 12 m de 1,1 m, portão sul com placa, arquibancada de 3 degraus).
- Nordeste: Brechó (balcão, paredes roxas, prateleiras, toldo roxo listrado).
- Leste: Arsenal (galpão vermelho 12 × 12, porta larga pro oeste, telhado de duas águas, armeiro).
- Sudeste: Mural (quadro 5,6 × 3,4 m num par de postes, virado pro norte).
- Sul da praça: Telão (parede 11 × 8,8 m, tela 10 × 5,6 m virada pro coreto).
- Oeste: Cantina (14 × 14, frente aberta pro leste, mesas de truco, uno, xadrez e sinuca).
- Sudoeste: Embarque (portal com placa EMBARQUE, quadro de PARTIDAS, píer de 0,4 m entrando na lagoa; cerca na margem, lagoa é só decal).
- Decoração: pinheiros/arbustos/pedras/toras/barris GLB Kenney (instanciados), postes de luz e bancos em caixa, feno.

## Interface (contrato com o sistema do Quartel)
- `QUARTEL_ZONES`: `[{ id, label, kind, pos: [x, y, z], radius, facing, look: [dx, dz] }]`, ids: coreto, estande, x1, brecho, arsenal, mural, cantina, telao, embarque. `pos` = onde o jogador fica pra interagir. `facing` = yaw do player.yaw (olhar pra (dx,dz) ⇔ yaw = atan2(-dx, -dz), mesma conta do main.js); `look` = o mesmo em vetor.
- `QUARTEL_SPAWNS`: 8 × `{ pos: [x, y, z], yaw }` (também em `map.spawns`).
- `QUARTEL_BOUNDS`: `{ minX: -48, maxX: 48, minZ: -40, maxZ: 40 }`.
- Extras: `QUARTEL_MESAS` (4 mesas da cantina com lugares), `QUARTEL_ALVOS` (4 alvos do estande). Também em `map.zones / map.mesas / map.alvos / map.bounds`.
- Malhas com nome (prop novo `t: 'screen'` em world.js = plano com MeshBasicMaterial + CanvasTexture; pegue com `scene.getObjectByName(nome)` e troque `material.map`):
  - `quartel-telao-screen` (10 × 5,6 m), `quartel-mural-board` (5,2 × 3 m), `quartel-embarque-board` (4,2 × 2,2 m).
  - As placas das zonas também são telas: `quartel-placa-<texto>` (ex.: `quartel-placa-estande-de-tiro`).
- Flags no mapa: `social: true` (fora de PLAY_MAPS/BOMB_MAPS/INV_MAPS), `noWeapons: true` (o sistema não deve dar arma/dano), `heavy: true` (fora do sorteio offline), `hub: 'quartel'`, `maxPlayers: 3`. Quem aplica o "sem arma" é o sistema; o mapa só marca.

## Desempenho
Mesmas flags da Ilha Pururuca (shadowProxy, mergeProps, flatThin, cheapBevel, mergeModelParts), 14 cores de caixa, 7 GLB diferentes, ~180 caixas.
Medido no Chromium headless (swiftshader), mesmo método pra todos: Quartel ≈ 720 draw calls / 405 mil triângulos; Arena ≈ 690 / 441 mil; X1 Curral ≈ 560 / 249 mil. FPS no Safari: não medido.

## Testes
- `node test-quartel-mapa.mjs`: registro, flags, 9 zonas, limites, caixas sem sobreposição, telas com nome, spawns livres no grafo, bot chega em cada zona, no píer, na arquibancada e dentro da cantina/arsenal.
- `test-map-audit.mjs` passa a pular mapas `social` (é auditoria de design de tiroteio).
- Prints: `SITE=... PW=<playwright> CHROME=<chrome> flock /tmp/docao-browser.lock node tools/shot-quartel.mjs screenshots/quartel` → `screenshots/quartel-*.png`.
