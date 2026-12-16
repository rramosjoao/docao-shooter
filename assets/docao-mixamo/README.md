# Docão vinil — rig Mixamo + animações

- `docao-vinil-anim.glb`: rig do Mixamo com 8 clipes, para three.js (GLTFLoader).
- `docao-cm.fbx`: rig baixado do Mixamo (with skin), modelo enviado com 180 unidades = 180 cm.
- `merge_anims.py`: script Blender que junta o rig + FBX "Without Skin" do Mixamo num GLB só.

## Modelo
- 1 skinned mesh (`Docao`), 13.984 triângulos, textura 1024x1024 embutida.
- 25 bones, nomes sem o `:` (`mixamorigHips`...), porque o three.js remove `:` dos nomes.
- Pose de descanso: A-pose. Escala: 1,8 m de altura, Y-up, pés em Y=0. Frente em +Z.
- Root motion horizontal travado no valor do primeiro frame de cada clipe (in place); o bob vertical dos quadris foi mantido.

Bones: mixamorigHips, mixamorigSpine, mixamorigSpine1, mixamorigSpine2, mixamorigNeck, mixamorigHead, mixamorigHeadTop_End, mixamorigLeftShoulder, mixamorigLeftArm, mixamorigLeftForeArm, mixamorigLeftHand, mixamorigRightShoulder, mixamorigRightArm, mixamorigRightForeArm, mixamorigRightHand, mixamorigLeftUpLeg, mixamorigLeftLeg, mixamorigLeftFoot, mixamorigLeftToeBase, mixamorigLeftToe_End, mixamorigRightUpLeg, mixamorigRightLeg, mixamorigRightFoot, mixamorigRightToeBase, mixamorigRightToe_End.

## Clipes (30 fps)

| clipe | origem Mixamo | frames (keys) | duração (s) |
|---|---|---|---|
| idle | Breathing Idle | 299 | 9,93 |
| walk | Walking (In Place) | 38 | 1,23 |
| run | Running (In Place) | 22 | 0,70 |
| pistol_idle | Pistol Idle | 41 | 1,33 |
| pistol_walk | Pistol Walk (In Place) | 25 | 0,80 |
| shoot | Shooting Gun | 160 | 5,30 |
| reload | Reloading (rifle reload standing, In Place; não existe pistol reload no Mixamo) | 100 | 3,30 |
| dance | Hip Hop Dancing | 410 | 13,63 |

Obs.: as keys começam em t=1/30 s (frame 1 do Blender), então `clip.duration` no three.js mostra o tempo da última key (ex.: walk 1,27 s).

## Reproduzir
```
blender -b -P merge_anims.py -- --rig docao-cm.fbx --anims <pasta com os FBX Without Skin> --out docao-vinil-anim.glb
```
