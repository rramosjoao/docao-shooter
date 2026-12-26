// ============================================================
//  SKYLINE — HELIPONTO (Fatia oeste do Skyline / Black Ops 6)
//  Fonte de verdade: /workspace/docao-skyline/skyline_decalque_v3.json + frames f0000–f0016.
//  Coordenadas v3 deslocadas por DX = +27.5 m, DZ = +1.5 m para centrar a fatia em (0, 0).
//  Escopo estrito:
//    - Térreo: Heliponto circular, Esplanada, Bloco Noroeste, Floreira NW, Muro Central com
//      painel de azulejo, Túnel Térreo sob o Patamar Oeste, Terraço/Bar sul com colunata.
//    - Escadas: Escada Heliponto Norte e Escada Heliponto Sul (ambas sobem Leste +X ao 1º andar, y = 3,6 m).
//    - 1º Andar (y = 3,6 m): Patamar Oeste contínuo sobre o túnel (porta dupla cinza + ciprestes, f0014–f0016),
//      chegada da Escada Sul / Varanda Sul (patamar_heliponto_sul — menos confirmada na v3),
//      fachada externa oeste do Escritório (sem interior), torre/moldura NO e viga pergolada alta.
//  Geometria 1:1 não-ortogonal (disco circular do heliponto, faixas amarelas curvas, canto
//  arredondado do Bloco NO, degraus + guarda-corpos inclinados, mosaico, porta dupla, ciprestes
//  e mãos-francesas diagonais da viga alta) vive nos dois GLBs leves montados via map.models.
// ============================================================

export function addSkylineHeliponto(MAPS, { B, R, fin }) {
  const DX = 27.5;
  const DZ = 1.5;
  const mx = (x) => +(x + DX).toFixed(2);
  const mz = (z) => +(z + DZ).toFixed(2);

  const boxes = [];
  const addBox = (x0, z0, x1, z1, h, c, y0 = 0) => {
    const o = B(mx(x0), mz(z0), mx(x1), mz(z1), h, c, y0);
    boxes.push(o);
    return o;
  };
  const addHide = (x0, z0, x1, z1, h, y0 = 0) => {
    const o = B(mx(x0), mz(z0), mx(x1), mz(z1), h, '#000000', y0);
    o.hide = true;
    boxes.push(o);
    return o;
  };
  const addGlass = (x0, z0, x1, z1, h, c = '#b9cbd9', y0 = 0, oVal = 0.42) => {
    const o = B(mx(x0), mz(z0), mx(x1), mz(z1), h, c, y0);
    o.glass = { o: oVal };
    boxes.push(o);
    return o;
  };
  const addRampHide = (x0, z0, x1, z1, y0, y1, axis, dir) => {
    const o = R(mx(x0), mz(z0), mx(x1), mz(z1), y0, y1, axis, dir, '#9b9388');
    o.hide = true;
    boxes.push(o);
    return o;
  };

  // Paleta arquitetônica Skyline (fim de tarde quente)
  const CREAM = '#ddd7cd';      // estuque claro principal (fachada / colunata / viga alta)
  const CREAM_SH = '#cfc8bc';   // tom secundário sombreado
  const TAUPE = '#8a6f5b';      // friso / mureta quente do muro central e patamar oeste
  const STONE = '#7b7369';      // pedra rústica do muro central e floreira NW
  const DARK_INT = '#2c2f36';   // fundo escuro do túnel térreo e fechamento da fatia
  const SLAB = '#73706b';       // piso de pedra do 1º andar (patamar oeste e varanda sul)
  const WHITE = '#e6e1d8';      // molduras brancas do terraço/bar e floreiras sul
  const BRASS = '#bfa060';      // corrimão metálico das muretas

  const F1 = 3.6; // cota do piso do 1º andar (pé-direito 3,2 m no túnel + laje 0,4 m)

  // ---------- 1) BLOCO NOROESTE (bloco_noroeste: x=-34.71..-28.93, z=9.43..15.14) ----------
  // Visual com canto arredondado no GLB; colisão sólida aqui
  addHide(-34.71, 9.43, -28.93, 15.14, 3.5);

  // ---------- 2) FLOREIRA HELIPONTO (floreira_heliponto: x=-25.71..-23.29, z=9.21..11.64) ----------
  addBox(-25.71, 9.21, -23.29, 11.64, 0.65, STONE);
  addBox(-25.76, 9.16, -23.24, 11.69, 0.08, CREAM_SH, 0.65);
  // Colisão do tronco/copa da conífera na floreira
  addHide(-24.95, 9.95, -24.05, 10.90, 2.8, 0.65);

  // ---------- 3) ESCADA HELIPONTO NORTE (escada_heliponto_norte: x=-27.79..-24.43, z=3.79..7.00, y=0..3.6) ----------
  // Degraus e guarda-corpos inclinados no GLB; rampa lisa invisível garante subida 100% fluida
  addRampHide(-28.45, 4.03, -23.95, 6.76, 0, F1, 'x', 1);
  // Colisão das laterais da escada (impede cair pros lados enquanto sobe)
  addRampHide(-27.90, 3.79, -24.43, 4.03, 1.05, F1 + 1.05, 'x', 1);
  addRampHide(-27.90, 6.76, -24.43, 7.00, 1.05, F1 + 1.05, 'x', 1);

  // ---------- 4) MURO CENTRAL COM PAINEL DE AZULEJO (base_patamar_heliponto_norte: x=-24.43..-19.79, z=-2.00..3.79) ----------
  // Núcleo sólido que sustenta o Patamar Oeste; mosaico 6x6 e relevo de pedra na face oeste vêm do GLB
  addBox(-24.43, -2.00, -19.79, 3.79, F1, STONE);
  // Friso superior de concreto bege-taupe (alinhado com a mureta do patamar oeste, y=3.6..4.65)
  addBox(-24.50, -2.00, -24.18, 3.79, 1.05, TAUPE, F1);
  addBox(-24.52, -2.00, -24.16, 3.79, 0.06, BRASS, F1 + 1.05);

  // ---------- 5) TÚNEL TÉRREO (tunel_terreo_heliponto: x=-24.43..-19.79, z=-5.71..-2.00, vão livre y=0..3.2) ----------
  // Parede sul do túnel (sustenta a laje oeste/sul e separa o túnel da Escada Sul)
  addBox(-21.20, -5.95, -19.79, -5.71, 3.2, CREAM_SH);
  // Fechamento leste do túnel (fim desta fatia; interior do térreo não faz parte do escopo)
  addBox(-19.79, -5.71, -19.35, -2.00, 3.2, DARK_INT);
  // Laje de teto do túnel = piso contínuo do Patamar Oeste sobre o túnel (y=3.2..3.6)
  addBox(-24.43, -5.71, -19.79, -2.00, 0.40, SLAB, 3.20);

  // ---------- 6) ESCADA HELIPONTO SUL (escada_heliponto_sul: x=-20.93..-16.36, z=-8.86..-5.71, y=0..3.6) ----------
  addRampHide(-20.93, -8.62, -16.36, -5.95, 0, F1, 'x', 1);
  addRampHide(-21.05, -8.86, -16.36, -8.62, 1.05, F1 + 1.05, 'x', 1);
  addRampHide(-21.05, -5.95, -16.36, -5.71, 1.05, F1 + 1.05, 'x', 1);

  // ---------- 7) PATAMAR OESTE CONTÍNUO (1º ANDAR, y=3.6: x=-24.43..-19.79, z=-5.71..7.00) ----------
  // Piso contínuo na chegada da Escada Norte (z=3.79..7.00), recuado 0,48 m na colisão pro topo da rampa encaixar sem degrau
  addBox(-23.95, 3.79, -19.79, 7.00, 0.40, SLAB, 3.20);
  addBox(-24.43, 3.79, -23.95, 7.00, 0.30, SLAB, 2.90);
  // Acabamento fino de piso sobre base_patamar_heliponto_norte
  addBox(-24.18, -2.00, -19.79, 3.79, 0.04, SLAB, F1 - 0.02);
  // Mureta oeste sobre o túnel (continua a mureta taupe até z=-5.71, com corrimão de latão, f0015)
  addBox(-24.43, -5.71, -24.18, -2.00, 1.05, TAUPE, F1);
  addBox(-24.45, -5.71, -24.16, -2.00, 0.06, BRASS, F1 + 1.05);
  // Mureta norte na chegada da Escada Norte (z=7.00)
  addBox(-24.43, 6.76, -19.79, 7.00, 1.05, TAUPE, F1);
  addBox(-24.45, 6.74, -19.79, 7.02, 0.06, BRASS, F1 + 1.05);
  // Mureta sul do patamar oeste (entre x=-24.43 e -20.93, fechando a beirada sobre o túnel)
  addBox(-24.43, -5.71, -20.93, -5.47, 1.05, TAUPE, F1);
  addBox(-24.43, -5.73, -20.93, -5.45, 0.06, BRASS, F1 + 1.05);
  // Colisão dos dois vasos de cipreste ao lado da porta dupla cinza (f0014–f0016)
  addHide(-20.85, 4.05, -20.05, 4.85, 3.0, F1);
  addHide(-20.85, -0.85, -20.05, -0.05, 3.0, F1);

  // ---------- 8) LIGAÇÃO 1º ANDAR + VARANDA SUL (patamar_heliponto_sul — chegada da Escada Sul, menos confirmada na v3) ----------
  // Ponte/passagem de 1º andar ligando patamar_oeste_continuo (x=-19.79) à Varanda Sul (x=-16.36) ao longo de z=-5.71..-3.0
  addBox(-19.79, -5.71, -13.00, -3.00, 0.40, SLAB, 3.20);
  // Piso da Varanda Sul (patamar_heliponto_sul: x=-16.36..-9.86, z=-12.93..-5.71, y=3.6)
  addBox(-16.36, -12.93, -9.86, -5.71, 0.40, SLAB, 3.20);
  // Pilares de sustentação da Varanda Sul no térreo (alinhados ao terraço sul)
  addBox(-16.36, -12.93, -15.86, -12.43, 3.20, CREAM);
  addBox(-10.36, -12.93, -9.86, -12.43, 3.20, CREAM);
  addBox(-10.36, -6.21, -9.86, -5.71, 3.20, CREAM);
  // Muretas perimetrais da Varanda Sul (1º andar)
  addBox(-16.36, -12.93, -9.86, -12.69, 1.05, CREAM, F1);
  addBox(-10.10, -12.93, -9.86, -5.71, 1.05, CREAM, F1);
  addBox(-16.36, -12.93, -16.12, -8.86, 1.05, CREAM, F1);
  // Fechamento norte da Varanda Sul apenas a leste da passagem (deixa vão livre de 3,36 m ligando ao Patamar Oeste)
  addBox(-13.00, -5.95, -9.86, -5.71, 3.60, CREAM_SH, F1);
  // Parede sul do fechamento do Escritório sobre a ponte (x=-16.36..-13.00, z=-3.00..-2.55)
  addBox(-16.36, -3.00, -13.00, -2.55, 3.80, CREAM, F1);
  addBox(-13.24, -5.71, -13.00, -2.55, 3.80, CREAM_SH, F1);

  // ---------- 9) FACHADA EXTERNA OESTE DO ESCRITÓRIO + TORRE/MOLDURA NO + VIGA ALTA (f0000) ----------
  // Fachada oeste principal do prédio (x=-19.79..-19.29, fecha a fatia sem construir o interior do Escritório)
  // Trecho sul/central atrás do Patamar Oeste (z=-3.00..7.00, y=0..7.4) — porta dupla cinza montada no GLB em z=0.6..3.4
  addBox(-19.79, -3.00, -19.25, 7.00, 7.40, CREAM);
  // Trecho norte da fachada com a grande janela retangular alta (z=7.00..15.29, f0000 esquerda)
  addBox(-19.79, 7.00, -19.25, 15.29, 4.45, CREAM);          // abaixo da janela (térreo + peitoril)
  addBox(-19.79, 7.00, -19.25, 8.60, 2.95, CREAM, 4.45);     // pilar sul da janela
  addBox(-19.79, 12.60, -19.25, 15.29, 2.95, CREAM, 4.45);   // pilar norte da janela
  addBox(-19.79, 8.60, -19.25, 12.60, 0.70, CREAM, 6.70);    // verga acima da janela
  addGlass(-19.65, 8.60, -19.45, 12.60, 2.25, '#8fa7bc', 4.45, 0.55); // grande vidraça escura
  // Platibanda/cobertura rasa do prédio para fechar a silhueta contra o céu
  addBox(-19.79, -3.00, -15.50, 15.29, 0.35, CREAM_SH, 7.40);
  // Parede sul da fachada do Escritório sobre a passagem do 1º andar (x=-19.79..-16.36, z=-3.00..-2.55)
  addBox(-19.79, -3.00, -16.36, -2.55, 3.80, CREAM, F1);

  // Torre / moldura retangular aberta de concreto à esquerda do prédio (f0000 canto superior esquerdo!)
  addBox(-21.00, 14.35, -19.79, 15.45, 9.60, CREAM);         // pilar vertical oeste da moldura
  addBox(-21.00, 12.20, -19.79, 15.45, 0.65, CREAM, 8.95);   // viga horizontal do topo da moldura
  addBox(-21.00, 12.20, -19.79, 12.95, 1.55, CREAM, 7.40);   // retorno até o telhado do prédio

  // Viga horizontal alta icônica do Skyline (pergolado suspenso cruzando o céu no topo do frame f0000!)
  // Corre de norte (z=+7.8) até sul (z=-17.5) em x=-26.1..-25.4, y=8.35..8.95 (mãos-francesas diagonais no GLB!)
  addBox(-26.15, -17.50, -25.45, 7.80, 0.60, CREAM, 8.35);
  // Travessa norte ligando a ponta norte da viga ao prédio
  addBox(-26.15, 7.25, -19.79, 7.80, 0.60, CREAM, 8.35);

  // ---------- 10) TERRAÇO / BAR SUL + COLUNATA BRANCA (f0000 direita, v3: x=-27.86..-14.0, z=-17.57..-8.86) ----------
  // Coberturas exatas da v3:
  // cobertura_terraco_l (balcão/churrasqueira externa: x=-22.00..-18.50, z=-12.64..-11.07)
  addBox(-22.00, -12.64, -18.50, -11.07, 1.05, WHITE);
  // cobertura_terraco_sq (base/floreira: x=-23.07..-22.29, z=-13.07..-12.29)
  addBox(-23.07, -13.07, -22.29, -12.29, 0.90, WHITE);
  // floreira_terraco_s1 & s2 (floreiras brancas na borda sul)
  addBox(-21.79, -17.57, -19.86, -16.43, 0.72, WHITE);
  addBox(-16.71, -17.57, -14.07, -16.93, 0.72, WHITE);

  // Colunata branca moderna do Terraço Sul (alinhada ao perímetro oeste/sul do terraço, f0000 direita)
  const colZ = [-17.40, -14.20, -11.00, -8.10];
  for (const cz of colZ) {
    addBox(-27.86, cz - 0.35, -27.20, cz + 0.35, 3.60, WHITE);
  }
  // Viga horizontal principal da colunata (y=3.6..4.35)
  addBox(-27.86, -17.57, -27.15, -7.75, 0.75, WHITE, 3.60);
  // Colunas sul da colunata seguindo para leste (z=-17.57)
  for (const cx of [-24.50, -21.00, -17.50, -14.30]) {
    addBox(cx - 0.35, -17.57, cx + 0.35, -16.95, 3.60, WHITE);
  }
  addBox(-27.86, -17.57, -14.00, -16.95, 0.75, WHITE, 3.60);
  // Galeria/pergolado superior branco saindo da colunata rumo à viga alta (f0000 direita)
  addBox(-26.20, -17.57, -25.55, -16.95, 4.00, CREAM, 4.35);
  addBox(-22.50, -17.57, -21.95, -16.95, 4.00, CREAM, 4.35);
  addBox(-18.50, -17.57, -17.95, -16.95, 4.00, CREAM, 4.35);
  addBox(-26.20, -17.57, -14.00, -16.95, 0.55, CREAM, 6.20);
  addBox(-26.20, -17.57, -14.00, -16.95, 0.55, CREAM, 8.35);

  // Guarda-corpo baixo branco + vidro ao longo do Terraço Sul e Esplanada Norte (f0000 esquerda e direita)
  addBox(-27.86, -17.57, -27.55, -7.75, 0.52, WHITE);
  addGlass(-27.78, -17.50, -27.64, -7.85, 0.58, '#c8d6e2', 0.52, 0.38);
  addBox(-27.86, -17.57, -14.00, -17.30, 0.52, WHITE);
  addGlass(-27.80, -17.50, -14.05, -17.36, 0.58, '#c8d6e2', 0.52, 0.38);
  // Guarda-corpo de vidro na borda norte da Esplanada (entre Bloco NO e prédio)
  addBox(-28.93, 14.95, -19.79, 15.22, 0.32, WHITE);
  addGlass(-28.93, 15.02, -19.79, 15.16, 0.78, '#c8d6e2', 0.32, 0.35);

  // ---------- 11) CONTENÇÃO INVISÍVEL NA BORDA DO ROOFTOP E FIM LESTE DA FATIA ----------
  // Mantém o céu aberto 100% visível enquanto impede o jogador de sair da área construída
  // Borda oeste do círculo do heliponto (poligonal invisível acompanhando r=5.82m)
  addHide(-45.10, -5.00, -44.65, 2.00, 3.0);
  addHide(-44.65, -7.60, -34.86, -7.25, 3.0);
  addHide(-44.65, 4.10, -34.86, 4.45, 3.0);
  addHide(-35.20, 4.25, -34.86, 9.43, 3.0);
  addHide(-35.20, -7.71, -34.86, -5.64, 3.0);
  addHide(-34.86, -8.00, -27.86, -7.65, 3.0);
  // Limite leste do terraço sul (fim da fatia no térreo)
  addHide(-14.05, -17.57, -13.70, -8.86, 3.4);

  const built = fin(boxes);

  MAPS.push({
    id: 'skyline-heliponto',
    name: 'Skyline · Heliponto',
    desc: 'Fatia do Heliponto do Skyline (BO6): heliponto circular, duas escadas ao 1º andar, muro central, túnel térreo, patamar oeste e chegada sul.',
    size: [20, 18],
    heavy: true, // fora do rodízio aleatório; selecionável direto no seletor de mapas
    mergeModelParts: true, // mescla partes de cada GLB em 1 InstancedMesh (leve no Safari do Mac)
    wallH: 0.1,
    wallColor: ['#cfd6de', '#cfd6de'],
    fall: { y: -12, openNorth: true, openSouth: true, openWest: true, openEast: true },
    palette: {
      // Céu de fim de tarde (golden hour) compatível com f0000
      sky: '#8fa5c0',
      fog: ['#d9b89c', 55, 165],
      hemi: ['#ffe2c2', '#4c576b', 1.45],
      sun: ['#ffd39e', 2.25],
      ground: '#3a3f47',
      tiles: null,
      clouds: true,
    },
    models: [
      { src: './assets/maps/skyline-heliponto/heliponto-floor.glb', x: 0, y: 0, z: 0, scale: 1, rot: 0, edges: false, shadow: false },
      { src: './assets/maps/skyline-heliponto/heliponto-arch.glb', x: 0, y: 0, z: 0, scale: 1, rot: 0, edges: true, shadow: true },
    ],
    ...built,
    props: [],
    spawns: [
      [mx(-39.0), mz(-1.57), 0],   // 0: Spawn exato no Heliponto olhando Leste (f0000)
      [mx(-32.0), mz(3.0), 0],     // 1: Esplanada norte
      [mx(-31.0), mz(-4.0), 0],    // 2: Esplanada sul
      [mx(-24.5), mz(-13.5), 0],   // 3: Terraço / Bar sul
      [mx(-22.0), mz(2.0), F1],    // 4: Patamar Oeste (1º andar, frente à porta dupla)
      [mx(-13.5), mz(-9.5), F1],   // 5: Varanda Sul (1º andar, chegada da Escada Sul)
    ],
    pickups: [],
    showcase: [mx(-39.0), 0, mz(-1.57)],
    // Câmera inicial / miniatura exatamente na vista do frame f0000 (Heliponto olhando Leste +X)
    view: [mx(-39.0), 1.6, mz(-1.57), -Math.PI / 2, 0.03],
    test: {
      stairs: [
        [mx(-28.5), 0, mz(5.4), mx(-23.0), F1, mz(5.4)],
        [mx(-22.0), 0, mz(-7.3), mx(-15.0), F1, mz(-7.3)],
      ],
    },
  });
}
