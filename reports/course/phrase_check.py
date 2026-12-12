"""Source-derived literal lookup checks. This is not a relevance benchmark."""

import json
import re
from pathlib import Path

from scut_insight.excerpts import sentence_spans
from scut_insight.models import Article, Passage
from scut_insight.retrieval import SearchEngine

ROOT = Path(__file__).resolve().parents[2]


def measure():
    source = json.loads((ROOT / "data/samples/corpus_frozen.json").read_text(encoding="utf-8"))
    articles = [
        Article(
            **{k: v for k, v in row.items() if k != "passages"},
            passages=[Passage(**p) for p in row["passages"]],
            canonical_url=row["source_url"], publication_date_raw=None, date_source="snapshot",
        )
        for row in source["articles"]
    ]
    engine = SearchEngine(articles)
    checks = []
    for article, passage in engine.passages:
        spans = sentence_spans(passage.text)
        start, end = max(spans, key=lambda span: span[1] - span[0])
        words = list(re.finditer(r"\b\w+\b", passage.text[start:end]))
        if not words:
            continue
        phrase = passage.text[start + words[0].start():start + words[min(len(words), 6)-1].end()]
        for method in ("bm25", "tfidf"):
            result = engine.search(f'"{phrase}"', method=method)
            hits = [r for r in result["results"] if r["article_id"] == article.article_id]
            assert hits and passage.passage_id in hits[0]["evidence"], passage.passage_id
            selected = hits[0]["excerpt"]
            assert " ".join(phrase.lower().split()) in " ".join(selected["text"].lower().split())
            checks.append(dict(method=method, phrase=phrase, source=passage.passage_id,
                               rank=hits[0]["rank"], shown=selected["passage_id"]))
    return dict(corpus_sha256=source["corpus_sha256"], source_passages=len(engine.passages),
                checks=len(checks), rows=checks)


if __name__ == "__main__":
    print(json.dumps(measure(), ensure_ascii=False, indent=2))
