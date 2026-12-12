"""Describe sensitivity to ranking method at fixed weight in the classroom app."""

import json
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from scut_insight.app import create_app
from scut_insight.config import DEFAULT_DB_PATH


def measure(client, query, weight):
    rankings = {}
    for method in ("bm25", "tfidf"):
        params = dict(q=query, title_weight=weight, method=method, top_k=8)
        reply = client.get("/api/search", params=params)
        reply.raise_for_status()
        rankings[method] = {r["article_id"]: r["rank"] for r in reply.json()["results"]}
    a, b = rankings.values()
    common = a.keys() & b.keys()
    shifts = [abs(a[i] - b[i]) for i in common]
    return dict(
        query=query,
        title_weight=weight,
        common=len(common),
        changed=sum(d > 0 for d in shifts),
        max_shift=max(shifts, default=None),
        rankings=rankings,
    )


def experiment(client):
    snapshot = client.get("/api/corpus").json()
    return dict(
        corpus_sha256=snapshot["corpus_sha256"],
        topic_profile=snapshot["topic_profile"],
        cases=[
            measure(client, query, weight)
            for query in (
                "international cooperation",
                "engineering education",
                "marine nitrogen",
            )
            for weight in (0.0, 0.3, 1.0)
        ],
    )


if __name__ == "__main__":
    with TemporaryDirectory() as temp:
        db = Path(temp) / "snapshot.db"
        copyfile(DEFAULT_DB_PATH, db)
        with TestClient(create_app(db_path=db)) as client:
            print(json.dumps(experiment(client), ensure_ascii=False, indent=2))
