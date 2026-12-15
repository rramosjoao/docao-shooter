// ============================================================
//  Quartel (QG do Docão) — PLACEHOLDER do mapa da vila (v1 do hub social).
//  O mapa de verdade vem da branch cursor/quartel-mapa (mesmo contrato). Este arquivo só existe pra
//  destravar o código do Quartel: praça + 9 zonas marcadas com caixas simples.
//  Contrato (o código do Quartel só lê isto):
//    QUARTEL_ID = 'quartel' (id do mapa em MAPS)
//    QUARTEL_ZONES = [{ id, label, kind, pos: [x, y, z], radius, facing }] (coreto, estande, x1, brecho, arsenal, mural, cantina, telao, embarque)
//    QUARTEL_SPAWNS = [{ pos: [x, y, z], yaw }]
//    QUARTEL_BOUNDS = { x0, z0, x1, z1 }
//    map.nonCombat = true (sem armas, sem dano), fora do sorteio/rodízio
//    malhas com nome 'quartel-telao-screen' e 'quartel-mural-board' (o cliente cria um painel se não achar)
//  1 un. = 1 m. O Docão é um porco (nunca javali); os bots são as Barriguinhas.
// ============================================================
export const QUARTEL_ID = 'quartel';
export const QUARTEL_BOUNDS = { x0: -30, z0: -30, x1: 30, z1: 30 };
export const QUARTEL_ZONES = [
  { id: 'coreto', label: 'Coreto', kind: 'social', pos: [0, 0, 0], radius: 4, facing: 0 },
  { id: 'estande', label: 'Estande de Tiro', kind: 'treino', pos: [-18, 0, -14], radius: 3.5, facing: Math.PI / 2 },
  { id: 'x1', label: 'Arena X1', kind: 'x1', pos: [18, 0, -14], radius: 3.5, facing: -Math.PI / 2 },
  { id: 'brecho', label: 'Brechó', kind: 'loja', pos: [-20, 0, 6], radius: 3, facing: Math.PI / 2 },
  { id: 'arsenal', label: 'Arsenal', kind: 'arsenal', pos: [-10, 0, 18], radius: 3, facing: Math.PI },
  { id: 'mural', label: 'Mural do Passe', kind: 'passe', pos: [8, 0, -6], radius: 2.8, facing: 0 },
  { id: 'cantina', label: 'Cantina', kind: 'cantina', pos: [20, 0, 6], radius: 3.5, facing: -Math.PI / 2 },
  { id: 'telao', label: 'Telão', kind: 'ranking', pos: [0, 0, -20], radius: 5, facing: 0 },
  { id: 'embarque', label: 'Embarque', kind: 'embarque', pos: [10, 0, 22], radius: 4, facing: Math.PI },
];
export const QUARTEL_SPAWNS = [
  { pos: [-3, 0, 8], yaw: 0 }, { pos: [3, 0, 8], yaw: 0 }, { pos: [0, 0, 11], yaw: 0 },
  { pos: [-5, 0, 12], yaw: 0 }, { pos: [5, 0, 12], yaw: 0 }, { pos: [0, 0, 6], yaw: 0 },
];
// placeholder simples: uma barraquinha por zona (paredes atrás, balcão na frente)
export function addQuartel(MAPS, kit) {
  const { B, fin, DAY } = kit;
  const boxes = [];
  const C = { wood: '#8b5a2b', wood2: '#5c3a1e', roof: '#c0392b', stone: '#a8a29a', cream: '#f0e0c0', path: '#c8b48a', green: '#5f7f3a' };
  // coreto: base redonda-quadrada + 4 postes + telhado
  boxes.push(B(-3.5, -3.5, 3.5, 3.5, 0.4, C.stone));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxes.push(B(sx * 3 - 0.2, sz * 3 - 0.2, sx * 3 + 0.2, sz * 3 + 0.2, 3.2, C.wood2, 0.4));
  boxes.push(B(-3.8, -3.8, 3.8, 3.8, 0.35, C.roof, 3.6));
  for (const z of QUARTEL_ZONES) {
    if (z.id === 'coreto') continue;
    const [x, , zz] = z.pos;
    if (z.id === 'telao') { boxes.push(B(x - 6, zz - 2.6, x + 6, zz - 2.2, 5.5, C.wood2), B(x - 0.3, zz - 2.2, x + 0.3, zz - 1.6, 1.2, C.wood)); continue; }
    if (z.id === 'embarque') { boxes.push(B(x - 4.4, zz + 2.2, x - 3.6, zz + 3, 4, C.wood2), B(x + 3.6, zz + 2.2, x + 4.4, zz + 3, 4, C.wood2), B(x - 4.4, zz + 2.2, x + 4.4, zz + 3, 0.6, C.roof, 4)); continue; }
    // barraca: parede dos fundos virada pra praça
    const dx = Math.sign(-x) || 0, dz = Math.sign(-zz) || 0;
    if (Math.abs(x) > Math.abs(zz)) { const bx = x - dx * 2.6; boxes.push(B(bx - 0.25, zz - 2.5, bx + 0.25, zz + 2.5, 3, C.wood), B(bx - 0.25, zz - 2.7, bx + dx * 1.6, zz + 2.7, 0.3, C.roof, 3)); boxes.push(B(x - 0.5, zz - 1.5, x + 0.5, zz + 1.5, 1, C.cream)); }
    else { const bz = zz - dz * 2.6; boxes.push(B(x - 2.5, bz - 0.25, x + 2.5, bz + 0.25, 3, C.wood), B(x - 2.7, bz - 0.25, x + 2.7, bz + dz * 1.6, 0.3, C.roof, 3)); boxes.push(B(x - 1.5, zz - 0.5, x + 1.5, zz + 0.5, 1, C.cream)); }
  }
  // cerquinha de canteiros (pra ter onde esbarrar)
  boxes.push(B(-14, -4, -12, 4, 0.6, C.green), B(12, -4, 14, 4, 0.6, C.green), B(-4, 14, 4, 15, 0.6, C.green));
  MAPS.push({
    id: QUARTEL_ID, name: 'Quartel do Docão', desc: 'Hub social: a vila do Quartel. Sem armas, sem dano.',
    nonCombat: true, quartel: true, heavy: true, // fora do sorteio/rodízio
    size: [30, 30], wallH: 3, wallColor: ['#8b5a2b', '#5c3a1e'],
    palette: DAY({ sky: '#bfe3f2', fog: ['#bfe3f2', 60, 140], ground: '#7fa04a', tiles: ['#86a752', '#7a9a46', 60, 10] }),
    ...fin(boxes), props: [],
    spawns: QUARTEL_SPAWNS.map((s) => [s.pos[0], s.pos[2], s.pos[1]]),
    pickups: [], quartelZones: QUARTEL_ZONES,
    showcase: [0, 6, 0], view: [-16, 12, 22, -Math.PI * 0.2, -0.35],
  });
}
