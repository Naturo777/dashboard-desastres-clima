/* Dashboard: danos causados por eventos climáticos no Brasil por estação do ano.
   Lê data/dados.json (gerado por scripts/etl.py) e redesenha tudo a cada filtro. */
"use strict";

const ESTACAO_CORES = {
  "Verão": "#ec4647",
  "Outono": "#f2a600",
  "Inverno": "#257de0",
  "Primavera": "#008a17",
};
const COR_UNICA = "#404e67";
// Mapa de calor em violeta: não se confunde com o azul do inverno. Texto escuro até o
// índice 5 e branco do 6 em diante (contraste de pelo menos 4,5:1 nos dois casos).
const RAMPA_CALOR = ["#f3f1fc", "#e2ddf7", "#cdc5f0", "#b5a9e7", "#9b8cdc", "#8b7bd5", "#6a56c0", "#5542a8", "#42318c", "#30226d"];
const TEXTO_BRANCO_A_PARTIR = 6;
// Preposição e artigo de cada estação ("no verão", "na primavera")
const NA_ESTACAO = { "Verão": "no verão", "Outono": "no outono", "Inverno": "no inverno", "Primavera": "na primavera" };
const ARTIGO_ESTACAO = { "Verão": "O verão", "Outono": "O outono", "Inverno": "O inverno", "Primavera": "A primavera" };
const ORDEM_GRUPOS = ["Climatológico", "Hidrológico", "Geológico", "Meteorológico"];

// [rótulo, minúsculo, artigo com preposição "de"]
const METRICAS_LABEL = {
  ocorrencias: ["Ocorrências", "ocorrências", "das"],
  mortos: ["Mortes", "mortes", "das"],
  desabrigados_desalojados: ["Desabrigados e desalojados", "desabrigados e desalojados", "dos"],
  afetados: ["Pessoas afetadas", "pessoas afetadas", "das"],
  danos_economicos: ["Danos e prejuízos", "danos e prejuízos", "dos"],
};

const el = (id) => document.getElementById(id);
const state = { dados: null, idx: {}, charts: {} };

/* ---------- Formatação ---------- */
const nf = new Intl.NumberFormat("pt-BR");
const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const nfPct = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function compacto(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return nf1.format(v / 1e9) + " bi";
  if (a >= 1e6) return nf1.format(v / 1e6) + " mi";
  if (a >= 1e4) return nf1.format(v / 1e3) + " mil";
  return nf.format(Math.round(v));
}
const ehDinheiro = (m) => m === "danos_economicos";
const fmt = (m, v) => (ehDinheiro(m) ? "R$ " + compacto(v) : compacto(v));
const fmtCheio = (m, v) => (ehDinheiro(m) ? "R$ " + nf.format(Math.round(v)) : nf.format(Math.round(v)));
const pct = (v) => nfPct.format(v * 100) + "%";
// Eixos: a mesma unidade em todos os rótulos (antes saía "8.000" ao lado de "10 mil")
function fmtEixo(m, v) {
  const a = Math.abs(v);
  const t = a >= 1e9 ? nf1.format(v / 1e9) + " bi" : a >= 1e6 ? nf1.format(v / 1e6) + " mi" : a >= 1e3 ? nf1.format(v / 1e3) + " mil" : nf.format(v);
  return ehDinheiro(m) ? "R$ " + t : t;
}

/* ---------- Dados ---------- */
function valor(linha, metrica) {
  const i = state.idx;
  if (metrica === "desabrigados_desalojados") return linha[i.desabrigados] + linha[i.desalojados];
  return linha[i[metrica]];
}

function filtros() {
  return {
    ini: +el("fAnoIni").value,
    fim: +el("fAnoFim").value,
    regiao: el("fRegiao").value,
    uf: el("fUf").value,
    tipo: el("fTipo").value,
    metrica: el("fMetrica").value,
  };
}

function filtrar(f, { ignorarTipo = false } = {}) {
  const d = state.dados;
  let tipos = null;
  if (!ignorarTipo && f.tipo) {
    const [k, v] = f.tipo.split(":");
    tipos = new Set(k === "t" ? [+v] : d.tipos.map((t, i) => (d.grupo_do_tipo[t] === v ? i : -1)).filter((i) => i >= 0));
  }
  const ufIdx = f.uf ? d.ufs.indexOf(f.uf) : -1;
  return d.linhas.filter((r) =>
    r[0] >= f.ini && r[0] <= f.fim &&
    (ufIdx < 0 || r[2] === ufIdx) &&
    (!f.regiao || d.regiao_da_uf[d.ufs[r[2]]] === f.regiao) &&
    (!tipos || tipos.has(r[3])));
}

function somaPor(linhas, chave, metrica) {
  const m = new Map();
  for (const r of linhas) {
    const k = chave(r);
    m.set(k, (m.get(k) || 0) + valor(r, metrica));
  }
  return m;
}

/* ---------- Gráficos (Chart.js) ---------- */
function configurarChartJs() {
  Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = "#666666";
  Chart.defaults.borderColor = "#e7e7e7";
  Chart.defaults.animation.duration = 250;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: "#ffffff", titleColor: "#666666", bodyColor: "#191919",
    borderColor: "rgba(11,11,11,0.10)", borderWidth: 1, padding: 10,
    bodyFont: { weight: "600" }, usePointStyle: true, boxPadding: 4,
  });
  Object.assign(Chart.defaults.plugins.legend.labels, { usePointStyle: true, boxWidth: 8, boxHeight: 8 });
}

// Rótulo de valor na ponta de cada barra (gráficos de série única)
const rotuloNaPonta = {
  id: "rotuloNaPonta",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !opts.ativo) return;
    const { ctx } = chart;
    const horizontal = chart.options.indexAxis === "y";
    ctx.save();
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = "#191919";
    chart.getDatasetMeta(0).data.forEach((bar, i) => {
      const texto = opts.formato(chart.data.datasets[0].data[i]);
      if (horizontal) {
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText(texto, bar.x + 6, bar.y);
      } else {
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        ctx.fillText(texto, bar.x, bar.y - 4);
      }
    });
    ctx.restore();
  },
};

function eixoValor(metrica) {
  return {
    beginAtZero: true,
    grid: { color: "#e7e7e7" },
    border: { display: false },
    ticks: { callback: (v) => fmtEixo(metrica, v), maxTicksLimit: 6 },
  };
}
const eixoCategoria = { grid: { display: false }, border: { color: "#c2c2c2" } };

function desenhar(id, config) {
  if (state.charts[id]) state.charts[id].destroy();
  config.plugins = [rotuloNaPonta];
  state.charts[id] = new Chart(el(id), config);
}

/* ---------- Tabelas (sempre via textContent) ---------- */
function tabela(container, cabecalho, linhas, numericas = []) {
  const t = document.createElement("table");
  const thead = t.createTHead().insertRow();
  cabecalho.forEach((h, i) => {
    const th = document.createElement("th");
    th.textContent = h;
    if (numericas.includes(i)) th.className = "num";
    thead.appendChild(th);
  });
  const tb = t.createTBody();
  for (const l of linhas) {
    const tr = tb.insertRow();
    l.forEach((v, i) => {
      const td = tr.insertCell();
      td.textContent = v;
      if (numericas.includes(i)) td.className = "num";
    });
  }
  container.replaceChildren(t);
}

/* ---------- Seções ---------- */
function renderKpis(linhas) {
  const kpis = [
    ["kOcorrencias", "ocorrencias"],
    ["kMortos", "mortos"],
    ["kDesab", "desabrigados_desalojados"],
    ["kDanos", "danos_economicos"],
  ];
  const estacoes = state.dados.estacoes;
  for (const [id, m] of kpis) {
    const porEst = somaPor(linhas, (r) => r[1], m);
    const total = [...porEst.values()].reduce((a, b) => a + b, 0);
    el(id).textContent = fmt(m, total);
    el(id).title = fmtCheio(m, total);
    let pico = -1, picoV = -1;
    porEst.forEach((v, k) => { if (v > picoV) { picoV = v; pico = k; } });
    el(id + "Foot").textContent = total > 0
      ? `Maior parte ${NA_ESTACAO[estacoes[pico]]}: ${pct(picoV / total)}`
      : "Sem registros no recorte";
  }
}

function renderAnual(linhas, f) {
  const d = state.dados;
  const anos = [];
  for (let a = f.ini; a <= f.fim; a++) anos.push(a);
  const mapa = somaPor(linhas, (r) => r[0] * 10 + r[1], f.metrica);
  const datasets = d.estacoes.map((e, ei) => ({
    label: e,
    data: anos.map((a) => mapa.get(a * 10 + ei) || 0),
    borderColor: ESTACAO_CORES[e],
    backgroundColor: ESTACAO_CORES[e],
    borderWidth: 2,
    pointRadius: 0,
    pointHoverRadius: 5,
    pointHoverBorderWidth: 2,
    pointHoverBorderColor: "#ffffff",
    cubicInterpolationMode: "monotone",
  }));
  desenhar("cAnual", {
    type: "line",
    data: { labels: anos, datasets },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "start" },
        tooltip: { callbacks: { label: (c) => ` ${fmt(f.metrica, c.parsed.y)}  ${c.dataset.label}` } },
      },
      scales: { x: eixoCategoria, y: eixoValor(f.metrica) },
    },
  });
  tabela(el("tblAnual"), ["Ano", ...d.estacoes],
    anos.map((a, i) => [a, ...datasets.map((ds) => fmtCheio(f.metrica, ds.data[i]))]), [1, 2, 3, 4]);
}

function renderEstacao(linhas, f) {
  const d = state.dados;
  const mapa = somaPor(linhas, (r) => r[1], f.metrica);
  const valores = d.estacoes.map((_, i) => mapa.get(i) || 0);
  const total = valores.reduce((a, b) => a + b, 0);
  desenhar("cEstacao", {
    type: "bar",
    data: {
      labels: d.estacoes,
      datasets: [{
        data: valores,
        backgroundColor: d.estacoes.map((e) => ESTACAO_CORES[e]),
        borderRadius: 4, borderSkipped: "start", maxBarThickness: 24,
      }],
    },
    options: {
      indexAxis: "y",
      maintainAspectRatio: false,
      layout: { padding: { right: 64 } },
      plugins: {
        legend: { display: false },
        rotuloNaPonta: { ativo: true, formato: (v) => fmt(f.metrica, v) },
        tooltip: { callbacks: { label: (c) => ` ${fmtCheio(f.metrica, c.parsed.x)} (${pct(total ? c.parsed.x / total : 0)})` } },
      },
      scales: { x: { ...eixoValor(f.metrica), display: false }, y: { ...eixoCategoria, border: { display: false } } },
    },
  });
  const [, nome, artigo] = METRICAS_LABEL[f.metrica];
  if (total > 0) {
    const i = valores.indexOf(Math.max(...valores));
    el("leadEstacao").textContent =
      `${ARTIGO_ESTACAO[d.estacoes[i]]} concentra ${pct(valores[i] / total)} ${artigo} ${nome} no recorte.`;
  } else {
    el("leadEstacao").textContent = "Sem registros no recorte selecionado.";
  }
  tabela(el("tblEstacao"), ["Estação", METRICAS_LABEL[f.metrica][0], "Participação"],
    d.estacoes.map((e, i) => [e, fmtCheio(f.metrica, valores[i]), pct(total ? valores[i] / total : 0)]), [1, 2]);
}

// t de 0 a 1 (participação / 70%) vira um degrau da rampa
const indiceRampa = (t) => Math.min(RAMPA_CALOR.length - 1, Math.floor(t * RAMPA_CALOR.length));
function corDaRampa(t) {
  const i = indiceRampa(t);
  return { fundo: RAMPA_CALOR[i], texto: i >= TEXTO_BRANCO_A_PARTIR ? "#ffffff" : "#191919" };
}

function legendaCalor() {
  const leg = document.createElement("div");
  leg.className = "heat-legend";
  leg.setAttribute("aria-hidden", "true");
  const rot = document.createElement("span");
  rot.textContent = "Participação na linha:";
  leg.appendChild(rot);
  const passos = document.createElement("span");
  passos.className = "heat-steps";
  RAMPA_CALOR.forEach((c, i) => {
    const b = document.createElement("i");
    b.style.background = c;
    b.title = `${nf.format(i * 7)}% a ${i === RAMPA_CALOR.length - 1 ? "100" : nf.format((i + 1) * 7)}%`;
    passos.appendChild(b);
  });
  const ini = document.createElement("small");
  ini.textContent = "0%";
  const fim = document.createElement("small");
  fim.textContent = "70% ou mais";
  leg.append(ini, passos, fim);
  return leg;
}

function renderHeatmap(f) {
  const d = state.dados;
  const linhas = filtrar(f, { ignorarTipo: true });
  const porTipo = new Map();
  for (const r of linhas) {
    if (!porTipo.has(r[3])) porTipo.set(r[3], [0, 0, 0, 0]);
    porTipo.get(r[3])[r[1]] += valor(r, "ocorrencias");
  }
  const wrap = el("heatmap");
  if (!porTipo.size) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Sem registros no recorte selecionado.";
    wrap.replaceChildren(p);
    return;
  }
  const t = document.createElement("table");
  t.className = "heatmap";
  const head = t.createTHead().insertRow();
  const th0 = document.createElement("th");
  th0.textContent = "Tipo de evento";
  head.appendChild(th0);
  for (const e of d.estacoes) {
    const th = document.createElement("th");
    th.className = "season";
    const key = document.createElement("span");
    key.className = "key";
    key.style.background = ESTACAO_CORES[e];
    th.append(key, e);
    head.appendChild(th);
  }
  const thT = document.createElement("th");
  thT.className = "num";
  thT.textContent = "Ocorrências";
  head.appendChild(thT);

  const tb = t.createTBody();
  const tip = el("heatTip");
  let grupoAtual = null;
  // agrupa pela ordem dos grupos (os índices dos tipos seguem a ordem alfabética do ETL)
  const ordem = d.tipos.map((_, i) => i).filter((i) => porTipo.has(i))
    .sort((a, b) => ORDEM_GRUPOS.indexOf(d.grupo_do_tipo[d.tipos[a]]) - ORDEM_GRUPOS.indexOf(d.grupo_do_tipo[d.tipos[b]]) || a - b);
  for (const ti of ordem) {
    const grupo = d.grupo_do_tipo[d.tipos[ti]];
    if (grupo !== grupoAtual) {
      grupoAtual = grupo;
      const gr = tb.insertRow();
      gr.className = "group-row";
      const gth = document.createElement("th");
      gth.colSpan = 6;
      gth.textContent = grupo;
      gr.appendChild(gth);
    }
    const vals = porTipo.get(ti);
    const total = vals.reduce((a, b) => a + b, 0);
    const tr = tb.insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = d.tipos[ti];
    tr.appendChild(th);
    vals.forEach((v, ei) => {
      const share = total ? v / total : 0;
      const td = tr.insertCell();
      const c = corDaRampa(Math.min(share / 0.7, 1));
      td.style.background = c.fundo;
      td.style.color = c.texto;
      td.textContent = pct(share);
      td.tabIndex = 0;
      const mostrar = (x, y) => {
        tip.replaceChildren();
        const s = document.createElement("strong");
        s.textContent = `${pct(share)} · ${nf.format(v)} ocorrências`;
        tip.append(s, `${d.tipos[ti]} ${NA_ESTACAO[d.estacoes[ei]]}`);
        tip.hidden = false;
        tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + "px";
        tip.style.top = y + 14 + "px";
      };
      td.addEventListener("pointermove", (ev) => mostrar(ev.clientX, ev.clientY));
      td.addEventListener("focus", () => { const b = td.getBoundingClientRect(); mostrar(b.right, b.top); });
      td.addEventListener("pointerleave", () => { tip.hidden = true; });
      td.addEventListener("blur", () => { tip.hidden = true; });
    });
    const tdT = tr.insertCell();
    tdT.className = "total";
    tdT.textContent = nf.format(total);
  }
  wrap.replaceChildren(legendaCalor(), t);
}

function renderRegiao(linhas, f) {
  const d = state.dados;
  const regioes = ["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"];
  const mapa = somaPor(linhas, (r) => d.regiao_da_uf[d.ufs[r[2]]] + "|" + r[1], f.metrica);
  const datasets = d.estacoes.map((e, ei) => ({
    label: e,
    data: regioes.map((rg) => mapa.get(rg + "|" + ei) || 0),
    backgroundColor: ESTACAO_CORES[e],
    borderRadius: 4, borderSkipped: "start", maxBarThickness: 24,
    borderWidth: { top: 0, bottom: 0, left: 0, right: 2 }, borderColor: "#ffffff",
  }));
  desenhar("cRegiao", {
    type: "bar",
    data: { labels: regioes, datasets },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", align: "start" },
        tooltip: { mode: "index", callbacks: { label: (c) => ` ${fmt(f.metrica, c.parsed.y)}  ${c.dataset.label}` } },
      },
      scales: { x: eixoCategoria, y: eixoValor(f.metrica) },
    },
  });
  tabela(el("tblRegiao"), ["Região", ...d.estacoes],
    regioes.map((rg, i) => [rg, ...datasets.map((ds) => fmtCheio(f.metrica, ds.data[i]))]), [1, 2, 3, 4]);
}

function renderUf(linhas, f) {
  const d = state.dados;
  const mapa = somaPor(linhas, (r) => d.ufs[r[2]], f.metrica);
  const top = [...mapa.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
  desenhar("cUf", {
    type: "bar",
    data: {
      labels: top.map(([u]) => u),
      datasets: [{ data: top.map(([, v]) => v), backgroundColor: COR_UNICA, borderRadius: 4, borderSkipped: "start", maxBarThickness: 20 }],
    },
    options: {
      indexAxis: "y",
      maintainAspectRatio: false,
      layout: { padding: { right: 64 } },
      plugins: {
        legend: { display: false },
        rotuloNaPonta: { ativo: true, formato: (v) => fmt(f.metrica, v) },
        tooltip: { callbacks: { label: (c) => ` ${fmtCheio(f.metrica, c.parsed.x)}` } },
      },
      scales: { x: { ...eixoValor(f.metrica), display: false }, y: { ...eixoCategoria, border: { display: false } } },
    },
  });
  tabela(el("tblUf"), ["Estado", METRICAS_LABEL[f.metrica][0]], top.map(([u, v]) => [u, fmtCheio(f.metrica, v)]), [1]);
}

function renderExtremos() {
  const d = state.dados;
  const linhas = (lista) => lista.map((e) => [e.data, `${e.municipio} (${e.uf})`, e.tipo, e.estacao,
    nf.format(e.mortos), e.danos_economicos > 0 ? "R$ " + compacto(e.danos_economicos) : "não informado"]);
  const cab = ["Data", "Município", "Tipo", "Estação", "Mortes", "Danos e prejuízos"];
  tabela(el("tblTopMortos"), cab, linhas(d.top_mortos), [4, 5]);
  tabela(el("tblTopDanos"), cab, linhas(d.top_danos), [4, 5]);
}

/* ---------- Orquestração ---------- */
function render() {
  const f = filtros();
  if (f.ini > f.fim) { el("fAnoFim").value = f.ini; f.fim = f.ini; }
  const linhas = filtrar(f);
  el("periodoLabel").textContent = f.ini === f.fim ? String(f.ini) : `${f.ini}–${f.fim}`;
  document.querySelectorAll(".js-metrica").forEach((s) => { s.textContent = METRICAS_LABEL[f.metrica][0]; });
  document.querySelectorAll(".js-metrica-lower").forEach((s) => { s.textContent = METRICAS_LABEL[f.metrica][1]; });
  renderKpis(linhas);
  renderAnual(linhas, f);
  renderEstacao(linhas, f);
  renderHeatmap(f);
  renderRegiao(linhas, f);
  renderUf(linhas, f);
}

function opcao(select, valor, texto) {
  const o = document.createElement("option");
  o.value = valor;
  o.textContent = texto;
  select.appendChild(o);
  return o;
}

function preencherUfs() {
  const d = state.dados;
  const sel = el("fUf");
  const atual = sel.value;
  const reg = el("fRegiao").value;
  sel.replaceChildren();
  opcao(sel, "", "Todos");
  d.ufs.filter((u) => !reg || d.regiao_da_uf[u] === reg).forEach((u) => opcao(sel, u, u));
  sel.value = [...sel.options].some((o) => o.value === atual) ? atual : "";
}

function montarFiltros() {
  const d = state.dados;
  const [ini, fim] = d.meta.periodo;
  for (let a = ini; a <= fim; a++) { opcao(el("fAnoIni"), a, a); opcao(el("fAnoFim"), a, a); }
  el("fAnoIni").value = ini;
  el("fAnoFim").value = fim;

  [...new Set(Object.values(d.regiao_da_uf))].sort().forEach((r) => opcao(el("fRegiao"), r, r));
  preencherUfs();

  const tipoSel = el("fTipo");
  const grupos = [...new Set(d.tipos.map((t) => d.grupo_do_tipo[t]))]
    .sort((a, b) => ORDEM_GRUPOS.indexOf(a) - ORDEM_GRUPOS.indexOf(b));
  for (const g of grupos) {
    const og = document.createElement("optgroup");
    og.label = g;
    const todos = document.createElement("option");
    todos.value = "g:" + g;
    todos.textContent = `Todos os ${g.toLowerCase()}s`;
    og.appendChild(todos);
    d.tipos.forEach((t, i) => {
      if (d.grupo_do_tipo[t] !== g) return;
      const o = document.createElement("option");
      o.value = "t:" + i;
      o.textContent = t;
      og.appendChild(o);
    });
    tipoSel.appendChild(og);
  }

  const presets = document.querySelectorAll(".presets button");
  const marcarPreset = () => {
    const f = filtros();
    presets.forEach((b) => b.classList.toggle("active", f.fim === fim && f.fim - f.ini + 1 === +b.dataset.anos));
  };
  presets.forEach((b) => b.addEventListener("click", () => {
    el("fAnoFim").value = fim;
    el("fAnoIni").value = fim - +b.dataset.anos + 1;
    marcarPreset();
    render();
  }));
  el("fRegiao").addEventListener("change", preencherUfs);
  el("filtros").addEventListener("change", () => { marcarPreset(); render(); });
  el("filtros").addEventListener("reset", () => setTimeout(() => {
    el("fAnoIni").value = ini;
    el("fAnoFim").value = fim;
    preencherUfs();
    marcarPreset();
    render();
  }));
}

function montarInterface() {
  document.querySelectorAll(".btn-table").forEach((b) => {
    b.setAttribute("aria-expanded", "false");
    b.addEventListener("click", () => {
      const alvo = el(b.dataset.table);
      alvo.hidden = !alvo.hidden;
      b.setAttribute("aria-expanded", String(!alvo.hidden));
      b.textContent = alvo.hidden ? "Ver tabela" : "Ocultar tabela";
    });
  });

  const sidebar = el("sidebar");
  el("menuToggle").addEventListener("click", () => {
    const aberto = sidebar.classList.toggle("open");
    el("menuToggle").setAttribute("aria-expanded", String(aberto));
  });
  sidebar.querySelectorAll("a[href^='#']").forEach((a) => a.addEventListener("click", () => sidebar.classList.remove("open")));

  const links = [...sidebar.querySelectorAll("a[href^='#']")];
  const obs = new IntersectionObserver((entradas) => {
    entradas.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
    });
  }, { rootMargin: "-30% 0px -60% 0px" });
  links.forEach((a) => { const s = document.querySelector(a.getAttribute("href")); if (s) obs.observe(s); });

  const m = state.dados.meta;
  el("metaArquivo").textContent = m.arquivo;
  el("metaRegistros").textContent = nf.format(m.registros);
  el("metaGerado").textContent = new Date(m.gerado_em + "T12:00:00").toLocaleDateString("pt-BR");
}

async function iniciar() {
  document.body.classList.add("loading");
  try {
    const resp = await fetch("data/dados.json");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    state.dados = await resp.json();
  } catch (err) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Não foi possível carregar os dados. Abra o dashboard por um servidor web " +
      "(por exemplo: python -m http.server, dentro da pasta docs).";
    el("conteudo").replaceChildren(p);
    document.body.classList.remove("loading");
    return;
  }
  state.dados.metricas.forEach((m, i) => { state.idx[m] = 4 + i; });
  if (typeof Chart === "undefined") {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Não foi possível carregar a biblioteca de gráficos (Chart.js). Verifique a conexão e recarregue a página.";
    el("conteudo").replaceChildren(p);
    document.body.classList.remove("loading");
    return;
  }
  configurarChartJs();
  montarFiltros();
  montarInterface();
  renderExtremos();
  render();
  document.body.classList.remove("loading");
}

document.addEventListener("DOMContentLoaded", iniciar);
