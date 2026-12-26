// ============================================================
// Retro Soccer 3D — protótipo de 1 jogador, MODELO B (anatômico)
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

const luzAmbiente = new THREE.HemisphereLight(0xdff2ff, 0x2e6b34, 1.15);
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

// Cápsula pendurada a partir da articulação: a origem fica no
// topo (ombro/cotovelo/quadril/joelho) e o membro desce em -Y.
// Assim, girar o grupo-pivô gira o membro como uma articulação.
function membro(comprimento, raio, mat) {
  const geo = new THREE.CapsuleGeometry(raio, Math.max(0.05, comprimento - raio * 2), 4, 10);
  geo.translate(0, -comprimento / 2, 0);
  const mesh = new THREE.Mesh(geo, mat);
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
      ['#ffdf3d', '#12300f', 'ANATÔMICO'],
      ['#009739', '#ffffff', 'BRASIL'],
      ['#111111', '#ffdf3d', 'MODELO B']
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

// ---------------- Fábrica de jogador — MODELO B ----------------
// Técnica diferente do Modelo A: escultura anatômica procedural.
// Em vez de um tronco low-poly estilizado, cada segmento do corpo
// é um volume muscular próprio (perfil de revolução afunilado com
// seção elíptica e deformação por vértice), montado nas proporções
// de um atleta adulto: ~1,83 m, cerca de 7,5 cabeças de altura,
// pernas e tronco longos, cabeça/ombros proporcionalmente menores,
// cintura fina e quadril estreito. A camisa é uma casca de tecido
// com leve folga e dobras sobre o tronco; o calção é mais baixo e
// justo, acompanhando a coxa. Nada de asset externo.
//
// criarJogador({ cores, numero }) não sabe de teclado nem de
// simulação: quem chama decide posição, direção e pose — a mesma
// interface do Modelo A, para reaproveitar nos 22 depois.
function criarJogador(opcoes) {
  const cfg = Object.assign({
    camisa: '#ffd83d',
    detalhe: '#009739',
    calcao: '#1d4ed8',
    meia: '#ffffff',
    chuteira: '#181818',
    pele: '#b97a4e',
    cabelo: '#17120e',
    numero: 10
  }, opcoes || {});

  // Sombreamento suave em tudo: o volume vem da forma, não da faceta.
  const matCamisa = material(cfg.camisa, { roughness: 0.82, flatShading: false });
  const matDetalhe = material(cfg.detalhe, { roughness: 0.82, flatShading: false });
  const matCalcao = material(cfg.calcao, {
    roughness: 0.85, flatShading: false, side: THREE.DoubleSide
  });
  const matMeia = material(cfg.meia, { roughness: 0.9, flatShading: false });
  const matChuteira = material(cfg.chuteira, { roughness: 0.42, flatShading: false });
  const matPele = material(cfg.pele, { roughness: 0.58, flatShading: false });
  const matCabelo = material(cfg.cabelo, { roughness: 0.92, flatShading: false });

  // Textura da camisa-casca: número frente/costas, gola, barra e
  // laterais verdes, com sombreamento vertical de dobras de tecido.
  // A costura fica no meio das costas (phiStart em PI no lathe).
  function texturaCamisa() {
    return texturaCanvas(1024, 512, function (ctx, w, h) {
      ctx.fillStyle = cfg.camisa;
      ctx.fillRect(0, 0, w, h);
      // Dobras: faixas verticais suaves de luz e sombra.
      for (let i = 0; i < 28; i++) {
        const x = (i / 28) * w;
        const gradiente = ctx.createLinearGradient(x, 0, x + w / 28, 0);
        gradiente.addColorStop(0, 'rgba(0,0,0,0.10)');
        gradiente.addColorStop(0.45, 'rgba(255,255,255,0.07)');
        gradiente.addColorStop(1, 'rgba(0,0,0,0.10)');
        ctx.fillStyle = gradiente;
        ctx.fillRect(x, 0, w / 28, h);
      }
      // Sombra suave sob o peito e na cintura.
      const sombra = ctx.createLinearGradient(0, h * 0.45, 0, h);
      sombra.addColorStop(0, 'rgba(0,0,0,0)');
      sombra.addColorStop(1, 'rgba(0,0,0,0.13)');
      ctx.fillStyle = sombra;
      ctx.fillRect(0, h * 0.45, w, h * 0.55);

      ctx.fillStyle = cfg.detalhe;
      ctx.fillRect(0, 0, w, 26);              // gola
      ctx.fillRect(0, h - 20, w, 20);         // barra
      ctx.fillRect(w * 0.25 - 11, 0, 22, h);  // lateral esquerda
      ctx.fillRect(w * 0.75 - 11, 0, 22, h);  // lateral direita
      ctx.font = '900 168px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cfg.numero), w / 2, h * 0.44); // frente (peito)
      ctx.fillText(String(cfg.numero), 0, h * 0.44);     // costas (metade)
      ctx.fillText(String(cfg.numero), w, h * 0.44);     // costas (outra metade)
    });
  }
  const matCamisaNumero = new THREE.MeshStandardMaterial({
    map: texturaCamisa(),
    roughness: 0.82,
    flatShading: false
  });

  // Geometria de revolução a partir de um perfil [altura, raio]
  // crescente: seção elíptica (escalaZ) e deformação opcional por
  // vértice — é assim que peitoral, abdômen plano, glúteo e dobras
  // de tecido entram na forma, sem textura fingindo volume.
  function geometriaPerfil(perfil, escalaZ, deformar) {
    const yMin = perfil[0][0];
    const yMax = perfil[perfil.length - 1][0];
    const pontos = [];
    const amostras = 40;
    for (let i = 0; i <= amostras; i++) {
      const y = yMin + (yMax - yMin) * (i / amostras);
      pontos.push(new THREE.Vector2(Math.max(0.008, curva(perfil, y)), y));
    }
    const geo = new THREE.LatheGeometry(pontos, 48, Math.PI, Math.PI * 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i) * escalaZ;
      if (deformar) {
        const ajuste = deformar(x, y, z);
        x = ajuste[0];
        z = ajuste[1];
      }
      pos.setX(i, x);
      pos.setZ(i, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Segmento de membro anatômico pendurado da articulação (origem
  // no topo, desce em -Y). O perfil é [[fração, raio], ...] do topo
  // (0) até a ponta (1): barriga do músculo no terço superior e
  // afunilamento até a articulação seguinte, como num corpo real.
  // deslocamentoZ(fração) empurra o centro da seção para frente ou
  // para trás (quadríceps na frente, panturrilha atrás etc.).
  function membroAnatomico(comprimento, perfil, escalaZ, deslocamentoZ, mat) {
    const geo = geometriaPerfil(
      perfil.map(function (p) { return [-p[0] * comprimento, p[1]]; })
        .sort(function (a, b) { return a[0] - b[0]; }),
      escalaZ,
      function (x, y, z) {
        const fracao = limitar(-y / comprimento, 0, 1);
        return [x, z + (deslocamentoZ ? deslocamentoZ(fracao) : 0)];
      }
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // Volume muscular elipsoide (peitoral, deltoide, panturrilha...).
  function volume(raio, escala, mat, x, y, z, rotacao) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(raio, 24, 18), mat);
    mesh.scale.set(escala[0], escala[1], escala[2]);
    mesh.position.set(x, y, z);
    if (rotacao) mesh.rotation.set(rotacao[0], rotacao[1], rotacao[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function anel(raio, tubo, escalaZ, mat, y) {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(raio, tubo, 10, 40), mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.scale.set(1, escalaZ, 1);
    mesh.position.y = y;
    mesh.castShadow = true;
    return mesh;
  }

  const raiz = new THREE.Group();   // posição/direção no campo
  const corpo = new THREE.Group();  // balanço, inclinação, respiração
  raiz.add(corpo);

  // Proporções de atleta adulto (~1,83 m):
  // tornozelo 0,09 · joelho 0,50 · quadril 0,96 · cintura 1,08 ·
  // peito 1,32 · ombro 1,49 · queixo 1,59 · topo da cabeça 1,83.
  const ALTURA_QUADRIL = 0.96;
  const ALTURA_OMBRO = 1.49;

  // ---------- Pelve + calção (mais baixo e justo) ----------
  const pelve = new THREE.Mesh(
    geometriaPerfil([
      [-0.17, 0.168], [-0.11, 0.182], [-0.03, 0.180],
      [0.04, 0.170], [0.09, 0.161], [0.12, 0.158]
    ], 0.70, function (x, y, z) {
      if (z < 0) {
        // Glúteo: volume atrás, no meio da pelve.
        const gluteo = Math.exp(-Math.pow((y + 0.05) / 0.075, 2));
        return [x, z - 0.020 * gluteo * Math.max(0, 1 - Math.pow(x / 0.19, 2))];
      }
      // Frente do calção plana.
      return [x, z * 0.92];
    }),
    matCalcao
  );
  pelve.position.y = ALTURA_QUADRIL;
  pelve.castShadow = true;
  pelve.receiveShadow = true;
  corpo.add(pelve);
  // Cós elástico na cintura (1,08 m), com a camisa por cima da borda.
  const cosCalcao = anel(0.160, 0.020, 0.70, matDetalhe, ALTURA_QUADRIL + 0.115);
  corpo.add(cosCalcao);

  // ---------- Tronco: camisa-casca sobre forma atlética ----------
  // Grupo na altura do quadril; aplicarPose escala p/ respirar.
  const tronco = new THREE.Group();
  tronco.position.y = ALTURA_QUADRIL;
  corpo.add(tronco);

  const camisa = new THREE.Mesh(
    geometriaPerfil([
      [-0.045, 0.172], [0.0, 0.163], [0.07, 0.154], [0.13, 0.152],
      [0.20, 0.164], [0.27, 0.188], [0.34, 0.203], [0.40, 0.200],
      [0.46, 0.182], [0.51, 0.140], [0.545, 0.092], [0.56, 0.080]
    ], 0.68, function (x, y, z) {
      let novoZ = z;
      if (z > 0) {
        // Peitoral projetado; abdômen plano e recolhido (sem barriga).
        const peitoral = Math.exp(-Math.pow((y - 0.35) / 0.085, 2));
        novoZ += 0.020 * peitoral * Math.max(0, 1 - Math.pow(x / 0.21, 2));
        if (y < 0.20) novoZ *= curva([[-0.045, 0.94], [0.08, 0.86], [0.20, 0.96]], y);
      } else {
        // Dorsal levemente projetado nas costas.
        const dorsal = Math.exp(-Math.pow((y - 0.36) / 0.11, 2));
        novoZ -= 0.014 * dorsal * Math.max(0, 1 - Math.pow(x / 0.21, 2));
      }
      // Dobras de tecido: ondulação radial fina, mais forte perto
      // da barra e da cintura, quase some no peito esticado.
      const angulo = Math.atan2(x, novoZ);
      const forcaDobra = curva([[-0.045, 0.010], [0.10, 0.007], [0.30, 0.0025], [0.56, 0.001]], y);
      const ondulacao = 1 + Math.sin(angulo * 16 + y * 7) * forcaDobra;
      return [x * ondulacao, novoZ * ondulacao];
    }),
    matCamisaNumero
  );
  camisa.castShadow = true;
  camisa.receiveShadow = true;
  tronco.add(camisa);

  // Peitorais sob a camisa (volume que a casca acompanha) e barra.
  [-1, 1].forEach(function (lado) {
    tronco.add(volume(0.085, [1.05, 0.78, 0.55], matCamisa,
      lado * 0.088, 0.345, 0.098, [0.12, lado * -0.18, lado * 0.10]));
  });
  tronco.add(anel(0.171, 0.013, 0.68, matCamisa, -0.040));

  // Trapézios: rampa do pescoço aos ombros sob a camisa.
  [-1, 1].forEach(function (lado) {
    tronco.add(volume(0.105, [1.35, 0.52, 0.78], matCamisa,
      lado * 0.105, 0.505, -0.012, [0, 0, lado * -0.42]));
  });
  // Gola verde ao redor do pescoço.
  tronco.add(anel(0.082, 0.017, 0.74, matDetalhe, 0.555));

  // ---------- Pescoço e cabeça realistas ----------
  const pescoco = new THREE.Mesh(
    geometriaPerfil([
      [-0.075, 0.066], [-0.03, 0.056], [0.03, 0.052], [0.075, 0.056]
    ], 0.86),
    matPele
  );
  pescoco.position.y = ALTURA_OMBRO + 0.075;
  pescoco.castShadow = true;
  corpo.add(pescoco);
  // Esternocleidomastoides: cordões do pescoço até atrás da mandíbula.
  [-1, 1].forEach(function (lado) {
    const cordao = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.085, 4, 10), matPele);
    cordao.position.set(lado * 0.038, ALTURA_OMBRO + 0.075, 0.030);
    cordao.rotation.set(0.35, 0, lado * 0.38);
    cordao.castShadow = true;
    corpo.add(cordao);
  });

  const cabeca = new THREE.Group();
  cabeca.position.y = 1.695; // centro da cabeça; topo ~1,83 m
  corpo.add(cabeca);

  // Crânio + mandíbula/queixo: cabeça de adulto, não bola.
  const cranio = volume(0.105, [0.78, 1.04, 0.90], matPele, 0, 0.012, -0.004);
  cabeca.add(cranio);
  const mandibula = volume(0.072, [0.80, 0.92, 0.88], matPele, 0, -0.072, 0.010);
  cabeca.add(mandibula);
  const queixo = volume(0.034, [0.85, 0.72, 0.80], matPele, 0, -0.122, 0.040);
  cabeca.add(queixo);
  // Maçãs do rosto e arco da sobrancelha.
  [-1, 1].forEach(function (lado) {
    cabeca.add(volume(0.034, [0.85, 0.70, 0.65], matPele, lado * 0.052, -0.038, 0.058));
  });
  cabeca.add(volume(0.052, [1.25, 0.42, 0.55], matPele, 0, 0.028, 0.072));

  // Olhos com branco e íris, pálpebra superior e sobrancelha.
  const matOlhoBranco = material(0xf4f1ea, { roughness: 0.32, flatShading: false });
  const matIris = material(0x2a1a10, { roughness: 0.25, flatShading: false });
  [-1, 1].forEach(function (lado) {
    const branco = volume(0.0165, [1.25, 0.72, 0.55], matOlhoBranco, lado * 0.034, 0.004, 0.082);
    branco.castShadow = false;
    cabeca.add(branco);
    const iris = volume(0.0085, [1, 1, 0.45], matIris, lado * 0.034, 0.004, 0.092);
    iris.castShadow = false;
    cabeca.add(iris);
    const palpebra = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.030, 4, 8), matPele);
    palpebra.rotation.z = Math.PI / 2;
    palpebra.position.set(lado * 0.034, 0.016, 0.086);
    cabeca.add(palpebra);
    const sobrancelha = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.038, 4, 8), matCabelo);
    sobrancelha.rotation.z = Math.PI / 2 + lado * 0.10;
    sobrancelha.position.set(lado * 0.036, 0.038, 0.084);
    cabeca.add(sobrancelha);
    // Orelha achatada com borda.
    const orelha = volume(0.030, [0.38, 1, 0.62], matPele, lado * 0.082, -0.012, -0.002);
    cabeca.add(orelha);
  });

  // Nariz com dorso, ponta e base; lábios.
  const dorsoNariz = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.042, 4, 10), matPele);
  dorsoNariz.position.set(0, -0.018, 0.088);
  dorsoNariz.rotation.x = 0.42;
  cabeca.add(dorsoNariz);
  cabeca.add(volume(0.016, [0.95, 0.80, 0.85], matPele, 0, -0.050, 0.096));
  cabeca.add(volume(0.020, [1.15, 0.55, 0.70], matPele, 0, -0.064, 0.084));
  const matLabio = material(0x9a5a44, { roughness: 0.55, flatShading: false });
  const labioSuperior = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.030, 4, 8), matLabio);
  labioSuperior.rotation.z = Math.PI / 2;
  labioSuperior.position.set(0, -0.092, 0.072);
  cabeca.add(labioSuperior);
  const labioInferior = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.026, 4, 8), matLabio);
  labioInferior.rotation.z = Math.PI / 2;
  labioInferior.position.set(0, -0.104, 0.070);
  cabeca.add(labioInferior);

  // Cabelo com volume: calota, nuca, laterais e mechas da frente.
  const calota = new THREE.Mesh(
    new THREE.SphereGeometry(0.110, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.58),
    matCabelo
  );
  calota.position.set(0, 0.026, -0.010);
  calota.rotation.x = -0.30;
  calota.scale.set(0.80, 1.02, 0.92);
  calota.castShadow = true;
  cabeca.add(calota);
  cabeca.add(volume(0.088, [0.86, 0.92, 0.80], matCabelo, 0, -0.018, -0.038)); // nuca
  [-1, 1].forEach(function (lado) {
    cabeca.add(volume(0.052, [0.55, 1.05, 0.95], matCabelo, lado * 0.072, 0.018, -0.018));
    // Costeleta curta.
    const costeleta = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.034, 4, 8), matCabelo);
    costeleta.position.set(lado * 0.079, -0.040, 0.028);
    cabeca.add(costeleta);
  });
  // Mechas penteadas para trás na frente.
  for (let i = -2; i <= 2; i++) {
    const mecha = volume(0.040, [0.72, 0.34, 1.25], matCabelo,
      i * 0.030, 0.098 - Math.abs(i) * 0.008, 0.038, [-0.38, i * 0.10, i * -0.06]);
    cabeca.add(mecha);
  }

  // ---------- Braços anatômicos ----------
  function criarBraco(lado) {
    const ombro = new THREE.Group();
    ombro.position.set(lado * 0.205, ALTURA_OMBRO, 0);
    corpo.add(ombro);

    // Deltoide sob a manga.
    ombro.add(volume(0.072, [0.95, 1.02, 0.98], matCamisa, lado * 0.012, -0.028, 0));
    // Manga da camisa: casca cônica com folga e punho verde.
    const manga = membroAnatomico(0.20, [
      [0, 0.084], [0.35, 0.080], [0.8, 0.070], [1, 0.066]
    ], 0.94, null, matCamisa);
    manga.position.y = 0.035;
    manga.material = matCamisa;
    ombro.add(manga);
    const punhoManga = anel(0.066, 0.014, 0.94, matDetalhe, -0.160);
    ombro.add(punhoManga);

    // Braço: bíceps na frente, tríceps atrás, afunila no cotovelo.
    const braco = membroAnatomico(0.30, [
      [0, 0.030], [0.10, 0.058], [0.32, 0.062], [0.62, 0.052],
      [0.88, 0.044], [1, 0.036]
    ], 0.92, function (f) {
      return curva([[0, 0], [0.3, 0.008], [0.7, -0.004], [1, 0]], f);
    }, matPele);
    ombro.add(braco);
    ombro.add(volume(0.052, [0.82, 1.45, 0.72], matPele, 0, -0.115, 0.026));  // bíceps
    ombro.add(volume(0.050, [0.85, 1.55, 0.70], matPele, 0, -0.135, -0.028)); // tríceps

    const cotovelo = new THREE.Group();
    cotovelo.position.y = -0.30;
    ombro.add(cotovelo);
    cotovelo.add(volume(0.042, [0.92, 0.95, 0.92], matPele, 0, 0, -0.004));

    // Antebraço: barriga muscular perto do cotovelo, pulso fino.
    const antebraco = membroAnatomico(0.27, [
      [0, 0.034], [0.12, 0.050], [0.30, 0.052], [0.58, 0.041],
      [0.85, 0.032], [1, 0.027]
    ], 0.90, function (f) {
      return curva([[0, 0], [0.25, 0.006], [1, 0]], f);
    }, matPele);
    cotovelo.add(antebraco);
    cotovelo.add(volume(0.040, [0.80, 1.50, 0.72], matPele, lado * 0.014, -0.075, 0.016));

    // Mão: palma, quatro dedos levemente curvados e polegar.
    const mao = new THREE.Group();
    mao.position.y = -0.27;
    cotovelo.add(mao);
    mao.add(volume(0.052, [0.74, 1.55, 0.42], matPele, 0, -0.055, 0.002));
    const comprimentosDedos = [0.058, 0.068, 0.064, 0.050];
    comprimentosDedos.forEach(function (comprimento, i) {
      const dedo = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.0095, comprimento, 4, 10), matPele
      );
      dedo.position.set((i - 1.5) * 0.019, -0.125 - comprimento / 2, 0.006);
      dedo.rotation.x = -0.22; // curvatura natural de repouso
      dedo.castShadow = true;
      mao.add(dedo);
    });
    const polegar = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.048, 4, 10), matPele);
    polegar.position.set(lado * -0.040, -0.075, 0.014);
    polegar.rotation.set(-0.30, 0, lado * 0.55);
    polegar.castShadow = true;
    mao.add(polegar);

    return { ombro: ombro, cotovelo: cotovelo };
  }

  // ---------- Pernas anatômicas ----------
  function criarPerna(lado) {
    const quadril = new THREE.Group();
    quadril.position.set(lado * 0.095, ALTURA_QUADRIL, 0);
    corpo.add(quadril);

    // Boca do calção justa acompanhando a coxa até o meio dela.
    const bocaCalcao = membroAnatomico(0.26, [
      [0, 0.108], [0.4, 0.104], [0.85, 0.100], [1, 0.102]
    ], 0.88, null, matCalcao);
    bocaCalcao.position.y = 0.02;
    quadril.add(bocaCalcao);
    const barraCalcao = anel(0.101, 0.013, 0.88, matDetalhe, -0.235);
    quadril.add(barraCalcao);

    // Coxa: quadríceps volumoso na frente, posterior atrás,
    // afunilando até o joelho (0,46 m).
    const coxa = membroAnatomico(0.46, [
      [0, 0.052], [0.10, 0.090], [0.30, 0.094], [0.55, 0.082],
      [0.80, 0.066], [0.95, 0.057], [1, 0.050]
    ], 0.92, function (f) {
      return curva([[0, 0], [0.3, 0.012], [0.7, 0.004], [1, 0]], f);
    }, matPele);
    quadril.add(coxa);
    quadril.add(volume(0.068, [0.92, 1.85, 0.72], matPele, 0, -0.185, 0.038));  // quadríceps
    quadril.add(volume(0.062, [0.90, 1.80, 0.70], matPele, 0, -0.200, -0.040)); // posterior
    // Vasto lateral e medial perto do joelho.
    quadril.add(volume(0.042, [0.75, 1.35, 0.80], matPele, lado * 0.048, -0.330, 0.026));
    quadril.add(volume(0.038, [0.75, 1.25, 0.80], matPele, lado * -0.044, -0.355, 0.028));

    const joelho = new THREE.Group();
    joelho.position.y = -0.46;
    quadril.add(joelho);
    joelho.add(volume(0.056, [0.95, 0.92, 0.92], matPele, 0, 0, 0));
    joelho.add(volume(0.032, [0.85, 1.05, 0.55], matPele, 0, -0.008, 0.044)); // patela

    // Canela com meião: panturrilha alta atrás, tornozelo fino.
    const canela = membroAnatomico(0.41, [
      [0, 0.042], [0.10, 0.058], [0.26, 0.066], [0.48, 0.052],
      [0.72, 0.040], [0.92, 0.034], [1, 0.030]
    ], 0.90, function (f) {
      // Centro empurrado para trás na panturrilha.
      return curva([[0, 0], [0.25, -0.014], [0.6, -0.004], [1, 0]], f);
    }, matMeia);
    joelho.add(canela);
    // Gastrocnêmios (duas cabeças da panturrilha) sob o meião.
    [-1, 1].forEach(function (cabecaMusculo) {
      joelho.add(volume(0.042, [0.72, 1.55, 0.75], matMeia,
        cabecaMusculo * 0.028, -0.115, -0.040));
    });
    // Faixa do meião logo abaixo do joelho.
    const faixaMeia = anel(0.059, 0.016, 0.90, matDetalhe, -0.045);
    joelho.add(faixaMeia);

    // ---------- Chuteira realista ----------
    const tornozelo = new THREE.Group();
    tornozelo.position.y = -0.41; // 0,09 m do chão
    joelho.add(tornozelo);

    // Cano curto ao redor do tornozelo.
    const cano = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.054, 0.075, 20), matChuteira
    );
    cano.scale.set(0.92, 1, 1.05);
    cano.position.set(0, -0.012, -0.008);
    cano.castShadow = true;
    tornozelo.add(cano);
    // Corpo da chuteira: calcanhar, peito do pé e bico afunilado.
    tornozelo.add(volume(0.058, [0.88, 0.78, 1.55], matChuteira, 0, -0.052, 0.018));
    tornozelo.add(volume(0.046, [0.92, 0.62, 1.65], matChuteira, 0, -0.060, 0.105));
    tornozelo.add(volume(0.034, [1.05, 0.58, 1.30], matChuteira, 0, -0.064, 0.168));
    // Sola com bico arredondado (a sola toca o chão em y = -0,09).
    const sola = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.022, 0.27), matDetalhe);
    sola.position.set(0, -0.079, 0.045);
    sola.castShadow = true;
    tornozelo.add(sola);
    const bicoSola = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.022, 20), matDetalhe);
    bicoSola.position.set(0, -0.079, 0.180);
    tornozelo.add(bicoSola);
    // Travas.
    [[-0.032, -0.055], [0.032, -0.055], [-0.036, 0.045], [0.036, 0.045],
     [-0.034, 0.135], [0.034, 0.135], [0, 0.195]].forEach(function (pos) {
      const trava = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.020, 10), matChuteira);
      trava.rotation.x = Math.PI;
      trava.position.set(pos[0], -0.092, pos[1]);
      tornozelo.add(trava);
    });
    // Cadarços: faixas sobre o peito do pé.
    for (let i = 0; i < 4; i++) {
      const cadarco = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.052, 4, 8), matMeia);
      cadarco.rotation.z = Math.PI / 2;
      cadarco.position.set(0, -0.026 - i * 0.007, 0.045 + i * 0.032);
      tornozelo.add(cadarco);
    }
    // Faixa lateral verde.
    const faixaLateral = volume(0.040, [0.28, 0.55, 2.1], matDetalhe, lado * 0.050, -0.055, 0.055);
    tornozelo.add(faixaLateral);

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
// Mesma coreografia aprovada no Modelo A, com amplitudes ajustadas
// às pernas mais longas e aos braços mais próximos do corpo.
function aplicarPose(jogador, pose) {
  const velocidade = pose.velocidade;          // m/s no plano
  const correndo = pose.correndo;              // sprint
  const fase = pose.fase;                      // fase da passada
  const tempo = pose.tempo;                    // relógio, p/ respirar
  const intensidade = limitar(velocidade / 7.2, 0, 1);
  const andando = velocidade > 0.25;

  // Balanço vertical e respiração (mais contidos no corpo adulto).
  const balanco = andando
    ? Math.abs(Math.sin(fase)) * (0.025 + intensidade * 0.055)
    : Math.sin(tempo * 2.1) * 0.008;
  jogador.corpo.position.y = balanco;
  const respiracao = andando ? 0 : Math.sin(tempo * 2.1) * 0.009;
  jogador.tronco.scale.set(1 + respiracao, 1, 1 + respiracao * 1.6);

  // Inclinação para a frente: mais no sprint e ao acelerar.
  let inclinacao = andando ? 0.05 + intensidade * (correndo ? 0.26 : 0.14) : 0.012;
  let giroCorpo = andando ? Math.sin(fase) * 0.08 * (0.4 + intensidade) : 0;

  const balancoPerna = andando ? 0.34 + intensidade * 0.72 : 0;
  const balancoBraco = andando ? 0.30 + intensidade * 0.62 : 0.03;
  const seno = Math.sin(fase);

  // Pernas opostas; joelho dobra quando a perna volta para trás
  // e levanta para a próxima passada.
  let quadrilE = -seno * balancoPerna;
  let quadrilD = seno * balancoPerna;
  let joelhoE = andando ? 0.14 + Math.max(0, Math.sin(fase - 0.7)) * (0.5 + intensidade * 0.95) : 0.03;
  let joelhoD = andando ? 0.14 + Math.max(0, Math.sin(fase + Math.PI - 0.7)) * (0.5 + intensidade * 0.95) : 0.03;
  let tornozeloE = -quadrilE * 0.45 - joelhoE * 0.25;
  let tornozeloD = -quadrilD * 0.45 - joelhoD * 0.25;

  // Braços opostos às pernas, cotovelo dobrado correndo.
  let ombroE = seno * balancoBraco;
  let ombroD = -seno * balancoBraco;
  let ombroEZ = 0.10;   // afastamento natural do corpo
  let ombroDZ = -0.10;
  let cotoveloE = -(0.28 + intensidade * 0.78) + (andando ? Math.max(0, -seno) * 0.25 : 0);
  let cotoveloD = -(0.28 + intensidade * 0.78) + (andando ? Math.max(0, seno) * 0.25 : 0);

  // Cabeça estável, olhando para a frente do movimento.
  let cabecaX = -inclinacao * 0.55;
  let cabecaY = andando ? -giroCorpo * 0.7 : Math.sin(tempo * 0.6) * 0.08;

  // ---- Chute: arma para trás, estica a perna direita, volta ----
  if (pose.chute >= 0) {
    const t = pose.chute;
    quadrilD = curva([[0, quadrilD], [0.32, 0.95], [0.52, -1.3], [0.72, -0.85], [1, 0]], t);
    joelhoD = curva([[0, joelhoD], [0.32, 1.3], [0.52, 0.06], [0.72, 0.35], [1, 0.03]], t);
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
    new THREE.SphereGeometry(RAIO_BOLA, 24, 18),
    new THREE.MeshStandardMaterial({ map: textura, roughness: 0.45 })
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
