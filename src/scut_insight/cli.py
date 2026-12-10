"""Command-line interface for SCUT Insight data pipeline, search, and server."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import uvicorn

from .cleaner import compare_extractors, parse_article_html
from .collector import collect_articles
from .config import DEFAULT_DB_PATH, RAW_DIR, SAMPLES_DIR
from .retrieval import SearchEngine
from .storage import CorpusStore


def cmd_fetch(args: argparse.Namespace) -> int:
    raw_dir = Path(args.raw_dir)
    result = collect_articles(
        max_articles=args.max_articles,
        max_pages=args.max_pages,
        delay_seconds=args.delay,
        raw_dir=raw_dir,
        skip_existing=not args.force,
        on_progress=lambda msg: print(msg, flush=True),
    )
    print(
        f"\nCollection complete: saved={result['saved_count']}, "
        f"failures={result['failure_count']}, aborted={result['aborted_reason']}"
    )
    return 0


def cmd_build(args: argparse.Namespace) -> int:
    raw_dir = Path(args.raw_dir)
    index_path = raw_dir / "collection_index.json"
    if not index_path.exists():
        print(f"ERROR: {index_path} not found. Run `fetch` first.", file=sys.stderr)
        return 1

    idx_data = json.loads(index_path.read_text(encoding="utf-8"))
    store = CorpusStore(db_path=args.db)

    inserted = updated = unchanged = failed_count = 0
    failures = []
    extractor_stats = {
        "articles_compared": 0,
        "bs4_total_paragraphs": 0,
        "bs4_footer_leaks": 0,
        "trafilatura_total_lines": 0,
        "trafilatura_footer_leaks": 0,
    }

    for rec in idx_data.get("records", []):
        html_file = raw_dir / rec["html_path"]
        if not html_file.exists():
            failed_count += 1
            failures.append({"url": rec["url"], "reason": "raw HTML file missing"})
            continue
        html = html_file.read_text(encoding="utf-8", errors="replace")
        try:
            art = parse_article_html(
                html,
                source_url=rec.get("url"),
                list_title=rec.get("list_title"),
                list_date_raw=rec.get("publication_date_raw"),
                list_brief=rec.get("list_brief"),
                fetched_at=rec.get("fetched_at", ""),
                raw_html_path=rec.get("html_path"),
            )
            _, action = store.upsert_article(art, raw_html=html)
            if action == "inserted":
                inserted += 1
            elif action == "updated":
                updated += 1
            else:
                unchanged += 1

            cmp = compare_extractors(html)
            extractor_stats["articles_compared"] += 1
            extractor_stats["bs4_total_paragraphs"] += cmp["bs4"]["paragraphs"]
            extractor_stats["bs4_footer_leaks"] += cmp["bs4"]["footer_leak_lines"]
            extractor_stats["trafilatura_total_lines"] += cmp["trafilatura"]["lines"]
            extractor_stats["trafilatura_footer_leaks"] += cmp["trafilatura"]["footer_leak_lines"]
        except Exception as exc:
            failed_count += 1
            failures.append({"url": rec.get("url"), "reason": str(exc)})

    version = args.version or f"scut-{datetime.now(timezone.utc).strftime('%Y-%m-%d')}-v1"
    manifest = store.record_manifest(
        version,
        notes=f"Frozen real SCUT English News corpus (inserted={inserted}, updated={updated}, unchanged={unchanged}, failed={failed_count})",
    )
    store.log_ingest(
        source="cli_build",
        submitted=len(idx_data.get("records", [])),
        searchable=inserted + updated + unchanged,
        failed=[{"file": f.get("url", ""), "reason": f["reason"]} for f in failures],
    )

    # Export frozen corpus JSON & manifest into data/samples/
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    corpus_payload = store.export_corpus_payload()
    (SAMPLES_DIR / "corpus_frozen.json").write_text(
        json.dumps(corpus_payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    full_manifest = {
        **manifest,
        "source_list_url": idx_data.get("source_list_url"),
        "collected_at": idx_data.get("collected_at"),
        "robots": idx_data.get("robots"),
        "build_summary": {
            "inserted": inserted,
            "updated": updated,
            "unchanged": unchanged,
            "failed": failed_count,
            "failures": failures,
        },
        "cleaner_comparison": extractor_stats,
    }
    (SAMPLES_DIR / "manifest.json").write_text(
        json.dumps(full_manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(json.dumps(full_manifest, ensure_ascii=False, indent=2))
    return 0


def cmd_search(args: argparse.Namespace) -> int:
    store = CorpusStore(db_path=args.db)
    manifest = store.get_active_manifest()
    engine = SearchEngine(store.list_articles(), corpus_version=manifest["corpus_version"])
    res = engine.search(
        args.query,
        topic=args.topic,
        month=args.month,
        title_weight=args.title_weight,
        method=args.method,
        top_k=args.top_k,
    )
    print(f"Status: {res['status']} | Method: {res['method']} | Latency: {res['latency_ms']} ms | Cutoff: {res['cutoff']}")
    print(f"Parsed: own={res['parsed']['own']} added={res['parsed']['added']} recency={res['parsed']['recency']}\n")
    for row in res["results"]:
        art = engine.by_id[row["article_id"]]
        best_p = next((p for p in art.passages if p.passage_id == row["best"]), None)
        print(f"#{row['rank']} [{art.publication_date or 'N/A'}] ({art.topic}) {art.title}")
        print(f"    URL: {art.source_url}")
        print(f"    Score: {row['score']:.4f} (body={row['body_score']:.3f}, title={row['title_score']:.3f}) | Hits: {row['hit']}")
        if best_p:
            print(f"    Evidence ({best_p.passage_id}): {best_p.text}")
        print()
    return 0


def cmd_stats(args: argparse.Namespace) -> int:
    store = CorpusStore(db_path=args.db)
    manifest = store.get_active_manifest()
    arts = store.list_articles()
    topic_counts: dict[str, int] = {}
    for a in arts:
        topic_counts[a.topic] = topic_counts.get(a.topic, 0) + 1
    out = {**manifest, "topics": topic_counts}
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


def cmd_serve(args: argparse.Namespace) -> int:
    uvicorn.run(
        "scut_insight.app:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="scut-insight", description="SCUT Insight CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_fetch = sub.add_parser("fetch", help="Politely collect SCUT English News HTML snapshots")
    p_fetch.add_argument("--max-articles", type=int, default=60)
    p_fetch.add_argument("--max-pages", type=int, default=6)
    p_fetch.add_argument("--delay", type=float, default=1.2)
    p_fetch.add_argument("--raw-dir", default=str(RAW_DIR))
    p_fetch.add_argument("--force", action="store_true")
    p_fetch.set_defaults(func=cmd_fetch)

    p_build = sub.add_parser("build", help="Clean raw HTML snapshots and build SQLite corpus")
    p_build.add_argument("--raw-dir", default=str(RAW_DIR))
    p_build.add_argument("--db", default=str(DEFAULT_DB_PATH))
    p_build.add_argument("--version", default=None)
    p_build.set_defaults(func=cmd_build)

    p_search = sub.add_parser("search", help="Run CLI search against the SQLite corpus")
    p_search.add_argument("query")
    p_search.add_argument("--db", default=str(DEFAULT_DB_PATH))
    p_search.add_argument("--topic", default=None)
    p_search.add_argument("--month", default=None)
    p_search.add_argument("--title-weight", type=float, default=0.3)
    p_search.add_argument("--method", choices=["bm25", "tfidf"], default="bm25")
    p_search.add_argument("--top-k", type=int, default=5)
    p_search.set_defaults(func=cmd_search)

    p_stats = sub.add_parser("stats", help="Show corpus manifest and topic distribution")
    p_stats.add_argument("--db", default=str(DEFAULT_DB_PATH))
    p_stats.set_defaults(func=cmd_stats)

    p_serve = sub.add_parser("serve", help="Start FastAPI server with integrated frontend")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8000)
    p_serve.add_argument("--reload", action="store_true")
    p_serve.set_defaults(func=cmd_serve)

    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
