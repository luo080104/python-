"""Command-line interface for SCUT Insight data pipeline, search, and server.

Fixes S2:
- Builds into a fresh staging SQLite DB so stale or externally imported articles never leak
  into a frozen rebuild.
- Refuses to publish (exits non-zero, preserves previous DB & exports) when any record fails
  unless `--allow-partial` is explicitly passed.
- Refuses to overwrite an existing frozen `corpus_version` with a different `corpus_sha256`
  unless `--force-version` is passed.
- Isolates export directory: when `--db` is custom and `--out-dir` is omitted, writes
  `corpus_frozen.json` and `manifest.json` beside `--db` instead of overwriting repo `data/samples/`.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import uvicorn

from .cleaner import compare_extractors, parse_article_html
from .collector import collect_articles
from .config import DEFAULT_DB_PATH, PARSER_VERSION, RAW_DIR, SAMPLES_DIR
from .retrieval import SUPPORTED_METHODS, SearchEngine
from .storage import CorpusStore, compute_corpus_sha256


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
        f"\nCollection finished: saved={result['saved_count']}, "
        f"failures={result['failure_count']}, aborted={result['aborted_reason']}"
    )
    return 1 if result["failure_count"] else 0


def _resolve_out_dir(db_path: Path, out_dir_arg: str | None) -> Path:
    if out_dir_arg:
        return Path(out_dir_arg)
    if db_path.resolve() == DEFAULT_DB_PATH.resolve():
        return SAMPLES_DIR
    return db_path.parent / "samples"


def cmd_build(args: argparse.Namespace) -> int:
    raw_dir = Path(args.raw_dir)
    index_path = raw_dir / "collection_index.json"
    if not index_path.exists():
        print(f"ERROR: {index_path} not found. Run `fetch` first.", file=sys.stderr)
        return 1

    idx_data = json.loads(index_path.read_text(encoding="utf-8"))
    records = idx_data.get("records", [])
    if not records:
        print("ERROR: collection_index.json contains 0 records; refusing to publish empty corpus.", file=sys.stderr)
        return 1

    target_db = Path(args.db)
    target_db.parent.mkdir(parents=True, exist_ok=True)
    out_dir = _resolve_out_dir(target_db, args.out_dir)

    version = args.version or f"scut-{datetime.now(timezone.utc).strftime('%Y-%m-%d')}-v1"

    # Collect full historical version -> corpus_sha256 bindings from both target_db and out_dir/manifest.json
    historical_manifests: list[dict[str, object]] = []
    version_history: dict[str, str] = {}
    existing_article_ids: set[str] = set()

    if target_db.exists():
        old_store = CorpusStore(db_path=target_db)
        historical_manifests = old_store.list_manifests()
        for hm in historical_manifests:
            ver = str(hm.get("corpus_version") or "")
            sha = str(hm.get("corpus_sha256") or "")
            if ver and sha:
                version_history[ver] = sha
        existing_article_ids = {a.article_id for a in old_store.list_articles()}

    existing_manifest_file = out_dir / "manifest.json"
    if existing_manifest_file.exists():
        try:
            old_m = json.loads(existing_manifest_file.read_text(encoding="utf-8"))
            for ver, sha in (old_m.get("version_history") or {}).items():
                if ver and sha and ver not in version_history:
                    version_history[str(ver)] = str(sha)
            old_ver = old_m.get("corpus_version")
            old_sha = old_m.get("corpus_sha256")
            if old_ver and old_sha and old_ver not in version_history:
                version_history[str(old_ver)] = str(old_sha)
        except json.JSONDecodeError:
            pass

    # Build cleanly inside an isolated staging DB (never mutating target_db until all checks pass)
    fd, tmp_name = tempfile.mkstemp(prefix=".scut_build_", suffix=".db", dir=str(target_db.parent))
    os.close(fd)
    staging_db = Path(tmp_name)

    try:
        staging_store = CorpusStore(db_path=staging_db)
        if historical_manifests:
            staging_store.import_manifest_history(historical_manifests)
        inserted = updated = unchanged = failed_count = 0
        failures: list[dict[str, str]] = []
        extractor_stats = {
            "articles_compared": 0,
            "bs4_total_paragraphs": 0,
            "bs4_footer_leaks": 0,
            "trafilatura_total_lines": 0,
            "trafilatura_footer_leaks": 0,
        }

        for rec in records:
            html_file = raw_dir / rec["html_path"]
            if not html_file.exists():
                failed_count += 1
                failures.append({"url": rec.get("url", ""), "reason": f"raw HTML file missing: {rec['html_path']}"})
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
                saved, _ = staging_store.upsert_article(art, raw_html=html)
                if saved.article_id in existing_article_ids:
                    unchanged += 1
                else:
                    inserted += 1

                cmp = compare_extractors(html)
                extractor_stats["articles_compared"] += 1
                extractor_stats["bs4_total_paragraphs"] += cmp["bs4"]["paragraphs"]
                extractor_stats["bs4_footer_leaks"] += cmp["bs4"]["footer_leak_lines"]
                extractor_stats["trafilatura_total_lines"] += cmp["trafilatura"]["lines"]
                extractor_stats["trafilatura_footer_leaks"] += cmp["trafilatura"]["footer_leak_lines"]
            except Exception as exc:
                failed_count += 1
                failures.append({"url": rec.get("url", ""), "reason": str(exc)})

        if failed_count > 0 and not args.allow_partial:
            print(
                f"ERROR: build failed on {failed_count}/{len(records)} record(s). "
                "Previous DB and exports were left untouched. Pass --allow-partial to override.\n"
                + json.dumps(failures, ensure_ascii=False, indent=2),
                file=sys.stderr,
            )
            return 1

        built_articles = staging_store.list_articles()
        if not built_articles:
            print("ERROR: 0 articles built; refusing to publish empty corpus.", file=sys.stderr)
            return 1

        new_sha = compute_corpus_sha256(built_articles)
        prev_bound_sha = version_history.get(version)
        if (
            prev_bound_sha is not None
            and prev_bound_sha != new_sha
            and not args.force_version
        ):
            print(
                f"ERROR: frozen version {version!r} is already bound to corpus_sha256={prev_bound_sha[:12]}, "
                f"refusing to overwrite with different content ({new_sha[:12]}). "
                "Specify a new --version or pass --force-version.",
                file=sys.stderr,
            )
            return 1

        manifest = staging_store.record_manifest(
            version,
            notes=(
                f"Frozen real SCUT English News corpus "
                f"(parser={PARSER_VERSION}, built={len(built_articles)}, failed={failed_count})"
            ),
            allow_version_overwrite=bool(args.force_version),
        )
        version_history[version] = new_sha
        staging_store.log_ingest(
            source="cli_build",
            submitted=len(records),
            searchable=len(built_articles),
            failed=[{"file": f.get("url", ""), "reason": f["reason"]} for f in failures],
        )

        # Export payload & manifest atomically to staging files before replacing target
        out_dir.mkdir(parents=True, exist_ok=True)
        corpus_payload = staging_store.export_corpus_payload()
        full_manifest = {
            **manifest,
            "parser_version": PARSER_VERSION,
            "version_history": dict(sorted(version_history.items())),
            "source_list_url": idx_data.get("source_list_url"),
            "collected_at": idx_data.get("collected_at"),
            "robots": idx_data.get("robots"),
            "build_summary": {
                "submitted": len(records),
                "built": len(built_articles),
                "inserted": inserted,
                "updated": updated,
                "unchanged": unchanged,
                "failed": failed_count,
                "failures": failures,
            },
            "cleaner_comparison": extractor_stats,
        }

        tmp_corpus = out_dir / ".corpus_frozen.json.tmp"
        tmp_manifest = out_dir / ".manifest.json.tmp"
        tmp_corpus.write_text(
            json.dumps(corpus_payload, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        tmp_manifest.write_text(
            json.dumps(full_manifest, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        # Atomic promotion: DB + exports
        shutil.move(str(staging_db), str(target_db))
        os.replace(tmp_corpus, out_dir / "corpus_frozen.json")
        os.replace(tmp_manifest, out_dir / "manifest.json")

        print(json.dumps(full_manifest, ensure_ascii=False, indent=2))
        return 0
    finally:
        if staging_db.exists():
            staging_db.unlink(missing_ok=True)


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
    print(
        f"Status: {res['status']} | Method: {res['method']} ({res['granularity']}) | "
        f"Latency: {res['latency_ms']} ms | Cutoff: {res['cutoff']}"
    )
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
    from .topics import PROFILE, for_reading

    topic_counts: dict[str, int] = {}
    for a in map(for_reading, arts):
        topic_counts[a.topic] = topic_counts.get(a.topic, 0) + 1
    out = {**manifest, "topics": topic_counts, "topic_profile": PROFILE}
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

    p_build = sub.add_parser("build", help="Clean raw HTML snapshots and atomically build frozen SQLite corpus")
    p_build.add_argument("--raw-dir", default=str(RAW_DIR))
    p_build.add_argument("--db", default=str(DEFAULT_DB_PATH))
    p_build.add_argument("--out-dir", default=None, help="Output directory for corpus_frozen.json and manifest.json")
    p_build.add_argument("--version", default=None)
    p_build.add_argument("--allow-partial", action="store_true", help="Allow publishing when some records fail")
    p_build.add_argument("--force-version", action="store_true", help="Allow rebinding an existing corpus_version")
    p_build.set_defaults(func=cmd_build)

    p_search = sub.add_parser("search", help="Run CLI search against the SQLite corpus")
    p_search.add_argument("query")
    p_search.add_argument("--db", default=str(DEFAULT_DB_PATH))
    p_search.add_argument("--topic", default=None)
    p_search.add_argument("--month", default=None)
    p_search.add_argument("--title-weight", type=float, default=0.3)
    p_search.add_argument("--method", choices=list(SUPPORTED_METHODS), default="bm25")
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
