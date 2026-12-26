// ============================================================
// Retro Soccer 3D — protótipo isolado de 1 jogador — LOW-POLY LIMPO
// ------------------------------------------------------------
// Objetivo: testar o teto do 3D real (Three.js) sem tocar no
// jogo atual. A criação do jogador (visual/articulação) fica
// separada da lógica de movimento deste protótipo, pensando em
// reaproveitar a mesma fábrica de jogador para os 22 depois:
// basta chamar criarJogador({ cores, numero }) para cada um e
// alimentar a pose com posição/direção/velocidade da simulação.
// ============================================================

import * as THREE from 'three';

// ---------------- Constantes da cena ----------------
const CAMPO = {
  comprimento: 46, // eixo X: gol da direita em +23
  largura: 30,     // eixo Z
  golX: 23,
  golLargura: 7.32,
  golAltura: 2.44
};
const RAIO_BOLA = 0.25;
const GRAVIDADE = 22;

// ---------------- Renderer / cena / luz ----------------
const canvas = document.getElementById('cena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b7e8);
scene.fog = new THREE.Fog(0x87b7e8, 70, 150);

const camera = new THREE.PerspectiveCamera(
  46,
  window.innerWidth / window.innerHeight,
  0.1,
  300
);
camera.position.set(0, 19, 30);

const luzAmbiente = new THREE.HemisphereLight(0xdff2ff, 0x2e6b34, 0.95);
scene.add(luzAmbiente);

const sol = new THREE.DirectionalLight(0xfff3d6, 2.4);
sol.position.set(-18, 30, 16);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
sol.shadow.camera.left = -34;
sol.shadow.camera.right = 34;
sol.shadow.camera.top = 26;
sol.shadow.camera.bottom = -26;
sol.shadow.camera.near = 1;
sol.shadow.camera.far = 90;
sol.shadow.bias = -0.0004;
scene.add(sol);

// Luz de preenchimento fria, sem sombra: abre as facetas do lado
// oposto ao sol sem estourar as cores chapadas.
const preenchimento = new THREE.DirectionalLight(0xbcd8ff, 0.55);
preenchimento.position.set(16, 12, -14);
scene.add(preenchimento);

// ---------------- Utilidades ----------------
function material(cor, opcoes) {
  return new THREE.MeshStandardMaterial(Object.assign({
    color: cor,
    roughness: 0.78,
    metalness: 0.02,
    flatShading: true
  }, opcoes || {}));
}

function caixa(largura, altura, profundidade, mat, x, y, z) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(largura, altura, profundidade),
    mat
  );
  mesh.position.set(x || 0, y || 0, z || 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function limitar(valor, min, max) {
  return Math.max(min, Math.min(max, valor));
}

function interpolar(a, b, t) {
  return a + (b - a) * t;
}

// Interpola o ângulo pelo caminho mais curto (virada suave).
function interpolarAngulo(atual, alvo, t) {
  let diferenca = (alvo - atual) % (Math.PI * 2);
  if (diferenca > Math.PI) diferenca -= Math.PI * 2;
  if (diferenca < -Math.PI) diferenca += Math.PI * 2;
  return atual + diferenca * t;
}

// Curva de animação por quadros-chave: [[tempo, valor], ...]
function curva(quadros, t) {
  if (t <= quadros[0][0]) return quadros[0][1];
  for (let i = 1; i < quadros.length; i++) {
    if (t <= quadros[i][0]) {
      const t0 = quadros[i - 1][0];
      const v0 = quadros[i - 1][1];
      const t1 = quadros[i][0];
      const v1 = quadros[i][1];
      const u = (t - t0) / Math.max(0.0001, t1 - t0);
      const suave = u * u * (3 - 2 * u);
      return interpolar(v0, v1, suave);
    }
  }
  return quadros[quadros.length - 1][1];
}

function texturaCanvas(largura, altura, desenhar) {
  const c = document.createElement('canvas');
  c.width = largura;
  c.height = altura;
  desenhar(c.getContext('2d'), largura, altura);
  const textura = new THREE.CanvasTexture(c);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 4;
  return textura;
}

// ---------------- Campo, gol e estádio ----------------
function criarCampo() {
  const grupo = new THREE.Group();

  // Gramado com faixas alternadas.
  const faixas = 12;
  const larguraFaixa = CAMPO.comprimento / faixas;
  for (let i = 0; i < faixas; i++) {
    const cor = i % 2 === 0 ? 0x3f9e43 : 0x35923b;
    const faixa = new THREE.Mesh(
      new THREE.PlaneGeometry(larguraFaixa, CAMPO.largura),
      material(cor, { roughness: 1, flatShading: false })
    );
    faixa.rotation.x = -Math.PI / 2;
    faixa.position.set(-CAMPO.comprimento / 2 + larguraFaixa * (i + 0.5), 0, 0);
    faixa.receiveShadow = true;
    grupo.add(faixa);
  }

  // Saia do gramado ao redor, para a câmera não ver o vazio.
  const entorno = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 110),
    material(0x2c7a33, { roughness: 1, flatShading: false })
  );
  entorno.rotation.x = -Math.PI / 2;
  entorno.position.y = -0.03;
  entorno.receiveShadow = true;
  grupo.add(entorno);

  // Linhas brancas: tiras finas um pouco acima do gramado.
  const matLinha = material(0xffffff, { roughness: 0.9, flatShading: false });
  function linha(x, z, comprimento, largura, rotacaoY) {
    const tira = new THREE.Mesh(new THREE.PlaneGeometry(comprimento, largura), matLinha);
    tira.rotation.x = -Math.PI / 2;
    tira.rotation.z = rotacaoY || 0;
    tira.position.set(x, 0.015, z);
    tira.receiveShadow = true;
    grupo.add(tira);
  }
  const meiaC = CAMPO.comprimento / 2;
  const meiaL = CAMPO.largura / 2;
  linha(0, -meiaL, CAMPO.comprimento, 0.18);
  linha(0, meiaL, CAMPO.comprimento, 0.18);
  linha(-meiaC, 0, CAMPO.largura, 0.18, Math.PI / 2);
  linha(meiaC, 0, CAMPO.largura, 0.18, Math.PI / 2);
  linha(0, 0, CAMPO.largura, 0.18, Math.PI / 2); // linha do meio

  const circulo = new THREE.Mesh(
    new THREE.RingGeometry(4.35, 4.55, 48),
    matLinha
  );
  circulo.rotation.x = -Math.PI / 2;
  circulo.position.y = 0.015;
  circulo.receiveShadow = true;
  grupo.add(circulo);

  // Áreas dos dois lados (o gol de verdade fica na direita).
  [-1, 1].forEach(function (lado) {
    const xGol = lado * meiaC;
    const xArea = xGol - lado * 8;
    linha(xArea, 0, 17, 0.18, Math.PI / 2);
    linha((xGol + xArea) / 2, -8.5, 8, 0.18);
    linha((xGol + xArea) / 2, 8.5, 8, 0.18);
    const xPequena = xGol - lado * 3.2;
    linha(xPequena, 0, 9, 0.18, Math.PI / 2);
    linha((xGol + xPequena) / 2, -4.5, 3.2, 0.18);
    linha((xGol + xPequena) / 2, 4.5, 3.2, 0.18);
  });

  grupo.add(criarGol(1));
  grupo.add(criarGol(-1));
  return grupo;
}

function criarGol(lado) {
  // lado = +1: gol na direita, boca virada para -X.
  const grupo = new THREE.Group();
  const x = lado * CAMPO.golX;
  const meia = CAMPO.golLargura / 2;
  const matTrave = material(0xffffff, { roughness: 0.35, flatShading: false });

  [-meia, meia].forEach(function (z) {
    const poste = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, CAMPO.golAltura, 12),
      matTrave
    );
    poste.position.set(x, CAMPO.golAltura / 2, z);
    poste.castShadow = true;
    grupo.add(poste);
  });

  const travessao = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, CAMPO.golLargura + 0.18, 12),
    matTrave
  );
  travessao.rotation.x = Math.PI / 2;
  travessao.position.set(x, CAMPO.golAltura, 0);
  travessao.castShadow = true;
  grupo.add(travessao);

  // Rede: textura quadriculada transparente.
  const texturaRede = texturaCanvas(128, 128, function (ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= w; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  });
  texturaRede.wrapS = THREE.RepeatWrapping;
  texturaRede.wrapT = THREE.RepeatWrapping;
  texturaRede.repeat.set(3, 2);
  const matRede = new THREE.MeshBasicMaterial({
    map: texturaRede,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  const fundo = new THREE.Mesh(
    new THREE.PlaneGeometry(CAMPO.golLargura, CAMPO.golAltura),
    matRede
  );
  fundo.rotation.y = Math.PI / 2;
  fundo.position.set(x + lado * 1.5, CAMPO.golAltura / 2, 0);
  grupo.add(fundo);

  const teto = new THREE.Mesh(new THREE.PlaneGeometry(1.5, CAMPO.golLargura), matRede);
  teto.rotation.x = -Math.PI / 2;
  teto.position.set(x + lado * 0.75, CAMPO.golAltura, 0);
  grupo.add(teto);

  [-meia, meia].forEach(function (z) {
    const lateral = new THREE.Mesh(new THREE.PlaneGeometry(1.5, CAMPO.golAltura), matRede);
    lateral.position.set(x + lado * 0.75, CAMPO.golAltura / 2, z);
    grupo.add(lateral);
  });

  return grupo;
}

function criarEstadio() {
  const grupo = new THREE.Group();

  const texturaTorcida = texturaCanvas(512, 128, function (ctx, w, h) {
    ctx.fillStyle = '#274b73';
    ctx.fillRect(0, 0, w, h);
    const cores = ['#ffd83d', '#ffffff', '#3fa7ff', '#ff6b6b', '#7ee08a', '#f2c9a0'];
    let semente = 42;
    function aleatorio() {
      semente = (semente * 1103515245 + 12345) % 2147483648;
      return semente / 2147483648;
    }
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = cores[Math.floor(aleatorio() * cores.length)];
      ctx.fillRect(aleatorio() * w, aleatorio() * h, 3, 4);
    }
  });
  texturaTorcida.wrapS = THREE.RepeatWrapping;
  texturaTorcida.repeat.set(4, 1);
  const matTorcida = new THREE.MeshStandardMaterial({
    map: texturaTorcida,
    roughness: 1
  });

  // Arquibancada em degraus no fundo (lado -Z) e nas pontas.
  for (let degrau = 0; degrau < 4; degrau++) {
    const altura = 1.6 + degrau * 1.5;
    const fundo = caixa(74, altura, 2.4, matTorcida, 0, altura / 2, -24 - degrau * 2.4);
    fundo.castShadow = false;
    grupo.add(fundo);
    [-1, 1].forEach(function (lado) {
      const ponta = caixa(2.4, altura, 44, matTorcida, lado * (31 + degrau * 2.4), altura / 2, 0);
      ponta.castShadow = false;
      grupo.add(ponta);
    });
  }

  // Placas de publicidade ao redor do campo.
  const texturaPlaca = texturaCanvas(1024, 96, function (ctx, w, h) {
    const faixas = [
      ['#0b3d91', '#ffffff', 'RETRO SOCCER 3D'],
      ['#ffdf3d', '#12300f', 'ESTILO 2'],
      ['#009739', '#ffffff', 'BRASIL'],
      ['#111111', '#ffdf3d', 'LOW-POLY LIMPO']
    ];
    const larguraFaixa = w / faixas.length;
    faixas.forEach(function (faixa, i) {
      ctx.fillStyle = faixa[0];
      ctx.fillRect(i * larguraFaixa, 0, larguraFaixa, h);
      ctx.fillStyle = faixa[1];
      ctx.font = '900 44px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(faixa[2], i * larguraFaixa + larguraFaixa / 2, h / 2 + 2);
    });
  });
  const matPlaca = new THREE.MeshStandardMaterial({ map: texturaPlaca, roughness: 0.8 });

  function placa(x, z, comprimento, rotacaoY) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(comprimento, 1.05, 0.18), matPlaca);
    mesh.position.set(x, 0.53, z);
    mesh.rotation.y = rotacaoY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grupo.add(mesh);
  }
  placa(0, -18.4, 52, 0);
  placa(0, 18.4, 52, Math.PI);
  placa(-27.5, 0, 36, Math.PI / 2);
  placa(27.5, 0, 36, -Math.PI / 2);

  // Refletores simples nos cantos.
  const matPoste = material(0x39424e, { roughness: 0.6 });
  const matLampada = new THREE.MeshStandardMaterial({
    color: 0xfff6c9,
    emissive: 0xffedb0,
    emissiveIntensity: 1.6
  });
  [[-29, -20], [29, -20], [-29, 20], [29, 20]].forEach(function (pos) {
    const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 11, 8), matPoste);
    poste.position.set(pos[0], 5.5, pos[1]);
    poste.castShadow = true;
    grupo.add(poste);
    const painel = caixa(2.2, 1.2, 0.25, matLampada, pos[0], 11.2, pos[1]);
    painel.lookAt(0, 1, 0);
    grupo.add(painel);
  });

  return grupo;
}

// ---------------- Fábrica de jogador LOW-POLY LIMPO ----------------
// Estilo 2 da folha de estilos escolhida pelo Rômulo: facetas
// grandes e bem desenhadas, flat shading de verdade (vértices não
// compartilhados), cores chapadas com variação sutil de tom por
// faceta (vertex colors), proporções atléticas adultas (~1,82 m,
// cabeça proporcional, sem barriga). Pouca geometria por jogador,
// pensando nos 22 depois. Não sabe nada de teclado/simulação:
// quem chama decide posição, direção e pose via aplicarPose().

// Material low-poly: cor chapada multiplicada pelo tom de cada
// faceta (atributo de cor da geometria).
function materialFacetado(cor, opcoes) {
  return new THREE.MeshStandardMaterial(Object.assign({
    color: cor,
    roughness: 0.85,
    metalness: 0.0,
    flatShading: true,
    vertexColors: true
  }, opcoes || {}));
}

// Tom determinístico por faceta: variação sutil e simétrica, para
// o modelo parecer desenhado (não ruído aleatório). `semente`
// separa as peças; `espelho` faz esquerda/direita casarem.
function tomFaceta(semente, indice, espelho) {
  let i = indice;
  if (espelho) i = Math.min(i, espelho - 1 - i);
  const v = Math.sin((semente * 37 + i * 17) * 12.9898) * 43758.5453;
  return 0.94 + (v - Math.floor(v)) * 0.11; // 0.94 .. 1.05
}

// Prepara uma geometria qualquer para o visual facetado:
// vértices não compartilhados, normais por face e cor por faceta.
function facetar(geo, semente) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const cores = new Float32Array(pos.count * 3);
  for (let f = 0; f < pos.count / 3; f++) {
    const tom = tomFaceta(semente || 1, f);
    for (let v = 0; v < 3; v++) {
      cores[(f * 3 + v) * 3] = tom;
      cores[(f * 3 + v) * 3 + 1] = tom;
      cores[(f * 3 + v) * 3 + 2] = tom;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return g;
}

function pecaFacetada(geo, mat, semente) {
  const mesh = new THREE.Mesh(facetar(geo, semente), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Volume facetado por anéis: cada entrada do perfil é
// [y, raioX, raioZ] (e opcionalmente centroZ). Seção elíptica de
// `lados` lados (6–10), com uma faceta plana centrada na frente
// (+Z) e outra nas costas — é onde o número da camisa mora.
// UV: u dá a volta (0,5 = frente, costura nas costas), v sobe
// pelo perfil. deformar(x, y, z, anel, angulo) ajusta vértices.
function volumeFacetado(perfil, opcoes) {
  const opts = Object.assign({
    lados: 8, semente: 1, fecharTopo: true, fecharBase: true,
    deformar: null
  }, opcoes || {});
  const lados = opts.lados;
  const yMin = perfil[0][0];
  const yMax = perfil[perfil.length - 1][0];

  function vertice(anel, lado) {
    const p = perfil[anel];
    const angulo = (lado / lados) * Math.PI * 2 + Math.PI / lados;
    let x = Math.sin(angulo) * p[1];
    let y = p[0];
    let z = Math.cos(angulo) * p[2] + (p[3] || 0);
    if (opts.deformar) {
      const d = opts.deformar(x, y, z, anel, angulo);
      x = d[0]; y = d[1]; z = d[2];
    }
    return {
      pos: [x, y, z],
      uv: [0.5 + lado / lados, (p[0] - yMin) / Math.max(0.0001, yMax - yMin)]
    };
  }

  const posicoes = [];
  const uvs = [];
  const cores = [];
  let faceta = 0;

  function triangulo(a, b, c, tom) {
    [a, b, c].forEach(function (v) {
      posicoes.push(v.pos[0], v.pos[1], v.pos[2]);
      uvs.push(v.uv[0], v.uv[1]);
      cores.push(tom, tom, tom);
    });
    faceta++;
  }

  // Paredes entre anéis vizinhos.
  for (let anel = 0; anel < perfil.length - 1; anel++) {
    for (let lado = 0; lado < lados; lado++) {
      const a = vertice(anel, lado);
      const b = vertice(anel, lado + 1);
      const c = vertice(anel + 1, lado + 1);
      const d = vertice(anel + 1, lado);
      // Tom espelhado: facetas simétricas ganham o mesmo tom.
      const tom = tomFaceta(opts.semente + anel * 3, lado, lados);
      triangulo(a, b, c, tom);
      triangulo(a, c, d, tom * 0.985);
    }
  }

  // Tampas em leque (topo e base), quando o perfil não fecha sozinho.
  function tampa(anel, paraCima) {
    const p = perfil[anel];
    const centro = {
      pos: [0, p[0], p[3] || 0],
      uv: [0.5, (p[0] - yMin) / Math.max(0.0001, yMax - yMin)]
    };
    for (let lado = 0; lado < lados; lado++) {
      const a = vertice(anel, lado);
      const b = vertice(anel, lado + 1);
      const tom = tomFaceta(opts.semente + 90, lado, lados);
      if (paraCima) triangulo(centro, a, b, tom);
      else triangulo(centro, b, a, tom);
    }
  }
  if (opts.fecharBase) tampa(0, false);
  if (opts.fecharTopo) tampa(perfil.length - 1, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  geo.computeVertexNormals();
  return geo;
}

function criarJogador(opcoes) {
  const cfg = Object.assign({
    camisa: '#ffd83d',
    detalhe: '#009739',
    calcao: '#1d4ed8',
    meia: '#ffffff',
    chuteira: '#f4f4f0',
    pele: '#c88958',
    cabelo: '#17181c',
    numero: 10
  }, opcoes || {});

  const matDetalhe = materialFacetado(cfg.detalhe);
  const matCalcao = materialFacetado(cfg.calcao);
  const matMeia = materialFacetado(cfg.meia);
  const matChuteira = materialFacetado(cfg.chuteira, { roughness: 0.55 });
  const matPele = materialFacetado(cfg.pele, { roughness: 0.72 });
  const matCabelo = materialFacetado(cfg.cabelo, { roughness: 0.92 });
  const matOlho = materialFacetado(0x141414, { roughness: 0.4 });

  // Textura da camisa no espírito low-poly: fundo chapado, gola e
  // barras verdes, número grande na frente e nas costas, escudinho
  // genérico no peito. u=0,5 é a frente; a costura fica nas costas.
  function texturaCamisa() {
    return texturaCanvas(512, 256, function (ctx, w, h) {
      ctx.fillStyle = cfg.camisa;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = cfg.detalhe;
      ctx.fillRect(0, 0, w, 16);            // gola
      ctx.fillRect(0, h - 12, w, 12);       // barra
      ctx.fillRect(w * 0.25 - 7, 0, 14, h); // lateral esquerda
      ctx.fillRect(w * 0.75 - 7, 0, 14, h); // lateral direita
      ctx.font = '900 104px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cfg.numero), w / 2, h * 0.56); // frente
      ctx.fillText(String(cfg.numero), 0, h * 0.5);      // costas (metade)
      ctx.fillText(String(cfg.numero), w, h * 0.5);      // costas (outra metade)
      // Escudinho simples no peito (lado esquerdo de quem veste).
      ctx.save();
      ctx.translate(w * 0.585, h * 0.2);
      ctx.fillStyle = cfg.detalhe;
      ctx.beginPath();
      ctx.moveTo(-13, -16); ctx.lineTo(13, -16); ctx.lineTo(13, 4);
      ctx.lineTo(0, 18); ctx.lineTo(-13, 4); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = cfg.camisa;
      ctx.beginPath();
      ctx.arc(0, -3, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }
  const textura = texturaCamisa();
  textura.wrapS = THREE.RepeatWrapping;
  const matCamisa = new THREE.MeshStandardMaterial({
    map: textura,
    roughness: 0.85,
    metalness: 0.0,
    flatShading: true,
    vertexColors: true
  });
  const matCamisaLisa = materialFacetado(cfg.camisa);

  const raiz = new THREE.Group();   // posição/direção no campo
  const corpo = new THREE.Group();  // balanço, inclinação, respiração
  raiz.add(corpo);

  // Proporções de atleta adulto (~1,82 m): quadril alto, pernas
  // longas, tronco afunilado, cabeça proporcional.
  const ALTURA_QUADRIL = 0.98;
  const ALTURA_OMBRO = 1.46;

  // ---- Tronco: camisa facetada, peito -> cintura fina, sem barriga.
  const tronco = new THREE.Group();
  corpo.add(tronco);
  const camisa = new THREE.Mesh(
    volumeFacetado([
      [1.0, 0.188, 0.118],
      [1.08, 0.176, 0.108],  // cintura
      [1.2, 0.196, 0.116],
      [1.33, 0.226, 0.128],  // peito
      [1.43, 0.236, 0.124],  // ombros
      [1.5, 0.192, 0.104],   // trapézio
      [1.535, 0.104, 0.074]  // gola
    ], { lados: 10, semente: 11 }),
    matCamisa
  );
  camisa.castShadow = true;
  camisa.receiveShadow = true;
  tronco.add(camisa);

  // ---- Calção facetado acompanhando o quadril estreito.
  const calcao = new THREE.Mesh(
    volumeFacetado([
      [0.8, 0.212, 0.132],
      [0.9, 0.218, 0.138],
      [1.0, 0.2, 0.126],
      [1.08, 0.184, 0.114]
    ], { lados: 10, semente: 23 }),
    matCalcao
  );
  calcao.castShadow = true;
  calcao.receiveShadow = true;
  corpo.add(calcao);
  // Cós verde do calção.
  const cos = new THREE.Mesh(
    volumeFacetado([
      [1.045, 0.19, 0.12],
      [1.085, 0.186, 0.117]
    ], { lados: 10, semente: 29, fecharTopo: false, fecharBase: false }),
    matDetalhe
  );
  cos.castShadow = true;
  corpo.add(cos);

  // ---- Pescoço facetado.
  const pescoco = new THREE.Mesh(
    volumeFacetado([
      [1.46, 0.066, 0.06],
      [1.56, 0.056, 0.052],
      [1.62, 0.06, 0.056]
    ], { lados: 8, semente: 31 }),
    matPele
  );
  pescoco.castShadow = true;
  corpo.add(pescoco);

  // ---- Cabeça angular: crânio facetado, mandíbula marcada.
  const cabeca = new THREE.Group();
  cabeca.position.y = 1.66;
  corpo.add(cabeca);

  const rosto = new THREE.Mesh(
    volumeFacetado([
      [-0.165, 0.052, 0.058, 0.012],  // queixo
      [-0.115, 0.094, 0.094, 0.006],  // mandíbula
      [-0.03, 0.114, 0.11, 0],        // maçãs do rosto
      [0.05, 0.119, 0.114, -0.002],   // testa
      [0.12, 0.108, 0.108, -0.006],
      [0.172, 0.072, 0.078, -0.01],
      [0.198, 0.018, 0.02, -0.012]    // topo
    ], { lados: 10, semente: 41 }),
    matPele
  );
  rosto.castShadow = true;
  cabeca.add(rosto);

  // Cabelo: casca facetada cobrindo topo e nuca; a linha da frente
  // sobe (franja angular), as laterais descem como costeletas.
  const cabelo = new THREE.Mesh(
    volumeFacetado([
      [-0.02, 0.126, 0.121, -0.02],
      [0.055, 0.132, 0.126, -0.022],
      [0.13, 0.114, 0.112, -0.02],
      [0.185, 0.072, 0.076, -0.016],
      [0.212, 0.02, 0.024, -0.012]
    ], {
      lados: 10, semente: 43,
      deformar: function (x, y, z, anel) {
        // Anel inferior: frente mais alta (testa livre), nuca baixa.
        if (anel === 0) y += Math.max(0, z) * 0.85 + Math.max(0, -z) * -0.35;
        if (anel === 1) y += Math.max(0, z) * 0.3;
        return [x, y, z];
      }
    }),
    matCabelo
  );
  cabelo.castShadow = true;
  cabeca.add(cabelo);

  // Rosto simples e bonito: olhos angulares, sobrancelhas, nariz
  // em cunha, boca discreta e orelhas facetadas (frente é +Z).
  [-1, 1].forEach(function (lado) {
    const olho = pecaFacetada(new THREE.BoxGeometry(0.032, 0.016, 0.012), matOlho, 47);
    olho.position.set(lado * 0.047, 0.012, 0.108);
    olho.rotation.y = lado * 0.35;
    cabeca.add(olho);
    const sobrancelha = pecaFacetada(new THREE.BoxGeometry(0.042, 0.011, 0.012), matCabelo, 53);
    sobrancelha.position.set(lado * 0.048, 0.052, 0.11);
    sobrancelha.rotation.y = lado * 0.35;
    sobrancelha.rotation.z = lado * -0.12;
    cabeca.add(sobrancelha);
    const orelha = pecaFacetada(new THREE.OctahedronGeometry(0.034, 0), matPele, 59);
    orelha.position.set(lado * 0.117, -0.015, -0.005);
    orelha.scale.set(0.45, 1, 0.75);
    cabeca.add(orelha);
  });
  const nariz = pecaFacetada(new THREE.ConeGeometry(0.026, 0.075, 4), matPele, 61);
  nariz.position.set(0, -0.035, 0.118);
  nariz.rotation.x = Math.PI / 2 + 0.35;
  nariz.rotation.y = Math.PI / 4;
  cabeca.add(nariz);
  const boca = pecaFacetada(
    new THREE.BoxGeometry(0.045, 0.009, 0.01),
    materialFacetado(0x7c3f2c), 67
  );
  boca.position.set(0, -0.105, 0.1);
  cabeca.add(boca);

  // ---- Braços: manga facetada -> braço -> cotovelo -> antebraço -> mão.
  function criarBraco(lado) {
    const ombro = new THREE.Group();
    ombro.position.set(lado * 0.238, ALTURA_OMBRO, 0);
    corpo.add(ombro);

    // Deltoide + manga amarela com punho verde.
    const manga = new THREE.Mesh(
      volumeFacetado([
        [0.045, 0.082, 0.082],
        [-0.03, 0.098, 0.096],
        [-0.13, 0.088, 0.086],
        [-0.175, 0.08, 0.078]
      ], { lados: 8, semente: 71 }),
      matCamisaLisa
    );
    manga.castShadow = true;
    ombro.add(manga);
    const punho = new THREE.Mesh(
      volumeFacetado([
        [-0.15, 0.084, 0.082],
        [-0.182, 0.081, 0.079]
      ], { lados: 8, semente: 73, fecharTopo: false, fecharBase: false }),
      matDetalhe
    );
    ombro.add(punho);

    // Braço de pele afunilando até o cotovelo.
    const braco = new THREE.Mesh(
      volumeFacetado([
        [-0.08, 0.064, 0.062],
        [-0.2, 0.058, 0.056],
        [-0.305, 0.047, 0.046]
      ], { lados: 8, semente: 79 }),
      matPele
    );
    braco.castShadow = true;
    ombro.add(braco);

    const cotovelo = new THREE.Group();
    cotovelo.position.y = -0.3;
    ombro.add(cotovelo);
    const juntaCotovelo = pecaFacetada(new THREE.OctahedronGeometry(0.052, 0), matPele, 83);
    juntaCotovelo.scale.set(0.9, 1.05, 0.9);
    cotovelo.add(juntaCotovelo);

    const antebraco = new THREE.Mesh(
      volumeFacetado([
        [0.01, 0.056, 0.054],
        [-0.13, 0.05, 0.048],
        [-0.26, 0.038, 0.037]
      ], { lados: 8, semente: 89 }),
      matPele
    );
    antebraco.castShadow = true;
    cotovelo.add(antebraco);

    // Mão simples facetada, achatada, com polegar.
    const mao = new THREE.Mesh(
      volumeFacetado([
        [-0.25, 0.04, 0.026],
        [-0.32, 0.046, 0.028],
        [-0.385, 0.038, 0.024]
      ], { lados: 6, semente: 97 }),
      matPele
    );
    mao.castShadow = true;
    cotovelo.add(mao);
    const polegar = pecaFacetada(new THREE.BoxGeometry(0.024, 0.07, 0.026), matPele, 101);
    polegar.position.set(lado * -0.04, -0.315, 0.018);
    polegar.rotation.z = lado * 0.5;
    cotovelo.add(polegar);

    return { ombro: ombro, cotovelo: cotovelo };
  }

  // ---- Pernas: boca do calção -> coxa -> joelho -> meião -> chuteira.
  function criarPerna(lado) {
    const quadril = new THREE.Group();
    quadril.position.set(lado * 0.105, ALTURA_QUADRIL, 0);
    corpo.add(quadril);

    // Boca do calção facetada, aberta, seguindo a coxa ao correr.
    const boca = new THREE.Mesh(
      volumeFacetado([
        [0.06, 0.108, 0.104],
        [-0.08, 0.116, 0.11],
        [-0.2, 0.122, 0.116]
      ], { lados: 8, semente: 103 }),
      matCalcao
    );
    boca.castShadow = true;
    quadril.add(boca);
    const barra = new THREE.Mesh(
      volumeFacetado([
        [-0.175, 0.121, 0.115],
        [-0.205, 0.123, 0.117]
      ], { lados: 8, semente: 107, fecharTopo: false, fecharBase: false }),
      matDetalhe
    );
    quadril.add(barra);

    // Coxa atlética afunilando até o joelho.
    const coxa = new THREE.Mesh(
      volumeFacetado([
        [0.02, 0.098, 0.102],
        [-0.18, 0.09, 0.094],
        [-0.34, 0.076, 0.08],
        [-0.455, 0.064, 0.068]
      ], { lados: 8, semente: 109 }),
      matPele
    );
    coxa.castShadow = true;
    quadril.add(coxa);

    const joelho = new THREE.Group();
    joelho.position.y = -0.46;
    quadril.add(joelho);
    const juntaJoelho = pecaFacetada(new THREE.OctahedronGeometry(0.066, 0), matPele, 113);
    juntaJoelho.scale.set(0.95, 1, 0.95);
    joelho.add(juntaJoelho);

    // Canela: um trecho de pele e o meião branco alto com faixa verde.
    const canelaPele = new THREE.Mesh(
      volumeFacetado([
        [0.01, 0.064, 0.066],
        [-0.07, 0.062, 0.064]
      ], { lados: 8, semente: 127 }),
      matPele
    );
    joelho.add(canelaPele);
    const meiao = new THREE.Mesh(
      volumeFacetado([
        [-0.05, 0.066, 0.068],
        [-0.16, 0.062, 0.066],  // panturrilha
        [-0.3, 0.05, 0.052],
        [-0.425, 0.04, 0.042]   // tornozelo
      ], { lados: 8, semente: 131 }),
      matMeia
    );
    meiao.castShadow = true;
    joelho.add(meiao);
    const faixaMeia = new THREE.Mesh(
      volumeFacetado([
        [-0.055, 0.069, 0.071],
        [-0.095, 0.068, 0.07]
      ], { lados: 8, semente: 137, fecharTopo: false, fecharBase: false }),
      matDetalhe
    );
    joelho.add(faixaMeia);

    // Chuteira clara facetada: sola amarela, corpo afunilado,
    // bico baixo e faixa de cor na lateral.
    const tornozelo = new THREE.Group();
    tornozelo.position.y = -0.44;
    joelho.add(tornozelo);

    const sola = pecaFacetada(
      new THREE.BoxGeometry(0.098, 0.028, 0.3),
      materialFacetado(0xffd83d, { roughness: 0.6 }), 139
    );
    sola.position.set(0, -0.066, 0.055);
    tornozelo.add(sola);

    const corpoChuteira = new THREE.Mesh(
      volumeFacetado([
        [-0.055, 0.05, 0.145, 0.05],
        [-0.01, 0.048, 0.13, 0.038],
        [0.035, 0.044, 0.1, 0.012]
      ], { lados: 6, semente: 149 }),
      matChuteira
    );
    corpoChuteira.castShadow = true;
    tornozelo.add(corpoChuteira);

    const bico = pecaFacetada(new THREE.ConeGeometry(0.052, 0.13, 6), matChuteira, 151);
    bico.position.set(0, -0.038, 0.2);
    bico.rotation.x = Math.PI / 2;
    bico.scale.set(0.92, 1, 0.62);
    tornozelo.add(bico);

    const faixaChuteira = pecaFacetada(
      new THREE.BoxGeometry(0.104, 0.02, 0.16),
      materialFacetado(cfg.detalhe, { roughness: 0.6 }), 157
    );
    faixaChuteira.position.set(0, -0.028, 0.045);
    faixaChuteira.rotation.x = 0.1;
    tornozelo.add(faixaChuteira);

    return { quadril: quadril, joelho: joelho, tornozelo: tornozelo };
  }

  const bracoE = criarBraco(-1);
  const bracoD = criarBraco(1);
  const pernaE = criarPerna(-1);
  const pernaD = criarPerna(1);

  return {
    raiz: raiz,
    corpo: corpo,
    cabeca: cabeca,
    tronco: tronco,
    bracoE: bracoE,
    bracoD: bracoD,
    pernaE: pernaE,
    pernaD: pernaD
  };
}


// Aplica a pose do instante. Recebe só números da simulação
// (velocidade, fase da passada, timers de ação), sem ler teclado.
function aplicarPose(jogador, pose) {
  const velocidade = pose.velocidade;          // m/s no plano
  const correndo = pose.correndo;              // sprint
  const fase = pose.fase;                      // fase da passada
  const tempo = pose.tempo;                    // relógio, p/ respirar
  const intensidade = limitar(velocidade / 7.2, 0, 1);
  const andando = velocidade > 0.25;

  // Balanço vertical e respiração.
  const balanco = andando
    ? Math.abs(Math.sin(fase)) * (0.035 + intensidade * 0.075)
    : Math.sin(tempo * 2.1) * 0.012;
  jogador.corpo.position.y = balanco;
  const respiracao = andando ? 0 : Math.sin(tempo * 2.1) * 0.012;
  jogador.tronco.scale.set(1 + respiracao, 1, 1 + respiracao * 1.6);

  // Inclinação para a frente: mais no sprint e ao acelerar.
  let inclinacao = andando ? 0.06 + intensidade * (correndo ? 0.3 : 0.16) : 0.015;
  let giroCorpo = andando ? Math.sin(fase) * 0.07 * (0.4 + intensidade) : 0;

  const balancoPerna = andando ? 0.35 + intensidade * 0.75 : 0;
  const balancoBraco = andando ? 0.3 + intensidade * 0.65 : 0.04;
  const seno = Math.sin(fase);

  // Pernas opostas; joelho dobra quando a perna volta para trás
  // e levanta para a próxima passada.
  let quadrilE = -seno * balancoPerna;
  let quadrilD = seno * balancoPerna;
  let joelhoE = andando ? 0.15 + Math.max(0, Math.sin(fase - 0.7)) * (0.5 + intensidade * 0.9) : 0.04;
  let joelhoD = andando ? 0.15 + Math.max(0, Math.sin(fase + Math.PI - 0.7)) * (0.5 + intensidade * 0.9) : 0.04;
  let tornozeloE = -quadrilE * 0.45 - joelhoE * 0.25;
  let tornozeloD = -quadrilD * 0.45 - joelhoD * 0.25;

  // Braços opostos às pernas, cotovelo dobrado correndo.
  let ombroE = seno * balancoBraco;
  let ombroD = -seno * balancoBraco;
  let ombroEZ = 0.1;    // afastamento natural do corpo
  let ombroDZ = -0.1;
  let cotoveloE = -(0.25 + intensidade * 0.75) + (andando ? Math.max(0, -seno) * 0.25 : 0);
  let cotoveloD = -(0.25 + intensidade * 0.75) + (andando ? Math.max(0, seno) * 0.25 : 0);

  // Cabeça estável, olhando para a frente do movimento.
  let cabecaX = -inclinacao * 0.55;
  let cabecaY = andando ? -giroCorpo * 0.7 : Math.sin(tempo * 0.6) * 0.08;

  // ---- Chute: arma para trás, estica a perna direita, volta ----
  if (pose.chute >= 0) {
    const t = pose.chute;
    quadrilD = curva([[0, quadrilD], [0.32, 0.95], [0.52, -1.3], [0.72, -0.85], [1, 0]], t);
    joelhoD = curva([[0, joelhoD], [0.32, 1.25], [0.52, 0.06], [0.72, 0.35], [1, 0.04]], t);
    tornozeloD = curva([[0, 0], [0.52, 0.55], [1, 0]], t);
    quadrilE = interpolar(quadrilE, 0.12, Math.sin(Math.min(1, t * 1.4) * Math.PI));
    ombroE = curva([[0, ombroE], [0.4, -0.9], [0.6, 0.55], [1, 0]], t);
    ombroD = curva([[0, ombroD], [0.4, 0.7], [0.6, -0.65], [1, 0]], t);
    giroCorpo += curva([[0, 0], [0.35, 0.38], [0.55, -0.42], [1, 0]], t);
    inclinacao += curva([[0, 0], [0.5, 0.16], [1, 0]], t);
  }

  // ---- Pulo / cabeceio: braços sobem, pernas recolhem ----
  if (pose.noAr) {
    const subida = limitar(pose.alturaPulo / 0.75, 0, 1);
    ombroEZ = interpolar(ombroEZ, 2.35, subida);
    ombroDZ = interpolar(ombroDZ, -2.35, subida);
    ombroE = interpolar(ombroE, -0.25, subida);
    ombroD = interpolar(ombroD, -0.25, subida);
    cotoveloE = interpolar(cotoveloE, -0.15, subida);
    cotoveloD = interpolar(cotoveloD, -0.15, subida);
    quadrilE = interpolar(quadrilE, -0.55, subida);
    quadrilD = interpolar(quadrilD, 0.3, subida);
    joelhoE = interpolar(joelhoE, 0.95, subida);
    joelhoD = interpolar(joelhoD, 0.55, subida);
    cabecaX = interpolar(cabecaX, 0.22, subida); // testa para a bola
    inclinacao = interpolar(inclinacao, 0.2, subida);
  }

  // ---- Comemoração: braços para cima acenando ----
  if (pose.comemoracao >= 0) {
    const t = pose.comemoracao;
    const entrada = limitar(t / 0.18, 0, 1) * limitar((1 - t) / 0.18, 0, 1);
    const aceno = Math.sin(tempo * 11) * 0.28;
    ombroEZ = interpolar(ombroEZ, 2.75 + aceno, entrada);
    ombroDZ = interpolar(ombroDZ, -2.75 + aceno, entrada);
    ombroE = interpolar(ombroE, -0.15, entrada);
    ombroD = interpolar(ombroD, -0.15, entrada);
    cotoveloE = interpolar(cotoveloE, -0.2, entrada);
    cotoveloD = interpolar(cotoveloD, -0.2, entrada);
    cabecaX = interpolar(cabecaX, -0.18, entrada);
    inclinacao = interpolar(inclinacao, -0.04, entrada);
  }

  jogador.corpo.rotation.x = inclinacao;
  jogador.corpo.rotation.y = giroCorpo;
  jogador.cabeca.rotation.x = cabecaX;
  jogador.cabeca.rotation.y = cabecaY;

  jogador.bracoE.ombro.rotation.x = ombroE;
  jogador.bracoE.ombro.rotation.z = ombroEZ;
  jogador.bracoE.cotovelo.rotation.x = cotoveloE;
  jogador.bracoD.ombro.rotation.x = ombroD;
  jogador.bracoD.ombro.rotation.z = ombroDZ;
  jogador.bracoD.cotovelo.rotation.x = cotoveloD;

  jogador.pernaE.quadril.rotation.x = quadrilE;
  jogador.pernaE.joelho.rotation.x = joelhoE;
  jogador.pernaE.tornozelo.rotation.x = tornozeloE;
  jogador.pernaD.quadril.rotation.x = quadrilD;
  jogador.pernaD.joelho.rotation.x = joelhoD;
  jogador.pernaD.tornozelo.rotation.x = tornozeloD;
}

// ---------------- Bola ----------------
function criarBola() {
  const textura = texturaCanvas(256, 128, function (ctx, w, h) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#161616';
    const pontos = [
      [32, 32], [96, 64], [160, 28], [224, 62],
      [64, 104], [128, 96], [192, 108], [0, 78], [256, 92]
    ];
    pontos.forEach(function (p) {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const angulo = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const px = p[0] + Math.cos(angulo) * 15;
        const py = p[1] + Math.sin(angulo) * 15;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    });
  });
  const bola = new THREE.Mesh(
    new THREE.SphereGeometry(RAIO_BOLA, 12, 8),
    new THREE.MeshStandardMaterial({ map: textura, roughness: 0.5, flatShading: true })
  );
  bola.castShadow = true;
  bola.receiveShadow = true;
  return bola;
}

// ---------------- Montagem da cena ----------------
scene.add(criarCampo());
scene.add(criarEstadio());

const jogador = criarJogador({
  camisa: '#ffd83d',
  detalhe: '#009739',
  calcao: '#1d4ed8',
  meia: '#ffffff',
  numero: 10
});
scene.add(jogador.raiz);

const bola = criarBola();
scene.add(bola);

// ---------------- Estado da simulação do protótipo ----------------
// (Separado do desenho: posição/velocidade/direção vivem aqui;
//  o jogador 3D só recebe esses números para se posar.)
const estado = {
  posicao: new THREE.Vector3(-7, 0, 0),
  velocidade: new THREE.Vector3(),
  direcao: Math.PI / 2, // olhando para +X (gol da direita)
  fase: 0,
  alturaPulo: 0,
  velocidadePulo: 0,
  chute: -1,          // -1 = sem chute; 0..1 = progresso
  chuteJaSoltouBola: false,
  comemoracao: -1,    // -1 = sem comemoração; 0..1 = progresso
  demo: false,
  pontoDemo: 0,
  golFeito: false
};

const bolaEstado = {
  posicao: new THREE.Vector3(-5.7, RAIO_BOLA, 0),
  velocidade: new THREE.Vector3()
};

const PONTOS_DEMO = [
  new THREE.Vector3(8, 0, -6),
  new THREE.Vector3(16, 0, 3),
  new THREE.Vector3(4, 0, 8),
  new THREE.Vector3(-10, 0, 5),
  new THREE.Vector3(-14, 0, -7)
];

function reiniciar() {
  estado.posicao.set(-7, 0, 0);
  estado.velocidade.set(0, 0, 0);
  estado.direcao = Math.PI / 2;
  estado.alturaPulo = 0;
  estado.velocidadePulo = 0;
  estado.chute = -1;
  estado.comemoracao = -1;
  estado.demo = false;
  estado.golFeito = false;
  bolaEstado.posicao.set(-5.7, RAIO_BOLA, 0);
  bolaEstado.velocidade.set(0, 0, 0);
  mostrarMensagem('Use as setas ou W/A/S para mover. D chuta, como no jogo atual.');
  atualizarBotaoDemo();
}

// ---------------- Entrada: teclado, botões e mouse ----------------
const teclas = {};
let modoCamera = 1;
let orbita = { angulo: 2.4, altura: 0.42, distancia: 6.5 };
let arrastando = false;
let ultimoMouse = { x: 0, y: 0 };

const elMensagem = document.getElementById('mensagem');
const elFps = document.getElementById('fps');
const elCamera = document.getElementById('camera-atual');
let mensagemAte = 0;

function mostrarMensagem(texto, segundos) {
  elMensagem.textContent = texto;
  mensagemAte = performance.now() + (segundos || 4) * 1000;
}

function definirCamera(modo) {
  modoCamera = modo;
  const nomes = {
    1: 'Câmera 1: transmissão',
    2: 'Câmera 2: seguindo o jogador',
    3: 'Câmera 3: perto — arraste para girar, roda do mouse aproxima'
  };
  elCamera.textContent = nomes[modo];
  document.querySelectorAll('[data-camera]').forEach(function (botao) {
    botao.classList.toggle('ativo', Number(botao.dataset.camera) === modo);
  });
}

function atualizarBotaoDemo() {
  const botao = document.querySelector('[data-acao="demo"]');
  if (botao) botao.classList.toggle('ativo', estado.demo);
}

function chutar() {
  if (estado.chute >= 0) return;
  estado.chute = 0;
  estado.chuteJaSoltouBola = false;
  estado.comemoracao = -1;
}

function pular() {
  if (estado.alturaPulo > 0.01) return;
  estado.velocidadePulo = 6.4;
}

function comemorar() {
  estado.comemoracao = 0;
  mostrarMensagem('Comemorando! 🎉', 2.5);
}

window.addEventListener('keydown', function (evento) {
  const tecla = evento.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(tecla)) {
    evento.preventDefault();
  }
  teclas[tecla] = true;
  if (evento.repeat) return;
  if (tecla === 'd') chutar();
  else if (tecla === ' ') pular();
  else if (tecla === 'c') comemorar();
  else if (tecla === 'r') reiniciar();
  else if (tecla === '1' || tecla === '2' || tecla === '3') definirCamera(Number(tecla));
});

window.addEventListener('keyup', function (evento) {
  teclas[evento.key.toLowerCase()] = false;
});
window.addEventListener('blur', function () {
  Object.keys(teclas).forEach(function (tecla) { teclas[tecla] = false; });
});

document.querySelectorAll('[data-acao]').forEach(function (botao) {
  botao.addEventListener('click', function () {
    const acao = botao.dataset.acao;
    if (acao === 'demo') {
      estado.demo = !estado.demo;
      atualizarBotaoDemo();
      mostrarMensagem(estado.demo
        ? 'Demo ligada: o jogador corre pelo campo sozinho. Aperte uma seta para assumir.'
        : 'Demo desligada.', 3);
    } else if (acao === 'chutar') chutar();
    else if (acao === 'pular') pular();
    else if (acao === 'comemorar') comemorar();
    else if (acao === 'reiniciar') reiniciar();
    botao.blur();
  });
});

document.querySelectorAll('[data-camera]').forEach(function (botao) {
  botao.addEventListener('click', function () {
    definirCamera(Number(botao.dataset.camera));
    botao.blur();
  });
});

canvas.addEventListener('pointerdown', function (evento) {
  arrastando = true;
  ultimoMouse = { x: evento.clientX, y: evento.clientY };
  canvas.setPointerCapture(evento.pointerId);
});
canvas.addEventListener('pointermove', function (evento) {
  if (!arrastando) return;
  const dx = evento.clientX - ultimoMouse.x;
  const dy = evento.clientY - ultimoMouse.y;
  ultimoMouse = { x: evento.clientX, y: evento.clientY };
  if (modoCamera !== 3) definirCamera(3);
  orbita.angulo -= dx * 0.008;
  orbita.altura = limitar(orbita.altura + dy * 0.005, 0.08, 1.25);
});
canvas.addEventListener('pointerup', function () { arrastando = false; });
canvas.addEventListener('pointercancel', function () { arrastando = false; });
canvas.addEventListener('wheel', function (evento) {
  if (modoCamera !== 3) return;
  evento.preventDefault();
  orbita.distancia = limitar(orbita.distancia + evento.deltaY * 0.01, 3.2, 13);
}, { passive: false });

window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
});

// ---------------- Atualização da simulação ----------------
function direcaoFrente() {
  // Frente do jogador no plano: direção 0 = +Z, π/2 = +X.
  return new THREE.Vector3(Math.sin(estado.direcao), 0, Math.cos(estado.direcao));
}

function soltarBolaDoChute() {
  const frente = direcaoFrente();
  const distancia = bolaEstado.posicao.distanceTo(
    new THREE.Vector3(estado.posicao.x, bolaEstado.posicao.y, estado.posicao.z)
  );
  if (distancia > 2.4) {
    mostrarMensagem('Chutou o vento! Chegue perto da bola para chutar. 😅', 2.5);
    return;
  }
  const velocidadeJogador = estado.velocidade.length();
  const forca = 13.5 + velocidadeJogador * 0.7;
  bolaEstado.velocidade.set(frente.x * forca, 5.6, frente.z * forca);
  estado.golFeito = false;
  mostrarMensagem('Chute! ⚽', 1.6);
}

function atualizarJogador(dt) {
  // Entrada de movimento no plano do campo.
  let entradaX = 0;
  let entradaZ = 0;
  if (teclas.arrowleft || teclas.a) entradaX -= 1;
  if (teclas.arrowright) entradaX += 1;
  // D fica reservado para o chute, como no jogo atual; direita é a seta.
  if (teclas.arrowup || teclas.w) entradaZ -= 1;
  if (teclas.arrowdown || teclas.s) entradaZ += 1;

  const temEntrada = entradaX !== 0 || entradaZ !== 0;
  if (temEntrada && estado.demo) {
    estado.demo = false;
    atualizarBotaoDemo();
  }

  const correndo = Boolean(teclas.e || teclas.shift);
  let alvo = null;
  let velocidadeMaxima = correndo ? 7.4 : 4.3;

  if (temEntrada) {
    const tamanho = Math.hypot(entradaX, entradaZ);
    alvo = new THREE.Vector3(entradaX / tamanho, 0, entradaZ / tamanho);
  } else if (estado.demo) {
    const ponto = PONTOS_DEMO[estado.pontoDemo];
    const diferenca = ponto.clone().sub(estado.posicao);
    diferenca.y = 0;
    if (diferenca.length() < 1.6) {
      estado.pontoDemo = (estado.pontoDemo + 1) % PONTOS_DEMO.length;
    } else {
      alvo = diferenca.normalize();
      velocidadeMaxima = 6.6;
    }
  }

  // Aceleração e atrito simples, com virada suave da direção.
  const aceleracao = alvo ? 26 : 20;
  const velocidadeAlvo = alvo
    ? alvo.clone().multiplyScalar(velocidadeMaxima)
    : new THREE.Vector3();
  const delta = velocidadeAlvo.sub(estado.velocidade);
  const passoMaximo = aceleracao * dt;
  if (delta.length() > passoMaximo) delta.setLength(passoMaximo);
  estado.velocidade.add(delta);

  if (estado.velocidade.length() > 0.35) {
    const direcaoAlvo = Math.atan2(estado.velocidade.x, estado.velocidade.z);
    estado.direcao = interpolarAngulo(
      estado.direcao,
      direcaoAlvo,
      Math.min(1, dt * (correndo ? 7 : 10))
    );
  }

  estado.posicao.addScaledVector(estado.velocidade, dt);
  estado.posicao.x = limitar(estado.posicao.x, -CAMPO.comprimento / 2 + 0.6, CAMPO.comprimento / 2 - 0.6);
  estado.posicao.z = limitar(estado.posicao.z, -CAMPO.largura / 2 + 0.6, CAMPO.largura / 2 - 0.6);

  const velocidade = estado.velocidade.length();
  if (velocidade > 0.25) {
    estado.fase += dt * (4.2 + velocidade * 1.55);
  }

  // Pulo com gravidade.
  if (estado.alturaPulo > 0 || estado.velocidadePulo > 0) {
    estado.velocidadePulo -= GRAVIDADE * dt;
    estado.alturaPulo += estado.velocidadePulo * dt;
    if (estado.alturaPulo <= 0) {
      estado.alturaPulo = 0;
      estado.velocidadePulo = 0;
    }
  }

  // Cabeceio: no ar, perto da bola alta, manda a bola para a frente.
  if (estado.alturaPulo > 0.25) {
    const distanciaBola = bolaEstado.posicao.distanceTo(
      new THREE.Vector3(estado.posicao.x, bolaEstado.posicao.y, estado.posicao.z)
    );
    if (distanciaBola < 1.25 && bolaEstado.posicao.y > 0.9) {
      const frente = direcaoFrente();
      bolaEstado.velocidade.set(frente.x * 8.5, 3.6, frente.z * 8.5);
      mostrarMensagem('Cabeceio! ⚽', 1.8);
    }
  }

  // Timers de ação.
  if (estado.chute >= 0) {
    estado.chute += dt / 0.52;
    if (!estado.chuteJaSoltouBola && estado.chute >= 0.52) {
      estado.chuteJaSoltouBola = true;
      soltarBolaDoChute();
    }
    if (estado.chute >= 1) estado.chute = -1;
  }
  if (estado.comemoracao >= 0) {
    estado.comemoracao += dt / 2.4;
    if (estado.comemoracao >= 1) estado.comemoracao = -1;
  }

  // Passa o estado para o desenho (simulação -> renderização).
  const pulinhoComemoracao = estado.comemoracao >= 0
    ? Math.abs(Math.sin(performance.now() / 150)) * 0.16
    : 0;
  jogador.raiz.position.set(
    estado.posicao.x,
    estado.alturaPulo + pulinhoComemoracao,
    estado.posicao.z
  );
  jogador.raiz.rotation.y = estado.direcao;

  aplicarPose(jogador, {
    velocidade: velocidade,
    correndo: correndo || (estado.demo && velocidade > 5.4),
    fase: estado.fase,
    tempo: performance.now() / 1000,
    chute: estado.chute,
    comemoracao: estado.comemoracao,
    noAr: estado.alturaPulo > 0.02,
    alturaPulo: estado.alturaPulo
  });

  return { velocidade: velocidade, correndo: correndo };
}

function atualizarBola(dt) {
  // Condução: bola perto e devagar acompanha a frente do jogador.
  const distanciaJogador = Math.hypot(
    bolaEstado.posicao.x - estado.posicao.x,
    bolaEstado.posicao.z - estado.posicao.z
  );
  const velocidadeBolaPlano = Math.hypot(bolaEstado.velocidade.x, bolaEstado.velocidade.z);
  if (
    estado.chute < 0 &&
    bolaEstado.posicao.y <= RAIO_BOLA + 0.05 &&
    distanciaJogador < 0.85 &&
    velocidadeBolaPlano < 6
  ) {
    const frente = direcaoFrente();
    const alvoX = estado.posicao.x + frente.x * 0.95;
    const alvoZ = estado.posicao.z + frente.z * 0.95;
    bolaEstado.velocidade.x = (alvoX - bolaEstado.posicao.x) * 7 + estado.velocidade.x * 0.55;
    bolaEstado.velocidade.z = (alvoZ - bolaEstado.posicao.z) * 7 + estado.velocidade.z * 0.55;
  }

  bolaEstado.velocidade.y -= GRAVIDADE * dt;
  bolaEstado.posicao.addScaledVector(bolaEstado.velocidade, dt);

  // Quique no chão com perda de energia e rolamento com atrito.
  if (bolaEstado.posicao.y < RAIO_BOLA) {
    bolaEstado.posicao.y = RAIO_BOLA;
    if (Math.abs(bolaEstado.velocidade.y) > 1.4) {
      bolaEstado.velocidade.y = -bolaEstado.velocidade.y * 0.58;
    } else {
      bolaEstado.velocidade.y = 0;
    }
    const atrito = Math.max(0, 1 - dt * 1.15);
    bolaEstado.velocidade.x *= atrito;
    bolaEstado.velocidade.z *= atrito;
    if (Math.hypot(bolaEstado.velocidade.x, bolaEstado.velocidade.z) < 0.08) {
      bolaEstado.velocidade.x = 0;
      bolaEstado.velocidade.z = 0;
    }
  }

  // Gol da direita: cruzou a linha dentro das traves e abaixo do travessão.
  const dentroDoGol =
    Math.abs(bolaEstado.posicao.z) < CAMPO.golLargura / 2 &&
    bolaEstado.posicao.y < CAMPO.golAltura;
  if (!estado.golFeito && bolaEstado.posicao.x > CAMPO.golX && dentroDoGol) {
    estado.golFeito = true;
    mostrarMensagem('GOOOL do camisa 10! 🇧🇷⚽ Aperte R para reiniciar.', 6);
    comemorar();
  }

  // Fundo da rede segura a bola; fora do gol, as placas devolvem.
  const limiteX = dentroDoGol ? CAMPO.golX + 1.35 : CAMPO.comprimento / 2 - RAIO_BOLA;
  if (bolaEstado.posicao.x > limiteX) {
    bolaEstado.posicao.x = limiteX;
    bolaEstado.velocidade.x = -Math.abs(bolaEstado.velocidade.x) * (dentroDoGol ? 0.12 : 0.55);
  }
  if (bolaEstado.posicao.x < -CAMPO.comprimento / 2 + RAIO_BOLA) {
    bolaEstado.posicao.x = -CAMPO.comprimento / 2 + RAIO_BOLA;
    bolaEstado.velocidade.x = Math.abs(bolaEstado.velocidade.x) * 0.55;
  }
  if (Math.abs(bolaEstado.posicao.z) > CAMPO.largura / 2 - RAIO_BOLA) {
    bolaEstado.posicao.z = Math.sign(bolaEstado.posicao.z) * (CAMPO.largura / 2 - RAIO_BOLA);
    bolaEstado.velocidade.z = -bolaEstado.velocidade.z * 0.55;
  }

  bola.position.copy(bolaEstado.posicao);
  // Rolamento visual da bola conforme a velocidade no plano.
  const velocidadePlano = Math.hypot(bolaEstado.velocidade.x, bolaEstado.velocidade.z);
  if (velocidadePlano > 0.05 && bolaEstado.posicao.y <= RAIO_BOLA + 0.3) {
    const eixo = new THREE.Vector3(
      bolaEstado.velocidade.z / velocidadePlano,
      0,
      -bolaEstado.velocidade.x / velocidadePlano
    );
    bola.rotateOnWorldAxis(eixo, (velocidadePlano * dt) / RAIO_BOLA);
  }
}

// ---------------- Câmeras ----------------
const alvoCamera = new THREE.Vector3(0, 1, 0);
const posicaoCameraSuave = new THREE.Vector3(0, 19, 30);

function atualizarCamera(dt) {
  const posicaoDesejada = new THREE.Vector3();
  const alvoDesejado = new THREE.Vector3();

  if (modoCamera === 1) {
    // Transmissão inclinada: campo inteiro, leve acompanhamento da bola.
    const focoX = limitar(bolaEstado.posicao.x * 0.35, -7, 7);
    posicaoDesejada.set(focoX, 19, 30);
    alvoDesejado.set(focoX * 0.8, 0.6, -1);
  } else if (modoCamera === 2) {
    posicaoDesejada.set(
      estado.posicao.x - 9,
      6.5,
      estado.posicao.z + 11
    );
    alvoDesejado.set(estado.posicao.x + 2, 1.1, estado.posicao.z);
  } else {
    const centro = new THREE.Vector3(
      estado.posicao.x,
      1.25 + estado.alturaPulo,
      estado.posicao.z
    );
    posicaoDesejada.set(
      centro.x + Math.sin(orbita.angulo) * Math.cos(orbita.altura) * orbita.distancia,
      centro.y + Math.sin(orbita.altura) * orbita.distancia,
      centro.z + Math.cos(orbita.angulo) * Math.cos(orbita.altura) * orbita.distancia
    );
    alvoDesejado.copy(centro);
  }

  const suavidade = modoCamera === 3 ? Math.min(1, dt * 14) : Math.min(1, dt * 3.2);
  posicaoCameraSuave.lerp(posicaoDesejada, suavidade);
  alvoCamera.lerp(alvoDesejado, Math.min(1, dt * 5));
  camera.position.copy(posicaoCameraSuave);
  camera.lookAt(alvoCamera);
}

// ---------------- Laço principal + FPS ----------------
let ultimoTempo = performance.now();
let quadros = 0;
let tempoFps = performance.now();

function animar(agora) {
  requestAnimationFrame(animar);
  const dt = limitar((agora - ultimoTempo) / 1000, 0.001, 0.05);
  ultimoTempo = agora;

  atualizarJogador(dt);
  atualizarBola(dt);
  atualizarCamera(dt);
  renderer.render(scene, camera);

  quadros++;
  if (agora - tempoFps >= 500) {
    const fps = Math.round((quadros * 1000) / (agora - tempoFps));
    elFps.textContent = 'FPS: ' + fps;
    quadros = 0;
    tempoFps = agora;
  }

  if (mensagemAte && agora > mensagemAte) {
    mensagemAte = 0;
    elMensagem.textContent = 'Setas ou W/A/S movem · E corre · D chuta · Espaço pula.';
  }
}

definirCamera(1);
reiniciar();
window.__prototipoPronto = true;
const carregando = document.getElementById('carregando');
if (carregando) carregando.remove();
requestAnimationFrame(animar);
