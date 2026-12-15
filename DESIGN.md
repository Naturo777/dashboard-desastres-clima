---
name: ClimaDanos
description: Painel de serviço público sobre danos climáticos, com uma tempestade ao fundo.
colors:
  sidebar: "#404e67"
  page: "#f3f4f7"
  surface: "#ffffff"
  text: "#191919"
  text-2: "#666666"
  accent: "#448aff"
  verao: "#ec4647"
  outono: "#f2a600"
  inverno: "#1f6fcf"
  primavera: "#008a17"
typography:
  body:
    fontFamily: "Public Sans, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  kpi:
    fontFamily: "Public Sans, Segoe UI, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    letterSpacing: "-0.01em"
rounded:
  md: "6px"
---

# DESIGN.md · ClimaDanos

## Overview

**Estrela-guia: o boletim da Defesa Civil.** A Public Sans foi desenhada para interfaces de governo e dá ao painel o tom de serviço público. A tempestade animada ao fundo (`js/fundo.js`) é o clima; os painéis são o boletim.

## Colors

As quatro estações são a paleta de dados, validada para daltonismo. O inverno foi escurecido para `#1f6fcf` para ter contraste AA sobre branco. Cada estação sempre tem a mesma cor, em todos os gráficos.

## Components

- **Indicadores**: painel translúcido sobre a tempestade, sem faixa decorativa no topo. O valor vem em peso 700 com números tabulares.

## Do's and Don'ts

- Não faça: faixas em degradê no topo dos cartões, cor de estação fora do papel de estação, fonte de sistema.
