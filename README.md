# Danos climáticos no Brasil por estação do ano (2000–2025)

Dashboard interativo sobre os danos humanos e econômicos causados por eventos climáticos no Brasil, separados por estação do ano, ao longo de 26 anos. Os dados são oficiais, do **Atlas Digital de Desastres no Brasil** (Defesa Civil Nacional / MIDR e Ceped/UFSC).

**[Abrir o dashboard](https://naturo777.github.io/dashboard-desastres-clima/)**

## Perguntas que o dashboard responde

- Em que estação do ano os desastres climáticos causam mais ocorrências, mortes e prejuízos?
- Como cada tipo de evento (seca, enxurrada, inundação, vendaval, granizo...) se distribui entre as estações?
- Quais regiões e estados são mais atingidos, e em que época do ano?
- Quais foram os eventos mais letais e mais caros do período?

## Principais achados (2000–2025, todo o Brasil)

- **O verão é a estação mais perigosa**: concentra mais da metade das mortes por eventos climáticos.
- **Chuvas, enxurradas, inundações e deslizamentos** se concentram no verão e no outono.
- **Incêndios florestais, granizo e ventos fortes** acontecem principalmente na primavera; as **ondas de frio**, no inverno.
- O evento mais letal da série foram as enxurradas e deslizamentos da Região Serrana do RJ, em janeiro de 2011.

## Como funciona

```
Atlas Digital (CSV oficial, 76 mil registros)
        │
        ▼
scripts/etl.py   (Python + pandas)
  1. Extração       baixa o CSV oficial
  2. Limpeza        datas, siglas de UF, valores numéricos, recorte 2000–2025
  3. Transformação  só eventos climáticos; estação do ano pela data do evento
  4. Carga          agrega por ano × estação × UF × tipo → docs/data/dados.json
        │
        ▼
docs/index.html  (HTML + CSS + JavaScript + Chart.js, publicado no GitHub Pages)
```

### Decisões de tratamento

| Decisão | Motivo |
| --- | --- |
| Estações meteorológicas (verão = dez–fev, outono = mar–mai, inverno = jun–ago, primavera = set–nov) | Trimestres completos e comparáveis, padrão em climatologia. |
| Só tipologias de origem climática | Doenças, erosão, rompimento de barragens e "outros" não são causados pelo tempo. |
| Exclusão do código Cobrade 1.1.3.4.0 (subsidências e colapsos) | O afundamento do solo em Maceió, ligado à mineração, aparecia como "movimento de massa" e distorcia os prejuízos. |
| Correção de siglas de UF em minúsculas | A base tem registros como `pa` em vez de `PA`. |
| Danos e prejuízos = danos materiais + prejuízos públicos + prejuízos privados | Visão do custo econômico total, com valores corrigidos conforme o Atlas. |

### Cuidados na leitura

- Cada registro é um **município afetado**, não um evento único: uma mesma chuva pode gerar vários registros.
- Parte do aumento de registros ao longo dos anos reflete a **melhora na notificação**, não só mais desastres.
- "Pessoas afetadas" inclui os afetados por seca e estiagem, que dominam esse total.

## Como rodar localmente

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/Mac: source .venv/bin/activate)
pip install -r requirements.txt
python scripts/etl.py           # baixa a base (~86 MB) e gera docs/data/dados.json
python -m http.server 8000 --directory docs
```

Depois abra http://localhost:8000.

## Tecnologias

Python · pandas · JavaScript · Chart.js · HTML/CSS · GitHub Pages

## Fonte

Atlas Digital de Desastres no Brasil, base 1991–2025 (versão 1.1, agosto de 2026). Secretaria Nacional de Proteção e Defesa Civil (Sedec/MIDR) e Ceped/UFSC. https://atlasdigital.mdr.gov.br/

---

Projeto de portfólio de **Marcelo Falcão**, analista de dados júnior · [LinkedIn](https://www.linkedin.com/in/marcelo-jos%C3%A9-dos-santos-jr-732514202/)
