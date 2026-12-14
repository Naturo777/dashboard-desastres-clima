/* Plano de fundo: tempestade à noite, com nuvens carregadas, chuva inclinada e raios.
   Tudo desenhado em canvas, sem imagens externas. Três camadas:
   - céu e nuvens escuras: desenhados uma vez; o deslizar das nuvens é CSS (vai para a GPU);
   - nuvens acesas: a mesma cena iluminada por dentro; o clarão do raio só muda a opacidade;
   - chuva e raio: a única camada redesenhada a cada quadro (~30 fps).
   Segurança: os clarões têm no máximo 75% de intensidade, 1 ou 2 pulsos por raio, com
   vários segundos entre raios (WCAG 2.3.1 limita a 3 por segundo). Com prefers-reduced-motion, ou se a pessoa desligar no
   botão, o céu fica parado e sem clarões. */
"use strict";
(() => {
  const caixa = document.getElementById("fundoTempestade");
  if (!caixa || !document.createElement("canvas").getContext) return;
  const botao = document.getElementById("btnRaios");
  const reduzirSistema = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let desligado = reduzirSistema || localStorage.getItem("raios") === "off";
  const rnd = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;

  const camada = (cls) => { const c = document.createElement("canvas"); c.className = cls; caixa.appendChild(c); return c; };
  const telaCeu = camada("ceu");
  const telaAcesa = camada("acesa");
  const telaChuva = camada("chuva");
  const cC = telaChuva.getContext("2d");

  let W = 0, H = 0, larguraCss = 0, alturaCss = 0;
  let gotas = [];
  let raio = null;           // { caminhos, vida }
  let clarao = 0;            // 0 a 1
  let pulsos = [];
  let proximoRaio = 0;
  let raf = 0, ultimo = 0;

  function bolha(c, x, y, r, rgb, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.55, `rgba(${rgb},${a * 0.55})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }

  // Céu + nuvens (escuras ou acesas). Meia resolução: as nuvens são desfocadas de qualquer jeito.
  function desenharCeu(tela, acesa) {
    const w = Math.round(larguraCss * 1.25 * 0.5), h = Math.round(alturaCss * 0.5);
    tela.width = w; tela.height = h;
    const c = tela.getContext("2d");
    if (!acesa) {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#03050a");
      g.addColorStop(0.55, "#0a0f1c");
      g.addColorStop(1, "#141d30");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      const hz = c.createLinearGradient(0, h * 0.75, 0, h);
      hz.addColorStop(0, "rgba(70,90,130,0)");
      hz.addColorStop(1, "rgba(70,90,130,0.25)");
      c.fillStyle = hz;
      c.fillRect(0, h * 0.75, w, h * 0.25);
    }
    const u = Math.max(w, h) / 12;
    let s = 1234;
    const r01 = () => ((s = (s * 16807) % 2147483647) / 2147483647); // pseudoaleatório fixo: as duas versões coincidem
    // cada "rolo" de nuvem: massa escura e topo mais claro, iluminado de baixo pela cidade
    for (let i = 0; i < 230; i++) {
      const x = r01() * w * 1.05 - w * 0.025;
      const y = Math.pow(r01(), 1.35) * h * 0.82 - u * 0.3;
      const r = u * (0.35 + r01() * 0.9);
      if (acesa) {
        bolha(c, x, y - r * 0.25, r * 0.85, "185,205,250", 0.22);
      } else {
        bolha(c, x, y, r, "6,9,17", 0.62);
        bolha(c, x - r * 0.1, y - r * 0.3, r * 0.65, "52,64,92", 0.28);
      }
    }
    if (acesa) {
      c.fillStyle = "rgba(170,190,235,0.12)";
      c.fillRect(0, 0, w, h);
    }
  }

  // Raio por deslocamento de ponto médio, com ramificações
  function gerarRaio() {
    const caminhos = [];
    const x0 = rnd(W * 0.12, W * 0.88);
    const y0 = rnd(-H * 0.02, H * 0.1);
    const x1 = x0 + rnd(-W * 0.15, W * 0.15);
    const y1 = rnd(H * 0.65, H * 1.02);
    function segmento(ax, ay, bx, by, desvio, nivel, espessura) {
      let pts = [[ax, ay], [bx, by]];
      let d = desvio;
      for (let k = 0; k < 7; k++) {
        const novo = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
          const [px, py] = pts[i], [qx, qy] = pts[i + 1];
          novo.push([(px + qx) / 2 + rnd(-d, d), (py + qy) / 2 + rnd(-d * 0.3, d * 0.3)], pts[i + 1]);
        }
        pts = novo;
        d *= 0.55;
      }
      caminhos.push({ pts, espessura });
      if (nivel < 2) {
        const ramos = nivel === 0 ? Math.floor(rnd(2, 5)) : Math.floor(rnd(0, 2));
        for (let r = 0; r < ramos; r++) {
          const [sx, sy] = pts[Math.floor(rnd(pts.length * 0.15, pts.length * 0.7))];
          const comp = (by - ay) * rnd(0.2, 0.45);
          segmento(sx, sy, sx + rnd(-comp, comp) * 0.8, sy + comp, desvio * 0.5, nivel + 1, espessura * 0.5);
        }
      }
    }
    segmento(x0, y0, x1, y1, W * 0.05, 0, 2.4);
    return { caminhos, vida: 1 };
  }

  function desenharRaio(r) {
    cC.save();
    cC.lineCap = "round";
    cC.lineJoin = "round";
    const tracar = () => {
      for (const c of r.caminhos) {
        cC.moveTo(c.pts[0][0], c.pts[0][1]);
        for (let i = 1; i < c.pts.length; i++) cC.lineTo(c.pts[i][0], c.pts[i][1]);
      }
    };
    // brilho largo (um só traço, com sombra) e núcleo fino
    cC.shadowColor = "rgba(160,190,255,0.9)";
    cC.shadowBlur = 24;
    cC.strokeStyle = `rgba(150,180,255,${0.35 * r.vida})`;
    cC.lineWidth = 5;
    cC.beginPath(); tracar(); cC.stroke();
    cC.shadowBlur = 6;
    cC.strokeStyle = `rgba(240,245,255,${r.vida})`;
    cC.lineWidth = 1.6;
    cC.beginPath(); tracar(); cC.stroke();
    cC.restore();
  }

  function novaGota(qualquerAltura) {
    return { x: rnd(-W * 0.1, W * 1.2), y: qualquerAltura ? rnd(0, H) : rnd(-H * 0.2, 0), v: rnd(14, 24), c: rnd(10, 22), k: Math.floor(rnd(0, 3)) };
  }

  const VENTO = 0.22; // inclinação da chuva
  const ALFAS = [0.14, 0.22, 0.32];

  function pintar() {
    cC.clearRect(0, 0, W, H);
    if (raio && raio.vida > 0) desenharRaio(raio);
    cC.lineCap = "round";
    cC.lineWidth = 1;
    // toda a chuva em 3 traços (um por intensidade): bem mais leve que um traço por gota
    for (let k = 0; k < 3; k++) {
      cC.strokeStyle = `rgba(190,205,235,${Math.min(0.9, ALFAS[k] + clarao * 0.3)})`;
      cC.beginPath();
      for (const g of gotas) {
        if (g.k !== k) continue;
        cC.moveTo(g.x, g.y);
        cC.lineTo(g.x - g.c * VENTO, g.y + g.c);
      }
      cC.stroke();
    }
    telaAcesa.style.opacity = clarao.toFixed(3);
  }

  function passo(t, dt) {
    const f = dt / 33; // gotas andam pelo tempo, não pelo número de quadros
    for (const g of gotas) {
      g.y += g.v * f;
      g.x -= g.v * VENTO * f;
      if (g.y > H || g.x < -W * 0.15) Object.assign(g, novaGota(false));
    }
    // um raio: 1 ou 2 pulsos de clarão (bem abaixo do limite de 3 por segundo)
    if (t >= proximoRaio) {
      raio = Math.random() < 0.25 ? null : gerarRaio(); // às vezes só um clarão dentro das nuvens
      pulsos = Math.random() < 0.6 ? [t, t + rnd(160, 220)] : [t];
      proximoRaio = t + rnd(4500, 9000);
    }
    let aceso = false;
    for (const p of pulsos) if (t >= p && t < p + 90) aceso = true;
    pulsos = pulsos.filter((p) => t < p + 90);
    clarao = aceso ? 0.75 : clarao * Math.pow(0.86, f);
    if (raio) {
      raio.vida -= (pulsos.length ? 0.6 : 3) * (dt / 1000);
      if (raio.vida <= 0) raio = null;
    }
  }

  function quadro(t) {
    raf = requestAnimationFrame(quadro);
    const dt = Math.min(200, t - ultimo);
    if (dt < 33) return; // ~30 fps
    ultimo = t;
    passo(t, dt);
    pintar();
  }

  function montar() {
    larguraCss = document.documentElement.clientWidth;
    alturaCss = Math.max(innerHeight, alturaCss);
    W = telaChuva.width = larguraCss;
    H = telaChuva.height = alturaCss;
    desenharCeu(telaCeu, false);
    desenharCeu(telaAcesa, true);
    const n = Math.round((W * H) / (innerWidth < 760 ? 4200 : 2600));
    gotas = Array.from({ length: n }, () => novaGota(true));
    proximoRaio = performance.now() + rnd(1500, 3000);
  }

  function parar() { cancelAnimationFrame(raf); raf = 0; }
  function rodar() {
    caixa.classList.toggle("parado", desligado);
    if (!desligado && !document.hidden && !raf) { ultimo = performance.now(); raf = requestAnimationFrame(quadro); }
  }
  function estatico() { clarao = 0; raio = null; pulsos = []; pintar(); caixa.classList.add("parado"); }

  function iniciar() {
    parar();
    montar();
    if (desligado) estatico(); else rodar();
  }

  function atualizarBotao() {
    if (!botao) return;
    botao.setAttribute("aria-pressed", String(!desligado));
    botao.querySelector("span").textContent = desligado ? "Tempestade parada" : "Tempestade animada";
  }
  if (botao) {
    botao.hidden = false;
    atualizarBotao();
    botao.addEventListener("click", () => {
      desligado = !desligado;
      localStorage.setItem("raios", desligado ? "off" : "on");
      atualizarBotao();
      if (desligado) { parar(); estatico(); } else { proximoRaio = performance.now() + 1200; rodar(); }
    });
  }

  let espera = 0;
  addEventListener("resize", () => {
    if (document.documentElement.clientWidth === larguraCss && innerHeight <= alturaCss) return;
    clearTimeout(espera);
    espera = setTimeout(() => { if (document.documentElement.clientWidth !== larguraCss) alturaCss = 0; iniciar(); }, 200);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) parar(); else rodar(); });

  iniciar();
})();
