"""Build the processed election files used by the website.

Downloads data.gouv.fr's "Données des élections agrégées" (results per polling
station, Licence Ouverte), aggregates them to commune level and writes:

  data/presidential/<election>.general.json     {commune_code: {inscrits, abstentions, ...}}
  data/presidential/<election>.candidates.json  {commune_code: [{nom, prenom, voix}, ...]}
  data/legi_communes.json                       {commune_code: {"elections": {<election>: {...}}}}

Election ids follow the source's pattern, e.g. "2022_pres_t2" or "2017_legi_t1".

Usage: python scripts/build_data.py [--refresh]
"""

import argparse
import json
import urllib.request
from collections import defaultdict
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
RAW = DATA / "raw"

# Stable data.gouv.fr permalinks to the Parquet versions of the two source files.
SOURCES = {
    "general_results.parquet": "https://www.data.gouv.fr/api/1/datasets/r/ff16d511-10c0-405e-9b35-511723948fce",
    "candidats_results.parquet": "https://www.data.gouv.fr/api/1/datasets/r/4d3b35f6-0b22-4415-a24c-419a676312e2",
}
YEARS = "2002|2007|2012|2017|2022"
FIELDS = ["inscrits", "abstentions", "votants", "blancs", "nuls", "exprimes"]


def download(refresh):
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        path = RAW / name
        if path.exists() and not refresh:
            continue
        print(f"Downloading {name} ...")
        tmp = path.with_suffix(".part")
        with urllib.request.urlopen(url) as response, open(tmp, "wb") as f:
            while chunk := response.read(1 << 20):
                f.write(chunk)
        tmp.rename(path)


def general_results(kind):
    """Participation figures per commune for every election of the given kind ("pres" or "legi")."""
    # sum() of an all-null column stays null: blank votes are not reported before 2014.
    query = f"""
        select id_election, code_commune, {", ".join(f"sum({f})::BIGINT" for f in FIELDS)}
        from '{RAW / "general_results.parquet"}'
        where regexp_full_match(id_election, '({YEARS})_{kind}_t[12]')
        group by 1, 2
        order by 1, 2"""
    results = defaultdict(dict)
    for election, commune, *values in duckdb.sql(query).fetchall():
        results[election][commune] = dict(zip(FIELDS, values))
    return results


def candidate_results():
    """Votes per candidate and commune for every presidential election, in ballot order."""
    query = f"""
        select id_election, code_commune, nom, prenom, sum(voix)::BIGINT, min(no_panneau) as panneau
        from '{RAW / "candidats_results.parquet"}'
        where regexp_full_match(id_election, '({YEARS})_pres_t[12]')
        group by 1, 2, 3, 4
        order by 1, 2, panneau"""
    results = defaultdict(lambda: defaultdict(list))
    for election, commune, nom, prenom, voix, _ in duckdb.sql(query).fetchall():
        results[election][commune].append({"nom": nom, "prenom": prenom, "voix": voix})
    return results


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {path.relative_to(ROOT)} ({path.stat().st_size / 1e6:.1f} MB)")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--refresh", action="store_true", help="download the source files again")
    args = parser.parse_args()

    download(args.refresh)

    for election, communes in general_results("pres").items():
        write_json(DATA / "presidential" / f"{election}.general.json", communes)
    for election, communes in candidate_results().items():
        write_json(DATA / "presidential" / f"{election}.candidates.json", communes)

    legislative = defaultdict(lambda: {"elections": {}})
    for election, communes in general_results("legi").items():
        for commune, values in communes.items():
            legislative[commune]["elections"][election] = values
    write_json(DATA / "legi_communes.json", legislative)


if __name__ == "__main__":
    main()
