"""Regression tests for S2: atomic staging CLI build, failed-build protection, and out-dir isolation."""

from __future__ import annotations

import json
from pathlib import Path

from scut_insight.cleaner import parse_article_html
from scut_insight.cli import main as cli_main
from scut_insight.storage import CorpusStore


def _make_raw_dir(base: Path) -> Path:
    raw = base / "raw"
    (raw / "articles").mkdir(parents=True)
    html1 = """<!doctype html><html><head><title>SCUT Energy Breakthrough</title></head>
    <body><div class="wp_articlecontent"><p>SCUT researchers reported a clean energy storage breakthrough in 2026.</p></div></body></html>"""
    (raw / "articles/c640a1.html").write_text(html1, encoding="utf-8")
    idx = {
        "collected_at": "2026-12-10T00:00:00+00:00",
        "source_list_url": "https://www.scut.edu.cn/en/Newsw/list.htm",
        "robots": {"en_news_allowed": True},
        "records": [
            {
                "slug": "c640a1",
                "url": "https://www.scut.edu.cn/en/2026/1201/c640a1/page.htm",
                "list_title": "SCUT Energy Breakthrough",
                "publication_date_raw": "十二月 01, 2026",
                "html_path": "articles/c640a1.html",
                "fetched_at": "2026-12-10T00:00:00+00:00",
            }
        ],
    }
    (raw / "collection_index.json").write_text(json.dumps(idx), encoding="utf-8")
    return raw


def test_build_rebuilds_cleanly_without_keeping_extra_imported_articles_s2(tmp_path: Path):
    raw = _make_raw_dir(tmp_path)
    db = tmp_path / "work" / "custom.db"
    out = tmp_path / "work" / "samples"

    # First clean build
    rc1 = cli_main(["build", "--raw-dir", str(raw), "--db", str(db), "--version", "test-v1"])
    assert rc1 == 0
    assert (out / "manifest.json").exists()
    m1 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert m1["article_count"] == 1

    # Simulate an extra imported article added to DB directly
    store = CorpusStore(db_path=db)
    extra = parse_article_html(
        """<html><head><title>Extra Imported</title></head>
        <body><div class="wp_articlecontent"><p>Extra article imported via web UI.</p></div></body></html>"""
    )
    store.upsert_article(extra)
    assert len(store.list_articles()) == 2

    # Rebuilding from the same raw dir into same DB produces clean 1-article staging DB (no pollution!)
    rc2 = cli_main(["build", "--raw-dir", str(raw), "--db", str(db), "--version", "test-v1"])
    assert rc2 == 0
    assert len(CorpusStore(db_path=db).list_articles()) == 1


def test_failed_build_exits_nonzero_and_preserves_previous_artifacts_s2(tmp_path: Path):
    raw = _make_raw_dir(tmp_path)
    db = tmp_path / "work" / "custom.db"
    out = tmp_path / "work" / "samples"

    assert cli_main(["build", "--raw-dir", str(raw), "--db", str(db), "--version", "test-v1"]) == 0
    old_manifest = (out / "manifest.json").read_text(encoding="utf-8")

    # Delete the raw HTML file so build fails
    (raw / "articles/c640a1.html").unlink()
    rc_fail = cli_main(["build", "--raw-dir", str(raw), "--db", str(db), "--version", "test-v2"])
    assert rc_fail != 0
    # Previous DB & manifest must remain completely untouched
    assert len(CorpusStore(db_path=db).list_articles()) == 1
    assert (out / "manifest.json").read_text(encoding="utf-8") == old_manifest
