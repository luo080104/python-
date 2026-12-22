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


def test_historical_frozen_version_cannot_be_rebound_across_subprocesses_s2(tmp_path: Path):
    import hashlib
    import os
    import subprocess
    import sys

    repo_root = Path(__file__).resolve().parents[1]
    real_raw = repo_root / "data/raw"
    small_raw = _make_raw_dir(tmp_path)
    db = tmp_path / "publish" / "scut_insight.db"
    out = tmp_path / "publish" / "samples"

    def run_build(raw_dir: Path, version: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [
                sys.executable,
                "-m",
                "scut_insight.cli",
                "build",
                "--raw-dir",
                str(raw_dir),
                "--db",
                str(db),
                "--out-dir",
                str(out),
                "--version",
                version,
            ],
            env={**os.environ, "PYTHONPATH": str(repo_root / "src")},
            capture_output=True,
            text=True,
            check=False,
        )

    def file_sha(p: Path) -> str:
        return hashlib.sha256(p.read_bytes()).hexdigest()

    # Step 1 (Process 1): Build 60 real articles as scut-2026-12-10-v2
    p1 = run_build(real_raw, "scut-2026-12-10-v2")
    assert p1.returncode == 0, p1.stderr
    m1 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert m1["article_count"] == 60
    assert m1["passage_count"] == 195
    sha_60 = m1["corpus_sha256"]

    # Step 2 (Process 2): Build 1-article corpus as new version scut-2026-12-10-v3-one
    p2 = run_build(small_raw, "scut-2026-12-10-v3-one")
    assert p2.returncode == 0, p2.stderr
    m2 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert m2["article_count"] == 1
    assert m2["corpus_sha256"] != sha_60

    step2_hashes = (
        file_sha(db),
        file_sha(out / "corpus_frozen.json"),
        file_sha(out / "manifest.json"),
    )

    # Step 3 (Process 3): Attempt to rebind historical scut-2026-12-10-v2 to 1-article corpus without --force-version
    p3 = run_build(small_raw, "scut-2026-12-10-v2")
    assert p3.returncode != 0
    assert "already bound" in p3.stderr

    # Published DB, JSON, and manifest must remain byte-for-byte identical to Step 2
    step3_hashes = (
        file_sha(db),
        file_sha(out / "corpus_frozen.json"),
        file_sha(out / "manifest.json"),
    )
    assert step3_hashes == step2_hashes

    # Historical scut-2026-12-10-v2 must still map to the original 60-article digest
    hist_row = CorpusStore(db_path=db).get_manifest_by_version("scut-2026-12-10-v2")
    assert hist_row is not None
    assert hist_row["corpus_sha256"] == sha_60
    assert hist_row["article_count"] == 60
    m3 = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert m3["version_history"]["scut-2026-12-10-v2"] == sha_60
