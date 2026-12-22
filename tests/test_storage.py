"""Unit tests for SQLite CorpusStore idempotency, version bumping, and raw snapshots."""

from __future__ import annotations

import pytest

from scut_insight.cleaner import parse_article_html
from scut_insight.storage import CorpusStore

HTML_V1 = """<html><head><title>SCUT Robotics Lab Opens</title></head>
<body><div class="news_meta">十一月 15, 2026</div>
<div class="wp_articlecontent"><p>SCUT opened a new robotics laboratory focused on autonomous inspection systems.</p></div></body></html>"""

HTML_V2 = """<html><head><title>SCUT Robotics Lab Opens</title></head>
<body><div class="news_meta">十一月 15, 2026</div>
<div class="wp_articlecontent"><p>SCUT opened an expanded robotics laboratory focused on autonomous bridge inspection systems.</p></div></body></html>"""


def test_upsert_idempotent_and_version_bump(tmp_path):
    store = CorpusStore(db_path=tmp_path / "test.db")
    url = "https://www.scut.edu.cn/en/2026/1115/c640a10001/page.htm"

    a1 = parse_article_html(HTML_V1, source_url=url)
    saved1, act1 = store.upsert_article(a1, raw_html=HTML_V1)
    assert act1 == "inserted"
    assert saved1.body_version == 1
    assert saved1.passages[0].passage_id == "c640a10001-v1-p1"

    # Re-ingesting identical content does not duplicate or bump version
    a1_again = parse_article_html(HTML_V1, source_url=url)
    saved_same, act_same = store.upsert_article(a1_again, raw_html=HTML_V1)
    assert act_same == "unchanged"
    assert saved_same.body_version == 1
    assert len(store.list_articles()) == 1

    # Modified body bumps body_version so old passage_id never silently maps to new text
    a2 = parse_article_html(HTML_V2, source_url=url)
    saved2, act2 = store.upsert_article(a2, raw_html=HTML_V2)
    assert act2 == "updated"
    assert saved2.body_version == 2
    assert saved2.passages[0].passage_id == "c640a10001-v2-p1"

    # M1: Re-ingesting B unchanged must return synchronized v2-p1 (not stale v1-p1)
    a2_again = parse_article_html(HTML_V2, source_url=url)
    saved2_same, act2_same = store.upsert_article(a2_again, raw_html=HTML_V2)
    assert act2_same == "unchanged"
    assert saved2_same.body_version == 2
    assert saved2_same.passages[0].passage_id == "c640a10001-v2-p1"

    # Changing back to A bumps to v3
    a3 = parse_article_html(HTML_V1, source_url=url)
    saved3, act3 = store.upsert_article(a3, raw_html=HTML_V1)
    assert act3 == "updated"
    assert saved3.body_version == 3
    assert saved3.passages[0].passage_id == "c640a10001-v3-p1"

    # S2: record_manifest binds version to corpus_sha256 and refuses silent rebinding
    import pytest

    m1 = store.record_manifest("frozen-v1")
    assert m1["corpus_sha256"]
    # Same content under same version succeeds
    store.record_manifest("frozen-v1")
    # Mutate content and try to reuse same version -> must raise ValueError
    store.upsert_article(parse_article_html(HTML_V2, source_url=url), raw_html=HTML_V2)
    with pytest.raises(ValueError, match="冻结版本号"):
        store.record_manifest("frozen-v1")

    snap = store.get_raw_snapshot("c640a10001")
    assert snap is not None and "bridge inspection" in snap["raw_html"]


def test_import_without_canonical_url_does_not_duplicate_frozen_article(tmp_path):
    store = CorpusStore(db_path=tmp_path / "copy.db")
    url = "https://www.scut.edu.cn/en/2026/1115/c640a10001/page.htm"
    store.upsert_article(parse_article_html(HTML_V1, source_url=url))
    with pytest.raises(ValueError, match="重复.*c640a10001"):
        store.upsert_article(parse_article_html(HTML_V1), reject_duplicate=True)
    assert len(store.list_articles()) == 1
    store.upsert_article(parse_article_html(HTML_V2, source_url=url), reject_duplicate=True)
    assert store.list_articles()[0].body_version == 2
