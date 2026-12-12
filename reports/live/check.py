"""Check the running product on public dev questions, independently of E1–E5."""

import argparse
import calendar
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
FROZEN_HASH = "9c5ca3460d7c4b51fbe203d63d024189d9b7412d3741d857903ac1c855f6b6e9"


def jsonl(path):
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line
    ]


def request_json(base, route, data=None):
    payload = json.dumps(data).encode() if data is not None else None
    req = Request(
        base.rstrip("/") + route,
        data=payload,
        headers={"Content-Type": "application/json"},
    )
    with urlopen(req, timeout=15) as response:
        return json.load(response)


def normalized(text):
    return " ".join(text.split()).casefold()


def run(base):
    dev = ROOT / "benchmarks/dev"
    queries = jsonl(dev / "queries.jsonl")
    labels = {r["query_id"]: r for r in jsonl(dev / "qrels.jsonl")}
    manifest = request_json(base, "/status")
    if manifest["corpus_sha256"] != FROZEN_HASH:
        raise ValueError("Use a clean copy of the frozen v2 corpus.")
    articles = request_json(base, "/corpus")["articles"]
    passages = {
        (a["article_id"], p["passage_id"]): p["text"]
        for a in articles
        for p in a["passages"]
    }
    rows = []
    checked = 0
    for q in queries:
        label = labels[q["query_id"]]
        if label["corpus_sha256"] != FROZEN_HASH:
            raise ValueError("Public labels refer to a different corpus.")
        params = {"q": q["query"]}
        filters = q["filters"]
        if filters["topic"]:
            params["topic"] = filters["topic"]
        if filters["date_from"] or filters["date_to"]:
            start, end = filters["date_from"], filters["date_to"]
            y, m, d = map(int, start.split("-"))
            if d != 1 or end != f"{y:04d}-{m:02d}-{calendar.monthrange(y, m)[1]:02d}":
                raise ValueError("The live interface supports whole calendar months.")
            params["month"] = start[:7]
        hits = request_json(base, "/search?" + urlencode(params))["results"]
        visible = {}
        for rank, hit in enumerate(hits, 1):
            excerpt = hit.get("excerpt")
            if excerpt:
                key = (hit["article_id"], excerpt["passage_id"])
                source = passages[key]
                if (
                    excerpt["passage_id"] != hit["best"]
                    or source[excerpt["start"] : excerpt["end"]] != excerpt["text"]
                ):
                    raise ValueError(
                        f"Invalid excerpt in {q['query_id']} at rank {rank}"
                    )
                checked += 1
                if rank <= 3:
                    visible[key] = normalized(excerpt["text"])
        relevant = {a["article_id"] for a in label["articles"] if a["grade"] > 0}
        supported = any(
            group
            and all(
                normalized(g["quote"])
                in visible.get((g["article_id"], g["passage_id"]), "")
                for g in group
            )
            for group in label["acceptable_sets"]
        )
        ask = request_json(base, "/ask", {**params, "stub_cited": True})
        rows.append(
            {
                "query_id": q["query_id"],
                "answerable": label["answerable"],
                "article_hit_at_3": bool(
                    relevant.intersection(h["article_id"] for h in hits[:3])
                ),
                "evidence_supported": supported,
                "search_candidates": len(hits),
                "ask_status": ask["status"],
            }
        )
    return {
        "corpus_sha256": FROZEN_HASH,
        "checked_source_spans": checked,
        "display_budget": "One sentence per article in the first three results",
        "public_dev": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--api", default="http://127.0.0.1:8000/api")
    args = parser.parse_args()
    print(json.dumps(run(args.api), ensure_ascii=False, indent=2))
