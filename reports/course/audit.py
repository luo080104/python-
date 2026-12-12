"""Verify the saved listing, source spans and assignment queries without network access."""

import json
from collections import Counter
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from scut_insight.app import create_app
from scut_insight.collector import list_page_url, parse_list_page

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw"
QUESTIONS = (
    "What are the latest research achievements at SCUT?",
    "Find news related to international cooperation",
    "最新科研成果",
    "国际合作",
)


def audit(client):
    index = json.loads((RAW / "collection_index.json").read_text(encoding="utf-8"))
    listed = []
    for number in sorted({r["list_page"] for r in index["records"]}):
        page = (RAW / f"lists/list{number}.html").read_text(encoding="utf-8")
        listed.extend(
            item.url for item in parse_list_page(page, list_page_url(number), number)
        )
    assert len(set(listed)) == len(listed) >= 50
    assert listed == [r["url"] for r in index["records"]]
    corpus = client.get("/api/corpus").json()
    articles = {a["article_id"]: a for a in corpus["articles"]}
    assert set(listed) == {a["source_url"] for a in articles.values()}
    counts = Counter()
    for a in articles.values():
        assert all(
            a[k]
            for k in (
                "title",
                "publication_date",
                "brief",
                "passages",
                "topic",
                "keywords",
            )
        )
        sources = {p["passage_id"]: p["text"] for p in a["passages"]}
        counts[len(a["summary"])] += 1
        for line in a["summary"]:
            assert (
                sources[line["passage_id"]][line["start"] : line["end"]] == line["text"]
            )
    examples = []
    for query in QUESTIONS:
        data = client.get("/api/search", params={"q": query}).json()
        rows = []
        for r in data["results"][:5]:
            a = articles[r["article_id"]]
            rows.append(
                {k: a[k] for k in ("title", "publication_date", "topic", "source_url")}
            )
        examples.append(
            dict(query=query, candidates=len(data["results"]), top_five=rows)
        )
    return dict(
        snapshot=index["collected_at"],
        corpus_sha256=corpus["corpus_sha256"],
        listed=len(listed),
        first_50_present=True,
        records=len(articles),
        summary_lengths=dict(counts),
        verified_quotes=sum(k * v for k, v in counts.items()),
        examples=examples,
    )


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        db = Path(tmp) / "snapshot.db"
        copyfile(ROOT / "data/processed/scut_insight.db", db)
        with TestClient(create_app(db_path=db)) as client:
            print(json.dumps(audit(client), ensure_ascii=False, indent=2))
