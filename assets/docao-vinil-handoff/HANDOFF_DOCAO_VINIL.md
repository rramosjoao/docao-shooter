# Handoff — Docão de vinil, base 3D v2 (para o Matheus e o bot dele)

> Docão é um **porquinho**. Os bots do jogo são as **Barriguinhas**.
> Este guia continua os dois anteriores: `como-chegamos-no-docao-vinil.md` (como o modelo saiu do TRELLIS) e `como-animamos-o-docao-vinil.md` (rig e animações no Mixamo). Aqui está a **base v2**, limpa e sem roupa, e o plano pra escalar as skins em cima dela.

---

## 1. Resumo e objetivo

- **O que é:** a base 3D definitiva do Docão em estilo **vinil / toy art**, alinhada à linguagem visual que o Matheus quer, mais parecida com a do **Fall Guys**. É **limpa e sem roupa**: sem camiseta, sem short, sem sapato, sem mochila e sem o C!.
- **Pra que serve:** ser a base única de todas as skins. Cada skin nova entra por cima dessa base (textura, acessórios ou roupa), **sem nunca precisar rigar de novo**.
- **Isolamento:** tudo que é teste do vinil fica **100% atrás de `?boneco=vinil`** na URL. Sem esse parâmetro, o jogo roda exatamente como hoje. O Docão oficial, o Survival, o Story, as skins oficiais e o arsenal **não foram alterados**.
- **Estado atual:** a base v2 está modelada, com a textura corrigida, reduzida em 4 níveis de triângulos e com um rig de teste no 7k. **As animações ainda não foram feitas** — é o próximo passo, e está mapeado na seção 5.

---

## 2. Pipeline completo do modelo 3D base v2

```
turnaround 2D limpo, sem roupa (Frente, 3/4, Perfil, Costas)
        │  recortes limpos, 930 × 930, sem legenda
        ▼
6 vistas  →  TRELLIS (Hugging Face, Multiple Images, Texture 1024)
        │
        ▼
docao-base-v2-6view-raw.glb   (21.554 tris, ainda cru)
        │  Blender 4.3.2: smooth shading, normalização, correções de textura
        ▼
docao-base-v2-smooth.glb     (21.554 tris, master aprovado)
        │  Decimate + transferência das normais suaves do master
        ▼
docao-base-v2-10k / -7k / -5k .glb
        │  rig de teste no 7k (27 ossos + 5 sockets)
        ▼
docao-base-v2-7k-rigged.glb
```

### 2.1 Turnaround 2D limpo, sem roupa

A folha de referência aprovada está em `pranchas/01-turnaround-base-v2.jpg` (Frente, 3/4, Perfil, Costas). As decisões de proporção:

- **Altura 1,90 m.**
- **Tronco mais esguio** que a primeira versão de vinil.
- **Cabeça levemente menor**, pra evitar que as mãos atravessem a cabeça (clipping) quando ele segura as armas na frente do rosto.
- **Braços ~12–15% mais longos**, pra conseguir segurar as armas direito em 3ª pessoa.
- Postura neutra, braços abaixados e levemente afastados do corpo, sem roupa.

### 2.2 Do 2D pro 3D (TRELLIS)

1. Recortar as vistas da folha, cada uma em **930 × 930**, sem rótulo e com fundo claro (o mesmo cuidado dos guias anteriores: nunca mandar a folha inteira com textos).
2. Gerar no **TRELLIS** (https://huggingface.co/spaces/trellis-community/TRELLIS), aba **Multiple Images**, com as **6 vistas** e **Texture = 1024**. É preciso estar logado numa conta gratuita do Hugging Face, senão a cota anônima acaba.
3. Resultado: `docao-base-v2-6view-raw.glb`, com **21.554 triângulos** e textura 1024 × 1024.

> Observação: o script de geração salvo na box (`gen_multi.py`) chama a extração do GLB com Simplify **0.95** e textura 1024.

### 2.3 Pós-processamento no Blender (4.3.2, sem tela)

- **Shading 100% suave** (smooth shading) em todas as faces.
- **Normalização:**
  - altura de **y = 0 até 1,90 m**, com os **pés no chão**;
  - virado pra **+Z** (padrão glTF);
  - **centralizado em X e em Z**;
  - material com **Roughness = 0.72** e **Metallic = 0.0**.
- **Paleta oficial do Docão, corrigida na textura:**

| Parte | Cor |
|---|---|
| Corpo | `#FFC567` |
| Focinho (inteiro: frente, laterais, topo e base, até o encontro com o rosto) | `#FF8A5B` |
| Bochechas | `#FFBFA3` |
| Branco dos olhos (limpo, sem a sombra cinza que tinha nas bordas) | `#FFFFFF` |
| Pupilas, sobrancelhas e narinas | `#1A1A1A` |

- **Limpeza de sombras escuras (AO) da textura original** embaixo das orelhas, nas axilas, nas palmas e na base do rabinho, repintadas com a cor do corpo `#FFC567`. Elas só apareciam quando o boneco levantava o braço ou mexia as orelhas.
- **Saúde da malha:** zero vértices soltos, malha fechada (as bordas que aparecem sem soldar são só as emendas de UV) e centralizada em X = 0, então braços e pernas dobram simétricos.

### 2.4 Decimação limpa (10k, 7k, 5k)

- **Decimate (Collapse)** até o alvo de triângulos, **preservando as UVs**.
- Depois, **Data Transfer** das normais customizadas do master de 21.554 tris (`CUSTOM_NORMAL`, mapeamento `POLYINTERP_NEAREST`). É isso que mantém o sombreado liso com poucos triângulos.
- A primeira tentativa de reduzir pra ~4.200 tris tinha ficado "cracuda" justamente porque perdeu as normais suaves.
- Resultado visual: na prancha `pranchas/07-comparacao-triangulos-lod.png`, as versões de 10k, 7k e 5k ficam praticamente idênticas ao master, sem facetas e sem distorção de UV nos olhos, focinho ou dedos.
- **Escolha do João: 7.000 tris** (−68%), como o ponto mais seguro entre FPS e folga nas dobras.

---

## 3. Os 4 GLBs base + a versão 7k rigada

Pasta `glb/`:

| Arquivo | Triângulos | Rig | Tamanho | Pra que serve |
|---|---|---|---|---|
| `docao-base-v2-smooth.glb` | 21.554 | não | 1,32 MB | **Master** aprovado, referência de qualidade |
| `docao-base-v2-10k.glb` | 10.000 | não | 1,05 MB | Mais folga nas dobras (ombro, cotovelo, joelho, agachamento fundo) |
| `docao-base-v2-7k.glb` | 7.000 | não | 0,97 MB | **Escolhido pelo João**; bom equilíbrio com vários bonecos na tela |
| `docao-base-v2-5k.glb` | 5.000 | não | 0,92 MB | Mais leve, ainda muito parecido parado |
| `docao-base-v2-7k-rigged.glb` | 7.000 | **sim** | 1,10 MB | Rig de teste: **27 ossos + 5 sockets**, sem animações |

Todos: 1 malha, 1 material, textura PNG 1024 × 1024 embutida, normais suaves, 1,90 m, pés no chão, virado pra +Z.

**O rig de teste do 7k:**

- **27 ossos:** `Root`, `Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`, `Ear_L`, `Ear_R`, `Shoulder_L/R`, `UpperArm_L/R`, `Forearm_L/R`, `Hand_L/R`, `Thigh_L/R`, `Shin_L/R`, `Foot_L/R`, `Toe_L/R`, `Tail_01`, `Tail_02`.
- **5 sockets** (pontos de encaixe, como nós vazios): `Socket_HandRight`, `Socket_HandLeft`, `Socket_Head`, `Socket_Chest`, `Socket_Back`.
- O teste de dobras está em `pranchas/08-teste-dobras-rig-7k.png`: repouso, braços levantados/aceno, agachado tático, mira com 2 mãos (fuzil) e costas (orelhas + rabinho).

### Triângulos × qualidade da animação (nota honesta)

Na prancha do rig de 7k, algumas dobras ficaram estranhas em alguns lugares, principalmente **axila e virilha**. Isso vem **principalmente do weight painting (pesos dos ossos) e da proporção estilizada** (pernas e braços curtos, cabeça grande), **não da contagem de triângulos**: com os mesmos pesos, o de 21k dobraria parecido. O caminho principal é ajustar os pesos e a pose, não subir triângulos.

Mesmo assim, os **4 GLBs (21k, 10k, 7k e 5k)** estão aqui pra você testar:

- no **Mixamo**, onde às vezes o **10k** ou o **21k** gera um auto-rig mais limpo, e dá pra otimizar depois;
- ou num rig próprio, comparando a deformação nas dobras.

A ideia é escolher o melhor equilíbrio entre **deformação** e **FPS** com vários jogadores e zumbis na tela (em 10 bonecos, 7k dá 70k triângulos por frame contra 100k do 10k, e ainda somam roupas, acessórios e armas).

**Dica pro Mixamo** (dos guias anteriores): exportar em FBX com a altura em **centímetros** (180 = 180 cm), senão o auto-rig dá erro. No corpo cabeçudo, colocar os marcadores de **joelho claramente abaixo da virilha**. Apagar a animação de 2 frames que vem no FBX rigado antes de usar.

### Dica de otimização do arquivo

A maior parte do peso do GLB é a **textura PNG embutida** (~760 KB). Convertendo pra **WebP qualidade 90** na exportação final, sem perda visível:

| Arquivo | Como está (PNG) | Com textura WebP q90 (estimado) |
|---|---|---|
| `docao-base-v2-smooth.glb` (21k) | 1,32 MB | ~630 KB (a geometria do master pesa mais) |
| `docao-base-v2-7k.glb` | 0,97 MB | ~280 KB |
| `docao-base-v2-7k-rigged.glb` | 1,10 MB | ~390 KB |

---

## 4. Arquitetura escalável de skins em 3 camadas (crucial)

O objetivo é **recriar todas as skins que existem hoje** e criar skins novas **sem nunca rigar de novo**. Toda skin é uma combinação das 3 camadas abaixo, sempre sobre a mesma base, o mesmo esqueleto e as mesmas animações.

Contexto: as skins atuais foram feitas em cima do Docão antigo, então, aplicadas sobre o vinil, a camiseta com o C! ficava por cima e as feições não mudavam direito. Por isso a base v2 é limpa, sem roupa.

Um primeiro teste de escalabilidade já existe no jogo, atrás de `?boneco=vinil`: `vinil-skins.js` aplica 3 skins existentes (**Rei do Pop**, **Bruxinho** e **Pescador**) no vinil anterior, com recoloração de zonas da textura + acessórios presos nos ossos (tecla **K** no Quartel troca a skin). Serve de referência de código.

### Camada 1 — Textura/UV + expressões faciais

- **Recolor de pele** e **roupas/estampas pintadas na UV** da base limpa (camiseta, short, detalhes), sem triângulos extras.
- **Variações de rosto** trocadas em tempo real, só trocando a textura: **neutro, mirando/bravo, surpreso, cantando, comemorando, dano**.
- Não duplica a malha: uma skin de textura custa praticamente zero em geometria.
- Referência: `pranchas/02-expressoes-faciais.jpg` e o módulo `vinil-expr.js` (expressões por textura no vinil, tecla **L** alterna).

### Camada 2 — Acessórios rígidos em sockets

Peças rígidas, presas como filhas dos sockets, que acompanham o osso sem precisar de peso:

| Socket | O que encaixa |
|---|---|
| `Socket_Head` | chapéus, cabelos, óculos, fones |
| `Socket_Back` | mochilas, capas |
| `Socket_Chest` | emblemas, peitorais |
| `Socket_HandRight` / `Socket_HandLeft` | as **4 armas oficiais** |

Encaixam direto em qualquer skin, sem mexer em pesos nem em animações.

### Camada 3 — Roupas e peças com skinning, no mesmo esqueleto

- Casacos, calças, armaduras ou trajes volumosos, **construídos sobre a mesma base** e **vinculados aos mesmos ossos e pesos** (transferir os pesos da base pra roupa, por exemplo com Data Transfer).
- Herdam automaticamente **100% das animações**, sem precisar animar nada por skin.
- Cuidar do clipping com o corpo (deixar a roupa um pouco pra fora da base) e do custo em triângulos.

### Como pensar numa skin nova

1. O que dá pra resolver só com textura? → Camada 1.
2. O que é peça rígida? → Camada 2, no socket certo.
3. O que tem volume e precisa dobrar junto com o corpo? → Camada 3, com os pesos da base.
4. Nada disso deve exigir um esqueleto ou animações novos.

---

## 5. Mapa completo das animações (5 categorias) + regras do jogo

As pranchas aprovadas são a referência visual de cada pose. Os nomes abaixo são os nomes de clipe sugeridos.

### 5.1 Locomoção base — `pranchas/03-locomocao-v2-crouch65.jpg`

| Clipe | Regra |
|---|---|
| `idle` | parado, respirando |
| `walk` | calibrado pra velocidade real do jogo, **`SPEED = 6.8 m/s`**. **Não existe sprint/corrida** e a velocidade de andar não muda |
| `crouch_idle` | **`CROUCH.scale = 0.65`**, hitbox de **1,30 m**; o topo da cabeça precisa ficar em **~1,24–1,30 m** pra ele se proteger atrás das caixas padrão de **1,2–1,4 m** do mapa |
| `crouch_walk` | andando agachado (ver também `pranchas/05-armas-e-andar-agachado.jpg`) |
| `jump` | pulo |

> **Observação do teste 3D do agachamento:** como as pernas são curtas e a cabeça é grande, dobrando só os joelhos, com a cabeça erguida, ele desce só até **~1,57 m**. Pra chegar nos ~1,25–1,30 m, a animação precisa combinar esse agachamento com **mais inclinação do tronco pra frente** e/ou um **leve squash vertical no quadril**.

A prancha de locomoção também mostra o **andar de lado (strafe)**, que vale considerar junto.

### 5.2 Armas e combate, em pé e agachado — `pranchas/04-armas-em-pe.jpg` e `pranchas/05-armas-e-andar-agachado.jpg`

- Para cada uma das **4 armas oficiais (`fuzil`, `pistola`, `faca`, `sniper`)**: empunhadura/idle com arma, mira, recuo do tiro e recarga, **em pé e agachado**.
- Pistolinha, fuzil e sniper são com **2 mãos**; a faca é **1 mão + guarda**.
- **Regra absoluta: manter as 4 armas 100% intocadas.** Nunca alterar a malha, a proporção ou o tamanho delas. O ajuste é sempre no boneco: o foco é **envolver os dois braços naturalmente** na arma e na mira.

### 5.3 Reações e estado — `pranchas/06-reacoes-e-emotes.jpg`

- `hit` — tomando dano
- `death` — nocauteado
- `victory` — comemorando

### 5.4 Social / emotes — `pranchas/06-reacoes-e-emotes.jpg`

- `dance` — dançando
- `wave` — acenando
- `sing` — cantando

### 5.5 Expressões faciais (UV) — `pranchas/02-expressoes-faciais.jpg`

- neutro, mirando/bravo, surpreso, cantando, comemorando, dano.
- Feitas por troca de textura (Camada 1), combinadas com as animações acima (ex.: `sing` com o rosto cantando).

### 1ª pessoa é separada

As **mãos de 1ª pessoa** (viewmodel preso na câmera, junto com a arma) são **totalmente separadas** desse boneco de 3ª pessoa e **ficam intocadas**. Se um dia quiserem deixar essas mãos com a mesma cara de vinil, isso é um trabalho à parte.

---

## 6. Pranchas incluídas + como testar na branch

Pasta `pranchas/`:

| Arquivo | Conteúdo |
|---|---|
| `01-turnaround-base-v2.jpg` | Turnaround 2D aprovado da base v2, sem roupa (Frente, 3/4, Perfil, Costas) |
| `02-expressoes-faciais.jpg` | Expressões: Surpreso, Cantando, Comemorando |
| `03-locomocao-v2-crouch65.jpg` | Idle, walk, strafe, agachado (crouch) e pulo |
| `04-armas-em-pe.jpg` | Pistolinha, Fuzil, Sniper e Faca em pé |
| `05-armas-e-andar-agachado.jpg` | Andar agachado + as 4 armas agachado |
| `06-reacoes-e-emotes.jpg` | Hit, death, victory, dance, wave, sing |
| `07-comparacao-triangulos-lod.png` | Comparação 21.554 / 10.000 / 7.000 / 5.000 tris, corpo inteiro + close |
| `08-teste-dobras-rig-7k.png` | Teste de dobras do rig de 7k (5 poses) |

### Branch de teste

- **Repositório:** fork `rramosjoao/docao-shooter`
- **Branch:** `feat/docao-vinil-handoff`, criada a partir de `cursor/boneco-vinil-rig-d490` (a branch do vinil no Quartel e no Pistoleiro da Pocilga).
- **Pasta:** `assets/docao-vinil-handoff/`, com este guia, `glb/` e `pranchas/`. É só material de teste: **nenhum arquivo do jogo foi alterado** nessa branch.
- Link: https://github.com/rramosjoao/docao-shooter/tree/feat/docao-vinil-handoff/assets/docao-vinil-handoff

### Como rodar

```bash
git clone https://github.com/rramosjoao/docao-shooter.git
cd docao-shooter
git checkout feat/docao-vinil-handoff
# sirva a pasta por um servidor estático local, por exemplo:
python3 -m http.server 8124
```

- Abra o jogo com **`?boneco=vinil`** na URL. No **Pistoleiro da Pocilga**, ele já entra em 3ª pessoa; **V** alterna 1ª/3ª pessoa e **K** troca a skin. No **Quartel**, **K** troca a skin.
- O Quartel online local precisa do servidor local (`&server=ws://127.0.0.1:...`, conforme o README do projeto).
- Sem `?boneco=vinil`, o jogo é o oficial, sem nenhuma mudança.
- Os GLBs da base v2 **ainda não estão ligados ao jogo**: estão na pasta pra abrir no Blender, no Mixamo ou num visualizador de glTF e testar rig e deformação.

### Próximos passos sugeridos

1. Testar os 4 GLBs (e o 7k rigado) no Mixamo ou num rig próprio e decidir a contagem de triângulos final junto com o ajuste de pesos.
2. Fechar o rig e os pesos (axila, virilha, agachamento).
3. Produzir as animações da seção 5 seguindo as pranchas.
4. Montar as expressões por textura e as primeiras skins nas 3 camadas.
5. Integrar no jogo, sempre atrás de `?boneco=vinil`.
