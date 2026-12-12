"""Build a portable six-page interface study with local, reproducible data."""

import argparse
import json
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from scut_insight.app import create_app

ROOT = Path(__file__).resolve().parents[2]
UI = ROOT / "frontend/studio"
QUERIES = [
    "international cooperation",
    "marine nitrogen",
    "research achievements",
    "engineering education",
]


def build(client):
    articles = client.get("/api/corpus").json()["articles"]
    rankings = {}
    for q in QUERIES:
        rankings[q] = {}
        for method in ["bm25", "tfidf"]:
            result = client.get("/api/search", params=dict(q=q, method=method, top_k=8))
            rankings[q][method] = [r["article_id"] for r in result.json()["results"]]
    data = dict(articles=articles, rankings=rankings)
    html = (UI / "index.html").read_text(encoding="utf-8")
    html = html.replace(
        '<link href="studio.css" rel="stylesheet">',
        "<style>" + (UI / "studio.css").read_text(encoding="utf-8") + "</style>",
    )
    art = (UI / "art.js").read_text(encoding="utf-8").rsplit("export {", 1)[0]
    studio = (UI / "studio.js").read_text(encoding="utf-8").split("\n", 1)[1]
    html = html.replace(
        '<script type="module" src="studio.js"></script>',
        "<script>" + art + studio + "</script>",
    )
    encoded = json.dumps(data, ensure_ascii=False).replace("<", r"\u003c")
    return html.replace(">null</script>", ">" + encoded + "</script>")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        path = Path(temp) / "study.db"
        copyfile(ROOT / "data/processed/scut_insight.db", path)
        with TestClient(create_app(db_path=path)) as client:
            args.out.parent.mkdir(exist_ok=True, parents=True)
            args.out.write_text(build(client), encoding="utf-8")
