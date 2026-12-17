# Mãos de vinil 1ª pessoa — Opção A (4 dedos cartoon + polegar)

Gera `../maos-vinil-fp.glb` (substitui a versão opção B de `fp-hands-b/`). As armas do jogo não foram mexidas: a pistola aqui é só um "fantasma" com as mesmas caixas do `main.js` pra encaixar a pegada.

## Reproduzir
```
python3 -m venv venv && ./venv/bin/pip install numpy scikit-image
./venv/bin/python gen_hands_a_sdf.py          # -> hands_a_sdf.npz (intermediário, não versionado)
blender -b --factory-startup -P build_fp_hands_a.py   # -> ../maos-vinil-fp.glb, maos-vinil-fp-bones.json, verify-a-*.jpg
```
`hands_a_def.py` tem toda a geometria (dedos, palma, punho) no espaço local do grupo `ps` da Pistolinha (three.js, Y pra cima, -Z pra frente) — o mesmo frame do commit 7334ecd.

## Malhas
- `MaoDireita`, `MaoEsquerda` (pele de vinil `#e49852`, rough 0.48), `MangaDireita`, `MangaEsquerda` (manga `#c52227`, rough 0.62, punho gordinho Ø~0,24).
- ~8,2k triângulos, ~240 KB, gltf-validator 0 erros / 0 avisos.

## Esqueleto `MaosVinilFP` (27 ossos)
```
Root
├─ ArmR → ForearmR → HandR → { Thumb1R→Thumb2R, Index1R→Index2R, Middle1R→Middle2R, Ring1R→Ring2R, Pinky1R→Pinky2R }
└─ ArmL → ForearmL → HandL → { Thumb1L→Thumb2L, Index1L→Index2L, Middle1L→Middle2L, Ring1L→Ring2L, Pinky1L→Pinky2L }
```
- Y local de cada osso aponta ao longo do osso (padrão Blender/glTF).
- **Dedos e polegar: rotação positiva no eixo X local fecha (curl)**, nos dois segmentos e nas duas mãos. Negativo abre. Z local = abrir/fechar lateral (spread).
- Arm/Forearm/Hand: +X dobra pro lado da palma (punho flexiona), Z = desvio lateral, Y = torção.
- Rest pose = pegada de duas mãos na Pistolinha fp: indicador direito na área do gatilho (embaixo da armação), médio/anelar/mindinho abraçando o cabo, polegar direito no lado esquerdo abaixo do ferrolho; mão esquerda abraça por baixo/frente com o polegar esquerdo apontando pra frente.
- `maos-vinil-fp-bones.json`: head/tail e eixos X/Y/Z de cada osso no espaço da pistola.
- Pesos: palma↔dedos com junta macia (~1 cm), dedo a dedo quase rígido (não puxa o vizinho), falange 1↔2 suavizada na junta, Arm→Forearm→Hand com transição larga na manga e no punho. Máx. 4 influências, normalizadas.

Valores de partida pra pose (graus, eixo X local): faca/fuzil fechado ~ +25..+35 nos dedos; mão aberta ~ -40..-55.
