# Quartel do Docão (QG) — v1

Hub social do Docão Shooter: uma vila onde quem está no menu entra, encontra a galera (até **3 por instância**), anda, dança, conversa e sai junto pra uma partida. O Docão é um porco (nunca javali). Os bots são as Barriguinhas.

## O que a v1 tem (pro jogador)
- **Entrada pelo menu**: um cartão "QUARTEL" na coluna da direita do menu, acima de Brechó, Passe e Ranking. Não precisa de conta.
- **Instâncias de 3**: o servidor coloca cada jogador na instância mais cheia que ainda tem vaga, pra vila nunca parecer vazia, e abre outra quando todas lotam ("Quartel #1", "#2"…).
- **Câmera em 3ª pessoa**: no Quartel você vê o seu próprio Docão por trás, um pouco por cima do ombro direito. O mouse gira a câmera em volta dele (pros lados e pra cima/baixo), e ele anda com a animação de caminhada virado pra onde você olha. Se tiver parede atrás (inclusive dentro da Cantina e do Arsenal), a câmera chega mais perto e não atravessa a parede; quando fica colada, o corpo some pra não aparecer por dentro. A dança (B ou o coreto) aparece no seu próprio Docão, com a câmera ainda atrás. Ao embarcar pra uma partida a câmera volta pra primeira pessoa, e ao voltar pro Quartel fica em 3ª pessoa de novo. Fora do Quartel nada muda.
- **Na vila**: anda sem arma e sem dano, sem mira e sem HUD de combate. **B** dança (são as danças que já existem) e **T**/**Enter** abre o chat, que fica restrito à instância. Os outros aparecem com o nome em cima. Quando tem menos de 3 humanos, 2 porquinhos NPC passeiam entre as barracas.
- **HUD**:
  - Galera da instância (quem está pronto e pra qual modo) no canto superior esquerdo.
  - Minimapa das zonas e o botão "Sair do Quartel" no canto superior direito.
  - Prompt "[E] …" perto de cada zona.
  - Botão **JOGAR** sempre visível embaixo (abre o Embarque). **Q** abre o Embarque de qualquer lugar da vila.
  - O chat desce pro canto inferior esquerdo.
- **Zonas ([E])**:
  - Coreto: dança.
  - Brechó: abre o Brechó de sempre por cima da vila.
  - Mural: abre o Passe e os desafios.
  - Telão: tem o ranking ao vivo (top 5) na tela do mapa, e o **E** abre o ranking completo.
  - Arsenal: sai pro menu já na aba do Arsenal.
  - Estande: sai e começa o Treino (Estande do Docão).
  - Cantina: um painel com Truco, UNO, Xadrez e Snooker, que abrem nas telas de sempre.
  - Arena X1: "em breve".
  - Embarque: o painel de partida.
- **Embarque em grupo** (a ideia de "a sala começa da vila"):
  1. Escolhe o modo (Mata-mata, Battle Royale, Corrida Armada, Dominação ou Invasão) e marca **Pronto**.
  2. **Partiu!** leva todo mundo que está pronto no mesmo modo pra **mesma sala**. Se todo mundo da instância (2 ou mais) estiver pronto no mesmo modo, sai sozinho depois de 3 s de contagem.
  3. A sala da partida é criada com bots e **começa sozinha** quando todos que estavam prontos entram.
  4. No fim da partida aparece "Voltar pro Quartel" ao lado do botão do menu.

## Como rodar local
```
cd server && npx wrangler d1 migrations apply --local docao-contas
npx wrangler dev --port 8797 --var ALLOW_TEST:1        # servidor (ALLOW_TEST só pros testes com teleporte)
node tools/serve-dev.mjs 8137                          # site (na raiz)
# abrir http://127.0.0.1:8137/?server=ws://127.0.0.1:8797 → cartão QUARTEL
```
Testes:
- `node test-quartel.mjs`: regras e sala, sem servidor.
- `node test-quartel-server.mjs http://127.0.0.1:8797`: precisa do servidor no ar.
- `flock /tmp/docao-browser.lock node test-quartel-browser.mjs`: precisa do servidor e do site no ar. Os prints vão pra screenshots/quartel.

Deploy: o wrangler.jsonc ganhou o Durable Object `QUARTEL_DIR` (classe `QuartelDir`, migração `v5`). O `npx wrangler deploy` cria esse objeto.

## Arquitetura
- `shared/quartel.js` tem as regras puras, que servem pro cliente, pro servidor e pros testes:
  - `QUARTEL_MAX = 3`, tick de 10 Hz e o atraso de interpolação.
  - `pickInstance` (mais cheia com vaga e reservas) e `zoneAt`/`zonePrompt`/`bearing`.
  - Os modos do Embarque, `embarqueRoom`, `readyGroups` e `allReadyMode`.
- `maps-quartel.js`: o mapa (branch cursor/quartel-mapa), com as flags `social` e `noWeapons`, além de `QUARTEL_ZONES`, `QUARTEL_SPAWNS` e `QUARTEL_BOUNDS` e das malhas nomeadas `quartel-telao-screen` e `quartel-embarque-board`.
- **Servidor**:
  - `server/src/quartel-dir.js`: o Durable Object `QuartelDir`, um só. `POST /api/quartel/join?avoid=` responde `{code,label,players}` e `GET /api/quartel/list` lista as instâncias. Ele confere o `/info` de cada sala, reserva a vaga por 8 s e guarda a lista no storage (o objeto pode ser despejado da memória).
  - Cada instância é um `Room` normal no modo `'quartel'` (`game.js`). Ela começa sozinha (sem lobby), tem máximo de 3 e não tem bots. Não aceita dano, tiro, eventos de combate, estatísticas, códigos de trapaça nem cfg/start do host. O loop roda a 10 Hz.
  - Mensagens novas: `qready {mode,on}`, `qgo` e `qparty {members,launch}`. Na hora de sair, `io.createRoom(embarqueRoom(...))` cria a sala da partida (a mesma função do `POST /api/rooms`), com `expect = n`, e manda `qgo {code}` só pra quem estava pronto. A sala da partida dá "start" sozinha quando `expect` humanos entram.
  - O `POST /api/rooms` recusa `mode: 'quartel'`: instância só sai pelo diretório.
- **Cliente**:
  - `quartel.js` + `quartel.css` cuidam do cartão do menu, da entrada, do HUD, dos painéis, das zonas, do telão, dos NPCs e do embarque.
  - `main.js` só ganhou ganchos:
    - `joinRoom(code,{quartel})`, `quartelStart/Stop` no início e no fim da partida e `quartelTick` no loop.
    - `quartelKey` no teclado, que engole as teclas de combate, e `mouseDown` zerado.
    - Arma em primeira pessoa escondida e as armas dos modelos escondidas.
    - Envio a 10 Hz e interpolação de 0,2 s.
  - Skins, Arsenal, Survival e História **não foram alterados**: o Quartel só abre as telas que já existem. O áudio usa o AudioContext de sempre (nenhum novo).

## Limitações conhecidas (v1)
- Arena X1 é só "em breve". O Estande e o Arsenal saem do Quartel em vez de rodar dentro da vila.
- JOGAR abre o Embarque: não existe fila de matchmaking global, só a sala da galera (com bots).
- Depois da partida, a volta pro Quartel é por botão: não volta pra mesma instância de antes.
- Os modelos dos Docões continuam pesados (cerca de 98 mil triângulos cada). Não há LOD de personagem, porque mexer nisso é mexer em skins.
- Não testei no Safari de verdade: os testes rodaram no Chromium headless (SwiftShader). Por isso o código evita APIs novas.

## Ideias pra v2
- X1 de verdade na arena, com fila e quem ganha fica.
- Estande dentro da vila (os alvos `QUARTEL_ALVOS` já estão no mapa) e mesas jogáveis na Cantina (`QUARTEL_MESAS`).
- Voltar direto pra mesma instância com a galera depois da partida.
- Caixote aberto em público e cerimônia no coreto pra quem vence BR.
- Convidar amigo pra sua instância por código, LOD leve dos personagens e mais de 3 por instância quando a performance deixar.
