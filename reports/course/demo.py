"""Replay the saved SCUT list pages and HTML in a temporary SQLite database."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from scut_insight.cleaner import compare_extractors, parse_article_html
from scut_insight.collector import list_page_url, parse_list_page
from scut_insight.retrieval import SearchEngine
from scut_insight.storage import CorpusStore, compute_corpus_sha256

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/raw"
SHORT = "Confucius Institute in Bari"
QUESTION = (
    "Which universities established the Confucius Institute in Bari, "
    "and in which month was its inauguration scheduled?"
)


def replay(db: Path) -> dict:
    index = json.loads((RAW / "collection_index.json").read_text(encoding="utf-8"))
    manifest = json.loads(
        (ROOT / "data/samples/manifest.json").read_text(encoding="utf-8")
    )
    listed = {}
    for num in sorted({r["list_page"] for r in index["records"]}):
        page = (RAW / f"lists/list{num}.html").read_text(encoding="utf-8")
        for item in parse_list_page(page, list_page_url(num), num):
            listed[item.url] = item
    store = CorpusStore(db)
    for rec in index["records"]:
        item = listed[rec["url"]]
        html = (RAW / rec["html_path"]).read_text(encoding="utf-8")
        article = parse_article_html(
            html,
            source_url=item.url,
            list_title=item.title,
            list_date_raw=item.publication_date_raw,
            list_brief=item.list_brief,
            fetched_at=rec["fetched_at"],
            raw_html_path=rec["html_path"],
        )
        store.upsert_article(article, raw_html=html)

    articles = store.list_articles()
    digest = compute_corpus_sha256(articles)
    if digest != manifest["corpus_sha256"]:
        raise ValueError("Rebuilt corpus differs from the frozen manifest")
    engine = SearchEngine(articles, manifest["corpus_version"])
    examples = []
    for query in (SHORT, QUESTION):
        hits = engine.search(query)["results"]
        first = hits[0]
        article = store.get_article(first["article_id"])
        quote = first["excerpt"]
        passage = next(
            p for p in article.passages if p.passage_id == quote["passage_id"]
        )
        if passage.text[quote["start"] : quote["end"]] != quote["text"]:
            raise ValueError("Quote does not occur at the reported offsets")
        examples.append(
            {
                "query": query,
                "articles": len(hits),
                "rank": first["rank"],
                "article_id": article.article_id,
                **quote,
            }
        )

    html = (RAW / article.raw_html_path).read_text(encoding="utf-8")
    return {
        "source": index["source_list_url"],
        "snapshot": index["collected_at"],
        "articles": len(articles),
        "passages": sum(len(a.passages) for a in articles),
        "corpus_sha256": digest,
        "detail": article.source_url,
        "list_date": article.publication_date_raw,
        "published": article.publication_date,
        "html_characters": len(html),
        "cleaning": compare_extractors(html),
        "searches": examples,
    }


def main():
    with TemporaryDirectory() as directory:
        result = replay(Path(directory) / "classroom.db")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
