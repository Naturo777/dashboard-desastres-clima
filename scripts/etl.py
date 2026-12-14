"""
ETL - Danos causados por eventos climáticos no Brasil por estação do ano (2000-2025)

Fonte: Atlas Digital de Desastres no Brasil (Sedec/MIDR - Ceped/UFSC)
https://atlasdigital.mdr.gov.br/  ->  Downloads  ->  CSV "Apenas Valores Corrigidos"

Etapas:
  1. Extração  - baixa o CSV oficial (se ainda não estiver em data/raw/)
  2. Limpeza   - tipos, datas, siglas de UF, recorte 2000-2025, só eventos climáticos
  3. Transformação - estação do ano (hemisfério sul), métricas de dano
  4. Carga     - gera docs/data/dados.json, lido pelo dashboard

Uso:
    python scripts/etl.py
"""

from __future__ import annotations

import json
import urllib.request
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
RAW_FILE = RAW_DIR / "atlas_desastres_1991_2025.csv"
OUT_FILE = ROOT / "docs" / "data" / "dados.json"

SOURCE_URL = (
    "https://atlasdigital.mdr.gov.br/arquivos/2026/"
    "BD_Atlas_1991_2025_v1.1_2026.08.06_Consolidado.csv"
)

ANO_INICIO, ANO_FIM = 2000, 2025  # 26 anos

# Tipologias de origem climática, agrupadas como na Cobrade (Classificação e Codificação
# Brasileira de Desastres): 1.1 geológico, 1.2 hidrológico, 1.3 meteorológico, 1.4 climatológico.
# Ficam de fora: doenças infecciosas, erosão, rompimento de barragens e "Outros".
TIPOLOGIAS = {
    "Estiagem e Seca": "Climatológico",
    "Incêndio Florestal": "Climatológico",
    "Onda de Calor e Baixa Umidade": "Climatológico",
    "Onda de Frio": "Meteorológico",  # Cobrade 1.3.3.2
    "Chuvas Intensas": "Meteorológico",  # Cobrade 1.3.2.1.4
    "Enxurradas": "Hidrológico",
    "Inundações": "Hidrológico",
    "Alagamentos": "Hidrológico",
    "Movimento de Massa": "Geológico",  # Cobrade 1.1.3 (deslizamentos disparados pela chuva)
    "Vendavais e Ciclones": "Meteorológico",
    "Granizo": "Meteorológico",
    "Tornado": "Meteorológico",
}

COBRADE_EXCLUIDOS = {11340}

# Estações meteorológicas do hemisfério sul (trimestres completos)
ESTACOES = ["Verão", "Outono", "Inverno", "Primavera"]
MES_PARA_ESTACAO = {
    12: "Verão", 1: "Verão", 2: "Verão",
    3: "Outono", 4: "Outono", 5: "Outono",
    6: "Inverno", 7: "Inverno", 8: "Inverno",
    9: "Primavera", 10: "Primavera", 11: "Primavera",
}

COLUNAS = {
    "DH_MORTOS": "mortos",
    "DH_FERIDOS": "feridos",
    "DH_DESABRIGADOS": "desabrigados",
    "DH_DESALOJADOS": "desalojados",
    "DH_total_danos_humanos_diretos": "afetados",
    "DM_total_danos_materiais": "danos_materiais",
    "PEPL_total_publico": "prejuizo_publico",
    "PEPR_total_privado": "prejuizo_privado",
}
METRICAS = ["ocorrencias", *COLUNAS.values(), "danos_economicos"]


def extrair() -> pd.DataFrame:
    if not RAW_FILE.exists():
        RAW_DIR.mkdir(parents=True, exist_ok=True)
        print(f"Baixando base oficial para {RAW_FILE} ...")
        urllib.request.urlretrieve(SOURCE_URL, RAW_FILE)
    # O arquivo oficial vem em Latin-1 com ';' como separador
    return pd.read_csv(RAW_FILE, sep=";", encoding="latin1", low_memory=False)


def limpar(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["data"] = pd.to_datetime(df["Data_Evento"], format="%d/%m/%Y", errors="coerce")
    df = df.dropna(subset=["data"])
    df["ano"] = df["data"].dt.year
    df = df[df["ano"].between(ANO_INICIO, ANO_FIM)]

    df = df[df["descricao_tipologia"].isin(TIPOLOGIAS)]
    # COBRADE 11340 (subsidências e colapsos) entra como "Movimento de Massa" no Atlas,
    # mas não tem origem climática - ex.: o afundamento do solo em Maceió ligado à mineração.
    df = df[~df["Cod_Cobrade"].isin(COBRADE_EXCLUIDOS)]
    df["grupo"] = df["descricao_tipologia"].map(TIPOLOGIAS)

    df["uf"] = df["Sigla_UF"].str.strip().str.upper()  # corrige registros como "pa"
    df["regiao"] = df["regiao"].str.strip().replace({"Centro-oeste": "Centro-Oeste"})

    for origem, destino in COLUNAS.items():
        df[destino] = pd.to_numeric(df[origem], errors="coerce").fillna(0).clip(lower=0)
    return df


def transformar(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["estacao"] = df["data"].dt.month.map(MES_PARA_ESTACAO)
    df["ocorrencias"] = 1
    df["danos_economicos"] = (
        df["danos_materiais"] + df["prejuizo_publico"] + df["prejuizo_privado"]
    )
    return df


def montar_json(df: pd.DataFrame) -> dict:
    ufs = sorted(df["uf"].unique())
    regiao_da_uf = df.groupby("uf")["regiao"].agg(lambda s: s.mode()[0]).to_dict()
    tipos = sorted(TIPOLOGIAS, key=lambda t: (TIPOLOGIAS[t], t))

    agg = (
        df.groupby(["ano", "estacao", "uf", "descricao_tipologia"], as_index=False)[METRICAS]
        .sum()
    )
    # Linhas compactas: [ano, estação, uf, tipo, métricas...] usando índices
    linhas = [
        [
            int(r.ano),
            ESTACOES.index(r.estacao),
            ufs.index(r.uf),
            tipos.index(r.descricao_tipologia),
            *[round(float(getattr(r, m)), 2) if "danos" in m or "prejuizo" in m
              else int(getattr(r, m)) for m in METRICAS],
        ]
        for r in agg.itertuples(index=False)
    ]

    def top_eventos(coluna: str, n: int = 10) -> list[dict]:
        top = df.nlargest(n, coluna)
        return [
            {
                "data": r.data.strftime("%d/%m/%Y"),
                "municipio": r.Nome_Municipio,
                "uf": r.uf,
                "tipo": r.descricao_tipologia,
                "estacao": r.estacao,
                "mortos": int(r.mortos),
                "desabrigados_desalojados": int(r.desabrigados + r.desalojados),
                "danos_economicos": round(float(r.danos_economicos), 2),
            }
            for r in top.itertuples(index=False)
        ]

    return {
        "meta": {
            "fonte": "Atlas Digital de Desastres no Brasil - Sedec/MIDR, Ceped/UFSC",
            "url": "https://atlasdigital.mdr.gov.br/",
            "arquivo": SOURCE_URL.rsplit("/", 1)[-1],
            "periodo": [ANO_INICIO, ANO_FIM],
            "gerado_em": date.today().isoformat(),
            "registros": int(len(df)),
        },
        "estacoes": ESTACOES,
        "ufs": ufs,
        "regiao_da_uf": regiao_da_uf,
        "tipos": tipos,
        "grupo_do_tipo": TIPOLOGIAS,
        "metricas": METRICAS,
        "linhas": linhas,
        "top_mortos": top_eventos("mortos"),
        "top_danos": top_eventos("danos_economicos"),
    }


def main() -> None:
    bruto = extrair()
    print(f"Registros na base oficial: {len(bruto):,}")
    df = transformar(limpar(bruto))
    print(f"Registros climáticos {ANO_INICIO}-{ANO_FIM}: {len(df):,}")

    dados = montar_json(df)
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUT_FILE.write_text(
        json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"Gerado {OUT_FILE.relative_to(ROOT)} ({OUT_FILE.stat().st_size / 1024:,.0f} KB)")

    resumo = df.groupby("estacao")[["ocorrencias", "mortos", "danos_economicos"]].sum()
    print(resumo.reindex(ESTACOES).to_string())


if __name__ == "__main__":
    main()
